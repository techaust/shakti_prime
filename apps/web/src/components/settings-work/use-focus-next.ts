'use client';

import { useCallback, useEffect, useRef } from 'react';

/**
 * Moves the keyboard's place to an element that the change just made will draw or move, by its id:
 * a row that is added, the next one after a row that goes, a box that is wrong. It waits for the
 * drawing itself, not for a moment that may come too soon on a slow phone.
 */
export function useFocusNext(): (id: string) => void {
  const next = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (next.current === undefined) return;
    const element = document.getElementById(next.current);
    if (element === null) return;
    next.current = undefined;
    element.focus();
  });
  return useCallback((id: string) => {
    next.current = id;
  }, []);
}
