'use client';

import { useIsPhone } from '@shakti/ui';
import { useEffect, useEffectEvent, useState } from 'react';
import type { ActionResult } from '../../actions/result';
import { settle } from '../screens/settle';
import { useQuery } from '../screens/use-command';

/** How many more lines a phone shows at each press of Load more. */
const PHONE_ROWS = 20;

interface Page<T> {
  rows: readonly T[];
  cursor: string | null;
}

/** `rows` with the ones of `more` that are not among them. */
function joined<T extends { id: string }>(rows: readonly T[], more: readonly T[]): readonly T[] {
  const here = new Set(rows.map((row) => row.id));
  return [...rows, ...more.filter((row) => !here.has(row.id))];
}

/**
 * A list read a page at a time after the first, which the server drew. A phone shows twenty of
 * them and twenty more at each press, from what is here before it reads further. After an act the
 * server draws the first page again: the lines read after it stay where they are and are read
 * again behind it, so nobody loses their place. (Other filters make another list, by its key.)
 */
export function useMoreRows<T extends { id: string }>(
  first: Page<T>,
  read: (cursor: string) => Promise<ActionResult<Page<T>>>,
) {
  const phone = useIsPhone();
  const [rows, setRows] = useState(first.rows);
  const [cursor, setCursor] = useState(first.cursor);
  const [shown, setShown] = useState(PHONE_ROWS);
  const [seen, setSeen] = useState(first.rows);
  /** The first page drawn again, with how many lines there were, while the rest is read again. */
  const [again, setAgain] = useState<Page<T> & { wanted: number }>();
  if (seen !== first.rows) {
    setSeen(first.rows);
    if (rows.length > seen.length) {
      setRows(joined(first.rows, rows.slice(seen.length)));
      setAgain({ ...first, wanted: rows.length });
    } else {
      setRows(first.rows);
      setCursor(first.cursor);
    }
  }
  const next = useEffectEvent(read);
  useEffect(() => {
    if (again === undefined) return;
    const reading = { stopped: false };
    void (async () => {
      let page: Page<T> = again;
      while (page.cursor !== null && page.rows.length < again.wanted) {
        const at = page.cursor;
        const answer = await settle(() => next(at));
        if (reading.stopped) return;
        // Not read: the first page alone is true, and Load more reads on from it.
        if (!answer.ok) {
          page = again;
          break;
        }
        page = { rows: joined(page.rows, answer.data.rows), cursor: answer.data.cursor };
      }
      setRows(page.rows);
      setCursor(page.cursor);
      setAgain(undefined);
    })();
    return () => {
      reading.stopped = true;
    };
  }, [again]);
  const query = useQuery<Page<T>>();
  const hidden = phone && rows.length > shown;
  return {
    rows: hidden ? rows.slice(0, shown) : rows,
    more: hidden || cursor !== null,
    pending: query.pending || again !== undefined,
    failure: query.failure,
    loadMore: () => {
      setShown((now) => now + PHONE_ROWS);
      if (hidden || cursor === null || again !== undefined) return;
      query.load(
        () => read(cursor),
        (page) => {
          setRows((all) => joined(all, page.rows));
          setCursor(page.cursor);
        },
      );
    },
  };
}
