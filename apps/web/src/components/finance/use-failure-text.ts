'use client';

import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { useSayError } from '../../i18n/use-error-words';
import type { CommandFailure } from '../screens/use-command';

/** The sentence of a refused act, with its reference, for a question or a toast; undefined for none. */
export function useFailureText(): (failure: CommandFailure | undefined) => string | undefined {
  const sayError = useSayError();
  const app = useTranslations('app');
  return useCallback(
    (failure) => {
      if (failure === undefined) return undefined;
      const sentence = sayError(failure.error, failure.reference);
      return failure.reference === undefined
        ? sentence
        : `${sentence} ${app('reference', { reference: failure.reference })}`;
    },
    [sayError, app],
  );
}
