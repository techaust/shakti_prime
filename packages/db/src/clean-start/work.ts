import type postgres from 'postgres';
import { migrateDatabase, verifyMigrations } from '../migrate-database';
import { seedDatabase } from '../../seeds/seed-database';
import { APP_SCHEMAS } from '../app-schemas';
import { appObjects, madeByMigrations, migrationTexts, type AppObject } from './known';
import { refuse } from './refusal';
import type { CleanStartWork } from './run';

type Environment = Readonly<Record<string, string | undefined>>;

/** The jobs the app's migrations schedule. pg_cron keeps them in a schema of its own. */
const appJobs = () =>
  [...madeByMigrations(migrationTexts())]
    .filter((name) => name.startsWith('job '))
    .map((name) => name.slice('job '.length));

async function cronThere(tx: postgres.ISql): Promise<boolean> {
  const [row] = await tx<{ there: boolean }[]>`select to_regclass('cron.job') is not null as there`;
  return row?.there === true;
}

/**
 * Takes every row out of every table of the app, in the one transaction that also bars the logins
 * and leaves the note: after it there is nothing left that anybody could lose. The tables go
 * afterwards, a few at a time (`dropNext`), because dropping them all in one transaction needs about
 * twice the locks a server is set up for, while this needs a third of them.
 */
async function emptyTables(tx: postgres.TransactionSql): Promise<void> {
  if (await cronThere(tx)) {
    // No job of the app may run on tables that are going. The migrations schedule them again.
    await tx`select cron.unschedule(jobid) from cron.job
              where database = current_database() and jobname = any (${appJobs()})`;
  }
  // The ledgers refuse to be emptied by a trigger, which only the tables' owner may turn off.
  const guarded = await tx<{ name: string }[]>`
    select distinct t.tgrelid::regclass::text as name
      from pg_trigger t join pg_class c on c.oid = t.tgrelid
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = any (${[...APP_SCHEMAS]}) and not t.tgisinternal and (t.tgtype & 32) <> 0`;
  for (const { name } of guarded) await tx.unsafe(`alter table ${name} disable trigger user`);
  const tables = (await appObjects(tx)).filter((object) => object.kind === 'table');
  if (tables.length > 0) {
    await tx.unsafe(`truncate table ${tables.map((table) => table.name).join(', ')}`);
  }
}

/** How many objects one transaction drops: each takes its indexes, constraints and rules with it. */
const AT_ONCE: Record<AppObject['kind'], number> = {
  view: 20,
  table: 10,
  routine: 100,
  sequence: 50,
  type: 50,
};
const ORDER: readonly AppObject['kind'][] = ['view', 'table', 'routine', 'sequence', 'type'];

/**
 * Drops the next few things the app made, and answers whether it dropped any. Views before the
 * tables they read, tables before the functions their defaults and rules call; `cascade` reaches only
 * what stands on them, the app's rules on Supabase's own tables included. An extension's objects are
 * not the app's and stay. The schemas go last, and only when nothing is left in them.
 */
async function dropNext(tx: postgres.TransactionSql): Promise<boolean> {
  const objects = await appObjects(tx);
  for (const kind of ORDER) {
    const some = objects.filter((object) => object.kind === kind).slice(0, AT_ONCE[kind]);
    if (some.length === 0) continue;
    for (const { drop } of some) await tx.unsafe(`${drop} cascade`);
    return true;
  }
  const schemas = await tx<{ name: string }[]>`
    select format('%I', nspname) as name from pg_namespace
     where nspname = any (${[...APP_SCHEMAS]}) and nspname <> 'public'`;
  // Without `cascade`: something in one of them that is on no list stops the run here.
  for (const { name } of schemas) await tx.unsafe(`drop schema ${name}`);
  return schemas.length > 0;
}

/** More rounds than the whole app needs; past it something comes back as fast as it is dropped. */
const ROUNDS = 500;

/** What empties production's database and makes it again, for the database at `url`. */
export function cleanStartWork(url: string, env: Environment): CleanStartWork {
  return {
    empty: emptyTables,
    async clear(transaction) {
      for (let round = 0; round < ROUNDS; round += 1) {
        if (!(await transaction(dropNext))) return;
      }
      refuse('work-failed', 'the tables could not all be removed');
    },
    migrate: () => migrateDatabase({ url, env, quiet: true }),
    seed: () => seedDatabase(url, env),
    async problems(tx) {
      const problems = await verifyMigrations(tx);
      if (await cronThere(tx)) {
        const jobs = await tx<{ name: string }[]>`
          select jobname as name from cron.job where database = current_database() and active`;
        const there = new Set(jobs.map((job) => job.name));
        const lacking = appJobs().filter((job) => !there.has(job));
        if (lacking.length > 0) problems.push(`jobs are not scheduled: ${lacking.join(', ')}`);
      }
      const [seeded] = await tx<{ companies: number; roles: number; rights: number }[]>`
        select (select count(*)::int from public.entities) as companies,
               (select count(*)::int from public.roles) as roles,
               (select count(*)::int from public.role_permissions) as rights`;
      if (seeded === undefined || Math.min(seeded.companies, seeded.roles, seeded.rights) === 0) {
        problems.push('the companies, the roles or their rights are not in place');
      }
      return problems;
    },
  };
}
