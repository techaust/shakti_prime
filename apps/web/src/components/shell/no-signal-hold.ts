'use client';

import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react';

/** What a person chose in a list's row, by the name each has in the address; an empty text takes it off. */
export type Choice = Readonly<Record<string, string>>;

/** How often it is tried again whether the signal is back; the browser says so too, at times too early. */
const TRY_AGAIN_MS = 3000;

/** Whether the app can be reached: any answer will do. */
const reached = () =>
  fetch('/api/v1/health', { cache: 'no-store' }).then(
    () => true,
    () => false,
  );

/** The part of the browser's Navigation API this needs, which not every browser has. */
interface Leaving extends Event {
  navigationType: string;
  destination: { url: string; sameDocument: boolean };
}

/**
 * Keeps a choice that cannot be asked for, with no signal, until there is one again. The router
 * would hand its address to the browser, whose own error page would take the place of the list and
 * of what was typed. A phone often says that it is online when nothing arrives: there the router
 * tries first, and the page is kept as it is about to be left for the address in `asking`.
 */
export function useNoSignalHold(
  asking: RefObject<{ choice: Choice; address: string } | undefined>,
  /** Asks for a choice; `anew` when the router gave the page up and only the browser can open it. */
  send: (choice: Choice, anew: boolean) => void,
) {
  const [held, setHeld] = useState<Choice>();
  const anew = useRef(false);
  const isHeld = held !== undefined;

  useEffect(() => {
    // The router leaves the page while React draws, where nothing may be set yet and no effect event
    // may run.
    const keep = (event: Event) => {
      const { navigationType, destination } = event as Leaving;
      const { current } = asking;
      if (current === undefined || navigationType !== 'replace' || !event.cancelable) return;
      if (destination.sameDocument) return;
      if (destination.url !== new URL(current.address, window.location.href).href) return;
      event.preventDefault();
      anew.current = true;
      window.setTimeout(setHeld, 0, current.choice);
    };
    const { navigation } = window as { navigation?: EventTarget };
    navigation?.addEventListener('navigate', keep);
    return () => {
      navigation?.removeEventListener('navigate', keep);
    };
  }, [asking]);

  const letGo = useEffectEvent(() => {
    if (held === undefined) return;
    setHeld(undefined);
    send(held, anew.current);
  });
  useEffect(() => {
    if (!isHeld) return;
    let here = true;
    const look = () => {
      void reached().then((yes) => {
        if (yes && here) letGo();
      });
    };
    look();
    const again = window.setInterval(look, TRY_AGAIN_MS);
    window.addEventListener('online', look);
    return () => {
      here = false;
      window.clearInterval(again);
      window.removeEventListener('online', look);
    };
  }, [isHeld]);

  return { held, hold: setHeld };
}
