// The Phase 3 exit measures (G3, docs/runs/phase3/g3-phase3-exit.md point 5; the record is
// docs/04-architecture-appendix/stock.md):
// `pnpm --filter @shakti/domain exec tsx tests/spike/stock-measures.ts`, after H1's
// `tests/spike/stock-explain.ts` has filled the local database (20,000 items under `STX-`, two
// hubs of 100 bins, two million movements, kept between runs). It times, under the policies:
//   1. `app.stock_move()` under 50 concurrent writers on one item in one bin: five child processes
//      of this file, ten connections each (the app's pool), each call one transfer of 1 between
//      two bins in either direction; each call's p50, p95 and longest, the moves a second, any
//      deadlock, and the balances against the movements afterwards;
//   2. the stock list and the stock card of company 1 as the Inventory Manager, and as the Store
//      Manager while a count of ten of the bins is live (H3's blind count);
//   3. a receipt of 500 serials through `procurement.grn.post`, end to end;
//   4. `app.line_availability()` of a 40-line order, eight of its lines kits, as a draft and once
//      `sales.order.confirm` has reserved it;
//   5. H1's ledger check (`checkStockLedger`, the jobs check's read) over every movement, as the
//      workers principal on `app_user`, with its plan.
// What it makes carries the run's tag and is left in place, as the other spikes leave theirs; its
// live count is cancelled and the made-up items archived again at the end. Local database only
// (prepareDatabase refuses any other host). Not part of CI; it lives under tests/ for the testing
// helpers.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { newId, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  prepareDatabase,
  principalFor,
  testTag,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { cancelStockCount, startStockCount } from '../../src/commands/inventory/counts';
import {
  approvePurchaseOrder,
  createPurchaseOrder,
  sendPurchaseOrder,
} from '../../src/commands/procurement/orders';
import { postGoodsReceipt } from '../../src/commands/procurement/receipts';
import { confirmSalesOrder } from '../../src/commands/sales/confirm-order';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { getStockCard, listStockBalances } from '../../src/queries/inventory/stock';
import { checkStockLedger } from '../../src/queries/platform/stock-alert-counts';
import { stockMove, type StockMoveLine } from '../../src/stock/move';
import { orderSeen, receivedSeen } from '../fixtures/seen';
import { asShownNow } from '../shown-now';
import { draftOrder, reservationFixture } from '../stock/reservation-fixture';

const PREFIX = 'STX-';
const WRITERS = 5;
const CONNECTIONS = 10;
const CALLS = 20;
const SERIALS = 500;
const REPEATS = 5;
const out = (line: string) => process.stdout.write(`${line}\n`);

interface WriterResult {
  times: number[];
  errors: string[];
  finishedAt: number;
}

function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ) as Promise<T>;
}

function summary(times: readonly number[]): string {
  const s = [...times].sort((a, b) => a - b);
  const at = (q: number) => s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)] ?? Number.NaN;
  return `p50 ${at(0.5).toFixed(1)} ms, p95 ${at(0.95).toFixed(1)} ms, longest ${(s.at(-1) ?? 0).toFixed(1)} ms (${String(s.length)} runs)`;
}

/** `fn` run `REPEATS` times after one run to warm the caches; the runs' summary. */
async function repeated(label: string, fn: () => Promise<unknown>): Promise<void> {
  await fn();
  const times: number[] = [];
  for (let i = 0; i < REPEATS; i += 1) {
    const started = performance.now();
    await fn();
    times.push(performance.now() - started);
  }
  out(`${label}: ${summary(times)}`);
}

/** One child: `CONNECTIONS` loops of `CALLS` transfers each, from `startAt`; prints its times. */
async function writer(): Promise<void> {
  const [principalId, item, binA, binB, startAt] = process.argv.slice(3);
  const manager = principalFor('inventory_manager', [1], { id: principalId ?? '' });
  const times: number[] = [];
  const errors: string[] = [];
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, Number(startAt) - Date.now())));
  await Promise.all(
    Array.from({ length: CONNECTIONS }, async (_, loop) => {
      for (let call = 0; call < CALLS; call += 1) {
        const forward = (loop + call) % 2 === 0;
        const line: StockMoveLine = {
          reason: 'transfer',
          entityId: 1,
          itemId: item ?? '',
          fromBinId: (forward ? binA : binB) ?? null,
          toBinId: (forward ? binB : binA) ?? null,
          qty: '1',
        };
        const started = performance.now();
        try {
          await asPrincipal(manager, ({ tx }) => stockMove(tx, [line]));
          times.push(performance.now() - started);
        } catch (e) {
          errors.push(e instanceof Error ? e.message : String(e));
        }
      }
    }),
  );
  const result: WriterResult = { times, errors, finishedAt: Date.now() };
  process.stdout.write(`${JSON.stringify(result)}\n`);
  await closeDb();
}

function child(args: readonly string[]): Promise<WriterResult> {
  return new Promise((resolve, reject) => {
    const proc = spawn(
      process.execPath,
      ['--import', 'tsx', fileURLToPath(import.meta.url), 'writer', ...args],
      { stdio: ['ignore', 'pipe', 'inherit'] },
    );
    let text = '';
    proc.stdout.on('data', (chunk: Buffer) => {
      text += chunk.toString();
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`a writer ended with ${String(code)}`));
        return;
      }
      resolve(JSON.parse(text.trim().split('\n').at(-1) ?? '{}') as WriterResult);
    });
  });
}

async function concurrentWriters(manager: Principal, bins: readonly string[]): Promise<void> {
  const [binA, binB] = bins;
  if (binA === undefined || binB === undefined) throw new Error('no bins');
  const [row] = await asMigrator(
    (m) => m<{ item: string }[]>`
      select b.item_id as item from stock_balances b
       where b.entity_id = 1 and b.bin_id = ${binA} and b.qty_on_hand >= 7
       order by b.item_id desc limit 1`,
  );
  const item = row?.item ?? '';
  // Enough on both sides for every call to find stock, whichever order they land in.
  await asPrincipal(manager, ({ tx }) =>
    stockMove(
      tx,
      [binA, binB].map((bin) => ({
        reason: 'adjust_gain' as const,
        entityId: 1,
        itemId: item,
        toBinId: bin,
        qty: String(WRITERS * CONNECTIONS * CALLS),
        unitCost: '10.0000',
        note: 'G3 measure: stock for the concurrent writers',
      })),
    ),
  );
  // The children start together once each has loaded; their connections open on the first call.
  const startAt = Date.now() + 20_000;
  const results = await Promise.all(
    Array.from({ length: WRITERS }, () => child([manager.id, item, binA, binB, String(startAt)])),
  );
  const times = results.flatMap((r) => r.times);
  const errors = results.flatMap((r) => r.errors);
  const seconds = (Math.max(...results.map((r) => r.finishedAt)) - startAt) / 1000;
  out(
    `\n=== 1. app.stock_move(), ${String(WRITERS * CONNECTIONS)} concurrent writers on one item ===`,
  );
  out(`each call: ${summary(times)}`);
  out(
    `moves: ${String(times.length)} in ${seconds.toFixed(1)} s, ${(times.length / seconds).toFixed(0)} a second; refused or failed: ${String(errors.length)}; deadlocks: ${String(errors.filter((e) => /deadlock/i.test(e)).length)}`,
  );
  if (errors.length > 0) out(`first failure: ${errors[0] ?? ''}`);
  const mismatches = await asMigrator(
    (m) => m<{ bin_id: string }[]>`
      with moved as (
        select bin_id, sum(q) as q from (
          select to_bin_id as bin_id, qty as q from stock_movements
           where entity_id = 1 and item_id = ${item} and to_bin_id is not null
          union all
          select from_bin_id, -qty from stock_movements
           where entity_id = 1 and item_id = ${item} and from_bin_id is not null) x
         group by bin_id)
      select b.bin_id from stock_balances b join moved m on m.bin_id = b.bin_id
       where b.entity_id = 1 and b.item_id = ${item} and b.qty_on_hand <> m.q`,
  );
  out(`balances of the item unequal to their movements afterwards: ${String(mismatches.length)}`);
}

async function readsDuringCount(
  manager: Principal,
  hubs: readonly string[],
  bins: readonly string[],
): Promise<void> {
  const storeManager = await createTestPrincipal('store_manager', [1]);
  const [hub] = hubs;
  if (hub === undefined) throw new Error('no hub');
  const counted = bins.slice(0, 10);
  const [row] = await asMigrator(
    (m) => m<{ item: string }[]>`
      select item_id as item from stock_balances
       where entity_id = 1 and bin_id = ${counted[0] ?? ''} order by item_id limit 1`,
  );
  const item = row?.item ?? '';
  const reads = async (who: string, principal: Principal) => {
    await repeated(`stock list of company 1, first page, ${who}`, () =>
      asPrincipal(principal, (ctx) => listStockBalances(ctx, { entityId: 1, limit: 50 })),
    );
    await repeated(`stock list of the counted hub, ${who}`, () =>
      asPrincipal(principal, (ctx) =>
        listStockBalances(ctx, { entityId: 1, hubId: hub, limit: 50 }),
      ),
    );
    await repeated(`stock list of a counted bin, ${who}`, () =>
      asPrincipal(principal, (ctx) =>
        listStockBalances(ctx, { entityId: 1, binId: counted[0], limit: 50 }),
      ),
    );
    await repeated(`stock card of an item in a counted bin, ${who}`, () =>
      asPrincipal(principal, (ctx) => getStockCard(ctx, { entityId: 1, itemId: item, limit: 50 })),
    );
  };
  out('\n=== 2. the stock list and the stock card, company 1 ===');
  await reads('Inventory Manager, no count live', manager);
  await reads('Store Manager, no count live', storeManager);
  const started = performance.now();
  const count = await run<{ id: string }>(manager, startStockCount, {
    entityId: 1,
    hubId: hub,
    scope: 'bins',
    binIds: counted,
  });
  const [lines] = await asMigrator(
    (m) => m<{ n: number }[]>`
      select count(*)::int as n from stock_count_lines where count_id = ${count.id}`,
  );
  out(
    `a count of ten bins started: ${String(lines?.n ?? 0)} lines, ${(performance.now() - started).toFixed(0)} ms`,
  );
  await reads('Inventory Manager, the count live', manager);
  await reads('Store Manager, the count live', storeManager);
  await run(manager, cancelStockCount, { countId: count.id, cancelReason: 'Measure ended' });
}

async function receipt(manager: Principal, tag: string): Promise<void> {
  const checker = await createTestPrincipal('inventory_manager', [1]);
  const ids = { hub: newId(), receiving: newId(), bin: newId(), vendor: newId(), item: newId() };
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
        values (${ids.hub}, ${`G3M${tag}`}, ${`Measure hub ${tag}`}, 'godown', '08', '302001', ${manager.id})`;
      await tx`insert into bins (id, warehouse_id, code, kind, created_by) values
        (${ids.receiving}, ${ids.hub}, 'RECEIVING', 'receiving', ${manager.id}),
        (${ids.bin}, ${ids.hub}, 'A1', 'storage', ${manager.id})`;
      await tx`insert into vendors (id, name, state_code, created_by)
        values (${ids.vendor}, ${`Measure vendor ${tag}`}, '08', ${manager.id})`;
      await tx`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked, is_active,
                                  is_stocked, warranty_months)
        values (${ids.item}, ${`G3M${tag}-PUMP`}, ${`Measure pump ${tag}`}, 'pump', '8413', 'nos',
                true, true, true, 12)`;
      await tx`insert into tax_rates (id, item_id, rate_pct, effective_from)
        values (${newId()}, ${ids.item}, 12, '2020-01-01')`;
    }),
  );
  const po = await run<{ id: string }>(
    manager,
    createPurchaseOrder,
    await asShownNow(createPurchaseOrder, {
      entityId: 1,
      vendorId: ids.vendor,
      deliverToWarehouseId: ids.hub,
      lines: [{ itemId: ids.item, qty: String(SERIALS), rate: '100.00' }],
    }),
  );
  await run(checker, approvePurchaseOrder, await orderSeen(checker, po.id));
  await run(manager, sendPurchaseOrder, { purchaseOrderId: po.id, via: 'by_hand' });
  const [line] = await asMigrator(
    (m) => m<{ id: string }[]>`select id from po_lines where po_id = ${po.id}`,
  );
  const serialNos = Array.from(
    { length: SERIALS },
    (_, i) => `G3M${tag}-${String(i + 1).padStart(4, '0')}`,
  );
  const started = performance.now();
  await run(manager, postGoodsReceipt, {
    purchaseOrderId: po.id,
    seen: await receivedSeen(po.id),
    lines: [{ poLineId: line?.id, qty: String(SERIALS), binId: ids.bin, serialNos }],
  });
  out(`\n=== 3. procurement.grn.post, one line of ${String(SERIALS)} serials ===`);
  out(`end to end (command, audit and outbox): ${(performance.now() - started).toFixed(0)} ms`);
}

async function availability(
  exec: Principal,
  manager: Principal,
  bins: readonly string[],
): Promise<void> {
  const f = await reservationFixture(1, exec.id, '302001');
  const items = await asMigrator(
    (m) => m<{ id: string }[]>`
      select distinct b.item_id as id from stock_balances b
       where b.entity_id = 1 and b.bin_id = any(${bins.slice(20, 40)}::uuid[]) and b.qty_on_hand > 0
       order by b.item_id limit 56`,
  );
  if (items.length < 56) throw new Error('H1’s spike has not filled the database');
  // Four kits of six stocked items each, eight kit lines, and 32 lines of items.
  const kits = [0, 1, 2, 3].map(() => newId());
  await asMigrator((m) =>
    m.begin(async (tx) => {
      for (const [k, kit] of kits.entries()) {
        await tx`insert into kits (id, sku, name)
          values (${kit}, ${`G3MK-${f.tag}-${String(k)}`}, ${`Measure kit ${f.tag} ${String(k)}`})`;
        for (const it of items.slice(32 + k * 6, 38 + k * 6)) {
          await tx`insert into kit_components (id, kit_id, item_id, qty)
            values (${newId()}, ${kit}, ${it.id}, 1)`;
        }
      }
    }),
  );
  const order = await draftOrder(f, exec.id, [
    ...items.slice(0, 32).map((it) => ({ itemId: it.id, qty: '2' })),
    ...kits.flatMap((kit) => [
      { kitId: kit, qty: '1' },
      { kitId: kit, qty: '1' },
    ]),
  ]);
  const availabilityOf = () =>
    asPrincipal(manager, (ctx) =>
      ctx.tx.execute(sql`select * from app.line_availability('order', ${order.orderId}::uuid)`),
    );
  out('\n=== 4. app.line_availability(), an order of 40 lines, eight of them kits ===');
  await repeated('the draft', availabilityOf);
  const started = performance.now();
  await run(exec, confirmSalesOrder, { entityId: 1, orderId: order.orderId });
  out(`sales.order.confirm, which reserves it: ${(performance.now() - started).toFixed(0)} ms`);
  await repeated('confirmed and reserved', availabilityOf);
}

async function ledgerCheck(): Promise<void> {
  const workers = principalFor('system:workers', []);
  const [rows] = await asMigrator(
    (m) => m<{ movements: number; balances: number }[]>`
      select (select count(*)::int from stock_movements) as movements,
             (select count(*)::int from stock_balances) as balances`,
  );
  out(
    `\n=== 5. the ledger check (app.stock_balance_check()), ${String(rows?.movements ?? 0)} movements, ${String(rows?.balances ?? 0)} balances ===`,
  );
  const times: number[] = [];
  let found = 0;
  for (let i = 0; i < 3; i += 1) {
    const started = performance.now();
    const answer = await asPrincipal(workers, (ctx) =>
      checkStockLedger(ctx, { statementMs: 4500 }),
    );
    times.push(performance.now() - started);
    found = answer.reduce((sum, r) => sum + r.rows, 0);
  }
  out(
    `checkStockLedger, the jobs check's 4.5 s limit: ${summary(times)}; rows found: ${String(found)}`,
  );
  // The definer's own statement (H1's migration), explained as its owner: the definer reads as its
  // owner, so the plan is the one it runs.
  const plan = await asMigrator(async (m) => {
    const lines = await m<Record<string, string>[]>`
      explain (analyze, buffers, costs off)
      with moved as (
        select x.entity_id, x.bin_id, x.item_id, sum(x.q) as q
          from (select m.entity_id, m.to_bin_id as bin_id, m.item_id, m.qty as q
                  from public.stock_movements m where m.to_bin_id is not null
                union all
                select m.entity_id, m.from_bin_id, m.item_id, -m.qty
                  from public.stock_movements m where m.from_bin_id is not null) x
         group by x.entity_id, x.bin_id, x.item_id)
      select coalesce(b.entity_id, mv.entity_id), coalesce(b.bin_id, mv.bin_id),
             coalesce(b.item_id, mv.item_id),
             coalesce(b.qty_on_hand, 0)::numeric, coalesce(mv.q, 0)::numeric
        from public.stock_balances b
        full join moved mv
          on mv.entity_id = b.entity_id and mv.bin_id = b.bin_id and mv.item_id = b.item_id
       where coalesce(b.qty_on_hand, 0) <> coalesce(mv.q, 0)`;
    return lines.map((r) => Object.values(r)[0]).join('\n');
  });
  out(plan);
}

async function main(): Promise<void> {
  await prepareDatabase();
  const exec = await createTestPrincipal('executive');
  const manager = await createTestPrincipal('inventory_manager', [1]);
  const tag = testTag(6).toUpperCase();
  const [have] = await asMigrator(
    (m) => m<{ n: number }[]>`
      select count(*)::int as n from stock_movements where ref_type = 'stock_plan'`,
  );
  if ((have?.n ?? 0) < 2_000_000) {
    throw new Error('Run tests/spike/stock-explain.ts first: it writes the two million movements.');
  }
  await asMigrator(
    (m) => m`update items set archived_at = null, is_active = true where sku like ${`${PREFIX}%`}`,
  );
  const hubs = (
    await asMigrator(
      (m) => m<{ id: string }[]>`
        select id from warehouses where code = any(${[`${PREFIX}H1`, `${PREFIX}H2`]}) order by code`,
    )
  ).map((h) => h.id);
  const bins = (
    await asMigrator(
      (m) => m<{ id: string }[]>`
        select b.id from bins b join warehouses w on w.id = b.warehouse_id
         where w.code = any(${[`${PREFIX}H1`, `${PREFIX}H2`]}) and b.code like 'P%'
         order by w.code, b.code`,
    )
  ).map((b) => b.id);
  out(`commit ${process.env.GIT_COMMIT ?? '(set GIT_COMMIT)'}, tag ${tag}`);
  try {
    await concurrentWriters(manager, bins.slice(60, 62));
    await readsDuringCount(manager, hubs, bins);
    await receipt(manager, tag);
    await availability(exec, manager, bins);
    await ledgerCheck();
  } finally {
    await asMigrator(
      (m) =>
        m`update items set archived_at = now(), is_active = false where sku like ${`${PREFIX}%`}`,
    );
    await closeDb();
  }
}

if (process.argv[2] === 'writer') await writer();
else await main();
