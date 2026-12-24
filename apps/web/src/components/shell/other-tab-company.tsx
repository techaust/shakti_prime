'use client';

import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useState } from 'react';
import { companyInView, stayInCompany } from '../../actions/company';
import { useErrorWords } from '../../i18n/use-error-words';
import { addressAfterSwitch } from '../../screens/company-switch';
import {
  chooseHere,
  choseHere,
  onOtherCompany,
  tellTabs,
  type InView,
} from '../screens/company-tabs';
import { settle } from '../screens/settle';
import { askBeforeLeaving } from '../screens/unsaved';
import { useCommand } from '../screens/use-command';
import { leftFields, watchFields, workInHand } from '../screens/work-in-hand';
import type { CompanyOption } from './menu-triggers';

/**
 * Keeps this tab in step when the company is changed in another tab of the browser
 * (docs/08-design-system.md §5). A tab with nothing in hand opens its page again in the company
 * now chosen, so that its top bar and its page never name two. A tab with work in hand stays as it
 * is and asks: go on here, which brings its own company back for every tab, or change this tab too.
 * Somebody who works in one company has nothing to change, and sees nothing of this.
 */
export function OtherTabCompany(props: {
  companies: readonly CompanyOption[];
  /** The one company the page was drawn for; undefined for all of them. */
  shown: number | undefined;
}) {
  return props.companies.length > 1 ? (
    <Watch companies={props.companies} shown={props.shown ?? null} />
  ) : null;
}

function Watch({ companies, shown }: { companies: readonly CompanyOption[]; shown: InView }) {
  const t = useTranslations('shell.otherTab');
  const pathname = usePathname();
  const router = useRouter();
  // The company of what is in hand here, whichever the server draws around it meanwhile.
  const [mine, setMine] = useState(shown);
  const [theirs, setTheirs] = useState<{ company: InView } | undefined>();
  const { run, pending, failure } = useCommand(stayInCompany);
  const words = useErrorWords(failure?.error);

  function change(to: InView) {
    const { pathname: path, search } = window.location;
    // Loaded afresh, not drawn again: a list or a form would keep what it holds of the company left.
    window.location.replace(
      addressAfterSwitch(
        { pathname: path, search },
        { from: mine ?? undefined, to: to ?? undefined },
      ),
    );
  }

  function goOnHere() {
    setTheirs(undefined);
    // The server may have drawn the other company around the work meanwhile, after a save.
    if (shown !== mine) router.refresh();
  }

  const inView = useEffectEvent((company: InView) => {
    if (company === mine) goOnHere();
    else if (theirs !== undefined || workInHand()) setTheirs({ company });
    else change(company);
  });

  const look = useEffectEvent((heard?: InView) => {
    if (heard === mine && theirs === undefined) return;
    // Not answered (no signal, the sign-in ended): the next look or the next save says it.
    void settle(() => companyInView()).then((answer) => {
      if (answer.ok) inView(answer.data.company);
    });
  });

  const drawn = useEffectEvent((company: InView) => {
    if (!choseHere(company)) {
      inView(company);
      return;
    }
    chooseHere(undefined);
    setMine(company);
    setTheirs(undefined);
    tellTabs(company);
  });

  useEffect(() => onOtherCompany(look), []);
  useEffect(() => watchFields(document), []);
  useEffect(() => leftFields, [pathname]);
  useEffect(() => {
    drawn(shown);
  }, [shown]);

  if (theirs === undefined) return null;
  const name = (company: InView) =>
    companies.find((c) => c.entityId === company)?.label ?? t('all');
  return (
    <Question
      open
      title={t('title', { company: name(theirs.company) })}
      detail={t('detail', { company: name(mine) })}
      keepLabel={t('stay')}
      confirmLabel={t('change')}
      pending={pending}
      error={
        failure === undefined ? undefined : words(failure.error, { reference: failure.reference })
      }
      failed={t('failed', { company: name(mine) })}
      // The way out keeps what is in hand, so it needs no second question.
      onOpenChange={(open) => {
        if (open) return;
        run({ company: mine }, () => {
          goOnHere();
          tellTabs(mine);
        });
      }}
      onConfirm={() => {
        askBeforeLeaving(() => {
          change(theirs.company);
        });
      }}
    />
  );
}
