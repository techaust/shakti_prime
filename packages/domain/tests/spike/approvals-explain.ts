// Papers and approvals and the visit schedule's new reads at volume (docs/runs/phase7/vs-visits.md):
//   pnpm --filter @shakti/domain exec tsx tests/spike/project-board-explain.ts --keep
//   pnpm --filter @shakti/domain exec tsx tests/spike/approvals-explain.ts [--plans]
// Reads the 10,000 made-up projects the first script keeps (numbers under `PBX/`), adds what these
// reads lean on beside them (asks that went out, a paper's own ask, crews with visits, time away) and
// prints `EXPLAIN (ANALYZE, BUFFERS)` under the policies on both pools, and the time of each whole
// read, the third run of each. The first script's next run removes the projects with their rows.
// Local database only (prepareDatabase refuses any other host). Not part of CI.
import type { Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  ALL_ENTITY_IDS,
  asMigrator,
  asPrincipalOn,
  closeDb,
  createTestPrincipal,
  prepareDatabase,
  SWEEP_POOLS,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import {
  approvalsQueueQuery,
  approvalsReader,
  paperToCheckQuery,
  readApprovalsQueue,
  readPaperToCheck,
} from '../../src/queries/projects/approvals-queue';
import {
  crewNextVisitsQuery,
  findVisitProjects,
  listCrews,
  listUnavailability,
  oneVisitQuery,
  scheduleBoard,
  scheduleCounts,
  scheduleCountsQuery,
  scheduleQueue,
  scheduleQueueQuery,
  scheduleVisit,
  suggestScheduleSlots,
  visitProjectsQuery,
} from '../../src/queries/projects/schedule-board';
import { visitBookedCheck, visitsOfStep } from '../../src/queries/projects/project-visits';
import { addDays, istDay } from '../../src/projects/schedule';

const PREFIX = 'PBX/%';
const VERBOSE = process.argv.includes('--plans');

type Ctx = RequestContext;
type Pool = (typeof SWEEP_POOLS)[number];

/** The rows the first script does not make, for its projects. Made again on each run. */
async function topUp(by: string): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`create temp table plan on commit drop as
        select p.id, p.entity_id, p.account_id, p.flow, right(p.project_no, 6) as no,
               row_number() over (order by p.id) as g
          from projects p where p.project_no like ${PREFIX}`;
      await tx`delete from document_requests where project_id in (select id from plan)
                 and (send_outcome = 'queued' or close_reason = 'replaced')`;
      // An ask that went out for every fifth project, of the step it stands at.
      await tx`insert into document_requests (id, entity_id, project_id, account_id, step_key, requirement_keys,
          requested_on, requested_at, requested_by, send_outcome, sent_at, thread_id, message_id)
        select app.uuid_v7(), p.entity_id, p.id, p.account_id, s.step,
               array['identity_proof', 'agreement', 'commissioning_report', 'net_meter_certificate'],
               (now() at time zone 'Asia/Kolkata')::date - (5 + p.g % 9)::int,
               now() - make_interval(days => (5 + p.g % 9)::int), ${by}::uuid, 'queued', now(),
               app.uuid_v7(), app.uuid_v7()
          from plan p
          cross join lateral (select coalesce(
            (select a.state from subsidy_applications a where a.project_id = p.id),
            (select x.key from project_milestones x where x.project_id = p.id and x.state = 'open'
              order by x.position limit 1)) as step) s
         where p.g % 5 = 0 and s.step is not null`;
      // Each waiting paper answers an ask of its own.
      await tx`insert into document_requests (id, entity_id, project_id, account_id, step_key, requirement_keys,
          requested_on, requested_by, send_outcome, sent_at, closed_at, close_reason)
        select i.request_id, i.entity_id, i.project_id, i.account_id, 'survey', array['electricity_bill'],
               '2026-01-01'::date, ${by}::uuid, 'no_consent', now(), now(), 'replaced'
          from document_intakes i where i.project_id in (select id from plan)
        on conflict do nothing`;
      await tx`update document_intakes i set created_at = now() - make_interval(mins => p.g::int),
                 sensitive = p.g % 4 = 0, review_reason = 'trial'
          from plan p where p.id = i.project_id`;
      // Thirty crews of three in each company, each on forty visits, and two months of time away.
      await tx`delete from crew_members where crew_id in (select id from crews where name like 'PBX crew %')`;
      await tx`delete from schedule_slots where crew_id in (select id from crews where name like 'PBX crew %')`;
      await tx`delete from crews where name like 'PBX crew %'`;
      await tx`delete from unavailability where note = 'PBX away'`;
      await tx`create temp table people on commit drop as
        select id, right(display_name, 3)::int as n from principals where display_name like 'PBX person %'`;
      await tx`insert into crews (id, entity_id, name, lead_id, created_by)
        select app.uuid_v7(), e.id, 'PBX crew ' || g, (select id from people where n = 1 + g), ${by}::uuid
          from entities e, generate_series(1, 30) g`;
      await tx`insert into crew_members (id, entity_id, crew_id, person_id, created_by)
        select app.uuid_v7(), c.entity_id, c.id, w.id, ${by}::uuid
          from crews c cross join generate_series(0, 2) k
          join people w on w.n = 1 + (substr(c.name, 10)::int * 3 + k * 7 + c.entity_id * 11) % 200
         where c.name like 'PBX crew %' on conflict do nothing`;
      await tx`insert into schedule_slots (id, entity_id, project_id, subsidy_stage, crew_id, starts_at, ends_at,
          state, proposed_by, created_by)
        select app.uuid_v7(), c.entity_id,
               (select p.id from plan p where p.entity_id = c.entity_id and p.flow = 'surya_ghar' limit 1),
               'survey', c.id, v.at, v.at + interval '3 hours', 'proposed', ${by}::uuid, ${by}::uuid
          from crews c cross join generate_series(-20, 19) d
          cross join lateral (select date_trunc('hour', now()) + make_interval(days => d) as at) v
         where c.name like 'PBX crew %'`;
      await tx`insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind, note, created_by)
        select app.uuid_v7(), 1 + w.n % 4, w.id, v.at, v.at + interval '1 day', 'other', 'PBX away', ${by}::uuid
          from people w cross join generate_series(-30, 30, 10) d
          cross join lateral (select date_trunc('day', now()) + make_interval(days => d) as at) v`;
    }),
  );
}

const TABLES = [
  'crews',
  'crew_members',
  'document_intakes',
  'document_requests',
  'project_milestones',
  'projects',
  'qc_inspections',
  'schedule_slots',
  'subsidy_applications',
  'subsidy_gates',
  'unavailability',
];

/** The plan of the third run on each pool: whole with `--plans`, else its time and its buffers. */
async function explain(label: string, who: Principal, query: (ctx: Ctx) => SQL | Promise<SQL>) {
  for (const pool of SWEEP_POOLS) {
    await asPrincipalOn(who, pool, async (ctx) => {
      const q = await query(ctx);
      let lines: string[] = [];
      for (let run = 0; run < 3; run += 1) {
        const rows = (await ctx.tx.execute(
          sql`explain (analyze, buffers, costs off) ${q}`,
        )) as unknown as Record<string, string>[];
        lines = rows.map((r) => String(Object.values(r)[0]));
      }
      const shown =
        VERBOSE && pool === 'app_user'
          ? lines
          : lines.filter((l) => /^(Planning Time|Execution Time)|^\S.*actual/.test(l));
      process.stdout.write(`\n=== ${label}, ${pool} ===\n${shown.join('\n')}\n`);
    });
  }
}

/** The whole read as a page runs it, the third run, on each pool. */
async function time(label: string, who: Principal, read: (ctx: Ctx) => Promise<unknown>) {
  const taken: string[] = [];
  for (const pool of SWEEP_POOLS as readonly Pool[]) {
    await asPrincipalOn(who, pool, async (ctx) => {
      let ms = 0;
      for (let run = 0; run < 3; run += 1) {
        const start = performance.now();
        await read(ctx);
        ms = performance.now() - start;
      }
      taken.push(`${pool} ${ms.toFixed(1)} ms`);
    });
  }
  process.stdout.write(`whole read, ${label}: ${taken.join(', ')}\n`);
}

async function main(): Promise<void> {
  await prepareDatabase();
  const [assigned] = await asMigrator(
    (m) => m<{ id: string }[]>`
      select a.person_id::text as id from project_assignments a join projects p on p.id = a.project_id
        join principals w on w.id = a.person_id
       where p.project_no like ${PREFIX} and p.entity_id = 1 and w.display_name not like 'PBX person %'
       limit 1`,
  );
  if (!assigned) throw new Error('run project-board-explain.ts --keep first');
  const manager = await createTestPrincipal('project_manager', [1]);
  const two = { ...manager, entityIds: [1, 2] };
  const engineer = await createTestPrincipal('field_engineer', [1], { id: assigned.id });
  const executive = await createTestPrincipal('executive', [...ALL_ENTITY_IDS]);
  await topUp(manager.id);
  await asMigrator(async (m) => {
    for (const table of TABLES) await m.unsafe(`vacuum analyze ${table}`);
    for (const table of TABLES) {
      const [row] = await m<{ n: number }[]>`select count(*)::int as n from ${m(table)}`;
      process.stdout.write(`${table} ${String(row?.n)}, `);
    }
  });
  const [sample] = await asMigrator(
    (m) => m<{ paper: string; village: string; no: string }[]>`
      select i.id::text as paper, s.village, p.project_no as no from document_intakes i
        join projects p on p.id = i.project_id join customer_sites s on s.id = p.site_id
       where p.project_no like ${PREFIX} and p.entity_id = 1 and i.state = 'masked' and not i.sensitive
       order by i.created_at limit 1`,
  );
  const [busy] = await asMigrator(
    (m) => m<
      { visit: string; project: string; crew: string; step: string | null; stage: string | null }[]
    >`
      select s.id::text as visit, s.project_id::text as project, s.crew_id::text as crew,
             s.milestone_id::text as step, s.subsidy_stage as stage
        from schedule_slots s join crews c on c.id = s.crew_id
       where c.name = 'PBX crew 7' and s.entity_id = 1 and s.starts_at > now() order by s.starts_at limit 1`,
  );
  if (!sample || !busy) throw new Error('no paper or no visit');
  const today = istDay(new Date());

  for (const [label, who] of [
    ['an Executive, four companies', executive],
    ['a Project Manager, two companies', two],
    ['a Project Manager, one company', manager],
    ['a Field Engineer', engineer],
  ] as const) {
    for (const side of ['todo', 'waiting'] as const) {
      await explain(`the queue, ${side}, ${label}`, who, async (ctx) =>
        approvalsQueueQuery(await approvalsReader(ctx, undefined), { side, limit: 50 }),
      );
    }
  }
  await explain('the queue, searched by village', executive, async (ctx) =>
    approvalsQueueQuery(await approvalsReader(ctx, undefined), {
      side: 'todo',
      q: sample.village,
      limit: 50,
    }),
  );
  await explain('the queue, checks alone', executive, async (ctx) =>
    approvalsQueueQuery(await approvalsReader(ctx, undefined), {
      side: 'todo',
      group: 'check',
      limit: 50,
    }),
  );
  await explain('a paper beside its form', executive, async (ctx) =>
    paperToCheckQuery(await approvalsReader(ctx, undefined), {
      entityId: 1,
      intakeId: sample.paper,
    }),
  );
  await explain('what waits, four companies', executive, () => scheduleCountsQuery(ALL_ENTITY_IDS));
  await explain('what waits, two companies', two, () => scheduleCountsQuery([1, 2]));
  await explain('Waiting for a visit, one company', manager, () => scheduleQueueQuery(1));
  for (const [how, q] of [
    ['a village', sample.village],
    ['its number', sample.no],
  ] as const) {
    await explain(`whom to visit, by ${how}`, manager, () => visitProjectsQuery(1, q));
  }
  await explain(
    'leave under way',
    manager,
    () => sql`select * from app.leave_under_way(1::smallint)`,
  );
  await explain('one visit', manager, (ctx) => oneVisitQuery(ctx, 1, busy.visit).getSQL());
  await explain('the crews’ next visits', manager, async (ctx) =>
    crewNextVisitsQuery(
      ctx,
      1,
      (await listCrews(ctx, { entityId: 1 })).crews.map((c) => c.id),
    ).getSQL(),
  );

  process.stdout.write('\n');
  await time('the queue, an Executive over four companies', executive, (ctx) =>
    readApprovalsQueue(ctx, {}),
  );
  await time('the queue, a Project Manager over two', two, (ctx) => readApprovalsQueue(ctx, {}));
  await time('the queue, a Field Engineer', engineer, (ctx) => readApprovalsQueue(ctx, {}));
  await time('a paper beside its form', executive, (ctx) =>
    readPaperToCheck(ctx, { entityId: 1, intakeId: sample.paper }),
  );
  await time('the schedule’s counts, four companies', executive, (ctx) => scheduleCounts(ctx));
  await time('Waiting for a visit', manager, (ctx) => scheduleQueue(ctx, { entityId: 1 }));
  await time('whom to visit, by a village', manager, (ctx) =>
    findVisitProjects(ctx, { entityId: 1, q: sample.village }),
  );
  await time('one visit of a crew, clashing', manager, (ctx) =>
    scheduleVisit(ctx, { entityId: 1, slotId: busy.visit }),
  );
  await time('free times for a visit being moved', manager, (ctx) =>
    suggestScheduleSlots(ctx, {
      entityId: 1,
      projectId: busy.project,
      slotId: busy.visit,
      firstDay: addDays(today, 1),
      days: 7,
      durationMin: 60,
    }),
  );
  await time('the crews', manager, (ctx) => listCrews(ctx, { entityId: 1 }));
  await time('Time away', manager, (ctx) => listUnavailability(ctx, { entityId: 1 }));
  await time('the board of the day', manager, (ctx) =>
    scheduleBoard(ctx, { entityId: 1, firstDay: today, days: 1 }),
  );
  await time('the board of the week', manager, (ctx) =>
    scheduleBoard(ctx, { entityId: 1, firstDay: today, days: 7 }),
  );
  await time('the visits of a step, before its booking', manager, (ctx) =>
    visitsOfStep(ctx, {
      entityId: 1,
      projectId: busy.project,
      milestoneId: busy.step,
      subsidyStage: busy.stage,
    }),
  );
  await time('whether the customer hears of a booking', manager, (ctx) =>
    visitBookedCheck(ctx, { entityId: 1, projectId: busy.project }),
  );
  await closeDb();
}

await main();
