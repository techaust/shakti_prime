// My work and people's reads at volume (docs/runs/phase7/vs-people.md, reads 11 to 17):
// `pnpm --filter @shakti/domain exec tsx tests/spike/people-explain.ts [plans.txt]`.
// Fills the local database with 2,000 made-up people (names under `EHP `), 500 in each company, a
// team lead for every ten, and two years of theirs: 1991 and 1992, two check-ins each working day
// (about 2,5 million; 2 % marked for review, all decided but the last month's), a correction asked
// for by one in four, eight spells of leave a year each, and 24 closed months of incentives of
// three lines a person, the last month's on real orders. Then it runs each read itself, as the
// roles that read most and least, times it, and explains every statement it sent with
// `EXPLAIN (ANALYZE, BUFFERS)` under the caller's own policies: a line for each read, one for each
// statement, and the whole plans to the file named. Removes what it made at the end. Local database
// only (prepareDatabase refuses any other host). Not part of CI. Rows are written with the foreign
// keys' triggers off (`session_replication_role = replica`), so no photo is made for each check-in.
import type { Principal, RoleKey } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  prepareDatabase,
  principalFor,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import { appendFileSync, writeFileSync } from 'node:fs';
import { readAttendanceDayCounts, readTeamAttendanceDay } from '../../src/queries/hr/attendance';
import {
  listAttendanceToDecide,
  readAttendanceDecision,
} from '../../src/queries/hr/attendance-to-decide';
import { getLeaveScreen } from '../../src/queries/hr/hr';
import {
  listIncentivePayees,
  readIncentiveMonthSummary,
  readOwnIncentiveLines,
} from '../../src/queries/hr/incentives';
import { readLeaveAway, readLeavePreview } from '../../src/queries/hr/leave-reads';
import { checkSalarySheetMonth } from '../../src/queries/hr/salary-sheets';
import { listStaff, readPersonFigures } from '../../src/queries/hr/staff';

const PEOPLE = 2_000;
const NAME = 'EHP ';
const E = 1;
const NOW = new Date('1992-12-16T06:00:00Z');
const TODAY = '1992-12-16';
const MONTH = '1992-11';
const RUNS = 5;
const PLANS = process.argv[2];

const say = (line: string) => process.stdout.write(`${line}\n`);

interface Sent {
  sql: string;
  params: unknown[];
}

/** Notes every statement sent in the transaction, which drizzle prepares in one place. */
function listen(ctx: RequestContext): Sent[] {
  const sent: Sent[] = [];
  const session = (ctx.tx as unknown as { session: { prepareQuery: (...a: unknown[]) => unknown } })
    .session;
  const prepare = session.prepareQuery.bind(session);
  session.prepareQuery = (...args: unknown[]) => {
    sent.push(args[0] as Sent);
    return prepare(...args);
  };
  return sent;
}

/** A noted statement again, its parameters in place. */
function again(s: Sent): SQL {
  const parts = s.sql.split(/\$(\d+)/);
  return sql.join(
    parts.map((part, i) => (i % 2 === 0 ? sql.raw(part) : sql`${s.params[Number(part) - 1]}`)),
    sql``,
  );
}

async function measure(
  label: string,
  who: Principal,
  read: (ctx: RequestContext) => Promise<unknown>,
): Promise<void> {
  const times: number[] = [];
  let sent: Sent[] = [];
  let size = 0;
  for (let i = 0; i < RUNS; i += 1) {
    await asPrincipal(who, async (ctx) => {
      const noted = listen(ctx);
      const from = performance.now();
      const answer = await read(ctx);
      times.push(performance.now() - from);
      sent = noted;
      size = JSON.stringify(answer).length;
    });
  }
  times.sort((a, b) => a - b);
  say(
    `\n${label}: ${(times[Math.floor(RUNS / 2)] ?? 0).toFixed(1)} ms (first or slowest ${(times.at(-1) ?? 0).toFixed(1)}), ${String(sent.length)} statements, ${String(size)} characters answered`,
  );
  await asPrincipal(who, async (ctx) => {
    for (const s of sent) {
      const rows = (await ctx.tx.execute(
        sql`explain (analyze, buffers, costs off) ${again(s)}`,
      )) as unknown as Record<string, string>[];
      const plan = rows.map((r) => Object.values(r)[0] ?? '');
      const ms = plan.find((l) => l.startsWith('Execution Time'))?.split(': ')[1] ?? '?';
      const buffers = plan.find((l) => l.includes('Buffers:'))?.trim() ?? '';
      const scans = [...new Set(plan.flatMap((l) => l.match(/Seq Scan on \w+/g) ?? []))];
      say(
        `   ${ms} | ${buffers} | ${scans.join(', ')} | ${s.sql.replace(/\s+/g, ' ').trim().slice(0, 90)}`,
      );
      if (PLANS !== undefined) appendFileSync(PLANS, `\n=== ${label} ===\n${plan.join('\n')}\n`);
    }
  });
}

async function remove(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`create temp table ehp on commit drop as
                 select id, user_id from employees where name like ${`${NAME}%`}`;
      await tx`delete from attendance_event_reviews r using attendance_events e
                where r.event_id = e.id and e.occurred_at < '1993-01-02'
                  and e.employee_id in (select id from ehp)`;
      await tx`delete from attendance_events where employee_id in (select id from ehp)`;
      await tx`delete from regularisations where employee_id in (select id from ehp)`;
      await tx`delete from leave_balances where employee_id in (select id from ehp)`;
      await tx`delete from leave_requests where employee_id in (select id from ehp)`;
      await tx`delete from incentive_accruals where user_id in (select user_id from ehp)`;
      await tx`delete from incentive_closes where month between '1991-01-01' and '1992-12-01'`;
      await tx`delete from incentive_rules where effective_from = '1991-01-01'`;
      await tx`delete from sales_orders where fy = '1992-93' and so_no like 'EHP/%'`;
      await tx`delete from leave_types where name = ${`${NAME}leave`}`;
      await tx`delete from employees where id in (select id from ehp)`;
      await tx`delete from shifts where name = ${`${NAME}shift`}`;
      await tx`delete from users where email like 'ehp-%@shakti.test'`;
      await tx`delete from principals where display_name like ${`${NAME}%`}`;
    }),
  );
}

interface Ids {
  lead: string;
  person: string;
  employee: string;
  leaveType: string;
}

async function seed(by: string): Promise<Ids> {
  await remove();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into principals (id, kind, display_name)
               select app.uuid_v7(), 'user', ${NAME} || lpad(g::text, 4, '0')
                 from generate_series(0, ${PEOPLE - 1}::int) g`;
      await tx`insert into users (id, name, email)
               select id, display_name, 'ehp-' || right(display_name, 4) || '@shakti.test'
                 from principals where display_name like ${`${NAME}%`}`;
      await tx`insert into shifts (id, entity_id, name, start_time, end_time, lunch_min, grace_min,
                                   weekly_off_days, created_by)
               select app.uuid_v7(), e, ${`${NAME}shift`}, '09:30', '18:00', 30, 10, '{7}', ${by}
                 from generate_series(1, 4) e`;
      await tx`insert into leave_types (id, entity_id, name, days_per_year, carries_forward, is_paid,
                                        created_by)
               select app.uuid_v7(), e, ${`${NAME}leave`}, 24, false, true, ${by}
                 from generate_series(1, 4) e`;
      // Person n is in company n mod 4 + 1; one in forty has no shift.
      await tx`insert into employees (id, entity_id, user_id, name, joined_on, shift_id, created_by)
               select app.uuid_v7(), n % 4 + 1, u.id, u.name, '1990-01-01',
                      case when n % 160 >= 4 then s.id end, ${by}
                 from (select id, name, right(name, 4)::int as n from users
                        where email like 'ehp-%@shakti.test') u
                 join shifts s on s.name = ${`${NAME}shift`} and s.entity_id = n % 4 + 1`;
      // Of a company's 500, one in ten manages the nine after them.
      await tx`update employees e set manager_id = l.id from employees l
                where e.name like ${`${NAME}%`} and l.name like ${`${NAME}%`}
                  and l.entity_id = e.entity_id
                  and right(l.name, 4)::int = right(e.name, 4)::int - (right(e.name, 4)::int / 4 % 10) * 4
                  and right(e.name, 4)::int / 4 % 10 <> 0`;
      await tx`create temp table day on commit drop as
                 select d::date as d from generate_series(date '1991-01-01', date '1992-12-16', '1 day') d
                  where extract(isodow from d) <> 7`;
      await tx`insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat, lng,
                                              accuracy_m, distance_m, within_geofence, needs_review,
                                              selfie_file_id, created_by, created_at)
               select app.uuid_v7(), x.entity_id, x.id, x.type, x.at, 28.0229, 73.3119, 10,
                      case when x.h = 0 then 900 else 5 end, x.h <> 0, x.h = 0, app.uuid_v7(),
                      x.user_id, x.at
                 from (select e.id, e.entity_id, e.user_id, k.type,
                              (day.d + k.at + make_interval(mins => abs(hashtext(e.id::text || day.d)) % 25))
                                at time zone 'Asia/Kolkata' as at,
                              abs(hashtext(e.id::text || day.d || k.type)) % 50 as h
                         from employees e cross join day
                        cross join (values ('office_in', interval '9 hours 20 minutes'),
                                           ('office_out', interval '18 hours')) k(type, at)
                        where e.name like ${`${NAME}%`}) x`;
      await tx`insert into attendance_event_reviews (id, entity_id, event_id, decision, note, decided_by)
               select app.uuid_v7(), entity_id, id, 'accepted', null, ${by} from attendance_events
                where needs_review and occurred_at between '1991-01-01' and '1992-11-16'`;
      await tx`insert into regularisations (id, entity_id, employee_id, on_date, check_in_at, reason,
                                            requested_by)
               select app.uuid_v7(), entity_id, id, date '1992-11-16' + right(name, 4)::int % 28,
                      (date '1992-11-16' + right(name, 4)::int % 28 + time '09:30')
                        at time zone 'Asia/Kolkata', 'EHP forgot', user_id
                 from employees where name like ${`${NAME}%`} and right(name, 4)::int / 4 % 4 = 1`;
      // Eight spells of two days a year, the last still to come; a waiting one for each of a few.
      await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date, to_date,
                                           days, state, requested_by, decided_by, decided_at)
               select app.uuid_v7(), e.entity_id, e.id, t.id, x.d, x.d + 1, 2, 'approved', e.user_id, ${by},
                      now()
                 from employees e join leave_types t on t.name = ${`${NAME}leave`} and t.entity_id = e.entity_id
                cross join generate_series(0, 15) g
                cross join lateral (select date '1991-01-05' + g * 47 + abs(hashtext(e.id::text)) % 40 as d) x
                where e.name like ${`${NAME}%`}`;
      await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date, to_date,
                                           days, state, requested_by)
               select app.uuid_v7(), e.entity_id, e.id, t.id, date '1993-03-01' + right(e.name, 4)::int % 20,
                      date '1993-03-02' + right(e.name, 4)::int % 20, 2, 'requested', e.user_id
                 from employees e join leave_types t on t.name = ${`${NAME}leave`} and t.entity_id = e.entity_id
                where e.name like ${`${NAME}%`} and right(e.name, 4)::int / 4 % 5 = 1`;
      await tx`insert into leave_balances (id, entity_id, employee_id, leave_type_id, kind, days, reason,
                                           created_by)
               select app.uuid_v7(), e.entity_id, e.id, t.id, 'grant', 24, 'EHP grant', ${by}
                 from employees e join leave_types t on t.name = ${`${NAME}leave`} and t.entity_id = e.entity_id
                cross join generate_series(1, 2)
                where e.name like ${`${NAME}%`} and right(e.name, 4)::int / 4 % 30 <> 0`;
      await tx`insert into leave_balances (id, entity_id, employee_id, leave_type_id, kind, days,
                                           leave_request_id, created_by)
               select app.uuid_v7(), entity_id, employee_id, leave_type_id, 'use', -2, id, ${by}
                 from leave_requests where state = 'approved'
                  and employee_id in (select id from employees where name like ${`${NAME}%`})`;
      await tx`insert into incentive_rules (id, entity_id, role_key, metric, version, effective_from,
                                            mode, release_on, published_by)
               select app.uuid_v7(), e, 'tele_caller_lc', k.metric, 1 + coalesce((select max(version)
                        from incentive_rules r where r.entity_id = e and r.role_key = 'tele_caller_lc'
                         and r.metric = k.metric), 0), '1991-01-01', 'flat', k.release, ${by}
                 from generate_series(1, 4) e,
                      (values ('calls', 'month_confirmed'), ('orders', 'order_paid')) k(metric, release)`;
      await tx`create temp table month on commit drop as
                 select (date '1991-01-01' + make_interval(months => g))::date as m from generate_series(0, 23) g`;
      await tx`delete from month where m > '1992-11-01'`;
      await tx`insert into incentive_closes (id, entity_id, month, closed_by)
               select app.uuid_v7(), e, m, ${by} from generate_series(1, 4) e, month`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total, round_off,
                 grand_total, confirmed_at, confirmed_by, created_by)
               select app.uuid_v7(), e.entity_id, 'EHP/' || right(e.name, 4) || '/' || g, '1992-93',
                      gen_random_uuid(), 'dealer', gen_random_uuid(), '08', 'intra', 'confirmed', 1000, 0, 0,
                      0, 0, 0, 1000, '1992-11-10', e.user_id, e.user_id
                 from employees e cross join generate_series(1, 2) g where e.name like ${`${NAME}%`}`;
      await tx`insert into incentive_accruals (id, entity_id, seq, kind, state, outcome, user_id, rule_id,
                 month, metric, measure, sales_order_id, amount, created_by)
               select app.uuid_v7(), e.entity_id, 0, 'accrue', 'accrued', 'earned', e.user_id, r.id, month.m,
                      r.metric, 10, null, 100, ${by}
                 from employees e cross join month
                 join incentive_rules r on r.entity_id = e.entity_id and r.effective_from = '1991-01-01'
                  and r.metric = 'calls'
                where e.name like ${`${NAME}%`}`;
      await tx`insert into incentive_accruals (id, entity_id, seq, kind, state, outcome, user_id, rule_id,
                 month, metric, measure, sales_order_id, amount, created_by)
               select app.uuid_v7(), e.entity_id, 0, 'accrue', 'accrued', 'earned', e.user_id, r.id, month.m,
                      r.metric, 1, coalesce(o.id, gen_random_uuid()), 50, ${by}
                 from employees e cross join month cross join generate_series(1, 2) g
                 join incentive_rules r on r.entity_id = e.entity_id and r.effective_from = '1991-01-01'
                  and r.metric = 'orders'
                 left join sales_orders o on month.m = '1992-11-01'
                  and o.so_no = 'EHP/' || right(e.name, 4) || '/' || g
                where e.name like ${`${NAME}%`}`;
      await tx`insert into incentive_accruals (id, entity_id, accrual_id, seq, kind, state, user_id, rule_id,
                 sales_order_id, amount, created_by)
               select app.uuid_v7(), a.entity_id, a.id, 1, 'release', 'released', a.user_id, a.rule_id,
                      a.sales_order_id, a.amount, ${by}
                 from incentive_accruals a where a.kind = 'accrue' and a.month between '1991-01-01' and '1992-10-01'`;
    }),
  );
  return asMigrator(async (m) => {
    await m`analyze employees, users, attendance_events, attendance_event_reviews, regularisations,
              leave_requests, leave_balances, incentive_accruals, incentive_closes, sales_orders`;
    // Company 1's: the lead of the people 0004 to 0036, and 0008, one of them.
    const [row] = await m<Ids[]>`
      select (select user_id from employees where name = ${`${NAME}0400`}) as lead,
             e.user_id as person, e.id as employee,
             (select id from leave_types where name = ${`${NAME}leave`} and entity_id = ${E}) as "leaveType"
        from employees e where e.name = ${`${NAME}0404`}`;
    if (row === undefined) throw new Error('no people');
    return row;
  });
}

async function main(): Promise<void> {
  await prepareDatabase();
  const maker = await createTestPrincipal('hr_admin', [E]);
  const started = performance.now();
  const ids = await seed(maker.id);
  const [counts] = await asMigrator(
    (m) => m<Record<string, number>[]>`
      select (select count(*)::int from employees) as people,
             (select count(*)::int from attendance_events) as "checkIns",
             (select count(*)::int from attendance_events e where needs_review and not exists
               (select 1 from attendance_event_reviews r where r.event_id = e.id)) as undecided,
             (select count(*)::int from regularisations where state = 'requested') as corrections,
             (select count(*)::int from leave_requests) as leave,
             (select count(*)::int from leave_balances) as movements,
             (select count(*)::int from incentive_accruals) as incentives`,
  );
  say(
    `rows: ${JSON.stringify(counts)}, made in ${((performance.now() - started) / 1000).toFixed(0)} s`,
  );
  if (PLANS !== undefined) writeFileSync(PLANS, '');

  const as = (role: RoleKey, id?: string, entityIds = [E]) =>
    principalFor(role, entityIds, id === undefined ? {} : { id });
  const real = async (role: RoleKey, entityIds = [E]) =>
    as(role, (await createTestPrincipal(role, entityIds)).id, entityIds);
  const hr = await real('hr_admin');
  const hrAll = await real('hr_admin', [1, 2, 3, 4]);
  const gm = await real('general_manager');
  const lead = as('sales_team_lead', ids.lead);
  const person = as('tele_caller_lc', ids.person);

  const ask = {
    employeeId: ids.employee,
    leaveTypeId: ids.leaveType,
    fromDate: '1993-01-04',
    toDate: '1993-01-15',
  };
  await measure('11 a leave preview, the person', person, (ctx) => readLeavePreview(ctx, ask));
  await measure('11 a leave preview, HR', hr, (ctx) => readLeavePreview(ctx, ask));
  await measure('11 the waiting requests, HR of four companies', hrAll, (ctx) =>
    getLeaveScreen(ctx),
  );
  await measure('11 the waiting requests, the team lead', lead, (ctx) => getLeaveScreen(ctx));
  const month = { entityId: E, fromDate: '1992-10-01', toDate: '1992-10-31' };
  await measure('12 who is away over a month, HR', hr, (ctx) => readLeaveAway(ctx, month));
  await measure('12 who is away over a month, the team lead', lead, (ctx) =>
    readLeaveAway(ctx, month),
  );
  for (const [name, who] of [
    ['HR', hr],
    ['the GM', gm],
    ['the team lead', lead],
  ] as const) {
    const next: { cursor: string | null } = { cursor: null };
    await measure(`13 the queue’s first page, ${name}`, who, async (ctx) => {
      const page = await listAttendanceToDecide(ctx, { entityId: E });
      next.cursor = page.nextCursor;
      return page;
    });
    const { cursor } = next;
    if (cursor !== null) {
      await measure(`13 the queue’s second page, ${name}`, who, (ctx) =>
        listAttendanceToDecide(ctx, { entityId: E, cursor }),
      );
    }
  }
  const first = await asPrincipal(hr, (ctx) =>
    listAttendanceToDecide(ctx, { entityId: E, limit: 100 }),
  );
  for (const kind of ['check_in', 'correction'] as const) {
    const one = first.rows.find((r) => r.kind === kind);
    if (one !== undefined) {
      await measure(`13 one ${kind}, HR`, hr, (ctx) =>
        readAttendanceDecision(ctx, { entityId: E, kind, id: one.id }, NOW),
      );
    }
  }
  for (const [name, who] of [
    ['HR', hr],
    ['the team lead', lead],
  ] as const) {
    await measure(`14 the day in numbers, ${name}`, who, (ctx) =>
      readAttendanceDayCounts(ctx, { entityId: E, date: TODAY }, NOW),
    );
    await measure(`14 beside it, the day’s first page, ${name}`, who, (ctx) =>
      readTeamAttendanceDay(ctx, { entityId: E, date: TODAY }, NOW),
    );
  }
  await measure('15 staff, something missing, HR of four companies', hrAll, (ctx) =>
    listStaff(ctx, { view: 'missing' }, NOW),
  );
  await measure('15 staff, working here, HR of four companies', hrAll, (ctx) =>
    listStaff(ctx, { view: 'here' }, NOW),
  );
  await measure('15 staff, a name searched, HR of four companies', hrAll, (ctx) =>
    listStaff(ctx, { view: 'here', q: '104' }, NOW),
  );
  await measure('15 staff, working here, the team lead', lead, (ctx) =>
    listStaff(ctx, { view: 'here' }, NOW),
  );
  await measure('15 staff, themselves, the person', person, (ctx) =>
    listStaff(ctx, { view: 'here' }, NOW),
  );
  await measure('15 a person’s figures, HR', hr, (ctx) =>
    readPersonFigures(ctx, { employeeId: ids.employee }, NOW),
  );
  await measure('15 a person’s figures, themselves', person, (ctx) =>
    readPersonFigures(ctx, { employeeId: ids.employee }, NOW),
  );
  const closed = { entityId: E, month: MONTH };
  await measure('16 the month in one line, HR', hr, (ctx) =>
    readIncentiveMonthSummary(ctx, closed),
  );
  await measure('16 its people by name, a page, HR', hr, (ctx) =>
    listIncentivePayees(ctx, { ...closed, kind: 'person' }),
  );
  await measure('16 whether there is a line, the person', person, (ctx) =>
    readOwnIncentiveLines(ctx),
  );
  await measure('17 the salary sheet’s check, HR', hr, (ctx) =>
    checkSalarySheetMonth(ctx, closed, NOW),
  );
}

main()
  .finally(remove)
  .finally(closeDb)
  .catch((e: unknown) => {
    process.stderr.write(`${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
    process.exitCode = 1;
  });
