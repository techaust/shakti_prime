// The plan of HR › Shifts' count of people (docs/03-roadmap-appendix/phase5.md §5), in the way of
// `attendance-review-explain.ts`:
// `pnpm --filter @shakti/domain exec tsx tests/spike/hr-settings-explain.ts`.
// Fills the local database with 2,000 made-up people in each of the four companies (names under
// `EHS `), on twelve shifts of their company and four of the group's, one in ten gone and one in
// thirty with no shift, with fresh statistics; then prints `EXPLAIN (ANALYZE, BUFFERS)` of the
// statement `countShiftPeople()` itself runs, as HR and the Executive with every company and with
// one, and the time of the read called twenty times. Removes what it made at the end. Local
// database only (prepareDatabase refuses any other host). Not part of CI.
import type { Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  ALL_ENTITY_IDS,
  asMigrator,
  closeDb,
  createTestPrincipal,
  prepareDatabase,
  principalFor,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import { executeQuery } from '../../src/command/execute';
import { countShiftPeople } from '../../src/queries/hr/settings';

const PEOPLE = 2_000;
const NAME = 'EHS ';
const TIMES = 20;

async function remove(): Promise<void> {
  await asMigrator(async (m) => {
    await m`delete from employees where name like ${`${NAME}%`}`;
    await m`delete from shifts where name like ${`${NAME}%`}`;
    await m`analyze employees, shifts`;
  });
}

async function seed(by: string): Promise<void> {
  await remove();
  await asMigrator(async (m) => {
    await m`
      insert into shifts (id, entity_id, name, start_time, end_time, lunch_min, grace_min,
                          weekly_off_days, created_by)
      select app.uuid_v7(), c, ${NAME} || coalesce(c, 0) || ' ' || n, '08:15', '16:45', 20, 5,
             '{3}', ${by}
        from unnest(array[1, 2, 3, 4, null]::smallint[]) c,
             lateral generate_series(1, case when c is null then 4 else 12 end) n`;
    await m`
      insert into employees (id, entity_id, name, joined_on, shift_id, active, left_on, created_by)
      select app.uuid_v7(), c, ${NAME} || c || ' ' || g, '2031-01-01',
             case when g % 30 = 1 then null
                  else s.ids[1 + (hashtext(c || ' ' || g) & 65535) % cardinality(s.ids)] end,
             g % 10 <> 0, case when g % 10 = 0 then date '2031-06-30' end, ${by}
        from unnest(${[...ALL_ENTITY_IDS]}::smallint[]) c,
             lateral (select array_agg(id) as ids from shifts
                       where name like ${`${NAME}%`} and (entity_id = c or entity_id is null)) s,
             generate_series(1, ${PEOPLE}::int) g`;
    await m`analyze employees, shifts`;
  });
}

/** The plan of the read's own statement, prepended with `explain` on its way to the database. */
async function explain(label: string, who: Principal, entityIds: number[]): Promise<void> {
  await executeQuery(who, { entityIds }, async (ctx) => {
    const explained: string[] = [];
    const execute = async (query: SQL) => {
      const rows = (await ctx.tx.execute(
        sql`explain (analyze, buffers) ${query}`,
      )) as unknown as Record<string, string>[];
      explained.push(...rows.flatMap((r) => Object.values(r)));
      return [{ shifts: [], withoutShift: 0 }];
    };
    await countShiftPeople({
      principal: ctx.principal,
      tx: { execute } as unknown as RequestContext['tx'],
    });
    process.stdout.write(`\n=== ${label} ===\n${explained.join('\n')}\n`);
  });
  const took: number[] = [];
  for (let i = 0; i < TIMES; i++) {
    const from = performance.now();
    await executeQuery(who, { entityIds }, countShiftPeople);
    took.push(performance.now() - from);
  }
  took.sort((a, b) => a - b);
  const at = (share: number) => (took[Math.floor((TIMES - 1) * share)] ?? 0).toFixed(1);
  process.stdout.write(`the read, ${String(TIMES)} times: p50 ${at(0.5)} ms, p95 ${at(0.95)} ms\n`);
}

async function main(): Promise<void> {
  await prepareDatabase();
  const hr = await createTestPrincipal('hr_admin');
  await seed(hr.id);
  const [rows] = await asMigrator(
    (m) => m`select (select count(*)::int from employees) as people,
                    (select count(*)::int from shifts) as shifts`,
  );
  process.stdout.write(`\nrows: ${JSON.stringify(rows)}\n`);
  await explain('HR, every company', hr, [...ALL_ENTITY_IDS]);
  await explain('HR, one company chosen', hr, [3]);
  await explain('the Executive, every company', principalFor('executive'), [...ALL_ENTITY_IDS]);
  const answer = await executeQuery(hr, { entityIds: [3] }, countShiftPeople);
  process.stdout.write(
    `\none company: ${String(answer.shifts.length)} shifts, ${String(
      answer.shifts.reduce((sum, s) => sum + s.people, 0),
    )} people on them, ${String(answer.withoutShift)} with none\n`,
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
