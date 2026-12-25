'use client';

import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { ScreenMessage } from '../../components/screens/screen-message';
import { referenceFromDigest } from '../../reference';

/**
 * A BOS screen that fails unexpectedly, shown inside the app shell: the sidebar, company switcher
 * and search stay, so one failed list does not take the rest of the app with it. The same plain
 * sentence and reference as the root error screen (AUDIT M38), a retry that reads the screen
 * afresh from the server, and a way home. Nothing technical reaches the page.
 */
export default function BosErrorScreen({
  error,
  reset,
  retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  /** Reads the screen again from the server, then clears the error (Next.js 16). */
  retry?: () => void;
}) {
  const t = useTranslations('errorPage');
  const app = useTranslations('app');
  return (
    <ScreenMessage
      title={t('title')}
      actions={
        <>
          <Button onClick={retry ?? reset}>{t('retry')}</Button>
          <Button variant="secondary" asChild>
            <Link href="/home">{t('home')}</Link>
          </Button>
        </>
      }
    >
      <div role="alert" className="text-text-muted">
        <p>{t(error.digest === undefined ? 'bodyNoReference' : 'body')}</p>
        {error.digest === undefined ? null : (
          <p className="mt-2 tabular-nums">
            {app('reference', { reference: referenceFromDigest(error.digest) })}
          </p>
        )}
      </div>
    </ScreenMessage>
  );
}
