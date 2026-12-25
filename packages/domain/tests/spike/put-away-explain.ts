// The plan of the receipts to put away (W8, docs/runs/phase7/fu-goods-parts.md):
// `pnpm --filter @shakti/domain exec tsx tests/spike/put-away-explain.ts`.
// Fills the local database with 4,000 made-up goods receipts of five lines each into one receiving
// bin (hub code `PAX-A`), 200 items over and over, all moved on by hand but the newest of each, then
// prints `EXPLAIN (ANALYZE, BUFFERS)` of every statement of the list and of the overview's figure,
// under the policies as an Inventory Manager, and removes its rows again. Local database only
// (prepareDatabase refuses any other host). Not part of CI.
import { newId, type Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  prepareDatabase,
  type MigratorTx,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import { readInventoryHome } from '../../src/queries/inventory/home';
import { listReceiptsToPutAway } from '../../src/queries/inventory/put-away';

const RECEIPTS = 4_000;
const LINES = 5;
const ITEMS = 200;

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

async function explained<T>(
  label: string,
  principal: Principal,
  read: (ctx: Ctx) => Promise<T>,
): Promise<T> {
  return asPrincipal(principal, async (ctx) => {
    let n = 0;
    const tx = new Proxy(ctx.tx, {
      get(target, key, receiver) {
        if (key !== 'execute') return Reflect.get(target, key, receiver) as unknown;
        return async (query: SQL) => {
          n += 1;
          const rows = (await target.execute(
            sql`explain (analyze, buffers, costs off) ${query}`,
          )) as unknown as Record<string, string>[];
          process.stdout.write(
            `\n=== ${label} (statement ${String(n)}) ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}\n`,
          );
          return target.execute(query);
        };
      },
    });
    return read({ ...ctx, tx });
  });
}

/** The plan's own rows, written and removed with the triggers and keys set aside. */
const quietly = (work: (tx: MigratorTx) => Promise<void>) =>
  asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await work(tx);
    }),
  );

async function seed(by: string): Promise<void> {
  const [hub, receiving, shelf, order] = [newId(), newId(), newId(), newId()];
  await quietly(async (tx) => {
    await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
      values (${hub}, 'PAX-A', 'Plan hub PAX', 'godown', '08', '302001', ${by})`;
    await tx`insert into bins (id, warehouse_id, code, kind, created_by) values
      (${receiving}, ${hub}, 'RECEIVING', 'receiving', ${by}), (${shelf}, ${hub}, 'A-01', 'storage', ${by})`;
    await tx`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked)
      select app.uuid_v7(), 'PAX-' || g, 'Plan item PAX ' || g, 'other', '8541', 'nos', false
        from generate_series(1, ${ITEMS}::int) g`;
    await tx`insert into po_lines (id, entity_id, po_id, line_no, item_id, qty, purchase_unit, unit_factor,
                                   qty_received, hsn, created_by)
      select app.uuid_v7(), 1, ${order}, split_part(i.sku, '-', 2)::int, i.id, 1000, 'nos', 1, 0, '8541', ${by}
        from items i where i.sku like 'PAX-%'`;
    await tx`insert into goods_receipts (id, entity_id, grn_no, po_id, warehouse_id, state, received_at,
                                         received_by, created_at, created_by)
      select app.uuid_v7(), 1, 'PAX/' || g, ${order}, ${hub}, 'posted',
             now() - ((${RECEIPTS}::int - g) || ' hours')::interval, ${by},
             now() - ((${RECEIPTS}::int - g) || ' hours')::interval, ${by}
        from generate_series(1, ${RECEIPTS}::int) g`;
    await tx`insert into goods_receipt_lines (id, receipt_id, entity_id, po_line_id, item_id, bin_id, qty,
                                              stock_qty, is_serial_tracked, created_at, created_by)
      select app.uuid_v7(), r.id, 1, p.id, p.item_id, ${receiving}, 8, 8, false, r.created_at, ${by}
        from goods_receipts r
        cross join generate_series(1, ${LINES}::int) n
        join po_lines p on p.po_id = r.po_id
         and p.line_no = 1 + ((split_part(r.grn_no, '/', 2)::int - 1) * ${LINES}::int + n - 1) % ${ITEMS}::int
       where r.grn_no like 'PAX/%'`;
    // Each came in by a movement and was moved on by hand, but for the newest of each item.
    await tx`insert into stock_movements (id, entity_id, item_id, to_bin_id, qty, reason, ref_type, ref_id,
                                          batch_id, moved_at, moved_by)
      select app.uuid_v7(), 1, l.item_id, l.bin_id, 8, 'receipt', 'goods_receipt', l.receipt_id, l.receipt_id,
             l.created_at, ${by}
        from goods_receipt_lines l where l.bin_id = ${receiving}`;
    await tx`insert into stock_movements (id, entity_id, item_id, from_bin_id, to_bin_id, qty, reason, batch_id,
                                          moved_at, moved_by)
      select app.uuid_v7(), 1, l.item_id, l.bin_id, ${shelf}, 8, 'transfer', l.id, l.created_at, ${by}
        from goods_receipt_lines l where l.bin_id = ${receiving}
         and exists (select 1 from goods_receipt_lines x where x.item_id = l.item_id
                        and x.bin_id = l.bin_id and x.created_at > l.created_at)`;
    await tx`insert into stock_balances (id, entity_id, warehouse_id, bin_id, item_id, qty_on_hand, qty_reserved)
      select app.uuid_v7(), 1, ${hub}, b.id, i.id, 8, 0
        from items i cross join (values (${receiving}::uuid), (${shelf}::uuid)) b(id)
       where i.sku like 'PAX-%'`;
  });
  await asMigrator(
    (m) =>
      m`analyze goods_receipts, goods_receipt_lines, stock_movements, stock_balances, po_lines, items`,
  );
}

const remove = () =>
  quietly(async (tx) => {
    const items = tx`select id from items where sku like 'PAX-%'`;
    await tx`delete from stock_balances where item_id in (${items})`;
    await tx`delete from stock_movements where item_id in (${items})`;
    await tx`delete from goods_receipt_lines where item_id in (${items})`;
    await tx`delete from goods_receipts where grn_no like 'PAX/%'`;
    await tx`delete from po_lines where item_id in (${items})`;
    await tx`delete from items where sku like 'PAX-%'`;
    await tx`delete from bins where warehouse_id in (select id from warehouses where code = 'PAX-A')`;
    await tx`delete from warehouses where code = 'PAX-A'`;
  });

async function main(): Promise<void> {
  await prepareDatabase();
  const exec = await createTestPrincipal('executive');
  const manager = await createTestPrincipal('inventory_manager', [1]);
  await remove();
  try {
    await seed(exec.id);
    const { receipts, more } = await explained('receipts to put away', manager, (ctx) =>
      listReceiptsToPutAway(ctx, { entityId: 1 }),
    );
    process.stdout.write(`\n${String(receipts.length)} receipts, more: ${String(more)}\n`);
    await explained('the overview, items to put away', manager, (ctx) =>
      readInventoryHome(ctx, { entityId: 1, figures: ['toPutAway'] }),
    );
  } finally {
    await remove();
    await closeDb();
  }
}

void main();
