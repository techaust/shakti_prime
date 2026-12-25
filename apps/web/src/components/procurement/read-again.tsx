'use client';

import { FailedState } from '@shakti/ui/failed-state';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { useErrorWords } from '../../i18n/use-error-words';
import type { CommandFailure } from '../screens/use-command';

/** In the place of what did not load: the rest of the page stays, and Try again reads it anew. */
export function ReadAgain({ title, failure }: { title: string; failure: CommandFailure }) {
  // A page's own failure brings its sentence; one from a press may wait for the file of them.
  const words = useErrorWords(failure.sentence === undefined ? failure.error : undefined);
  const app = useTranslations('app');
  const t = useTranslations('listWait');
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <FailedState
      title={title}
      detail={failure.sentence ?? words(failure.error, { reference: failure.reference })}
      {...(failure.reference === undefined
        ? {}
        : { reference: app('reference', { reference: failure.reference }) })}
      retryLabel={t('tryAgain')}
      pending={pending}
      onRetry={() => {
        startTransition(() => {
          router.refresh();
        });
      }}
    />
  );
}
