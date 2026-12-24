'use client';

import { useEffect, useRef, type RefObject } from 'react';

/**
 * Moves the focus to the page's heading when a form changes what it asks (`view`), so that a
 * screen reader reads the new heading and Tab goes on from it. Never when the page first opens.
 */
export function useHeadingFocus(view: string): RefObject<HTMLHeadingElement | null> {
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(view);
  useEffect(() => {
    if (shown.current === view) return;
    shown.current = view;
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [view]);
  return heading;
}
