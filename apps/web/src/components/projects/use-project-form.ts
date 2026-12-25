'use client';

import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useLeaveGuard } from '../screens/use-leave-guard';

/** The answers a form holds once the record is another: each stays as typed, or follows it. */
export type Follow<V> = (values: V, was: V, now: V) => V;

/** An answer nobody changed follows the record; one that was typed stays. */
export function followUntouched<V extends Record<string, unknown>>(values: V, was: V, now: V): V {
  const untouched = Object.entries(now).filter(([key]) => values[key] === was[key]);
  return { ...values, ...Object.fromEntries(untouched) };
}

/**
 * One of a project's own forms: how many answers differ from what it opened with, the question
 * before they are lost, and the way back to the project once it is saved. A form that saves a whole
 * record gives `follow`: once `start` is another (`useAsRead()` was told of a colleague's change),
 * its answers follow it, so that a save puts back nothing the person did not see.
 */
export function useProjectForm<V extends Record<string, unknown>>(
  start: V,
  back: Route,
  follow?: Follow<V>,
) {
  const router = useRouter();
  const [from, setFrom] = useState(start);
  const [saved, setSaved] = useState(start);
  const [values, setValues] = useState(start);
  if (follow !== undefined && JSON.stringify(from) !== JSON.stringify(start)) {
    setFrom(start);
    setSaved(start);
    setValues(follow(values, from, start));
  }
  const changes = Object.keys(values).filter((key) => values[key] !== saved[key]).length;
  const guard = useLeaveGuard(changes > 0);
  return {
    values,
    changes,
    question: guard.question,
    set: (next: Partial<V>) => {
      setValues((now) => ({ ...now, ...next }));
    },
    /** Leaves without saving, after the question when something was typed. */
    leave: () => {
      guard.ask(() => {
        router.push(back);
      });
    },
    /** Saved: nothing is left to lose, and the project is shown as it now is. */
    done: () => {
      setSaved(values);
      router.push(back);
      router.refresh();
    },
  };
}
