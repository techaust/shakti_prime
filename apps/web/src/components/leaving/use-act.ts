'use client';

import { useTranslations } from 'next-intl';
import type { ActionResult } from '../../actions/result';
import { useErrorWords } from '../../i18n/use-error-words';
import { useCommand } from '../screens/use-command';

/** A command behind a question of the kit: running it, whether it is on its way, and why it failed. */
export function useAct<T>(
  action: (input: unknown, idempotencyKey?: unknown) => Promise<ActionResult<T>>,
) {
  const { run, pending, failure } = useCommand(action);
  const app = useTranslations('app');
  const words = useErrorWords(failure?.error);
  const said =
    failure === undefined ? undefined : words(failure.error, { reference: failure.reference });
  return {
    run,
    pending,
    refusal:
      said === undefined || failure?.reference === undefined
        ? said
        : `${said} ${app('reference', { reference: failure.reference })}`,
  };
}
