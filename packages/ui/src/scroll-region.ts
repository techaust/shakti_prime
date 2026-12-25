'use client';

import { useEffect, useState } from 'react';

/** The sides of a scrolling element where more of it stands out of sight. */
export interface HiddenSides {
  left: boolean;
  right: boolean;
}
const NONE: HiddenSides = { left: false, right: false };

/** A cell's empty edge (`px-3`): with no more than this out of sight, every word is in sight. */
const EDGE_PX = 12;

/**
 * Whether an element scrolls (its content is wider or taller than its box), watched as its size
 * and content change. A region that scrolls takes focus so the keyboard can scroll it (WCAG
 * 2.1.1); one that does not, such as a board laid out in a column on a phone, is no tab stop.
 * Returns a callback ref for the element, the answer, and the sides more of it is hidden at, which
 * are none until it is measured. Until the element is measured the answer is yes, so the server's
 * page and a page still loading keep the region reachable.
 */
export function useScrolls(): [(el: HTMLElement | null) => void, boolean, HiddenSides] {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [scrolls, setScrolls] = useState(true);
  const [sides, setSides] = useState(NONE);
  useEffect(() => {
    if (element === null) return;
    const check = () => {
      setScrolls(
        element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight,
      );
      const left = element.scrollLeft > EDGE_PX;
      const right = element.scrollWidth - element.clientWidth - element.scrollLeft > EDGE_PX;
      setSides((was) => (was.left === left && was.right === right ? was : { left, right }));
    };
    check();
    element.addEventListener('scroll', check, { passive: true });
    const resized = new ResizeObserver(check);
    resized.observe(element);
    const changed = new MutationObserver(check);
    changed.observe(element, { childList: true, subtree: true });
    return () => {
      element.removeEventListener('scroll', check);
      resized.disconnect();
      changed.disconnect();
    };
  }, [element]);
  return [setElement, scrolls, sides];
}
