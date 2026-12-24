'use client';

import { Button, cn } from '@shakti/ui';
import { CloseIcon } from '@shakti/ui/icons';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';

/** A row's place on the page: its name box, or one of its buttons. */
type Place = 'box' | 'up' | 'down';
export const rowPlace = (prefix: string, rowId: string, place: Place) =>
  `${prefix}-${rowId}-${place}`;

/**
 * Rows a person names, orders and takes out: the stages of a pipeline, the steps of a project, the
 * items of a checklist. The name has the whole line on a phone, and Move up, Move down and Remove
 * stand under it, each wide enough for a thumb. The focus follows the row that moved, on the same
 * button, and each change is said for a screen reader. Nothing is saved here.
 */
export function MovableRows<T extends { rowId: string; name: string }>({
  prefix,
  label,
  rows,
  box,
  beside,
  under,
  note,
  fixed,
  addId,
  onMove,
  onRemove,
}: {
  /** Names the rows' places, one to a page: "stage". */
  prefix: string;
  /** What the list holds, for screen readers. */
  label: string;
  rows: readonly T[];
  /** The name's `Field`; its box has the id `rowPlace(prefix, row.rowId, 'box')`. */
  box: (row: T, index: number) => ReactNode;
  /** A second control on the name's line, such as the kind of answer; under it on a phone. */
  beside?: (row: T, index: number) => ReactNode;
  /** What else the row says or holds, on a line of its own. */
  under?: (row: T, index: number) => ReactNode;
  /** A sentence about the row, under all of it: why it cannot be taken out. */
  note?: (row: T, index: number) => ReactNode;
  /** Whether the row cannot be taken out; the page says why in `note`. */
  fixed?: (row: T, index: number) => boolean;
  /** The button that adds a row, which takes the focus when the last one has gone. */
  addId: string;
  onMove: (index: number, by: -1 | 1) => void;
  onRemove: (index: number) => void;
}) {
  const t = useTranslations('settingsWork');
  const [told, setTold] = useState('');
  const focusNext = useRef<string | undefined>(undefined);
  // Once the rows stand in their new order: the browser lets the focus go with a row that moved.
  useEffect(() => {
    const id = focusNext.current;
    if (id === undefined) return;
    focusNext.current = undefined;
    document.getElementById(id)?.focus();
  }, [rows]);

  const nameOf = (row: T) => (row.name.trim() === '' ? t('thisRow') : row.name.trim());

  function move(row: T, index: number, by: -1 | 1) {
    const to = index + by;
    if (to < 0 || to >= rows.length) return;
    focusNext.current = rowPlace(prefix, row.rowId, by === 1 ? 'down' : 'up');
    setTold(t('moved', { name: nameOf(row), position: to + 1, count: rows.length }));
    onMove(index, by);
  }

  function remove(row: T, index: number) {
    const next = rows[index + 1] ?? rows[index - 1];
    focusNext.current = next === undefined ? addId : rowPlace(prefix, next.rowId, 'box');
    setTold(t('takenOut', { name: nameOf(row) }));
    onRemove(index);
  }

  return (
    <>
      <ol aria-label={label} className="flex flex-col">
        {rows.map((row, index) => {
          const name = nameOf(row);
          const said = note?.(row, index);
          return (
            <li
              key={row.rowId}
              className={cn(
                // On a phone a line of its own for the name, then what fits beside the buttons:
                // with large text they go under it rather than over it.
                'border-border items-start gap-x-2 gap-y-1 border-b py-2.5 max-md:flex max-md:flex-wrap md:grid md:gap-x-3',
                beside === undefined
                  ? 'md:grid-cols-[1.25rem_minmax(0,1fr)_auto]'
                  : 'md:grid-cols-[1.25rem_minmax(0,3fr)_minmax(0,2fr)_auto]',
              )}
            >
              <div className="max-md:flex max-md:w-full max-md:gap-2 md:contents">
                <span
                  aria-hidden
                  className="text-text-muted h-control max-md:h-control-phone flex w-5 shrink-0 items-center tabular-nums"
                >
                  {index + 1}
                </span>
                <div className="min-w-0 max-md:flex-1">{box(row, index)}</div>
              </div>
              {beside === undefined ? null : (
                <div className="min-w-0 max-md:flex-1 max-md:basis-36 max-md:pl-7">
                  {beside(row, index)}
                </div>
              )}
              {under === undefined ? null : (
                <div
                  className={cn(
                    'min-w-0 max-md:pl-7 md:col-start-2 md:row-start-2',
                    beside === undefined
                      ? 'max-md:min-h-control-phone max-md:flex max-md:flex-1 max-md:basis-36 max-md:items-center md:col-span-2'
                      : 'empty:hidden max-md:order-last max-md:basis-full md:col-span-3',
                  )}
                >
                  {under(row, index)}
                </div>
              )}
              {said === undefined || said === null ? null : (
                <p className="text-text-subtle text-body-dense min-w-0 max-md:order-last max-md:basis-full max-md:pl-7 md:col-span-2 md:col-start-2 md:row-start-3">
                  {said}
                </p>
              )}
              <div
                role="group"
                aria-label={t('rowActions', { name })}
                className="flex items-center max-md:ml-auto md:row-start-1 md:-col-start-2"
              >
                <Button
                  id={rowPlace(prefix, row.rowId, 'up')}
                  variant="ghost"
                  size="icon"
                  aria-label={t('moveUp', { name })}
                  title={t('moveUpShort')}
                  aria-disabled={index === 0 || undefined}
                  onClick={() => {
                    move(row, index, -1);
                  }}
                >
                  <ArrowUp aria-hidden />
                </Button>
                <Button
                  id={rowPlace(prefix, row.rowId, 'down')}
                  variant="ghost"
                  size="icon"
                  aria-label={t('moveDown', { name })}
                  title={t('moveDownShort')}
                  aria-disabled={index === rows.length - 1 || undefined}
                  onClick={() => {
                    move(row, index, 1);
                  }}
                >
                  <ArrowDown aria-hidden />
                </Button>
                {fixed?.(row, index) === true ? (
                  // Keeps the arrows of every row under each other.
                  <span aria-hidden className="size-control max-md:size-control-phone" />
                ) : (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t('remove', { name })}
                    title={t('removeShort')}
                    onClick={() => {
                      remove(row, index);
                    }}
                  >
                    <CloseIcon aria-hidden />
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <p role="status" className="sr-only">
        {told}
      </p>
    </>
  );
}
