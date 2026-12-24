'use client';

import { useCallback, useEffect, useRef, type RefObject } from 'react';

/**
 * Keeps the keyboard's place in a sheet's action bar. A finished action often takes its own button
 * away when the sheet reloads, and focus would fall to the top of the page. After `acted()`, once
 * the reloaded `facts` arrive with focus lost, it goes to the bar's first action that is left, or
 * to the bar itself when none is. Focus the person has moved meanwhile stays where it is.
 */
export function useKeptPlace(facts: unknown): {
  bar: RefObject<HTMLDivElement | null>;
  acted: () => void;
} {
  const bar = useRef<HTMLDivElement>(null);
  const waiting = useRef(false);
  const acted = useCallback(() => {
    waiting.current = true;
  }, []);
  useEffect(() => {
    if (!waiting.current) return;
    waiting.current = false;
    if (document.activeElement !== null && document.activeElement !== document.body) return;
    const next = bar.current?.querySelector<HTMLElement>('a[href], button:not(:disabled)');
    (next ?? bar.current)?.focus();
  }, [facts]);
  return { bar, acted };
}
