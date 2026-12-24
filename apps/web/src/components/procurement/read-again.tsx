'use client';

import { FailedState } from '@shakti/ui/failed-state';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import type { ErrorKey } from '../../i18n/types';
import type { CommandFailure } from '../screens/use-command';

/** In the place of what did not load: the rest of the page stays, and Try again reads it anew. */
export function ReadAgain({ title, failure }: { title: string; failure: CommandFailure }) {
  const errors = useTranslations('errors');
  const app = useTranslations('app');
  const t = useTranslations('listWait');
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const key = failure.error as ErrorKey;
  return (
    <FailedState
      title={title}
      detail={errors(errors.has(key) ? key : 'internal')}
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
