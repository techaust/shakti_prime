'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { companyInView, stayInCompany } from '../../actions/company';
import { addressAfterSwitch } from '../../screens/company-switch';
import { drawnForOthers, lookAgain } from '../screens/company-look';
import {
  chooseHere,
  choseHere,
  onOtherCompany,
  tellTabs,
  type InView,
} from '../screens/company-tabs';
import { afterPause, pressedSince, watchPresses } from '../screens/pause';
import { backToPlace, reloadInPlace } from '../screens/reading-place';
import { settle } from '../screens/settle';
import { askBeforeLeaving } from '../screens/unsaved';
import { useCommand } from '../screens/use-command';
import { workInHand } from '../screens/work-in-hand';
import { firstMoment } from './first-moment';

/** The one company in view, or null for several. */
const oneOf = (companies: readonly number[]): InView =>
  companies.length === 1 ? (companies[0] ?? null) : null;

/**
 * Follows the company the tabs of this browser share (`other-tab-question.tsx`). `shown` is the one
 * the server drew the page for; `mine` the one of what is in hand here, whatever was drawn around
 * it since; and `theirs` the one now chosen in another tab, while the person is asked about it.
 *
 * A page can also come for another company than the frame's, by a link pressed before the tab had
 * caught up. It is not shown (`InViewOnly`), so with nothing in hand it is opened again at once.
 *
 * Neither the question nor another page comes while the person is pressing or typing something: it
 * waits until they pause, and a tab at the back asks only once it is at the front.
 */
export function useOtherTab({ shown }: { shown: InView }) {
  const router = useRouter();
  const [mine, setMine] = useState(shown);
  const [theirs, setTheirs] = useState<{ company: InView } | undefined>();
  const { run, pending, failure } = useCommand(stayInCompany);
  const [drawnFor, setDrawnFor] = useState(shown);
  const callOff = useRef<() => void>(undefined);
  const moment = useRef<ReturnType<typeof firstMoment>>(undefined);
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
    const address = addressAfterSwitch(
      { pathname: path, search },
      { from: mine ?? undefined, to: to ?? undefined },
    );
    // Loaded afresh, not drawn again: a list or a form would keep what it holds of the company left.
    // The same address is loaded again in its place, which brings the person back to where they read.
    if (address === path + search) reloadInPlace();
    else window.location.replace(address);
  }

  function goOn() {
    setTheirs(undefined);
    // The server may have drawn the other company meanwhile: around the work after a save, or alone
    // after a link.
    if (shown !== mine || drawnForOthers()) router.refresh();
  }

  const inView = useEffectEvent((company: InView) => {
    if (company === mine) goOn();
    else if (theirs !== undefined) setTheirs({ company });
    else if (!workInHand()) change(company);
    // At the back it would be answered by the first key pressed on the way back; it looks then.
    else if (document.visibilityState === 'visible') {
      moment.current = firstMoment(() => {
        // Before the key goes on its way, so that it finds the page as it was.
        flushSync(() => {
          setTheirs(undefined);
        });
        lookAgain();
      });
      setTheirs({ company });
    }
  });

  const look = useEffectEvent((heard?: InView) => {
    const page = drawnForOthers();
    if (page === undefined) {
      if (heard === mine && theirs === undefined) return;
    } else if (theirs === undefined && window.navigator.onLine && !workInHand()) {
      change(oneOf(page));
      return;
    }
    callOff.current?.();
    callOff.current = afterPause(() => {
      const asked = performance.now();
      // Not answered (no signal, the sign-in ended): it looks again when the signal is back.
      void settle(() => companyInView()).then((answer) => {
        if (!answer.ok) return;
        if (theirs === undefined && pressedSince(asked)) lookAgain();
        else inView(answer.data.company);
      });
    });
  });

  /** The server drew the page, the first time or again. */
  const drawn = useEffectEvent((company: InView) => {
    if (choseHere(company)) {
      chooseHere(undefined);
      tellTabs(company);
    } else if (company !== mine || theirs !== undefined || drawnForOthers()) {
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
  useEffect(() => {
    backToPlace();
    const stop = watchPresses();
    return () => {
      stop();
      callOff.current?.();
    };
  }, []);
  useEffect(() => {
    drawn(shown);
  }, [shown]);
  const asking = theirs !== undefined;
  useEffect(
    () => () => {
      if (asking) moment.current?.stop();
    },
    [asking],
  );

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
      // A press in the question's first moment was not meant for it, and this one gives work up.
      if (theirs === undefined || moment.current?.isNow()) return;
      askBeforeLeaving(() => {
        change(theirs.company);
      });
    },
  };
}
