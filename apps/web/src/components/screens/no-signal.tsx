'use client';

import { toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect } from 'react';
import { leavesFor } from './leaving';

/**
 * Whether there is no signal to go anywhere with, which it then says. For what opens a page by
 * itself, as the guard of unsaved work does after Leave.
 */
export function useNoSignal(): () => boolean {
  const t = useTranslations('app');
  return useCallback(() => {
    if (window.navigator.onLine) return false;
    toast.error(t('noSignal'), { id: 'no-signal', description: t('noSignalDetail') });
    return true;
  }, [t]);
}

/**
 * Keeps the page when a link of the app is pressed with no signal, and says so: the browser would
 * put its own error page in place of the app, and the person would lose their place. The link works
 * again once there is a signal. Once for every link of the BOS, the menu's and a page's own.
 *
 * It hears a press after the guard of unsaved work (`useLeaveGuard()`, on the window), whose
 * question comes first, and before the link itself, which then goes nowhere.
 */
export function NoSignalGuard() {
  const noSignal = useNoSignal();
  useEffect(() => {
    const press = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>('a[href]');
      if (link === null || leavesFor(event, link, window.location) === undefined) return;
      if (noSignal()) event.preventDefault();
    };
    document.addEventListener('click', press, true);
    return () => {
      document.removeEventListener('click', press, true);
    };
  }, [noSignal]);
  return null;
}
