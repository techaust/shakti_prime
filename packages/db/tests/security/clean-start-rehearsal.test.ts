import postgres from 'postgres';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { APP_SCHEMAS } from '../../src/app-schemas';
import { locksNeeded } from '../../src/clean-start/database';
import { cleanStart } from '../../src/clean-start/run';
import { LOGIN_ROLES } from '../../src/login-roles';
import { closeDb, entityMatrixFixture } from '../../src/testing/index';
import {
  closeAppDatabase,
  openAppDatabase,
  rehearsalMigrations,
  rehearse,
  useMigrationsFolder,
  type AppDatabase,
  type Rehearsal,
} from './support/clean-start-rehearsal';
import { databaseSnapshot } from './support/database-snapshot';

// The clean start with the real part that empties, on whole databases of the app: one full of
// made-up rows is emptied, and must then be, line by line, what a database made on a first day is.

const migrations = rehearsalMigrations();
const open: AppDatabase[] = [];
const runs: Rehearsal[] = [];
let firstDay: string[];

const database = async () => {
  const made = await openAppDatabase();
  open.push(made);
  return made;
};
/** Everything but the times, which no two databases share, and the numbers a sequence gave out. */
const lines = async (of: AppDatabase) =>
  (await databaseSnapshot(of.sql, [...APP_SCHEMAS, 'cron'], 'dateless')).filter(
    // The day of the clean start stands where a first day has nothing; it is looked at by itself.
    (line) => !line.startsWith('schema: public |') && !line.startsWith('database: '),
  );

/** The suites' own rows in every table that belongs to a company, written into this database. */
async function fill(into: AppDatabase): Promise<void> {
  const kept = process.env.DATABASE_URL_MIGRATOR;
  process.env.DATABASE_URL_MIGRATOR = into.url;
  try {
    await entityMatrixFixture();
  } finally {
    process.env.DATABASE_URL_MIGRATOR = kept;
  }
}

beforeAll(async () => {
  useMigrationsFolder(migrations.folder);
  firstDay = await lines(await database());
}, 120_000);
afterEach(async () => {
  for (const run of runs.splice(0)) await run.standIns.close();
});
afterAll(async () => {
  useMigrationsFolder(undefined);
  for (const made of open) await closeAppDatabase(made);
  migrations.remove();
  await closeDb();
}, 60_000);

const start = async (on: AppDatabase) => {
  const run = await rehearse(on);
  runs.push(run);
  return run;
};

describe('the rehearsal', () => {
  it('leaves, line by line, what a first day makes: structure, rights, rules, functions, jobs and rows', async () => {
    const full = await database();
    await fill(full);
    const filled = await lines(full);
    const held = filled.filter((line) => /^rows: \S+ \| [1-9]/.test(line)).length;
    expect(held).toBeGreaterThan(150);

    const run = await start(full);
    await cleanStart(run.tools);
    const after = await lines(full);
    expect(after.length).toBeGreaterThan(5000);
    expect(after.filter((line) => !firstDay.includes(line))).toEqual([]);
    expect(firstDay.filter((line) => !after.includes(line))).toEqual([]);

    const [left] = await full.sql<{ mark: string | null; day: string }[]>`
      select shobj_description(oid, 'pg_database') as mark,
             obj_description('public'::regnamespace) as day
        from pg_database where datname = current_database()`;
    expect(left?.mark).toBeNull();
    expect(left?.day).toMatch(/^shakti: started fresh on /);
    const logins = await full.sql<{ n: number }[]>`
      select count(*)::int as n from pg_roles
       where rolname = any (${[...LOGIN_ROLES]}) and rolcanlogin`;
    expect(logins[0]?.n).toBe(LOGIN_ROLES.length);
  }, 180_000);

  it('takes no more locks in its one transaction than it says it needs, and few while it drops', async () => {
    const full = await database();
    const run = await start(full);
    const watcher = postgres(full.url, { max: 1 });
    const held = async () => {
      const [row] = await watcher<{ n: number }[]>`
        select count(*)::int as n from pg_locks l join pg_stat_activity a using (pid)
         where a.application_name = 'shakti-clean-start' and a.datname = current_database()`;
      return row?.n ?? 0;
    };
    const need = await locksNeeded(full.sql);
    const { empty, clear } = run.tools.work;
    let emptying = 0;
    let dropping = 0;
    run.tools.work.empty = async (tx) => {
      await empty(tx);
      emptying = await held();
    };
    run.tools.work.clear = (transaction) =>
      clear((step) =>
        transaction(async (tx) => {
          const more = await step(tx);
          dropping = Math.max(dropping, await held());
          return more;
        }),
      );
    try {
      await cleanStart(run.tools);
    } finally {
      await watcher.end();
    }
    expect(emptying).toBeGreaterThan(1000);
    expect(emptying).toBeLessThanOrEqual(need);
    expect(dropping).toBeLessThan(emptying);
  }, 180_000);
});
