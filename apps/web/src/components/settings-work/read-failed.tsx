'use client';

import { FailedState } from '@shakti/ui/failed-state';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import type { CommandFailure } from '../screens/use-command';

/**
 * Stands in the place of a setting that could not be read: nothing older stays under the name on
 * the page, nothing can be changed, and Try again reads it once more.
 */
export function ReadFailed({ failure }: { failure: CommandFailure | undefined }) {
  const t = useTranslations('settingsWork');
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <FailedState
      title={t('failedTitle')}
      detail={failure?.sentence ?? t('failedDetail')}
      {...(failure?.reference === undefined
        ? {}
        : { reference: t('reference', { reference: failure.reference }) })}
      retryLabel={t('tryAgain')}
      pending={pending}
      onRetry={() => {
        start(() => {
          router.refresh();
        });
      }}
    />
  );
}
