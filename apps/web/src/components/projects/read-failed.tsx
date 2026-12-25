'use client';

import { FailedState } from '@shakti/ui/failed-state';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { useErrorWords } from '../../i18n/use-error-words';
import type { CommandFailure } from '../screens/use-command';

/** A part of a page that the server could not read, with the way to read it again. */
export function ReadFailed({ failure }: { failure: CommandFailure | undefined }) {
  const t = useTranslations('projects.failed');
  const app = useTranslations('app');
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const key = failure?.error ?? 'internal';
  const sentence = useErrorWords(key)(key, { reference: failure?.reference });
  return (
    <FailedState
      title={t('title')}
      detail={failure?.sentence ?? sentence ?? ''}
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
