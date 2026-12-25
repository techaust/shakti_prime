'use client';

import { useState } from 'react';
import type { ActionResult } from '../../actions/result';
import { useQuery } from './use-command';

/** A page of a list and where the next one starts. */
interface Page {
  items: unknown[];
  nextCursor: string | null;
}

/**
 * A list whose first page the server drew, with the pages a person asks for after it. Another
 * first page (a filter, another view, or the same page read again) starts it over, and an answer
 * for the one before is dropped.
 */
export function usePages<P extends Page>(
  initial: P,
  read: (cursor: string) => Promise<ActionResult<P>>,
) {
  const [shown, setShown] = useState<{ first: P; items: P['items']; next: string | null }>({
    first: initial,
    items: initial.items,
    next: initial.nextCursor,
  });
  if (shown.first !== initial) {
    setShown({ first: initial, items: initial.items, next: initial.nextCursor });
  }
  const { load, pending, failure } = useQuery<P>();
  const { next } = shown;
  return {
    items: shown.items,
    pending,
    failure,
    /** Reads the next page; undefined after the last. */
    more:
      next === null
        ? undefined
        : () => {
            load(
              () => read(next),
              (page) => {
                setShown((now) =>
                  now.first !== initial || now.next !== next
                    ? now
                    : {
                        first: now.first,
                        items: [...now.items, ...page.items],
                        next: page.nextCursor,
                      },
                );
              },
            );
          },
  };
}
