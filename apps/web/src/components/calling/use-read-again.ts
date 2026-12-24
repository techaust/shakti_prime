'use client';

import { useEffect, useEffectEvent } from 'react';
import { nothingInHand } from '../../calls/auto-open';
import type { CallLogging } from './use-call-logging';

/** How often a calling screen is read again while it is in sight: leads come and go all day. */
export const READ_AGAIN_MS = 60_000;

/**
 * Reads the screen again every minute while it is in sight, and as it comes back into sight: its
 * list each time, and the open lead (`lead`) only while the person has nothing in hand on the page,
 * as a lead that changes under an open question, typed words or a waiting outcome would confuse.
 * Neither read may extend the session (WEB-8): nobody asked for it.
 */
export function useReadAgain(
  { held, sending, picked, saving }: Pick<CallLogging, 'held' | 'sending' | 'picked' | 'saving'>,
  read: { list?: () => void; lead: () => void },
): void {
  const again = useEffectEvent(() => {
    if (document.visibilityState !== 'visible') return;
    read.list?.();
    const waits = held !== null || sending.length > 0 || picked !== undefined || saving;
    if (!waits && nothingInHand()) read.lead();
  });
  useEffect(() => {
    const on = () => {
      again();
    };
    const timer = window.setInterval(on, READ_AGAIN_MS);
    document.addEventListener('visibilitychange', on);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', on);
    };
  }, []);
}
