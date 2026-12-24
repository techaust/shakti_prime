import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type postgres from 'postgres';
import { LOGIN_ROLES } from '../login-roles';

/** Every schema the app makes (docs/05-database.md §10); a test holds it to the backup's list. */
export const APP_SCHEMAS = [
  'public',
  'app',
  'audit_archive',
  'audit_partitions',
  'crm_partitions',
  'messaging_partitions',
  'drizzle',
] as const;

/** The schemas Supabase keeps in each of its databases. They are neither dropped nor counted. */
const SUPABASE_SCHEMAS = [
  'auth',
  'cron',
  'extensions',
  'graphql',
  'graphql_public',
  'net',
  'pgbouncer',
  'realtime',
  'storage',
  'supabase_functions',
  'supabase_migrations',
  'vault',
] as const;

/** The logins Supabase keeps in each project. They are never barred. */
const SUPABASE_LOGINS = [
  'authenticator',
  'pgbouncer',
  'postgres',
  'supabase_admin',
  'supabase_auth_admin',
  'supabase_etl_admin',
  'supabase_functions_admin',
  'supabase_read_only_user',
  'supabase_realtime_admin',
  'supabase_replication_admin',
  'supabase_storage_admin',
] as const;

/** The app's other login: the backup's, which reads only and is not barred. */
const BACKUP_LOGIN = 'app_backup';

const NAME = '(?:"?\\w+"?\\.)?"?\\w+"?';
const CREATED = new RegExp(
  `\\bcreate\\s+(?:or\\s+replace\\s+)?(?:table|function|procedure|view|materialized\\s+view|type|domain|sequence)\\s+(?:if\\s+not\\s+exists\\s+)?(${NAME})`,
  'gi',
);
const SCHEDULED = /\bcron\.schedule\(\s*'([^']+)'/gi;

/**
 * What the app has made in a database: every table, view, sequence, function and type that a
 * migration creates by name, and every job one schedules. The migrations are the only thing that
 * makes any, so their text is the list, and it cannot fall behind.
 */
export function madeByMigrations(migrations: readonly string[]): ReadonlySet<string> {
  const made = new Set<string>();
  for (const text of migrations) {
    const sql = text.replace(/--[^\n]*/g, '');
    for (const [, name = ''] of sql.matchAll(CREATED)) {
      const plain = name.replaceAll('"', '').toLowerCase();
      made.add(plain.includes('.') ? plain : `public.${plain}`);
    }
    for (const [, job = ''] of sql.matchAll(SCHEDULED)) made.add(`job ${job}`);
  }
  // The migrator's own record of what it applied.
  made.add('drizzle.__drizzle_migrations');
  return made;
}

export function migrationTexts(): string[] {
  const folder = join(dirname(fileURLToPath(import.meta.url)), '../../migrations');
  return readdirSync(folder)
    .filter((file) => file.endsWith('.sql'))
    .map((file) => readFileSync(join(folder, file), 'utf8'));
}

/**
 * What stands in the database that is on no list: a schema, a login, an object in the app's own
 * schemas or a job that neither the app nor Supabase made. Partitions of the app's tables, a
 * column's own sequence and an extension's objects belong to what made them.
 */
export async function strangersIn(
  tx: postgres.ISql,
  made: ReadonlySet<string>,
  logins: readonly string[],
): Promise<string[]> {
  const found: string[] = [];
  const schemas = await tx<{ name: string }[]>`
    select nspname as name from pg_namespace
     where nspname !~ '^pg_' and nspname <> 'information_schema'
       and nspname <> all (${[...APP_SCHEMAS, ...SUPABASE_SCHEMAS]}) order by 1`;
  found.push(...schemas.map(({ name }) => `the schema ${name}`));

  const roles = await tx<{ name: string }[]>`
    select rolname as name from pg_roles
     where rolcanlogin and rolname <> current_user and rolname !~ '^pg_'
       and rolname <> all (${[...LOGIN_ROLES, BACKUP_LOGIN, ...SUPABASE_LOGINS, ...logins]})
     order by 1`;
  found.push(...roles.map(({ name }) => `the login ${name}`));

  const objects = await tx<{ kind: string; name: string }[]>`
    with app as (
      select oid, nspname from pg_namespace where nspname = any (${[...APP_SCHEMAS]})
    ), standing as (
      select 'pg_class'::regclass as catalogue, c.oid, 'the table or view' as kind,
             app.nspname || '.' || c.relname as name
        from pg_class c join app on app.oid = c.relnamespace
       where c.relkind in ('r', 'p', 'v', 'm', 'S', 'f') and not c.relispartition
         -- A partition of the audit log, detached when it was old.
         and not (app.nspname = 'audit_archive' and c.relname ~ '^audit_logs_[0-9]{4}_[0-9]{2}$')
      union all
      select 'pg_proc'::regclass, p.oid, 'the function', app.nspname || '.' || p.proname
        from pg_proc p join app on app.oid = p.pronamespace
      union all
      select 'pg_type'::regclass, t.oid, 'the type', app.nspname || '.' || t.typname
        from pg_type t join app on app.oid = t.typnamespace
       where t.typrelid = 0 and t.typelem = 0
    )
    select kind, name from standing s
     where not exists (select 1 from pg_depend d
                        where d.classid = s.catalogue and d.objid = s.oid
                          and (d.deptype in ('e', 'i') or (d.deptype = 'a' and d.refobjsubid > 0)))
     order by 1, 2`;
  found.push(
    ...objects.filter(({ name }) => !made.has(name)).map(({ kind, name }) => `${kind} ${name}`),
  );

  const [cron] = await tx<{ there: boolean }[]>`
    select to_regclass('cron.job') is not null as there`;
  if (cron?.there === true) {
    const jobs = await tx<{ name: string }[]>`
      select coalesce(jobname, 'number ' || jobid) as name from cron.job
       where database = current_database() order by 1`;
    found.push(
      ...jobs.filter(({ name }) => !made.has(`job ${name}`)).map(({ name }) => `the job ${name}`),
    );
  }
  return found;
}
