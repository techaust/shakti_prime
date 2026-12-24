'use client';

import { FailedState } from '@shakti/ui/failed-state';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import type { ErrorKey } from '../../i18n/types';
import type { CommandFailure } from '../screens/use-command';

/** A part of a page that the server could not read, with the way to read it again. */
export function ReadFailed({ failure }: { failure: CommandFailure | undefined }) {
  const t = useTranslations('projects.failed');
  const errors = useTranslations('errors');
  const app = useTranslations('app');
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const key = failure?.error as ErrorKey | undefined;
  return (
    <FailedState
      title={t('title')}
      detail={errors(key !== undefined && errors.has(key) ? key : 'internal')}
      {...(failure?.reference === undefined
        ? {}
        : { reference: app('reference', { reference: failure.reference }) })}
      retryLabel={t('retry')}
      pending={pending}
      onRetry={() => {
        startTransition(() => {
          router.refresh();
        });
      }}
    />
  );
}
