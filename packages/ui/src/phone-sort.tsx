'use client';

import { useId } from 'react';
import type { GridSort } from './data-grid-state';
import { Select } from './input';

/** One order the list can be in, in words: "Latest first", "Name, A to Z". */
export interface PhoneSortOrder extends GridSort {
  text: string;
}

/**
 * Sorting on a phone (docs/08-design-system.md §6, S10): a `DataGrid`'s cards have no headings to
 * press, so this box offers the same orders by name. It goes in the grid's `toolbar` with the same
 * `sort` and `onSortChange`, and shows below `md` only. `orders` names every order the headings can
 * give, so that the box and the headings always agree.
 */
export function PhoneSort({
  label,
  ownOrder,
  orders,
  sort,
  onSortChange,
}: {
  /** The box's name: "Sort by". */
  label: string;
  /** The list's own order, in words: "Newest first". */
  ownOrder: string;
  orders: readonly PhoneSortOrder[];
  sort: GridSort | null | undefined;
  onSortChange: (sort: GridSort | null) => void;
}) {
  const id = useId();
  const chosen = orders.findIndex(
    (order) => order.columnId === sort?.columnId && order.direction === sort.direction,
  );
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 md:hidden">
      <label htmlFor={id} className="text-text-muted text-body shrink-0 font-medium">
        {label}
      </label>
      {/* With large text on a small phone the box goes under its name. */}
      <div className="min-w-0 grow basis-40">
        <Select
          id={id}
          value={chosen}
          onChange={(event) => {
            const order = orders[Number(event.target.value)];
            onSortChange(
              order === undefined ? null : { columnId: order.columnId, direction: order.direction },
            );
          }}
        >
          <option value={-1}>{ownOrder}</option>
          {orders.map((order, i) => (
            <option key={`${order.columnId}-${order.direction}`} value={i}>
              {order.text}
            </option>
          ))}
        </Select>
      </div>
    </div>
  );
}
