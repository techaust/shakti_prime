'use client';

import { toast } from '@shakti/ui';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ReactNode } from 'react';
import type { LeaveWords } from '../screens/leave-question';
import { useLeaveGuard } from '../screens/use-leave-guard';

interface SavedMore<F> {
  /** Puts what was typed while the save was on its way on top of what was stored. */
  onto?: (typed: F) => F;
  /** Where to go in place of `back`, such as the page of what was just made. */
  to?: Route;
}

/**
 * A setting changed on a page of its own and saved as a whole (`FormPage`): what is typed beside
 * what was last saved, how many things differ, and the question before they are lost. Once saved
 * the person is back on the page the setting is read on, unless something was typed while the save
 * was on its way: then the form stays with it, still to be saved.
 */
export function useSettingForm<F>({
  opened,
  changesOf,
  back,
  held,
}: {
  opened: F;
  /** How many changes stand between two states of the form. */
  changesOf: (saved: F, now: F) => number;
  /** Where the setting is read. */
  back: Route;
  /**
   * What else on the page is lost by leaving it, such as a key shown once: it is asked about in the
   * same question, and the page stays after a save until it is let go.
   */
  held?: LeaveWords | undefined;
}): {
  form: F;
  change: (next: (form: F) => F) => void;
  /** How many changes are not saved. */
  changes: number;
  question: ReactNode;
  /** `sent` is stored as `stored`. */
  saved: (sent: F, stored: F, message: string, more?: SavedMore<F>) => void;
} {
  const router = useRouter();
  const [state, setState] = useState({ form: opened, saved: opened });
  /** What stands in the form now, for an answer that comes back to an older drawing of it. */
  const now = useRef(opened);
  const changes = state.form === state.saved ? 0 : changesOf(state.saved, state.form);
  const guard = useLeaveGuard(changes > 0 || held !== undefined, { words: held });
  return {
    form: state.form,
    change: (next) => {
      const form = next(now.current);
      now.current = form;
      setState((s) => ({ ...s, form }));
    },
    changes,
    question: guard.question,
    saved: (sent, stored, message, { onto, to = back } = {}) => {
      const same = now.current === sent;
      const form = same ? stored : (onto?.(now.current) ?? now.current);
      now.current = form;
      setState({ form, saved: stored });
      toast.success(message);
      if (same && held === undefined) router.push(to);
    },
  };
}
