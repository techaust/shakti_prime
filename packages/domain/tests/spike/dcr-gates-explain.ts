// DCR gate plans (J8, docs/03-roadmap-appendix/phase4.md §8.1):
// `pnpm --filter @shakti/domain exec tsx tests/spike/dcr-gates-explain.ts`. Fills the local
// database with a made-up PM Surya Ghar order of company 1 (numbers under `DGX/`) and its project,
// one ready dispatch picking 200 solar module serials (half without a certificate number) and 20
// departed dispatches of 10 serials each; then prints `EXPLAIN (ANALYZE, BUFFERS)` of the solar
// module lines the definers build from the picks (`app.dcr_pick_lines()`'s statement, as the
// definers run it: as their owner), for the dispatch and for the project's departed dispatches,
// and of `readDispatchGates()`'s own read under the policies, as the Inventory Manager; and times
// `app.dispatch_dcr_problems()` as the Inventory Manager, `app.project_dcr_problems()` as the
// Project Manager and the whole `readDispatchGates()`. Removes what it made at the end. Local
// database only (prepareDatabase refuses any other host). Not part of CI.
import { newId } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  dcrDispatch,
  prepareDatabase,
  removeDcrDispatches,
  testTag,
  tierId,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { readDispatchGates } from '../../src/queries/inventory/dispatch-gates';

const PREFIX = 'DGX/';
const E = 1;

function print(label: string, rows: Record<string, string>[]): void {
  process.stdout.write(`\n=== ${label} ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}\n`);
}

/** The statement of `app.dcr_pick_lines()`, over the dispatches given. */
const pickLines = (dispatches: string[]) => `
  select coalesce(jsonb_agg(
           jsonb_build_object('itemId', i.id, 'category', i.category, 'isDcr', i.is_dcr,
                              'almmRef', i.almm_ref, 'serialTracked', i.is_serial_tracked,
                              'serials', x.serials)
           order by i.id), '[]'::jsonb)
    from (select p.item_id,
                 coalesce(jsonb_agg(jsonb_build_object('serialId', s.id, 'serialNo', s.serial_no,
                                                       'certificateNo', s.dcr_certificate_no)
                            order by s.serial_no, s.id) filter (where s.id is not null),
                          '[]'::jsonb) as serials
            from public.dispatch_picks p
            join public.items m on m.id = p.item_id and m.category = 'solar_module'
            left join public.serials s on s.id = p.serial_id
           where p.dispatch_id = any ('{${dispatches.join(',')}}'::uuid[])
             and p.put_back_movement_id is null
           group by p.item_id) as x
    join public.items i on i.id = x.item_id`;

async function seedOrder(by: string, ownerId: string): Promise<{ order: string; project: string }> {
  const order = newId();
  const project = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const [account] = await tx<{ id: string }[]>`
        insert into accounts (id, type, name, created_by)
        values (app.uuid_v7(), 'household', 'DCR plan customer', ${by}) returning id`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                 round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${order}, ${E}, ${`${PREFIX}SO/000001`}, '2098-99', ${account?.id ?? ''}, 'household',
                ${tierId('retail')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(), ${by}, ${by})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                 scheme, flow, owner_id, created_by)
        values (${project}, ${E}, ${`${PREFIX}PRJ/000001`}, '2098-99', ${order}, ${account?.id ?? ''},
                'residential_rooftop', 'pm_surya_ghar', 'surya_ghar', ${ownerId}, ${ownerId})`;
    }),
  );
  return { order, project };
}

async function remove(): Promise<void> {
  const orders = await asMigrator(
    (m) => m<{ id: string }[]>`select id from sales_orders where so_no like ${`${PREFIX}%`}`,
  );
  await removeDcrDispatches(orders.map((o) => o.id));
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from projects where project_no like ${`${PREFIX}%`}`;
      await tx`delete from sales_orders where so_no like ${`${PREFIX}%`}`;
      await tx`delete from accounts where name = 'DCR plan customer'`;
    }),
  );
}

async function main(): Promise<void> {
  await prepareDatabase();
  await remove();
  const exec = await createTestPrincipal('executive');
  const manager = await createTestPrincipal('inventory_manager', [E]);
  const pm = await createTestPrincipal('project_manager', [E]);
  const { order, project } = await seedOrder(exec.id, pm.id);
  const tag = testTag(4);
  const serials = (count: number, prefix: string) =>
    Array.from({ length: count }, (_, i) => ({
      serialNo: `${prefix}-${String(i).padStart(4, '0')}`,
      certificateNo: i % 2 === 0 ? `DCR/PLAN/${String(i)}` : null,
    }));
  const big = await dcrDispatch({
    entityId: E,
    salesOrderId: order,
    state: 'ready',
    createdBy: exec.id,
    tag: `X${tag}`,
    modules: [{ isDcr: true, almmRef: 'ALMM-PLAN', tracked: true, serials: serials(200, 'B') }],
  });
  const departed: string[] = [];
  for (let n = 0; n < 20; n += 1) {
    const made = await dcrDispatch({
      entityId: E,
      salesOrderId: order,
      state: n % 2 === 0 ? 'in_transit' : 'delivered',
      createdBy: exec.id,
      tag: `Y${tag}${String(n)}`,
      modules: [
        { isDcr: true, almmRef: 'ALMM-PLAN', tracked: true, serials: serials(10, `D${String(n)}`) },
      ],
    });
    departed.push(made.dispatchId);
  }
  await asMigrator(async (m) => {
    for (const table of ['dispatch_picks', 'dispatches', 'serials', 'items']) {
      await m.unsafe(`analyze ${table}`);
    }
  });

  await asMigrator(async (m) => {
    print(
      'the solar module lines of one dispatch of 200 serials (as the definers run it)',
      (await m.unsafe(
        `explain (analyze, buffers, costs off) ${pickLines([big.dispatchId])}`,
      )) as unknown as Record<string, string>[],
    );
    print(
      "the project's departed dispatches (20), as app.dcr_project_check() picks them",
      (await m.unsafe(
        `explain (analyze, buffers, costs off)
           select d.id from public.dispatches d
            where d.sales_order_id = '${order}' and d.entity_id = ${String(E)}
              and d.kind <> 'transfer' and d.state in ('in_transit', 'delivered')`,
      )) as unknown as Record<string, string>[],
    );
    // The tables of a fresh database hold a few hundred rows, which a scan reads fastest; the
    // same statements with scans set aside show the indexes a full database would use.
    await m.begin(async (tx) => {
      await tx.unsafe('set local enable_seqscan = off');
      print(
        'the same 200 serials with scans set aside (the indexes at scale)',
        (await tx.unsafe(
          `explain (analyze, buffers, costs off) ${pickLines([big.dispatchId])}`,
        )) as unknown as Record<string, string>[],
      );
      print(
        "the project's departed dispatches with scans set aside",
        (await tx.unsafe(
          `explain (analyze, buffers, costs off)
             select d.id from public.dispatches d
              where d.sales_order_id = '${order}' and d.entity_id = ${String(E)}
                and d.kind <> 'transfer' and d.state in ('in_transit', 'delivered')`,
        )) as unknown as Record<string, string>[],
      );
    });
    print(
      "the solar module lines of the project's 20 departed dispatches",
      (await m.unsafe(
        `explain (analyze, buffers, costs off) ${pickLines(departed)}`,
      )) as unknown as Record<string, string>[],
    );
  });

  await asPrincipal(manager, async (ctx) => {
    print(
      "Inventory Manager, readDispatchGates()'s own read of the dispatch",
      (await ctx.tx.execute(
        sql`explain (analyze, buffers, costs off)
              select d.id, d.kind, d.sales_order_id from dispatches d
               where d.id = ${big.dispatchId} and d.entity_id = ${E}`,
      )) as unknown as Record<string, string>[],
    );
  });

  for (const run of [1, 2, 3]) {
    await asPrincipal(manager, async (ctx) => {
      let started = performance.now();
      await ctx.tx.execute(sql`select app.dispatch_dcr_problems(${big.dispatchId}::uuid)`);
      const problems = Math.round(performance.now() - started);
      started = performance.now();
      const gates = await readDispatchGates(ctx, { entityId: E, dispatchId: big.dispatchId });
      const read = Math.round(performance.now() - started);
      process.stdout.write(
        `\nrun ${String(run)}, Inventory Manager: app.dispatch_dcr_problems() ${String(problems)} ms; readDispatchGates() ${String(read)} ms, ${String(gates.dcr?.problems.length ?? 0)} problems\n`,
      );
    });
    await asPrincipal(pm, async (ctx) => {
      const started = performance.now();
      const [row] = (await ctx.tx.execute(
        sql`select jsonb_array_length(app.project_dcr_problems(${project}::uuid) -> 'problems') as n`,
      )) as unknown as { n: number }[];
      process.stdout.write(
        `run ${String(run)}, Project Manager: app.project_dcr_problems() over 20 dispatches ${String(Math.round(performance.now() - started))} ms, ${String(row?.n ?? 0)} problems\n`,
      );
    });
  }
  await remove();
  await closeDb();
}

await main();
