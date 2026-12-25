'use client';

import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useLeaveGuard } from '../screens/use-leave-guard';

/**
 * One of a project's own forms: how many answers differ from what it opened with, the question
 * before they are lost, and the way back to the project once it is saved.
 */
export function useProjectForm<V extends Record<string, unknown>>(start: V, back: Route) {
  const router = useRouter();
  const [saved, setSaved] = useState(start);
  const [values, setValues] = useState(start);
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
