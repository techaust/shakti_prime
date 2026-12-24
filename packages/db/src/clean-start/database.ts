import postgres from 'postgres';
import { createHash } from 'node:crypto';
import { APP_SCHEMAS } from '../app-schemas';
import { connectionOptions } from '../connection';
import { madeUpDataOnly, readDatabaseMarks, STARTED_FRESH } from '../database-marks';
import { differingTables, type TableContents } from './contents';
import type { NamedCopy } from './copy';
import { madeByMigrations, migrationHashes, migrationTexts, strangersIn } from './known';
import { CleanStartRefused, refuse } from './refusal';

/** What the person is told of by name, each with its table. */
const KINDS = [
  ['Customers', 'accounts'],
  ['Leads', 'opportunities'],
  ['Orders', 'sales_orders'],
  ['Payments', 'payments'],
  ['Files', 'files'],
  ['Team members', 'users'],
] as const;

export interface DatabaseCount {
  kinds: { name: string; rows: number; last?: { by: string; at: Date } }[];
  total: number;
}

/** Where the database stands: marked and full, or emptied by a run that never ended. */
export type Phase = { kind: 'first' } | { kind: 'again'; copy: string; migrations: string };

const NOTE = 'shakti clean start under way: ';
const WHOLE_NOTE =
  /^shakti clean start under way: since \d{4}-\d{2}-\d{2}T[\d:.]+Z, copy (backups\/\S+\.dump), version \S+, SHA-256 [0-9a-f]{64}, migrations ([0-9a-f]{64})$/;

/** Postgres gave up a lock that another session holds. */
const BUSY = new Set(['55P03', '40P01']);
/** The connection ended, or the server went away. */
const LOST = /^(CONNECTION_|CONNECT_|ECONN|ETIMEDOUT|EPIPE|57P0|08)/;
/** Postgres refused a right, or does not know the role named. */
const NOT_ALLOWED = new Set(['42501', '42704']);

const codeOf = (error: unknown): string | undefined => {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : undefined;
};

/** A database error as a refusal: what was refused already stays, a lock says so, else unreadable. */
function asRefusal(error: unknown, otherwise: 'database-unreadable' | 'work-failed'): never {
  if (error instanceof CleanStartRefused) throw error;
  const code = codeOf(error);
  if (code !== undefined && BUSY.has(code)) refuse('database-busy', undefined, error);
  if (code !== undefined && LOST.test(code)) refuse('database-unreadable', code, error);
  // The error's code alone: its text can quote a value or an address.
  refuse(otherwise, code, error);
}

/** Runs a part of the work itself, so that whatever it throws stops the run in plain words. */
export async function working<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    return asRefusal(error, 'work-failed');
  }
}

/** Refuses unless every transaction was given the same session: a pooler gives each its own. */
export function assertOneSession(sessions: readonly number[]): void {
  if (sessions.length < 2 || new Set(sessions).size !== 1) refuse('session-not-one');
}

export async function phaseIn(tx: postgres.ISql): Promise<Phase> {
  const marks = await readDatabaseMarks(tx);
  const note = WHOLE_NOTE.exec(marks.database ?? '');
  // Emptied and barred, so nobody works in it: that mark was set too soon, and has a way back.
  if (marks.live) refuse(note === null ? 'live' : 'live-too-early');
  if (madeUpDataOnly(marks)) return { kind: 'first' };
  if (marks.database === null || marks.database === '') refuse('no-mark');
  if (note?.[1] === undefined || note[2] === undefined) refuse('other-mark');
  return { kind: 'again', copy: note[1], migrations: note[2] };
}

interface Table {
  /** Quoted, for a statement. */
  name: string;
  plain: string;
  leaf: boolean;
}

/** Every table of the app's schemas but an extension's own, as the backup counts them. */
async function tablesIn(tx: postgres.ISql): Promise<Table[]> {
  return tx<Table[]>`
    select format('%I.%I', n.nspname, c.relname) as name, n.nspname || '.' || c.relname as plain,
           c.relkind = 'r' as leaf
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = any (${[...APP_SCHEMAS]}) and c.relkind in ('r', 'p')
       and not exists (select 1 from pg_depend d
                        where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e')
     order by 1`;
}

const literal = (text: string) => `'${text.replaceAll("'", "''")}'`;

export async function countIn(tx: postgres.ISql): Promise<DatabaseCount> {
  const tables = await tablesIn(tx);
  const known = new Set(tables.map((t) => t.plain));
  const needed = ['entities', 'principals', ...KINDS.map(([, table]) => table)];
  const lacking = needed.filter((table) => !known.has(`public.${table}`));
  if (lacking.length > 0) refuse('not-the-app', lacking.join(', '));

  // One statement, so every table is read at the same moment. The names come from the catalogue.
  const rows = await tx.unsafe<{ plain: string; n: string }[]>(
    tables
      // The migrator's record of what it applied is no record of anybody's.
      .filter((t) => t.leaf && !t.plain.startsWith('drizzle.'))
      .map((t) => `select ${literal(t.plain)} as plain, count(*)::text as n from ${t.name}`)
      .join(' union all '),
  );
  const count = new Map(rows.map((r) => [r.plain, Number(r.n)]));
  const kinds: DatabaseCount['kinds'] = [];
  for (const [name, table] of KINDS) {
    const [last] = await tx<{ by: string | null; at: Date }[]>`
      select p.display_name as by, x.created_at as at
        from ${tx(`public.${table}`)} x left join public.principals p on p.id = x.created_by
       order by x.created_at desc limit 1`;
    kinds.push({
      name,
      rows: count.get(`public.${table}`) ?? 0,
      ...(last === undefined ? {} : { last: { by: last.by ?? 'nobody named', at: last.at } }),
    });
  }
  return { kinds, total: rows.reduce((sum, r) => sum + Number(r.n), 0) };
}

/** Refuses unless the copy holds every row there is, in every table, just as it stands now. */
export async function assertCopied(
  tx: postgres.ISql,
  contents: ReadonlyMap<string, TableContents>,
): Promise<void> {
  const tables = (await tablesIn(tx)).filter((t) => t.leaf);
  const differing = await differingTables(tx, tables, contents);
  if (differing.length === 0) return;
  const more = differing.length > 5 ? ` and ${String(differing.length - 5)} more` : '';
  refuse('written-since-copy', `in ${differing.slice(0, 5).join(', ')}${more}`);
}

/** Tables that hold rows on a database's first day: what the migrations and the seed write. */
export const FIRST_DAY_TABLES: ReadonlySet<string> = new Set([
  'app.stock_reason_grants',
  'app.stock_reason_moves',
  'drizzle.__drizzle_migrations',
  'public.call_dispositions',
  'public.document_requirements',
  'public.entities',
  'public.lead_sources',
  'public.permissions',
  'public.pipeline_stages',
  'public.pipelines',
  'public.price_tiers',
  'public.principals',
  'public.retention_runs',
  'public.role_permissions',
  'public.roles',
]);

/** The tables with a row in them that no first day has: somebody's work, whatever it is. */
export async function workIn(tx: postgres.ISql): Promise<string[]> {
  const tables = (await tablesIn(tx)).filter((t) => t.leaf && !FIRST_DAY_TABLES.has(t.plain));
  if (tables.length === 0) return [];
  const rows = await tx.unsafe<{ plain: string; held: boolean }[]>(
    tables
      .map((t) => `select ${literal(t.plain)} as plain, exists (select 1 from ${t.name}) as held`)
      .join(' union all '),
  );
  return rows.filter((r) => r.held).map((r) => r.plain);
}

/** One name for this folder's migrations, for the note a run leaves. */
const migrationsName = () => createHash('sha256').update(migrationHashes().join()).digest('hex');

/**
 * Refuses unless the database has exactly this folder's migrations, each as it is here: it is made
 * again from them, and must be the release that production runs. An emptied one names them in its
 * note, which decides there: a migration that failed leaves the table of them behind, and empty.
 */
export async function assertOwnMigrations(tx: postgres.ISql): Promise<void> {
  const phase = await phaseIn(tx);
  if (phase.kind === 'again' && phase.migrations !== migrationsName()) refuse('other-migrations');
  const [record] = await tx<{ there: boolean }[]>`
    select to_regclass('drizzle.__drizzle_migrations') is not null as there`;
  if (record?.there !== true) {
    if (phase.kind === 'again') return;
    refuse('not-the-app', '__drizzle_migrations');
  }
  const applied = await tx<{ hash: string }[]>`select hash from drizzle.__drizzle_migrations`;
  const here = new Set(migrationHashes());
  const there = new Set(applied.map((row) => row.hash));
  const more = [...there].filter((hash) => !here.has(hash)).length;
  const fewer = phase.kind === 'again' ? 0 : [...here].filter((hash) => !there.has(hash)).length;
  if (more + fewer > 0) {
    refuse('other-migrations', `${String(more)} only there, ${String(fewer)} only here`);
  }
}

/** Refuses when something stands here that neither the app nor Supabase made, naming all of it. */
export async function assertNoStrangers(
  tx: postgres.ISql,
  logins: readonly string[],
): Promise<void> {
  const found = await strangersIn(tx, madeByMigrations(migrationTexts()), logins);
  if (found.length > 0) refuse('stranger', found.join(', '));
}

/**
 * Refuses unless this login may do everything the run will need, so that no run finds out after the
 * emptying that it may not. What the catalogue can tell is read there; the marks and the logins are
 * changed for real, with the run's own statements, and taken back at once.
 */
export async function assertRights(
  tx: postgres.TransactionSql,
  logins: readonly string[],
): Promise<void> {
  const [may] = await tx<{ schemas: boolean; tables: boolean; sessions: boolean }[]>`
    select has_database_privilege(current_database(), 'create') as schemas,
           has_schema_privilege('public', 'create') as tables,
           pg_has_role('pg_signal_backend', 'usage')
             or not exists (select 1 from pg_roles r where r.rolname = any (${[...logins]})
                               and not pg_has_role(r.oid, 'usage')) as sessions`;
  const lacking: string[] = [];
  if (may?.schemas !== true) lacking.push('make a schema');
  if (may?.tables !== true) lacking.push('make a table');
  if (may?.sessions !== true) lacking.push("end the app's sessions");

  // Only an object's owner may drop it.
  const others = await tx<{ name: string }[]>`
    with app as (select oid, nspname, nspowner from pg_namespace
                  where nspname = any (${[...APP_SCHEMAS]})),
    standing as (
      select 'pg_namespace'::regclass as catalogue, oid, nspowner as owner, nspname::text as name from app
      union all
      select 'pg_class'::regclass, c.oid, c.relowner, app.nspname || '.' || c.relname
        from pg_class c join app on app.oid = c.relnamespace
       where c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')
      union all
      select 'pg_proc'::regclass, p.oid, p.proowner, app.nspname || '.' || p.proname
        from pg_proc p join app on app.oid = p.pronamespace
      union all
      select 'pg_type'::regclass, t.oid, t.typowner, app.nspname || '.' || t.typname
        from pg_type t join app on app.oid = t.typnamespace
       where t.typelem = 0 and (t.typrelid = 0
              or exists (select 1 from pg_class c where c.oid = t.typrelid and c.relkind = 'c'))
    )
    select distinct name from standing s
     where not pg_has_role(s.owner, 'usage')
       and not exists (select 1 from pg_depend d
                        where d.classid = s.catalogue and d.objid = s.oid and d.deptype = 'e')
     order by 1`;
  if (others.length > 0) lacking.push(`drop ${others.map((o) => o.name).join(', ')}`);

  const takenBack = new Error('the trial is taken back');
  const attempts: [string, (sp: postgres.TransactionSql) => Promise<void>][] = [
    ["change the database's mark", clearNote],
    ['write the day of the clean start', noteStartedFresh],
    ["bar the app's logins", (sp) => setLogins(sp, logins, false)],
    ["let the app's logins back in", (sp) => setLogins(sp, logins, true)],
  ];
  for (const [what, attempt] of attempts) {
    try {
      await tx.savepoint(async (sp) => {
        await attempt(sp);
        throw takenBack;
      });
    } catch (error) {
      if (error === takenBack) continue;
      const refused = error instanceof CleanStartRefused && error.code === 'logins-open';
      if (!refused && !NOT_ALLOWED.has(codeOf(error) ?? '')) throw error;
      lacking.push(what);
    }
  }
  if (lacking.length > 0) refuse('rights-missing', `it may not ${lacking.join('; ')}`);
}

/**
 * How many locks the emptying's one transaction takes: it holds every table, empties it, and with it
 * its indexes and the table PostgreSQL keeps its long texts in, some of them twice. The rehearsal
 * holds the real number to this one.
 */
export async function locksNeeded(tx: postgres.ISql): Promise<number> {
  const [row] = await tx<{ n: number }[]>`
    select 200 + 2 * (count(*) + 2 * count(*) filter (where c.reltoastrelid <> 0))::int as n
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = any (${[...APP_SCHEMAS]}) and c.relkind in ('r', 'p', 'i', 'I', 'S')`;
  return row?.n ?? refuse('database-unreadable');
}

/** Refuses when the server plans for fewer locks than that, and says what to raise to what. */
export async function assertLocks(tx: postgres.ISql): Promise<void> {
  const need = await locksNeeded(tx);
  const [row] = await tx<{ each: number; sessions: number }[]>`
    select current_setting('max_locks_per_transaction')::int as each,
           current_setting('max_connections')::int
             + current_setting('max_prepared_transactions')::int as sessions`;
  if (row === undefined) return refuse('database-unreadable');
  compareLocks(need, row.each, row.sessions);
}

export function compareLocks(need: number, each: number, sessions: number): void {
  if (need <= each * sessions) return;
  refuse(
    'locks-few',
    `about ${String(need)} are needed and ${String(each * sessions)} planned for: max_locks_per_transaction from ${String(each)} to ${String(Math.ceil(need / sessions))}`,
  );
}

/** Asks for the number of open sessions until there is none; refuses when some stay open. */
export async function untilNone(
  open: () => Promise<number>,
  times = 20,
  pauseMs = 500,
): Promise<void> {
  for (let i = 0; i < times; i += 1) {
    if ((await open()) === 0) return;
    await new Promise((done) => setTimeout(done, pauseMs));
  }
  refuse('logins-open');
}

/**
 * The one session a run works in. It holds the lock that keeps a second person out for as long as
 * it lives, and each transaction proves that it is still the same session.
 */
export class CleanStartDatabase {
  private constructor(
    private readonly sql: postgres.Sql,
    private readonly session: number,
  ) {}

  /** Opens the session of a run, or with `lookOnly` one that takes no lock and only reads. */
  static async open(
    url: string,
    env: Readonly<Record<string, string | undefined>>,
    lookOnly = false,
  ): Promise<CleanStartDatabase> {
    let sql: postgres.Sql | undefined;
    try {
      sql = postgres(url, {
        ...connectionOptions(url, 'shakti-clean-start', env),
        max: 1,
        prepare: false,
        idle_timeout: 0,
        // A session closed by age would drop the lock behind the question.
        max_lifetime: 0,
        connect_timeout: 15,
        onnotice: () => undefined,
      });
      const sessions: number[] = [];
      for (let i = 0; i < 2; i += 1) {
        const [own] = await sql.begin(
          (tx) => tx<{ session: number }[]>`select pg_backend_pid() as session`,
        );
        if (own !== undefined) sessions.push(own.session);
      }
      const [row] = await sql<{ session: number; reads: boolean; locked: boolean }[]>`
        select pg_backend_pid() as session, rolsuper or rolbypassrls as reads,
               ${lookOnly} or pg_try_advisory_lock(hashtext('shakti.clean-start')) as locked
          from pg_roles where rolname = current_user`;
      if (row === undefined) return refuse('database-unreadable');
      assertOneSession([...sessions, row.session]);
      if (!row.locked) refuse('someone-else');
      // Another login would count only the rows that the policies let it see.
      if (!row.reads) refuse('not-the-owner');
      return new CleanStartDatabase(sql, row.session);
    } catch (error) {
      await sql?.end({ timeout: 1 });
      return asRefusal(error, 'database-unreadable');
    }
  }

  /** The database's own time: the clock of the computer this runs on may be wrong. */
  async now(): Promise<Date> {
    return this.transaction(clockIn);
  }

  /** All of it or none, in the session that holds the lock and while no migration runs. */
  async transaction<T>(run: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    try {
      const { value } = await this.sql.begin(async (tx) => {
        await tx`set local lock_timeout = '10s'`;
        await tx`set local statement_timeout = 0`;
        await tx`set local idle_in_transaction_session_timeout = 0`;
        const [row] = await tx<{ same: boolean; ours: boolean; quiet: boolean }[]>`
          select pg_backend_pid() = ${this.session} as same,
                 pg_try_advisory_xact_lock(hashtext('shakti.clean-start')) as ours,
                 pg_try_advisory_xact_lock(hashtext('shakti.migrate')) as quiet`;
        if (row?.same !== true || !row.ours) refuse('connection-changed');
        if (!row.quiet) refuse('release-running');
        return { value: await run(tx) };
      });
      return value;
    } catch (error) {
      return asRefusal(error, 'database-unreadable');
    }
  }

  /** Reads in a transaction that may write nothing and holds no lock of this tool's. */
  async look<T>(run: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    try {
      const { value } = await this.sql.begin('read only', async (tx) => {
        await tx`set local lock_timeout = '10s'`;
        await tx`set local statement_timeout = 0`;
        return { value: await run(tx) };
      });
      return value;
    } catch (error) {
      return asRefusal(error, 'database-unreadable');
    }
  }

  /** Runs something that writes, and takes the whole transaction back whatever it did. */
  async tryOnly(run: (tx: postgres.TransactionSql) => Promise<void>): Promise<void> {
    const takenBack = new Error('taken back');
    try {
      await this.sql.begin(async (tx) => {
        await tx`set local lock_timeout = '10s'`;
        await run(tx);
        throw takenBack;
      });
    } catch (error) {
      if (error !== takenBack) asRefusal(error, 'database-unreadable');
    }
  }

  /** Read before anything can refuse, so that every refusal can say what stands here. */
  phase(): Promise<Phase> {
    return this.look(phaseIn);
  }

  /** Refuses when something unknown stands here, or this login may not do all that the run needs. */
  async assertReady(logins: readonly string[]): Promise<void> {
    await this.transaction(async (tx) => {
      await assertOwnMigrations(tx);
      await assertNoStrangers(tx, logins);
      await assertRights(tx, logins);
      await assertLocks(tx);
    });
  }

  assertCopied(contents: ReadonlyMap<string, TableContents>): Promise<void> {
    return this.transaction((tx) => assertCopied(tx, contents));
  }

  count(): Promise<DatabaseCount> {
    return this.transaction(countIn);
  }

  /** What a copy must hold to be this database's, whole. */
  identity(): Promise<{ companies: string[]; tables: string[] }> {
    return this.transaction(async (tx) => {
      const tables = await tablesIn(tx);
      if (!tables.some((t) => t.plain === 'public.entities')) refuse('not-the-app', 'entities');
      const companies = await tx<{ made: string }[]>`
        select id || ' ' || to_char(created_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS.US') as made
          from public.entities`;
      if (companies.length === 0) refuse('not-the-app', 'no company is in it');
      return {
        companies: companies.map((c) => c.made),
        tables: tables.filter((t) => t.leaf).map((t) => t.plain),
      };
    });
  }

  /** Ends every session of the app's logins here, and refuses when one is still there after 10 s. */
  async signOut(logins: readonly string[]): Promise<void> {
    await untilNone(() =>
      this.transaction(async (tx) => {
        await tx`select pg_terminate_backend(pid) from pg_stat_activity
                  where usename = any (${[...logins]}) and datname = current_database()`;
        await tx`select pg_stat_clear_snapshot()`;
        const [row] = await tx<{ n: number }[]>`
          select count(*)::int as n from pg_stat_activity
           where usename = any (${[...logins]}) and datname = current_database()`;
        return row?.n ?? 1;
      }),
    );
  }

  async close(): Promise<void> {
    await this.sql.end({ timeout: 5 });
  }
}

/** Whether another session holds one of the two locks now, read without taking either. */
export async function assertNobodyElse(tx: postgres.ISql, which: 'run' | 'release'): Promise<void> {
  const lock = which === 'run' ? 'shakti.clean-start' : 'shakti.migrate';
  const [row] = await tx<{ held: boolean }[]>`
    with own as (select hashtext(${lock})::bigint as key)
    select exists (
      select 1 from pg_locks l, own
       where l.locktype = 'advisory' and l.granted and l.objsubid = 1 and l.pid <> pg_backend_pid()
         and l.database = (select oid from pg_database where datname = current_database())
         and (l.classid::bigint << 32 | l.objid::bigint) = own.key) as held`;
  if (row?.held !== false) refuse(which === 'run' ? 'someone-else' : 'release-running');
}

export async function clockIn(tx: postgres.ISql): Promise<Date> {
  const [row] = await tx<{ now: Date }[]>`select clock_timestamp() as now`;
  return row?.now ?? refuse('database-unreadable');
}

/** Holds every table of the app until the transaction ends, so what is read then cannot change. */
export async function lockTables(tx: postgres.ISql): Promise<void> {
  const tables = await tablesIn(tx);
  if (tables.length === 0) return;
  await tx.unsafe(`lock table ${tables.map((t) => t.name).join(', ')} in access exclusive mode`);
}

/** The phase again, inside the transaction that acts on it: refuses when it is another one now. */
export async function assertPhase(tx: postgres.ISql, kind: Phase['kind']): Promise<void> {
  if ((await phaseIn(tx)).kind !== kind) refuse('other-mark', 'it changed during this run');
}

/** Bars the app's logins, or lets them back in, and reads back that it is so. */
export async function setLogins(
  tx: postgres.ISql,
  logins: readonly string[],
  allowed: boolean,
): Promise<void> {
  for (const login of logins) {
    await tx`alter role ${tx(login)} ${allowed ? tx`login` : tx`nologin`}`;
  }
  const [row] = await tx<{ n: number }[]>`
    select count(*)::int as n from pg_roles
     where rolname = any (${[...logins]}) and rolcanlogin = ${allowed}`;
  if (row?.n !== logins.length) refuse('logins-open');
}

/** Runs one statement that names this database; the names and texts are quoted by Postgres itself. */
async function onThisDatabase(
  tx: postgres.ISql,
  statement: postgres.PendingQuery<{ statement: string }[]>,
): Promise<void> {
  const [row] = await statement;
  if (row === undefined) refuse('database-unreadable');
  await tx.unsafe(row.statement);
}

/** Puts the note that a clean start is under way in the mark's place. */
export async function noteUnderWay(
  tx: postgres.ISql,
  now: Date,
  copy: NamedCopy | undefined,
): Promise<void> {
  // A second run keeps the first one's note, which names the copy that holds the records.
  if (copy === undefined) return;
  const note = `${NOTE}since ${now.toISOString()}, copy ${copy.key}, version ${copy.version}, SHA-256 ${copy.sha256}, migrations ${migrationsName()}`;
  if (!WHOLE_NOTE.test(note)) refuse('work-failed', 'the note could not be written');
  await onThisDatabase(
    tx,
    tx`select format('comment on database %I is %L', current_database(), ${note}::text) as statement`,
  );
}

/** Takes the note off, and with it the last trace of the mark. */
export async function clearNote(tx: postgres.ISql): Promise<void> {
  await onThisDatabase(
    tx,
    tx`select format('comment on database %I is null', current_database()) as statement`,
  );
}

/**
 * Leaves the day of the clean start in the place of the go-live mark, where any words refuse: from
 * here on no mark set by hand lets this tool, the demo data or the load test in again.
 */
export async function noteStartedFresh(tx: postgres.ISql): Promise<void> {
  await onThisDatabase(
    tx,
    tx`select format('comment on schema public is %L',
         ${STARTED_FRESH}::text || to_char(now() at time zone 'Asia/Kolkata', 'DD-MM-YYYY')) as statement`,
  );
}
