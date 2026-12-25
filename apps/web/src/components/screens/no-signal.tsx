'use client';

import { toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { leavesFor, NO_SIGNAL, noSignal } from './leaving';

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
    const say = () => {
      // Said once: by the band of a page of many parts, or by its filters, when one of them does.
      const said = document.querySelector('[data-no-signal]') !== null;
      toast.error(said ? t('noSignalDetail') : t('noSignal'), {
        id: 'no-signal',
        ...(said ? {} : { description: t('noSignalDetail') }),
      });
    };
    const press = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>('a[href]');
      if (link === null || leavesFor(event, link, window.location) === undefined) return;
      if (noSignal()) event.preventDefault();
    };
    window.addEventListener(NO_SIGNAL, say);
    document.addEventListener('click', press, true);
    return () => {
      window.removeEventListener(NO_SIGNAL, say);
      document.removeEventListener('click', press, true);
    };
  }, [t]);
  return null;
}
