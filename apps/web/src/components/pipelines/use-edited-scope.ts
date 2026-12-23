'use client';

import { useState } from 'react';
import type { ActionResult } from '../../actions/result';
import { edited, hasUnsaved, type EditedRows } from '../../screens/pipeline-settings';
import { useScopedList } from '../screens/use-scoped-list';
import { EVERY_SCOPE, type ScopeValue } from './scope-picker';

/**
 * The rows of the scope chosen in a `ScopePicker`, edited here and saved as a set. While some are
 * not saved, choosing another company or business line waits (`asking`) until the person says to
 * keep editing or to leave them.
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
  const [wanted, setWanted] = useState<ScopeValue | undefined>();
  const { scope, data, failure } = list;

  return {
    scope,
    rows: data?.rows,
    failure,
    asking: wanted !== undefined,
    choose: (next: ScopeValue) => {
      if (data !== undefined && hasUnsaved(data)) setWanted(next);
      else list.choose(next);
    },
    stay: () => {
      setWanted(undefined);
    },
    leave: () => {
      if (wanted !== undefined) list.choose(wanted);
      setWanted(undefined);
    },
    retry: () => {
      list.choose(scope);
    },
    /** Changes the rows of the scope shown, not yet saved. */
    edit: (change: (rows: T[]) => T[]) => {
      list.update(scope, (now) => ({ ...now, rows: change(now.rows) }));
    },
    /** The rows as they were saved for the scope shown when Save was pressed. */
    saved: (rows: T[]) => {
      list.update(scope, () => edited(rows));
    },
  };
}
