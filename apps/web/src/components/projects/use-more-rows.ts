'use client';

import { useIsPhone } from '@shakti/ui';
import { useState } from 'react';
import type { ActionResult } from '../../actions/result';
import { useQuery } from '../screens/use-command';

/** How many more lines a phone shows at each press of Load more. */
const PHONE_ROWS = 20;

/**
 * A list read a page at a time after the first, which the server drew. A phone shows twenty of
 * them and twenty more at each press, from what is here before it reads further.
 */
export function useMoreRows<T>(
  first: { rows: readonly T[]; cursor: string | null },
  read: (cursor: string) => Promise<ActionResult<{ rows: readonly T[]; cursor: string | null }>>,
) {
  const phone = useIsPhone();
  const [rows, setRows] = useState(first.rows);
  const [cursor, setCursor] = useState(first.cursor);
  const [shown, setShown] = useState(PHONE_ROWS);
  // The page was read again, after an act or with other filters: the list starts afresh with it.
  const [seen, setSeen] = useState(first.rows);
  if (seen !== first.rows) {
    setSeen(first.rows);
    setRows(first.rows);
    setCursor(first.cursor);
    setShown(PHONE_ROWS);
  }
  const query = useQuery<{ rows: readonly T[]; cursor: string | null }>();
  const hidden = phone && rows.length > shown;
  return {
    rows: hidden ? rows.slice(0, shown) : rows,
    more: hidden || cursor !== null,
    pending: query.pending,
    failure: query.failure,
    loadMore: () => {
      setShown((now) => now + PHONE_ROWS);
      if (hidden || cursor === null) return;
      query.load(
        () => read(cursor),
        (page) => {
          setRows((all) => [...all, ...page.rows]);
          setCursor(page.cursor);
        },
      );
    },
  };
}
