// The Inventory home's, the stock reports' and the serial search's plans (H4,
// docs/runs/phase3/h4-inventory-home.md point 8):
// `pnpm --filter @shakti/domain exec tsx tests/spike/inventory-home-explain.ts`.
// Fills the local database to the volumes of docs/03-roadmap-appendix/phase3.md §5 (20,000
// made-up items under `STX-`, 200 bins, two million movements with their costs and balances: the
// ledger of H1's own spike, made the same way and kept between runs), adds 200,000 serials,
// 5,000 purchase orders with lines, rates and receipts, 2,000 reorder rules, 2,000 backorders,
// 5,000 dispatches, 2,000 warranty claims, two quarantine bins and a live count of one bin (all
// under `STX`, written as the table owner, set-based), then prints `EXPLAIN (ANALYZE, BUFFERS)` of
// every statement the home, each report's first and next page, a download at its limit and the
// serial search run, under the policies as the Inventory Manager, the Executive and the Store
// Manager, and the home's time as a whole. Local database only (prepareDatabase refuses any other
// host). Not part of CI; it lives under tests/ for the testing helpers.
import { INVENTORY_HOME_FIGURES, newId, type Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  prepareDatabase,
  principalFor,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import { executeQuery } from '../../src/command/execute';
import { readInventoryHome } from '../../src/queries/inventory/home';
import {
  readBackorders,
  readInventoryReportWhole,
  readMovements,
  readPurchaseOrderReport,
  readStockAgeing,
  readStockOnHand,
} from '../../src/queries/inventory/reports';
import { searchSerials } from '../../src/queries/inventory/serial-search';

const ITEMS = 20_000;
const BINS = 200;
const PAIRS = 1_000_000;
const SERIALS = 200_000;
const ORDERS = 5_000;
const PREFIX = 'STX-';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** Runs `read` explaining every statement it executes under `label`; the read gets its rows. */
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

/** H1's ledger at §5's volumes, as `stock-explain.ts` makes it (kept between runs). */
async function seedLedger(createdBy: string): Promise<{ hubs: string[]; bins: string[] }> {
  return asMigrator(async (m) => {
    const [have] = await m<{ n: number }[]>`
      select count(*)::int as n from items where sku like ${`${PREFIX}%`}`;
    if ((have?.n ?? 0) < ITEMS) {
      await m`
        insert into items (id, sku, name, category, hsn, unit)
        select app.uuid_v7(), ${PREFIX} || lpad(g::text, 5, '0'), 'Made-up stock item ' || g,
               (array['pump', 'cable', 'pipe', 'solar_module', 'structure'])[1 + g % 5], '8544', 'metre'
          from generate_series(${(have?.n ?? 0) + 1}::int, ${ITEMS}::int) g`;
    }
    await m`update items set archived_at = null, is_active = true where sku like ${`${PREFIX}%`}`;
    const hubs = [`${PREFIX}H1`, `${PREFIX}H2`];
    for (const [i, code] of hubs.entries()) {
      await m`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
        values (app.uuid_v7(), ${code}, ${`Plan hub ${String(i + 1)}`}, 'godown', '08', '302001', ${createdBy})
        on conflict do nothing`;
    }
    const hubRows = await m<{ id: string }[]>`
      select id from warehouses where code = any(${hubs}) order by code`;
    for (const hub of hubRows) {
      await m`
        insert into bins (id, warehouse_id, code, kind, created_by)
        select app.uuid_v7(), ${hub.id}, 'P' || lpad(g::text, 3, '0'), 'storage', ${createdBy}
          from generate_series(1, ${BINS / 2}::int) g
        on conflict do nothing`;
    }
    const bins = await m<{ id: string }[]>`
      select b.id from bins b join warehouses w on w.id = b.warehouse_id
       where w.code = any(${hubs}) and b.code like 'P%' order by w.code, b.code`;
    const [moved] = await m<{ n: number }[]>`
      select count(*)::int as n from stock_movements where ref_type = 'stock_plan'`;
    if ((moved?.n ?? 0) === 0) {
      await m.begin(async (tx) => {
        const batch = newId();
        await tx`
          create temporary table plan_pairs on commit drop as
          select g, i.id as item_id, b.id as bin_id, b.warehouse_id as hub_id,
                 (1 + (g / 7) % 4)::smallint as entity_id,
                 now() - make_interval(days => g % 730) as at,
                 (10 + g % 90)::numeric(14, 4) as cost
            from generate_series(0, ${PAIRS - 1}::int) g
            join (select id, row_number() over (order by sku) - 1 as n from items where sku like ${`${PREFIX}%`}) i
              on i.n = g % ${ITEMS}
            join (select b.id, b.warehouse_id, row_number() over (order by w.code, b.code) - 1 as n
                    from bins b join warehouses w on w.id = b.warehouse_id
                   where w.code = any(${hubs}) and b.code like 'P%') b
              on b.n = (g / ${ITEMS} + g) % ${BINS}`;
        await tx`
          insert into stock_movements (id, entity_id, item_id, to_bin_id, qty, reason, ref_type, ref_id,
                                       batch_id, moved_at, moved_by)
          select app.uuid_v7(), entity_id, item_id, bin_id, 10, 'adjust_gain', 'stock_plan', ${batch},
                 ${batch}, at, ${createdBy}
            from plan_pairs`;
        await tx`
          insert into stock_movements (id, entity_id, item_id, from_bin_id, qty, reason, ref_type, ref_id,
                                       batch_id, moved_at, moved_by)
          select app.uuid_v7(), entity_id, item_id, bin_id, 3, 'adjust_loss', 'stock_plan', ${batch},
                 ${batch}, at + interval '1 hour', ${createdBy}
            from plan_pairs`;
        await tx`
          insert into stock_movement_costs (movement_id, entity_id, unit_cost)
          select m.id, m.entity_id, p.cost
            from stock_movements m
            join plan_pairs p on p.item_id = m.item_id and p.entity_id = m.entity_id
                             and p.bin_id = coalesce(m.to_bin_id, m.from_bin_id)
           where m.ref_type = 'stock_plan'`;
        await tx`
          insert into stock_balances (id, entity_id, warehouse_id, bin_id, item_id, qty_on_hand, last_moved_at)
          select app.uuid_v7(), entity_id, hub_id, bin_id, item_id, 7, at + interval '1 hour'
            from plan_pairs
          on conflict (entity_id, warehouse_id, bin_id, item_id)
            do update set qty_on_hand = stock_balances.qty_on_hand + 7`;
      });
    }
    return { hubs: hubRows.map((h) => h.id), bins: bins.map((b) => b.id) };
  });
}

/** H4's own rows at volume, made once (kept between runs). */
async function seedH4(createdBy: string, hubs: string[], bins: string[]): Promise<void> {
  const [hub = '', otherHub = ''] = hubs;
  await asMigrator(async (m) => {
    const [made] = await m<{ n: number }[]>`
      select count(*)::int as n from purchase_orders where po_no like 'STX/PO/%'`;
    if ((made?.n ?? 0) > 0) return;
    await m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      // Two quarantine bins, each holding 500 items.
      await tx`
        insert into bins (id, warehouse_id, code, kind, created_by)
        select app.uuid_v7(), w.id, 'QSTX', 'quarantine', ${createdBy}
          from warehouses w where w.id = any(${hubs}::uuid[])
        on conflict do nothing`;
      // Each a gain with its cost and the balance it leaves, so every balance still equals the
      // sum of its movements.
      const batch = newId();
      await tx`
        insert into stock_movements (id, entity_id, item_id, to_bin_id, qty, reason, ref_type, ref_id,
                                     batch_id, moved_at, moved_by)
        select app.uuid_v7(), 1, i.id, b.id, 2, 'adjust_gain', 'stock_plan_q', ${batch}, ${batch}, now(),
               ${createdBy}
          from bins b
          cross join (select id from items where sku like ${`${PREFIX}%`} order by sku limit 500) i
         where b.code = 'QSTX'`;
      await tx`
        insert into stock_movement_costs (movement_id, entity_id, unit_cost)
        select m.id, 1, 30 from stock_movements m where m.ref_type = 'stock_plan_q'`;
      await tx`
        insert into stock_balances (id, entity_id, warehouse_id, bin_id, item_id, qty_on_hand, last_moved_at)
        select app.uuid_v7(), 1, b.warehouse_id, b.id, m.item_id, 2, m.moved_at
          from stock_movements m join bins b on b.id = m.to_bin_id
         where m.ref_type = 'stock_plan_q'`;
      // 200,000 serials of the company's items, delivered.
      await tx`
        insert into serials (id, entity_id, item_id, serial_no, state, created_by)
        select app.uuid_v7(), 1 + (g % 4), i.id, 'SNX' || lpad(g::text, 9, '0'), 'with_customer', ${createdBy}
          from generate_series(1, ${SERIALS}::int) g
          join (select id, row_number() over (order by sku) - 1 as n from items where sku like ${`${PREFIX}%`}) i
            on i.n = g % ${ITEMS}`;
      // 50 vendors and 5,000 orders of company 1 over two years, three lines each.
      await tx`
        insert into vendors (id, name, created_by)
        select app.uuid_v7(), 'Plan vendor ' || g, ${createdBy} from generate_series(1, 50) g`;
      await tx`
        create temporary table plan_orders on commit drop as
        select app.uuid_v7() as id, g,
               (select id from vendors where name = 'Plan vendor ' || (1 + g % 50)) as vendor_id,
               (array['draft', 'approved', 'sent', 'partially_received', 'received', 'closed', 'cancelled'])[1 + g % 7] as state,
               now() - make_interval(days => g % 730) as at
          from generate_series(1, ${ORDERS}::int) g`;
      await tx`
        insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id, state, source,
                                     drafted_by, approved_by, approved_at, sent_at, sent_via, expected_at,
                                     cancel_reason, place_of_supply_state_code, created_at, created_by)
        select o.id, 1, 'STX/PO/' || o.g, o.vendor_id, ${hub}, o.state,
               case when o.g % 5 = 0 then 'reorder' else 'manual' end, ${createdBy},
               case when o.state in ('draft', 'cancelled') then null else ${createdBy}::uuid end,
               case when o.state in ('draft', 'cancelled') then null else o.at end,
               case when o.state in ('sent', 'partially_received', 'received', 'closed') then o.at end,
               case when o.state in ('sent', 'partially_received', 'received', 'closed') then 'by_hand' end,
               (o.at + interval '20 days')::date,
               case when o.state = 'cancelled' then 'Plan order cancelled' end, '08', o.at, ${createdBy}
          from plan_orders o`;
      await tx`
        insert into po_lines (id, po_id, entity_id, line_no, item_id, qty, purchase_unit, unit_factor, hsn,
                              qty_received, created_by)
        select app.uuid_v7(), o.id, 1, l, i.id, 10, 'metre', 1, '8544',
               case when o.state in ('received', 'closed') then 10
                    when o.state = 'partially_received' then 4 else 0 end, ${createdBy}
          from plan_orders o cross join generate_series(1, 3) l
          join (select id, row_number() over (order by sku) - 1 as n from items where sku like ${`${PREFIX}%`}) i
            on i.n = (o.g * 3 + l) % ${ITEMS}`;
      await tx`
        insert into po_line_rates (po_line_id, entity_id, unit_rate, amount, created_by)
        select l.id, 1, 25, 250, ${createdBy} from po_lines l join plan_orders o on o.id = l.po_id`;
      await tx`
        insert into goods_receipts (id, entity_id, grn_no, po_id, warehouse_id, received_at, received_by, created_by)
        select o.id, 1, 'STX/GRN/' || o.g, o.id, ${hub}, o.at + interval '10 days', ${createdBy}, ${createdBy}
          from plan_orders o where o.state in ('partially_received', 'received', 'closed')`;
      await tx`
        insert into goods_receipt_lines (id, receipt_id, entity_id, po_line_id, item_id, bin_id, qty, stock_qty,
                                         is_serial_tracked, created_by)
        select app.uuid_v7(), l.po_id, 1, l.id, l.item_id, ${bins[0] ?? ''}, l.qty_received, l.qty_received,
               false, ${createdBy}
          from po_lines l join goods_receipts g on g.id = l.po_id where l.qty_received > 0`;
      await tx`
        insert into goods_receipt_line_rates (receipt_line_id, entity_id, unit_rate)
        select gl.id, 1, 25 from goods_receipt_lines gl join goods_receipts g on g.id = gl.receipt_id
         where g.grn_no like 'STX/GRN/%'`;
      // 2,000 reorder rules of company 1 at the first hub.
      await tx`
        insert into reorder_rules (id, entity_id, item_id, warehouse_id, reorder_level, reorder_qty, created_by)
        select app.uuid_v7(), 1, i.id, ${hub}, 5 + (i.n % 40), 50, ${createdBy}
          from (select id, row_number() over (order by sku) - 1 as n from items where sku like ${`${PREFIX}%`}) i
         where i.n % 10 = 0`;
      // 2,000 backorders of company 1 (their orders are not the point here).
      await tx`
        insert into reservation_needs (id, entity_id, sales_order_id, sales_order_line_id, item_id, qty_needed,
                                       qty_backordered, queued_at)
        select app.uuid_v7(), 1, app.uuid_v7(), app.uuid_v7(), i.id, 5, 2, now() - make_interval(hours => i.n::int)
          from (select id, row_number() over (order by sku) - 1 as n from items where sku like ${`${PREFIX}%`}) i
         where i.n % 10 = 1`;
      // 5,000 dispatches of company 1 between the two hubs, by state.
      await tx`
        insert into dispatches (id, entity_id, dispatch_no, kind, from_warehouse_id, to_warehouse_id, state,
                                departed_at, delivered_at, arrival_photo_file_id, cancel_reason, created_at, created_by)
        select app.uuid_v7(), 1, 900000 + g, 'transfer', ${hub}, ${otherHub}, s.state,
               case when s.state in ('in_transit', 'delivered') then now() - make_interval(hours => g % 48) end,
               case when s.state = 'delivered' then now() - make_interval(hours => g % 24) end,
               case when s.state = 'delivered' then app.uuid_v7() end,
               case when s.state = 'cancelled' then 'Plan dispatch cancelled' end,
               now() - make_interval(hours => g), ${createdBy}
          from generate_series(1, ${ORDERS}::int) g
          cross join lateral (select (array['draft', 'ready', 'in_transit', 'delivered', 'cancelled'])[1 + g % 5] as state) s`;
      await tx`
        insert into eway_bills (id, entity_id, dispatch_id, ewb_no, valid_from, valid_until, vehicle_no,
                                linked_ref_type, linked_ref, recorded_by)
        select app.uuid_v7(), 1, d.id, '28' || lpad(d.dispatch_no::text, 10, '0'), now() - interval '1 day',
               now() + make_interval(hours => (d.dispatch_no % 48)), 'RJ14AB1234', 'challan', 'DC-' || d.dispatch_no,
               ${createdBy}
          from dispatches d where d.entity_id = 1 and d.dispatch_no > 900000 and d.state = 'in_transit'`;
      // 2,000 warranty claims of company 1 by state.
      await tx`
        insert into warranty_claims (id, entity_id, claim_no, account_id, reported_fault, state, rejected_reason,
                                     created_by)
        select app.uuid_v7(), 1, 'STX/WC/' || g, app.uuid_v7(), 'Plan fault',
               (array['raised', 'rejected'])[1 + g % 2],
               case when g % 2 = 1 then 'Plan rejection' end, ${createdBy}
          from generate_series(1, 2000) g`;
    });
  });
  await asMigrator(async (m) => {
    for (const table of [
      'items',
      'bins',
      'serials',
      'stock_movements',
      'stock_movement_costs',
      'stock_balances',
      'purchase_orders',
      'po_lines',
      'po_line_rates',
      'goods_receipts',
      'goods_receipt_lines',
      'goods_receipt_line_rates',
      'reorder_rules',
      'reservation_needs',
      'dispatches',
      'eway_bills',
      'warranty_claims',
      'stock_counts',
    ]) {
      await m.unsafe(`analyze ${table}`);
    }
  });
}

/** A live count of the first bin of the first hub, for the Store Manager's plans. */
async function liveCount(hub: string, bin: string, by: string): Promise<string> {
  const id = newId();
  await asMigrator(
    (m) => m`
      insert into stock_counts (id, entity_id, warehouse_id, scope, scope_bin_ids, state, started_by)
      values (${id}, 1, ${hub}, 'bins', ${[bin]}::uuid[], 'counting', ${by})
      on conflict do nothing`,
  );
  return id;
}

async function timed(label: string, runs: number, fn: () => Promise<unknown>): Promise<void> {
  const times: number[] = [];
  for (let i = 0; i < runs; i += 1) {
    const started = performance.now();
    await fn();
    times.push(performance.now() - started);
  }
  process.stdout.write(`\n${label}: ${times.map((t) => t.toFixed(0)).join(', ')} ms\n`);
}

/**
 * `--clean`: takes away every row this spike and H1's `stock-explain.ts` made, so the suites run
 * on the slot's database again at their own volumes.
 */
async function clean(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from eway_bills where dispatch_id in
                 (select id from dispatches where entity_id = 1 and dispatch_no > 900000)`;
      await tx`delete from dispatches where entity_id = 1 and dispatch_no > 900000`;
      await tx`delete from warranty_claims where claim_no like 'STX/WC/%'`;
      await tx`delete from goods_receipt_line_rates where receipt_line_id in
                 (select gl.id from goods_receipt_lines gl join goods_receipts g on g.id = gl.receipt_id
                   where g.grn_no like 'STX/GRN/%')`;
      await tx`delete from goods_receipt_lines where receipt_id in
                 (select id from goods_receipts where grn_no like 'STX/GRN/%')`;
      await tx`delete from goods_receipts where grn_no like 'STX/GRN/%'`;
      await tx`delete from po_line_rates where po_line_id in
                 (select l.id from po_lines l join purchase_orders p on p.id = l.po_id where p.po_no like 'STX/PO/%')`;
      await tx`delete from po_lines where po_id in (select id from purchase_orders where po_no like 'STX/PO/%')`;
      await tx`delete from purchase_orders where po_no like 'STX/PO/%'`;
      await tx`delete from vendors where name like 'Plan vendor %'`;
      const items = tx`select id from items where sku like ${`${PREFIX}%`}`;
      await tx`delete from reorder_rules where item_id in (${items})`;
      await tx`delete from reservation_needs where item_id in (${items})`;
      await tx`delete from serials where serial_no like 'SNX%'`;
      await tx`delete from stock_movement_costs where movement_id in
                 (select id from stock_movements where ref_type in ('stock_plan', 'stock_plan_q'))`;
      await tx`delete from stock_movements where ref_type in ('stock_plan', 'stock_plan_q')`;
      await tx`delete from stock_balances where item_id in (${items})`;
      await tx`delete from stock_counts where warehouse_id in
                 (select id from warehouses where code like ${`${PREFIX}%`})`;
    }),
  );
  await asMigrator((m) => m`vacuum analyze stock_movements, stock_balances, serials`);
  await closeDb();
}

async function main(): Promise<void> {
  await prepareDatabase();
  if (process.argv.includes('--clean')) {
    await clean();
    return;
  }
  const exec = await createTestPrincipal('executive', [1]);
  const manager = await createTestPrincipal('inventory_manager', [1]);
  const store = principalFor('store_manager', [1]);
  const { hubs, bins } = await seedLedger(exec.id);
  await seedH4(exec.id, hubs, bins);
  const count = await liveCount(hubs[0] ?? '', bins[0] ?? '', manager.id);
  const [rows] = await asMigrator(
    (m) => m<Record<string, number>[]>`
      select (select count(*)::int from items) as items,
             (select count(*)::int from stock_movements) as movements,
             (select count(*)::int from stock_balances) as balances,
             (select count(*)::int from serials) as serials,
             (select count(*)::int from purchase_orders) as orders,
             (select count(*)::int from reorder_rules) as rules,
             (select count(*)::int from dispatches) as dispatches`,
  );
  process.stdout.write(`\nrows: ${JSON.stringify(rows)}\n`);
  const figures = [...INVENTORY_HOME_FIGURES];

  // The home, each figure one scalar of one statement.
  for (const [who, label] of [
    [manager, 'Inventory Manager'],
    [store, 'Store Manager during a live count'],
  ] as const) {
    await explained(`home of company 1, ${label}`, who, (c) =>
      readInventoryHome(c, { entityId: 1, figures }),
    );
    await timed(`home of company 1 as a whole (executeQuery, reader pool), ${label}`, 5, () =>
      executeQuery(
        { ...who, entityIds: [1] },
        {},
        (c) => readInventoryHome(c, { entityId: 1, figures }),
        {
          name: 'readInventoryHome',
        },
      ),
    );
  }

  // Each report's first and next page.
  const onHand = await explained('report 1, stock on hand, first page', manager, (c) =>
    readStockOnHand(c, { entityId: 1 }),
  );
  await explained('report 1, next page', manager, (c) =>
    readStockOnHand(c, { entityId: 1, cursor: onHand.nextCursor ?? undefined }),
  );
  await explained('report 1, one hub and category cable', manager, (c) =>
    readStockOnHand(c, { entityId: 1, hubId: hubs[1], category: 'cable' }),
  );
  const below = await explained('report 1, below reorder level, first page', manager, (c) =>
    readStockOnHand(c, { entityId: 1, belowReorder: true }),
  );
  await explained('report 1, below reorder level, next page', manager, (c) =>
    readStockOnHand(c, { entityId: 1, belowReorder: true, cursor: below.nextCursor ?? undefined }),
  );
  await explained('report 1, quarantine', manager, (c) =>
    readStockOnHand(c, { entityId: 1, binKind: 'quarantine' }),
  );
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const yearAgo = new Date(Date.now() + 330 * 60_000 - 365 * 86_400_000).toISOString().slice(0, 10);
  const year = { from: yearAgo, to: today };
  await explained('report 2, per reason over a year, no values', manager, (c) =>
    readMovements(c, { entityId: 1, ...year }),
  );
  await explained('report 2, per reason over a year, with values', exec, (c) =>
    readMovements(c, { entityId: 1, ...year }),
  );
  await explained('report 2, per reason over this month, with values', exec, (c) =>
    readMovements(c, { entityId: 1 }),
  );
  const gains = await explained('report 2, gains over a year, first page, with values', exec, (c) =>
    readMovements(c, { entityId: 1, ...year, reason: 'adjust_gain' }),
  );
  await explained('report 2, gains, next page', exec, (c) =>
    readMovements(c, {
      entityId: 1,
      ...year,
      reason: 'adjust_gain',
      cursor: ('nextCursor' in gains ? gains.nextCursor : null) ?? undefined,
    }),
  );
  const ageing = await explained('report 3, ageing, first page, with values', exec, (c) =>
    readStockAgeing(c, { entityId: 1 }),
  );
  await explained('report 3, next page', exec, (c) =>
    readStockAgeing(c, { entityId: 1, cursor: ageing.nextCursor ?? undefined }),
  );
  const back = await explained('report 4, backorders, first page', manager, (c) =>
    readBackorders(c, { entityId: 1 }),
  );
  await explained('report 4, next page', manager, (c) =>
    readBackorders(c, { entityId: 1, cursor: back.nextCursor ?? undefined }),
  );
  const vendors = await explained('report 5, per vendor over a year, with rates', manager, (c) =>
    readPurchaseOrderReport(c, { entityId: 1, ...year, limit: 20 }),
  );
  await explained('report 5, next page', manager, (c) =>
    readPurchaseOrderReport(c, {
      entityId: 1,
      ...year,
      limit: 20,
      cursor: vendors.nextCursor ?? undefined,
    }),
  );
  const overdue = await explained('report 5, overdue orders, first page', manager, (c) =>
    readPurchaseOrderReport(c, { entityId: 1, view: 'overdue' }),
  );
  await explained('report 5, overdue, next page', manager, (c) =>
    readPurchaseOrderReport(c, {
      entityId: 1,
      view: 'overdue',
      cursor: overdue.nextCursor ?? undefined,
    }),
  );

  // The lists the home's purchasing figures open, each with its next page.
  for (const view of ['reorder_alerts', 'awaiting_approval', 'received_today'] as const) {
    const first = await explained(`report 5, ${view}, first page`, manager, (c) =>
      readPurchaseOrderReport(c, { entityId: 1, view }),
    );
    await explained(`report 5, ${view}, next page`, manager, (c) =>
      readPurchaseOrderReport(c, { entityId: 1, view, cursor: first.nextCursor ?? undefined }),
    );
  }

  // A download at its limit: every row of a report of up to 10,000.
  await timed('download of report 1, quarantine (1,000 rows)', 3, () =>
    asPrincipal(manager, (c) =>
      readInventoryReportWhole(
        c,
        {
          report: 'stock_on_hand',
          entityId: 1,
          filters: { binKind: 'quarantine', belowReorder: false },
        },
        new Date(),
      ),
    ),
  );
  await timed(
    'download of report 2, gains of one month with values (refused above 10,000)',
    3,
    () =>
      asPrincipal(exec, (c) =>
        readInventoryReportWhole(
          c,
          { report: 'movements', entityId: 1, filters: { reason: 'adjust_gain' } },
          new Date(),
        ).catch((e: unknown) => e),
      ),
  );
  await explained('download of report 1, below reorder level (whole)', manager, (c) =>
    readInventoryReportWhole(
      c,
      { report: 'stock_on_hand', entityId: 1, filters: { belowReorder: true } },
      new Date(),
    ),
  );

  // The serial search, by the last characters and the whole number.
  for (const q of ['0123', '00012345', 'SNX000012345']) {
    await explained(`serial search "${q}"`, manager, (c) => searchSerials(c, { q }));
  }
  await explained('serial search "0123", Store Manager during a live count', store, (c) =>
    searchSerials(c, { q: '0123' }),
  );
  await timed('serial search "0123" (executeQuery)', 5, () =>
    executeQuery(manager, {}, (c) => searchSerials(c, { q: '0123' }), { name: 'searchSerials' }),
  );

  await asMigrator((m) => m`delete from stock_counts where id = ${count}`);
  await asMigrator(
    (m) =>
      m`update items set archived_at = now(), is_active = false where sku like ${`${PREFIX}%`}`,
  );
  await closeDb();
}

await main();
