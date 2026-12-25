'use client';

import type { ReactNode } from 'react';
import { useErrorWords } from '../../i18n/use-error-words';
import { useFieldFailure } from '../screens/failure';
import type { CommandFailure } from '../screens/use-command';

/**
 * As `useFieldFailure()`, for a form that marks every box the save found wrong at the first try and
 * not only the first of them: each has its own sentence, read out as an alert, and the focus goes
 * to the first.
 */
export function useEveryFieldFailure(
  failure: CommandFailure | undefined,
  fields: readonly string[],
): ReturnType<typeof useFieldFailure> {
  const first = useFieldFailure(failure, fields);
  const others = failure?.others ?? [];
  const words = useErrorWords(others.length > 0 ? true : undefined);
  return {
    ...first,
    fieldError: (name: string): ReactNode => {
      const other = others.find((o) => o.field === name);
      const sentence = other && words(other.error);
      return (
        first.fieldError(name) ??
        (sentence === undefined ? undefined : (
          <span key={failure?.attempt} role="alert">
            {sentence}
          </span>
        ))
      );
    },
  };
}
