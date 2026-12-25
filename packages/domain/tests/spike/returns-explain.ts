// Returns and leftover stock list plans (R2, docs/03-roadmap-appendix/phase3.md §9.1):
// `pnpm --filter @shakti/domain exec tsx tests/spike/returns-explain.ts`.
// Fills the local database with 60,000 made-up returns of one line each across the four companies,
// both kinds' states (written as the table owner against plan transfers between two hubs
// `RSX-…`), and 60,000 lots of leftover stock of 200 items in the first hub's surplus bin in the
// four states, then prints `EXPLAIN (ANALYZE, BUFFERS)` of every statement the returns list, the
// return's page, the leftovers list and the suggestions run, under the policies as an
// Inventory Manager of company 1, and removes its rows again. Local database only
// (prepareDatabase refuses any other host). Not part of CI.
import type { Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  prepareDatabase,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import { listLeftovers } from '../../src/queries/inventory/leftovers';
import { listReturnWork } from '../../src/queries/inventory/return-work';
import { listSurplusSuggestions, readReturnSheet } from '../../src/queries/inventory/returns';

const RETURNS = 60_000;
const LOTS = 60_000;
const ITEMS = 200;
const BASE_NO = 7_000_000;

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

async function seed(createdBy: string): Promise<void> {
  await asMigrator(async (m) => {
    await m`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by) values
      (app.uuid_v7(), 'RSX-A', 'Plan hub RSX A', 'godown', '08', '302001', ${createdBy}),
      (app.uuid_v7(), 'RSX-B', 'Plan hub RSX B', 'godown', '08', '302002', ${createdBy})
      on conflict do nothing`;
    await m`insert into bins (id, warehouse_id, code, kind, created_by)
      select app.uuid_v7(), w.id, 'RSX-S', 'surplus', ${createdBy} from warehouses w
       where w.code = 'RSX-A' and not exists (select 1 from bins b where b.warehouse_id = w.id and b.code = 'RSX-S')`;
    await m`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked, is_active)
      select app.uuid_v7(), 'RSX-ITEM-' || g, 'Plan item ' || g, 'pipe', '3917', 'nos', false, true
        from generate_series(1, ${ITEMS}) g
       where not exists (select 1 from items i where i.sku = 'RSX-ITEM-' || g)`;
    await m`
      with a as (select id from warehouses where code = 'RSX-A'),
           b as (select id from warehouses where code = 'RSX-B')
      insert into dispatches (id, entity_id, dispatch_no, kind, from_warehouse_id, to_warehouse_id, state,
                              created_by)
      select app.uuid_v7(), e, ${BASE_NO} + e, 'transfer', a.id, b.id, 'draft', ${createdBy}
        from generate_series(1, 4) e, a, b
       where not exists (select 1 from dispatches d where d.entity_id = e and d.dispatch_no = ${BASE_NO} + e)`;
    await m`
      -- As a store keeps them: the newest one in twenty is open, the long history is done.
      with s as (select array['draft', 'received'] as opens, array['closed', 'cancelled'] as ends)
      insert into stock_returns (id, entity_id, return_no, kind, dispatch_id, warehouse_id, state, reason,
                                received_at, closed_at, cancelled_at, cancel_reason, created_at, created_by)
      select app.uuid_v7(), d.entity_id, ${BASE_NO} + g, 'customer', d.id, d.from_warehouse_id, st,
             'plan return',
             case when st in ('received', 'closed') then now() end,
             case when st = 'closed' then now() end,
             case when st = 'cancelled' then now() end,
             case when st = 'cancelled' then 'plan' end,
             now() - (g || ' minutes')::interval, ${createdBy}
        from generate_series(1, ${RETURNS}) g
        join dispatches d on d.dispatch_no = ${BASE_NO} + 1 + g % 4 and d.entity_id = 1 + g % 4,
             s, lateral (select case when g <= ${RETURNS / 20} then s.opens[1 + (g / 4) % 2]
                                     else s.ends[1 + (g / 4) % 2] end as st) x
       where not exists (select 1 from stock_returns r where r.return_no = ${BASE_NO} + 1)`;
    await m`
      insert into dispatch_lines (id, entity_id, dispatch_id, position, item_id, qty, created_by)
      select app.uuid_v7(), d.entity_id, d.id, 1, i.id, 1, ${createdBy}
        from dispatches d join items i on i.sku = 'RSX-ITEM-1'
       where d.dispatch_no between ${BASE_NO} + 1 and ${BASE_NO} + 4 and d.kind = 'transfer'
         and not exists (select 1 from dispatch_lines l where l.dispatch_id = d.id)`;
    await m`
      insert into stock_return_lines (id, entity_id, return_id, position, dispatch_line_id, item_id, qty,
                                      created_by)
      select app.uuid_v7(), r.entity_id, r.id, 1, l.id, l.item_id, 1, ${createdBy}
        from stock_returns r
        join dispatch_lines l on l.dispatch_id = r.dispatch_id
       where r.reason = 'plan return'
         and not exists (select 1 from stock_return_lines x where x.return_id = r.id)`;
    await m`
      with s as (select array['available', 'held', 'reused', 'scrapped'] as states),
           bn as (select b.id, b.warehouse_id from bins b where b.code = 'RSX-S')
      insert into surplus_pool (id, entity_id, item_id, warehouse_id, bin_id, qty, source_kind, state,
                                note, created_at, created_by)
      select app.uuid_v7(), 1 + g % 4, i.id, bn.warehouse_id, bn.id, 1, 'count', 'available',
             'plan lot', now() - (g || ' minutes')::interval, ${createdBy}
        from generate_series(1, ${LOTS}) g
        join items i on i.sku = 'RSX-ITEM-' || (1 + g % ${ITEMS}), bn
       where not exists (select 1 from surplus_pool p where p.note = 'plan lot')`;
    await m`analyze stock_returns, stock_return_lines, surplus_pool`;
  });
}

async function main(): Promise<void> {
  await prepareDatabase();
  const exec = await createTestPrincipal('executive');
  const manager = await createTestPrincipal('inventory_manager', [1]);
  await seed(exec.id);
  const open = await explained('returns to do', manager, (ctx) =>
    listReturnWork(ctx, { entityId: 1, view: 'to_do', limit: 50 }),
  );
  if (open.nextCursor !== null) {
    const cursor = open.nextCursor;
    await explained('returns to do, next page', manager, (ctx) =>
      listReturnWork(ctx, { entityId: 1, view: 'to_do', limit: 50, cursor }),
    );
  }
  await explained('finished returns, from customers', manager, (ctx) =>
    listReturnWork(ctx, { entityId: 1, view: 'finished', kind: 'customer', limit: 50 }),
  );
  const first = open.items[0];
  if (first !== undefined) {
    await explained('return sheet', manager, (ctx) =>
      readReturnSheet(ctx, { entityId: 1, returnId: first.id }),
    );
  }
  const lots = await explained('leftover stock, available', manager, (ctx) =>
    listLeftovers(ctx, { entityId: 1, state: 'available', limit: 50 }),
  );
  const lot = lots.items[0];
  if (lot !== undefined) {
    await explained('leftover stock, one hub and item', manager, (ctx) =>
      listLeftovers(ctx, { entityId: 1, hubId: lot.hubId, itemId: lot.itemId, limit: 50 }),
    );
    const items = [...new Set(lots.items.map((l) => l.itemId))].slice(0, 20);
    await explained('leftover suggestions, 20 items', manager, (ctx) =>
      listSurplusSuggestions(ctx, { entityId: 1, itemIds: items }),
    );
  }
  await explainBound();
  await removePlanRows();
  await closeDb();
}

/**
 * The statements of the one bound on what comes back from a customer (`app.customer_item_left()`,
 * a definer, so run here as the table owner as it runs): a dispatch with 15,000 returns and its
 * order, among 60,000 returns and 60,000 lots.
 */
async function explainBound(): Promise<void> {
  await asMigrator(async (m) => {
    const [d] = await m<{ id: string; order: string; item: string }[]>`
      select d.id, coalesce(d.sales_order_id, app.uuid_v7()) as order, l.item_id as item
        from dispatches d join dispatch_lines l on l.dispatch_id = d.id
       where d.dispatch_no = ${BASE_NO + 1} and d.entity_id = 1`;
    if (d === undefined) return;
    const statements: [string, string][] = [
      [
        'the order: delivered',
        `select sum(dl.qty_picked) from dispatches d join dispatch_lines dl on dl.dispatch_id = d.id
          where d.sales_order_id = $1 and d.state = 'delivered' and dl.item_id = $3`,
      ],
      [
        'the order: returns not cancelled',
        `select sum(rl.qty) from dispatches d join stock_returns r on r.dispatch_id = d.id
           join stock_return_lines rl on rl.return_id = r.id
          where d.sales_order_id = $1 and r.state <> 'cancelled' and rl.item_id = $3`,
      ],
      [
        'the order: leftovers logged',
        `select sum(p.qty) from surplus_pool p
          where p.item_id = $3
            and ((p.source_kind = 'order' and p.source_id = $1)
                 or (p.source_kind = 'dispatch'
                     and p.source_id in (select d.id from dispatches d where d.sales_order_id = $1)))`,
      ],
      [
        'the dispatch: delivered',
        `select sum(dl.qty_picked) from dispatches d join dispatch_lines dl on dl.dispatch_id = d.id
          where d.id = $2 and d.state = 'delivered' and dl.item_id = $3`,
      ],
      [
        'the dispatch: returns not cancelled',
        `select sum(rl.qty) from stock_returns r join stock_return_lines rl on rl.return_id = r.id
          where r.dispatch_id = $2 and r.state <> 'cancelled' and rl.item_id = $3`,
      ],
      [
        'the dispatch: leftovers logged',
        `select sum(p.qty) from surplus_pool p
          where p.source_kind = 'dispatch' and p.source_id = $2 and p.item_id = $3`,
      ],
    ];
    // The ids are the database's own uuids, written in as literals (each statement uses some).
    const literal = (text: string): string => `'${text.replace(/[^0-9a-f-]/g, '')}'::uuid`;
    for (const [label, query] of statements) {
      const rows = await m.unsafe<Record<string, string>[]>(
        `explain (analyze, buffers, costs off) ${query
          .replaceAll('$1', literal(d.order))
          .replaceAll('$2', literal(d.id))
          .replaceAll('$3', literal(d.item))}`,
      );
      process.stdout.write(
        `\n=== the one bound, ${label} ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}\n`,
      );
    }
  });
}

/** The plan's own returns, lots, dispatches and items. */
async function removePlanRows(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`delete from surplus_pool where note = 'plan lot'`;
      await tx`delete from stock_return_lines where return_id in
                 (select id from stock_returns where reason = 'plan return')`;
      await tx`delete from stock_returns where reason = 'plan return'`;
      await tx`delete from dispatch_lines where dispatch_id in
                 (select id from dispatches where dispatch_no between ${BASE_NO} + 1 and ${BASE_NO} + 4
                     and kind = 'transfer')`;
      await tx`delete from dispatches where dispatch_no between ${BASE_NO} + 1 and ${BASE_NO} + 4
                 and kind = 'transfer'`;
      await tx`delete from items where sku like 'RSX-ITEM-%'`;
    }),
  );
}

void main();
