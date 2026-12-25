'use client';

import { FailedState } from '@shakti/ui/failed-state';
import { useTranslations } from 'next-intl';
import { useTransition } from 'react';
import type { CommandFailure } from '../screens/use-command';
import { useReadAgain } from './use-read-again';

/**
 * What stands in the place of a page's content, or a part of it, whose read failed: what happened
 * and Try again, which reads the page anew. The page's header and its other parts stay.
 */
export function FailedRead({
  failure,
  title,
}: {
  /** From `firstFailure()`, with its sentence. */
  failure: CommandFailure | undefined;
  /** What could not be read; "This part did not open" when left out. */
  title?: string;
}) {
  const t = useTranslations('systems.failed');
  const app = useTranslations('app');
  const readAgain = useReadAgain();
  const [pending, startTransition] = useTransition();
  if (failure === undefined) return null;
  const { reference } = failure;
  return (
    <FailedState
      title={title ?? t('title')}
      detail={failure.sentence}
      {...(reference === undefined ? {} : { reference: app('reference', { reference }) })}
      retryLabel={t('again')}
      pending={pending}
      onRetry={() => {
        startTransition(() => {
          readAgain();
        });
      }}
    />
  );
}
