'use client';

import { firstFocusable, type FocusTargets } from '@shakti/ui';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { ActionResult } from '../../actions/result';
import { useQuery } from '../screens/use-command';

// What HR's five settings share behind their lists: the rows with what was just saved in them, the
// form that is open, and where the keyboard goes when it closes.

/**
 * The rows of a setting. What a save answered stands in the list at once (`keep`), and the list is
 * then read again; a list that could not be read again stays, and says so.
 */
export function useSettingRows<T, R>(
  first: readonly T[],
  read: () => Promise<ActionResult<R>>,
  rowsOf: (answer: R) => readonly T[],
  idOf: (row: T) => string,
) {
  const [rows, setRows] = useState(first);
  const { load, pending, failure } = useQuery<R>();
  return {
    rows,
    /** The list is on its way again. */
    reading: pending,
    failure,
    keep: (row: T) => {
      setRows((all) =>
        all.some((r) => idOf(r) === idOf(row))
          ? all.map((r) => (idOf(r) === idOf(row) ? row : r))
          : [...all, row],
      );
    },
    drop: (id: string) => {
      setRows((all) => all.filter((r) => idOf(r) !== id));
    },
    reload: () => {
      load(read, (answer) => {
        setRows(rowsOf(answer));
      });
    },
  };
}

/**
 * Which form of a settings page is open: `add`, the row that is changed by its id, or none. The
 * address keeps it, so Back leaves the form and not the page, and a link to it opens it again.
 */
export function useFormAddress(list: string) {
  const params = useSearchParams();
  const at = (query: string) => `${list}${list.includes('?') ? '&' : '?'}${query}`;
  const go = (query: string) => {
    window.history.pushState(null, '', at(query));
  };
  return {
    adding: params.get('add') !== null,
    changing: params.get('change'),
    add: () => {
      go('add=1');
    },
    change: (id: string) => {
      go(`change=${encodeURIComponent(id)}`);
    },
    /** Back to the list, in the form's own place in the history. */
    close: () => {
      window.history.replaceState(null, '', list);
    },
  };
}

/**
 * Puts the focus where a person was before a form took the page's place: on the first of the
 * places named that is there, else on the page's main button.
 */
export function useBackToPlace(
  listShown: boolean,
  places: FocusTargets<string>,
  main: RefObject<HTMLElement | null>,
): (...names: readonly string[]) => void {
  const wanted = useRef<readonly string[] | undefined>(undefined);
  useEffect(() => {
    if (!listShown || wanted.current === undefined) return;
    firstFocusable([...wanted.current.map((name) => places.get(name)), main.current])?.focus();
    wanted.current = undefined;
  });
  return useCallback((...names) => {
    wanted.current = names;
  }, []);
}

/** Where a row's More button is filed, beside its own button. */
export const morePlace = (place: string) => `${place} more`;

/**
 * The question asked about one row. Closed without an answer, the focus goes back to the row's
 * More button; once the row has gone, to the row beside it, else to the page's main button.
 */
export function useRowQuestion(places: FocusTargets<string>, main: RefObject<HTMLElement | null>) {
  const [id, setId] = useState<string>();
  const [opening, setOpening] = useState(0);
  const after = useRef<string | undefined>(undefined);
  return {
    id,
    /** The command's form: each opening starts with no word of the last refusal. */
    opening: String(opening),
    ask: (row: string) => {
      after.current = morePlace(row);
      setOpening((n) => n + 1);
      setId(row);
    },
    close: () => {
      // What was refused in the question goes with it, and does not stay on the page.
      setOpening((n) => n + 1);
      setId(undefined);
    },
    done: (beside: string | undefined) => {
      after.current = beside;
      setId(undefined);
    },
    returnFocusTo: () => [
      after.current === undefined ? undefined : places.get(after.current),
      main.current,
    ],
  };
}

/** The row after the one that goes, else the one before it: where the keyboard goes next. */
export function besideRow<T>(
  rows: readonly T[],
  gone: string,
  idOf: (row: T) => string,
): string | undefined {
  const at = rows.findIndex((row) => idOf(row) === gone);
  const next = at === -1 ? undefined : (rows[at + 1] ?? rows[at - 1]);
  return next === undefined ? undefined : idOf(next);
}

/** A form's values, and how many of them differ from those it opened with. */
export function useSettingValues<T extends object>(before: T) {
  const [first, setFirst] = useState(before);
  const [values, setValues] = useState(before);
  const names = Object.keys(first) as (keyof T)[];
  return {
    values,
    first,
    set: (patch: Partial<T>) => {
      setValues((all) => ({ ...all, ...patch }));
    },
    /** The form starts anew from these, with nothing unsaved. */
    startFrom: (next: T) => {
      setFirst(next);
      setValues(next);
    },
    changes: names.filter((name) => JSON.stringify(first[name]) !== JSON.stringify(values[name]))
      .length,
  };
}
