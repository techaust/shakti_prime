'use client';

import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useLeaveGuard } from '../screens/use-leave-guard';

/**
 * A form on a page of its own: how many answers differ from what it opened with, the question
 * before they are lost, and where it goes once it is saved, which a new record's form knows only
 * then.
 */
export function usePageForm<V extends Record<string, unknown>>(start: V) {
  const router = useRouter();
  const [values, setValues] = useState(start);
  const [saved, setSaved] = useState(false);
  const changes = saved
    ? 0
    : Object.keys(values).filter(
        (key) => JSON.stringify(values[key]) !== JSON.stringify(start[key]),
      ).length;
  const guard = useLeaveGuard(changes > 0);
  return {
    values,
    changes,
    question: guard.question,
    set: (next: Partial<V>) => {
      setValues((now) => ({ ...now, ...next }));
    },
    /** Leaves without saving, after the question when something was typed. */
    leave: (to: Route) => {
      guard.ask(() => {
        router.push(to);
      });
    },
    /** Saved: nothing is left to lose, and the next page is read afresh. */
    done: (to: Route) => {
      setSaved(true);
      router.push(to);
      router.refresh();
    },
  };
}
