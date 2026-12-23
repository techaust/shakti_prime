'use client';

import { useEffect, useRef } from 'react';

/** What a click carries, as the guard reads it. */
type Click = Pick<
  MouseEvent,
  'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'defaultPrevented'
>;
type Anchor = Pick<HTMLAnchorElement, 'href' | 'target'> & {
  hasAttribute: (name: string) => boolean;
};

/**
 * Where a press on a link takes this tab, as a path inside the app; undefined when the page stays
 * (a new tab, a download, a place on the same page) or when the link leaves the app, which the
 * browser asks about itself.
 */
export function leavesFor(click: Click, link: Anchor, here: string): string | undefined {
  if (click.defaultPrevented || click.button !== 0) return undefined;
  if (click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return undefined;
  if ((link.target !== '' && link.target !== '_self') || link.hasAttribute('download')) {
    return undefined;
  }
  const from = new URL(here);
  const to = new URL(link.href, from);
  if (to.origin !== from.origin) return undefined;
  const path = `${to.pathname}${to.search}`;
  return path === `${from.pathname}${from.search}` ? undefined : `${path}${to.hash}`;
}

/**
 * While `active`, a press on a link of the app is held and `onLeave` is given where it goes, so
 * the screen asks first; closing or reloading the tab asks in the browser's own words. The
 * browser's Back button cannot be held.
 */
export function useLeaveGuard(active: boolean, onLeave: (href: string) => void): void {
  const ask = useRef(onLeave);
  useEffect(() => {
    ask.current = onLeave;
  }, [onLeave]);
  useEffect(() => {
    if (!active) return;
    const onClick = (e: MouseEvent) => {
      const link = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement)) return;
      const to = leavesFor(e, link, window.location.href);
      if (to === undefined) return;
      // The app's links leave a prevented click alone, as the browser does.
      e.preventDefault();
      ask.current(to);
    };
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('click', onClick, true);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [active]);
}
