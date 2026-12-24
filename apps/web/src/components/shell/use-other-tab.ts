'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useState } from 'react';
import { companyInView, stayInCompany } from '../../actions/company';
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

/**
 * Follows the company the tabs of this browser share (`other-tab-company.tsx`). `shown` is the one
 * the server drew the page for; `mine` the one of what is in hand here, whatever was drawn around
 * it since; and `theirs` the one now chosen in another tab, while the person is asked about it.
 */
export function useOtherTab({ shown }: { shown: InView }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mine, setMine] = useState(shown);
  const [theirs, setTheirs] = useState<{ company: InView } | undefined>();
  const { run, pending, failure } = useCommand(stayInCompany);
  const [drawnFor, setDrawnFor] = useState(shown);
  // Chosen in this tab, so what was in hand has been left for it.
  if (drawnFor !== shown) {
    setDrawnFor(shown);
    if (choseHere(shown)) {
      setMine(shown);
      setTheirs(undefined);
    }
  }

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

  function goOn() {
    setTheirs(undefined);
    // The server may have drawn the other company around the work meanwhile, after a save.
    if (shown !== mine) router.refresh();
  }

  const inView = useEffectEvent((company: InView) => {
    if (company === mine) goOn();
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

  /** The server drew the page, the first time or again. */
  const drawn = useEffectEvent((company: InView) => {
    if (choseHere(company)) {
      chooseHere(undefined);
      tellTabs(company);
    } else if (company !== mine || theirs !== undefined) {
      look();
    }
  });

  useEffect(
    () =>
      onOtherCompany((heard) => {
        look(heard);
      }),
    [],
  );
  useEffect(() => watchFields(document), []);
  useEffect(() => leftFields, [pathname]);
  useEffect(() => {
    drawn(shown);
  }, [shown]);

  return {
    mine,
    theirs,
    pending,
    failure,
    /** Goes on in this tab's own company, which every tab then shows again. */
    stay: () => {
      run({ company: mine }, () => {
        goOn();
        tellTabs(mine);
      });
    },
    /** Changes this tab too, once the person agrees to leave what is not saved. */
    follow: () => {
      if (theirs === undefined) return;
      askBeforeLeaving(() => {
        change(theirs.company);
      });
    },
  };
}
