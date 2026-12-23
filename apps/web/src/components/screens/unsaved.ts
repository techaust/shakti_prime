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
 * nothing before then. A caller whose step can fail and leave the person on the page returns its
 * promise, and what is unsaved is asked about again once that has settled.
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

const parts = new Set<UnsavedPart>();

/** Registers a part while it holds unsaved changes; the answer takes it off again. */
export function holdUnsaved(part: UnsavedPart): () => void {
  parts.add(part);
  return () => {
    parts.delete(part);
  };
}

/** Runs `go`, which leaves the page, once nothing unsaved is lost by it or the person agrees. */
export function askBeforeLeaving(go: () => unknown): void {
  // One question for the page, however many of its parts hold changes.
  const asker = [...parts].find((part) => !part.givenUp);
  if (asker === undefined) {
    go();
    return;
  }
  asker.ask(() => {
    const mark = (givenUp: boolean) => {
      for (const part of parts) part.givenUp = givenUp;
    };
    mark(true);
    const going = go();
    if (!(going instanceof Promise)) return;
    const settled = () => {
      mark(false);
    };
    going.then(settled, settled);
  });
}
