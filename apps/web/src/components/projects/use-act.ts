'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import type { ActionResult } from '../../actions/result';
import { useErrorWords } from '../../i18n/use-error-words';
import { answerLost } from '../screens/settle';
import { useCommand, type CommandFailure } from '../screens/use-command';

/**
 * A command of the project screens with its refusal in words. An answer that never came is told
 * apart from a refusal: with no signal nothing was saved; with one, the answer itself may be what
 * was lost, and the same press is never done twice (its key stays the same, `useCommand`).
 */
export function useAct<T, I = unknown>(
  action: (input: I, idempotencyKey?: unknown) => Promise<ActionResult<T>>,
) {
  const { run: send, pending, failure } = useCommand(action);
  const lost = useTranslations('projects.lost');
  const sentence = useErrorWords(failure?.error);
  const app = useTranslations('app');
  const [offline, setOffline] = useState(false);

  const run = useCallback(
    (input: I, onDone: (data: T) => void, onFailed?: (failure: CommandFailure) => void) => {
      send(input, onDone, {
        onFailed: (answer) => {
          setOffline(!navigator.onLine);
          onFailed?.(answer);
        },
      });
    },
    [send],
  );

  function words(): string | undefined {
    if (failure === undefined) return undefined;
    if (answerLost(failure)) {
      return lost(offline ? 'noSignal' : 'noAnswer');
    }
    const said = sentence(failure.error, { reference: failure.reference });
    return said === undefined || failure.reference === undefined
      ? said
      : `${said} ${app('reference', { reference: failure.reference })}`;
  }

  return { run, pending, failure, problem: words() };
}
