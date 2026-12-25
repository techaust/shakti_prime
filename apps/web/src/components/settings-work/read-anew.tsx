'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { unsavedParts } from '../screens/unsaved';

/** The readings that stood on the page in this tab, by the mark each came with. */
const stood = new Set<string>();

/**
 * Shows a form only on a reading that is new. Back and Forward put the page before on the screen as
 * it was read then, so a form opened by them would hold the setting as it was before the person's
 * own save, and the next save would be refused for that. A reading that stood on the page before is
 * known by its mark, `read`: `loading` stands in the form's place while the page is read again.
 *
 * The browser can also keep a whole page and give it back as it was left. It is read again too,
 * unless something typed on it is not saved: that stays, and its save says what changed meanwhile
 * as it does on any page left open (`FormFailure`).
 */
export function ReadAnew({
  read,
  loading,
  children,
}: {
  /** This reading's own mark, another one each time the server reads the page. */
  read: string;
  loading: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations('settingsWork');
  const router = useRouter();
  const [old, setOld] = useState(() => (stood.has(read) ? read : undefined));
  const [offline, setOffline] = useState(false);
  const waiting = old === read;

  useEffect(() => {
    stood.add(read);
    const back = (event: PageTransitionEvent) => {
      const typed = [...unsavedParts].some((part) => !part.givenUp);
      if (event.persisted && !typed) setOld(read);
    };
    window.addEventListener('pageshow', back);
    return () => {
      window.removeEventListener('pageshow', back);
    };
  }, [read]);

  useEffect(() => {
    if (!waiting) return;
    const readAgain = () => {
      setOffline(false);
      router.refresh();
    };
    // With no signal the browser would put its own error page here, so it waits for one.
    if (window.navigator.onLine) {
      readAgain();
      return;
    }
    setOffline(true);
    window.addEventListener('online', readAgain, { once: true });
    return () => {
      window.removeEventListener('online', readAgain);
    };
  }, [waiting, router]);

  if (!waiting) return children;
  return offline ? <p role="status">{t('formOffline')}</p> : loading;
}
