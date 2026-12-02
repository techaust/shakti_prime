// Subsidy approvals plans (J4, docs/03-roadmap-appendix/phase4.md §7.1):
// `pnpm --filter @shakti/domain exec tsx tests/spike/subsidy-explain.ts`. Fills the local database
// with 3,000 made-up PM Surya Ghar projects of company 1 and 1,000 of company 2 (numbers under
// `SBX/`), each with its subsidy application at a stage spread over the flow and its three gates,
// the gate at the project's stage sent, returned or not yet sent; then prints
// `EXPLAIN (ANALYZE, BUFFERS)` under the policies, as a Project Manager and as a General Manager
// of company 1, of `/projects/subsidy`'s gates waiting and its stage counts, and times the whole
// read. Removes what it made at the end. Local database only (prepareDatabase refuses any other
// host). Not part of CI.
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  prepareDatabase,
  tierId,
} from '@shakti/db/testing';
import { schema } from '@shakti/db';
import { and, eq, notInArray, sql, type SQL } from 'drizzle-orm';
import { listSubsidyQueue, subsidyQueueQuery } from '../../src/queries/projects/subsidy';

const PREFIX = 'SBX/';
const PROJECTS: Record<number, number> = { 1: 3000, 2: 1000 };
const STAGES = [
  'survey',
  'load_enhancement',
  'portal_registration',
  'feasibility',
  'agreement',
  'material',
  'installation',
  'qc',
  'net_metering',
  'dbt_tracking',
  'completed',
  'cancelled',
];

function print(label: string, rows: Record<string, string>[]): void {
  process.stdout.write(`\n=== ${label} ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}\n`);
}

async function seed(manager: string, decider: string): Promise<void> {
  await remove();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const account = (
        await tx<{ id: string }[]>`
        insert into accounts (id, type, name, created_by)
        values (app.uuid_v7(), 'household', 'Subsidy plan customer', ${manager}) returning id`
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
                                scheme, flow, state, cancel_reason, created_by)
          select app.uuid_v7(), so.entity_id, replace(so.so_no, 'SO/', 'PRJ/'), '2098-99', so.id,
                 so.account_id, 'residential_rooftop', 'pm_surya_ghar', 'surya_ghar',
                 case when so.g % 12 = 10 then 'completed' when so.g % 12 = 11 then 'cancelled' else 'active' end,
                 case when so.g % 12 = 11 then 'plan' end, ${manager}
            from (select so.*, row_number() over (order by so.so_no) as g
                    from sales_orders so where so.entity_id = ${entity} and so.so_no like ${`${PREFIX}%`}) so`;
      }
      await tx`
        insert into subsidy_applications (id, entity_id, project_id, state, state_changed_at, sanctioned_load_kw,
                                          subsidy_credited_on, cancel_reason, created_by)
        select app.uuid_v7(), p.entity_id, p.id, (${`{${STAGES.join(',')}}`}::text[])[(p.g % 12) + 1],
               now() - make_interval(hours => p.g::int), 5,
               case when p.g % 12 = 10 then current_date end,
               case when p.g % 12 = 11 then 'plan' end, ${manager}
          from (select p.*, row_number() over (order by p.project_no) as g
                  from projects p where p.project_no like ${`${PREFIX}%`}) p`;
      await tx`
        insert into subsidy_gates (id, entity_id, application_id, project_id, gate, position, state,
                                   state_changed_at, submitted_at, submitted_by, decided_at, decided_by,
                                   rejection_reason)
        select app.uuid_v7(), a.entity_id, a.id, a.project_id, g.gate, g.pos, x.state,
               now() - make_interval(mins => (abs(hashtext(a.id::text)) % 10000)),
               case when x.state <> 'pending' then now() end,
               case when x.state <> 'pending' then ${manager}::uuid end,
               case when x.state in ('approved', 'rejected') then now() end,
               case when x.state in ('approved', 'rejected') then ${decider}::uuid end,
               case when x.state = 'rejected' then 'plan' end
          from subsidy_applications a
          join projects p on p.id = a.project_id and p.project_no like ${`${PREFIX}%`}
          cross join (values ('portal_registration', 1, 3), ('feasibility', 2, 4), ('net_metering', 3, 9))
                as g(gate, pos, at)
          cross join lateral (select case
                   when array_position(${`{${STAGES.join(',')}}`}::text[], a.state) > g.at then 'approved'
                   when a.state = g.gate then (array['pending', 'submitted', 'rejected'])[(abs(hashtext(a.id::text)) % 3) + 1]
                   else 'pending' end as state) x`;
    }),
  );
  await asMigrator(async (m) => {
    for (const table of ['subsidy_applications', 'subsidy_gates', 'projects']) {
      await m.unsafe(`analyze ${table}`);
    }
  });
}

async function remove(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const projects = tx`select id from projects where project_no like ${`${PREFIX}%`}`;
      await tx`delete from subsidy_gate_events where project_id in (${projects})`;
      await tx`delete from subsidy_gates where project_id in (${projects})`;
      await tx`delete from subsidy_applications where project_id in (${projects})`;
      await tx`delete from projects where project_no like ${`${PREFIX}%`}`;
      await tx`delete from sales_orders where so_no like ${`${PREFIX}%`}`;
      await tx`delete from accounts where name = 'Subsidy plan customer'`;
    }),
  );
}

async function main(): Promise<void> {
  await prepareDatabase();
  const manager = await createTestPrincipal('project_manager', [1]);
  const gm = await createTestPrincipal('general_manager', [1]);
  await seed(manager.id, gm.id);
  const [counts] = await asMigrator(
    (m) => m<{ applications: number; gates: number; waiting: number }[]>`
      select (select count(*)::int from subsidy_applications) as applications,
             (select count(*)::int from subsidy_gates) as gates,
             (select count(*)::int from subsidy_applications a
                join subsidy_gates g on g.application_id = a.id and g.gate = a.state
               where a.entity_id = 1 and g.state <> 'approved') as waiting`,
  );
  process.stdout.write(`\nrows: ${JSON.stringify(counts)}\n`);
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
      await explain('the gates waiting of company 1', subsidyQueueQuery(ctx.tx, 1));
      const a = schema.subsidyApplications;
      await explain(
        'the running flows of company 1 per stage',
        ctx.tx
          .select({ stage: a.state, count: sql<number>`count(*)::int` })
          .from(a)
          .where(and(eq(a.entityId, 1), notInArray(a.state, ['completed', 'cancelled'])))
          .groupBy(a.state),
      );
    });
  }
  for (const run of [1, 2, 3]) {
    await asPrincipal(gm, async (ctx) => {
      const started = performance.now();
      const queue = await listSubsidyQueue(ctx, { entityId: 1 });
      const ms = Math.round(performance.now() - started);
      process.stdout.write(
        `\nlistSubsidyQueue() run ${String(run)}: ${String(queue.gates.length)} gates (more: ${String(queue.more)}), ${String(ms)} ms\n`,
      );
    });
  }
  await remove();
  await closeDb();
}

await main();
