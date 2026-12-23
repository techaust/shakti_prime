'use client';

import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { leavesFor } from './leaving';

/** The part of the browser's Navigation API this uses; a browser without it has no `navigation`. */
interface BrowserNavigation extends EventTarget {
  traverseTo: (key: string) => unknown;
}
interface NavigateEvent extends Event {
  navigationType: string;
  destination: { key: string };
}

/**
 * Asks before a page with unsaved changes is left: by a link inside the app and by Back or
 * Forward (`asking`, shown with `LeaveQuestion`), and by closing or reloading the tab, where the
 * browser asks in its own words. A browser that does not let a page hold Back leaves at once.
 */
export function useLeaveGuard(unsaved: boolean) {
  const router = useRouter();
  const [go, setGo] = useState<(() => void) | undefined>();
  const leaving = useRef(false);

  useEffect(() => {
    if (!unsaved) return;
    const { navigation } = window as { navigation?: BrowserNavigation };
    const ask = (event: Event, next: () => void) => {
      event.preventDefault();
      setGo(() => next);
    };
    const onUnload = (event: BeforeUnloadEvent) => {
      if (!leaving.current) event.preventDefault();
    };
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement)) return;
      const to = leavesFor(event, link, window.location.href);
      if (to === undefined) return;
      // Before React hears of the click, so the link itself does not go there.
      event.stopPropagation();
      ask(event, () => {
        router.push(to as Route);
      });
    };
    const onNavigate = (event: Event) => {
      const { navigationType, destination } = event as NavigateEvent;
      if (leaving.current || navigationType !== 'traverse' || !event.cancelable) return;
      ask(event, () => {
        navigation?.traverseTo(destination.key);
      });
    };
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('click', onClick, true);
    navigation?.addEventListener('navigate', onNavigate);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('click', onClick, true);
      navigation?.removeEventListener('navigate', onNavigate);
    };
  }, [unsaved, router]);

  return {
    asking: go !== undefined,
    stay: () => {
      setGo(undefined);
    },
    leave: () => {
      leaving.current = true;
      setGo(undefined);
      go?.();
    },
  };
}
