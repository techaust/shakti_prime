'use client';

import { FailedState } from '@shakti/ui/failed-state';
import { useTranslations } from 'next-intl';
import { useErrorWords } from '../../i18n/use-error-words';
import type { CommandFailure } from './use-command';

/**
 * A part that could not be read, in the place of what it would show: what is missing, why, and one
 * button that reads it again. An empty list in its place would say that there is nothing.
 */
export function ReadFailed({
  title,
  failure,
  pending,
  onRetry,
}: {
  title: string;
  failure: CommandFailure;
  pending: boolean;
  onRetry: () => void;
}) {
  const shell = useTranslations('shell');
  const app = useTranslations('app');
  const words = useErrorWords(failure.sentence === undefined ? failure.error : undefined);
  const { reference } = failure;
  return (
    <FailedState
      title={title}
      detail={failure.sentence ?? words(failure.error, { reference })}
      {...(reference === undefined ? {} : { reference: app('reference', { reference }) })}
      retryLabel={shell('partRetry')}
      pending={pending}
      onRetry={onRetry}
    />
  );
}
