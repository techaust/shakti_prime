'use client';

import { createContext, useEffect, type ReactNode } from 'react';
import { errorWords } from './error-words';

/** The address of the page's file of error sentences; undefined on the public pages, which have none. */
export const ErrorWordsHref = createContext<string | undefined>(undefined);

/** How long the browser may put off the quiet request while it is busy. */
const QUIET_MS = 2_000;

function whenQuiet(then: () => void): () => void {
  // Safari has no idle callback.
  if (typeof requestIdleCallback === 'undefined') {
    const timer = setTimeout(then, QUIET_MS);
    return () => {
      clearTimeout(timer);
    };
  }
  const idle = requestIdleCallback(then, { timeout: QUIET_MS });
  return () => {
    cancelIdleCallback(idle);
  };
}

/**
 * Names the file of error sentences for the screens inside, and asks for it once the page stands,
 * so it is there before most first presses; again when the connection comes back, if it could not
 * be had before.
 */
export function ErrorWordsFile({ href, children }: { href: string; children: ReactNode }) {
  useEffect(() => {
    errorWords.name(href);
    let stopWaiting: (() => void) | undefined;
    const ask = () => {
      stopWaiting = whenQuiet(() => void errorWords.ask());
    };
    if (document.readyState === 'complete') ask();
    else window.addEventListener('load', ask, { once: true });
    const online = () => void errorWords.ask();
    window.addEventListener('online', online);
    return () => {
      stopWaiting?.();
      window.removeEventListener('load', ask);
      window.removeEventListener('online', online);
    };
  }, [href]);
  return <ErrorWordsHref value={href}>{children}</ErrorWordsHref>;
}
