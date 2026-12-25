'use client';

import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { noticeCount } from '../../actions/notifications';
import { BELL_POLL_MS } from '../../screens/bell';
import { CountBadge } from '../shell/count-badge';
import type { CompanyOption } from '../shell/menu-triggers';
import { ShellIcon } from '../shell/shell-icon';
import { preload, useShellPart } from '../shell/shell-part';

/** The centre is not part of a page's first load: it is fetched when the bell is first pressed. */
const loadPanel = () => import('./notification-panel').then((m) => m.NotificationPanel);
const preloadPanel = preload(loadPanel);

/**
 * The bell in the top bar (docs/03-roadmap-appendix/phase1.md §8.1) with the unread count, asked for again
 * every 15 seconds while the page is in view and at once when it comes back into view (the polling
 * of DECISIONS 29-09-2026, until Realtime). Pressing it opens the notification centre.
 */
export function NotificationBell({
  initial,
  companies,
}: {
  initial: number | null;
  /** The person's companies, whose names a notice says. */
  companies: readonly CompanyOption[];
}) {
  const t = useTranslations('notifications');
  const [count, setCount] = useState(initial);
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const { open, setOpen, show, draw, waiting } = useShellPart('notices', loadPanel);

  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const result = await noticeCount();
        if (alive && result.ok) setCount(result.data.unread);
      } catch {
        // A missed read waits for the next one; the count stays as it was.
      }
    };
    const timer = window.setInterval(() => void refresh(), BELL_POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const label =
    count === null || count === 0
      ? t('bell')
      : count >= 100
        ? t('bellMoreLabel')
        : t('bellUnread', { count });
  return (
    <>
      <Button
        ref={setButton}
        variant="ghost"
        size="icon"
        className="relative"
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        pending={waiting}
        onPointerEnter={preloadPanel}
        onFocus={preloadPanel}
        onClick={show}
      >
        <ShellIcon name="notifications" />
        {count === null || count === 0 ? null : (
          <CountBadge testId="bell-count">
            {count >= 100 ? t('bellMore') : String(count)}
          </CountBadge>
        )}
      </Button>
      {draw({
        open,
        companies,
        returnFocusTo: () => [button],
        onOpenChange: setOpen,
        onUnreadChange: (change) => {
          setCount((current) => (current === null ? current : change(current)));
        },
      })}
    </>
  );
}
