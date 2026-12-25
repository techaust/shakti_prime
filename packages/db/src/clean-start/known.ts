import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type postgres from 'postgres';
import { APP_SCHEMAS } from '../app-schemas';
import { journalProblems, migrationHash, readJournal } from '../journal';
import { LOGIN_ROLES } from '../login-roles';
import { migrationsFolder } from '../migrations-folder';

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

/**
 * The app's own schemas that a clean start leaves as they are. This one stands beside Supabase's
 * Realtime, so on a hosted project alone: the rules on `realtime.messages` call its functions, and
 * its migration replaces all of it when it runs again. It holds no record.
 */
export const KEPT_SCHEMAS = ['bos_realtime'] as const;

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

let read: { folder: string; made: ReadonlySet<string> } | undefined;
/** The same for the migrations of this folder, read once: a run asks for it at each step. */
export function appMade(): ReadonlySet<string> {
  const folder = migrationsFolder();
  if (read?.folder !== folder) read = { folder, made: madeByMigrations(migrationTexts()) };
  return read.made;
}

/** The jobs the app's migrations schedule. pg_cron keeps them in a schema of its own. */
export const appJobs = () =>
  [...appMade()].filter((name) => name.startsWith('job ')).map((name) => name.slice('job '.length));

export async function cronThere(tx: postgres.ISql): Promise<boolean> {
  const [row] = await tx<{ there: boolean }[]>`select to_regclass('cron.job') is not null as there`;
  return row?.there === true;
}

/** Which of the app's jobs the scheduler does not run here. Nothing where there is no scheduler. */
export async function jobsLacking(tx: postgres.ISql): Promise<string[]> {
  if (!(await cronThere(tx))) return [];
  const jobs = await tx<{ name: string }[]>`
    select jobname as name from cron.job where database = current_database() and active`;
  const there = new Set(jobs.map((job) => job.name));
  return appJobs().filter((job) => !there.has(job));
}

const migrationFiles = () =>
  readdirSync(migrationsFolder()).filter((file) => file.endsWith('.sql'));

export function migrationTexts(): string[] {
  return migrationFiles().map((file) => readFileSync(join(migrationsFolder(), file), 'utf8'));
}

/** The hash of each migration of this folder, as the migrator records it once it is applied. */
export function migrationHashes(): string[] {
  const entries = readJournal(migrationsFolder());
  const problems = journalProblems(entries, new Set(migrationFiles()));
  if (problems.length > 0) throw new Error(`the migrations are not whole: ${problems.join('; ')}`);
  return entries.map((entry) => migrationHash(migrationsFolder(), entry.tag));
}

/** One thing the app made, with the statement that drops it. */
export interface AppObject {
  kind: 'view' | 'table' | 'routine' | 'sequence' | 'type';
  /** Quoted, for a statement. */
  name: string;
  drop: string;
}

/**
 * Everything that stands in the app's schemas and is not an extension's, a column's or another
 * object's own part, which goes with it. `strangersIn` has refused before this is used when one of
 * them is on no list.
 */
export async function appObjects(tx: postgres.ISql): Promise<AppObject[]> {
  return tx<AppObject[]>`
    with app as (
      select oid, nspname from pg_namespace where nspname = any (${[...APP_SCHEMAS]})
    ), standing as (
      select 'pg_class'::regclass as catalogue, c.oid,
             case when c.relkind in ('v', 'm') then 'view'
                  when c.relkind = 'S' then 'sequence' else 'table' end as kind,
             format('%I.%I', app.nspname, c.relname) as name,
             case c.relkind when 'v' then 'view' when 'm' then 'materialized view'
                            when 'S' then 'sequence' when 'f' then 'foreign table'
                            else 'table' end as what
        from pg_class c join app on app.oid = c.relnamespace
       where c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')
      union all
      select 'pg_proc'::regclass, p.oid, 'routine',
             format('%I.%I(%s)', app.nspname, p.proname, pg_get_function_identity_arguments(p.oid)),
             'routine'
        from pg_proc p join app on app.oid = p.pronamespace
      union all
      select 'pg_type'::regclass, t.oid, 'type', format('%I.%I', app.nspname, t.typname), 'type'
        from pg_type t join app on app.oid = t.typnamespace
       where t.typelem = 0 and (t.typrelid = 0
              or exists (select 1 from pg_class c where c.oid = t.typrelid and c.relkind = 'c'))
    )
    select kind, name, 'drop ' || what || ' if exists ' || name as drop from standing s
     where not exists (select 1 from pg_depend d
                        where d.classid = s.catalogue and d.objid = s.oid
                          and (d.deptype = 'e'
                               or (s.kind <> 'table' and d.deptype = 'i')
                               or (s.kind = 'sequence' and d.deptype = 'a' and d.refobjsubid > 0)))
     order by kind, name`;
}

/**
 * What stands outside the app's schemas on something in them: a view, a key, a trigger, a rule or a
 * column in one of Supabase's schemas, or a table of the app in a publication. No migration makes
 * one, and dropping what it stands on would take it along, with whatever a column holds.
 */
async function standingOnTheApp(tx: postgres.ISql): Promise<string[]> {
  const rows = await tx<{ name: string }[]>`
    with app as (
      select oid from pg_namespace where nspname = any (${[...APP_SCHEMAS]})
    ), going as (
      select 'pg_class'::regclass::oid as catalogue, oid from pg_class
       where relnamespace in (select oid from app)
      union all select 'pg_proc'::regclass, oid from pg_proc
       where pronamespace in (select oid from app)
      union all select 'pg_type'::regclass, oid from pg_type
       where typnamespace in (select oid from app)
    ), standing as (
      select distinct d.classid, d.objid, d.objsubid from pg_depend d
        join going g on g.catalogue = d.refclassid and g.oid = d.refobjid
       where d.deptype in ('n', 'a')
         -- An extension's objects stay, and so does what stands on them.
         and not exists (select 1 from pg_depend e
                          where e.classid = d.refclassid and e.objid = d.refobjid and e.deptype = 'e')
    ), placed as (
      select classid, objid, objsubid,
             case classid
               when 'pg_class'::regclass then (select relnamespace from pg_class where oid = objid)
               when 'pg_proc'::regclass then (select pronamespace from pg_proc where oid = objid)
               when 'pg_type'::regclass then (select typnamespace from pg_type where oid = objid)
               when 'pg_rewrite'::regclass then (select c.relnamespace from pg_rewrite r
                 join pg_class c on c.oid = r.ev_class where r.oid = objid)
               when 'pg_trigger'::regclass then (select c.relnamespace from pg_trigger t
                 join pg_class c on c.oid = t.tgrelid where t.oid = objid)
               when 'pg_policy'::regclass then (select c.relnamespace from pg_policy p
                 join pg_class c on c.oid = p.polrelid where p.oid = objid)
               when 'pg_attrdef'::regclass then (select c.relnamespace from pg_attrdef a
                 join pg_class c on c.oid = a.adrelid where a.oid = objid)
               when 'pg_constraint'::regclass then
                 (select connamespace from pg_constraint where oid = objid)
               when 'pg_statistic_ext'::regclass then
                 (select stxnamespace from pg_statistic_ext where oid = objid)
             end as place
        from standing
    )
    select distinct case when classid = 'pg_rewrite'::regclass
             then pg_describe_object('pg_class'::regclass,
                    (select ev_class from pg_rewrite where oid = objid), 0)
             else pg_describe_object(classid, objid, objsubid) end as name
      from placed where place is null or place not in (select oid from app)
     order by 1`;
  return rows.map(({ name }) => `the ${name}, which stands on the app's own`);
}

/**
 * What stands in the database that is on no list: a schema, a login, an object in the app's own
 * schemas, something elsewhere that stands on one, or a job that neither the app nor Supabase made.
 * Partitions of the app's tables, a column's own sequence and an extension's objects belong to what
 * made them.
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
       and nspname <> all (${[...APP_SCHEMAS, ...KEPT_SCHEMAS, ...SUPABASE_SCHEMAS]}) order by 1`;
  found.push(...schemas.map(({ name }) => `the schema ${name}`));

  const roles = await tx<{ name: string }[]>`
    select rolname as name from pg_roles
     where rolcanlogin and rolname <> current_user and rolname !~ '^pg_'
       and rolname <> all (${[...LOGIN_ROLES, BACKUP_LOGIN, ...SUPABASE_LOGINS, ...logins]})
     order by 1`;
  found.push(...roles.map(({ name }) => `the login ${name}`));

  const objects = await tx<{ kind: string; name: string }[]>`
    with app as (
      select oid, nspname from pg_namespace where nspname = any (${[...APP_SCHEMAS, ...KEPT_SCHEMAS]})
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
       where t.typelem = 0 and (t.typrelid = 0
              or exists (select 1 from pg_class c where c.oid = t.typrelid and c.relkind = 'c'))
    )
    select kind, name from standing s
     where not exists (select 1 from pg_depend d
                        where d.classid = s.catalogue and d.objid = s.oid
                          and (d.deptype in ('e', 'i') or (d.deptype = 'a' and d.refobjsubid > 0)))
     order by 1, 2`;
  found.push(
    ...objects.filter(({ name }) => !made.has(name)).map(({ kind, name }) => `${kind} ${name}`),
  );

  found.push(...(await standingOnTheApp(tx)));

  if (await cronThere(tx)) {
    const jobs = await tx<{ name: string }[]>`
      select coalesce(jobname, 'number ' || jobid) as name from cron.job
       where database = current_database() order by 1`;
    found.push(
      ...jobs.filter(({ name }) => !made.has(`job ${name}`)).map(({ name }) => `the job ${name}`),
    );
  }
  return found;
}
