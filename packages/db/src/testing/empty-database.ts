// A database of its own with the migrations and the seed alone: a group that has only just begun,
// with no item, no hub and nobody but whom the caller adds. The suites' and the journeys' shared
// database can never stand for it, since items, hubs, vendors and GST rates belong to every company.
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { runSeeds } from '../../seeds/index';
import { connectionOptions } from '../connection';
import { requireEnv } from '../env';
import { assertLocalDatabase } from './local-database';

const migrationsFolder = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'migrations');

const ADDRESSES = [
  'DATABASE_URL',
  'DATABASE_URL_MIGRATOR',
  'DATABASE_URL_AUTH',
  'DATABASE_URL_OUTBOX',
  'DATABASE_URL_READER',
  'DATABASE_URL_WEBHOOKS',
] as const;

const PG_CRON = 'create extension if not exists pg_cron with schema pg_catalog;';
/**
 * pg_cron lives in one database of a server, so here its jobs are written down and never run: the
 * few functions of it that the migrations call.
 */
const CRON_ON_PAPER = `
create schema if not exists cron;
create table cron.job (jobid bigserial primary key, schedule text, command text,
  nodename text default 'localhost', nodeport int default 5432, database text default current_database(),
  username text default current_user, active boolean default true, jobname text unique);
create table cron.job_run_details (jobid bigint, runid bigserial, job_pid int, database text, username text,
  command text, status text, return_message text, start_time timestamptz, end_time timestamptz);
create function cron.schedule(job_name text, s text, c text) returns bigint language sql as $x$
  insert into cron.job (jobname, schedule, command) values (job_name, s, c)
  on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command
  returning jobid $x$;
create function cron.alter_job(job_id bigint, schedule text default null, command text default null,
  database text default null, username text default null, active boolean default null)
  returns void language sql as $x$
  update cron.job j set command = coalesce($3, j.command), schedule = coalesce($2, j.schedule)
   where j.jobid = $1 $x$;
create function cron.unschedule(job_name text) returns boolean language sql as $x$
  delete from cron.job where jobname = job_name returning true $x$;`;

/** The migrations as they are, in a folder of their own, but for pg_cron. */
function migrationsWithoutCron(): string {
  const folder = mkdtempSync(join(tmpdir(), 'shakti-migrations-'));
  cpSync(migrationsFolder, folder, { recursive: true });
  const file = join(folder, '0033_audit_logs_rls.sql');
  const text = readFileSync(file, 'utf8');
  if (!text.includes(PG_CRON)) throw new Error('pg_cron is not made where it was');
  writeFileSync(file, text.replace(PG_CRON, CRON_ON_PAPER));
  return folder;
}

const inDatabase = (address: string, name: string): string => {
  const url = new URL(address);
  url.pathname = `/${name}`;
  return url.href;
};

/**
 * Makes the database `name` anew on this machine's server and points this process at it: every
 * address of the environment names it from here on, so nothing may have opened a connection yet.
 * The roles are the server's own, so the shared database is migrated first (`prepareDatabase()`).
 * Answers the addresses, for a server started beside.
 */
export async function makeEmptyDatabase(name: string): Promise<Record<string, string>> {
  if (!/^[a-z][a-z_]{2,40}$/.test(name)) throw new Error(`not a database's name: ${name}`);
  const shared = requireEnv('DATABASE_URL_MIGRATOR');
  assertLocalDatabase(shared);
  const server = postgres(shared, { max: 1, prepare: false });
  try {
    await server.unsafe(`drop database if exists ${name} with (force)`);
    await server.unsafe(`create database ${name}`);
  } finally {
    await server.end();
  }
  const addresses = Object.fromEntries(
    ADDRESSES.flatMap((key) => {
      const address = process.env[key];
      return address === undefined || address === '' ? [] : [[key, inDatabase(address, name)]];
    }),
  );
  Object.assign(process.env, addresses);
  const url = requireEnv('DATABASE_URL_MIGRATOR');
  const folder = migrationsWithoutCron();
  const sql = postgres(url, {
    ...connectionOptions(url, 'shakti-empty'),
    max: 1,
    prepare: false,
    onnotice: () => undefined,
  });
  try {
    await migrate(drizzle(sql), { migrationsFolder: folder });
  } finally {
    await sql.end();
    rmSync(folder, { recursive: true, force: true });
  }
  await runSeeds();
  return addresses;
}
