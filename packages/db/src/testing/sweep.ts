// The shared helpers of a phase's isolation sweep (G4's Phase 4 sweep, in the shape G3's and G5's
// reuse; docs/runs/phase4/g4-phase4-exit.md point 1): the principals a sweep reads as (every
// seeded role acting as a person on nothing, every agent, the workers principal and a voice
// session), both request pools, the table observer, the definer prober and the forbidden-field
// check over any answer, event or audit value. Each sweep keeps its own lists (tables and their
// rules, definers and their rules, routes, collections) and passes them in.
import {
  COST_PERMISSIONS,
  newId,
  type PermissionKey,
  type Principal,
  type RoleKey,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import postgres from 'postgres';
import { AGENT_PRINCIPAL_SEED } from '../../seeds/principals';
import { AGENT_MATRIX } from '../../seeds/role-permissions';
import { ROLE_SEED } from '../../seeds/roles';
import { rawDb, readerDb } from '../client';
import { withRequestContext, type RequestContext } from '../context';
// The index re-exports this module; both are read only when a sweep calls them.
import { asMigrator, principalFor } from './index';
import { assertLocalDatabase } from './local-database';

/** The two request pools: `app_user` for commands and reads, `app_reader` for reads only. */
export const SWEEP_POOLS = ['app_user', 'app_reader'] as const;
export type SweepPool = (typeof SWEEP_POOLS)[number];

/**
 * Runs `fn` inside a request context on the given pool (`app_reader` is read-only), an agent's
 * bound to the chat `agentThreadId` names.
 */
export function asPrincipalOn<T>(
  principal: Principal,
  pool: SweepPool,
  fn: (ctx: RequestContext) => Promise<T>,
  agentThreadId?: string,
): Promise<T> {
  return withRequestContext(principal, agentThreadId === undefined ? {} : { agentThreadId }, fn, {
    reader: pool === 'app_reader',
  });
}

/**
 * The same principal holding no permission at all: with a definer's control answered a row, the
 * same call as this principal differs by the grant alone, so an answer shows its check is gone.
 */
export const withoutGrants = (principal: Principal): Principal => ({
  ...principal,
  permissions: [],
});

/** Runs one statement on the given pool with no context at all: every policy must fail closed. */
export async function withoutContextOn<T = Record<string, unknown>>(
  pool: SweepPool,
  query: SQL,
): Promise<T[]> {
  const db = pool === 'app_reader' ? readerDb() : rawDb();
  return (await db.execute(query)) as unknown as T[];
}

/** One principal the sweep reads as, with the label its failures are named by. */
export interface SweepPrincipal {
  label: string;
  principal: Principal;
}

/**
 * Every principal a sweep reads as, acting in `entityId`:
 * - each role of `ROLE_SEED` as a person who owns nothing and is on nothing (a fresh id, no
 *   team), so an `own` grant reads none of the fixture's records;
 * - each agent principal of `AGENT_MATRIX` (by its seeded id), unbound to any thread;
 * - `system:workers`;
 * - a voice session of each `voiceRoles` person, as `voiceSessionPrincipal()` builds it (no cost
 *   permission; no rows: a read needs none).
 * Agents and the workers principal are left out of the roles, since they are listed apart.
 */
export function sweepPrincipals(
  entityId: number,
  voiceRoles: readonly RoleKey[] = ['executive', 'project_manager', 'field_engineer'],
): SweepPrincipal[] {
  const acting = (roleKey: RoleKey, overrides: Partial<Principal> = {}): Principal =>
    principalFor(roleKey, [entityId], overrides);
  const people = ROLE_SEED.filter(
    (r) => !r.key.startsWith('agent:') && !r.key.startsWith('system:'),
  ).map((r) => ({ label: r.key, principal: acting(r.key) }));
  const agents = (Object.keys(AGENT_MATRIX) as RoleKey[]).map((roleKey) => {
    const seeded = AGENT_PRINCIPAL_SEED.find((a) => a.roleKey === roleKey);
    return {
      label: roleKey,
      principal: acting(roleKey, seeded === undefined ? {} : { id: seeded.id }),
    };
  });
  // As `voiceSessionPrincipal()` builds it (SECURITY §3.4): the person's grants without a cost
  // permission, for every role.
  const voice = voiceRoles.map((roleKey) => {
    const person = acting(roleKey);
    return {
      label: `voice:${roleKey}`,
      principal: {
        ...person,
        kind: 'voice_session' as const,
        voiceSessionId: newId(),
        permissions: person.permissions.filter(
          (g) => !(COST_PERMISSIONS as readonly PermissionKey[]).includes(g.key),
        ),
      },
    };
  });
  return [
    ...people,
    ...agents,
    { label: 'system:workers', principal: acting('system:workers') },
    ...voice,
  ];
}

/** Whether a principal is an agent's, the platform's or a voice session's: never a person's own. */
export const isPersonOwn = (principal: Principal): boolean =>
  principal.kind === 'user' &&
  !principal.roleKey.startsWith('agent:') &&
  !principal.roleKey.startsWith('system:');

const ID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i;
const IDS = new RegExp(ID, 'gi');

/**
 * Every place in `value` (an answer, an event's payload, an audit value, a notice, a record) that
 * carries a forbidden key, or a string holding a forbidden text: the paths, empty when clean. Keys
 * are compared without case and separators (`unitCost`, `unit_cost`), texts as substrings. An id is
 * random and may hold the digits of a figure, so only an id is looked for inside one.
 */
export function forbiddenFields(
  value: unknown,
  forbidden: { keys?: readonly string[]; texts?: readonly string[] },
): string[] {
  const norm = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, '');
  const keys = new Set((forbidden.keys ?? []).map(norm));
  const texts = (forbidden.texts ?? []).filter((t) => t.length > 0);
  const found: string[] = [];
  const walk = (v: unknown, path: string): void => {
    if (typeof v === 'string') {
      const said = v.replace(IDS, '<id>');
      if (texts.some((t) => (ID.test(t) ? v : said).includes(t))) found.push(path);
      return;
    }
    if (typeof v === 'number' || typeof v === 'bigint') {
      if (texts.some((t) => String(v).includes(t))) found.push(path);
      return;
    }
    if (Array.isArray(v)) {
      v.forEach((x, i) => {
        walk(x, `${path}[${String(i)}]`);
      });
      return;
    }
    if (v !== null && typeof v === 'object') {
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        const at = path === '' ? k : `${path}.${k}`;
        if (keys.has(norm(k))) found.push(at);
        walk(x, at);
      }
    }
  };
  walk(value, '');
  return found;
}

// ---- tables --------------------------------------------------------------------------------------

/**
 * How a table is held for a person's `own` scope:
 * - `project`: a project's record (by `column`): only their own projects' rows;
 * - `customer`: a customer's record, read at `own` scope as the customer's owner, which no person
 *   of a sweep is: none;
 * - `person`: a person's own record (the predicate over `x`, given the person's id): only theirs;
 * - `company`: the company's set-up, read by whoever acts in it.
 */
export type SweepOwnRule =
  | { kind: 'project'; column: string }
  | { kind: 'customer' }
  | { kind: 'person'; mine: (person: string) => SQL }
  | { kind: 'company' };

/**
 * A table's rule: its `own` scope; `entity`, its company column (null where it has none);
 * `sensitive`, the rows only documents.sensitive.read reads; `cost`, a table only finance.cost.read
 * reads.
 */
export interface SweepTable {
  own: SweepOwnRule;
  entity?: string | null;
  sensitive?: SQL;
  cost?: true;
}

export const ownProject = (column = 'project_id'): SweepOwnRule => ({ kind: 'project', column });
export const OWN_COMPANY: SweepOwnRule = { kind: 'company' };
export const OWN_CUSTOMER: SweepOwnRule = { kind: 'customer' };

/** What a principal sees of one table: all of it, and the rows over each line. */
export interface SweepObserved {
  table: string;
  total: number;
  otherCompany: number;
  sensitive: number;
  outsideOwn: number;
}

/**
 * What `principal` sees of each table of `tables` on `pool`: its rows, those of a company it does
 * not act in, the sensitive ones, and those outside its `own` scope (its projects being those
 * `app.project_is_mine()` answers).
 */
export function observeTables(
  principal: Principal,
  pool: SweepPool,
  tables: Readonly<Record<string, SweepTable>>,
): Promise<SweepObserved[]> {
  return asPrincipalOn(principal, pool, async ({ tx }) => {
    const mine = await tx.execute(
      sql`select coalesce(array_agg(p.id::text), '{}') as ids from projects p
           where app.project_is_mine(p.id)`,
    );
    const myProjects = ((mine as unknown as { ids: string[] }[])[0]?.ids ?? []).join(',');
    const out: SweepObserved[] = [];
    for (const [table, rule] of Object.entries(tables)) {
      const t = sql.identifier(table);
      const entity = rule.entity === undefined ? 'entity_id' : rule.entity;
      const otherCompany =
        entity === null
          ? sql`0`
          : sql`count(*) filter (where x.${sql.identifier(entity)} is not null
                                   and x.${sql.identifier(entity)} <> all(${`{${principal.entityIds.join(',')}}`}::int[]))`;
      const sensitive =
        rule.sensitive === undefined ? sql`0` : sql`count(*) filter (where ${rule.sensitive})`;
      const own = rule.own;
      const outsideOwn =
        own.kind === 'project'
          ? sql`count(*) filter (where x.${sql.identifier(own.column)} is null
                  or not (x.${sql.identifier(own.column)}::text = any(string_to_array(${myProjects}, ','))))`
          : own.kind === 'customer'
            ? sql`count(*)`
            : own.kind === 'person'
              ? sql`count(*) filter (where not (${own.mine(principal.id)}))`
              : sql`0`;
      const [row] = (await tx.execute(sql`
        select ${table}::text as table, count(*)::int as total, (${otherCompany})::int as "otherCompany",
               (${sensitive})::int as sensitive, (${outsideOwn})::int as "outsideOwn"
          from ${t} x`)) as unknown as SweepObserved[];
      if (row === undefined) throw new Error(`no answer for ${table}`);
      out.push({ ...row, table });
    }
    return out;
  });
}

// ---- definers ------------------------------------------------------------------------------------

/** A security-definer function and whether each request role may call it. */
export interface SweepDefinerRow {
  fn: string;
  app: boolean;
  reader: boolean;
}

/**
 * Every security-definer function in `app` or `public` (not a trigger's) whose body names one of
 * `tables` as a word, with whether `app_user` and `app_reader` may call it. A name inside a text
 * (a permission key such as `projects.read`) counts too: the guard then lists it with its rule.
 */
export function definersNaming(tables: readonly string[]): Promise<SweepDefinerRow[]> {
  return withoutContextOn<SweepDefinerRow>(
    'app_user',
    sql`select p.oid::regprocedure::text as fn,
               has_function_privilege('app_user', p.oid, 'EXECUTE') as app,
               has_function_privilege('app_reader', p.oid, 'EXECUTE') as reader
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where p.prosecdef and n.nspname in ('app', 'public')
           and p.prorettype <> 'trigger'::regtype
           and exists (select 1 from unnest(${`{${tables.join(',')}}`}::text[]) t(name)
                        where p.prosrc ~ ('\\m' || t.name || '\\M'))
         order by 1`,
  );
}

export interface SweepParam {
  name: string;
  type: string;
}

/** How a definer is called: its name, parameters, whether it returns a set or writes. */
export interface SweepDefinerShape {
  fn: string;
  name: string;
  params: SweepParam[];
  set: boolean;
  volatile: boolean;
  reader: boolean;
}

/** The shapes of the definers `fns` names (as `regprocedure` text). */
export async function definerShapes(fns: readonly string[]): Promise<SweepDefinerShape[]> {
  const rows = await withoutContextOn<{
    fn: string;
    name: string;
    names: string[] | null;
    types: string[];
    set: boolean;
    volatile: boolean;
    reader: boolean;
  }>(
    'app_user',
    sql`select p.oid::regprocedure::text as fn, n.nspname || '.' || p.proname as name,
               p.proargnames as names,
               array(select format_type(t, null) from unnest(p.proargtypes::oid[]) t) as types,
               p.proretset as set, p.provolatile = 'v' as volatile,
               has_function_privilege('app_reader', p.oid, 'EXECUTE') as reader
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where p.oid::regprocedure::text = any(${`{${fns.map((f) => `"${f}"`).join(',')}}`}::text[])`,
  );
  return rows.map((r) => ({
    fn: r.fn,
    name: r.name,
    params: r.types.map((type, i) => ({ name: r.names?.[i] ?? `p${String(i)}`, type })),
    set: r.set,
    volatile: r.volatile,
    reader: r.reader,
  }));
}

/**
 * The records a sweep's definer calls name, by kind (a fresh id where one is null or missing):
 * `project`, `account`, `slot`, `gate`, `cmc`, `order`, `intake`, `dispatch`, `file`, `person`,
 * or a sweep's own kinds named in its `SweepArgumentNames`.
 */
export type SweepRecords = Readonly<Record<string, string | null | undefined>>;

/**
 * Which record a `uuid` parameter names, by its name: the first pattern that matches. A sweep
 * passes its own list for kinds of its phase.
 */
export type SweepArgumentNames = readonly (readonly [RegExp, string])[];

export const DEFAULT_ARGUMENT_NAMES: SweepArgumentNames = [
  [/project/, 'project'],
  [/account|customer/, 'account'],
  [/slot|visit/, 'slot'],
  [/gate/, 'gate'],
  [/cmc/, 'cmc'],
  [/order/, 'order'],
  [/intake/, 'intake'],
  [/dispatch/, 'dispatch'],
  [/file|document/, 'file'],
  [/user|person|subject/, 'person'],
];

/** Today in India, the day the definers and guards count by: the server's own day is UTC's. */
export const INDIA_TODAY = sql`(now() at time zone 'Asia/Kolkata')::date`;

/**
 * A notice of a kind as a value, for a function that takes the row itself: about a record nobody
 * has, and `sparse` with nothing but its kind, as no table would hold it.
 */
export function noticeRow(type: string, person?: string | null, sparse = false): SQL {
  const facts = {
    id: newId(),
    user_id: person ?? newId(),
    entity_id: 1,
    subject_type: 'opportunity',
    subject_id: newId(),
    payload_json: {},
    dedupe_key: `${type}:${newId()}`,
    created_at: new Date().toISOString(),
  };
  return sql`jsonb_populate_record(null::public.notifications, ${JSON.stringify(sparse ? { type } : { ...facts, type })}::jsonb)`;
}

/** An argument naming one of `records`, by the parameter's name and type. */
export function argumentFor(
  param: SweepParam,
  records: SweepRecords,
  names: SweepArgumentNames = DEFAULT_ARGUMENT_NAMES,
): SQL {
  const n = param.name.toLowerCase();
  const id = (value: string | null | undefined) => sql`${value ?? newId()}::uuid`;
  switch (param.type) {
    case 'uuid': {
      const kind = names.find(([pattern]) => pattern.test(n))?.[1];
      return id(kind === undefined ? null : records[kind]);
    }
    case 'uuid[]':
      return sql`${`{${records.project ?? newId()}}`}::uuid[]`;
    case 'smallint':
      return sql`1::smallint`;
    case 'integer':
      return sql`1`;
    case 'numeric':
      return sql`1::numeric`;
    case 'boolean':
      return sql`false`;
    case 'text':
      return /kind|milestone/.test(n) ? sql`'project'` : sql`'survey'`;
    case 'text[]':
      return sql`'{}'::text[]`;
    case 'date':
      return INDIA_TODAY;
    case 'timestamp with time zone':
      return sql`now()`;
    case 'timestamp with time zone[]':
      return sql`'{}'::timestamptz[]`;
    case 'jsonb':
      return sql`'{}'::jsonb`;
    case 'notifications':
      return noticeRow('lead_assigned', records.person);
    default:
      throw new Error(`no argument for ${param.type}`);
  }
}

/** Nothing: no row, or a value with nothing in it (null, false, 0, '', [], {}, all empty). */
export function isNothing(value: unknown): boolean {
  if (value === null || value === undefined || value === false || value === 0 || value === '') {
    return true;
  }
  if (Array.isArray(value)) return value.every(isNothing);
  if (typeof value === 'object') return Object.values(value).every(isNothing);
  return false;
}

/** The SQLSTATE of a refusal for a missing permission or company (`insufficient_privilege`). */
export const REFUSED = '42501';

/**
 * What a definer call came to: an answer, with whether the call wrote any row (a writer that
 * answers nothing may still have changed a record), or an error with its SQLSTATE and message.
 */
export type SweepOutcome =
  | { kind: 'answered'; answer: unknown; wrote: boolean }
  | { kind: 'error'; code: string; message: string };

/** A call that came to nothing: no answer and no row written (a refusal is an error's code). */
export const didNothing = (outcome: SweepOutcome): boolean =>
  outcome.kind === 'answered' && !outcome.wrote && isNothing(outcome.answer);

class Undo extends Error {
  constructor(
    readonly answer: unknown,
    readonly wrote: boolean,
  ) {
    super('undo');
  }
}

type Tx = Pick<RequestContext['tx'], 'execute'>;

/**
 * The rows this session counts as written. The count may hold an earlier transaction's rows, so
 * only two compared tell what a call wrote; Postgres never clears it inside a transaction. It is
 * read from the functions under `pg_stat_xact_all_tables`: the view costs more than most calls.
 */
async function rowsWritten(tx: Tx): Promise<number> {
  const [row] = (await tx.execute(sql`
    select coalesce(sum(pg_stat_get_xact_tuples_inserted(oid)
                      + pg_stat_get_xact_tuples_updated(oid)
                      + pg_stat_get_xact_tuples_deleted(oid)), 0)::int as n
      from pg_class where relkind in ('r', 't', 'm', 'p')`)) as unknown as { n: number }[];
  if (row === undefined) throw new Error('no count of the rows written');
  return row.n;
}

/** Whether the transaction has an id: without one it has written nothing, so needs no count. */
async function mayHaveWritten(tx: Tx): Promise<boolean> {
  const [row] = (await tx.execute(
    sql`select pg_current_xact_id_if_assigned() is not null as started`,
  )) as unknown as { started: boolean }[];
  if (row === undefined) throw new Error('no answer on the transaction');
  return row.started;
}

/** Runs the call, compares the rows written before and after it, and undoes it. */
async function callAndUndo(tx: Tx, statement: SQL): Promise<never> {
  const before = await rowsWritten(tx);
  const rows = (await tx.execute(statement)) as unknown as { answer: unknown }[];
  const wrote = (await mayHaveWritten(tx)) && (await rowsWritten(tx)) !== before;
  throw new Undo(rows[0]?.answer ?? null, wrote);
}

function errorOf(e: unknown): { code: string; message: string } {
  let at: unknown = e;
  for (let depth = 0; depth < 5 && at instanceof Error; depth += 1) {
    const code = (at as { code?: unknown }).code;
    if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code))
      return { code, message: at.message };
    at = at.cause;
  }
  return { code: 'unknown', message: e instanceof Error ? e.message : String(e) };
}

/**
 * Calls a definer as `who` (or with no context at all) on `pool` with `args` (by default each
 * parameter's `argumentFor`), in a transaction that is always undone. An agent may be bound to a
 * chat (`agentThreadId`).
 */
export async function callDefiner(
  shape: SweepDefinerShape,
  who: Principal | null,
  pool: SweepPool,
  records: SweepRecords,
  options: { args?: readonly SQL[]; names?: SweepArgumentNames; agentThreadId?: string } = {},
): Promise<SweepOutcome> {
  const args = sql.join(
    options.args === undefined
      ? shape.params.map((p) => argumentFor(p, records, options.names))
      : [...options.args],
    sql`, `,
  );
  const fn = sql.raw(shape.name);
  const statement = shape.set
    ? sql`select coalesce(json_agg(r), '[]'::json) as answer from ${fn}(${args}) r`
    : sql`select to_json(${fn}(${args})) as answer`;
  try {
    if (who === null) {
      const db = pool === 'app_reader' ? readerDb() : rawDb();
      await db.transaction((tx) => callAndUndo(tx, statement));
    } else {
      await asPrincipalOn(who, pool, ({ tx }) => callAndUndo(tx, statement), options.agentThreadId);
    }
  } catch (e) {
    if (e instanceof Undo) return { kind: 'answered', answer: e.answer, wrote: e.wrote };
    return { kind: 'error', ...errorOf(e) };
  }
  throw new Error('the call was not undone');
}

/**
 * Runs `fn` signed in as `readonly_reporter` on the local database. The role has no sign-in, and
 * the migrator may not take it (`set role` is refused to it on the Supabase image), so it is given
 * one for the call, with a password made here, and loses both again whatever happens.
 */
export async function asReporter(fn: (reporter: postgres.Sql) => Promise<void>): Promise<void> {
  const migrator = process.env.DATABASE_URL_MIGRATOR ?? '';
  assertLocalDatabase(migrator);
  const url = new URL(migrator);
  const password = newId();
  await asMigrator(async (m) => {
    try {
      await m.unsafe(`alter role readonly_reporter login password '${password}'`);
      url.username = 'readonly_reporter';
      url.password = password;
      const reporter = postgres(url.toString(), { max: 1, prepare: false });
      try {
        await fn(reporter);
      } finally {
        await reporter.end();
      }
    } finally {
      await m`alter role readonly_reporter nologin password null`;
    }
  });
  const [role] = await asMigrator(
    (m) => m<{ login: boolean }[]>`
      select rolcanlogin as login from pg_roles where rolname = 'readonly_reporter'`,
  );
  if (role?.login !== false) throw new Error('readonly_reporter still has a sign-in');
}
