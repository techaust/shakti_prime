'use client';

import { useState } from 'react';
import type { ActionResult } from '../../actions/result';
import { useQuery } from '../screens/use-command';

export interface ListPage<T> {
  items: T[];
  nextCursor: string | null;
}

/**
 * The rows of a list that grows: the page's first ones, and under them the ones each Load more
 * brings. The rows before stay, also when the next ones do not come.
 */
export function usePagedRows<T>(
  first: ListPage<T>,
  more: (cursor: string) => Promise<ActionResult<ListPage<T>>>,
) {
  const [rows, setRows] = useState<readonly T[]>(first.items);
  const [cursor, setCursor] = useState(first.nextCursor);
  const { load, pending, failure } = useQuery<ListPage<T>>();
  return {
    rows,
    pending,
    failure,
    /** Brings the next ones; none when all are here. */
    loadMore:
      cursor === null
        ? undefined
        : () => {
            load(
              () => more(cursor),
              (page) => {
                setRows((all) => [...all, ...page.items]);
                setCursor(page.nextCursor);
              },
            );
          },
  };
}
