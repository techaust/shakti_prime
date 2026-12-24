// Handover and CMC register plans (J11, docs/03-roadmap-appendix/phase4.md §9.1):
// `pnpm --filter @shakti/domain exec tsx tests/spike/handover-explain.ts`. Fills the local database
// with 5,000 made-up PM Surya Ghar projects of company 1 and 1,000 of company 2 (numbers under
// `HOX/`), each handed over with one CMC term in a state spread over the four; then prints
// `EXPLAIN (ANALYZE, BUFFERS)` under the policies, as a Project Manager and as a General Manager
// of company 1, of the register's first page of due terms, a later page after a cursor, its counts
// by state, and the Handover tab's handover, milestones and serials of one project, and times the
// register's read. Removes what it made at the end. Local database only (prepareDatabase refuses
// any other host). Not part of CI.
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  prepareDatabase,
  tierId,
} from '@shakti/db/testing';
import { schema } from '@shakti/db';
import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { CMC_STATES } from '@shakti/contracts';
import {
  cmcRegisterCountsAcross,
  cmcRegisterRows,
  getProjectHandover,
} from '../../src/queries/projects/handover';
import { listContracts } from '../../src/queries/projects/project-board';

const PREFIX = 'HOX/';
const PROJECTS: Record<number, number> = { 1: 5000, 2: 1000 };

function print(label: string, rows: Record<string, string>[]): void {
  process.stdout.write(`\n=== ${label} ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}\n`);
}

async function seed(manager: string): Promise<void> {
  await remove();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const account = (
        await tx<{ id: string }[]>`
        insert into accounts (id, type, name, created_by)
        values (app.uuid_v7(), 'household', 'Handover plan customer', ${manager}) returning id`
      )[0]?.id;
      if (account === undefined) throw new Error('no plan customer');
      for (const entity of [1, 2]) {
        const count = PROJECTS[entity] ?? 0;
        await tx`
          insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                                    place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                                    tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
          select app.uuid_v7(), ${entity}, ${PREFIX} || 'SO/' || lpad(g::text, 6, '0'), '2098-99',
                 ${account}, 'household', ${tierId('retail')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0,
                 now(), ${manager}, ${manager}
            from generate_series(1, ${count}::int) g`;
        await tx`
          insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                                scheme, flow, state, handed_over_at, created_by)
          select app.uuid_v7(), so.entity_id, replace(so.so_no, 'SO/', 'PRJ/'), '2098-99', so.id,
                 so.account_id, 'residential_rooftop', 'pm_surya_ghar', 'surya_ghar', 'completed',
                 now() - make_interval(days => (so.g % 1500)::int), ${manager}
            from (select so.*, row_number() over (order by so.so_no) as g
                    from sales_orders so where so.entity_id = ${entity} and so.so_no like ${`${PREFIX}%`}) so`;
      }
      await tx`
        insert into project_handovers (id, entity_id, project_id, handed_over_at, handed_over_by,
                                       warranty_basis, serials_registered, kit_requested_at)
        select app.uuid_v7(), p.entity_id, p.id, p.handed_over_at, ${manager}, 'handover', 0,
               p.handed_over_at
          from projects p where p.project_no like ${`${PREFIX}%`}`;
      await tx`
        insert into cmc_register (id, entity_id, project_id, starts_on, ends_on, term_years, state,
                                  state_changed_at, reminded_year, created_by)
        select app.uuid_v7(), p.entity_id, p.id, d.starts_on,
               (d.starts_on + interval '5 years' - interval '1 day')::date, 5,
               (array['active', 'active', 'due', 'expired', 'renewed'])[(p.g % 5) + 1], now(),
               least(4, p.g % 5)::smallint, ${manager}
          from (select p.*, row_number() over (order by p.project_no) as g
                  from projects p where p.project_no like ${`${PREFIX}%`}) p
          cross join lateral (select (p.handed_over_at at time zone 'Asia/Kolkata')::date
                                     - make_interval(years => (p.g % 5)::int) as starts_on) d0
          cross join lateral (select d0.starts_on::date as starts_on) d`;
    }),
  );
  await asMigrator(async (m) => {
    for (const table of ['cmc_register', 'project_handovers', 'projects']) {
      await m.unsafe(`analyze ${table}`);
    }
  });
}

async function remove(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const projects = tx`select id from projects where project_no like ${`${PREFIX}%`}`;
      await tx`delete from cmc_register where project_id in (${projects})`;
      await tx`delete from project_handovers where project_id in (${projects})`;
      await tx`delete from projects where project_no like ${`${PREFIX}%`}`;
      await tx`delete from sales_orders where so_no like ${`${PREFIX}%`}`;
      await tx`delete from accounts where name = 'Handover plan customer'`;
    }),
  );
}

async function main(): Promise<void> {
  await prepareDatabase();
  const manager = await createTestPrincipal('project_manager', [1]);
  const gm = await createTestPrincipal('general_manager', [1]);
  await seed(manager.id);
  const [counts] = await asMigrator(
    (m) => m<{ terms: number; company1: number; due1: number }[]>`
      select (select count(*)::int from cmc_register) as terms,
             (select count(*)::int from cmc_register where entity_id = 1) as company1,
             (select count(*)::int from cmc_register where entity_id = 1 and state = 'due') as due1`,
  );
  process.stdout.write(`\nrows: ${JSON.stringify(counts)}\n`);
  const [sample] = await asMigrator(
    (m) => m<{ id: string; ends_on: string; cmc: string }[]>`
      select p.id::text as id, c.ends_on::text as ends_on, c.id::text as cmc
        from projects p join cmc_register c on c.project_id = p.id
       where p.project_no like ${`${PREFIX}%`} and p.entity_id = 1 and c.state = 'due'
       order by c.ends_on, c.id offset 400 limit 1`,
  );
  if (sample === undefined) throw new Error('no sample');
  for (const [who, principal] of [
    ['Project Manager', manager],
    ['General Manager', gm],
  ] as const) {
    await asPrincipal(principal, async (ctx) => {
      const explain = async (label: string, query: SQL | { getSQL(): SQL }) => {
        const rows = (await ctx.tx.execute(
          sql`explain (analyze, buffers, costs off) ${query}`,
        )) as unknown as Record<string, string>[];
        print(`${who}, ${label}`, rows);
      };
      await explain(
        'the register, first page of due terms',
        cmcRegisterRows(ctx.tx, 1, 'due', null, 51),
      );
      await explain(
        'the register, a page after a cursor',
        cmcRegisterRows(ctx.tx, 1, 'due', { endsOn: sample.ends_on, id: sample.cmc }, 51),
      );
      const c = schema.cmcRegister;
      await explain(
        'the register counts by state',
        ctx.tx
          .select({ state: c.state, count: sql<number>`count(*)::int` })
          .from(c)
          .where(and(eq(c.entityId, 1), inArray(c.state, [...CMC_STATES])))
          .groupBy(c.state),
      );
      const h = schema.projectHandovers;
      await explain(
        'the Handover tab, the handover',
        ctx.tx
          .select()
          .from(h)
          .where(and(eq(h.projectId, sample.id), eq(h.entityId, 1)))
          .limit(1),
      );
      await explain(
        'the Handover tab, the milestones',
        sql`select * from app.project_milestone_sends(${sample.id}::uuid)`,
      );
      await explain(
        'the Handover tab, the serials',
        sql`select * from app.project_handover_serials(${sample.id}::uuid)`,
      );
    });
  }
  for (const run of [1, 2, 3]) {
    await asPrincipal(gm, async (ctx) => {
      const started = performance.now();
      const page = await listContracts(ctx, { entityId: 1, state: 'due' });
      const counted = await cmcRegisterCountsAcross(ctx.tx, [1]);
      const tab = await getProjectHandover(ctx, { entityId: 1, projectId: sample.id });
      const ms = Math.round(performance.now() - started);
      process.stdout.write(
        `\nregister, counts and tab, run ${String(run)}: ${String(page.items.length)} lines, ${JSON.stringify(counted)}, cmc ${tab.cmc?.state ?? 'none'}, ${String(ms)} ms\n`,
      );
    });
  }
  await remove();
  await closeDb();
}

await main();
