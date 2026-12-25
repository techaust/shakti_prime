// The rehearsal of the clean start: whole databases of the app, made by every migration and the seed
// on this computer's Postgres, and the real tool with the real part that empties. Three things stand
// in: the scheduler, whose extension exists only in the database `postgres` (a table and the three
// functions the migrations call); what Supabase puts beside the app on a hosted project alone, so
// that each migration does here all that it does there; and what stands around a run
// (`openStandIns`).
import { randomBytes } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import postgres from 'postgres';
import { seedDatabase } from '../../../seeds/seed-database';
import type { CleanStartTools } from '../../../src/clean-start/run';
import { cleanStartTools } from '../../../src/clean-start/tools';
import { PRE_LAUNCH_MARK } from '../../../src/database-marks';
import { requireEnv } from '../../../src/env';
import { LOGIN_ROLES } from '../../../src/login-roles';
import { migrateDatabase } from '../../../src/migrate-database';
import { migrationsFolder, useMigrationsFolder } from '../../../src/migrations-folder';
import { assertLocalDatabase } from '../../../src/testing/local-database';
import { agree, emptyFolder, openStandIns, type StandIns } from './clean-start-bench';

const SCHEDULER = `
  create schema cron;
  create table cron.job (jobid bigserial primary key, schedule text not null, command text not null,
    database text default current_database(), username text default current_user,
    active boolean default true, jobname text unique);
  create table cron.job_run_details (jobid bigint, runid bigserial primary key, database text,
    username text, command text, status text, return_message text, start_time timestamptz,
    end_time timestamptz);
  create function cron.schedule(name text, at text, run text) returns bigint language sql as
    $$ insert into cron.job (jobname, schedule, command) values (name, at, run)
       on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command
       returning jobid $$;
  create function cron.unschedule(id bigint) returns boolean language sql as
    $$ delete from cron.job where jobid = id returning true $$;
  create function cron.alter_job(job_id bigint, schedule text default null, command text default null,
    database text default null, username text default null, active boolean default null)
    returns void language sql as
    $$ update cron.job j set schedule = coalesce($2, j.schedule), command = coalesce($3, j.command),
         active = coalesce($6, j.active) where j.jobid = $1 $$;`;

/** What the migrations ask for with `to_regclass` and its like, and what a person may have beside it. */
const SUPABASE = `
  create schema auth;
  create schema realtime;
  grant usage on schema auth, realtime to authenticated;
  create table auth.users (id uuid primary key, email text);
  insert into auth.users values ('00000000-0000-4000-8000-000000000001', 'demo.asha@example.com');
  create function auth.jwt() returns jsonb language sql stable as
    $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
  create table realtime.messages (id uuid not null default gen_random_uuid(), topic text not null,
    extension text not null, payload jsonb, event text, private boolean default false,
    inserted_at timestamp not null default now(), primary key (id, inserted_at))
    partition by range (inserted_at);
  create table realtime.messages_default partition of realtime.messages default;
  alter table realtime.messages enable row level security;
  grant select, insert on realtime.messages to authenticated;
  create function realtime.topic() returns text language sql stable as
    $$ select nullif(current_setting('realtime.topic', true), '') $$;
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
    returns void language sql as $$ insert into realtime.messages (payload, event, topic, private, extension)
      values ($1, $2, $3, $4, 'broadcast') $$;`;

const EXTENSION = 'create extension if not exists pg_cron with schema pg_catalog;';

/** The app's migrations with the one line taken out that no database but `postgres` can run. */
export function rehearsalMigrations(): { folder: string; remove: () => void } {
  const folder = mkdtempSync(join(tmpdir(), 'clean-start-migrations-'));
  cpSync(migrationsFolder(), folder, { recursive: true });
  const file = join(folder, '0033_audit_logs_rls.sql');
  const text = readFileSync(file, 'utf8');
  if (text.split(EXTENSION).length !== 2) throw new Error('the scheduler is made elsewhere now');
  writeFileSync(file, text.replace(EXTENSION, 'select 1;'));
  return {
    folder,
    remove: () => {
      rmSync(folder, { recursive: true, force: true });
    },
  };
}

/** Those migrations and one more, as a release that came later has them. */
export function newerMigrations(from: string): { folder: string; remove: () => void } {
  const folder = mkdtempSync(join(tmpdir(), 'clean-start-migrations-'));
  cpSync(from, folder, { recursive: true });
  const journal = join(folder, 'meta', '_journal.json');
  const read = JSON.parse(readFileSync(journal, 'utf8')) as {
    entries: { idx: number; when: number; tag: string }[];
  };
  const last = read.entries.at(-1);
  if (last === undefined) throw new Error('no migration');
  read.entries.push({ ...last, idx: last.idx + 1, when: last.when + 1, tag: '9999_newer' });
  writeFileSync(journal, JSON.stringify(read));
  writeFileSync(join(folder, '9999_newer.sql'), 'create table of_a_newer_release (id uuid);');
  return {
    folder,
    remove: () => {
      rmSync(folder, { recursive: true, force: true });
    },
  };
}

export interface AppDatabase {
  name: string;
  url: string;
  sql: postgres.Sql;
}

/** An address of a database made here, for another login or for the owner. */
function addressOf(name: string): string {
  const base = requireEnv('DATABASE_URL_MIGRATOR');
  assertLocalDatabase(base, false);
  const url = new URL(base);
  url.hostname = '127.0.0.1';
  url.pathname = `/${name}`;
  return url.href;
}

/** A database as on production's first day: every migration and the seed, by the release's own code. */
export async function openAppDatabase(): Promise<AppDatabase> {
  const name = `clean_start_${randomBytes(5).toString('hex')}`;
  const cluster = postgres(requireEnv('DATABASE_URL_MIGRATOR'), { max: 1 });
  await cluster.unsafe(`create database ${name}`);
  await cluster.end();
  const url = addressOf(name);
  const sql = postgres(url, { max: 1, onnotice: () => undefined });
  await sql.unsafe(SCHEDULER);
  await sql.unsafe(SUPABASE);
  await migrateDatabase({ url, env: {}, quiet: true });
  await seedDatabase(url, {});
  return { name, url, sql };
}

export async function closeAppDatabase(database: AppDatabase): Promise<void> {
  await database.sql.end();
  const cluster = postgres(requireEnv('DATABASE_URL_MIGRATOR'), { max: 1 });
  try {
    await cluster.unsafe(`drop database if exists ${database.name} with (force)`);
    // Whatever a stopped run left: the suites after this one sign in as the app does.
    for (const role of LOGIN_ROLES) await cluster.unsafe(`alter role ${role} login`);
  } finally {
    await cluster.end();
  }
}

export interface Rehearsal {
  standIns: StandIns;
  spec: RehearsalSpec;
  lines: string[];
  tools: CleanStartTools;
}

export interface RehearsalSpec {
  url: string;
  site: string;
  copies: string;
  files: string;
  pgTools: string;
  copyLine: string;
}

/** The real tools of a run on this computer, with a terminal that answers by itself. */
export function rehearsalTools(
  spec: RehearsalSpec,
  hooks: { said?: (line: string) => void; asked?: (question: string) => Promise<void> } = {},
): CleanStartTools {
  const { host, pathname } = new URL(spec.url);
  return cleanStartTools(
    {
      DATABASE_URL_MIGRATOR: spec.url,
      CLEAN_START_LOCAL_SITE: spec.site,
      CLEAN_START_LOCAL_COPIES: spec.copies,
      CLEAN_START_LOCAL_FILES: spec.files,
      PG_TOOLS: spec.pgTools,
      PATH: process.env.PATH,
    },
    {
      isPerson: true,
      say: (line) => hooks.said?.(line),
      ask: async (question) => {
        await hooks.asked?.(question);
        if (question.includes('project')) return `${host}${pathname}`;
        if (question.toLowerCase().includes('paste')) return spec.copyLine;
        if (question.includes('files are gone')) emptyFolder(spec.files);
        return agree(question);
      },
    },
  );
}

/** Marks the database as the owner does, makes a copy of it, and answers the tools of a run. */
export async function rehearse(database: AppDatabase): Promise<Rehearsal> {
  await database.sql.unsafe(`comment on database ${database.name} is '${PRE_LAUNCH_MARK}'`);
  const standIns = await openStandIns(database.sql);
  const { line } = await standIns.makeCopy();
  const lines: string[] = [];
  const { address: site, copies, files, pgTools } = standIns;
  const spec = { url: database.url, site, copies, files, pgTools, copyLine: line };
  return {
    standIns,
    spec,
    lines,
    tools: rehearsalTools(spec, { said: (said) => lines.push(said) }),
  };
}

export { useMigrationsFolder };
