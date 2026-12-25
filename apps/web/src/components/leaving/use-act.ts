'use client';

import { useTranslations } from 'next-intl';
import type { ActionResult } from '../../actions/result';
import { useErrorWords } from '../../i18n/use-error-words';
import { useCommand, type CommandFailure } from '../screens/use-command';

/** Why a command was refused, in the words of a question of the kit. */
export function useRefusal(failure: CommandFailure | undefined): string | undefined {
  const app = useTranslations('app');
  const words = useErrorWords(failure?.error);
  if (failure === undefined) return undefined;
  const said = words(failure.error, { reference: failure.reference });
  return failure.reference === undefined
    ? said
    : `${said} ${app('reference', { reference: failure.reference })}`;
}

/** A command behind a question of the kit: running it, whether it is on its way, and why it failed. */
export function useAct<T>(
  action: (input: unknown, idempotencyKey?: unknown) => Promise<ActionResult<T>>,
) {
  const { run, pending, failure } = useCommand(action);
  return { run, pending, refusal: useRefusal(failure) };
}
