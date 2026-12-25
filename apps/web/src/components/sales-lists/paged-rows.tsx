'use client';

import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ActionResult } from '../../actions/result';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';

interface ListPage<T> {
  items: T[];
  nextCursor: string | null;
}

/**
 * The rows of a list, the first page from the server and each next one on Load more, with the
 * keyboard's place on the first row that came. The page draws the list afresh (`key`) for another
 * view, search or choice, so an answer never lands in a list it was not asked for.
 */
export function PagedRows<T>({
  first,
  more,
  children,
}: {
  first: ListPage<T>;
  more: (cursor: string) => Promise<ActionResult<ListPage<T>>>;
  /** Draws the rows; the first link of a row opens its record. */
  children: (rows: readonly T[]) => ReactNode;
}) {
  const t = useTranslations('salesLists');
  const common = useTranslations('common');
  const [rows, setRows] = useState<readonly T[]>(first.items);
  const [cursor, setCursor] = useState(first.nextCursor);
  const { load, pending, failure } = useQuery<ListPage<T>>();
  const table = useRef<HTMLDivElement>(null);
  const shown = rows.length;
  const before = useRef(shown);
  useEffect(() => {
    if (before.current === shown) return;
    // The table and the phone's cards hold the same links; the ones in sight count.
    const links = [...(table.current?.querySelectorAll<HTMLElement>('[data-opens-row]') ?? [])];
    links.filter((link) => link.offsetParent !== null)[before.current]?.focus();
    before.current = shown;
  }, [shown]);
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div ref={table}>{children(rows)}</div>
      <FailureMessage failure={failure} />
      {cursor === null ? null : (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            pending={pending}
            onClick={() => {
              load(
                () => more(cursor),
                (page) => {
                  setRows((all) => [...all, ...page.items]);
                  setCursor(page.nextCursor);
                },
              );
            }}
          >
            {common('loadMore')}
          </Button>
        </div>
      )}
      <p role="status" className="sr-only">
        {shown === first.items.length ? '' : t('shown', { count: shown })}
      </p>
    </div>
  );
}
