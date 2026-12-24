'use client';

import { useEffect, useRef } from 'react';

/** What the guard reads of a press on a link, and of the link itself. */
export interface LinkPress {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}
export interface PressedLink {
  href: string;
  target: string;
  download: boolean;
}

/**
 * Where a press on a link takes the person within the app, or undefined when this screen stays:
 * a press that opens another tab or a download, a link to another site (the browser itself asks
 * before that) or one to the page they are on.
 */
export function leavingHref(press: LinkPress, link: PressedLink, here: URL): string | undefined {
  if (press.button !== 0 || press.metaKey || press.ctrlKey || press.shiftKey || press.altKey) {
    return undefined;
  }
  if (link.download || (link.target !== '' && link.target !== '_self')) return undefined;
  if (!URL.canParse(link.href, here)) return undefined;
  const to = new URL(link.href, here);
  if (to.origin !== here.origin) return undefined;
  if (to.pathname === here.pathname && to.search === here.search) return undefined;
  return `${to.pathname}${to.search}${to.hash}`;
}

/**
 * Asks before unsaved work is left, while `unsaved`: `onAsk` is called with the address of a link
 * pressed anywhere in the app, or with undefined for the browser's Back, and the person stays
 * until the screen answers. Closing or reloading the page gets the browser's own question, where the
 * browser has one: Safari on an iPhone is known not to ask, so there a reload loses the work. Back is
 * held by an entry of this page's own in the history, taken out again once nothing is unsaved.
 */
export function useLeaveGuard(unsaved: boolean, onAsk: (href: string | undefined) => void): void {
  const ask = useRef(onAsk);
  useEffect(() => {
    ask.current = onAsk;
  });
  useEffect(() => {
    if (!unsaved) return;
    const path = window.location.pathname;
    window.history.pushState(null, '');

    const back = () => {
      if (window.location.pathname !== path) return;
      window.history.pushState(null, '');
      ask.current(undefined);
    };
    const press = (e: MouseEvent) => {
      if (e.defaultPrevented || !(e.target instanceof Element)) return;
      const link = e.target.closest('a');
      if (link === null || link.getAttribute('href') === null) return;
      const href = leavingHref(
        e,
        { href: link.href, target: link.target, download: link.hasAttribute('download') },
        new URL(window.location.href),
      );
      if (href === undefined) return;
      // Before the link's own handler, which then changes no page until the person has answered; it
      // still runs, so a menu that closes on a press closes, on a phone too.
      e.preventDefault();
      ask.current(href);
    };
    const unload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('popstate', back);
    window.addEventListener('click', press, true);
    window.addEventListener('beforeunload', unload);
    return () => {
      window.removeEventListener('popstate', back);
      window.removeEventListener('click', press, true);
      window.removeEventListener('beforeunload', unload);
      // Still on this page: the held entry goes, so Back leaves it in one press again.
      if (window.location.pathname === path) window.history.back();
    };
  }, [unsaved]);
}
