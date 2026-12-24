'use client';

import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import type { ErrorKey } from '../../i18n/types';
import type { CommandFailure } from '../screens/use-command';

/** The sentence of a refused act, with its reference, for a question or a toast; undefined for none. */
export function useFailureText(): (failure: CommandFailure | undefined) => string | undefined {
  const errors = useTranslations('errors');
  const app = useTranslations('app');
  return useCallback(
    (failure) => {
      if (failure === undefined) return undefined;
      const key = failure.error as ErrorKey;
      const sentence = errors(errors.has(key) ? key : 'internal');
      return failure.reference === undefined
        ? sentence
        : `${sentence} ${app('reference', { reference: failure.reference })}`;
    },
    [errors, app],
  );
}
