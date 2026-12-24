import { PlainTable, type ColumnSort } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import type { ReactElement } from 'react';

const CALLERS = [
  { id: 'north', name: 'callerNorth', late: 4, done: 61 },
  { id: 'south', name: 'callerSouth', late: 0, done: 74 },
  { id: 'dealers', name: 'callerDealers', late: 9, done: 38 },
] as const;

/** A column of the callers and its order, as an address writes it. */
export const CALLER_ORDERS = ['late-desc', 'late-asc', 'name-desc', 'name-asc'] as const;
export type CallerOrder = (typeof CALLER_ORDERS)[number];

/**
 * A table that a person sorts, drawn alike by a server and in the browser: `by` makes the link or
 * the button that asks for another order.
 */
export function CallersTable({
  order,
  by,
}: {
  order: CallerOrder;
  by: (next: CallerOrder) => ReactElement<object>;
}) {
  const t = useTranslations('design.controls');
  const up = order.endsWith('asc');
  const rows = CALLERS.map((caller) => ({ ...caller, name: t(caller.name) })).sort(
    (a, b) =>
      (up ? 1 : -1) *
      (order.startsWith('late') ? a.late - b.late : a.name.localeCompare(b.name, 'en-IN')),
  );
  const sort = (column: 'name' | 'late', upText: string, downText: string): ColumnSort =>
    order.startsWith(column)
      ? {
          by: by(`${column}-${up ? 'desc' : 'asc'}`),
          now: { order: up ? 'asc' : 'desc', text: up ? upText : downText },
        }
      : { by: by(`${column}-desc`) };
  return (
    <PlainTable
      caption={t('sortCaption')}
      sortLabel={t('sortBy')}
      rows={rows}
      rowKey={(row) => row.id}
      columns={[
        {
          id: 'name',
          header: t('caller'),
          cell: (row) => row.name,
          sort: sort('name', t('sortAz'), t('sortZa')),
        },
        {
          id: 'late',
          header: t('late'),
          cell: (row) => row.late,
          align: 'end',
          numeric: true,
          sort: sort('late', t('sortLeast'), t('sortMost')),
        },
        { id: 'done', header: t('done'), cell: (row) => row.done, align: 'end', numeric: true },
      ]}
    />
  );
}
