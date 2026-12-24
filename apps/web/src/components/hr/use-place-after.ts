'use client';

import { useCallback, useEffect, useRef } from 'react';

/**
 * For a button that an act takes away with its row, once the page has read itself again: the
 * keyboard's place then goes to the list the row stood in, and not to the top of the page (WCAG
 * 2.4.3). The answer is called when the act is done.
 */
export function usePlaceAfter(listId: string): () => void {
  const done = useRef(false);
  useEffect(
    () => () => {
      if (!done.current) return;
      requestAnimationFrame(() => {
        if (document.activeElement !== document.body) return;
        (document.getElementById(listId) ?? document.getElementById('main-content'))?.focus();
      });
    },
    [listId],
  );
  return useCallback(() => {
    done.current = true;
  }, []);
}
