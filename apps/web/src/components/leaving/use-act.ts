'use client';

import type { ActionResult } from '../../actions/result';
import { useErrorWords } from '../../i18n/use-error-words';
import { useCommand } from '../screens/use-command';

/** A command behind a question of the kit: running it, whether it is on its way, and why it failed. */
export function useAct<T>(
  action: (input: unknown, idempotencyKey?: unknown) => Promise<ActionResult<T>>,
) {
  const { run, pending, failure } = useCommand(action);
  const words = useErrorWords(failure?.error);
  return {
    run,
    pending,
    refusal:
      failure === undefined
        ? undefined
        : words(failure.error, { reference: failure.reference, count: failure.count }),
  };
}
