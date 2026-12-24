import { asPrincipal, asPrincipalOn, closeDb, createTestPrincipal } from '@shakti/db/testing';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { appendFileSync, writeFileSync } from 'node:fs';
import { listStockItems, listRunningLow, readStockTabs } from './src/queries/inventory/stock-lists';
import { readStockOnHand } from './src/queries/inventory/reports';
import { readInventoryHome } from './src/queries/inventory/home';
import { readCountDifferences } from './src/queries/inventory/count-work';
import { listDispatchWork, readPickBins } from './src/queries/inventory/dispatch-work';
import { readDispatchHolds } from './src/queries/inventory/dispatch-holds';
import { readDispatchGates } from './src/queries/inventory/dispatch-gates';
const RUNS = Number(process.env.RUNS ?? 100); const ONLY = process.env.ONLY; const PLANS = process.env.PLANS!;
const id = (p: number, n: number) => `01900000-00${p.toString(16).padStart(2, '0')}-7000-8000-${n.toString(16).padStart(12, '0')}`;
const im = await createTestPrincipal('inventory_manager', [1, 2, 3, 4]);
const im1 = await createTestPrincipal('inventory_manager', [1]);
const sm = await createTestPrincipal('store_manager', [1, 2, 3, 4]);
const sm1 = await createTestPrincipal('store_manager', [1]);
const ex = await createTestPrincipal('executive', [1, 2, 3, 4]);
const L = 50; const ready = 67_000; const E = 1 + ((1 + (ready % 10_000)) % 4); const draft = 66_201; const Ed = 1 + ((1 + (draft % 10_000)) % 4);
const counts = [1, 2, 3, 4].flatMap((e) => [1, 2].map((h) => id(32, e * 10 + h)));
const H = ['belowReorder', 'noMovement', 'inQuarantine'];
type Q = [string, string, typeof im, (c: RequestContext) => Promise<unknown>];
const Q: Q[] = [
  ['Stock on hand, first page', 'IM', im1, (c) => readStockOnHand(c, { entityId: 1, limit: L })],
  ['Stock on hand, first page, counted', 'SM', sm1, (c) => readStockOnHand(c, { entityId: 1, limit: L })],
  ['Stock on hand, quarantine, counted', 'SM', sm1, (c) => readStockOnHand(c, { entityId: 1, limit: L, binKind: 'quarantine' })],
  ['Stock on hand, one hub, counted', 'SM', sm1, (c) => readStockOnHand(c, { entityId: 1, limit: L, hubId: id(2, 1) })],
  ['All items, first page', 'IM', im, (c) => listStockItems(c, { limit: L })],
  ['All items, counted', 'SM', sm, (c) => listStockItems(c, { limit: L })],
  ['Items without movement', 'IM', im1, (c) => listStockItems(c, { entityId: 1, limit: L, only: 'no_movement' })],
  ['Items without movement, counted', 'SM', sm1, (c) => listStockItems(c, { entityId: 1, limit: L, only: 'no_movement' })],
  ['Items without movement, four companies, counted', 'SM', sm, (c) => listStockItems(c, { limit: L, only: 'no_movement' })],
  ['Items in quarantine', 'IM', im1, (c) => listStockItems(c, { entityId: 1, limit: L, only: 'in_quarantine' })],
  ['Items in quarantine, counted', 'SM', sm1, (c) => listStockItems(c, { entityId: 1, limit: L, only: 'in_quarantine' })],
  ['Items in quarantine, four companies, counted', 'SM', sm, (c) => listStockItems(c, { limit: L, only: 'in_quarantine' })],
  ['Running low, first page', 'IM', im, (c) => listRunningLow(c, { limit: L })],
  ['Stock tabs', 'SM', sm, (c) => readStockTabs(c, { tabs: ['running_low', 'items'] })],
  ['Overview, running low', 'IM', im1, (c) => readInventoryHome(c, { entityId: 1, figures: ['belowReorder'] })],
  ['Overview, no movement', 'IM', im1, (c) => readInventoryHome(c, { entityId: 1, figures: ['noMovement'] })],
  ['Overview, quarantine', 'IM', im1, (c) => readInventoryHome(c, { entityId: 1, figures: ['inQuarantine'] })],
  ['Overview, stock health', 'IM', im1, (c) => readInventoryHome(c, { entityId: 1, figures: H })],
  ['Overview, stock health, counted', 'SM', sm1, (c) => readInventoryHome(c, { entityId: 1, figures: H })],
  ['Overview, dispatch figures', 'IM', im1, (c) => readInventoryHome(c, { entityId: 1, figures: ['toPick', 'ready', 'ewayLapsing'] })],
  ['Differences of eight counts', 'IM', im, (c) => readCountDifferences(c, { countIds: counts })],
  ['Dispatch, To do', 'IM', im, (c) => listDispatchWork(c, { view: 'to_do', limit: L })],
  ['Dispatch, To do', 'SM', sm, (c) => listDispatchWork(c, { view: 'to_do', limit: L })],
  ['Dispatch, 50 ready ones', 'IM', im, (c) => listDispatchWork(c, { view: 'to_do', kind: 'ready', limit: L })],
  ['Dispatch, 50 ready ones', 'SM', sm, (c) => listDispatchWork(c, { view: 'to_do', kind: 'ready', limit: L })],
  ['Dispatch, bills that run out', 'IM', im, (c) => listDispatchWork(c, { view: 'on_the_road', billEnds: true, limit: L })],
  ['Dispatch, On the road', 'IM', im, (c) => listDispatchWork(c, { view: 'on_the_road', limit: L })],
  ['What holds one dispatch', 'SM', sm, (c) => readDispatchHolds(c, { entityId: E, dispatchId: id(11, ready) })],
  ['A dispatch checks', 'SM', sm, (c) => readDispatchGates(c, { entityId: E, dispatchId: id(11, ready) })],
  ['A dispatch bins to pick from', 'IM', im, (c) => readPickBins(c, { entityId: Ed, dispatchId: id(11, draft) })],
  ['A dispatch bins to pick from, counted', 'SM', sm, (c) => readPickBins(c, { entityId: Ed, dispatchId: id(11, draft) })],
];
void ex;
writeFileSync(PLANS, '');
for (const [name, as, who, run] of Q) {
  if (ONLY && !new RegExp(ONLY).test(name)) continue;
  const cells: string[] = []; let size = '';
  try {
    for (const pool of ['app_user', 'app_reader'] as const) {
      const t: number[] = [];
      for (let i = 0; i < RUNS + 5; i += 1) {
        const s = performance.now();
        const a = (await asPrincipalOn(who, pool, run)) as { items?: unknown[]; rows?: unknown[] };
        if (i >= 5) t.push(performance.now() - s);
        size = String(a.items?.length ?? a.rows?.length ?? JSON.stringify(a).slice(0, 90));
      }
      t.sort((a, b) => a - b);
      cells.push(`${t[Math.floor(RUNS * 0.5)]!.toFixed(1)}/${t[Math.min(RUNS - 1, Math.ceil(RUNS * 0.95) - 1)]!.toFixed(1)}`);
    }
    console.log(`${name} | ${as} | ${size} | ${cells.join(' | ')}`);
    await asPrincipalOn(who, 'app_user', async (ctx) => {
      let n = 0;
      const tx = new Proxy(ctx.tx, { get(target, key) {
        if (key !== 'execute') { const v = Reflect.get(target, key); return typeof v === 'function' ? v.bind(target) : v; }
        return async (q: never) => {
          n += 1;
          const plan = (await target.execute(sql`explain (analyze, buffers) ${q}`)) as unknown as Record<string, string>[];
          appendFileSync(PLANS, `\n=== ${name} | ${as} | statement ${n}\n${plan.map((p) => Object.values(p)[0]).join('\n')}\n`);
          return target.execute(q);
        };
      } });
      await run({ ...ctx, tx } as RequestContext);
    });
  } catch (e) { console.log(`${name} | ${as} | FAILED ${String((e as Error).message).slice(0, 200)} ${JSON.stringify((e as { details?: unknown }).details ?? '')}`); }
}
await closeDb(); process.exit(0);
