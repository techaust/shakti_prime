'use client';

import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Columns3 } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { Button } from './button';
import { cn } from './cn';
import { useScrolls, type HiddenSides } from './scroll-region';
import {
  columnLabel,
  isSortable,
  nextSort,
  primaryColumn,
  selectionState,
  toggleAllSelection,
  toggleRowSelection,
  visibleColumns,
  type GridColumnShape,
  type GridDensity,
  type GridSort,
} from './data-grid-state';
import { DeferredMenu } from './deferred-menu';
import { keepDates } from './keep-dates';
import { phoneField, PhoneRow, type PhoneColumn } from './phone-rows';
import { Skeleton } from './skeleton';
import { useDrawnParts } from './use-is-phone';

export interface DataGridColumn<T> extends GridColumnShape<T>, PhoneColumn {
  id: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Amounts and counts are right-aligned (docs/08-design-system.md §6). */
  align?: 'start' | 'end';
  /** Tabular numerals, so digits line up down the column. */
  numeric?: boolean;
  /**
   * The row's own name, which leads it on a phone. The column chooser never hides it, so a grid
   * always keeps at least one column.
   */
  primary?: boolean;
  /**
   * The column of the row's buttons: on a phone they stand at the right of the row or under it, and
   * the column's name goes. It need not be said of one whose id is `actions` or whose heading is
   * not in words.
   */
  rowAction?: boolean;
  className?: string;
}

export interface LoadMore {
  label: ReactNode;
  onLoadMore: () => void;
  pending: boolean;
}

/** The column chooser: a menu of checkboxes, one per column the person may hide. */
export interface ColumnChooser {
  /** The button's words, such as "Columns". */
  label: string;
  hidden: readonly string[];
  onHiddenChange: (hidden: string[]) => void;
  /** Said when the menu's code, loaded on first use, cannot be fetched. */
  failed: string;
}

/** Row height in the column chooser's menu (docs/08-design-system.md §5: 40 or 32 px rows). */
export interface DensityChoice {
  label: string;
  comfortable: string;
  compact: string;
  onChange: (density: GridDensity) => void;
  /** As the column chooser's `failed`: the two share one menu. */
  failed: string;
}

/**
 * Row selection, for a list with a bulk action: a checkbox on each row, one in the header that
 * ticks every loaded row, and a line that says how many are ticked. The caller holds the ticked
 * row keys and acts on them.
 */
export interface DataGridSelection<T> {
  selected: ReadonlySet<string>;
  onSelectedChange: (selected: Set<string>) => void;
  /** The header checkbox's name, such as "Select all loaded leads". */
  selectAllLabel: string;
  /** Each row checkbox's name, such as "Select Ramesh Patil". */
  selectRowLabel: (row: T) => string;
  /** The "{count} selected" line. */
  summary: (count: number) => ReactNode;
}

export interface DataGridProps<T> {
  /** What the table lists, for screen readers. */
  caption: string;
  columns: readonly DataGridColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  /** The first page is on its way: skeleton rows instead of content (never a spinner). */
  loading?: boolean;
  skeletonRows?: number;
  /** Shown when nothing is loading and there are no rows; an `EmptyState`. */
  empty: ReactNode;
  /** Keyset paging: the button appears while another page exists. */
  loadMore?: LoadMore | undefined;
  density?: GridDensity;
  /** Offers comfortable and compact rows in the column chooser's menu. */
  densityChoice?: DensityChoice | undefined;
  /**
   * The order shown by the sortable headers (a single chevron, `aria-sort`). The grid does not
   * reorder rows itself: the caller gives them in order. A keyset-paged list asks its query for
   * the order when the sort changes and reads the first page again, so the order covers every
   * row and "Load more" continues it; only its columns marked `sortable` that the query can
   * sort by show a sort button. A grid that holds all its rows in memory sorts them with
   * `sortRows` and each column's `sortValue`.
   */
  sort?: GridSort | null | undefined;
  onSortChange?: ((sort: GridSort | null) => void) | undefined;
  columnChooser?: ColumnChooser | undefined;
  /** Off unless given: only a list with a bulk action lets rows be ticked. */
  selectable?: DataGridSelection<T> | undefined;
  /** Controls shown at the start of the toolbar, such as the Views menu. */
  toolbar?: ReactNode;
  className?: string;
}

const alignClass = (align: DataGridColumn<unknown>['align']) =>
  align === 'end' ? 'text-right' : 'text-left';

function ariaSort(
  sortable: boolean,
  sort: GridSort | null | undefined,
  id: string,
): 'ascending' | 'descending' | 'none' | undefined {
  if (!sortable) return undefined;
  if (sort?.columnId !== id) return 'none';
  return sort.direction === 'asc' ? 'ascending' : 'descending';
}

/** A sortable header: the header's own words and one chevron, up or down, on the sorted column. */
function SortButton<T>({
  column,
  sort,
  onSortChange,
}: {
  column: DataGridColumn<T>;
  sort: GridSort | null | undefined;
  onSortChange: (sort: GridSort | null) => void;
}) {
  const active = sort?.columnId === column.id;
  const Chevron = active && sort.direction === 'desc' ? ChevronDown : ChevronUp;
  return (
    <button
      type="button"
      onClick={() => {
        onSortChange(nextSort(sort, column.id));
      }}
      className={cn(
        'datagrid-sort',
        column.align === 'end' && 'flex-row-reverse',
        active && 'text-text',
      )}
    >
      {column.header}
      <Chevron aria-hidden className={active ? undefined : 'opacity-0'} />
    </button>
  );
}

/**
 * A side of the table where columns stand out of sight: a shade along it, and an arrow that slides
 * the table there. The arrow is for a pointer and a finger. The keyboard slides the table itself,
 * and a screen reader reads every column wherever it stands, so for them there is none.
 */
function MoreAtSide({ side }: { side: keyof HiddenSides }) {
  const Arrow = side === 'left' ? ChevronLeft : ChevronRight;
  return (
    <div aria-hidden className="datagrid-more" data-side={side}>
      <button
        type="button"
        tabIndex={-1}
        // It goes once the last column is in sight, and would take the keyboard's place with it.
        onMouseDown={(event) => {
          event.preventDefault();
        }}
        onClick={(event) => {
          const box = event.currentTarget.parentElement?.parentElement?.firstElementChild;
          const step = (box?.clientWidth ?? 0) * 0.75;
          const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
          box?.scrollBy({
            left: side === 'left' ? -step : step,
            behavior: still ? 'auto' : 'smooth',
          });
        }}
      >
        <Arrow />
      </button>
    </div>
  );
}

function ChooserMenu<T>({
  columns,
  chooser,
  density,
  densityChoice,
}: {
  columns: readonly DataGridColumn<T>[];
  chooser: ColumnChooser | undefined;
  density: GridDensity;
  densityChoice: DensityChoice | undefined;
}) {
  const label = chooser?.label ?? densityChoice?.label ?? '';
  const failed = chooser?.failed ?? densityChoice?.failed ?? '';
  return (
    <DeferredMenu
      failed={failed}
      // Beside the menu's own code, so that a list downloads neither before it is asked for.
      load={() => import('./chooser-items')}
      trigger={
        <Button variant="secondary" size="sm">
          <Columns3 aria-hidden />
          {label}
        </Button>
      }
    >
      {(menu, { ChooserItems }) => (
        <ChooserItems
          menu={menu}
          columns={columns}
          chooser={chooser}
          density={density}
          densityChoice={densityChoice}
        />
      )}
    </DeferredMenu>
  );
}

/**
 * Data grid (docs/08-design-system.md §5, §6): a table with a sticky header on wider screens and compact rows
 * (`PhoneRow`) below `md`, so no page scrolls sideways on a phone; only the one the screen shows is
 * drawn. Paging is by "Load more", never numbered
 * pages, because the lists are keyset-paginated. Optional parts, each keyboard operable: sortable
 * headers, a column chooser with the row height, row selection, and a toolbar slot for saved views.
 */
export function DataGrid<T>({
  caption,
  columns: allColumns,
  rows,
  rowKey,
  loading = false,
  skeletonRows = 5,
  empty,
  loadMore,
  density = 'comfortable',
  densityChoice,
  sort,
  onSortChange,
  columnChooser,
  selectable,
  toolbar,
  className,
}: DataGridProps<T>) {
  const [tableBox, tableScrolls, hidden] = useScrolls();
  const drawn = useDrawnParts();
  const showSkeleton = loading && rows.length === 0;
  if (!showSkeleton && rows.length === 0) return <>{empty}</>;
  const columns = visibleColumns(allColumns, columnChooser?.hidden ?? []);
  // A button in a compact row (32 px) is shorter than the row, so it never fills it edge to edge.
  const rowHeight =
    density === 'compact'
      ? 'h-row-compact text-body-dense [&_button]:h-7 [&_button]:min-h-0'
      : 'h-row';
  const primary = primaryColumn(columns);
  // What a phone's row holds beside its name: the values, and the row's buttons.
  const onPhone = columns.filter((c) => c !== primary && c.hideOnPhone !== true);
  const isAction = (c: DataGridColumn<T>) =>
    c.rowAction ?? (c.id === 'actions' || columnLabel(c) === undefined);
  const buttons = onPhone.filter(isAction);
  const placeholders = Array.from({ length: skeletonRows }, (_, i) => i);
  const keys = rows.map(rowKey);
  const ticked = selectable === undefined ? 'none' : selectionState(selectable.selected, keys);
  const tickedCount =
    selectable === undefined ? 0 : keys.filter((k) => selectable.selected.has(k)).length;

  const tickBox = (label: string, checked: boolean, change: () => Set<string>, some = false) => (
    <input
      type="checkbox"
      className="accent-accent size-4 shrink-0 cursor-pointer align-middle"
      aria-label={label}
      checked={checked}
      ref={(el) => {
        if (el !== null) el.indeterminate = some;
      }}
      onChange={() => {
        selectable?.onSelectedChange(change());
      }}
    />
  );
  const selectAll =
    selectable === undefined
      ? null
      : tickBox(
          selectable.selectAllLabel,
          ticked === 'all',
          () => toggleAllSelection(selectable.selected, keys),
          ticked === 'some',
        );
  const selectRow = (row: T, key: string) =>
    selectable === undefined
      ? null
      : tickBox(selectable.selectRowLabel(row), selectable.selected.has(key), () =>
          toggleRowSelection(selectable.selected, key),
        );

  const hasChooser = columnChooser !== undefined || densityChoice !== undefined;
  const hasToolbar = toolbar !== undefined || hasChooser || selectable !== undefined;

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      {hasToolbar ? (
        <div className="flex flex-wrap items-center gap-2">
          {selectable === undefined ? null : (
            <label className="inline-flex items-center gap-2 text-body md:hidden">
              {selectAll}
              {selectable.selectAllLabel}
            </label>
          )}
          {selectable === undefined ? null : (
            <p className="text-text-muted text-body tabular-nums" aria-live="polite">
              {tickedCount > 0 ? selectable.summary(tickedCount) : null}
            </p>
          )}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {toolbar}
            {hasChooser ? (
              <ChooserMenu
                columns={allColumns}
                chooser={columnChooser}
                density={density}
                densityChoice={densityChoice}
              />
            ) : null}
          </div>
        </div>
      ) : null}

      {drawn.table ? (
        <div className={cn('relative', drawn.rows && 'hidden md:block')}>
          <div
            ref={tableBox}
            // A table that scrolls takes focus, so the keyboard can scroll it (WCAG 2.1.1).
            role="region"
            aria-label={caption}
            tabIndex={tableScrolls ? 0 : undefined}
            className="datagrid-box"
          >
            <table className="w-full border-collapse" aria-busy={loading || undefined}>
              <caption className="sr-only">{caption}</caption>
              <thead>
                <tr>
                  {selectable === undefined ? null : (
                    <th scope="col" className="datagrid-head w-10 text-left">
                      {selectAll}
                    </th>
                  )}
                  {columns.map((c) => {
                    const sortable = onSortChange !== undefined && isSortable(c);
                    return (
                      <th
                        key={c.id}
                        scope="col"
                        aria-sort={ariaSort(sortable, sort, c.id)}
                        className={cn('datagrid-head', alignClass(c.align), c.className)}
                      >
                        {sortable ? (
                          <SortButton column={c} sort={sort} onSortChange={onSortChange} />
                        ) : (
                          c.header
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {showSkeleton
                  ? placeholders.map((i) => (
                      <tr
                        key={i}
                        className={cn('border-border border-b last:border-b-0', rowHeight)}
                      >
                        {selectable === undefined ? null : <td className="px-3" />}
                        {columns.map((c) => (
                          <td key={c.id} className="px-3">
                            <Skeleton className="h-4 w-3/4" />
                          </td>
                        ))}
                      </tr>
                    ))
                  : rows.map((row) => {
                      const key = rowKey(row);
                      const isTicked = selectable?.selected.has(key) === true;
                      return (
                        <tr
                          key={key}
                          data-selected={isTicked || undefined}
                          className={cn(
                            'border-border hover:bg-surface-2 border-b last:border-b-0',
                            isTicked && 'bg-accent-soft',
                            rowHeight,
                          )}
                        >
                          {selectable === undefined ? null : (
                            <td className="w-10 px-3 align-middle">{selectRow(row, key)}</td>
                          )}
                          {columns.map((c) => (
                            <td
                              key={c.id}
                              className={cn(
                                'px-3 align-middle',
                                alignClass(c.align),
                                c.numeric && 'font-medium tabular-nums',
                                c.className,
                              )}
                            >
                              {keepDates(c.cell(row))}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
              </tbody>
            </table>
          </div>
          {hidden.left ? <MoreAtSide side="left" /> : null}
          {hidden.right ? <MoreAtSide side="right" /> : null}
        </div>
      ) : null}

      {drawn.rows ? (
        <ul
          className={cn('flex flex-col', drawn.table && 'md:hidden')}
          aria-label={caption}
          aria-busy={loading || undefined}
        >
          {showSkeleton
            ? placeholders.map((i) => (
                <li key={i} className="border-border flex flex-col gap-2 border-b py-3">
                  <Skeleton className="h-5 w-1/2" />
                  <Skeleton className="h-4 w-3/4" />
                </li>
              ))
            : rows.map((row) => {
                const key = rowKey(row);
                return (
                  <PhoneRow
                    key={key}
                    title={primary?.cell(row)}
                    fields={onPhone
                      .filter((c) => !isAction(c))
                      .map((c) => phoneField(c, c.cell(row)))}
                    actions={
                      buttons.length === 0
                        ? undefined
                        : buttons.map((c) => <Fragment key={c.id}>{c.cell(row)}</Fragment>)
                    }
                    chosen={selectable?.selected.has(key) === true}
                    tick={
                      selectable === undefined ? undefined : (
                        // The box keeps its place; the space of the row around it can be pressed
                        // too, 44 px each way (docs/08-design-system.md §9).
                        <label className="phone-tick">
                          <span>{selectRow(row, key)}</span>
                        </label>
                      )
                    }
                  />
                );
              })}
        </ul>
      ) : null}

      {loadMore === undefined || showSkeleton ? null : (
        <Button
          variant="secondary"
          className="self-center"
          pending={loadMore.pending}
          onClick={loadMore.onLoadMore}
        >
          {loadMore.label}
        </Button>
      )}
    </div>
  );
}
