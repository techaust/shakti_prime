'use client';

import { useTranslations } from 'next-intl';
import type { ErrorKey } from '../../i18n/types';
import type { CommandFailure } from '../screens/use-command';

/** A failed answer in the catalogue's words, for a question, which says it in its own place. */
export function useFailureWords(): (failure: CommandFailure | undefined) => string | undefined {
  const errors = useTranslations('errors');
  const app = useTranslations('app');
  return (failure) => {
    if (failure === undefined) return undefined;
    const key = failure.error as ErrorKey;
    const sentence = errors(errors.has(key) ? key : 'internal');
    return failure.reference === undefined
      ? sentence
      : `${sentence} ${app('reference', { reference: failure.reference })}`;
  };
}
