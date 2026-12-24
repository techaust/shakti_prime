import { cloneElement, type ReactElement, type ReactNode } from 'react';
import { CardList, type CardField } from './card-list';
import { ICON_SIZE, OpenDownIcon, RisingIcon, SortableIcon } from './icons';
import { join, roomForButtons } from './join';

/** Sorting by a column. The table never sorts its rows itself: the caller gives them in order. */
export interface ColumnSort {
  /**
   * The caller's own link or button that asks for this column's next order, without words: the
   * table puts the column's heading in it.
   */
  by: ReactElement<{
    className?: string;
    children?: ReactNode;
    'aria-current'?: 'true' | undefined;
  }>;
  /** Given while the table is sorted by this column: which way, and in words, "most first". */
  now?: { order: 'asc' | 'desc'; text: string };
}

/** A column of a plain table: a `DataGrid` column, whose sorting is the caller's link or button. */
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

/** A column of a table that sorts, which one of its columns at least does. */
export interface SortedColumn<T> extends PlainTableColumn<T> {
  sort?: ColumnSort | undefined;
}

/** The line of totals: its name, and a value under each column that has one. */
export interface PlainTableFoot {
  label: ReactNode;
  values: Readonly<Record<string, ReactNode>>;
}

/** The caller's link or button with the heading's words and the sign of the order. */
function SortHeading({
  header,
  sort,
  atEnd,
}: {
  header: ReactNode;
  sort: ColumnSort;
  atEnd: boolean;
}) {
  const { by, now } = sort;
  const Sign = now === undefined ? SortableIcon : now.order === 'asc' ? RisingIcon : OpenDownIcon;
  return cloneElement(by, {
    className: join(
      // High enough to press, and level with the headings that sort nothing.
      'hover:text-text -my-1 inline-flex min-h-6 items-center align-middle gap-1 rounded-sm text-left',
      // For a finger it is as high as the whole heading, with the space around it.
      'max-md:min-h-control-phone max-md:-my-2',
      // The words stay over their figures.
      atEnd && 'flex-row-reverse text-right',
      now !== undefined && 'text-text font-semibold',
    ),
    children: (
      <>
        <span>{header}</span>
        <Sign aria-hidden className={join(ICON_SIZE.inline, 'shrink-0')} />
      </>
    ),
  });
}

/**
 * The orders to choose from above the cards, which have no headings: the same links or buttons,
 * and the one in force says its order in words, since no heading carries `aria-sort` there.
 */
function CardOrders<T>({ label, columns }: { label: string; columns: readonly SortedColumn<T>[] }) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex flex-wrap items-center gap-2 pb-2 @md:hidden"
    >
      <span aria-hidden className="text-text-muted font-medium">
        {label}
      </span>
      {columns.map(({ id, header, sort }) => {
        if (sort === undefined) return null;
        const { by, now } = sort;
        const Sign = now?.order === 'asc' ? RisingIcon : OpenDownIcon;
        return cloneElement(by, {
          key: id,
          'aria-current': now === undefined ? undefined : 'true',
          className: join(
            // A link does not stand its words in the middle by itself, as a button does.
            'min-h-control-phone min-w-0 content-center rounded-md border px-3 py-1.5 text-left break-words',
            now === undefined
              ? 'border-border-strong bg-surface'
              : 'border-accent bg-accent-soft text-accent-text font-medium',
          ),
          children: (
            <>
              {header}
              {now === undefined ? null : (
                <>
                  {`, ${now.text} `}
                  {/* In the line of the words, so that large text keeps the button's whole width. */}
                  <Sign
                    aria-hidden
                    className={join(ICON_SIZE.inline, 'inline align-text-bottom')}
                  />
                </>
              )}
            </>
          ),
        });
      })}
    </div>
  );
}

const ARIA_SORT = { asc: 'ascending', desc: 'descending' } as const;

/**
 * A small table (docs/08-design-system.md §6): a few columns that fit, no paging and no script, so
 * a server component draws it. Where it has less room than a small page, by its own width and not
 * the screen's, each row is a card (`CardList`); one that is still too wide for its place slides
 * inside itself instead of running into what is beside it. A heading that sorts is the caller's
 * own link or button (`sort`), and the same ones stand above the cards. A list with many columns,
 * or one a person pages or ticks, is a `DataGrid`.
 */
export function PlainTable<T>({
  caption,
  columns: given,
  rows,
  rowKey,
  actions,
  foot,
  sortLabel,
}: {
  /** What the table lists, for screen readers. */
  caption: string;
  rows: readonly T[];
  rowKey: (row: T) => string;
  /** The row's one button, with the column's name for screen readers. */
  actions?: { label: string; cell: (row: T) => ReactNode };
  foot?: PlainTableFoot;
} & (
  | { columns: readonly (PlainTableColumn<T> & { sort?: undefined })[]; sortLabel?: undefined }
  | {
      columns: readonly SortedColumn<T>[];
      /** Names the orders above the cards: "Sort by". */
      sortLabel: string;
    }
)) {
  const columns: readonly SortedColumn<T>[] = given;
  const sorts = columns.some((c) => c.sort !== undefined);
  const title = columns.find((c) => c.primary === true) ?? columns[0];
  const lines = columns.filter((c) => c !== title && c.hideOnPhone !== true);
  // Headings of one line and of 44 px stand level by their middles.
  const level = sorts && 'max-md:align-middle';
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
                  aria-sort={
                    c.sort === undefined
                      ? undefined
                      : c.sort.now === undefined
                        ? 'none'
                        : ARIA_SORT[c.sort.now.order]
                  }
                  className={join(
                    'text-text-muted text-caption px-3 py-2 text-left align-bottom font-medium',
                    'first:pl-0 last:pr-0',
                    level,
                    end(c),
                  )}
                >
                  {c.sort === undefined ? (
                    c.header
                  ) : (
                    <SortHeading header={c.header} sort={c.sort} atEnd={c.align === 'end'} />
                  )}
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
      {sortLabel === undefined || !sorts ? null : (
        <CardOrders label={sortLabel} columns={columns} />
      )}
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
