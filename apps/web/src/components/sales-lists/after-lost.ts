import { useCallback, useRef, useState } from 'react';
import type { ActionResult } from '../../actions/result';
import { mayBeSaved, settle } from '../screens/settle';
import { useCommand, type CommandFailure } from '../screens/use-command';

/** One press of a form that sets what stands. */
export interface WhatIsSet<T, N> {
  onDone: (saved: T) => void;
  /** Reads the page behind the form again, which may show the change already. */
  readAgain: () => void;
  /** Told why the change was refused, when it surely was. */
  onRefused?: (error: string) => void;
  /** Reads what stands there now. */
  read: () => Promise<ActionResult<N>>;
  /** Whether that is what was saved. */
  stands: (now: N, saved: T) => boolean;
}

/**
 * How a form that sets what stands is run (`useCommand`), since an answer that never came leaves it
 * open whether it was saved. The page reads again what stands there, and the key goes with the last
 * details sent: the same ones act once, and others are saved as a change of their own.
 *
 * The same details sent again are answered as the first time, whatever was saved since. So the form
 * then reads what stands, and is done only when that is what it sent; otherwise it says that it
 * changed, and the next press is a change of its own.
 */
export function useSetsWhatStands<T, I>(
  action: (input: I, idempotencyKey?: unknown) => Promise<ActionResult<T>>,
) {
  const { run: send, pending, failure } = useCommand(action);
  /** The details whose answer never came. */
  const lost = useRef<string | undefined>(undefined);
  const [checking, setChecking] = useState(false);
  const [notSo, setNotSo] = useState<CommandFailure>();
  const attempts = useRef(0);
  const run = useCallback(
    <N>(input: I, { onDone, readAgain, onRefused, read, stands }: WhatIsSet<T, N>) => {
      const subject = JSON.stringify(input);
      const check = async (saved: T) => {
        setChecking(true);
        const now = await settle(read);
        setChecking(false);
        if (now.ok && stands(now.data, saved)) {
          onDone(saved);
          return;
        }
        // Apart from the counts of `useCommand`, so that each is read out.
        attempts.current -= 1;
        setNotSo({
          error: now.ok ? 'conflict' : now.error,
          reference: now.ok ? undefined : now.reference,
          attempt: attempts.current,
        });
        readAgain();
      };
      setNotSo(undefined);
      send(
        input,
        (saved) => {
          const again = lost.current === subject;
          lost.current = undefined;
          if (again) void check(saved);
          else onDone(saved);
        },
        {
          subject,
          onFailed: (failed) => {
            if (mayBeSaved(failed)) {
              lost.current = subject;
              readAgain();
            } else onRefused?.(failed.error);
          },
        },
      );
    },
    [send],
  );
  return { run, pending: pending || checking, failure: failure ?? notSo };
}

/**
 * Whether a record holds the same as another, whatever the order of its keys. When it was changed is
 * left out: saved again as it was, it stands.
 */
export function sameRecord(a: unknown, b: unknown): boolean {
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return a === b;
  const [one, other] = [a as Record<string, unknown>, b as Record<string, unknown>];
  return [...new Set([...Object.keys(one), ...Object.keys(other)])].every(
    (key) => key === 'updatedAt' || sameRecord(one[key], other[key]),
  );
}
