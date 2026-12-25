'use client';

import { useEffect } from 'react';
import { noticeCount } from '../../actions/notifications';
import { BELL_POLL_MS } from '../../screens/bell';
import { settle } from '../screens/settle';

/**
 * Asks for the bell's count again, every 15 seconds while the page is in view and at once when it
 * comes back into view. An answer for somebody who signed in since is not counted here, and is one
 * of the ways the page learns of them (`settle()`).
 */
export function UnreadCount({ onCount }: { onCount: (unread: number) => void }) {
  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      if (document.visibilityState !== 'visible') return;
      const result = await settle(noticeCount);
      // A missed read waits for the next one; the count stays as it was.
      if (alive && result.ok) onCount(result.data.unread);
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
  }, [onCount]);
  return null;
}
