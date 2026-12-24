'use client';

import { FailedState } from '@shakti/ui/failed-state';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import type { ErrorKey } from '../../i18n/types';
import type { CommandFailure } from './use-command';

/**
 * In the place of a list or a record whose read failed (docs/08-design-system.md §6): the rest of
 * the page stays, and Try again reads it anew.
 */
export function ReadFailed({ title, failure }: { title: string; failure: CommandFailure }) {
  const errors = useTranslations('errors');
  const app = useTranslations('app');
  const t = useTranslations('common');
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <FailedState
      title={title}
      detail={errors(
        errors.has(failure.error as ErrorKey) ? (failure.error as ErrorKey) : 'internal',
      )}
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
