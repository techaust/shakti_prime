'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { HISTORY_MOVE } from './history-first';
import type { LeaveQuestion, LeaveWords } from './leave-question';
import { leavesFor } from './leaving';
import { askBeforeLeaving, unsavedParts, type UnsavedPart } from './unsaved';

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
 * Back is held by undoing it: `history-first.ts` tells the guard before the router, so the page
 * and what was typed stay, and the guard goes back to where they were. Holding the press itself
 * works once for each press on the page, and an entry of the page's own is passed over by Chrome's
 * button on the second Back, so either loses the changes to a person who presses Back twice.
 *
 * A page that saves by itself passes `goOnceSaved`: when nothing is unsaved any more, what was
 * asked for goes ahead without an answer, as nothing is lost by it.
 */
export function useLeaveGuard(
  unsaved: boolean,
  {
    goOnceSaved = false,
    words,
  }: {
    goOnceSaved?: boolean;
    /** The question's own words, where what is lost is no change of a form. */
    words?: LeaveWords | undefined;
  } = {},
): {
  ask: (leave: () => void) => void;
  question: ReactNode;
} {
  const router = useRouter();
  const [leaving, setLeaving] = useState<(() => void) | undefined>();
  const [Question, setQuestion] = useState<typeof LeaveQuestion | undefined>();

  function stay() {
    setLeaving(undefined);
  }

  // Its code comes as the screen opens, since with no signal it could not come when it is asked;
  // if it did not, each press asks for it again, and it is shown once it is here.
  useEffect(() => {
    import('./leave-question').then(
      (m) => {
        setQuestion(() => m.LeaveQuestion);
      },
      () => undefined,
    );
  }, [leaving]);

  useEffect(() => {
    if (!unsaved) return;
    const part: UnsavedPart = {
      ask: (then) => {
        setLeaving(() => then);
      },
      givenUp: false,
    };
    unsavedParts.add(part);

    const { navigation } = window as { navigation?: BrowserNavigation };
    const place = () => navigation?.currentEntry?.index ?? 0;
    const address = () => window.location.href.split('#')[0];
    const page = address();
    let home = place();
    const listeners = new AbortController();
    const { signal } = listeners;

    window.addEventListener(
      HISTORY_MOVE,
      (event) => {
        if (part.givenUp || event.defaultPrevented) return;
        event.preventDefault();
        if (address() === page) {
          // Returned, which the router need not hear, as it never heard the page was left; or moved
          // to another place on it.
          home = place();
          return;
        }
        // Without the Navigation API Forward cannot be told from Back, so it is taken for it.
        const by = place() - home || -1;
        window.history.go(-by);
        askBeforeLeaving(() => {
          window.history.go(by);
        });
      },
      { signal },
    );
    window.addEventListener(
      'click',
      (event) => {
        const link =
          event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]');
        const to = link && !part.givenUp && leavesFor(event, link, window.location);
        if (!to) return;
        // The link still hears the click, so a menu that closes on one closes; it goes nowhere.
        event.preventDefault();
        askBeforeLeaving(() => {
          router.push(to);
        });
      },
      { capture: true, signal },
    );
    window.addEventListener(
      'beforeunload',
      (event) => {
        if (!part.givenUp) event.preventDefault();
      },
      { signal },
    );
    return () => {
      listeners.abort();
      unsavedParts.delete(part);
      setLeaving(undefined);
    };
  }, [unsaved, router]);

  // `leaving` is still what was asked for in the drawing that finds nothing unsaved; the clean-up
  // above takes it away for the next one.
  useEffect(() => {
    if (goOnceSaved && !unsaved) leaving?.();
  }, [goOnceSaved, unsaved, leaving]);

  return {
    ask: (then) => {
      if (unsaved) setLeaving(() => then);
      else then();
    },
    question:
      leaving && Question ? (
        <Question
          words={words}
          onStay={stay}
          onLeave={() => {
            stay();
            leaving();
          }}
        />
      ) : null,
  };
}
