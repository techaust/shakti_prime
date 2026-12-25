'use client';

import { useEffect, useEffectEvent } from 'react';
import { HISTORY_MOVE } from '../screens/history-first';

/*
 * Back closes what fills the screen: the search, the notices, Help and a phone's menu. Each is no
 * page, so Back would leave the page under it, and close an app that has no page before it. So as
 * one opens the page is written into the history once more, with a mark; Back then lands on the page
 * itself, which stays as it was, and closes what stood over it. The mark stays when a panel is closed
 * another way or left by a link, and Back passes over it, as if it had never been.
 *
 * It comes with the parts themselves, which load when they are opened, and so costs no page anything.
 */

const MARK = 'shaktiPanel';

/** Closes what is open. */
let closeOpen: (() => void) | undefined;
/** The address and the length of the history when the marked entry was last the current one. */
let markedAt: { address: string; entries: number } | undefined;

const isMarked = () =>
  (window.history.state as Readonly<Record<string, unknown>> | null)?.[MARK] === true;
const samePlace = (a: Readonly<{ address: string; entries: number }> | undefined) =>
  a?.address === window.location.href && a.entries === window.history.length;
const here = () => ({ address: window.location.href, entries: window.history.length });

/** The person went back or forward: this hears of it before the router does. */
function moved(event: Event) {
  const from = markedAt;
  markedAt = isMarked() ? here() : undefined;
  // From the marked entry to the page it stands for; anywhere else is no business of a panel's.
  if (from === undefined || markedAt !== undefined) return;
  if (!samePlace(from)) return;
  // It is the page already on the screen, so the router has nothing to do.
  event.preventDefault();
  if (closeOpen === undefined) window.history.back();
  else closeOpen();
}

let listening = false;

/** While `open`, Back calls `close` and the page under the panel stays. */
export function useBackCloses(open: boolean, close: () => void): void {
  const onBack = useEffectEvent(close);
  useEffect(() => {
    if (!open) return;
    if (!listening) window.addEventListener(HISTORY_MOVE, moved);
    listening = true;
    // The router's own state goes with it, so that it can draw the page when Back lands here.
    // A page read afresh meanwhile has written over the mark, not over the place.
    if (!isMarked() && !samePlace(markedAt)) {
      window.history.pushState({ ...(window.history.state as object | null), [MARK]: true }, '');
    }
    markedAt = here();
    const mine = () => {
      onBack();
    };
    closeOpen = mine;
    return () => {
      if (closeOpen === mine) closeOpen = undefined;
    };
  }, [open]);
}
