// Items, reorder levels and purchase orders for the stock screens' lists (vs-stock), beside H1's
// stock fixture, written with the migrator connection. Every name starts with the run's tag, so a
// list searched by it answers this file's rows alone. Values are test data, never client figures.
import { newId, type Principal } from '@shakti/contracts';
import { asMigrator, asPrincipal } from '@shakti/db/testing';
import { stockMove } from '../../src/stock/move';

/** An item named `<tag> <name>`, not tracked by serial, counted in pieces. */
export async function namedItem(tag: string, name: string, category = 'pump'): Promise<string> {
  const id = newId();
  await asMigrator(async (m) => {
    await m`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked, is_active, is_stocked)
      values (${id}, ${`W${tag}-${name.toUpperCase()}`}, ${`${tag} ${name}`}, ${category}, '8413', 'nos',
              false, true, true)`;
    await m`insert into tax_rates (id, item_id, rate_pct, effective_from)
      values (${newId()}, ${id}, 12, '2020-01-01')`;
  });
  return id;
}

/** Stock in by an adjustment gain, posted by an Executive. */
export async function stockIn(
  by: Principal,
  entityId: number,
  binId: string,
  itemId: string,
  qty: string,
  unitCost = '10.00',
): Promise<void> {
  await asPrincipal(by, ({ tx }) =>
    stockMove(tx, [{ reason: 'adjust_gain', entityId, itemId, toBinId: binId, qty, unitCost }]),
  );
}

export async function reorderLevel(
  by: string,
  entityId: number,
  hubId: string,
  itemId: string,
  level: string,
): Promise<void> {
  await asMigrator(
    (
      m,
    ) => m`insert into reorder_rules (id, entity_id, item_id, warehouse_id, reorder_level, reorder_qty, created_by)
      values (${newId()}, ${entityId}, ${itemId}, ${hubId}, ${level}, 10, ${by})`,
  );
}

export interface OrderSpec {
  entityId: number;
  vendorId: string;
  hubId: string;
  itemId: string;
  qty: string;
  state: 'draft' | 'approved';
  /** Days from today (India) it is expected on; none when left out. */
  expectedIn?: number;
  unitFactor?: string;
}

/** A purchase order of one item, as its commands leave it. */
export async function orderOf(by: string, o: OrderSpec): Promise<{ id: string; poNo: string }> {
  const id = newId();
  const poNo = `WK/${id.slice(-12)}`;
  const approved = o.state === 'approved';
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id, state,
                 drafted_by, approved_by, approved_at, place_of_supply_state_code, expected_at, created_by)
        values (${id}, ${o.entityId}, ${poNo}, ${o.vendorId}, ${o.hubId}, ${o.state}, ${by},
                ${approved ? by : null}, ${approved ? new Date() : null}, '08',
                ${
                  o.expectedIn === undefined
                    ? null
                    : tx`(now() at time zone 'Asia/Kolkata')::date + ${o.expectedIn}::int`
                }, ${by})`;
      await tx`insert into po_lines (id, po_id, entity_id, line_no, item_id, qty, purchase_unit, unit_factor,
                 hsn, created_by)
        values (${newId()}, ${id}, ${o.entityId}, 1, ${o.itemId}, ${o.qty}, 'nos', ${o.unitFactor ?? '1'},
                '8413', ${by})`;
    }),
  );
  return { id, poNo };
}

export async function vendorNamed(by: string, name: string, leadTimeDays = 5): Promise<string> {
  const id = newId();
  await asMigrator(
    (m) => m`insert into vendors (id, name, lead_time_days, created_by)
      values (${id}, ${name}, ${leadTimeDays}, ${by})`,
  );
  return id;
}

/** Every page of a list, its rows in the order they came. */
export async function everyPage<T>(
  read: (cursor: string | undefined) => Promise<{ items: T[]; nextCursor: string | null }>,
  between?: (page: number) => Promise<void>,
): Promise<T[]> {
  const rows: T[] = [];
  let cursor: string | undefined;
  for (let page = 1; page <= 50; page += 1) {
    const answer = await read(cursor);
    rows.push(...answer.items);
    if (answer.nextCursor === null) return rows;
    cursor = answer.nextCursor;
    await between?.(page);
  }
  throw new Error('the list never ended');
}
