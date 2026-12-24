'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { ActionResult } from '../../actions/result';
import { keepPress, keptPress, lookUp } from './press-outcome';
import { answerLost, settle } from './settle';
import { useCommand } from './use-command';

/**
 * A command whose press either has its answer or says that it does not know. A lost answer is not a
 * refusal: the document may be made. So the press is asked for by its own key (`lookUp()`) before
 * anything is said:
 *
 * - it was saved: `run` goes on as if the answer had come;
 * - it was not (`answer_not_saved`): the next `run` makes it, under the same key, so one that lands
 *   late is never made twice;
 * - nobody can say (`answer_unknown`, `unsure`): `run` and `lookAgain` only look, and send nothing.
 *
 * `place` names what the press makes, where a page loaded anew would otherwise make it again
 * (`order:<company>:<dealer>`): the tab then keeps the key, and the page opens by asking for it.
 * `onEarlier` is told of what that press made.
 */
export function usePress<T, I = unknown>(
  action: (input: I, idempotencyKey?: unknown) => Promise<ActionResult<T>>,
  { place, onEarlier }: { place?: string | undefined; onEarlier?: (data: T) => void } = {},
) {
  /** The key of the press nobody knows the end of. */
  const doubted = useRef<string | undefined>(undefined);

  const send = useCallback(
    async (input: I | undefined, fresh?: unknown): Promise<ActionResult<T>> => {
      const key = doubted.current ?? keptPress(place)?.key ?? String(fresh);
      if (doubted.current === undefined) {
        keepPress(place, { key, told: false });
        const result = await settle(() => action(input as I, key));
        // The key is used already: an earlier press landed after all, and is what is asked for.
        const landed = !result.ok && result.error === 'idempotency_mismatch';
        if (result.ok || (!answerLost(result) && !landed)) {
          keepPress(place, undefined);
          return result;
        }
      }
      const outcome = await lookUp<T>(key);
      if (outcome.state === 'unknown') {
        doubted.current = key;
        return { ok: false, error: 'answer_unknown' };
      }
      doubted.current = undefined;
      if (outcome.state === 'saved') {
        keepPress(place, undefined);
        return { ok: true, data: outcome.answer };
      }
      keepPress(place, { key, told: true });
      return { ok: false, error: 'answer_not_saved' };
    },
    [action, place],
  );

  const { run, pending, failure } = useCommand<T, I | undefined>(send);
  const lookAgain = useCallback(
    (onDone: (data: T) => void) => {
      run(undefined, onDone);
    },
    [run],
  );

  const earlier = useRef(onEarlier);
  useEffect(() => {
    earlier.current = onEarlier;
  });
  const opened = useRef(false);
  useEffect(() => {
    const kept = keptPress(place);
    if (kept === undefined || opened.current) return;
    opened.current = true;
    const found = (data: T) => earlier.current?.(data);
    if (!kept.told) {
      doubted.current = kept.key;
      run(undefined, found);
      return;
    }
    // Told already that it was not saved: only a press that landed since is worth a word.
    void lookUp<T>(kept.key).then((outcome) => {
      if (outcome.state !== 'saved') return;
      keepPress(place, undefined);
      found(outcome.answer);
    });
  }, [place, run]);

  return {
    run: run as (input: I, onDone: (data: T) => void, options?: Parameters<typeof run>[2]) => void,
    lookAgain,
    pending,
    failure,
    /** Nobody knows whether the last press was saved: offer to look again, and nothing else. */
    unsure: failure?.error === 'answer_unknown',
    /** The key of that press, for a page that goes on looking when the question has closed. */
    unsureKey: () => doubted.current,
  };
}
