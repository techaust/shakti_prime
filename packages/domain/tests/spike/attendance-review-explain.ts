// HR2 attendance review plans (docs/03-roadmap-appendix/phase5.md §7.4), beside F4's spike:
// `pnpm --filter @shakti/domain exec tsx tests/spike/attendance-review-explain.ts`.
// Fills the local database with 2,000 made-up people on company 1's staff list (names under
// `EHR `), ten of them managed by a made-up team lead, each with 31 days of January 1990 of four
// check-ins (in, out, in, out; 248,000 in all, 5 % of them marked for review and undecided) and
// 500 requests to correct a day waiting, then prints `EXPLAIN (ANALYZE, BUFFERS)` under the
// policies of: My attendance's month (a person's check-ins with their decisions, and their
// requests); the team day and the team month for a page of 50 as the GM and for the team lead's
// people; the review queue as HR and as the team lead; the waiting requests as the GM; and both
// roster definers, called and as their inner statements. Removes what it made at the end. Local
// database only (prepareDatabase refuses any other host). Not part of CI. The check-ins are written
// with the foreign keys' triggers off (`session_replication_role = replica`), so no selfie file is
// made for each.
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

const PEOPLE = 2_000;
const MANAGED = 10;
const NAME = 'EHR ';
const LIMIT = 51;
const FROM = '1989-12-31 20:15:00+00';
const TO = '1990-01-31 20:15:00+00';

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
      await tx`delete from attendance_event_reviews where event_id in
                 (select id from attendance_events where employee_id in (${people}))`;
      await tx`delete from attendance_events where employee_id in (${people})`;
      await tx`delete from regularisations where employee_id in (${people})`;
      await tx`update employees set manager_id = null where name like ${`${NAME}%`}`;
      await tx`delete from employees where name like ${`${NAME}%`}`;
      await tx`delete from shifts where name = ${`${NAME}shift`}`;
      await clearTeamChanges(
        tx,
        tx`user_id in (select id from users where email like 'ehr-%@shakti.test')`,
      );
      await tx`delete from users where email like 'ehr-%@shakti.test'`;
      await tx`delete from principals where display_name like ${`${NAME}%`}`;
    }),
  );
}

/** The made-up people, their month of check-ins and the requests; answers the plans' people. */
async function seed(by: string): Promise<{ lead: string; person: string; personEmployee: string }> {
  await remove();
  return asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`
        insert into principals (id, kind, display_name)
        select app.uuid_v7(), 'user', ${NAME} || g from generate_series(0, ${PEOPLE}::int) g`;
      await tx`
        insert into users (id, name, email)
        select p.id, p.display_name, 'ehr-' || replace(p.display_name, ${NAME}, '') || '@shakti.test'
          from principals p where p.display_name like ${`${NAME}%`}`;
      const [shift] = await tx<{ id: string }[]>`
        insert into shifts (id, entity_id, name, start_time, end_time, lunch_min, grace_min,
                            weekly_off_days, created_by)
        values (app.uuid_v7(), 1, ${`${NAME}shift`}, '09:30', '18:00', 30, 10, '{7}', ${by})
        returning id`;
      await tx`
        insert into employees (id, entity_id, user_id, name, joined_on, shift_id, created_by)
        select app.uuid_v7(), 1, u.id, u.name, '1989-01-01', ${shift?.id ?? null}, ${by}
          from users u where u.email like 'ehr-%@shakti.test'`;
      const [lead] = await tx<{ id: string; user_id: string }[]>`
        select id, user_id from employees where name = ${`${NAME}0`}`;
      const [person] = await tx<{ id: string; user_id: string }[]>`
        select id, user_id from employees where name = ${`${NAME}5`}`;
      if (lead === undefined || person === undefined) throw new Error('no people');
      await tx`update employees set manager_id = ${lead.id}
                where name in (select ${NAME} || g from generate_series(1, ${MANAGED}::int) g)`;
      // Four check-ins a day: 09:30 in, 13:00 out, 14:00 in, 18:00 out, IST; one in twenty for review.
      await tx`
        insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat, lng,
                                       accuracy_m, distance_m, within_geofence, needs_review,
                                       selfie_file_id, created_by)
        select app.uuid_v7(), 1, e.id, k.type,
               timestamptz '1990-01-01 00:00:00+05:30' + make_interval(days => d - 1) + k.at,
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
      await tx`
        insert into regularisations (id, entity_id, employee_id, on_date, check_in_at, reason,
                                     requested_by)
        select app.uuid_v7(), 1, e.id, date '1990-01-01' + (n % 28)::int,
               timestamptz '1990-01-01 09:30:00+05:30' + make_interval(days => (n % 28)::int),
               'EHR forgot', e.user_id
          from (select id, user_id, row_number() over (order by id) as n
                  from employees where name like ${`${NAME}%`}) e
         where e.n <= 500`;
      await tx`analyze employees, attendance_events, attendance_event_reviews, regularisations`;
      return { lead: lead.user_id, person: person.user_id, personEmployee: person.id };
    }),
  );
}

/** The loader's read of a set of people's check-ins over the month, with their decisions. */
function checkIns(ids: SQL): SQL {
  return sql`select e.id, e.employee_id, e.type, e.occurred_at, e.needs_review, r.decision
               from attendance_events e
               left join attendance_event_reviews r on r.event_id = e.id
              where e.employee_id = any (${ids}) and e.occurred_at >= ${FROM}::timestamptz
                and e.occurred_at < ${TO}::timestamptz`;
}

const ROSTER = (after: string) =>
  sql`select array_agg(id) from (select id from app.attendance_roster(1::smallint, ${after}::text,
        null::uuid, 50, '1990-01-01'::date)) p`;

async function main(): Promise<void> {
  await prepareDatabase();
  const hrRow = await createTestPrincipal('hr_admin', [1]);
  const hr = principalFor('hr_admin', [1], { id: hrRow.id });
  const gm = principalFor('general_manager', [1], {
    id: (await createTestPrincipal('general_manager', [1])).id,
  });
  const ids = await seed(hrRow.id);
  const lead = principalFor('sales_team_lead', [1], { id: ids.lead });
  const person = principalFor('tele_caller_cc', [1], { id: ids.person });
  const [counts] = await asMigrator(
    (m) => m<{ events: number; review: number; requests: number }[]>`
      select (select count(*)::int from attendance_events) as events,
             (select count(*)::int from attendance_events where needs_review) as review,
             (select count(*)::int from regularisations) as requests`,
  );
  process.stdout.write(`\nrows: ${JSON.stringify(counts)}\n`);

  await explain(
    'My attendance: a person’s month of check-ins with their decisions',
    person,
    checkIns(sql`array[${ids.personEmployee}::uuid]`),
  );
  await explain(
    'My attendance: the month’s waiting requests',
    person,
    sql`select id, on_date from regularisations
         where employee_id = ${ids.personEmployee}::uuid and state = 'requested'
           and on_date between '1990-01-01' and '1990-01-31'`,
  );
  await explain(
    'the roster, a page of 50 by name, as the GM (app.attendance_roster())',
    gm,
    sql`select * from app.attendance_roster(1::smallint, ${`${NAME}1000`}::text, null::uuid, 51,
          '1990-01-01'::date)`,
  );
  await explain(
    'the roster, as the team lead',
    lead,
    sql`select * from app.attendance_roster(1::smallint, null::text, null::uuid, 51,
          '1990-01-01'::date)`,
  );
  await explain(
    'the roster’s inner statement at company scope (as the definer runs it)',
    gm,
    sql`select e.id, e.name from employees e
         where e.entity_id = 1 and (lower(e.name), e.id) > (lower(${`${NAME}1000`}),
               '00000000-0000-0000-0000-000000000000'::uuid)
         order by lower(e.name), e.id limit 51`,
  );
  await explain(
    'team day: a page of 50 people’s check-ins of one day, as the GM',
    gm,
    sql`select e.id, e.employee_id, e.occurred_at, r.decision
          from attendance_events e left join attendance_event_reviews r on r.event_id = e.id
         where e.employee_id = any ((${ROSTER(`${NAME}1000`)})::uuid[])
           and e.occurred_at >= '1990-01-14 20:15:00+00' and e.occurred_at < '1990-01-15 20:15:00+00'`,
  );
  await explain(
    'team month: a page of 50 people’s month of check-ins, as the GM',
    gm,
    checkIns(sql`(${ROSTER(`${NAME}1000`)})::uuid[]`),
  );
  await explain(
    'team month: the team lead’s people',
    lead,
    checkIns(
      sql`(select array_agg(id) from app.attendance_roster(1::smallint, null::text, null::uuid, 51,
            '1990-01-01'::date))::uuid[]`,
    ),
  );
  await explain(
    'leave definer for a page of 50 (app.attendance_leave_days())',
    gm,
    sql`select * from app.attendance_leave_days((${ROSTER(`${NAME}1000`)})::uuid[],
          '1990-01-01'::date, '1990-01-31'::date)`,
  );
  await explain(
    'review queue as HR, oldest first',
    hr,
    sql`select e.id, e.employee_id, e.occurred_at from attendance_events e
         where e.entity_id = 1 and e.needs_review
           and not exists (select 1 from attendance_event_reviews r where r.event_id = e.id)
         order by e.occurred_at, e.id limit ${LIMIT}`,
  );
  await explain(
    'review queue as the team lead, his people named first',
    lead,
    sql`select e.id, e.employee_id, e.occurred_at from attendance_events e
         where e.entity_id = 1 and e.needs_review
           and not exists (select 1 from attendance_event_reviews r where r.event_id = e.id)
           and e.employee_id = any ((select array_agg(id) from app.attendance_roster(1::smallint,
                 null::text, null::uuid, 200, null::date))::uuid[])
         order by e.occurred_at, e.id limit ${LIMIT}`,
  );
  await explain(
    'waiting requests as the GM, oldest day first',
    gm,
    sql`select r.id, r.employee_id, r.on_date from regularisations r
         where r.entity_id = 1 and r.state = 'requested'
         order by r.on_date, r.id limit ${LIMIT}`,
  );
  await explain(
    'the lists’ people for a page of 50 (app.attendance_people())',
    gm,
    sql`select * from app.attendance_people((${ROSTER(`${NAME}1000`)})::uuid[])`,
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
