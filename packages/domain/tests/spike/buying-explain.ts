// The buying lists' plans and times (vs-buying, docs/runs/phase7/vs-buying.md, B1 to B5):
// `pnpm --filter @shakti/domain exec tsx tests/spike/buying-explain.ts`.
// Fills the local database with 2,000 made-up vendors of three people each, 3,000 items, 60,000
// purchase orders over four companies (one in fifty still open, the rest received, closed or
// cancelled over four years), three lines each with their rates, a receipt for each received one
// and one import of 20,000 rows, written as the table owner; prints `EXPLAIN (ANALYZE, BUFFERS)`
// of every statement of the lists, for one company and for all four, with and without a search,
// then the time of each read and of throwing the import away through the app. Removes what it made at the
// end (`--keep` leaves it; `--plans` prints the plans, else their times alone). Local database only
// (prepareDatabase refuses any other host). Not part of CI.
import { newId, type Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  prepareDatabase,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { executeQuery } from '../../src/command/execute';
import { runCommand } from '../../src/command/run-command';
import { discardImportJob } from '../../src/commands/imports/discard';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { readPurchaseArrivals } from '../../src/queries/procurement/purchase-arrivals';
import { listPurchaseWork, readPurchaseTabs } from '../../src/queries/procurement/purchase-work';
import { readPurchaseOrderWorth } from '../../src/queries/procurement/purchase-worth';
import { listVendorWork, readVendorTabs } from '../../src/queries/procurement/vendor-work';

const ORDERS = 60_000;
const VENDORS = 2_000;
const ITEMS = 3_000;
const IMPORT_ROWS = 20_000;
const RUNS = 20;
const WARMUP = 3;
const KEEP = process.argv.includes('--keep');
const PLANS = process.argv.includes('--plans');

type Read = (ctx: RequestContext) => Promise<unknown>;

const log = (line: string): void => void process.stdout.write(`${line}\n`);

async function explained(label: string, principal: Principal, read: Read): Promise<void> {
  await asPrincipal(principal, async (ctx) => {
    let n = 0;
    const tx = new Proxy(ctx.tx, {
      get(target, key, receiver) {
        if (key !== 'execute') return Reflect.get(target, key, receiver) as unknown;
        return async (query: SQL) => {
          n += 1;
          const rows = (await target.execute(
            sql`explain (analyze, buffers, costs off) ${query}`,
          )) as unknown as Record<string, string>[];
          const plan = rows.map((r) => String(Object.values(r)[0]));
          const seq = plan.filter((l) =>
            /Seq Scan on (purchase_orders|po_lines|vendors|items)/.test(l),
          );
          log(
            `\n=== ${label} (statement ${String(n)}): ${plan.at(-1) ?? ''}; whole scans: ${
              seq.map((l) => l.trim().replace(/ \(.*/, '')).join(', ') || 'none'
            }`,
          );
          if (PLANS) log(plan.join('\n'));
          return target.execute(query);
        };
      },
    });
    await read({ ...ctx, tx });
  });
}

async function timed(label: string, principal: Principal, read: Read): Promise<void> {
  const took: number[] = [];
  for (let i = 0; i < RUNS + WARMUP; i += 1) {
    const from = performance.now();
    await executeQuery(principal, {}, read, { name: 'spike' });
    if (i >= WARMUP) took.push(performance.now() - from);
  }
  took.sort((a, b) => a - b);
  const at = (share: number): string => (took[Math.floor(took.length * share)] ?? 0).toFixed(1);
  log(`${label.padEnd(58)} median ${at(0.5)} ms, slowest ${at(0.999)} ms`);
}

async function seed(by: string): Promise<{ orderId: string; vendorId: string; jobId: string }> {
  const jobId = newId();
  await asMigrator(async (m) => {
    await m`insert into vendors (id, name, state_code, kind, lead_time_days, address_json, created_by)
      select app.uuid_v7(), 'BUYX vendor ' || g || ' ' || (array['Traders','Pumps','Cables','Steel'])[1 + g % 4],
             '08', case when g % 10 = 0 then 'contractor' else 'supplier' end, g % 20,
             jsonb_build_object('city', 'BUYX town ' || g % 90), ${by}
        from generate_series(1, ${VENDORS}::int) g`;
    await m`insert into vendor_contacts (id, vendor_id, name, role, phone_e164, position, created_by)
      select app.uuid_v7(), v.id, 'Person ' || n, 'Sales', '+9198' || lpad((row_number() over ())::text, 8, '0'), n, ${by}
        from vendors v, generate_series(1, 3) n where v.name like 'BUYX vendor %'`;
    await m`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked)
      select app.uuid_v7(), 'BUYX-' || g, 'BUYX item ' || g || ' ' || (array['cable','clamp','motor','valve'])[1 + g % 4],
             'cable', '8544', 'metre', false from generate_series(1, ${ITEMS}::int) g`;
    await m`insert into tax_rates (id, item_id, rate_pct, effective_from)
      select app.uuid_v7(), id, 18, '2020-01-01' from items where sku like 'BUYX-%'`;
    await m`insert into item_vendors (id, item_id, vendor_id, is_preferred, created_by)
      select app.uuid_v7(), i.id, v.id, false, ${by}
        from (select id, row_number() over (order by id) as n from items where sku like 'BUYX-%') i
        join (select id, row_number() over (order by id) as n from vendors where name like 'BUYX vendor %') v
          on v.n in (1 + i.n % ${VENDORS}::int, 1 + (i.n * 7) % ${VENDORS}::int)
       group by i.id, v.id`;
    await m`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
      values (app.uuid_v7(), 'BUYX-H', 'BUYX hub', 'godown', '08', '302001', ${by})`;
    await m`
      insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id, state,
        state_changed_at, drafted_by, approved_by, approved_at, sent_at, sent_via, cancel_reason,
        close_reason, expected_at, place_of_supply_state_code, created_at, created_by)
      select app.uuid_v7(), 1 + g % 4, 'BUYX/' || g, v.id, h.id, x.st, x.at, ${by},
             case when x.st in ('draft', 'cancelled') then null else ${by}::uuid end,
             case when x.st in ('draft', 'cancelled') then null else x.at end,
             case when x.st in ('sent', 'partially_received', 'received', 'closed') then x.at end,
             case when x.st in ('sent', 'partially_received', 'received', 'closed') then 'by_hand' end,
             case when x.st = 'cancelled' then 'plan' end, case when x.st = 'closed' then 'plan' end,
             (x.at + interval '14 days')::date, '08', x.at, ${by}
        from generate_series(1, ${ORDERS}::int) g
        join (select id, row_number() over (order by id) as n from vendors where name like 'BUYX vendor %') v
          on v.n = 1 + (g * 31) % ${VENDORS}::int
        cross join (select id from warehouses where code = 'BUYX-H') h
        cross join lateral (
          select case when g <= ${ORDERS}::int / 50 then (array['draft','approved','sent','partially_received'])[1 + (g / 4) % 4]
                      when g % 25 = 0 then 'cancelled' when g % 11 = 0 then 'closed' else 'received' end as st,
                 now() - (g * 35 || ' minutes')::interval as at) x`;
    await m`
      insert into po_lines (id, po_id, entity_id, line_no, item_id, qty, purchase_unit, unit_factor,
                            qty_received, hsn, tax_rate_id, tax_rate_pct, created_by)
      select app.uuid_v7(), p.id, p.entity_id, n, i.id, 10, 'metre', 1,
             case p.state when 'received' then 10 when 'partially_received' then 5 else 0 end, '8544', t.id, 18, ${by}
        from (select id, entity_id, state, row_number() over (order by id) as r
                from purchase_orders where po_no like 'BUYX/%') p
        cross join generate_series(1, 3) n
        join (select id, row_number() over (order by id) as r from items where sku like 'BUYX-%') i
          on i.r = 1 + (p.r * 13 + n * 101) % ${ITEMS}::int
        join tax_rates t on t.item_id = i.id`;
    await m`insert into po_line_rates (po_line_id, entity_id, unit_rate, amount, created_by)
      select l.id, l.entity_id, 12.5, 125.00, ${by} from po_lines l
        join purchase_orders p on p.id = l.po_id where p.po_no like 'BUYX/%'`;
    await m`insert into goods_receipts (id, entity_id, grn_no, po_id, warehouse_id, received_at, received_by, created_by)
      select app.uuid_v7(), p.entity_id, 'GRN ' || p.po_no, p.id, p.deliver_to_warehouse_id, p.state_changed_at, ${by}, ${by}
        from purchase_orders p where p.po_no like 'BUYX/%' and p.state in ('partially_received', 'received', 'closed')`;
    await m`insert into goods_receipt_lines (id, receipt_id, entity_id, po_line_id, item_id, bin_id, qty, stock_qty, is_serial_tracked, created_by)
      select app.uuid_v7(), g.id, g.entity_id, l.id, l.item_id, b.id, 5, 5, false, ${by}
        from goods_receipts g join po_lines l on l.po_id = g.po_id
        cross join (select id from bins limit 1) b where g.grn_no like 'GRN BUYX/%'`;
    await m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
      values (${jobId}, 1, 'import', 'plan', ${`plan/buyx-${jobId}`}, 'plan.csv', 'text/csv', 1, ${'a'.repeat(64)}, 'ready', ${by})`;
    await m`insert into import_jobs (id, entity_id, kind, file_id, format, columns_json, state, total_rows, valid_rows, created_by)
      values (${jobId}, 1, 'leads', ${jobId}, 'csv', '["Name","Phone"]', 'previewed', ${IMPORT_ROWS}, ${IMPORT_ROWS}, ${by})`;
    await m`insert into import_rows (job_id, entity_id, row_no, raw_json, normalised_json, state, created_by)
      select ${jobId}, 1, g, jsonb_build_object('Name', 'Person ' || g, 'Phone', 9800000000 + g),
             jsonb_build_object('name', 'Person ' || g), 'valid', ${by} from generate_series(1, ${IMPORT_ROWS}::int) g`;
    await m`analyze vendors, vendor_contacts, items, item_vendors, purchase_orders, po_lines, po_line_rates,
              goods_receipts, goods_receipt_lines, import_rows`;
  });
  const [one] = await asMigrator(
    (m) => m<{ orderId: string; vendorId: string }[]>`
      select id as "orderId", vendor_id as "vendorId" from purchase_orders
       where po_no like 'BUYX/%' and state = 'partially_received' and entity_id = 1 limit 1`,
  );
  return { orderId: one?.orderId ?? '', vendorId: one?.vendorId ?? '', jobId };
}

async function clear(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      // The ledgers refuse a delete from everyone; the triggers are off for this transaction alone.
      await tx`set local session_replication_role = replica`;
      await tx`delete from import_rows where job_id in (select id from files where key like 'plan/buyx-%')`;
      await tx`delete from import_jobs where file_id in (select id from files where key like 'plan/buyx-%')`;
      await tx`delete from files where key like 'plan/buyx-%'`;
      await tx`delete from goods_receipt_lines where receipt_id in (select id from goods_receipts where grn_no like 'GRN BUYX/%')`;
      await tx`delete from goods_receipts where grn_no like 'GRN BUYX/%'`;
      await tx`delete from po_line_rates where po_line_id in (select l.id from po_lines l join purchase_orders p on p.id = l.po_id where p.po_no like 'BUYX/%')`;
      await tx`delete from po_lines where po_id in (select id from purchase_orders where po_no like 'BUYX/%')`;
      await tx`delete from purchase_orders where po_no like 'BUYX/%'`;
      await tx`delete from warehouses where code = 'BUYX-H'`;
      await tx`delete from item_vendors where vendor_id in (select id from vendors where name like 'BUYX vendor %')`;
      await tx`delete from tax_rates where item_id in (select id from items where sku like 'BUYX-%')`;
      await tx`delete from items where sku like 'BUYX-%'`;
      await tx`delete from vendor_contacts where vendor_id in (select id from vendors where name like 'BUYX vendor %')`;
      await tx`delete from vendors where name like 'BUYX vendor %'`;
    }),
  );
}

async function main(): Promise<void> {
  await prepareDatabase();
  await clear();
  const owner = await createTestPrincipal('executive');
  const { orderId, vendorId, jobId } = await seed(owner.id);
  try {
    const one = await createTestPrincipal('inventory_manager', [1]);
    const all = await createTestPrincipal('inventory_manager', [1, 2, 3, 4]);
    for (const [who, principal] of [
      ['one company', one],
      ['all companies', all],
    ] as const) {
      const page = await asPrincipal(principal, (ctx) =>
        listPurchaseWork(ctx, { view: 'received' }),
      );
      const ids = page.items.map((o) => o.id);
      const next = page.nextCursor ?? '';
      const reads: [string, Read][] = [
        ...(['attention', 'due', 'received'] as const).map((view): [string, Read] => [
          `B1 ${view}`,
          (ctx) => listPurchaseWork(ctx, { view }),
        ]),
        [
          'B1 received, second page',
          (ctx) => listPurchaseWork(ctx, { view: 'received', cursor: next }),
        ],
        ['B1 received, a vendor', (ctx) => listPurchaseWork(ctx, { view: 'received', vendorId })],
        [
          'B1 attention, a vendor name',
          (ctx) => listPurchaseWork(ctx, { view: 'attention', search: 'BUYX vendor 77' }),
        ],
        [
          'B1 received, a vendor name',
          (ctx) => listPurchaseWork(ctx, { view: 'received', search: 'BUYX vendor 77' }),
        ],
        [
          'B1 received, an item',
          (ctx) => listPurchaseWork(ctx, { view: 'received', search: 'item 1234' }),
        ],
        [
          'B1 received, a word of many',
          (ctx) => listPurchaseWork(ctx, { view: 'received', search: 'cable' }),
        ],
        [
          'B1 received, a number',
          (ctx) => listPurchaseWork(ctx, { view: 'received', search: 'BUYX/4321' }),
        ],
        [
          'B1 received, nothing found',
          (ctx) => listPurchaseWork(ctx, { view: 'received', search: 'zzzzqqq' }),
        ],
        ['B1 tabs', (ctx) => readPurchaseTabs(ctx, {})],
        ['B2 a page of 50', (ctx) => readPurchaseOrderWorth(ctx, { purchaseOrderIds: ids })],
        ['B3 arrivals', (ctx) => readPurchaseArrivals(ctx, { purchaseOrderId: orderId })],
        ['B4 vendors', (ctx) => listVendorWork(ctx, {})],
        ['B4 vendors, a name', (ctx) => listVendorWork(ctx, { search: 'vendor 77' })],
        ['B4 vendors, an item', (ctx) => listVendorWork(ctx, { search: 'item 1234' })],
        ['B4 vendors, a kind of goods', (ctx) => listVendorWork(ctx, { category: 'cable' })],
        ['B4 tabs', (ctx) => readVendorTabs(ctx)],
        ['B5 a vendor, open orders', (ctx) => listPurchaseWork(ctx, { view: 'open', vendorId })],
      ];
      for (const [label, read] of reads) await explained(`${label}, ${who}`, principal, read);
      log(`\n--- times over ${String(RUNS)} runs, ${who} (page of ${String(ids.length)})`);
      for (const [label, read] of reads) await timed(label, principal, read);
    }
    const from = performance.now();
    await asPrincipal(owner, (context) =>
      runCommand(discardImportJob, { context, audit, outbox }, { entityId: 1, jobId }),
    );
    log(
      `\nthrowing away an import of ${String(IMPORT_ROWS)} rows: ${(performance.now() - from).toFixed(0)} ms`,
    );
  } finally {
    if (!KEEP) await clear();
    await closeDb();
  }
}

void main();
