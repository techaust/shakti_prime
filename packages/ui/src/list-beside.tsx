'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { join } from './join';

/** What stands beside the list. */
export interface BesideItem {
  id: string;
  /** What it is, for screen readers, which the focus lands on: "Reply for Chomu". */
  label: string;
  body: ReactNode;
}

const ROW = 'data-beside-row';
const rowsOf = (list: HTMLElement) => Array.from(list.querySelectorAll<HTMLElement>(`[${ROW}]`));

/** The row to return to: the one that was open or, if it has left the list, what took its place. */
export function rowToReturnTo(ids: readonly string[], last: string, index: number): number {
  const same = ids.indexOf(last);
  return same >= 0 ? same : Math.min(Math.max(index, 0), ids.length - 1);
}

/**
 * A list beside the chosen item (docs/08-design-system.md §6). With room for both (`lg`, with the
 * menu open) they stand side by side; with less, as on a phone, one at a time, with the way back
 * above the item. Which item is chosen is the caller's, best kept in the address. The focus goes
 * to an item as it opens; on the way back it goes to the item's row, and the list stands where it
 * was left. The rows are `BesideRow`s.
 */
export function ListBeside({
  listLabel,
  list,
  chosen,
  back,
  nothing,
  listWidth = 'wide',
}: {
  listLabel: string;
  list: ReactNode;
  chosen: BesideItem | null;
  /** The caller's link or button that closes the item: "All decisions". */
  back: ReactNode;
  /** Beside the list while nothing is chosen, where there is room. */
  nothing: ReactNode;
  /** The list's own width beside the item: 300 px, or 264 px for a queue of names. */
  listWidth?: 'narrow' | 'wide';
}) {
  const listBox = useRef<HTMLElement>(null);
  const itemBox = useRef<HTMLElement>(null);
  const id = chosen?.id ?? null;
  const shown = useRef(id);
  /** Where the list was left: how far down the page, and the row's place in it. */
  const left = useRef<{ scroll: number; index: number } | null>(null);
  const alone = useRef(false);

  useEffect(() => {
    const last = shown.current;
    if (last === id) return;
    shown.current = id;
    const box = listBox.current;
    const item = itemBox.current;
    if (box === null || item === null) return;
    if (id !== null) {
      alone.current = box.getClientRects().length === 0;
      item.focus({ preventScroll: true });
      const { top } = item.getBoundingClientRect();
      if (top < 0 || top > window.innerHeight / 2) item.scrollIntoView({ block: 'start' });
      return;
    }
    const rows = rowsOf(box);
    const row =
      last === null
        ? undefined
        : rows[
            rowToReturnTo(
              rows.map((r) => r.getAttribute(ROW) ?? ''),
              last,
              left.current?.index ?? 0,
            )
          ];
    if (alone.current && left.current !== null) window.scrollTo(0, left.current.scroll);
    (row ?? box).focus({ preventScroll: true });
    (row ?? box).scrollIntoView({ block: 'nearest' });
  }, [id]);

  return (
    <div className="@container min-w-0">
      <div
        className={join(
          'grid min-w-0 grid-cols-1 items-start gap-6 @2xl:gap-8',
          listWidth === 'wide'
            ? '@2xl:grid-cols-[18.75rem_minmax(0,1fr)]'
            : '@2xl:grid-cols-[16.5rem_minmax(0,1fr)]',
        )}
      >
        <section
          ref={listBox}
          aria-label={listLabel}
          tabIndex={-1}
          onClickCapture={(event) => {
            const row = (event.target as Element).closest<HTMLElement>(`[${ROW}]`);
            if (row === null) return;
            left.current = {
              scroll: window.scrollY,
              index: rowsOf(event.currentTarget).indexOf(row),
            };
          }}
          className={join(
            'min-w-0 scroll-my-20 outline-none',
            // The list keeps its place while a long item is read.
            '@2xl:sticky @2xl:top-20 @2xl:max-h-[calc(100dvh-7rem)] @2xl:overflow-y-auto',
            chosen !== null && '@max-2xl:hidden',
          )}
        >
          {list}
        </section>
        <section
          ref={itemBox}
          aria-label={chosen?.label}
          tabIndex={-1}
          className={join(
            // An email or a code in the item breaks rather than push the page sideways.
            'flex min-w-0 scroll-mt-20 flex-col gap-3 rounded-lg break-words outline-offset-4',
            chosen === null && '@max-2xl:hidden',
          )}
        >
          {chosen === null ? (
            nothing
          ) : (
            <>
              {/* With both in sight it is for the keyboard: a list may be fifty rows long. */}
              <div className="text-accent-text [&>*]:min-h-control-phone font-medium @2xl:sr-only @2xl:focus-within:not-sr-only [&>*]:inline-flex [&>*]:items-center [&>*]:gap-1 [&>*]:text-left [&>*]:underline-offset-4 [&>*:hover]:underline">
                {back}
              </div>
              {chosen.body}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
