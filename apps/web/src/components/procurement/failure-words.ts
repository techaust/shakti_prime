'use client';

import { useTranslations } from 'next-intl';
import { useSayError } from '../../i18n/use-error-words';
import type { CommandFailure } from '../screens/use-command';

/** A failed answer in the catalogue's words, for a question, which says it in its own place. */
export function useFailureWords(): (failure: CommandFailure | undefined) => string | undefined {
  const sayError = useSayError();
  const app = useTranslations('app');
  return (failure) => {
    if (failure === undefined) return undefined;
    const sentence = failure.sentence ?? sayError(failure.error, failure.reference);
    return failure.reference === undefined
      ? sentence
      : `${sentence} ${app('reference', { reference: failure.reference })}`;
  };
}
