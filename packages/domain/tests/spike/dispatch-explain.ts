// Dispatch list plans (D2, docs/03-roadmap-appendix/phase3.md §8.1):
// `pnpm --filter @shakti/domain exec tsx tests/spike/dispatch-explain.ts`.
// Fills the local database with 60,000 made-up transfers between two hubs (hub codes `DSX-…`)
// across the four companies and the five states, those on the road with an e-way bill (written as
// the table owner, set-based), then prints `EXPLAIN (ANALYZE, BUFFERS)` of every statement the
// dispatch list, its lapsing e-way bills and the dispatch sheet run, under the policies as an
// Inventory Manager, and removes its rows again, so the suites' dispatch numbers and the watch's
// batches are as before. Local database only (prepareDatabase refuses any other host). Not part
// of CI.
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
import {
  listDispatches,
  listLapsingDispatches,
  readDispatchSheet,
} from '../../src/queries/inventory/dispatch';

const DISPATCHES = 60_000;
const BASE_NO = 5_000_000;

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
      (app.uuid_v7(), 'DSX-A', 'Plan hub DSX A', 'godown', '08', '302001', ${createdBy}),
      (app.uuid_v7(), 'DSX-B', 'Plan hub DSX B', 'godown', '08', '302002', ${createdBy})
      on conflict do nothing`;
    const [have] = await m<{ n: number }[]>`
      select count(*)::int as n from dispatches d join warehouses w on w.id = d.from_warehouse_id
       where w.code = 'DSX-A'`;
    if ((have?.n ?? 0) >= DISPATCHES) return;
    await m`
      insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
      select app.uuid_v7(), e, 'arrival_photo', 'plan', 'plan/dsx-' || e, 'arrival.jpg', 'image/jpeg', 1,
             repeat('d', 64), 'ready', ${createdBy}
        from generate_series(1, 4) e
       where not exists (select 1 from files where key = 'plan/dsx-' || e)`;
    await m`
      with a as (select id from warehouses where code = 'DSX-A'),
           b as (select id from warehouses where code = 'DSX-B'),
           s as (select array['draft','ready','in_transit','delivered','cancelled'] as states)
      insert into dispatches (id, entity_id, dispatch_no, kind, from_warehouse_id, to_warehouse_id, state,
                              consignment_value, departed_at, delivered_at, arrival_photo_file_id,
                              cancel_reason, created_at, created_by)
      select app.uuid_v7(), 1 + g % 4, ${BASE_NO} + g, 'transfer', a.id, b.id, st,
             -- A transfer's value is a cost, kept in dispatch_costs, never on the dispatch.
             null,
             case when st in ('in_transit', 'delivered') then now() - (g || ' minutes')::interval end,
             case when st = 'delivered' then now() - (g || ' minutes')::interval end,
             case when st = 'delivered'
                  then (select f.id from files f where f.key = 'plan/dsx-' || (1 + g % 4)) end,
             case when st = 'cancelled' then 'plan' end,
             now() - (g || ' minutes')::interval, ${createdBy}
        from generate_series(${(have?.n ?? 0) + 1}::int, ${DISPATCHES}::int) g, a, b, s,
             lateral (select s.states[1 + (g / 4) % 5] as st) x`;
    await m`
      insert into eway_bills (id, entity_id, dispatch_id, ewb_no, valid_from, valid_until, vehicle_no,
                              linked_ref_type, linked_ref, recorded_by)
      select app.uuid_v7(), d.entity_id, d.id, '281234567890', d.created_at,
             d.created_at + interval '20 hours', 'RJ14AB1234', 'challan', 'DSX', ${createdBy}
        from dispatches d
       where d.from_warehouse_id = (select id from warehouses where code = 'DSX-A')
         and d.state in ('in_transit', 'delivered')
         and not exists (select 1 from eway_bills e where e.dispatch_id = d.id)`;
    await m`analyze dispatches, eway_bills, delivery_challans`;
  });
}

async function main(): Promise<void> {
  await prepareDatabase();
  const exec = await createTestPrincipal('executive');
  const manager = await createTestPrincipal('inventory_manager', [1]);
  await seed(exec.id);
  const page = await explained('dispatch list, to pick', manager, (ctx) =>
    listDispatches(ctx, { entityId: 1, view: 'to_pick', limit: 50 }),
  );
  const last = page.next;
  if (last !== null) {
    await explained('dispatch list, to pick, next page', manager, (ctx) =>
      listDispatches(ctx, { entityId: 1, view: 'to_pick', limit: 50, after: last }),
    );
  }
  await explained('dispatch list, in transit', manager, (ctx) =>
    listDispatches(ctx, { entityId: 1, view: 'in_transit', limit: 50 }),
  );
  await explained('dispatch list, delivered today', manager, (ctx) =>
    listDispatches(ctx, { entityId: 1, view: 'delivered_today', limit: 50 }),
  );
  await explained('lapsing e-way bills', manager, (ctx) =>
    listLapsingDispatches(ctx, { entityId: 1 }),
  );
  const first = page.items[0];
  if (first !== undefined) {
    await explained('dispatch sheet', manager, (ctx) =>
      readDispatchSheet(ctx, { entityId: 1, dispatchId: first.id }),
    );
  }
  await removePlanRows();
  await closeDb();
}

/** The plan's own transfers and their e-way bills (append-only, set aside for these rows). */
async function removePlanRows(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const plan = tx`select d.id from dispatches d join warehouses w on w.id = d.from_warehouse_id
                       where w.code = 'DSX-A'`;
      await tx`alter table eway_bills disable trigger eway_bills_append_only`;
      await tx`delete from eway_bills where dispatch_id in (${plan})`;
      await tx`alter table eway_bills enable trigger eway_bills_append_only`;
      await tx`delete from dispatches where id in (${plan})`;
      await tx`delete from files where key like 'plan/dsx-%'`;
    }),
  );
}

void main();
