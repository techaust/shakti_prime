import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { afterAll, afterEach, beforeAll, describe, expect, it, type TestContext } from 'vitest';
import { seedDatabase } from '../../seeds/seed-database';
import { APP_SCHEMAS } from '../../src/app-schemas';
import { makeRoom } from '../../src/clean-start/back';
import { locksNeeded } from '../../src/clean-start/database';
import { KEPT_SCHEMAS } from '../../src/clean-start/known';
import { lookAhead } from '../../src/clean-start/look';
import { cleanStart } from '../../src/clean-start/run';
import { PRE_LAUNCH_MARK } from '../../src/database-marks';
import { LOGIN_ROLES } from '../../src/login-roles';
import { migrateDatabase } from '../../src/migrate-database';
import { closeDb, entityMatrixFixture } from '../../src/testing/index';
import {
  closeAppDatabase,
  newerMigrations,
  openAppDatabase,
  rehearsalMigrations,
  rehearsalTools,
  rehearse,
  useMigrationsFolder,
  type AppDatabase,
  type Rehearsal,
} from './support/clean-start-rehearsal';
import { databaseSnapshot } from './support/database-snapshot';

// The clean start with the real part that empties, on whole databases of the app: one full of
// made-up rows is emptied, and must then be, line by line, what a database made on a first day is.

/** The app's schemas, the one it keeps beside Supabase's Realtime, and Supabase's own two. */
const ALL = [...APP_SCHEMAS, ...KEPT_SCHEMAS, 'auth', 'realtime'];

const migrations = rehearsalMigrations();
const open: AppDatabase[] = [];
const runs: Rehearsal[] = [];
let firstDay: string[];

const database = async () => {
  const made = await openAppDatabase();
  open.push(made);
  return made;
};
/** Everything but what no two databases share: their names, the times and random numbers. */
const lines = async (of: AppDatabase) =>
  (await databaseSnapshot(of.sql, ALL, 'dateless'))
    // The day of the clean start stands where a first day has PostgreSQL's own words; the comment is
    // looked at by itself, and the rest of both lines, their rights among it, is compared.
    .map((line) =>
      line.replace(/ \| (standard public schema|shakti: started fresh on [\d-]+)$/, ''),
    )
    .map((line) => line.replaceAll(of.name, '<this database>'))
    .map((line) => line.replace(/^(rows: public\.retention_runs \| \d+) .*/, '$1'));
const differences = (a: readonly string[], b: readonly string[]) => {
  const [inA, inB] = [new Set(a), new Set(b)];
  return {
    gone: a.filter((line) => !inB.has(line)),
    come: b.filter((line) => !inA.has(line)),
  };
};
const SAME = { gone: [], come: [] };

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
  // Two first days differ in nothing that is compared, so any difference below is the tool's.
  expect(differences(firstDay, await lines(await database()))).toEqual(SAME);
}, 120_000);
afterEach(async () => {
  for (const run of runs.splice(0)) await run.standIns.close();
  // The logins are the whole server's: a test that failed half way must not bar the next one's.
  for (const role of LOGIN_ROLES) await open[0]?.sql.unsafe(`alter role ${role} login`);
});
afterAll(async () => {
  useMigrationsFolder(undefined);
  for (const made of open) await closeAppDatabase(made);
  migrations.remove();
  await closeDb();
}, 60_000);

/** Where the run is cut: after a line it says, or inside a part of its work. */
const CUTS = [
  'emptied',
  'signed-out',
  'inside clear',
  'cleared',
  'inside migrate',
  'migrated',
  'seeded',
  'files',
  'last',
] as const;

/** The server ends the statement of a run that was cut off by itself; until then a run is refused. */
async function untilQuiet(on: AppDatabase): Promise<void> {
  for (let i = 0; i < 300; i += 1) {
    const [row] = await on.sql<{ n: number }[]>`
      select count(*)::int as n from pg_locks l
       where l.locktype = 'advisory'
         and l.database = (select oid from pg_database where datname = current_database())`;
    if (row?.n === 0) return;
    await new Promise((done) => setTimeout(done, 200));
  }
  throw new Error('a run that was cut off still holds the database');
}

/** A run in a process of its own that ends there by SIGKILL, so nothing on the way out tidies up. */
async function cutAt(point: string, run: Rehearsal, on: AppDatabase): Promise<void> {
  await untilQuiet(on);
  const here = dirname(fileURLToPath(import.meta.url));
  const child = spawn(
    process.execPath,
    ['--import', 'tsx', join(here, 'support/clean-start-rehearsal-child.ts')],
    {
      cwd: join(here, '../..'),
      stdio: ['ignore', 'inherit', 'pipe'],
      env: {
        ...process.env,
        REHEARSAL: JSON.stringify({ spec: run.spec, point, folder: migrations.folder }),
      },
    },
  );
  let stderr = '';
  child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
  const signal = await new Promise((done) =>
    child.on('close', (_code, by) => {
      done(by);
    }),
  );
  expect({ point, signal, stderr }).toEqual({ point, signal: 'SIGKILL', stderr: '' });
}

const start = async (on: AppDatabase) => {
  const run = await rehearse(on);
  runs.push(run);
  return run;
};

/**
 * A copy made by PostgreSQL's own `pg_dump`, as the backup makes it, and the tools that read it. A
 * computer without the PostgreSQL 17 tools proves nothing here, and the test says so instead.
 */
function realCopy(full: AppDatabase, run: Rehearsal, context: TestContext) {
  const folder = process.env.PG_TOOLS ?? '';
  const program = (name: string) => (folder === '' ? name : join(folder, name));
  const dump = spawnSync(
    program('pg_dump'),
    [
      `--dbname=${full.url}`,
      '--format=custom',
      '--compress=9',
      ...APP_SCHEMAS.map((schema) => `--schema=${schema}`),
    ],
    { maxBuffer: 1 << 28, env: { ...process.env, TZ: 'UTC0' } },
  );
  if (dump.status !== 0) {
    console.warn('NOT PROVED HERE: a real copy needs PostgreSQL 17’s pg_dump and pg_restore.');
    context.skip('NOT PROVED HERE: name the folder of the PostgreSQL 17 tools in PG_TOOLS.');
  }
  const { line, file } = run.standIns.keep(dump.stdout);
  return {
    tools: rehearsalTools({ ...run.spec, copyLine: line, pgTools: folder }),
    copy: file,
    program,
  };
}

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
    expect(differences(firstDay, after)).toEqual(SAME);
    // The comparison sees one: the rows it was full of.
    expect(differences(firstDay, filled).come.length).toBeGreaterThan(150);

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

  it('does on this database what it does on a hosted project: the live screens’ rules are there, and stay', async () => {
    const full = await database();
    const rules = async () =>
      full.sql<{ name: string }[]>`
        select policyname as name from pg_policies where schemaname = 'realtime' order by 1`;
    expect((await rules()).map(({ name }) => name)).toEqual([
      'bos_entity_channel_listen',
      'bos_user_channel_listen',
    ]);
    const run = await start(full);
    expect(await lookAhead(run.tools)).toEqual([]);
    await cleanStart(run.tools);
    expect(await rules()).toHaveLength(2);
    expect(differences(firstDay, await lines(full))).toEqual(SAME);
  }, 180_000);

  it('refuses a job nobody knows, asks for its own nine, and drops no table with a record in it', async () => {
    const full = await database();
    const run = await start(full);
    await full.sql`select cron.schedule('by-hand', '* * * * *', 'select 1')`;
    const looked = await lookAhead(run.tools);
    expect(looked.map(({ code }) => code)).toEqual(['stranger']);
    expect(looked[0]?.message).toContain('the job by-hand');
    await expect(cleanStart(run.tools)).rejects.toMatchObject({ code: 'stranger' });
    await full.sql`select cron.unschedule(jobid) from cron.job where jobname = 'by-hand'`;

    const { empty, clear, problems } = run.tools.work;
    const jobs = async (on: postgres.ISql) =>
      (await on<{ n: number }[]>`select count(*)::int as n from cron.job`)[0]?.n;
    expect(await jobs(full.sql)).toBeGreaterThan(8);
    // None may run on tables that are going.
    run.tools.work.empty = async (tx) => {
      await empty(tx);
      expect(await jobs(tx)).toBe(0);
    };
    // Written by the owner's own login once the first tables have gone.
    let rounds = 0;
    run.tools.work.clear = (transaction) =>
      clear((step) =>
        transaction(async (tx) => {
          rounds += 1;
          if (rounds === 4) {
            await full.sql`insert into feature_flags (id, key, enabled)
                             values (gen_random_uuid(), 'by.hand', false)`;
          }
          return step(tx);
        }),
      );
    const written = await cleanStart(run.tools).catch((error: unknown) => error);
    expect(written).toMatchObject({ code: 'written-behind', detail: 'public.feature_flags' });
    expect(await full.sql`select from feature_flags`).toHaveLength(1);

    // The next run asks for its number. One job less at its end is not a first day.
    run.tools.work.clear = clear;
    run.tools.work.problems = async (tx) => {
      await tx`select cron.unschedule(jobid) from cron.job where jobname = 'audit-logs-detach'`;
      return problems(tx);
    };
    run.lines.length = 0;
    const lacking = await cleanStart(run.tools).catch((error: unknown) => error);
    expect(lacking).toMatchObject({
      code: 'not-first-day',
      detail: 'jobs are not scheduled: audit-logs-detach',
    });
    expect(run.lines.join('\n')).toContain('public.feature_flags: 1');
    run.tools.work.problems = problems;
    await cleanStart(run.tools);
    expect(differences(firstDay, await lines(full))).toEqual(SAME);
  }, 240_000);

  it('is ended by the next run wherever it is cut, between any two steps and inside them', async () => {
    const full = await database();
    await fill(full);
    const run = await start(full);
    const barred = async () => {
      const [row] = await full.sql<{ n: number; note: string | null }[]>`
        select (select count(*)::int from pg_roles
                 where rolname = any (${[...LOGIN_ROLES]}) and not rolcanlogin) as n,
               shobj_description(oid, 'pg_database') as note
          from pg_database where datname = current_database()`;
      return { logins: row?.n, noted: row?.note?.startsWith('shakti clean start under way: ') };
    };
    for (const point of CUTS) {
      await cutAt(point, run, full);
      expect({ point, ...(await barred()) }).toEqual({
        point,
        logins: LOGIN_ROLES.length,
        noted: true,
      });
    }
    await untilQuiet(full);
    await cleanStart(run.tools);
    expect(differences(firstDay, await lines(full))).toEqual(SAME);
    expect(await barred()).toEqual({ logins: 0, noted: undefined });
  }, 420_000);

  it('has one way out when a release ran over a stopped run: back, from that release', async () => {
    const full = await database();
    const run = await start(full);
    run.tools.work.migrate = () => Promise.reject(new Error('stopped'));
    await expect(cleanStart(run.tools)).rejects.toMatchObject({ code: 'work-failed' });
    const newer = newerMigrations(migrations.folder);
    const tools = () => rehearsalTools(run.spec);
    try {
      useMigrationsFolder(newer.folder);
      await migrateDatabase({ url: full.url, env: {}, quiet: true });
      await seedDatabase(full.url, {});
      // Neither the old commit nor the new one makes again what was emptied.
      await expect(cleanStart(tools())).rejects.toMatchObject({ code: 'other-migrations' });
      useMigrationsFolder(migrations.folder);
      await expect(cleanStart(tools())).rejects.toMatchObject({ code: 'other-migrations' });
      await expect(makeRoom(tools())).rejects.toMatchObject({
        code: 'stranger',
        detail: 'the table or view public.of_a_newer_release',
      });
      useMigrationsFolder(newer.folder);
      await makeRoom(tools());
      const [left] = await full.sql<{ n: number }[]>`
        select count(*)::int as n from pg_tables where schemaname = any (${[...APP_SCHEMAS]})`;
      expect(left?.n).toBe(0);
    } finally {
      useMigrationsFolder(migrations.folder);
      newer.remove();
    }
  }, 180_000);

  it('opens a real copy, made by PostgreSQL’s own tool as the backup makes it', async (context) => {
    const full = await database();
    await fill(full);
    const run = await start(full);
    const { tools } = realCopy(full, run, context);
    await cleanStart(tools);
    expect(differences(firstDay, await lines(full))).toEqual(SAME);
  }, 180_000);

  it('can be undone: the runbook’s way back, line by line, brings back every row to the microsecond', async (context) => {
    const full = await database();
    await fill(full);
    const run = await start(full);
    const { tools, copy, program } = realCopy(full, run, context);
    const was = await databaseSnapshot(full.sql, ALL, 'exact');
    await cleanStart(tools);

    // 1. Room is made; the site is still shut and the logins are barred.
    await makeRoom(tools);
    // 2. The copy goes in whole or not at all, without the four things every database has already.
    const listed = spawnSync(program('pg_restore'), ['--list', copy], { maxBuffer: 1 << 28 });
    const list = `${copy}.list`;
    writeFileSync(
      list,
      listed.stdout
        .toString()
        .split('\n')
        .filter((line) => !/ SCHEMA - public | DEFAULT ACL .* supabase_admin$/.test(line))
        .join('\n'),
    );
    const put = spawnSync(
      program('pg_restore'),
      [
        `--dbname=${full.url}`,
        '--single-transaction',
        '--no-owner',
        '--role=postgres',
        `--use-list=${list}`,
        copy,
      ],
      { maxBuffer: 1 << 28 },
    );
    expect({ status: put.status, stderr: put.stderr.toString() }).toEqual({
      status: 0,
      stderr: '',
    });
    // 3. The runbook's statements: the day of the clean start off, the owner's mark on, the logins in.
    for (const statement of [
      'comment on schema public is null',
      `comment on database ${full.name} is '${PRE_LAUNCH_MARK}'`,
      ...LOGIN_ROLES.map((role) => `alter role ${role} login`),
    ]) {
      await full.sql.unsafe(statement);
    }
    const plain = (all: string[]) =>
      all.map((line) =>
        // PostgreSQL sets the brackets of `a and b and c` anew when it reads a rule back.
        /^(constraint|policy): /.test(line)
          ? line.replace(/[()]/g, '')
          : line.replace(/^(schema: public .*) \| standard public schema$/, '$1'),
      );
    const now = await databaseSnapshot(full.sql, ALL, 'exact');
    expect(differences(plain(was), plain(now))).toEqual(SAME);
    // The clean start could run again on it, as before.
    expect(await lookAhead(tools)).toEqual([]);
  }, 240_000);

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
