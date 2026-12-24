// F4 attendance and expense plans (docs/03-roadmap-appendix/phase4.md §8.5):
// `pnpm --filter @shakti/domain exec tsx tests/spike/attendance-expenses-explain.ts`.
// Fills the local database with 2,000 made-up people on company 1's staff list (names under
// `EFX `), each with 20 expense claims of two lines and 20 check-ins with their selfies (40,000
// claims, 80,000 lines, 40,000 check-ins and files), then prints `EXPLAIN (ANALYZE, BUFFERS)`
// under the policies of: one person's My expenses (`getMyExpenses`' claims and lines), their
// expense_claims, attendance_sites and attendance_events sync collections (membership and a full
// page), the names of 20 colleagues, their own check-ins newest first, HR reading one person's check-ins, a
// person's open check-in at a project they were at 20 times and the insert of the check-out it
// allows them off the job, with the policy's own reads, and the selfies' sweep
// (`app.attendance_selfies_due()`) as the worker, for selfies over 90 days old. Removes what it
// made at the end. Local database only (prepareDatabase refuses any other host). Not part of CI.
import { SYSTEM_WORKERS_PRINCIPAL_ID, type Principal } from '@shakti/contracts';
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
import { SYNC_REGISTRY } from '../../src/sync/collections';
import { changesQuery, membershipQuery } from '../../src/sync/pull';

const PEOPLE = 2_000;
const PER_PERSON = 20;
const NAME = 'EFX ';

async function explain(label: string, who: Principal, query: SQL): Promise<void> {
  await asPrincipal(who, async (ctx) => {
    const rows = (await ctx.tx.execute(
      sql`explain (analyze, buffers, costs off) ${query}`,
    )) as unknown as Record<string, string>[];
    process.stdout.write(
      `\n=== ${label} ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}\n`,
    );
  });
}

async function remove(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const people = tx`select id from employees where name like ${`${NAME}%`}`;
      await tx`delete from expense_lines where claim_id in
                 (select id from expense_claims where employee_id in (${people}))`;
      await tx`delete from expense_claims where employee_id in (${people})`;
      await tx`delete from attendance_events where employee_id in (${people})`;
      await tx`delete from files where key like 'efx/%'`;
      await tx`delete from employees where name like ${`${NAME}%`}`;
      await clearTeamChanges(
        tx,
        tx`user_id in (select id from users where email like 'efx-%@shakti.test')`,
      );
      await tx`delete from users where email like 'efx-%@shakti.test'`;
      await tx`delete from principals where display_name like ${`${NAME}%`}`;
    }),
  );
}

async function seed(hr: string): Promise<string> {
  await remove();
  return asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`
        insert into principals (id, kind, display_name)
        select app.uuid_v7(), 'user', ${NAME} || g from generate_series(1, ${PEOPLE}::int) g`;
      await tx`
        insert into users (id, name, email)
        select p.id, p.display_name, 'efx-' || replace(p.display_name, ${NAME}, '') || '@shakti.test'
          from principals p where p.display_name like ${`${NAME}%`}`;
      await tx`
        insert into employees (id, entity_id, user_id, name, joined_on, created_by)
        select app.uuid_v7(), 1, u.id, u.name, '2030-01-01', ${hr}
          from users u where u.email like 'efx-%@shakti.test'`;
      await tx`
        insert into expense_claims (id, entity_id, employee_id, state, total, submitted_at, created_by,
                                    created_at, updated_at)
        select app.uuid_v7(), 1, e.id, case when g = 1 then 'draft' else 'submitted' end, 200.00,
               case when g = 1 then null else now() - make_interval(days => g::int) end, e.user_id,
               now() - make_interval(days => g::int), now() - make_interval(days => g::int)
          from employees e, generate_series(1, ${PER_PERSON}::int) g
         where e.name like ${`${NAME}%`}`;
      await tx`
        insert into expense_lines (id, entity_id, claim_id, category, spent_on, amount, description,
                                   created_by)
        select app.uuid_v7(), 1, c.id, 'fuel', (c.created_at)::date, 100.00, 'EFX spend', c.created_by
          from expense_claims c, generate_series(1, 2) g
         where c.employee_id in (select id from employees where name like ${`${NAME}%`})`;
      await tx`
        insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                           status, created_by, created_at)
        select app.uuid_v7(), 1, 'attendance_selfie', 'efx', 'efx/' || e.id || '/' || g, 'selfie.jpg',
               'image/jpeg', 1, repeat('a', 64), 'ready', e.user_id,
               now() - make_interval(days => ((g - 1) * 5)::int)
          from employees e, generate_series(1, ${PER_PERSON}::int) g
         where e.name like ${`${NAME}%`}`;
      await tx`
        insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat, lng,
                                       accuracy_m, distance_m, within_geofence, needs_review,
                                       selfie_file_id, created_by, created_at)
        select app.uuid_v7(), 1, e.id, 'office_in', f.created_at, 26.5, 75.5, 10, null, false, true,
               f.id, e.user_id, f.created_at
          from files f join employees e on f.key like 'efx/' || e.id || '/%'
         where f.key like 'efx/%'`;
      // Each person's check-ins at one project: in and out in turn, the newest an in. They are
      // append-only, so the trigger is set aside for the rows made here.
      await tx`set local session_replication_role = replica`;
      await tx`
        update attendance_events ev
           set project_id = p.id, customer_site_id = p.site_id,
               type = case when n.k % 2 = 1 then 'site_in' else 'site_out' end
          from (select id, row_number() over (partition by employee_id order by occurred_at desc) as k
                  from attendance_events) n,
               (select id, site_id from projects where entity_id = 1 order by id limit 1) p
         where ev.id = n.id and ev.employee_id in (select id from employees where name like ${`${NAME}%`})`;
      const [one] = await tx<{ id: string }[]>`
        select user_id as id from employees where name = ${`${NAME}1000`}`;
      if (one === undefined) throw new Error('no plan person');
      await tx`analyze employees, expense_claims, expense_lines, attendance_events, files`;
      return one.id;
    }),
  );
}

async function main(): Promise<void> {
  await prepareDatabase();
  const hr = await createTestPrincipal('hr_admin', [1]);
  const personId = await seed(hr.id);
  const person = principalFor('tele_caller_cc', [1], { id: personId });
  const workers = principalFor('system:workers', [1], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
  const [counts] = await asMigrator(
    (m) => m<{ claims: number; lines: number; events: number; files: number }[]>`
      select (select count(*)::int from expense_claims) as claims,
             (select count(*)::int from expense_lines) as lines,
             (select count(*)::int from attendance_events) as events,
             (select count(*)::int from files) as files`,
  );
  process.stdout.write(`\nrows: ${JSON.stringify(counts)}\n`);

  await explain(
    'My expenses: the person’s claims, newest first',
    person,
    sql`select c.* from expense_claims c
         where c.employee_id in (select e.id from employees e
                                  where e.user_id = ${personId} and e.active and e.entity_id = any ('{1}'::smallint[]))
         order by c.created_at desc, c.id desc limit 100`,
  );
  await explain(
    'My expenses: their lines',
    person,
    sql`select l.* from expense_lines l
         where l.claim_id in (select c.id from expense_claims c
                               join employees e on e.id = c.employee_id
                              where e.user_id = ${personId})
         order by l.spent_on, l.id`,
  );
  for (const spec of SYNC_REGISTRY.filter((s) =>
    ['expense_claims', 'attendance_sites', 'attendance_events'].includes(s.collection),
  )) {
    await explain(
      `sync ${spec.collection}: membership`,
      person,
      membershipQuery(spec, new Date(Date.now() - 60 * 60 * 1000)),
    );
    await explain(
      `sync ${spec.collection}: a full pull's page`,
      person,
      changesQuery(spec, undefined, undefined, 501),
    );
  }
  const colleagues = await asMigrator(
    (m) => m<{ id: string }[]>`
      select id from principals where display_name like ${`${NAME}%`} order by id desc limit 20`,
  );
  await explain(
    'the names of 20 colleagues on a page (steps done, survey answers)',
    person,
    sql`select p.id, p.display_name from principals p
         where p.id in (${sql.join(
           colleagues.map((c) => sql`${c.id}::uuid`),
           sql`, `,
         )})`,
  );
  await explain(
    'the person’s own check-ins, newest first',
    person,
    sql`select ev.* from attendance_events ev
         where ev.employee_id in (select e.id from employees e where e.user_id = ${personId})
         order by ev.occurred_at desc, ev.id desc limit 50`,
  );
  await explain(
    'HR: one person’s check-ins, newest first',
    hr,
    sql`select ev.* from attendance_events ev
         where ev.employee_id = (select e.id from employees e where e.user_id = ${personId})
         order by ev.occurred_at desc, ev.id desc limit 50`,
  );
  const [job] = await asMigrator(
    (m) => m<{ id: string; site_id: string | null; employee_id: string; selfie: string }[]>`
      select p.id, p.site_id, e.id as employee_id, app.uuid_v7() as selfie
        from employees e, (select id, site_id from projects where entity_id = 1 order by id limit 1) p
       where e.user_id = ${personId}`,
  );
  if (job === undefined) throw new Error('no project in company 1: seed the journeys first');
  await asMigrator(
    (
      m,
    ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                status, created_by)
      values (${job.selfie}, 1, 'attendance_selfie', 'efx', ${`efx/${job.selfie}`}, 'selfie.jpg',
              'image/jpeg', 1, ${'a'.repeat(64)}, 'ready', ${personId})`,
  );
  await explain(
    'a check-out off the job: the person’s open check-in there',
    person,
    sql`select * from app.attendance_open_visit(1::smallint, ${job.id}::uuid, now())`,
  );
  await explain(
    'a check-out off the job: the insert, with every read of its policy',
    person,
    sql`insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat, lng,
                                       accuracy_m, distance_m, within_geofence, needs_review,
                                       project_id, customer_site_id, selfie_file_id, created_by)
        values (app.uuid_v7(), 1, ${job.employee_id}, 'site_out', now(), 26.5, 75.5, 10, null, false,
                true, ${job.id}, ${job.site_id}, ${job.selfie}, ${personId})`,
  );
  await explain(
    'the selfies’ sweep: those stored more than 90 days ago',
    workers,
    sql`select * from app.attendance_selfies_due('efx', now() - interval '90 days', 200)`,
  );
  await remove();
  await closeDb();
}

await main();
