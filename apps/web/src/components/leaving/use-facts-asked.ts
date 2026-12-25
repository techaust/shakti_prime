'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ActionResult } from '../../actions/result';
import { useQuery, type CommandFailure } from '../screens/use-command';

/**
 * What a question tells before a decision (docs/runs/phase7/fu-booked-and-away.md): read by the
 * action `read` once it is asked, again for another `about`, and again when the decision was refused
 * because the facts are no longer those it was sent with, so that what stands now is read before the
 * next press. Undefined while it is on its way: a press before then sends that nothing was shown, and
 * is refused where something stands. `about` is what the action takes; undefined asks nothing.
 */
export function useFactsAsked<T>(
  read: (input: unknown) => Promise<ActionResult<T>>,
  about: object | undefined,
  refused: CommandFailure | undefined,
  /** The facts already read for the first `about`. */
  first?: T,
): { facts: T | undefined; coming: boolean; unread: boolean } {
  const { load, failure } = useQuery<T>();
  const input = about === undefined ? undefined : JSON.stringify(about);
  const changed = refused?.asRead === undefined ? 0 : refused.attempt;
  const asked = input === undefined ? undefined : `${String(changed)} ${input}`;
  const [got, setGot] = useState<{ asked: string | undefined; facts: T } | undefined>(
    first === undefined ? undefined : { asked, facts: first },
  );
  const known = got?.asked === asked;
  useEffect(() => {
    if (input === undefined || known) return undefined;
    let current = true;
    load(
      () => read(JSON.parse(input)),
      (facts) => {
        if (current) setGot({ asked, facts });
      },
    );
    return () => {
      current = false;
    };
  }, [asked, input, known, load, read]);
  const facts = known ? got?.facts : undefined;
  const unread = asked !== undefined && facts === undefined && failure !== undefined;
  return { facts, coming: asked !== undefined && facts === undefined && !unread, unread };
}

/**
 * For a form whose save may need such a question: `check` reads the facts for what is about to be
 * saved, and saves at once where there is nothing to ask of.
 */
export function useAskBefore<I extends object, T>(
  read: (input: unknown) => Promise<ActionResult<T>>,
  nothing: (facts: T) => boolean,
) {
  const { load, pending, failure } = useQuery<T>();
  const [asked, setAsked] = useState<{ input: I; facts: T }>();
  return {
    pending,
    failure,
    asked,
    check: (input: I, save: () => void) => {
      load(
        () => read(input),
        (facts) => {
          if (nothing(facts)) save();
          else setAsked({ input, facts });
        },
      );
    },
    close: useCallback(() => {
      setAsked(undefined);
    }, []),
  };
}
