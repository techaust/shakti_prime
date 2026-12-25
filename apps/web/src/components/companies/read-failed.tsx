'use client';

import { FailedState } from '@shakti/ui/failed-state';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { useErrorWords } from '../../i18n/use-error-words';
import type { CommandFailure } from '../screens/use-command';

/**
 * In the place of what a settings page could not read: why, and Try again, which reads the page
 * again. Its title and its tabs stay, so the person is still where they were.
 */
export function ReadFailed({ failure }: { failure: CommandFailure | undefined }) {
  const t = useTranslations('settingsParts');
  const words = useErrorWords(failure?.sentence === undefined ? failure?.error : undefined);
  const router = useRouter();
  const [pending, startReading] = useTransition();
  return (
    <FailedState
      title={t('failedTitle')}
      detail={failure === undefined ? null : (failure.sentence ?? words(failure.error))}
      retryLabel={t('tryAgain')}
      pending={pending}
      onRetry={() => {
        startReading(() => {
          router.refresh();
        });
      }}
    />
  );
}
