'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { ActionResult } from '../../actions/result';
import { useQuery } from '../screens/use-command';

/**
 * What a form chooses from, read when the form opens and again when `key` changes: nothing is read
 * for an empty key. An answer to a key that has gone by is dropped, and a read that failed is said
 * and can be asked again, so a form never tells that there is nothing when it does not know.
 */
export function useChoices<T>(key: string, read: () => Promise<ActionResult<T>>) {
  const [got, setGot] = useState<{ key: string; data: T }>();
  const { load, pending, failure } = useQuery<T>(key);
  const current = useRef(key);
  const run = () => {
    load(read, (data) => {
      if (current.current === key) setGot({ key, data });
    });
  };
  const ask = useEffectEvent(run);
  useEffect(() => {
    current.current = key;
    if (key !== '') ask();
  }, [key]);
  const data = got?.key === key ? got.data : undefined;
  return { data, pending, failure: data === undefined ? failure : undefined, again: run };
}

export type Choices<T> = ReturnType<typeof useChoices<T>>;
