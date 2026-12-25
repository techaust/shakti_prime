'use client';

import { lazy, Suspense, type ReactNode } from 'react';
import { useLoadedAhead } from '../calling/loaded-ahead';
import { whenHere } from '../calling/when-here';
import { failedField } from './failed-field';
import type { CommandFailure } from './use-command';

const loadWords = whenHere(() => import('./failure'));
/**
 * Fetched a moment after the page, and so before they are needed where the signal may go. React's
 * own `lazy`: `next/dynamic` weighs 2 kB on a page that has no other use for it.
 */
const LOADED_AHEAD = [loadWords];
const Message = lazy(() => loadWords().then((m) => ({ default: m.FailureMessage })));
const FieldLine = lazy(() => loadWords().then((m) => ({ default: m.FieldFailureLine })));

/** `FailureMessage` for a page whose first load has no room for what few people will see. */
export function FailureLater({ failure }: { failure: CommandFailure | undefined }) {
  useLoadedAhead(LOADED_AHEAD);
  return failure === undefined ? null : (
    <Suspense fallback={null}>
      <Message failure={failure} />
    </Suspense>
  );
}

/** `useFieldFailure` for such a page: the form also shows a `FailureLater`, which fetches both. */
export function useFieldFailureLater(
  failure: CommandFailure | undefined,
  fields: readonly string[],
): { fieldError: (name: string) => ReactNode; formFailure: CommandFailure | undefined } {
  const owner = failedField(failure, fields);
  return {
    fieldError: (name) =>
      failure !== undefined && owner === name ? (
        <Suspense fallback={null}>
          <FieldLine key={failure.attempt} failure={failure} />
        </Suspense>
      ) : undefined,
    formFailure: owner === undefined ? failure : undefined,
  };
}
