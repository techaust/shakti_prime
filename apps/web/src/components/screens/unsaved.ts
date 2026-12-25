/**
 * What on the page is changed and not saved, kept in one place so that whatever leaves the page
 * can ask first. A screen says it with `useLeaveGuard(unsaved)`, which registers here while
 * something is unsaved and asks for links, Back, Forward and the closing of the tab by itself.
 *
 * What the guard cannot see asks here instead: the company switcher and Sign out (server
 * actions), the search palette and voice (`router.push`), and a screen's own `router.back()`.
 * Each passes what it was about to do to `askBeforeLeaving()`, after closing its own menu:
 *
 *     askBeforeLeaving(() => switchTo(company));
 *
 * It runs at once when nothing is unsaved. Otherwise the screen shows its question, and it runs
 * only when the person presses Leave; on Keep editing it never runs, so the caller changes
 * nothing before then. A step that can fail and leave the person on the page calls the function it
 * is given when it did, so that what is still unsaved is asked about again:
 *
 *     askBeforeLeaving(async (stayed) => {
 *       const result = await switchEntity(form);
 *       if (result.error !== undefined) stayed();
 *     });
 *
 * This file has no React in it and nothing else to load, so the shell can import it on every page.
 */

/** A part of the page that holds changes nobody has saved. */
export interface UnsavedPart {
  /** Shows the part's question, and runs `leave` if the person gives the changes up. */
  ask: (leave: () => void) => void;
  /** The person said to leave the changes, so nothing asks about them again. */
  givenUp: boolean;
}

/** The parts with unsaved changes now; `useLeaveGuard` adds and takes off its own. */
export const unsavedParts = new Set<UnsavedPart>();

/** What a page holds back for a moment, or has sent without an answer yet (`held-action.ts`). */
export interface HeldPresses {
  /**
   * Sends what is held and runs `leave` once every answer has come and said yes; otherwise the
   * page asks the person, and `leave` runs when they go all the same.
   */
  sendFirst: (leave: () => void) => void;
}

/** The parts of the page with a press that waits or is on its way. */
export const heldPresses = new Set<HeldPresses>();

/**
 * Runs `go`, which leaves the page, once nothing unsaved is lost by it or the person agrees, and
 * once what the page holds back has been sent and answered: after a sign-out or in another
 * company the same press would be refused.
 */
export function askBeforeLeaving(go: (stayed: () => void) => void): void {
  const mark = (givenUp: boolean) => {
    for (const part of unsavedParts) part.givenUp = givenUp;
  };
  const leave = () => {
    mark(true);
    go(() => {
      mark(false);
    });
  };
  // One question for the page, however many of its parts hold changes.
  const asker = [...unsavedParts].find((part) => !part.givenUp);
  const sendThenLeave = () => {
    const first = [...heldPresses].reduceRight<() => void>(
      (next, held) => () => {
        held.sendFirst(next);
      },
      leave,
    );
    first();
  };
  if (asker) asker.ask(sendThenLeave);
  else sendThenLeave();
}

/** Whether the person has said to leave what is unsaved and the page is about to go. */
export const leaving = (): boolean => [...unsavedParts].some((part) => part.givenUp);
