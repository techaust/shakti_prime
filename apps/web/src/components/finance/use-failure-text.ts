'use client';

import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { useErrorWords, useSayError } from '../../i18n/use-error-words';
import type { CommandFailure } from '../screens/use-command';

/** A refusal's sentence with the reference of an unexpected one, for a toast as it lands. */
export function useFailureText(): (failure: CommandFailure) => string {
  const say = useSayError();
  const app = useTranslations('app');
  return useCallback(
    ({ error, reference }) => {
      const sentence = say(error, reference);
      return reference === undefined ? sentence : `${sentence} ${app('reference', { reference })}`;
    },
    [say, app],
  );
}

/**
 * The same while a question renders: undefined with no refusal, and for the moment its sentence
 * may still come. `key` says it with another sentence than its own.
 */
export function useFailureWords(
  failure: CommandFailure | undefined,
  key = failure?.error,
): string | undefined {
  const words = useErrorWords(key);
  const app = useTranslations('app');
  if (failure === undefined || key === undefined) return undefined;
  const { reference } = failure;
  const sentence = words(key, { reference });
  return sentence === undefined || reference === undefined
    ? sentence
    : `${sentence} ${app('reference', { reference })}`;
}
