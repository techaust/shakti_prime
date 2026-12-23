import type { ReactNode } from 'react';
import { CardList, type CardField } from './card-list';
import { join, roomForButtons } from './join';

/** A column of a plain table: a `DataGrid` column without its sorting and hiding. */
export interface PlainTableColumn<T> {
  id: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Amounts and counts are right-aligned (docs/08-design-system.md §6). */
  align?: 'start' | 'end';
  /** Tabular numerals, so digits line up down the column. */
  numeric?: boolean;
  /** The card's title on a phone, and the row's own name; the first column when none is marked. */
  primary?: boolean;
  /** Left out of the phone card, for a column that repeats the title. */
  hideOnPhone?: boolean;
}

/** The line of totals: its name, and a value under each column that has one. */
export interface PlainTableFoot {
  label: ReactNode;
  values: Readonly<Record<string, ReactNode>>;
}

/**
 * A small table (docs/08-design-system.md §6): a few columns that fit, no sorting, no paging and no
 * script, so a server component draws it. Where it has less room than a small page, by its own
 * width and not the screen's, each row is a card (`CardList`); one that is still too wide for its
 * place slides inside itself instead of running into what is beside it. A list with many columns,
 * or one a person sorts, pages or ticks, is a `DataGrid`.
 */
export function PlainTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  actions,
  foot,
}: {
  /** What the table lists, for screen readers. */
  caption: string;
  columns: readonly PlainTableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  /** The row's one button, with the column's name for screen readers. */
  actions?: { label: string; cell: (row: T) => ReactNode };
  foot?: PlainTableFoot;
}) {
  const title = columns.find((c) => c.primary === true) ?? columns[0];
  const lines = columns.filter((c) => c !== title && c.hideOnPhone !== true);
  const end = (c: PlainTableColumn<T>) => c.align === 'end' && 'text-right';
  const field = (c: PlainTableColumn<T>, value: ReactNode): CardField => ({
    id: c.id,
    label: c.header,
    value,
    ...(c.numeric === undefined ? {} : { numeric: c.numeric }),
  });
  const totals =
    foot === undefined
      ? []
      : [
          {
            key: 'foot',
            title: foot.label,
            fields: columns
              .filter((c) => foot.values[c.id] !== undefined)
              .map((c) => field(c, foot.values[c.id])),
          },
        ];
  return (
    <div className="@container">
      {/* The margin keeps the ring of a button at its edge, which the sliding box would cut. */}
      <div className="relative -m-1 hidden overflow-x-auto p-1 @md:block">
        <table className="w-full border-collapse">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-border border-b">
              {columns.map((c) => (
                <th
                  key={c.id}
                  scope="col"
                  className={join(
                    'text-text-muted text-caption px-3 py-2 text-left align-bottom font-medium',
                    'first:pl-0 last:pr-0',
                    end(c),
                  )}
                >
                  {c.header}
                </th>
              ))}
              {actions === undefined ? null : (
                <th scope="col" className="w-px py-2 pl-3">
                  <span className="sr-only">{actions.label}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={rowKey(row)} className="border-border hover:bg-surface-2 border-b">
                {columns.map((c) => {
                  const cell = {
                    className: join(
                      'px-3 py-2.5 align-middle font-normal break-words first:pl-0 last:pr-0',
                      c.align === 'end' ? 'text-right' : 'text-left',
                      c.numeric === true && 'whitespace-nowrap tabular-nums',
                    ),
                    children: c.cell(row),
                  };
                  return c === title ? (
                    <th key={c.id} scope="row" {...cell} />
                  ) : (
                    <td key={c.id} {...cell} />
                  );
                })}
                {actions === undefined ? null : (
                  <td className="py-1.5 pl-3 text-right whitespace-nowrap">{actions.cell(row)}</td>
                )}
              </tr>
            ))}
          </tbody>
          {foot === undefined ? null : (
            <tfoot>
              <tr className="font-semibold">
                {columns.map((c) => {
                  const cell = {
                    className: join(
                      'px-3 py-2.5 first:pl-0 last:pr-0',
                      c.align === 'end' ? 'text-right' : 'text-left',
                      c.numeric === true && 'whitespace-nowrap tabular-nums',
                    ),
                  };
                  return c === title ? (
                    <th key={c.id} scope="row" {...cell}>
                      {foot.label}
                    </th>
                  ) : (
                    <td key={c.id} {...cell}>
                      {foot.values[c.id]}
                    </td>
                  );
                })}
                {actions === undefined ? null : <td />}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <CardList
        label={caption}
        className="md:flex @md:hidden"
        items={[
          ...rows.map((row) => ({
            key: rowKey(row),
            title: title?.cell(row),
            fields: lines.map((c) => field(c, c.cell(row))),
            ...(actions === undefined
              ? {}
              : {
                  actions: (
                    <div className={join('max-w-full', roomForButtons)}>{actions.cell(row)}</div>
                  ),
                }),
          })),
          ...totals,
        ]}
      />
    </div>
  );
}
