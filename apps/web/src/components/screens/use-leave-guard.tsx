'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import type { LeaveQuestion } from './confirm-dialog';
import { leavesFor } from './leaving';
import { askBeforeLeaving, holdUnsaved, type UnsavedPart } from './unsaved';

/** The part of the browser's Navigation API this uses; an older browser has no `navigation`. */
interface BrowserNavigation {
  currentEntry: { index: number } | null;
}

/**
 * Asks before changes nobody has saved are lost, while `unsaved`: by a link of the app, by Back
 * or Forward however often they are pressed, by whatever else calls `askBeforeLeaving()`
 * (`unsaved.ts`), and by closing or reloading the tab, where the browser asks in its own words
 * (Safari on an iPhone is known not to).
 *
 * The screen shows `question` anywhere outside a form. For what drops the changes without leaving
 * the page (another company's list, a Back to list button) it calls `ask` with what to do then,
 * which runs at once when nothing is unsaved.
 *
 * Back is held by undoing it. A page may hold one Back for each press on it, and an entry it adds
 * to the history by itself is passed over by the browser's button, so neither lasts for two in a
 * row. The changes are still here when Back has landed on another page of the app, because the
 * router has not heard of it yet: the guard hears first, keeps it from the router and returns.
 */
export function useLeaveGuard(unsaved: boolean): {
  ask: (leave: () => void) => void;
  question: ReactNode;
} {
  const t = useTranslations('common.unsaved');
  const router = useRouter();
  const held = useRef<UnsavedPart | undefined>(undefined);
  const [leaving, setLeaving] = useState<(() => void) | undefined>();
  const [Question, setQuestion] = useState<typeof LeaveQuestion | undefined>();

  function stay() {
    setLeaving(undefined);
  }
  function leave() {
    setLeaving(undefined);
    if (held.current !== undefined) held.current.givenUp = true;
    leaving?.();
  }

  // Its code comes with the first change, since with no signal it could not come when it is asked.
  // Asked with no signal since before that change, the browser's own question stands in.
  const notArrived = useEffectEvent(() => {
    if (leaving === undefined) return;
    if (window.confirm(`${t('title')}\n\n${t('body')}`)) leave();
    else stay();
  });
  useEffect(() => {
    if (!unsaved) return;
    import('./confirm-dialog').then(
      (m) => {
        setQuestion(() => m.LeaveQuestion);
      },
      () => {
        notArrived();
      },
    );
  }, [unsaved, leaving]);

  useEffect(() => {
    if (!unsaved) return;
    const part: UnsavedPart = {
      ask: (then) => {
        setLeaving(() => then);
      },
      givenUp: false,
    };
    held.current = part;
    const release = holdUnsaved(part);

    const { navigation } = window as { navigation?: BrowserNavigation };
    const place = () => navigation?.currentEntry?.index;
    const address = () => window.location.pathname + window.location.search;
    const page = address();
    let home = place();
    let away = false;

    const onPopState = (event: PopStateEvent) => {
      if (part.givenUp) return;
      if (address() === page) {
        // Returned: the router never heard that the page was left. Or a jump within the page.
        if (away) event.stopImmediatePropagation();
        else home = place();
        away = false;
        return;
      }
      event.stopImmediatePropagation();
      away = true;
      const here = place();
      // Without the Navigation API a press on Forward cannot be told from Back, so it is taken for it.
      const by = home === undefined || here === undefined ? -1 : here - home;
      window.history.go(-by);
      askBeforeLeaving(() => {
        window.history.go(by);
      });
    };
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (part.givenUp || !(link instanceof HTMLAnchorElement)) return;
      const to = leavesFor(event, link, window.location.href);
      if (to === undefined) return;
      // The link still hears the click, so a menu that closes on one closes; it goes nowhere.
      event.preventDefault();
      askBeforeLeaving(() => {
        router.push(to);
      });
    };
    const onUnload = (event: BeforeUnloadEvent) => {
      if (!part.givenUp) event.preventDefault();
    };
    // Before the router and React hear of either.
    window.addEventListener('popstate', onPopState, true);
    window.addEventListener('click', onClick, true);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('popstate', onPopState, true);
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('beforeunload', onUnload);
      release();
      held.current = undefined;
      setLeaving(undefined);
    };
  }, [unsaved, router]);

  return {
    ask: (then) => {
      if (unsaved) setLeaving(() => then);
      else then();
    },
    question:
      leaving === undefined || Question === undefined ? null : (
        <Question onStay={stay} onLeave={leave} />
      ),
  };
}
