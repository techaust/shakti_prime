'use client';

import type { PricedSort } from '@shakti/contracts';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { ActionResult } from '../../actions/result';
import { PRICED_SORT_COLUMNS } from '../../screens/contract-values';
import { sortInput, toListSort } from '../screens/list-sort';
import { useQuery } from '../screens/use-command';
import { useGridView } from '../screens/use-grid-view';

interface RowsPage<Row> {
  items: Row[];
  nextCursor: string | null;
}

/** The same order for the lists without prices, which call the code by its old name. */
export const keptOrder = ({ column, direction }: PricedSort) => ({
  column: column === 'code' ? ('sku' as const) : column,
  direction,
});

/**
 * The rows of a grid whose search and filters stand in the address, so that the server reads its
 * first page, and whose columns, row height and order are the person's own, kept in a saved view.
 * An order asks for the first page again here; a new search goes on in the order chosen. An answer
 * for an earlier search or order is dropped.
 */
export function useAddressGrid<Row>({
  first,
  asked,
  read,
}: {
  first: RowsPage<Row>;
  /** What the first page was read for, as one text: another one is another list. */
  asked: string;
  read: (more: { sort?: PricedSort; cursor?: string }) => Promise<ActionResult<RowsPage<Row>>>;
}) {
  const [page, setPage] = useState({ asked, rows: first.items, cursor: first.nextCursor });
  const [loadingMore, setLoadingMore] = useState(false);
  const { load, pending, failure } = useQuery<RowsPage<Row>>();
  const order = useRef<PricedSort | undefined>(undefined);
  // The search and the order whose rows are wanted.
  const wanted = useRef<object>({});

  const readFirst = () => {
    const mine = {};
    wanted.current = mine;
    load(
      () => read(sortInput(order.current)),
      (answer) => {
        if (wanted.current === mine)
          setPage({ asked, rows: answer.items, cursor: answer.nextCursor });
      },
    );
  };
  const view = useGridView({
    onSortChange: (next) => {
      order.current = toListSort(next, PRICED_SORT_COLUMNS);
      setLoadingMore(false);
      readFirst();
    },
    density: 'comfortable',
  });

  // Another search arrived with its own first page, in the list's own order.
  if (page.asked !== asked) {
    setPage({ asked, rows: first.items, cursor: first.nextCursor });
    setLoadingMore(false);
  }
  const inOrder = useEffectEvent(() => {
    wanted.current = {};
    if (order.current !== undefined) readFirst();
  });
  useEffect(() => {
    inOrder();
  }, [asked]);

  const loadMore = () => {
    if (page.cursor === null) return;
    const mine = wanted.current;
    const { cursor } = page;
    setLoadingMore(true);
    load(
      () => read({ ...sortInput(order.current), cursor }),
      (answer) => {
        if (wanted.current !== mine) return;
        setLoadingMore(false);
        setPage((now) => ({
          ...now,
          rows: [...now.rows, ...answer.items],
          cursor: answer.nextCursor,
        }));
      },
    );
  };

  return {
    rows: page.rows,
    view,
    failure,
    loading: pending && !loadingMore,
    loadMore:
      page.cursor === null ? undefined : { onLoadMore: loadMore, pending: loadingMore && pending },
  };
}
