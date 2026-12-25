'use client';

import { useEffect, useEffectEvent, useReducer, useRef } from 'react';
import type { ActionResult } from '../../actions/result';
import { scopedListAfter, type ScopedList, type ScopedListStep } from './scoped-list';
import { useReadHere } from './opened-for';
import { leaveIfSignedOut } from './use-command';

/**
 * The list of the scope chosen on a settings screen, read with `read` (`ScopedList`). With no
 * `initial` list the first one is read when the screen opens.
 */
export function useScopedList<S, T>(
  scope: S,
  initial: T | undefined,
  read: (scope: S) => Promise<ActionResult<T>>,
) {
  const [list, step] = useReducer<ScopedList<S, T>, [ScopedListStep<S, T>]>(scopedListAfter, {
    scope,
    data: initial,
    failure: undefined,
    ask: 0,
  });
  const readHere = useReadHere();
  /** The scope last chosen and the number of its last read. */
  const asked = useRef({ scope, ask: 0 });

  async function load(next: S, keep: boolean) {
    const ask = asked.current.ask + 1;
    asked.current = { scope: next, ask };
    step({ type: 'ask', ask, scope: next, keep });
    const result = await readHere(() => read(next));
    if (!result.ok) leaveIfSignedOut(result.error);
    step({ type: 'answer', ask, result });
  }

  const open = useEffectEvent(() => {
    if (initial === undefined) void load(scope, false);
  });
  useEffect(() => {
    open();
  }, []);

  return {
    ...list,
    /** Shows another scope, or tries the same one again: its list is read, and none stays. */
    choose: (next: S) => {
      void load(next, false);
    },
    /** Reads `of` again after a change to it, unless another scope was chosen meanwhile. */
    reload: (of: S) => {
      if (Object.is(asked.current.scope, of)) void load(of, true);
    },
    /** Changes the list of `of` on the screen, unless another scope was chosen meanwhile. */
    update: (of: S, change: (data: T) => T) => {
      step({ type: 'update', scope: of, change });
    },
  };
}
