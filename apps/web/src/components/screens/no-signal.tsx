'use client';

import { toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { leavingHref } from './leave-guard';

/**
 * Keeps the page when a link of the app is pressed with no signal, and says so: the browser would
 * put its own error page in place of the app, and the person would lose their place. The link works
 * again once there is a signal. Once for every link of the BOS, the menu's and a page's own.
 *
 * It hears a press after the guard of unsaved work (`useLeaveGuard()`, on the window), whose
 * question comes first, and before the link itself, which then goes nowhere.
 */
export function NoSignalGuard() {
  const t = useTranslations('app');
  useEffect(() => {
    const press = (event: MouseEvent) => {
      if (window.navigator.onLine || event.defaultPrevented) return;
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>('a[href]');
      if (link === null) return;
      const to = leavingHref(
        event,
        { href: link.href, target: link.target, download: link.hasAttribute('download') },
        new URL(window.location.href),
      );
      if (to === undefined) return;
      event.preventDefault();
      toast.error(t('noSignal'), { id: 'no-signal', description: t('noSignalDetail') });
    };
    document.addEventListener('click', press, true);
    return () => {
      document.removeEventListener('click', press, true);
    };
  }, [t]);
  return null;
}
