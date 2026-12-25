// HR4 the monthly sheet for the CA (docs/03-roadmap-appendix/phase5.md §9.1 point 11):
// `pnpm --filter @shakti/domain exec tsx tests/spike/salary-sheet-explain.ts`.
// Fills the local database with 2,000 made-up people on company 1's staff list (names under
// `EH4 `), each with 31 days of January 1991 of four check-ins (in, out, in, out; 248,000 in all, 5 %
// marked for review and undecided), 500 requests to correct a day (half approved), 200 approved
// leave spans, 20,000 incentive movements (10,000 accruals, each released in January 1991) and
// 40,000 claims paid in 24 monthly reimbursement runs (February 1989 to January 1991, none taken
// by a sheet), then prints `EXPLAIN (ANALYZE, BUFFERS)` as the HR Admin of: each read definer
// (called); `listSalarySheets`' read of the months' current versions; a page of 50 of a version's
// lines by name; and times `hr.salary_sheet.issue` end to end (the definers, HR2's classifier for
// every person's 31 days, and the SQL checks and inserts), then the check of the same month.
// Removes what it made at the end. Local database only (prepareDatabase refuses any other host).
// Not part of CI. The rows are written with the foreign keys' triggers off
// (`session_replication_role = replica`), so no selfie file is made for each check-in.
import type { Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  clearTeamChanges,
  closeDb,
  createTestPrincipal,
  prepareDatabase,
  principalFor,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { issueSalarySheet } from '../../src/commands/hr/salary-sheets';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { checkSalarySheetMonth } from '../../src/queries/hr/salary-sheets';

const PEOPLE = 2_000;
const NAME = 'EH4 ';
const MONTH = '1991-01';
const MONTH_END = '1991-01-31';
const NOW = new Date('1991-02-10T06:00:00Z');

function print(label: string, rows: Record<string, string>[]): void {
  process.stdout.write(`\n=== ${label} ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}\n`);
}

async function explain(label: string, who: Principal, query: SQL): Promise<void> {
  await asPrincipal(who, async (ctx) => {
    print(
      label,
      (await ctx.tx.execute(
        sql`explain (analyze, buffers, costs off) ${query}`,
      )) as unknown as Record<string, string>[],
    );
  });
}

async function remove(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const people = tx`select id from employees where name like ${`${NAME}%`}`;
      const sheets = tx`select id from salary_sheets where entity_id = 1 and month_end = ${MONTH_END}`;
      await tx`delete from salary_sheet_runs where sheet_id in (${sheets})`;
      await tx`delete from salary_sheet_lines where sheet_id in (${sheets})`;
      await tx`delete from salary_sheets where id in (${sheets})`;
      await tx`delete from expense_claims where employee_id in (${people})`;
      await tx`delete from expense_reimbursements where entity_id = 1
                 and month_end between '1989-02-28' and ${MONTH_END}
                 and created_by in (select id from principals where display_name = ${`${NAME}maker`})`;
      await tx`delete from incentive_accruals where user_id in
                 (select user_id from employees where name like ${`${NAME}%`})`;
      await tx`delete from incentive_rules where effective_from = '1890-01-01'`;
      await tx`delete from leave_requests where employee_id in (${people})`;
      await tx`delete from leave_types where name like ${`${NAME}%`}`;
      await tx`delete from regularisations where employee_id in (${people})`;
      await tx`delete from attendance_events where employee_id in (${people})`;
      await tx`delete from employees where name like ${`${NAME}%`}`;
      await tx`delete from shifts where name = ${`${NAME}shift`}`;
      await clearTeamChanges(
        tx,
        tx`user_id in (select id from users where email like 'eh4-%@shakti.test')`,
      );
      await tx`delete from users where email like 'eh4-%@shakti.test'`;
      await tx`delete from principals where display_name like ${`${NAME}%`}`;
    }),
  );
}

/** The made-up people and their month: check-ins, corrections, leave, incentives and claims. */
async function seed(by: string): Promise<void> {
  await remove();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into principals (id, kind, display_name)
               select app.uuid_v7(), 'user', ${NAME} || g from generate_series(1, ${PEOPLE}::int) g`;
      await tx`insert into principals (id, kind, display_name)
               values (app.uuid_v7(), 'user', ${`${NAME}maker`})`;
      await tx`
        insert into users (id, name, email)
        select p.id, p.display_name, 'eh4-' || replace(p.display_name, ${NAME}, '') || '@shakti.test'
          from principals p where p.display_name like ${`${NAME}%`}
           and p.display_name <> ${`${NAME}maker`}`;
      const [shift] = await tx<{ id: string }[]>`
        insert into shifts (id, entity_id, name, start_time, end_time, lunch_min, grace_min,
                            weekly_off_days, created_by)
        values (app.uuid_v7(), 1, ${`${NAME}shift`}, '09:30', '18:00', 30, 10, '{7}', ${by})
        returning id`;
      await tx`
        insert into employees (id, entity_id, user_id, name, joined_on, shift_id, created_by)
        select app.uuid_v7(), 1, u.id, u.name, '1988-01-01', ${shift?.id ?? null}, ${by}
          from users u where u.email like 'eh4-%@shakti.test'`;
      // Four check-ins a day: 09:30 in, 13:00 out, 14:00 in, 18:00 out, IST; one in twenty for review.
      await tx`
        insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat, lng,
                                       accuracy_m, distance_m, within_geofence, needs_review,
                                       selfie_file_id, created_by)
        select app.uuid_v7(), 1, e.id, k.type,
               timestamptz '1991-01-01 00:00:00+05:30' + make_interval(days => d - 1) + k.at,
               28.0229, 73.3119, 10,
               case when (hashtext(e.id::text || d || k.type) & 19) = 0 then 900 else 5 end,
               (hashtext(e.id::text || d || k.type) & 19) <> 0,
               (hashtext(e.id::text || d || k.type) & 19) = 0,
               gen_random_uuid(), e.user_id
          from employees e, generate_series(1, 31) d,
               (values ('office_in', interval '9 hours 30 minutes'),
                       ('office_out', interval '13 hours'),
                       ('office_in', interval '14 hours'),
                       ('office_out', interval '18 hours')) k(type, at)
         where e.name like ${`${NAME}%`}`;
      // 500 corrections of a day, every other one approved.
      await tx`
        insert into regularisations (id, entity_id, employee_id, on_date, check_in_at, reason,
                                     state, requested_by, decided_by, decided_at)
        select app.uuid_v7(), 1, e.id, date '1991-01-01' + (n % 28)::int,
               timestamptz '1991-01-01 09:30:00+05:30' + make_interval(days => (n % 28)::int),
               'EH4 forgot', case when n % 2 = 0 then 'approved' else 'requested' end, e.user_id,
               case when n % 2 = 0 then ${by}::uuid end,
               case when n % 2 = 0 then timestamptz '1991-02-01 10:00:00+05:30' end
          from (select id, user_id, row_number() over (order by id) as n
                  from employees where name like ${`${NAME}%`}) e
         where e.n <= 500`;
      // 200 approved leave spans of two days, half of a paid type.
      await tx`insert into leave_types (id, entity_id, name, days_per_year, carries_forward, is_paid,
                                        created_by) values
                 (app.uuid_v7(), 1, ${`${NAME}paid`}, 12, false, true, ${by}),
                 (app.uuid_v7(), 1, ${`${NAME}unpaid`}, 12, false, false, ${by})`;
      await tx`
        insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date, to_date,
                                    days, state, requested_by, decided_by, decided_at)
        select app.uuid_v7(), 1, e.id,
               (select id from leave_types
                 where name = ${NAME} || case when n % 2 = 0 then 'paid' else 'unpaid' end),
               date '1991-01-07' + (n % 14)::int, date '1991-01-08' + (n % 14)::int, 2, 'approved',
               e.user_id, ${by}, timestamptz '1990-12-20 10:00:00+05:30'
          from (select id, user_id, row_number() over (order by id) as n
                  from employees where name like ${`${NAME}%`}) e
         where e.n between 1001 and 1200`;
      // 10,000 accruals of five months under one rule, each released in January 1991.
      const [rule] = await tx<{ id: string }[]>`
        insert into incentive_rules (id, entity_id, role_key, metric, version, effective_from, mode,
                                     release_on, published_by)
        select app.uuid_v7(), 1, 'tele_caller_lc', 'calls', coalesce(max(version), 0) + 1,
               '1890-01-01', 'flat', 'month_confirmed', ${by}
          from incentive_rules where entity_id = 1 and role_key = 'tele_caller_lc' and metric = 'calls'
        returning id`;
      await tx`
        insert into incentive_accruals (id, entity_id, seq, kind, state, outcome, user_id, rule_id,
                                        month, metric, measure, amount, created_by, created_at)
        select app.uuid_v7(), 1, 0, 'accrue', 'accrued', 'earned', e.user_id, ${rule?.id ?? null},
               make_date(1990, 7 + k, 1), 'calls', 10, 100 + k, ${by},
               make_date(1990, 7 + k, 28)::timestamptz
          from employees e, generate_series(1, 5) k where e.name like ${`${NAME}%`}`;
      await tx`
        insert into incentive_accruals (id, entity_id, accrual_id, seq, kind, state, user_id, rule_id,
                                        amount, created_by, created_at)
        select app.uuid_v7(), 1, a.id, 1, 'release', 'released', a.user_id, a.rule_id, a.amount,
               ${by}, timestamptz '1991-01-15 12:00:00+05:30' + make_interval(secs => (hashtext(a.id::text) & 1023))
          from incentive_accruals a where a.rule_id = ${rule?.id ?? null} and a.kind = 'accrue'`;
      // 24 runs, February 1989 to January 1991, paying 40,000 claims (20 per person).
      await tx`
        insert into expense_reimbursements (id, entity_id, month_end, claim_count, total, created_by,
                                            created_at)
        select app.uuid_v7(), 1,
               (make_date(1989, 3, 1) + make_interval(months => k) - interval '1 day')::date, 1, 1,
               (select id from principals where display_name = ${`${NAME}maker`}),
               make_date(1989, 3, 1)::timestamptz + make_interval(months => k)
          from generate_series(0, 23) k`;
      await tx`
        insert into expense_claims (id, entity_id, employee_id, state, total, submitted_at,
                                    manager_approved_by, manager_approved_at, approved_by,
                                    approved_at, reimbursed_at, reimbursement_id, created_by)
        select app.uuid_v7(), 1, e.id, 'reimbursed', 250, r.month_end - 10, ${by}, r.month_end - 8,
               ${by}, r.month_end - 5, r.created_at, r.id, e.user_id
          from (select id, user_id, row_number() over (order by id) as n
                  from employees where name like ${`${NAME}%`}) e,
               generate_series(1, 20) c,
               lateral (select id, month_end, created_at from expense_reimbursements
                         where entity_id = 1
                           and created_by = (select id from principals
                                              where display_name = ${`${NAME}maker`})
                         order by month_end
                         offset ((e.n + c) % 24) limit 1) r`;
      await tx`update expense_reimbursements x
                  set claim_count = s.n, total = s.total
                 from (select reimbursement_id, count(*)::int as n, sum(total) as total
                         from expense_claims group by reimbursement_id) s
                where s.reimbursement_id = x.id
                  and x.created_by = (select id from principals where display_name = ${`${NAME}maker`})`;
      await tx`analyze employees, attendance_events, attendance_event_reviews, regularisations,
                       leave_requests, incentive_accruals, expense_reimbursements, expense_claims,
                       salary_sheets, salary_sheet_lines, salary_sheet_runs`;
    }),
  );
}

async function main(): Promise<void> {
  await prepareDatabase();
  const hrRow = await createTestPrincipal('hr_admin', [1]);
  const hr = principalFor('hr_admin', [1], { id: hrRow.id });
  await seed(hrRow.id);
  const [counts] = await asMigrator(
    (m) => m<Record<string, number>[]>`
      select (select count(*)::int from employees where name like ${`${NAME}%`}) as people,
             (select count(*)::int from attendance_events e join employees p on p.id = e.employee_id
               where p.name like ${`${NAME}%`}) as check_ins,
             (select count(*)::int from regularisations r join employees p on p.id = r.employee_id
               where p.name like ${`${NAME}%`}) as corrections,
             (select count(*)::int from leave_requests r join employees p on p.id = r.employee_id
               where p.name like ${`${NAME}%`}) as leave_spans,
             (select count(*)::int from incentive_accruals a join employees p on p.user_id = a.user_id
               where p.name like ${`${NAME}%`}) as incentive_movements,
             (select count(*)::int from expense_claims c join employees p on p.id = c.employee_id
               where p.name like ${`${NAME}%`}) as claims,
             (select count(distinct c.reimbursement_id)::int from expense_claims c
                join employees p on p.id = c.employee_id where p.name like ${`${NAME}%`}) as runs`,
  );
  process.stdout.write(`\nrows: ${JSON.stringify(counts)}\n`);

  await explain(
    'app.salary_sheet_people(): the month’s people, by name',
    hr,
    sql`select * from app.salary_sheet_people(1::smallint, ${MONTH_END}::date)`,
  );
  await explain(
    'app.salary_sheet_attendance(): the facts HR2’s classifier needs',
    hr,
    sql`select * from app.salary_sheet_attendance(1::smallint, ${MONTH_END}::date)`,
  );
  await explain(
    'app.salary_sheet_money(): the month’s incentives and the claims of the runs it takes',
    hr,
    sql`select * from app.salary_sheet_money(1::smallint, ${MONTH_END}::date)`,
  );

  const started = performance.now();
  const { figures } = await asPrincipal(hr, (ctx) =>
    checkSalarySheetMonth(ctx, { entityId: 1, month: MONTH }),
  );
  const content = await asPrincipal(hr, (context) =>
    runCommand(
      issueSalarySheet,
      { context, audit, outbox },
      { entityId: 1, month: MONTH, seenVersion: 0, seen: { figures } },
    ),
  );
  const issueMs = Math.round(performance.now() - started);
  process.stdout.write(
    `\n=== hr.salary_sheet.issue end to end ===\n${String(issueMs)} ms for ${String(content.lines.length)} people and ${String(content.claims.length)} claims\n`,
  );

  const checked = performance.now();
  const check = await asPrincipal(hr, (ctx) =>
    checkSalarySheetMonth(ctx, { entityId: 1, month: MONTH }, NOW),
  );
  process.stdout.write(
    `\n=== checkSalarySheetMonth (the month worked out whole, a page of 50) ===\n${String(Math.round(performance.now() - checked))} ms, ${String(check.peopleCount)} people, ${String(check.changedCount)} changed\n`,
  );

  await explain(
    'app.salary_sheet_claims(): a version’s claims, for its file',
    hr,
    sql`select * from app.salary_sheet_claims(${content.sheet.id}::uuid)`,
  );
  await explain(
    'listSalarySheets: the current version of each of 12 months',
    hr,
    sql`select distinct on (s.month_end) s.id, s.month_end, s.version, s.people_count, s.file_id
          from salary_sheets s
         where s.entity_id = 1
           and s.month_end in ('1991-01-31', '1990-12-31', '1990-11-30', '1990-10-31', '1990-09-30',
                               '1990-08-31', '1990-07-31', '1990-06-30', '1990-05-31', '1990-04-30',
                               '1990-03-31', '1990-02-28')
         order by s.month_end desc, s.version desc`,
  );
  await explain(
    'readSalarySheet: a page of 50 lines by name, half way down (as the query writes its keyset)',
    hr,
    sql`select l.* from salary_sheet_lines l
         where l.sheet_id = ${content.sheet.id}::uuid
           and (lower(l.name) > lower(${`${NAME}500`})
                or (lower(l.name) = lower(${`${NAME}500`})
                    and l.id > '00000000-0000-0000-0000-000000000000'::uuid))
         order by lower(l.name), l.id limit 51`,
  );
  await remove();
  await closeDb();
}

main().catch(async (e: unknown) => {
  process.stderr.write(`${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
  await remove();
  await closeDb();
  process.exit(1);
});
