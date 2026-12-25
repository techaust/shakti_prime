'use client';

import { useTranslations } from 'next-intl';
import { buttonLook } from '../components/button-look';
import { Button } from '../components/form-button';
import { ScreenMessage } from '../components/screens/screen-message';
import { referenceFromDigest } from '../reference';

/**
 * Any screen that fails unexpectedly (AUDIT M38): the plain sentence, the reference support can
 * look up (logged by `onRequestError` from the same digest), a retry and a way home. The retry
 * reads the screen afresh from the server (`retry`), since `reset` alone renders the same failed
 * answer again and cannot recover once an outage has ended. The way home is a plain link: this
 * screen is in the first load of every page, and Next.js's own link would weigh 3 kB there.
 */
export default function ErrorScreen({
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
    <main className="flex min-h-dvh flex-col justify-center px-4">
      <ScreenMessage
        title={t('title')}
        actions={
          <>
            <Button type="button" onClick={retry ?? reset}>
              {t('retry')}
            </Button>
            <a href="/home" className={buttonLook('secondary')}>
              {t('home')}
            </a>
          </>
        }
      >
        <div className="text-text-muted">
          <p>{t(error.digest === undefined ? 'bodyNoReference' : 'body')}</p>
          {error.digest === undefined ? null : (
            <p className="mt-2 tabular-nums">
              {app('reference', { reference: referenceFromDigest(error.digest) })}
            </p>
          )}
        </div>
      </ScreenMessage>
    </main>
  );
}
