'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { ActionResult } from '../../actions/result';
import { usePerson } from './person';
import { keepPress, keptPress, lookUp, type Kept, type Outcome } from './press-outcome';
import { answerLost, settle } from './settle';
import { useOpenedFor } from './opened-for';
import { keyOf, sentWith, useCommand, type CommandFailure } from './use-command';

/**
 * What a press goes on to do. `earlier` says that it opened what an earlier press had made in place
 * of its own, which a page says instead of "made" (`useEarlier()`).
 */
export type Landed<T> = (data: T, earlier: boolean) => void;

/**
 * A command whose press either has its answer or says that it does not know. A lost answer is not a
 * refusal: the document may be made. So the press is asked for by its own key (`lookUp()`) before
 * anything is said:
 *
 * - it was saved: `run` goes on as if the answer had come;
 * - it was not (`answer_not_saved`): the next `run` is a press of its own;
 * - nobody can say (`answer_unknown`, `unsure`): `run` and `lookAgain` only look, and send nothing.
 *
 * The press owns its doubt. Whoever settles it (the press, `lookAgain`, `look` for the page around
 * it, or a page loaded anew) settles it here, with its key and its red line.
 *
 * `place` names the document the press makes (`order:<company>:<dealer>`), where making it twice
 * would do harm. The tab then keeps the key of a lost press: a page loaded anew opens by asking for
 * it, and tells `onEarlier` of what it made. After "nothing was saved" the next press is sent under
 * that same key, since the server takes a key once: should the lost press land late after all, no
 * second document is made, and the page opens the one there is (`earlier`).
 *
 * Whatever key a press takes, the companies the page was opened for go with it, as with any other.
 */
export function usePress<T, I = unknown>(
  action: (input: I, idempotencyKey?: unknown) => Promise<ActionResult<T>>,
  {
    place,
    onEarlier,
    onEarlierFailed,
  }: {
    place?: string | undefined;
    onEarlier?: (data: T) => void;
    /** Told when the press asked for as the page opened was not saved, or nobody can say. */
    onEarlierFailed?: (failure: CommandFailure) => void;
  } = {},
) {
  const person = usePerson();
  const openedFor = useOpenedFor();
  const name = place === undefined || person === undefined ? undefined : `${person}:${place}`;
  /** The key of the press nobody knows the end of. */
  const doubted = useRef<string | undefined>(undefined);
  /** The key a document's next press takes, for a browser that keeps nothing. */
  const own = useRef<Kept | undefined>(undefined);
  /** The answer that is about to be told is an earlier press's. */
  const wasEarlier = useRef(false);

  const keep = useCallback(
    (kept: Kept | undefined) => {
      if (place === undefined) return;
      own.current = kept;
      keepPress(name, kept);
    },
    [place, name],
  );

  /** Looks for a press by its key, and settles it when there is an answer. */
  const settled = useCallback(
    async (key: string): Promise<Outcome<T>> => {
      const outcome = await lookUp<T>(key);
      doubted.current = outcome.state === 'unknown' ? key : undefined;
      if (outcome.state === 'saved') keep(undefined);
      if (outcome.state === 'none') keep({ key, told: true });
      return outcome;
    },
    [keep],
  );

  const send = useCallback(
    async (input: I | undefined, fresh?: unknown): Promise<ActionResult<T>> => {
      const key = doubted.current ?? (keptPress(name) ?? own.current)?.key ?? keyOf(fresh);
      wasEarlier.current = false;
      if (doubted.current === undefined) {
        keep({ key, told: false });
        const result = await settle(() => action(input as I, sentWith(key, openedFor)));
        // The key is used already: an earlier press landed after all, and is what is asked for.
        const landed = !result.ok && result.error === 'idempotency_mismatch';
        if (result.ok || (!answerLost(result) && !landed)) {
          keep(undefined);
          return result;
        }
        wasEarlier.current = landed;
      }
      const outcome = await settled(key);
      if (outcome.state === 'saved') return { ok: true, data: outcome.answer };
      return {
        ok: false,
        error: outcome.state === 'none' ? 'answer_not_saved' : 'answer_unknown',
      };
    },
    [action, keep, name, openedFor, settled],
  );

  const { run: sendIt, forget, pending, failure } = useCommand<T, I | undefined>(send);
  const run = useCallback(
    (
      input: I | undefined,
      onDone: Landed<T>,
      options?: { onFailed?: (failure: CommandFailure) => void },
    ) => {
      sendIt(
        input,
        (data) => {
          onDone(data, wasEarlier.current);
        },
        options,
      );
    },
    [sendIt],
  );
  const lookAgain = useCallback(
    (onDone: Landed<T>) => {
      run(undefined, onDone);
    },
    [run],
  );
  /** The page's own look at the press in doubt, when the question it was made in has closed. */
  const look = useCallback(async (): Promise<Outcome<T>> => {
    const key = doubted.current;
    if (key === undefined) return { state: 'none' };
    const outcome = await settled(key);
    if (outcome.state !== 'unknown') forget();
    return outcome;
  }, [settled, forget]);

  const earlier = useRef({ onEarlier, onEarlierFailed });
  useEffect(() => {
    earlier.current = { onEarlier, onEarlierFailed };
  });
  const opened = useRef(false);
  useEffect(() => {
    const kept = keptPress(name);
    if (kept === undefined || opened.current) return;
    opened.current = true;
    const found = (data: T) => earlier.current.onEarlier?.(data);
    if (!kept.told) {
      doubted.current = kept.key;
      run(undefined, found, {
        onFailed: (failure) => earlier.current.onEarlierFailed?.(failure),
      });
      return;
    }
    // Told already that it was not saved: only a press that landed since is worth a word.
    void lookUp<T>(kept.key).then((outcome) => {
      if (outcome.state !== 'saved') return;
      keep(undefined);
      found(outcome.answer);
    });
  }, [name, run, keep]);

  return {
    run: run as (input: I, onDone: Landed<T>, options?: Parameters<typeof run>[2]) => void,
    lookAgain,
    look,
    pending,
    failure,
    /** Nobody knows whether the last press was saved: offer to look again, and nothing else. */
    unsure: failure?.error === 'answer_unknown',
  };
}
