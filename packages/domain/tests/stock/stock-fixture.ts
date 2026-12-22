// Hubs, bins and items for the stock ledger's tests (H1), written with the migrator connection.
// Every code carries the run's tag, and what a file made is removed when it ends: `listHubs()`
// reads every hub of the group, so the hubs of many runs would slow every later read of them.
// Values are test data, never copy.
import { newId } from '@shakti/contracts';
import { asMigrator, testTag, type MigratorTx } from '@shakti/db/testing';
import { afterAll } from 'vitest';

export interface StockFixture {
  tag: string;
  /** A godown with its receiving and dispatch bins and two storage bins. */
  hub: string;
  receiving: string;
  dispatch: string;
  binA: string;
  binB: string;
  /** A second godown with one storage bin, and the transit hub's bin pairing the two. */
  otherHub: string;
  otherBin: string;
  transitHub: string;
  transitBin: string;
  /** A bin archived after it was made. */
  archivedBin: string;
  /** Items: counted in metres, tracked by serial, inactive, archived. */
  cable: string;
  pump: string;
  inactive: string;
  archived: string;
}

/** The fixtures this file made and has not removed. */
const made: StockFixture[] = [];
/** Hubs the file made beside them. */
const ownHubs: string[] = [];

/** Has a hub the file made itself, with what is put in it, removed with the fixture's. */
export function removeHubAtEnd(hubId: string): void {
  ownHubs.push(hubId);
}

// Registered as the file that imports this module is read, so it runs after the file's own hooks.
afterAll(removeStockFixtures);

/** A foreign key: the child's columns and the parent's, in step. */
interface ForeignKey {
  child: string;
  parent: string;
  childColumns: string[];
  parentColumns: string[];
}

/** The rows of a table a removal takes, by their place in it (nothing is written meanwhile). */
type Taken = Map<string, Set<string>>;

/** The rows, and every row that names one of them, however far: a movement, its cost, a dispatch. */
async function withDependants(
  tx: MigratorTx,
  keys: readonly ForeignKey[],
  table: string,
  ids: readonly string[],
): Promise<Taken> {
  const taken: Taken = new Map();
  const queue: { table: string; rows: string[] }[] = [];
  const take = (from: string, rows: readonly string[]) => {
    const held = taken.get(from) ?? new Set<string>();
    const fresh = rows.filter((row) => !held.has(row));
    if (fresh.length === 0) return;
    fresh.forEach((row) => held.add(row));
    taken.set(from, held);
    queue.push({ table: from, rows: fresh });
  };
  const roots = await tx<{ at: string }[]>`
    select ctid::text as at from ${tx(table)} where id = any(${ids as string[]}::uuid[])`;
  take(
    table,
    roots.map((r) => r.at),
  );
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    const { table: parent, rows: parentRows } = next;
    for (const key of keys.filter((k) => k.parent === parent)) {
      const on = key.childColumns.map((c, i) => `c."${c}" = p."${key.parentColumns[i] ?? ''}"`);
      const rows = await tx.unsafe<{ at: string }[]>(
        `select distinct c.ctid::text as at from public."${key.child}" c
           join public."${key.parent}" p on ${on.join(' and ')}
          where p.ctid = any($1::tid[])`,
        [parentRows],
      );
      take(
        key.child,
        rows.map((r) => r.at),
      );
    }
  }
  return taken;
}

async function remove(tx: MigratorTx, taken: Taken): Promise<void> {
  for (const [table, rows] of taken) {
    await tx`delete from ${tx(table)} where ctid = any(${[...rows]}::tid[])`;
  }
}

/** What only describes an item; anything else that names one is another record's line. */
const ITEM_DETAILS: ReadonlySet<string> = new Set([
  'items',
  'item_costs',
  'item_vendors',
  'price_list_items',
  'pump_curves',
  'reorder_rules',
  'serials',
  'stock_balances',
  'stock_movement_costs',
  'stock_movements',
  'tax_rates',
]);

/** People, companies and customers: never removed with a hub, whatever comes to name one. */
const NEVER: ReadonlySet<string> = new Set([
  'accounts',
  'contacts',
  'entities',
  'items',
  'opportunities',
  'principals',
  'users',
]);

/**
 * Removes the hubs and bins of the fixtures this file made, with everything put in them (the
 * append-only ledger's rows too, so the triggers are off for the transaction), then their items.
 * An item an order, a quote or a purchase still names stays, archived.
 */
export async function removeStockFixtures(): Promise<void> {
  const fixtures = made.splice(0);
  const hubIds = [
    ...ownHubs.splice(0),
    ...fixtures.flatMap((f) => [f.hub, f.otherHub, f.transitHub]),
  ];
  if (hubIds.length === 0) return;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const keys = await tx<ForeignKey[]>`
        select c.conrelid::regclass::text as child, c.confrelid::regclass::text as parent,
               (select array_agg(a.attname::text order by k.n)
                  from unnest(c.conkey) with ordinality k(num, n)
                  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.num) as "childColumns",
               (select array_agg(a.attname::text order by k.n)
                  from unnest(c.confkey) with ordinality k(num, n)
                  join pg_attribute a on a.attrelid = c.confrelid and a.attnum = k.num) as "parentColumns"
          from pg_constraint c
         where c.contype = 'f' and c.connamespace = 'public'::regnamespace`;
      const hubs = await withDependants(tx, keys, 'warehouses', hubIds);
      const kept = [...hubs.keys()].filter((table) => NEVER.has(table));
      if (kept.length > 0) throw new Error(`a fixture's hub is named by ${kept.join(', ')}`);
      await remove(tx, hubs);
      for (const item of fixtures.flatMap((f) => [f.cable, f.pump, f.inactive, f.archived])) {
        const taken = await withDependants(tx, keys, 'items', [item]);
        if ([...taken.keys()].every((table) => ITEM_DETAILS.has(table))) await remove(tx, taken);
        else
          await tx`update items set archived_at = coalesce(archived_at, now()) where id = ${item}`;
      }
    }),
  );
}

/** A fresh set of hubs, bins and items for one test file, removed when the file ends. */
export async function stockFixture(createdBy: string): Promise<StockFixture> {
  const tag = testTag(8).toUpperCase();
  const f: StockFixture = {
    tag,
    hub: newId(),
    receiving: newId(),
    dispatch: newId(),
    binA: newId(),
    binB: newId(),
    otherHub: newId(),
    otherBin: newId(),
    transitHub: newId(),
    transitBin: newId(),
    archivedBin: newId(),
    cable: newId(),
    pump: newId(),
    inactive: newId(),
    archived: newId(),
  };
  const [pairA, pairB] = [f.hub, f.otherHub].sort();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by) values
        (${f.hub}, ${`H${tag}`}, ${`Hub ${tag}`}, 'godown', '08', '302001', ${createdBy}),
        (${f.otherHub}, ${`O${tag}`}, ${`Other hub ${tag}`}, 'factory', '08', '302002', ${createdBy})`;
      await tx`insert into warehouses (id, code, name, kind, created_by)
        values (${f.transitHub}, ${`T${tag}`}, ${`Transit ${tag}`}, 'transit', ${createdBy})`;
      await tx`insert into bins (id, warehouse_id, code, kind, created_by) values
        (${f.receiving}, ${f.hub}, 'RECEIVING', 'receiving', ${createdBy}),
        (${f.dispatch}, ${f.hub}, 'DISPATCH', 'dispatch', ${createdBy}),
        (${f.binA}, ${f.hub}, 'A1', 'storage', ${createdBy}),
        (${f.binB}, ${f.hub}, 'B1', 'storage', ${createdBy}),
        (${f.archivedBin}, ${f.hub}, 'Z9', 'storage', ${createdBy}),
        (${f.otherBin}, ${f.otherHub}, 'A1', 'storage', ${createdBy})`;
      await tx`insert into bins (id, warehouse_id, code, kind, pair_a_warehouse_id, pair_b_warehouse_id, created_by)
        values (${f.transitBin}, ${f.transitHub}, ${`P${tag}`}, 'transit', ${pairA ?? ''}, ${pairB ?? ''}, ${createdBy})`;
      await tx`update bins set archived_at = now() where id = ${f.archivedBin}`;
      await tx`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked, is_active, archived_at) values
        (${f.cable}, ${`SC-${tag}`}, ${`Stock cable ${tag}`}, 'cable', '8544', 'metre', false, true, null),
        (${f.pump}, ${`SP-${tag}`}, ${`Stock pump ${tag}`}, 'pump', '8413', 'nos', true, true, null),
        (${f.inactive}, ${`SI-${tag}`}, ${`Stock inactive ${tag}`}, 'pipe', '3917', 'metre', false, false, null),
        (${f.archived}, ${`SA-${tag}`}, ${`Stock archived ${tag}`}, 'pipe', '3917', 'metre', false, true, now())`;
    }),
  );
  made.push(f);
  return f;
}

/** A company's on-hand quantity of an item in a bin, as the table owner reads it. */
export async function onHand(entityId: number, binId: string, itemId: string): Promise<string> {
  const [row] = await asMigrator(
    (m) => m<{ q: string }[]>`
      select coalesce((select qty_on_hand::text from stock_balances
                        where entity_id = ${entityId} and bin_id = ${binId} and item_id = ${itemId}), '0.000') as q`,
  );
  return row?.q ?? '0';
}

/** A company's moving average of an item, as the table owner reads it. */
export async function averageOf(
  entityId: number,
  itemId: string,
): Promise<{ avg: string | null; last: string | null }> {
  const [row] = await asMigrator(
    (m) => m<{ avg: string | null; last: string | null }[]>`
      select moving_avg_cost::text as avg, last_positive_avg_cost::text as last
        from item_costs where entity_id = ${entityId} and item_id = ${itemId}`,
  );
  return row ?? { avg: null, last: null };
}

/** The unit cost recorded beside a movement. */
export async function costOf(movementId: string): Promise<string | undefined> {
  const [row] = await asMigrator(
    (m) => m<{ c: string }[]>`
      select unit_cost::text as c from stock_movement_costs where movement_id = ${movementId}`,
  );
  return row?.c;
}

/** A serial's state and bin, by its number. */
export async function serialOf(
  itemId: string,
  serialNo: string,
): Promise<{ id: string; state: string; binId: string | null } | undefined> {
  const [row] = await asMigrator(
    (m) => m<{ id: string; state: string; binId: string | null }[]>`
      select id, state, bin_id as "binId" from serials
       where item_id = ${itemId} and lower(serial_no) = lower(${serialNo})`,
  );
  return row;
}
