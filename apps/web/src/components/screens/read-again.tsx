'use client';

import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useLayoutEffect, useRef, useTransition } from 'react';

/** Reads the page again from the server. The button goes with the message, and leaves the focus there. */
export function ReadAgain() {
  const t = useTranslations('shell');
  const router = useRouter();
  const [pending, start] = useTransition();
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const own = button.current;
    return () => {
      if (document.activeElement === own) document.getElementById('main-content')?.focus();
    };
  }, []);
  return (
    <Button
      ref={button}
      variant="secondary"
      pending={pending}
      onClick={() => {
        start(() => {
          router.refresh();
        });
      }}
    >
      {t('partRetry')}
    </Button>
  );
}
