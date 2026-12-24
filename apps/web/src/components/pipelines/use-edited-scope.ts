'use client';

import { useState } from 'react';
import type { ActionResult } from '../../actions/result';
import { edited, hasUnsaved, savedAs, type EditedRows } from '../../screens/pipeline-settings';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { useScopedList } from '../screens/use-scoped-list';
import { EVERY_SCOPE, type ScopeValue } from './scope-picker';

/**
 * The rows of the scope chosen in a `ScopePicker`, edited here and saved as a set. While some are
 * not saved, choosing another company or business line, or leaving the page, asks first with
 * `question`, which the editor shows outside its form.
 */
export function useEditedScope<T>(
  initial: () => T[],
  read: (scope: ScopeValue) => Promise<ActionResult<T[]>>,
) {
  const [first] = useState(() => edited(initial()));
  const list = useScopedList<ScopeValue, EditedRows<T>>(EVERY_SCOPE, first, async (next) => {
    const answer = await read(next);
    return answer.ok ? { ok: true, data: edited(answer.data) } : answer;
  });
  const { scope, data, failure } = list;
  const guard = useLeaveGuard(data !== undefined && hasUnsaved(data));

  return {
    scope,
    rows: data?.rows,
    failure,
    question: guard.question,
    choose: (next: ScopeValue) => {
      guard.ask(() => {
        list.choose(next);
      });
    },
    retry: () => {
      list.choose(scope);
    },
    /** Changes the rows of the scope shown, not yet saved. */
    edit: (change: (rows: T[]) => T[]) => {
      list.update(scope, (now) => ({ ...now, rows: change(now.rows) }));
    },
    /** The rows sent for the scope shown when Save was pressed are stored, as `stored`. */
    saved: (sent: readonly T[], stored: T[]) => {
      list.update(scope, (now) => savedAs(now, sent, stored));
    },
  };
}
