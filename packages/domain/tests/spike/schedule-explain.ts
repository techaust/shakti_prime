// Scheduling board plans (J5, docs/03-roadmap-appendix/phase4.md §7.2, the brief's 30 engineers
// × 7 days × 6 visits): `pnpm --filter @shakti/domain exec tsx tests/spike/schedule-explain.ts`.
// Fills the local database with 30 made-up Field Engineers of company 1, 400 made-up projects of
// company 1 (numbers under `SCX/`) with five steps and a site each, and 26 weeks of visits: each
// engineer six one-hour visits a day, every day (32,760 visits), plus 5,000 visits of company 2,
// 400 made-up PM Surya Ghar projects of company 1 across the flow's stages, half with a visit for
// their stage, and some time away; then prints `EXPLAIN (ANALYZE, BUFFERS)` under the policies, as a Project
// Manager, of the board's visits for the week of 02-03-2099 and for one day, of the steps waiting
// for a visit, of the visits of the project with the most, of those its end cancels, of whether a
// step has a visit, and of the busy times the conflict check reads (`app.schedule_busy()`'s body, as
// its owner runs it), and times the whole board read. Then, with each engineer on the staff
// and two of three having asked for leave or been given it (docs/runs/phase7/fu-booked-and-away.md),
// the visits whose person cannot come, those in a leave, after a last day and of a role: the bodies
// of their functions as their owner runs them, and each read timed. Removes what it made at the end. Local
// database only (prepareDatabase refuses any other host). Not part of CI.
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  prepareDatabase,
  tierId,
} from '@shakti/db/testing';
import type { Principal } from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { count, desc, eq, sql, type SQL } from 'drizzle-orm';
import {
  boardSlotsQuery,
  listVisitsWithoutPerson,
  scheduleBoard,
  scheduleQueueQuery,
} from '../../src/queries/projects/schedule-board';
import { projectVisitsQuery, visitsToComeQuery } from '../../src/queries/projects/project-visits';
import { readRoleChange } from '../../src/queries/admin/role-change';
import { readLastDayVisits, readLeaveVisits } from '../../src/queries/projects/visits-in-the-way';
import { istMidnight } from '../../src/projects/schedule';

const PREFIX = 'SCX/';
const PROJECTS = 400;
const ENGINEERS = 30;
const WEEKS = 26;
const FIRST_MONDAY = '2099-01-05';
const WEEK = '2099-03-02';
const DAY_MS = 86_400_000;

function print(label: string, rows: Record<string, string>[]): void {
  process.stdout.write(`\n=== ${label} ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}\n`);
}

async function seed(manager: string, engineers: readonly string[]): Promise<void> {
  await remove();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const account = (
        await tx<{ id: string }[]>`
        insert into accounts (id, type, name, created_by)
        values (app.uuid_v7(), 'farm', 'Schedule plan customer', ${manager}) returning id`
      )[0]?.id;
      if (account === undefined) throw new Error('no plan customer');
      for (const entity of [1, 2]) {
        await tx`
          insert into customer_sites (id, account_id, type, village, lat, lng, created_by)
          select app.uuid_v7(), ${account}, 'borewell', ${PREFIX} || ${entity} || '/' || g,
                 26 + (g % 100) / 100.0, 75 + (g / 100) / 10.0, ${manager}
            from generate_series(1, ${PROJECTS}::int) g`;
        await tx`
          insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                                    place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                                    tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
          select app.uuid_v7(), ${entity}, ${PREFIX} || 'SO/' || lpad(g::text, 6, '0'), '2098-99',
                 ${account}, 'farm', ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0,
                 now(), ${manager}, ${manager}
            from generate_series(1, ${PROJECTS}::int) g`;
        await tx`
          insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id, segment,
                                scheme, flow, state, hold_reason, created_by, updated_at)
          select app.uuid_v7(), so.entity_id, replace(so.so_no, 'SO/', 'PRJ/'), '2098-99', so.id, so.account_id,
                 (select s.id from customer_sites s where s.village = ${PREFIX} || ${entity} || '/' || so.g),
                 'farmer_pumps', 'none', 'standard',
                 case when so.g % 10 = 0 then 'on_hold' else 'active' end,
                 case when so.g % 10 = 0 then 'plan' end, ${manager},
                 now() - make_interval(mins => so.g::int)
            from (select so.*, row_number() over (order by so.so_no) as g
                    from sales_orders so where so.entity_id = ${entity} and so.so_no like ${`${PREFIX}%`}) so`;
      }
      await tx`
        insert into project_milestones (id, entity_id, project_id, position, key, state, done_at, done_by)
        select app.uuid_v7(), p.entity_id, p.id, s.pos, s.key,
               case when s.pos <= (abs(hashtext(p.id::text)) % 3) then 'done' else 'open' end,
               case when s.pos <= (abs(hashtext(p.id::text)) % 3) then now() end,
               case when s.pos <= (abs(hashtext(p.id::text)) % 3) then ${manager}::uuid end
          from projects p
          cross join (values (1, 'survey'), (2, 'dispatch'), (3, 'install'), (4, 'commission'), (5, 'handover'))
                as s(pos, key)
         where p.project_no like ${`${PREFIX}%`}`;
      // Company 1: each engineer six one-hour visits a day, 09:30 to 17:30 IST, for 26 weeks, each
      // to a project of company 1 in turn.
      await tx`
        with eng as (select e, row_number() over () as n from unnest(${`{${engineers.join(',')}}`}::uuid[]) e),
             proj as (select p.id, m.id as step, row_number() over (order by p.id) - 1 as n
                        from projects p
                        join project_milestones m on m.project_id = p.id and m.position = 3
                       where p.entity_id = 1 and p.project_no like ${`${PREFIX}%`})
        insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at, ends_at,
                                    travel_min, state, confirmed_at, confirmed_by, proposed_by, created_by)
        select app.uuid_v7(), 1, proj.id, proj.step, eng.e, t.starts_at, t.starts_at + interval '1 hour',
               20, 'confirmed', now(), ${manager}, ${manager}, ${manager}
          from eng
          cross join generate_series(0, ${WEEKS * 7 - 1}::int) d
          cross join generate_series(0, 5) v
          cross join lateral (select (${FIRST_MONDAY}::date + d)::timestamp at time zone 'Asia/Kolkata'
                                     + interval '9 hours 30 minutes' + v * interval '80 minutes' as starts_at) t
          join proj on proj.n = ((eng.n * 7 + d * 6 + v) % ${PROJECTS})`;
      await tx`
        with proj as (select p.id, m.id as step, row_number() over (order by p.id) - 1 as n
                        from projects p
                        join project_milestones m on m.project_id = p.id and m.position = 3
                       where p.entity_id = 2 and p.project_no like ${`${PREFIX}%`})
        insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at, ends_at,
                                    state, proposed_by, created_by)
        select app.uuid_v7(), 2, proj.id, proj.step, ${manager}::uuid,
               ${FIRST_MONDAY}::date + (g % 180) * interval '1 day' + interval '5 hours',
               ${FIRST_MONDAY}::date + (g % 180) * interval '1 day' + interval '6 hours',
               'proposed', ${manager}, ${manager}
          from generate_series(1, 5000) g
          join proj on proj.n = g % ${PROJECTS}`;
      // Company 1: PM Surya Ghar projects, one stage after another; every second one that is at a
      // stage with work at the site has its visit.
      await tx`
        insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                                  place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                                  tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
        select app.uuid_v7(), 1, ${PREFIX} || 'SG/SO/' || lpad(g::text, 6, '0'), '2098-99',
               ${account}, 'farm', ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0,
               now(), ${manager}, ${manager}
          from generate_series(1, ${PROJECTS}::int) g`;
      await tx`
        insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                              scheme, flow, state, created_by)
        select app.uuid_v7(), 1, replace(so.so_no, 'SO/', 'PRJ/'), '2098-99', so.id, so.account_id,
               'residential_rooftop', 'pm_surya_ghar', 'surya_ghar', 'active', ${manager}
          from sales_orders so where so.so_no like ${`${PREFIX}SG/%`}`;
      await tx`
        insert into subsidy_applications (id, entity_id, project_id, state, state_changed_at, created_by)
        select app.uuid_v7(), 1, p.id,
               (array['survey', 'load_enhancement', 'portal_registration', 'feasibility', 'agreement',
                      'material', 'installation', 'qc', 'net_metering', 'dbt_tracking'])[1 + p.n % 10],
               now() - make_interval(mins => p.n::int), ${manager}
          from (select id, row_number() over (order by project_no) as n from projects
                 where project_no like ${`${PREFIX}SG/%`}) p`;
      await tx`
        insert into schedule_slots (id, entity_id, project_id, subsidy_stage, engineer_id, starts_at, ends_at,
                                    state, proposed_by, created_by)
        select app.uuid_v7(), 1, a.project_id, a.state, ${manager}::uuid,
               '2099-12-01T05:00:00Z', '2099-12-01T06:00:00Z', 'proposed', ${manager}, ${manager}
          from (select *, row_number() over (order by project_id) as n from subsidy_applications
                 where state in ('survey', 'installation', 'qc', 'net_metering')
                   and project_id in (select id from projects where project_no like ${`${PREFIX}SG/%`})) a
         where a.n % 2 = 0`;
      await tx`
        insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind, note, created_by)
        select app.uuid_v7(), 1, e, ${FIRST_MONDAY}::date + (n * 5) * interval '1 day',
               ${FIRST_MONDAY}::date + (n * 5 + 2) * interval '1 day', 'leave', ${PREFIX}, ${manager}
          from unnest(${`{${engineers.join(',')}}`}::uuid[]) with ordinality as x(e, n)`;
    }),
  );
  await asMigrator(async (m) => {
    for (const table of [
      'schedule_slots',
      'unavailability',
      'projects',
      'project_milestones',
      'subsidy_applications',
    ]) {
      await m.unsafe(`analyze ${table}`);
    }
  });
}

async function remove(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const projects = tx`select id from projects where project_no like ${`${PREFIX}%`}`;
      await tx`delete from schedule_slots where project_id in (${projects})`;
      await tx`delete from subsidy_applications where project_id in (${projects})`;
      await tx`delete from unavailability where note = ${PREFIX}`;
      const staff = tx`select id from employees where name like 'Schedule plan engineer %'`;
      await tx`delete from leave_requests where employee_id in (${staff})`;
      await tx`delete from employees where id in (${staff})`;
      await tx`delete from leave_types where name = ${`${PREFIX}leave`}`;
      await tx`delete from project_assignments where project_id in (${projects})`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from projects where project_no like ${`${PREFIX}%`}`;
      await tx`delete from sales_orders where so_no like ${`${PREFIX}%`}`;
      await tx`delete from customer_sites where village like ${`${PREFIX}%`}`;
      await tx`delete from accounts where name = 'Schedule plan customer'`;
    }),
  );
}

async function main(): Promise<void> {
  await prepareDatabase();
  const manager = await createTestPrincipal('project_manager', [1]);
  const engineers: string[] = [];
  for (let i = 0; i < ENGINEERS; i += 1) {
    const user = await createTestUser([{ entityId: 1, roleKey: 'field_engineer' }], {
      name: `Schedule plan engineer ${String(i + 1).padStart(2, '0')}`,
    });
    engineers.push(user.id);
  }
  await seed(manager.id, engineers);
  const [counts] = await asMigrator(
    (m) => m<{ slots: number; week: number; projects: number; away: number }[]>`
      select (select count(*)::int from schedule_slots) as slots,
             (select count(*)::int from schedule_slots
               where entity_id = 1 and starts_at >= ${istMidnight(WEEK)}
                 and starts_at < ${new Date(istMidnight(WEEK).getTime() + 7 * DAY_MS)}) as week,
             (select count(*)::int from projects) as projects,
             (select count(*)::int from unavailability) as away`,
  );
  process.stdout.write(`\nrows: ${JSON.stringify(counts)}\n`);
  const from = istMidnight(WEEK);
  const explainAs = async (label: string, query: SQL | { getSQL(): SQL }) => {
    await asPrincipal(manager, async ({ tx }) => {
      const rows = (await tx.execute(
        sql`explain (analyze, buffers, costs off) ${query}`,
      )) as unknown as Record<string, string>[];
      print(label, rows);
    });
  };
  await asPrincipal(manager, async (ctx) => {
    const week = boardSlotsQuery(ctx, 1, from, new Date(from.getTime() + 7 * DAY_MS));
    const rows = (await ctx.tx.execute(
      sql`explain (analyze, buffers, costs off) ${week}`,
    )) as unknown as Record<string, string>[];
    print("Project Manager, the board's visits of a week (30 engineers × 7 days × 6)", rows);
    const day = boardSlotsQuery(ctx, 1, from, new Date(from.getTime() + DAY_MS));
    const dayRows = (await ctx.tx.execute(
      sql`explain (analyze, buffers, costs off) ${day}`,
    )) as unknown as Record<string, string>[];
    print("Project Manager, the board's visits of a day", dayRows);
    const [busiest] = await ctx.tx
      .select({ projectId: schema.scheduleSlots.projectId })
      .from(schema.scheduleSlots)
      .where(eq(schema.scheduleSlots.entityId, 1))
      .groupBy(schema.scheduleSlots.projectId)
      .orderBy(desc(count()))
      .limit(1);
    const own = projectVisitsQuery(ctx, 1, busiest?.projectId ?? '');
    const ownRows = (await ctx.tx.execute(
      sql`explain (analyze, buffers, costs off) ${own}`,
    )) as unknown as Record<string, string>[];
    print("Project Manager, one project's visits, for its page", ownRows);
    const toCome = (await ctx.tx.execute(
      sql`explain (analyze, buffers, costs off) ${visitsToComeQuery(ctx, 1, busiest?.projectId ?? '')}`,
    )) as unknown as Record<string, string>[];
    print("Project Manager, how many visits a project's end cancels, for its question", toCome);
  });
  await explainAs('Project Manager, the steps waiting for a visit', scheduleQueueQuery(1));
  // app.schedule_busy()'s body as its owner runs it (a definer), for the board's 30 engineers over
  // the week and a day each side.
  const people = `{${engineers.join(',')}}`;
  const busyFrom = new Date(from.getTime() - DAY_MS).toISOString();
  const busyTo = new Date(from.getTime() + 8 * DAY_MS).toISOString();
  const busy = await asMigrator((m) =>
    m.unsafe(
      `explain (analyze, buffers, costs off)
       with people as (
         select distinct x.id from unnest($1::uuid[]) as x(id)
          where exists (select 1 from public.user_entity_roles r
                         where r.user_id = x.id and r.entity_id = any ('{1}'::int[]))
       ), slots as (
         select pp.id as person, s.id, s.entity_id, s.starts_at, s.ends_at, s.project_id
           from people pp join public.schedule_slots s on s.engineer_id = pp.id
          where s.engineer_id is not null and s.state <> 'cancelled'
            and s.starts_at >= $2::timestamptz - interval '12 hours' and s.starts_at < $3::timestamptz
            and s.ends_at > $2::timestamptz
         union all
         select pp.id, s.id, s.entity_id, s.starts_at, s.ends_at, s.project_id
           from people pp
           join public.crew_members cm on cm.person_id = pp.id
           join public.schedule_slots s on s.crew_id = cm.crew_id
          where s.crew_id is not null and s.state <> 'cancelled'
            and s.starts_at >= $2::timestamptz - interval '12 hours' and s.starts_at < $3::timestamptz
            and s.ends_at > $2::timestamptz
       )
       select sl.person, 'slot', sl.id, sl.entity_id, sl.starts_at, sl.ends_at, cs.lat, cs.lng, null::text
         from slots sl join public.projects p on p.id = sl.project_id
         left join public.customer_sites cs on cs.id = p.site_id
       union all
       select pp.id, 'away', u.id, u.entity_id, u.starts_at, u.ends_at, null, null, u.kind
         from people pp join public.unavailability u on u.person_id = pp.id
        where u.starts_at >= $2::timestamptz - interval '90 days' and u.starts_at < $3::timestamptz
          and u.ends_at > $2::timestamptz`,
      [people, busyFrom, busyTo],
    ),
  );
  print("app.schedule_busy() for the board's 30 engineers over 9 days", busy as never);
  // app.cancel_visits_of_ended_project()'s look-up as its owner runs it: the visits still to come of
  // the project with the most.
  const [most] = await asMigrator(
    (m) => m<{ id: string; visits: number }[]>`
      select project_id::text as id, count(*)::int as visits from schedule_slots
       where entity_id = 1 group by project_id order by count(*) desc limit 1`,
  );
  const due = await asMigrator((m) =>
    m.unsafe(
      `explain (analyze, buffers, costs off)
       select s.id, s.state, s.starts_at, s.confirmed_at, s.confirmed_by
         from public.schedule_slots s
        where s.project_id = $1::uuid and s.entity_id = 1
          and s.state in ('proposed', 'confirmed') and s.starts_at > now()`,
      [most?.id ?? ''],
    ),
  );
  print(
    `app.cancel_visits_of_ended_project()'s visits, a project with ${String(most?.visits)}`,
    due as never,
  );
  // An agent's proposal: whether the step has a visit (`stepHasVisit()`).
  const [step] = await asMigrator(
    (m) => m<{ project_id: string; milestone_id: string }[]>`
      select project_id::text as project_id, milestone_id::text as milestone_id from schedule_slots
       where project_id = ${most?.id ?? null} and milestone_id is not null limit 1`,
  );
  await explainAs(
    'Project Manager, whether a step has a visit',
    sql`select id from schedule_slots
         where entity_id = 1 and project_id = ${step?.project_id ?? null}::uuid
           and milestone_id = ${step?.milestone_id ?? null}::uuid and state <> 'cancelled' limit 1`,
  );
  // The whole board read, as the screen asks for it: visits, rows, busy times, conflicts.
  for (const run of [1, 2, 3]) {
    await asPrincipal(manager, async (ctx) => {
      const started = performance.now();
      const board = await scheduleBoard(ctx, { entityId: 1, firstDay: WEEK, days: 7 });
      const ms = Math.round(performance.now() - started);
      process.stdout.write(
        `\nscheduleBoard() run ${String(run)}: ${String(board.rows.length)} rows, ${String(board.slots.length)} visits, ${String(board.away.length)} times away, ${String(ms)} ms\n`,
      );
    });
  }
  await whoCannotCome(manager, engineers);
  await remove();
  await closeDb();
}

/** The body of a function of `app`, with its parameters written in, as its owner runs it. */
async function planOf(name: string, values: Record<string, string>): Promise<void> {
  const rows = await asMigrator(async (m) => {
    const [found] = await m<{ body: string }[]>`
      select prosrc as body from pg_proc where oid = ${`app.${name}`}::regproc`;
    let body = found?.body ?? '';
    for (const [parameter, value] of Object.entries(values)) {
      body = body.replaceAll(new RegExp(`\\b${parameter}\\b`, 'g'), value);
    }
    return m.unsafe(`explain (analyze, buffers, costs off) ${body}`);
  });
  print(`app.${name}()`, rows as never);
}

/** The reads of docs/runs/phase7/fu-booked-and-away.md on the same visits. */
async function whoCannotCome(manager: Principal, engineers: readonly string[]): Promise<void> {
  const [leaveId, employeeId] = await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      // Each engineer is on the projects of their visits, so that only leave takes one away.
      await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
               select app.uuid_v7(), 1, x.project_id, x.engineer_id, ${manager.id}
                 from (select distinct s.project_id, s.engineer_id from schedule_slots s
                         join projects p on p.id = s.project_id
                        where p.project_no like ${`${PREFIX}PRJ/%`} and s.entity_id = 1) x`;
      const [type] = await tx<{ id: string }[]>`
        insert into leave_types (id, entity_id, name, days_per_year, carries_forward, is_paid, created_by)
        values (app.uuid_v7(), 1, ${`${PREFIX}leave`}, 12, false, true, ${manager.id}) returning id`;
      await tx`insert into employees (id, entity_id, user_id, name, joined_on, created_by)
               select app.uuid_v7(), 1, u.id, u.name, '2024-04-01', ${manager.id}
                 from users u where u.id = any (${[...engineers]})`;
      // Twenty spells of leave each over the year: a third asked for, a third approved, a third none.
      await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date, to_date,
                 days, state, note, requested_by, decided_by, decided_at)
               select app.uuid_v7(), 1, e.id, ${type?.id ?? ''}, d, d + 1, 2,
                      (array['requested', 'approved', 'rejected'])[1 + g % 3], ${PREFIX}, e.user_id,
                      case when g % 3 = 0 then null else ${manager.id}::uuid end,
                      case when g % 3 = 0 then null else now() end
                 from employees e
                 cross join generate_series(0, 19) g
                 cross join lateral (select ${FIRST_MONDAY}::date + g * 17 as d) x
                where e.name like 'Schedule plan engineer %'`;
      const [one] = await tx<{ id: string; employee_id: string }[]>`
        select id::text, employee_id::text from leave_requests
         where note = ${PREFIX} and state = 'requested' order by from_date limit 1`;
      return [one?.id ?? '', one?.employee_id ?? ''] as const;
    }),
  );
  await asMigrator(async (m) => {
    for (const table of ['employees', 'leave_requests', 'project_assignments']) {
      await m.unsafe(`analyze ${table}`);
    }
  });
  const everybody = `'{${engineers.join(',')}}'::uuid[]`;
  const week = [`'${WEEK}'::timestamptz`, `'${WEEK}'::timestamptz + interval '7 days'`] as const;
  await planOf('who_cannot_come', {
    p_entity: '1::smallint',
    p_people: everybody,
    p_from: week[0],
    p_to: week[1],
  });
  await planOf('visits_without_their_person', { p_entity: '1::smallint', p_person: 'null::uuid' });
  await planOf('visits_to_come_of', {
    p_person: `'${engineers[0] ?? ''}'::uuid`,
    p_from: week[0],
    p_to: week[1],
    p_entities: 'null::smallint[]',
  });
  const executive = await createTestPrincipal('executive', [1]);
  const timed = async (label: string, run: (ctx: RequestContext) => Promise<unknown>) => {
    for (const round of [1, 2, 3]) {
      await asPrincipal(executive, async (ctx) => {
        const started = performance.now();
        const answer = JSON.stringify(await run(ctx));
        const ms = Math.round(performance.now() - started);
        process.stdout.write(
          `\n${label} run ${String(round)}: ${String(ms)} ms, ${answer.slice(-60)}\n`,
        );
      });
    }
  };
  await timed('listVisitsWithoutPerson()', (ctx) => listVisitsWithoutPerson(ctx, { entityId: 1 }));
  await timed('readLeaveVisits()', (ctx) => readLeaveVisits(ctx, { id: leaveId }));
  await timed('readLastDayVisits()', (ctx) =>
    readLastDayVisits(ctx, { id: employeeId, leftOn: FIRST_MONDAY }),
  );
  await timed('readRoleChange()', (ctx) =>
    readRoleChange(ctx, {
      userId: engineers[0],
      entityRoles: [{ entityId: 1, roleKey: 'accounts' }],
    }),
  );
}

await main();
