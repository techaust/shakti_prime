// The plans of who left and can still sign in (docs/runs/phase7/fu-person-leaves.md):
// `pnpm --filter @shakti/domain exec tsx tests/spike/left-sign-ins-explain.ts`. Adds 5,000 people
// (addresses under `lsx-`), 4,000 of whom left with their sign-in closed and 40 of those with it
// open, then prints `EXPLAIN (ANALYZE, BUFFERS)` of the body of `app.left_staff()` as its owner runs
// it, and of the statement behind `listLeftSignIns()` as an Executive on the readers' pool. Rows are
// written with the triggers off and removed at the end. Local database only (prepareDatabase refuses
// any other host). Not part of CI.
import { withRequestContext } from '@shakti/db';
import { asMigrator, closeDb, prepareDatabase, principalFor } from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { leftSignInsSql } from '../../src/queries/hr/leaving';

const PEOPLE = 5_000;
const DAY = '2026-12-24';

const print = (label: string, rows: readonly Record<string, string>[]) =>
  process.stdout.write(`\n=== ${label} ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}\n`);

async function remove(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`create temp table lsx on commit drop as
                 select id from users where email like 'lsx-%'`;
      await tx`delete from employees where user_id in (select id from lsx)`;
      await tx`delete from user_entity_roles where user_id in (select id from lsx)`;
      await tx`delete from users where id in (select id from lsx)`;
      await tx`delete from principals where id in (select id from lsx)`;
    }),
  );
}

await prepareDatabase();
try {
  await remove();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`create temp table lsx on commit drop as
        select app.uuid_v7() as id, g, (g % 4)::smallint + 1 as entity_id,
               case when g <= 40 then 'active' when g <= 4000 then 'offboarded' else 'active' end
                 as status, g <= 4000 as gone
          from generate_series(1, ${PEOPLE}::int) g`;
      await tx`insert into principals (id, kind, display_name) select id, 'user', 'LSX ' || g from lsx`;
      await tx`insert into users (id, name, email, email_verified, status)
               select id, 'LSX ' || g, 'lsx-' || g || '@shakti.test', true, status from lsx`;
      await tx`insert into user_entity_roles (id, user_id, entity_id, role_id)
               select app.uuid_v7(), x.id, x.entity_id, r.id
                 from lsx x join roles r on r.key = 'store_manager'`;
      await tx`insert into employees (id, entity_id, user_id, name, joined_on, active, left_on, created_by)
               select app.uuid_v7(), x.entity_id, x.id, 'LSX ' || x.g, '2020-04-01', not x.gone,
                      case when x.gone then '2026-06-30'::date end, x.id
                 from lsx x`;
    }),
  );
  await asMigrator(async (m) => {
    for (const t of ['principals', 'users', 'user_entity_roles', 'employees']) {
      await m.unsafe(`analyze ${t}`);
    }
    const [body] = await m<{ src: string }[]>`
      select prosrc as src from pg_proc where proname = 'left_staff'`;
    const leftStaff = (body?.src ?? '')
      .replaceAll('p_entity', '1::smallint')
      .replaceAll('p_day', `'${DAY}'::date`);
    const [people] = await m<{ src: string }[]>`
      select prosrc as src from pg_proc where proname = 'left_people'`;
    print(
      "app.left_people(): one company's, asked by left_staff()",
      await m.unsafe(
        `explain (analyze, buffers) ${(people?.src ?? '')
          .replaceAll('p_entity', '1::smallint')
          .replaceAll('p_day', `'${DAY}'::date`)}`,
      ),
    );
    print(
      "app.left_staff(): one company's",
      await m.unsafe(`explain (analyze, buffers) ${leftStaff}`),
    );
  });
  const rows = await withRequestContext(
    principalFor('executive'),
    {},
    ({ tx }) =>
      tx.execute(
        sql`explain (analyze, buffers) ${leftSignInsSql({ day: DAY, markedBefore: null }, 101)}`,
      ),
    { readOnly: true },
  );
  print(
    'listLeftSignIns(): the four companies, as an Executive',
    rows as unknown as Record<string, string>[],
  );
} finally {
  await remove();
  await closeDb();
}
