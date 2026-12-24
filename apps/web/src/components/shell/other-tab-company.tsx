'use client';

import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useErrorWords } from '../../i18n/use-error-words';
import type { InView } from '../screens/company-tabs';
import type { CompanyOption } from './menu-triggers';
import { useOtherTab } from './use-other-tab';

/**
 * Keeps this tab in step when the company is changed in another tab of the browser
 * (docs/08-design-system.md §5). A tab with nothing in hand opens its page again in the company
 * now chosen, so that its top bar and its page never name two. A tab with work in hand stays as it
 * is and asks: go on here, which brings its own company back for every tab, or change this tab too.
 * Somebody who works in one company has nothing to change, and sees nothing of this.
 */
export function OtherTabCompany({
  companies,
  shown,
}: {
  companies: readonly CompanyOption[];
  /** The one company the page was drawn for; undefined for all of them. */
  shown: number | undefined;
}) {
  return companies.length > 1 ? <Watch companies={companies} shown={shown ?? null} /> : null;
}

function Watch({ companies, shown }: { companies: readonly CompanyOption[]; shown: InView }) {
  const t = useTranslations('shell.otherTab');
  const { mine, theirs, pending, failure, stay, follow } = useOtherTab({ shown });
  const words = useErrorWords(failure?.error);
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
        if (!open) stay();
      }}
      onConfirm={follow}
    />
  );
}
