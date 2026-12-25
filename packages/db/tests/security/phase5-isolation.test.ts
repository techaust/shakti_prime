// G5's isolation sweep over Phase 5's tables, views and definers under row security
// (docs/runs/phase5/g5-phase5-exit.md points 1 to 3; SECURITY §11 items 1 to 3). It reads, on both
// request pools, as every staff role acting as the role × company fixture's owner in their team in
// companies 1 and 2, every agent principal, `system:workers`, voice sessions (without the cost
// grants, as the domain builds them) and a Tally connector's principal, and holds:
// - every table and view answers exactly the fixture rows its rule gives (PHASE5_TABLES), nothing of
//   another company, and nothing with no settings at all;
// - a cost, a supplier's rate and a pay figure reach no agent, `system:workers`, voice session or
//   `readonly_reporter`, and the connector reads no table or view at all;
// - no request role writes an append-only or definer-written table beyond its own insert rule;
// - every function is the kind the inventory says (definer, internal, trigger, helper), with an
//   empty search path, closed to `public` and `readonly_reporter`, executable on the pools listed;
//   each definer answers only those its rule names and refuses or answers nothing to the rest;
// - the functions of other phases that Phase 5 redefined keep every earlier phase's line.
// The fixture is the matrix's (entity-matrix-fixture.ts), reused, not copied. Completeness guards
// fail on a table, view, function, event or file purpose of the phase's stems left out.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  AGENT_ROLE_KEYS,
  EVENT_TYPES,
  FILE_PURPOSES,
  PLATFORM_ONLY_PERMISSIONS,
  newId,
  serializeGrants,
  type Principal,
  type RoleKey,
  STAFF_ROLE_KEYS,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import type postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PHASE5_EVENTS,
  PHASE5_FILE_PURPOSES,
  PHASE5_FUNCTIONS,
  PHASE5_RECORDS,
  PHASE5_SHARED_FRAGMENTS,
  PHASE5_STEM_PATTERN,
  PHASE5_TABLE_NAMES,
  PHASE5_TABLES,
  PHASE5_VIEWS,
  REFUSED,
  SWEEP_ORDER_NO,
  SWEEP_POOLS,
  SWEEP_RECORDS,
  addSweepRecords,
  asMigrator,
  asReporter,
  asPrincipalOn,
  asVoiceSession,
  callDefiner,
  closeDb,
  definerShapes,
  didNothing,
  entityMatrixFixture,
  forbiddenFields,
  hasPhase5Stem,
  isPhase5EventType,
  MATRIX_ROW_KEY,
  matrixId,
  principalFor,
  removeEntityMatrixFixture,
  ruleHolds,
  ownerTeamOf,
  tallyCompanyOf,
  withoutContextOn,
  withoutGrants,
  type EntityMatrixFixture,
  type MatrixRow,
  type MatrixTable,
  type Phase5Function,
  type Phase5Table,
  type Phase5TableName,
  type SweepDefinerShape,
  type SweepOutcome,
  type SweepParam,
  type SweepPool,
  type SweepRule,
  INDIA_TODAY,
} from '../../src/testing/index';

const MIGRATIONS = fileURLToPath(new URL('../../migrations/', import.meta.url));
/** A Phase 5 slice's migration (TC2, TC3, FN1 to FN6, HR1 to HR4), by its file name. */
const PHASE5_MIGRATION = /^\d{4}_((tc|fn|hr)\d|g5)_.+\.sql$/;

let fx: EntityMatrixFixture;

// ---- who the sweep reads as ------------------------------------------------------------------

interface Who {
  label: string;
  principal: Principal;
  /** An agent, the platform, a voice session or a connector: never a cost, rate or pay row. */
  restrictedNone: boolean;
  /** The connector: no row of any table or view. */
  readsNothing: boolean;
}

/** The roles whose voice sessions the sweep reads as: those with costs, money or pay to keep. */
const VOICE_ROLES: readonly RoleKey[] = [
  'executive',
  'general_manager',
  'accounts',
  'hr_admin',
  'project_manager',
];

/**
 * As the matrix does: each principal acts as the fixture's owner, in their team, so an `own` grant
 * reads the fixture's records and a leak through one is seen. The connector alone acts as itself.
 */
function owner(role: RoleKey, entityId: number): Principal {
  return principalFor(role, [entityId], {
    id: PHASE5_RECORDS.owner,
    teamId: ownerTeamOf(entityId),
  });
}

const connectorIn = (entityId: number): Principal =>
  principalFor('system:tally_connector', [entityId], { id: PHASE5_RECORDS.connector });

/** Every principal of the sweep acting in `entityId`. */
function principals(entityId: number): Who[] {
  const people = STAFF_ROLE_KEYS.map((r) => ({
    label: `${r} in company ${String(entityId)}`,
    principal: owner(r, entityId),
    restrictedNone: false,
    readsNothing: false,
  }));
  const agents = AGENT_ROLE_KEYS.map((r) => ({
    label: `${r} in company ${String(entityId)}`,
    principal: owner(r, entityId),
    restrictedNone: true,
    readsNothing: false,
  }));
  const voice = VOICE_ROLES.map((r) => ({
    label: `voice:${r} in company ${String(entityId)}`,
    principal: asVoiceSession(owner(r, entityId), newId()),
    restrictedNone: true,
    readsNothing: false,
  }));
  return [
    ...people,
    ...agents,
    {
      label: `system:workers in company ${String(entityId)}`,
      principal: owner('system:workers', entityId),
      restrictedNone: true,
      readsNothing: false,
    },
    ...voice,
    {
      label: `system:tally_connector in company ${String(entityId)}`,
      principal: connectorIn(entityId),
      restrictedNone: true,
      readsNothing: true,
    },
  ];
}

/** The sweep's principals: everyone in company 1, the staff roles in company 2 as well. */
const sweepWho = (): Who[] => [...principals(1), ...principals(2).filter((w) => !w.restrictedNone)];

// ---- the rows each table holds -------------------------------------------------------------------

/** The view's rows the sweep adds: a waiting sale and purchase in companies 1 and 2. */
const viewRows: { key: string; entities: number[]; restricted: boolean }[] = [];

/** The tables of no company, each with the one row the sweep reads and how its key is read. */
const NO_COMPANY_ROWS: Partial<Record<Phase5TableName, { key: string; column: string }>> = {
  tally_connectors: { key: PHASE5_RECORDS.connector, column: 'x.id::text' },
  // TC4: the release and the matrix connector's update report the sweep adds.
  tally_connector_releases: { key: PHASE5_RECORDS.release, column: 'x.id::text' },
  tally_connector_update_reports: { key: PHASE5_RECORDS.connector, column: 'x.connector_id::text' },
};

function tableRows(table: Phase5TableName): readonly MatrixRow[] {
  const only = NO_COMPANY_ROWS[table];
  if (only !== undefined) return [{ key: only.key, entities: null }];
  return fx.rows[table as MatrixTable];
}
const keyOf = (table: Phase5TableName): string =>
  NO_COMPANY_ROWS[table]?.column ?? MATRIX_ROW_KEY[table as MatrixTable];

const rule = (table: Phase5TableName): Phase5Table => PHASE5_TABLES[table];

function expectedKeys(table: Phase5TableName, who: Principal, entityId: number): string[] {
  const r = rule(table);
  return tableRows(table)
    .filter((row) =>
      row.entities === null
        ? ruleHolds(who, r.group)
        : row.entities.includes(entityId) && ruleHolds(who, r.readRow?.(row) ?? r.read),
    )
    .map((row) => row.key)
    .sort();
}

/** Whether any rule of the table lets `who` read a row of it. */
function readsAny(table: Phase5TableName, who: Principal): boolean {
  const r = rule(table);
  return (
    ruleHolds(who, r.read) ||
    ruleHolds(who, r.group) ||
    tableRows(table).some((row) => r.readRow !== undefined && ruleHolds(who, r.readRow(row)))
  );
}

interface Seen {
  table: string;
  keys: string[];
  otherCompany: number;
  total: number;
}

/** The database's error code, whether thrown bare or wrapped by Drizzle. */
function codeOf(e: unknown): string {
  const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
  const code = (cause as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : 'unknown';
}

/** What `who` reads of every table and of the view on `pool`. */
async function observe(who: Principal, pool: SweepPool, entityId: number): Promise<Seen[]> {
  return asPrincipalOn(who, pool, async ({ tx }) => {
    const out: Seen[] = [];
    for (const table of PHASE5_TABLE_NAMES) {
      const keys = tableRows(table)
        .map((r) => r.key)
        .join(',');
      const other = PHASE5_TABLES[table] as Phase5Table;
      const otherCompany =
        other.noCompany === true
          ? sql`0`
          : sql`(select count(*)::int from ${sql.identifier(table)} x
                  where x.entity_id is not null and x.entity_id <> ${entityId})`;
      const [row] = (await tx.execute(sql`
        select (select coalesce(array_agg(s.k), '{}') from (select ${sql.raw(keyOf(table))} as k
                  from ${sql.identifier(table)} x) s
                 where s.k = any(string_to_array(${keys}, ','))) as keys,
               ${otherCompany} as "otherCompany",
               (select count(*)::int from (select ${sql.raw(keyOf(table))} from ${sql.identifier(table)} x) t) as total`)) as unknown as Omit<
        Seen,
        'table'
      >[];
      if (row === undefined) throw new Error(`no answer for ${table}`);
      out.push({ table, ...row, keys: [...row.keys].sort() });
    }
    const [view] = (await tx.execute(sql`
      select coalesce(array_agg(x.id::text) filter (where x.id::text = any(string_to_array(${viewRows.map((r) => r.key).join(',')}, ','))), '{}') as keys,
             count(*) filter (where x.entity_id <> ${entityId})::int as "otherCompany",
             count(*)::int as total
        from unlinked_vouchers x`)) as unknown as Omit<Seen, 'table'>[];
    if (view === undefined) throw new Error('no answer for unlinked_vouchers');
    out.push({ table: 'unlinked_vouchers', ...view, keys: [...view.keys].sort() });
    return out;
  });
}

const VIEW = PHASE5_VIEWS.unlinked_vouchers;
const expectedViewKeys = (who: Principal, entityId: number): string[] =>
  viewRows
    .filter(
      (r) =>
        r.entities.includes(entityId) &&
        ruleHolds(who, r.restricted ? VIEW.restrictedRow : VIEW.read),
    )
    .map((r) => r.key)
    .sort();

/**
 * Company 1's records the sweep adds for its definers, each in the state its definer takes, so the
 * call reaches its answer instead of stopping at the record's state. Their ids are the fixture's
 * own kind (`matrixId`), so its clean-up removes them with the rest.
 */
const ADDED = {
  /** A sale from Tally that nothing links yet. */
  receivedSale: matrixId(1, 0x28),
  /** A snapshot held for a person, which would mark that sale removed. */
  heldSnapshot: matrixId(1, 0x29),
  /** The customer's own ledger in Tally. */
  ledger: matrixId(1, 0x2a),
  /** An approved leave of the person nobody manages. */
  leave: matrixId(1, 0x2b),
} as const;

const addDefinerRecords = () =>
  asMigrator(async (m) => {
    const connector = PHASE5_RECORDS.connector;
    const company = tallyCompanyOf(1);
    await m`insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id, type,
              type_name, voucher_no, voucher_date, amount, is_cancelled, is_optional, payload_json,
              state, state_changed_at, received_at, updated_at)
      values (${ADDED.receivedSale}, 1, ${company}, ${connector}, ${ADDED.receivedSale}, 1, 'sales', 'Sales',
              'G5/2', '2090-01-01', 10.00, false, false, '{}'::jsonb, 'received', now(), now(), now())`;
    await m`insert into tally_snapshots (id, entity_id, tally_company, connector_id, as_of, from_date, guid_count,
              live, tombstoned, missing, reappeared, state, held_guids, compared_at)
      values (${ADDED.heldSnapshot}, 1, ${company}, ${connector}, now(), '2090-01-01', 0, 1, 0, 0, 0,
              'held', ${[ADDED.receivedSale]}, now())`;
    await m`insert into tally_ledgers (id, entity_id, tally_company, connector_id, guid, alter_id, name, parent,
              opening_balance, closing_balance, as_of, received_at, updated_at)
      select ${ADDED.ledger}, 1, ${company}, ${connector}, ${ADDED.ledger}, 1, a.name, 'Sundry Debtors',
             0.00, 10.00, '2090-01-01', now(), now()
        from accounts a where a.id = ${PHASE5_RECORDS.account}`;
    await m`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date, to_date, days, state,
              requested_by, decided_by, decided_at)
      select ${ADDED.leave}, 1, ${PHASE5_RECORDS.unmanagedEmployee}, r.leave_type_id, '2098-02-04', '2098-02-04', 1,
             'approved', ${PHASE5_RECORDS.owner}, ${PHASE5_RECORDS.owner}, now()
        from leave_requests r where r.employee_id = ${PHASE5_RECORDS.unmanagedEmployee} limit 1`;
    // A new key waiting beside the connector's current one, so retiring the current is a change.
    await m`update tally_connectors set next_key_sealed = '{"v": 2}'::jsonb, next_key_hint = 'mx02'
             where id = ${connector}`;
    // The company's Tally is read again from its start, so its stored rows are of an older reading.
    await m`update tally_cursors set generation = 1 where entity_id = 1 and tally_company = ${company}`;
  });

/** TC4's rows the sweep adds, which name the fixture's connector and owner, so go before it. */
const removeReleaseRows = () =>
  asMigrator(async (m) => {
    await m`delete from tally_connector_update_reports where connector_id = ${PHASE5_RECORDS.connector}`;
    await m`delete from tally_connector_releases where id = ${PHASE5_RECORDS.release}`;
  });

beforeAll(async () => {
  // A run stopped before its end leaves them, and the fixture's own clean-up would trip on them.
  await removeReleaseRows();
  fx = await entityMatrixFixture();
  // The sweep's principals are named before the fixture is written (its ids are fixed).
  expect({
    owner: fx.ownerId,
    other: fx.otherUserId,
    teams: [fx.teamIds[1], fx.teamIds[2]],
  }).toEqual({
    owner: PHASE5_RECORDS.owner,
    other: PHASE5_RECORDS.otherUser,
    teams: [ownerTeamOf(1), ownerTeamOf(2)],
  });
  await addSweepRecords();
  await addDefinerRecords();
  // A waiting sale and purchase in companies 1 and 2, for the review queue's view (the matrix's
  // vouchers are received, not waiting).
  await asMigrator(async (m) => {
    for (const e of [1, 2]) {
      for (const restricted of [false, true]) {
        const id = newId();
        const table = restricted ? 'tally_purchase_vouchers' : 'tally_vouchers';
        await m.unsafe(
          `insert into ${table} (id, entity_id, tally_company, connector_id, guid, alter_id, type,
             type_name, voucher_no, voucher_date, amount, is_cancelled, is_optional, payload_json,
             state, state_changed_at, received_at, updated_at)
           values ($1, $2, $3, $4, $5, 1, $6, $7, 'G5/1', '2090-01-01', 10.00, false, false,
                   '{}'::jsonb, 'unlinked', now(), now(), now())`,
          [
            id,
            e,
            tallyCompanyOf(e),
            PHASE5_RECORDS.connector,
            id,
            restricted ? 'purchase' : 'sales',
            restricted ? 'Purchase' : 'Sales',
          ],
        );
        viewRows.push({ key: id, entities: [e], restricted });
      }
    }
    // TC4: a release (the lowest version there is, so no later publish is refused) and the
    // matrix connector's report of an update that failed, for the tables of no company.
    const version = '0.0.0';
    await m`insert into tally_connector_releases (id, version, download_url, sha256, signature, published_by)
      values (${PHASE5_RECORDS.release}, ${version},
              ${`https://github.com/techaust/shakti_prime/releases/download/tally-connector-v${version}/shakti-tally-connector.exe`},
              ${'0'.repeat(64)}, ${`${'A'.repeat(86)}==`}, ${PHASE5_RECORDS.owner})`;
    await m`insert into tally_connector_update_reports (connector_id, version, problem)
      values (${PHASE5_RECORDS.connector}, ${version}, 'download_failed')`;
  });
});

afterAll(async () => {
  await asMigrator(async (m) => {
    const sale = viewRows.filter((r) => !r.restricted).map((r) => r.key);
    const purchase = viewRows.filter((r) => r.restricted).map((r) => r.key);
    await m`delete from tally_vouchers where id = any(${sale}::uuid[])`;
    await m`delete from tally_purchase_vouchers where id = any(${purchase}::uuid[])`;
  });
  await removeReleaseRows();
  await removeEntityMatrixFixture();
  await closeDb();
});

// ---- point 1: the inventory and its guards --------------------------------------------------------

/** The tables, views and functions of the stems the catalogue holds that the inventory lacks. */
async function inventoryGaps(m: postgres.Sql | postgres.TransactionSql): Promise<{
  relations: string[];
  functions: string[];
}> {
  const relations = await m.unsafe<{ name: string }[]>(
    `select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm') and c.relname ~ $1
      order by 1`,
    [PHASE5_STEM_PATTERN],
  );
  const functions = await m.unsafe<{ fn: string }[]>(
    `select p.oid::regprocedure::text as fn from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'app' and p.proname ~ $1 order by 1`,
    [PHASE5_STEM_PATTERN],
  );
  const listed = new Set<string>([...PHASE5_TABLE_NAMES, ...Object.keys(PHASE5_VIEWS)]);
  return {
    relations: relations.map((r) => r.name).filter((name) => !listed.has(name)),
    functions: functions.map((f) => f.fn).filter((fn) => !(fn in PHASE5_FUNCTIONS)),
  };
}

/** The `app.` functions a Phase 5 migration creates or redefines, by name. */
function functionsOfPhase5Migrations(): string[] {
  const names = new Set<string>();
  for (const file of readdirSync(MIGRATIONS).filter((f) => PHASE5_MIGRATION.test(f))) {
    const text = readFileSync(`${MIGRATIONS}${file}`, 'utf8');
    for (const m of text.matchAll(
      /create\s+(?:or\s+replace\s+)?function\s+app\.([a-z0-9_]+)\s*\(/gi,
    )) {
      if (m[1] !== undefined) names.add(`app.${m[1]}`);
    }
  }
  // One a later migration dropped, and none made again, is no more.
  const standing = new Map<string, boolean>();
  for (const file of readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    const text = readFileSync(`${MIGRATIONS}${file}`, 'utf8');
    for (const m of text.matchAll(
      /(create\s+(?:or\s+replace\s+)?|drop\s+)function\s+(?:if\s+exists\s+)?app\.([a-z0-9_]+)\s*\(/gi,
    )) {
      standing.set(`app.${m[2] ?? ''}`, !(m[1] ?? '').toLowerCase().startsWith('drop'));
    }
  }
  return [...names].filter((name) => standing.get(name) !== false).sort();
}

const eventGaps = (types: readonly string[]): string[] =>
  types.filter((t) => isPhase5EventType(t) && !(t in PHASE5_EVENTS));
const purposeGaps = (purposes: readonly string[]): string[] =>
  purposes.filter((p) => hasPhase5Stem(p) && !(p in PHASE5_FILE_PURPOSES));

describe('the inventory holds every Phase 5 object (completeness guards)', () => {
  it('lists every table, view and app. function of the stems, and each it lists exists', async () => {
    expect(await asMigrator((m) => inventoryGaps(m))).toEqual({ relations: [], functions: [] });
    const present = await asMigrator((m) =>
      m.unsafe<{ fn: string }[]>(
        `select p.oid::regprocedure::text as fn from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app'`,
      ),
    );
    const have = new Set(present.map((p) => p.fn));
    expect(Object.keys(PHASE5_FUNCTIONS).filter((fn) => !have.has(fn))).toEqual([]);
    const relations = await asMigrator(
      (m) => m<{ name: string }[]>`
        select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relname = any(${[...PHASE5_TABLE_NAMES, 'unlinked_vouchers']})`,
    );
    expect(relations.map((r) => r.name).sort()).toEqual(
      [...PHASE5_TABLE_NAMES, 'unlinked_vouchers'].sort(),
    );
  });

  it('fails on a table and a function of the stems left out (made in a transaction and rolled back)', async () => {
    class Undo extends Error {}
    let gaps: Awaited<ReturnType<typeof inventoryGaps>> | undefined;
    await asMigrator((m) =>
      m
        .begin(async (tx) => {
          await tx.unsafe('create table g5_probe_payment_plans (id int)');
          await tx.unsafe(
            'create function app.g5_probe_tally_echo() returns int language sql as $$ select 1 $$',
          );
          gaps = await inventoryGaps(tx);
          throw new Undo();
        })
        .catch((e: unknown) => {
          if (!(e instanceof Undo)) throw e;
        }),
    );
    expect(gaps).toEqual({
      relations: ['g5_probe_payment_plans'],
      functions: ['app.g5_probe_tally_echo()'],
    });
    const after = await asMigrator((m) => inventoryGaps(m));
    expect(after).toEqual({ relations: [], functions: [] });
  });

  it('lists every function a Phase 5 migration creates or redefines, whatever its name', () => {
    const listed = new Set(Object.keys(PHASE5_FUNCTIONS).map((fn) => fn.replace(/\(.*$/, '')));
    const made = functionsOfPhase5Migrations();
    expect(made.length).toBeGreaterThan(100);
    expect(made.filter((fn) => !listed.has(fn))).toEqual([]);
  });

  it('lists every Phase 5 event and file purpose of the catalogue, and fails on one left out', () => {
    expect(eventGaps(EVENT_TYPES)).toEqual([]);
    expect(
      Object.keys(PHASE5_EVENTS).filter((t) => !(EVENT_TYPES as string[]).includes(t)),
    ).toEqual([]);
    expect(purposeGaps(FILE_PURPOSES)).toEqual([]);
    expect(
      Object.keys(PHASE5_FILE_PURPOSES).filter(
        (p) => !(FILE_PURPOSES as readonly string[]).includes(p),
      ),
    ).toEqual([]);
    // A catalogue with one more of each fails.
    expect(eventGaps([...EVENT_TYPES, 'finance.refund.recorded', 'hr.payslip.sent'])).toEqual([
      'finance.refund.recorded',
      'hr.payslip.sent',
    ]);
    expect(purposeGaps([...FILE_PURPOSES, 'payment_receipt'])).toEqual(['payment_receipt']);
  });

  it('every listed table forces row security, and the view reads as its caller', async () => {
    const rows = await asMigrator(
      (m) => m<{ name: string; rls: boolean; force: boolean }[]>`
        select c.relname as name, c.relrowsecurity as rls, c.relforcerowsecurity as force
          from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relname = any(${PHASE5_TABLE_NAMES})`,
    );
    expect(rows.filter((r) => !r.rls || !r.force).map((r) => r.name)).toEqual([]);
    const [view] = await asMigrator(
      (m) => m<{ options: string[] | null }[]>`
        select c.reloptions as options from pg_class c where c.oid = 'public.unlinked_vouchers'::regclass`,
    );
    expect(view?.options ?? []).toContain('security_invoker=true');
  });
});

// ---- point 2: tables and views, per role, company and pool ----------------------------------------

describe.each(SWEEP_POOLS)('every Phase 5 table and view on the %s pool', (pool) => {
  it('answers nothing with no settings at all (fail closed)', async () => {
    const problems: unknown[] = [];
    for (const table of [...PHASE5_TABLE_NAMES, 'unlinked_vouchers']) {
      const key = table === 'unlinked_vouchers' ? 'x.id' : keyOf(table as Phase5TableName);
      const [row] = await withoutContextOn<{ n: number }>(
        pool,
        sql`select count(*)::int as n from (select ${sql.raw(key)} from ${sql.identifier(table)} x) t`,
      );
      if (row?.n !== 0) problems.push({ table, rows: row?.n });
    }
    expect(problems).toEqual([]);
  });

  it.each(sweepWho().map((w) => [w.label, w] as const))(
    'as %s: exactly the rows each rule gives, nothing of another company',
    async (_label, who) => {
      const entityId = who.principal.entityIds[0] ?? 0;
      const problems: unknown[] = [];
      for (const seen of await observe(who.principal, pool, entityId)) {
        const isView = seen.table === 'unlinked_vouchers';
        const table = seen.table as Phase5TableName;
        const expected = isView
          ? expectedViewKeys(who.principal, entityId)
          : expectedKeys(table, who.principal, entityId);
        const restricted = isView ? undefined : (PHASE5_TABLES[table] as Phase5Table).restricted;
        if (who.readsNothing) {
          if (seen.total !== 0) problems.push({ ...seen, line: 'the connector reads a row' });
          continue;
        }
        if (JSON.stringify(seen.keys) !== JSON.stringify(expected)) {
          problems.push({ table: seen.table, expected, seen: seen.keys });
        }
        if (seen.otherCompany !== 0) problems.push({ ...seen, line: 'another company' });
        if (!isView && !readsAny(table, who.principal) && seen.total !== 0) {
          problems.push({ ...seen, line: 'rows without the read rule' });
        }
        if (who.restrictedNone && restricted !== undefined && seen.total !== 0) {
          problems.push({ ...seen, line: `a ${restricted} row to ${who.label}` });
        }
        if (
          isView &&
          who.restrictedNone &&
          seen.keys.some((k) => viewRows.find((r) => r.key === k)?.restricted)
        ) {
          problems.push({ ...seen, line: `a purchase's rate to ${who.label}` });
        }
      }
      expect(problems).toEqual([]);
    },
  );
});

/** Finding 2's three roles: those whose people read pay, each through a voice session (SECURITY §3.4). */
const VOICE_PAY_ROLES = ['executive', 'hr_admin', 'accounts'] as const satisfies RoleKey[];
const PAY_TABLES = PHASE5_TABLE_NAMES.filter(
  (t) => (PHASE5_TABLES[t] as Phase5Table).restricted === 'pay',
);

describe('a voice session reads no pay, whoever speaks (finding 2, SECURITY §3.4)', () => {
  it.each(VOICE_PAY_ROLES)(
    'the %s reads pay rows; their voice session reads none',
    async (role) => {
      const person = owner(role, 1);
      const voice = asVoiceSession(person, newId());
      const pay = (seen: Seen[]) =>
        seen.filter((x) => (PAY_TABLES as readonly string[]).includes(x.table) && x.total > 0);
      expect(pay(await observe(person, 'app_user', 1)).length).toBeGreaterThan(0);
      for (const pool of SWEEP_POOLS) {
        expect(pay(await observe(voice, pool, 1))).toEqual([]);
      }
    },
  );
});

describe('the rules hold the design’s lines (point 2)', () => {
  const company1 = () => principals(1);
  const by = (label: string): Principal => {
    const found = company1().find((w) => w.label === `${label} in company 1`);
    if (found === undefined) throw new Error(`no ${label}`);
    return found.principal;
  };

  it('the General Manager reads no cost, no supplier rate and no purchase row of the queue', () => {
    const gm = by('general_manager');
    for (const table of PHASE5_TABLE_NAMES) {
      const r = PHASE5_TABLES[table] as Phase5Table;
      if (r.restricted === 'cost' || r.restricted === 'rate') {
        expect({ table, reads: readsAny(table, gm) }).toEqual({ table, reads: false });
      }
    }
    expect(ruleHolds(gm, VIEW.restrictedRow)).toBe(false);
  });

  it('the Inventory Manager reads no cost (margins), and a supplier’s rate only as its grants say', () => {
    const im = by('inventory_manager');
    for (const table of PHASE5_TABLE_NAMES) {
      if ((PHASE5_TABLES[table] as Phase5Table).restricted === 'cost') {
        expect({ table, reads: readsAny(table, im) }).toEqual({ table, reads: false });
      }
    }
  });

  it('pay reaches only the payee, HR, the Executive or hr.export', () => {
    const readers = (table: Phase5TableName) =>
      STAFF_ROLE_KEYS.filter((r) => readsAny(table, owner(r, 1)));
    expect(readers('incentive_rules')).toEqual(['executive', 'hr_admin']);
    expect(readers('salary_sheets')).toEqual(['executive', 'accounts', 'hr_admin']);
    // Everyone's accruals by HR and the Executive; a payee's own by the payee (`own`).
    const others = fx.rows.incentive_accruals.find((r) => r.hr === 'managed');
    if (others === undefined) throw new Error('no accrual of another person');
    const accruals = PHASE5_TABLES.incentive_accruals;
    expect(STAFF_ROLE_KEYS.filter((r) => ruleHolds(owner(r, 1), accruals.readRow(others)))).toEqual(
      ['executive', 'hr_admin'],
    );
  });
});

/** The Phase 5 tables `readonly_reporter` may select from (FN1's, FN3's and TC3's). */
const REPORTER_TABLES = [
  'payment_milestone_templates',
  'payment_milestones',
  'payment_reminders',
  'payments',
  'proforma_lines',
  'proformas',
  'reconciliation_links',
] as const satisfies readonly Phase5TableName[];

describe('readonly_reporter reads no Phase 5 row (point 2)', () => {
  // The catalogue first: where the role may select at all, row security is forced and no policy is
  // for it (or for `public`). Then the role itself signs in and reads.
  it('each table and the view is closed to it, or forced row security gives it no policy', async () => {
    const rows = await asMigrator(
      (m) => m<{ name: string; select: boolean; force: boolean; policies: string[] }[]>`
        select c.relname as name,
               has_any_column_privilege('readonly_reporter', c.oid, 'SELECT') as select,
               c.relforcerowsecurity as force,
               coalesce((select array_agg(p.policyname::text) from pg_policies p
                          where p.schemaname = 'public' and p.tablename = c.relname
                            and p.cmd in ('SELECT', 'ALL')
                            and (p.roles && array['readonly_reporter', 'public']::name[])), '{}') as policies
          from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relname = any(${[...PHASE5_TABLE_NAMES, 'unlinked_vouchers']})`,
    );
    expect(rows.length).toBe(PHASE5_TABLE_NAMES.length + 1);
    const open = rows.filter((r) => r.select && (!r.force || r.policies.length > 0));
    expect(open).toEqual([]);
    // The tables it may select from: FN1's, FN3's and TC3's, each forced and with no policy for it.
    expect(
      rows
        .filter((r) => r.select)
        .map((r) => r.name)
        .sort(),
    ).toEqual([...REPORTER_TABLES].sort());
  });

  const DENIED = 'permission denied';

  /** What the role gets from one read, acting with an Executive's settings in company 1. */
  const answers = (sqlOf: postgres.Sql, read: (tx: postgres.TransactionSql) => Promise<number>) =>
    sqlOf
      .begin(async (tx) => {
        const who = owner('executive', 1);
        await tx`
        select set_config('app.user_id', ${who.id}, true),
               set_config('app.entity_ids', '{1}', true),
               set_config('app.role', ${who.roleKey}, true),
               set_config('app.permissions', ${serializeGrants(who.permissions)}, true),
               set_config('app.team_id', ${who.teamId ?? ''}, true)`;
        return read(tx);
      })
      .then(
        (rows) => rows,
        (e: unknown) => {
          // Refused the table or the function itself; a guard inside a function it could call
          // raises the same code with a message of its own.
          const message = e instanceof Error ? e.message : String(e);
          return codeOf(e) === REFUSED && message.startsWith('permission denied for ')
            ? DENIED
            : `${codeOf(e)} ${message}`;
        },
      );

  it('signed in as itself it reads its company, and no row of any Phase 5 table or of the view', async () => {
    const seen: Record<string, number | string> = {};
    await asReporter(async (reporter) => {
      const [role] = await reporter<{ session: string; current: string }[]>`
        select session_user as session, current_user as current`;
      expect(role).toEqual({ session: 'readonly_reporter', current: 'readonly_reporter' });
      // The control: the settings are read and the role reads, so nothing below is a refusal of
      // the sign-in or of the statement.
      expect(
        await answers(
          reporter,
          async (tx) => (await tx`select id from entities where id = 1`).length,
        ),
      ).toBe(1);
      for (const table of [...PHASE5_TABLE_NAMES, 'unlinked_vouchers']) {
        seen[table] = await answers(
          reporter,
          async (tx) => (await tx`select count(*)::int as n from ${tx(table)}`)[0]?.n as number,
        );
      }
    });
    // The rows are there for it to miss: the migrator's own count of each table it may select.
    for (const table of REPORTER_TABLES) {
      const [row] = await asMigrator(
        (m) => m<{ n: number }[]>`select count(*)::int as n from ${m(table)} where entity_id = 1`,
      );
      expect({ table, rows: (row?.n ?? 0) > 0 }).toEqual({ table, rows: true });
    }
    expect(seen).toEqual(
      Object.fromEntries(
        [...PHASE5_TABLE_NAMES, 'unlinked_vouchers'].map((table) => [
          table,
          (REPORTER_TABLES as readonly string[]).includes(table) ? 0 : DENIED,
        ]),
      ),
    );
  });

  it('signed in as itself it may call no Phase 5 definer', async () => {
    const shapes = await definerShapes(
      Object.entries(PHASE5_FUNCTIONS)
        .filter(([, f]) => f.kind === 'definer')
        .map(([fn]) => fn),
    );
    const called: Record<string, number | string> = {};
    await asReporter(async (reporter) => {
      // The control: a function the role may execute answers it.
      expect(
        await answers(
          reporter,
          async (tx) =>
            (await tx`select app.user_id() as id where app.user_id() is not null`).length,
        ),
      ).toBe(1);
      for (const shape of shapes) {
        const args = shape.params.map((p) => `null::${p.type}`).join(', ');
        called[shape.fn] = await answers(
          reporter,
          async (tx) => (await tx.unsafe(`select * from ${shape.name}(${args})`)).length,
        );
      }
    });
    expect(shapes.length).toBeGreaterThan(50);
    expect(Object.entries(called).filter(([, outcome]) => outcome !== DENIED)).toEqual([]);
  });
});

describe('no request role writes beyond a table’s own insert rule (point 2)', () => {
  it('app_user holds only the listed writes; app_reader and readonly_reporter hold none', async () => {
    const rows = await asMigrator(
      (m) => m<
        {
          name: string;
          role: string;
          insert: boolean;
          update: boolean;
          delete: boolean;
          truncate: boolean;
        }[]
      >`
        select c.relname as name, r.role,
               has_table_privilege(r.role, c.oid, 'INSERT') as insert,
               has_any_column_privilege(r.role, c.oid, 'UPDATE') as update,
               has_table_privilege(r.role, c.oid, 'DELETE') as delete,
               has_table_privilege(r.role, c.oid, 'TRUNCATE') as truncate
          from pg_class c join pg_namespace n on n.oid = c.relnamespace
         cross join unnest(array['app_user', 'app_reader', 'readonly_reporter', 'auth_service',
                                 'outbox_publisher', 'webhook_receiver']) r(role)
         where n.nspname = 'public' and c.relname = any(${[...PHASE5_TABLE_NAMES, 'unlinked_vouchers']})`,
    );
    const problems: unknown[] = [];
    for (const row of rows) {
      const listed =
        row.role === 'app_user' && row.name !== 'unlinked_vouchers'
          ? ((PHASE5_TABLES[row.name as Phase5TableName] as Phase5Table).writes ?? {})
          : {};
      const expected = {
        insert: listed.insert === true,
        update: listed.update === true,
        delete: listed.delete === true,
        truncate: false,
      };
      const got = {
        insert: row.insert,
        update: row.update,
        delete: row.delete,
        truncate: row.truncate,
      };
      if (JSON.stringify(got) !== JSON.stringify(expected)) {
        problems.push({ table: row.name, role: row.role, expected, got });
      }
    }
    expect(problems).toEqual([]);
  });

  it('an append-only or definer-written table is changed by no request role', () => {
    const appendOnly = PHASE5_TABLE_NAMES.filter(
      (t) => (PHASE5_TABLES[t] as Phase5Table).appendOnly === true,
    );
    expect(appendOnly.sort()).toEqual(
      [
        'expense_reimbursements',
        'incentive_accruals',
        'job_budgets',
        'job_cost_entries',
        'payment_reminders',
        'order_money_settlements',
        'payments',
        'reconciliation_links',
        'salary_sheet_lines',
        'salary_sheet_runs',
        'salary_sheets',
        'stock_valuation_checks',
        'tally_connector_releases',
        'tally_connector_update_reports',
        'tally_voucher_tombstones',
      ].sort(),
    );
    for (const table of appendOnly) {
      const writes = (PHASE5_TABLES[table] as Phase5Table).writes ?? {};
      expect({ table, update: writes.update, delete: writes.delete }).toEqual({
        table,
        update: undefined,
        delete: undefined,
      });
    }
  });

  it('a stock valuation check is recorded only with finance.cost.read (its own insert rule)', async () => {
    const outcomes: Record<string, string> = {};
    for (const role of ['general_manager', 'inventory_manager', 'agent:chief'] as const) {
      try {
        await asPrincipalOn(owner(role, 1), 'app_user', async ({ tx }) => {
          await tx.execute(sql`
            insert into stock_valuation_checks (id, entity_id, month_end, version, bos_value,
                                                tally_value, tally_source, created_by)
            values (${newId()}, 1, '2091-01-31', 1, 1.00, 1.00, 'entered', ${fx.ownerId})`);
          throw new Error('inserted');
        });
      } catch (e) {
        outcomes[role] = e instanceof Error && e.message === 'inserted' ? 'inserted' : codeOf(e);
      }
    }
    expect(outcomes).toEqual({
      general_manager: '42501',
      inventory_manager: '42501',
      'agent:chief': '42501',
    });
  });
});

// ---- point 3: definers --------------------------------------------------------------------------

/** A listed function's entry (the guards above prove every one exists). */
function fnOf(fn: string): Phase5Function {
  const f = PHASE5_FUNCTIONS[fn];
  if (f === undefined) throw new Error(`${fn} is not in the inventory`);
  return f;
}

interface FunctionRow {
  fn: string;
  definer: boolean;
  trigger: boolean;
  config: string[] | null;
  app: boolean;
  reader: boolean;
  public: boolean;
  reporter: boolean;
  others: boolean;
}

describe('every Phase 5 function is the kind the inventory says (point 3)', () => {
  let rows: FunctionRow[];
  beforeAll(async () => {
    rows = await asMigrator(
      (m) => m<FunctionRow[]>`
        select p.oid::regprocedure::text as fn, p.prosecdef as definer,
               p.prorettype = 'trigger'::regtype as trigger, p.proconfig as config,
               has_function_privilege('app_user', p.oid, 'EXECUTE') as app,
               has_function_privilege('app_reader', p.oid, 'EXECUTE') as reader,
               has_function_privilege('public', p.oid, 'EXECUTE') as public,
               has_function_privilege('readonly_reporter', p.oid, 'EXECUTE') as reporter,
               (has_function_privilege('auth_service', p.oid, 'EXECUTE')
                 or has_function_privilege('outbox_publisher', p.oid, 'EXECUTE')
                 or has_function_privilege('webhook_receiver', p.oid, 'EXECUTE')) as others
          from pg_proc p
         where p.oid::regprocedure::text = any(${Object.keys(PHASE5_FUNCTIONS)})`,
    );
  });

  it('each has an empty search path', () => {
    expect(rows.length).toBe(Object.keys(PHASE5_FUNCTIONS).length);
    expect(
      rows.filter((r) => !(r.config ?? []).includes('search_path=""')).map((r) => r.fn),
    ).toEqual([]);
  });

  it('each definer is security definer, closed to public and readonly_reporter, on the pools listed', () => {
    const problems: unknown[] = [];
    for (const row of rows) {
      const f = fnOf(row.fn);
      const pools = f.pools ?? [];
      const expected = {
        definer:
          f.kind === 'definer' || f.kind === 'internal'
            ? true
            : f.kind === 'trigger'
              ? row.definer
              : false,
        trigger: f.kind === 'trigger',
        app: f.kind === 'trigger' ? row.app : pools.includes('app_user'),
        reader: f.kind === 'trigger' ? row.reader : pools.includes('app_reader'),
        public: f.public !== undefined,
        reporter: f.public !== undefined,
        others: f.public !== undefined,
      };
      const got = {
        definer: row.definer,
        trigger: row.trigger,
        app: row.app,
        reader: row.reader,
        public: row.public,
        reporter: row.reporter,
        others: row.others,
      };
      if (JSON.stringify(got) !== JSON.stringify(expected))
        problems.push({ fn: row.fn, expected, got });
      if (f.kind === 'definer' && f.callers === undefined && f.open === undefined) {
        problems.push({ fn: row.fn, line: 'a definer without its callers' });
      }
    }
    expect(problems).toEqual([]);
  });

  it('the trigger functions public may execute are the five listed, each of which returns trigger', () => {
    const open = rows
      .filter((r) => r.public && r.trigger)
      .map((r) => r.fn)
      .sort();
    expect(open).toEqual([
      'app.attendance_event_reviews_check()',
      'app.expense_claims_guard()',
      'app.leave_requests_guard()',
      'app.payment_reminders_append_only()',
      'app.regularisations_guard()',
    ]);
    expect(rows.filter((r) => r.public && !r.trigger).map((r) => r.fn)).toEqual([
      'app.file_purpose_grant(text,text)',
    ]);
  });
});

/** The record a parameter names, or a fresh id. */
function recordFor(fn: string, param: string): string | null {
  const f = PHASE5_FUNCTIONS[fn];
  const chosen = f?.with?.[param];
  if (chosen !== undefined) return PHASE5_RECORDS[chosen];
  const R = PHASE5_RECORDS;
  const byName: Record<string, string | null> = {
    p_connector: R.connector,
    p_order: R.order,
    p_account: R.account,
    p_proforma: R.proforma,
    p_milestone: R.milestone,
    p_employee: R.unmanagedEmployee,
    p_manager: R.unmanagedEmployee,
    p_claim: R.claim,
    p_voucher: R.sale,
    p_snapshot: R.snapshot,
    p_accrual: R.accrual,
    p_sheet: R.sheet,
    p_ref: R.order,
    p_exclude: null,
    p_after: null,
    p_after_id: null,
    // Named by the staff record instead.
    p_person: null,
  };
  return param in byName ? (byName[param] ?? null) : newId();
}

const RECORD_LISTS: Record<string, () => string[]> = {
  p_employee_ids: () => [PHASE5_RECORDS.unmanagedEmployee],
  p_claims: () => [PHASE5_RECORDS.claim],
  p_accruals: () => [PHASE5_RECORDS.accrual],
  p_users: () => [PHASE5_RECORDS.otherUser],
  p_partners: () => [PHASE5_RECORDS.account],
  p_orders: () => [PHASE5_RECORDS.order],
  p_ids: () => [PHASE5_RECORDS.milestone],
};

/**
 * The arguments a definer takes where the default by name and type stops at a check of the
 * argument itself, past its guard: with these it reaches its answer (or the refusal `PAST_GUARD`
 * names).
 */
const ARGUMENTS: Readonly<Record<string, Readonly<Record<string, () => SQL>>>> = {
  'app.attach_proforma_pdf(smallint,uuid,uuid,integer)': {
    p_file: () => uuid(matrixId(1, 0xa4)),
  },
  'app.attendance_leave_days(uuid[],date,date)': {
    p_from: () => sql`'2098-02-01'::date`,
    p_to: () => sql`'2098-02-28'::date`,
  },
  'app.attendance_open_visit(smallint,uuid,timestamp with time zone)': {
    p_project: () => uuid(SWEEP_RECORDS.project),
    p_at: () => sql`now()`,
  },
  'app.attendance_selfies_due(text,timestamp with time zone,integer)': {
    p_bucket: () => sql`'matrix'::text`,
  },
  'app.cancel_order_finance(uuid)': { p_order: () => uuid(SWEEP_RECORDS.cancelledOrder) },
  'app.drop_attendance_selfie(smallint,uuid,timestamp with time zone)': {
    p_file: () => uuid(matrixId(1, 0xc0)),
  },
  // A visit on the day of the fixture's approved leave.
  'app.leave_meeting_visit(smallint,uuid[],timestamp with time zone,timestamp with time zone)': {
    p_people: () => sql`array[${uuid(PHASE5_RECORDS.otherUser)}]`,
    p_from: () => sql`'2098-02-02T04:00:00Z'::timestamptz`,
    p_to: () => sql`'2098-02-02T06:00:00Z'::timestamptz`,
  },
  'app.expense_claim_cost_entries(uuid)': { p_claim: () => uuid(SWEEP_RECORDS.approvedClaim) },
  'app.expense_reimburse_month(smallint,date)': {
    p_month_end: () => sql`'1990-01-31'::date`,
  },
  'app.incentive_close_record(jsonb)': {
    p: () => json({ entityId: 1, id: newId(), month: '1990-01-01' }),
  },
  'app.incentive_commission_facts(smallint,uuid)': {
    p_commission: () => uuid(SWEEP_RECORDS.releasedCommission),
  },
  'app.incentive_copy_partner(jsonb)': {
    p: () =>
      json({ entityId: 1, id: newId(), commissionAccrualId: SWEEP_RECORDS.releasedCommission }),
  },
  'app.incentive_move(jsonb)': {
    p: () =>
      json({
        entityId: 1,
        rows: [
          { id: newId(), accrualId: SWEEP_RECORDS.partnerAccrual, kind: 'cancel', from: 'accrued' },
        ],
      }),
  },
  'app.incentive_orders_paid(smallint,uuid[])': {
    p_orders: () => sql`array[${SWEEP_RECORDS.paidOrder}::uuid]`,
  },
  'app.incentive_rule_publish(jsonb)': {
    p: () =>
      json({
        entityId: 1,
        id: newId(),
        roleKey: 'accounts',
        metric: 'orders',
        effectiveFrom: '2090-02-01',
        archived: true,
      }),
  },
  'app.notice_finance_people(smallint,uuid)': { p_order: () => uuid(SWEEP_RECORDS.unplannedOrder) },
  'app.payment_reminder_queue(uuid,date,smallint[],jsonb,text)': { p_values: () => json([]) },
  'app.recon_candidates(smallint,text,text)': {
    p_buyer_order_no: () => sql`${SWEEP_ORDER_NO}::text`,
  },
  'app.recon_commission(uuid)': { p_order: () => uuid(SWEEP_RECORDS.order) },
  'app.recon_link(jsonb)': {
    p_link: () =>
      json({
        id: newId(),
        voucherId: waitingSale(),
        method: 'manual',
        orderId: PHASE5_RECORDS.order,
        refType: 'sales_order',
        refId: PHASE5_RECORDS.order,
        applied: 0,
      }),
  },
  // The fixture's payment that waits though its order is confirmed, brought due from that day.
  'app.order_payments_follow(uuid,jsonb)': {
    p_order: () => uuid(SWEEP_RECORDS.order),
    p_rows: () => sql`(
      select jsonb_agg(jsonb_build_object('id', m.id, 'isNew', false, 'seq', m.seq, 'splitFrom', null,
               'amount', m.amount::text, 'state', 'due', 'invoiceLinkId', null,
               'dueOn', (so.confirmed_at at time zone 'Asia/Kolkata')::date))
        from payment_milestones m join sales_orders so on so.id = m.sales_order_id
       where m.id = ${SWEEP_RECORDS.waitingPayment}::uuid)`,
  },
  // The matrix's order with a settlement and no money behind it: a sum below nought, not nothing.
  'app.order_money_owed(uuid)': { p_order: () => uuid(matrixId(1, 0x31)) },
  'app.order_money_settle(uuid,uuid,numeric,text)': {
    p_order: () => uuid(SWEEP_RECORDS.cancelledOrder),
    p_id: () => uuid(newId()),
  },
  // The entity matrix's settlement.
  'app.order_money_unsettle(uuid,uuid,text)': {
    p_settlement: () => uuid(matrixId(1, 0xf7)),
    p_id: () => uuid(newId()),
    p_note: () => sql`'taken back by the sweep'::text`,
  },
  'app.order_payments_lock(uuid)': { p_order: () => uuid(matrixId(1, 0x31)) },
  'app.payment_let_go(uuid,text)': {
    p_payment: () => uuid(PHASE5_RECORDS.milestone),
    p_reason: () => sql`'let go by the sweep'::text`,
  },
  // The entity matrix's credited goods, whose order has no plan to take anything off.
  'app.order_goods_never_invoiced(uuid,text,jsonb,numeric)': {
    p_id: () => uuid(matrixId(1, 0xf6)),
    p_note: () => sql`'said by the sweep'::text`,
    p_rows: () => json([]),
    p_over: () => sql`0::numeric`,
  },
  'app.orders_to_follow(smallint,uuid,integer)': { p_after: () => sql`null::uuid` },
  'app.recon_undo(jsonb)': {
    p_undo: () => json({ linkId: PHASE5_RECORDS.link, undoId: newId(), reason: 'altered' }),
  },
  'app.recon_order_state(uuid,text,text)': { p_from: () => sql`'draft'::text` },
  'app.recon_voucher_state(uuid,text)': {
    p_voucher: () => sql`${ADDED.receivedSale}::uuid`,
    p_to: () => sql`'unlinked'::text`,
  },
  'app.record_order_milestone_failure(uuid,text)': {
    p_order: () => uuid(SWEEP_RECORDS.unplannedOrder),
    p_reason: () => sql`'forbidden'::text`,
  },
  // February 2098, the month of the fixture's leave and corrections.
  'app.salary_sheet_attendance(smallint,date)': {
    p_month_end: () => sql`'2098-02-28'::date`,
  },
  'app.salary_sheet_attach_file(uuid,uuid,text,text,text,integer,text)': {
    p_file: () => sql`${SHEET_FILE}::uuid`,
    p_key: () => sql`${`1/salary_sheet/${SHEET_FILE}.xlsx`}::text`,
    p_sha256: () => sql`${'0'.repeat(64)}::text`,
  },
  'app.salary_sheet_issue(smallint,date,integer,text,jsonb)': {
    p_month_end: () => sql`'1990-01-31'::date`,
    p_seen: () => sql`0`,
  },
  'app.stock_valuation_check_follows(smallint,date,integer,numeric)': {
    p_month_end: () => sql`'2090-01-31'::date`,
    p_version: () => sql`2`,
    p_bos_value: () => sql`100::numeric`,
  },
  'app.tally_connector_alerted(uuid,text)': { p_kind: () => sql`'silent'::text` },
  'app.tally_connector_map(uuid,text,smallint)': { p_company: () => sql`'MX Tally new'::text` },
  'app.tally_cursor_move(smallint,text,bigint)': { p_to: () => sql`100::bigint` },
  // Company 2's sale, which company 1's reading would claim.
  'app.tally_guids_elsewhere(smallint,text,text,text[])': {
    p_kind: () => sql`'voucher'::text`,
    p_guids: () => sql`array[${waitingSale(2)}::text]`,
  },
  'app.tally_ledger_balances_write(smallint,text,jsonb)': {
    p_rows: () => json([{ guid: ADDED.ledger, closing_balance: 20, as_of: '2090-01-02' }]),
  },
  'app.tally_ledgers_write(smallint,text,jsonb)': {
    p_rows: () => {
      const ledger = newId();
      return json([
        {
          id: ledger,
          guid: ledger,
          alter_id: 1,
          name: 'matrix ledger',
          parent: 'Sundry Debtors',
          opening_balance: 0,
          closing_balance: 10,
          as_of: '2090-01-01',
        },
      ]);
    },
  },
  'app.tally_refused_write(smallint,text,jsonb)': {
    p_rows: () =>
      json([
        {
          id: newId(),
          kind: 'voucher',
          guid: newId(),
          alter_id: 1,
          reason: 'connector_refused',
          field: 'amount',
        },
      ]),
  },
  'app.tally_release_publish(uuid,text,text,text,text)': {
    // The highest version there may be, so it is newer than any published before it.
    p_version: () => sql`'9999.9999.999999'::text`,
    p_url: () =>
      sql`'https://github.com/techaust/shakti_prime/releases/download/tally-connector-v9999.9999.999999/shakti-tally-connector.exe'::text`,
    p_sha256: () => sql`${'0'.repeat(64)}::text`,
    p_signature: () => sql`${`${'A'.repeat(86)}==`}::text`,
  },
  'app.tally_snapshot_write(uuid,smallint,text,timestamp with time zone,date,integer,integer,integer,integer,integer,text,text[],text[])':
    { p_state: () => sql`'applied'::text` },
  'app.tally_tombstone(uuid,text[],uuid[])': {
    p_snapshot: () => sql`${ADDED.heldSnapshot}::uuid`,
    p_guids: () => sql`${`{${ADDED.receivedSale}}`}::text[]`,
    p_new_ids: () => sql`array[${newId()}::uuid]`,
  },
  'app.tally_update_report_write(text,text)': {
    p_version: () => sql`'0.0.1'::text`,
    p_problem: () => sql`'download_failed'::text`,
  },
  'app.tally_vouchers_known(smallint,text,text[])': { p_guids: () => sql`null::text[]` },
  'app.tally_vouchers_reread(smallint,text,jsonb)': {
    p_rows: () => json([{ guid: ADDED.receivedSale }]),
  },
  'app.tally_vouchers_write(smallint,text,jsonb)': {
    p_rows: () => {
      const sale = newId();
      return json([
        {
          id: sale,
          guid: sale,
          alter_id: 1,
          type: 'sales',
          type_name: 'Sales',
          voucher_no: 'G5/3',
          voucher_date: '2090-01-01',
          amount: 10,
          is_cancelled: false,
          is_optional: false,
          payload: {},
          state: 'received',
        },
      ]);
    },
  },
  'app.whatsapp_send_extras(uuid)': { p_message: () => uuid(SWEEP_RECORDS.outboundMessage) },
};

/** The file a sheet's call names, whose key carries its id. */
const SHEET_FILE = newId();
const json = (value: unknown): SQL => sql`${JSON.stringify(value)}::jsonb`;
const uuid = (value: string): SQL => sql`${value}::uuid`;
/** The sale of a company waiting in the review queue: its id, which is its GUID in Tally too. */
function waitingSale(entityId = 1): string {
  const sale = viewRows.find((r) => !r.restricted && r.entities.includes(entityId));
  if (sale === undefined) throw new Error(`no waiting sale in company ${String(entityId)}`);
  return sale.key;
}

/** An argument naming one of company 1's records, by the parameter's name and type. */
function argumentFor(fn: string, param: SweepParam): SQL {
  const n = param.name;
  const own = ARGUMENTS[fn]?.[n];
  if (own !== undefined) return own();
  switch (param.type) {
    case 'uuid': {
      const id = recordFor(fn, n);
      return id === null ? sql`null::uuid` : sql`${id}::uuid`;
    }
    case 'uuid[]':
      return sql`${`{${(RECORD_LISTS[n]?.() ?? []).join(',')}}`}::uuid[]`;
    case 'smallint':
      return sql`1::smallint`;
    case 'smallint[]':
      return sql`'{0}'::smallint[]`;
    case 'integer':
      return n === 'p_limit' ? sql`50` : sql`1`;
    case 'bigint':
      return sql`1::bigint`;
    case 'numeric':
      return sql`1::numeric`;
    case 'boolean':
      return sql`false`;
    case 'text':
      if (n === 'p_company') return sql`${tallyCompanyOf(1)}::text`;
      if (n === 'p_ref_type') return sql`'sales_order'::text`;
      if (n === 'p_from' || n === 'p_to') return sql`'confirmed'::text`;
      return sql`'g5'::text`;
    case 'text[]':
      return sql`'{}'::text[]`;
    case 'date':
      if (n === 'p_month') return sql`'2090-01-01'::date`;
      if (n === 'p_month_end') return sql`'2098-01-31'::date`;
      return INDIA_TODAY;
    case 'timestamp with time zone':
      return sql`now()`;
    case 'jsonb':
      if (/rows|lines|companies/.test(n)) return sql`'[]'::jsonb`;
      // A command's input naming company 1's records, as each definer reads its keys.
      return sql`${JSON.stringify({
        entityId: 1,
        voucherId: PHASE5_RECORDS.sale,
        orderId: PHASE5_RECORDS.order,
        linkId: PHASE5_RECORDS.link,
        accrualId: PHASE5_RECORDS.accrual,
        month: '2090-01-01',
        rows: [],
      })}::jsonb`;
    default:
      throw new Error(`no argument for ${param.type} (${fn} ${n})`);
  }
}

/** Calls the definer as `who` (or with no context), in a transaction that is always undone. */
const call = (
  shape: SweepDefinerShape,
  who: Principal | null,
  pool: SweepPool,
): Promise<SweepOutcome> =>
  callDefiner(shape, who, pool, {}, { args: shape.params.map((p) => argumentFor(shape.fn, p)) });

/**
 * The definers whose record the fixture does not hold in the state they take: the refusal past the
 * guard that shows a principal their rule names was let through, by its SQLSTATE and message.
 */
const PAST_GUARD: Readonly<Record<string, readonly { code: string; message: RegExp }[]>> = {
  // The fixture's cancelled order has no money to give back.
  'app.order_money_settle(uuid,uuid,numeric,text)': [
    { code: '23514', message: /no more is settled than is owed back/ },
  ],
  // The fixture's payment is asked for at the confirmation, so no dispatch waits for it.
  'app.payment_let_go(uuid,text)': [
    { code: '23514', message: /the dispatch does not wait for this payment/ },
  ],
  // The matrix's credited goods are worth one rupee, which is Tally's rounding and needs no note.
  'app.order_goods_never_invoiced(uuid,text,jsonb,numeric)': [
    { code: '40001', message: /no credit note waits for these goods/ },
  ],
  'app.incentive_cancel(jsonb)': [
    {
      code: '23514',
      message: /only a partner's accrual a credit note settled/,
    },
  ],
  'app.recon_link(jsonb)': [
    { code: '23514', message: /the order is not open/ },
    // The platform, which links by a match and never by hand.
    { code: '40001', message: /a person links a voucher waiting in the review queue/ },
  ],
  'app.recon_order_state(uuid,text,text)': [
    {
      code: '23514',
      message: /the order does not move that way/,
    },
  ],
  'app.recon_undo(jsonb)': [
    { code: '23514', message: /every payment of the link is undone, once/ },
  ],
  'app.record_order_milestones(uuid,uuid,jsonb)': [
    {
      code: '23514',
      message: /milestones are planned for a confirmed order/,
    },
  ],
};
const isPastGuard = (fn: string, outcome: SweepOutcome): boolean =>
  outcome.kind === 'error' &&
  (PAST_GUARD[fn] ?? []).some((p) => outcome.code === p.code && p.message.test(outcome.message));

/**
 * The definers that cannot answer their control anything, with the reason for each: an answer of
 * nothing from them is their yes, so only a refusal aloud (`42501`) counts as one. Every other
 * definer's control is answered a row or writes one; the control's case holds the list to that.
 */
const NO_ANSWER: Readonly<Record<string, string>> = {
  'app.leave_sole_approver(uuid)':
    'answers false while anybody else in the company may approve, as the fixture’s people may; its yes is proved in packages/domain (leave-withdrawal.test.ts)',
  'app.tally_require_admin()':
    'returns void: the check the connector’s and releases’ definers make before their own work',
  'app.tally_require_connector(smallint,text)':
    'returns void: the check the ingest’s definers make before their own work',
};

/**
 * Refused for the grant or the company (`42501`), or answered nothing and wrote nothing, which
 * shows a refusal only where the control is answered (`NO_ANSWER`). Any other error is no refusal:
 * the call stopped at its arguments, and the guard may never have been asked.
 */
const refusedOrNothing = (fn: string, outcome: SweepOutcome): boolean =>
  outcome.kind === 'error'
    ? outcome.code === REFUSED
    : didNothing(outcome) && NO_ANSWER[fn] === undefined;

/** The definers that answer by whose record it is, with no permission asked: why each may. */
const NO_GRANT_NEEDED: Readonly<Record<string, string>> = {
  'app.hr_own_manager_name(uuid)':
    'the name of the caller’s own manager, by the caller’s own employee record',
};

/** The names a cost, a supplier's rate or a margin goes by in a definer's answer. */
const COST_KEYS = [
  'cost',
  'costs',
  'unitCost',
  'margin',
  'budget',
  'bosValue',
  'tallyValue',
  'valuation',
  'rate',
];

describe('every Phase 5 definer answers only those its rule names (point 3)', () => {
  let shapes: SweepDefinerShape[];
  const definers = Object.entries(PHASE5_FUNCTIONS)
    .filter(([, f]) => f.kind === 'definer')
    .map(([fn]) => fn);

  beforeAll(async () => {
    shapes = await definerShapes(definers);
    expect(shapes.map((s) => s.fn).sort()).toEqual([...definers].sort());
  });

  const poolsOf = (fn: string): readonly SweepPool[] => PHASE5_FUNCTIONS[fn]?.pools ?? [];

  it('refuses or answers nothing with no settings at all', async () => {
    const found: unknown[] = [];
    for (const shape of shapes) {
      for (const pool of poolsOf(shape.fn)) {
        const outcome = await call(shape, null, pool);
        if (!refusedOrNothing(shape.fn, outcome)) {
          found.push({ fn: shape.fn, pool, outcome });
        }
      }
    }
    expect(found).toEqual([]);
  });

  it.each(principals(1).map((w) => [w.label, w] as const))(
    'refuses or answers nothing to %s where its rule does not name them',
    async (_label, who) => {
      const found: unknown[] = [];
      for (const shape of shapes) {
        const f = fnOf(shape.fn);
        if (f.open !== undefined) continue;
        if (ruleHolds(who.principal, f.callers)) continue;
        for (const pool of poolsOf(shape.fn)) {
          const outcome = await call(shape, who.principal, pool);
          if (!refusedOrNothing(shape.fn, outcome)) {
            found.push({ fn: shape.fn, pool, outcome });
          }
        }
      }
      expect(found).toEqual([]);
    },
  );

  it.each(VOICE_PAY_ROLES)(
    'gives the %s’s voice session no answer from HR3’s two pay readers (finding 2)',
    async (role) => {
      const person = owner(role, 1);
      const voice = asVoiceSession(person, newId());
      const readers = shapes.filter((s) =>
        [
          'app.incentive_accrual_details(smallint,uuid[])',
          'app.incentive_payees(smallint,uuid[],uuid[])',
        ].includes(s.fn),
      );
      expect(readers).toHaveLength(2);
      const found: unknown[] = [];
      for (const shape of readers) {
        // The person answers where the rule names them, so the voice session's silence is the cut.
        if (ruleHolds(person, fnOf(shape.fn).callers)) {
          const own = await call(shape, person, 'app_user');
          expect(own.kind === 'answered' && !didNothing(own), shape.fn).toBe(true);
        }
        for (const pool of poolsOf(shape.fn)) {
          const outcome = await call(shape, voice, pool);
          if (!refusedOrNothing(shape.fn, outcome)) {
            found.push({ fn: shape.fn, pool, outcome });
          }
        }
      }
      expect(found).toEqual([]);
    },
  );

  /**
   * The one writer the case below leaves out, on a written rule: `app.tally_heartbeat_write()`
   * "writes only the caller's own connector row and the companies mapped to it" (docs/05-database.md
   * §4.1), so the connector itself may report from a call for any of its companies.
   */
  const OWN_ROW_ONLY = 'app.tally_heartbeat_write(text,text,integer,integer,jsonb)';

  /**
   * The writers of what serves the whole group, a connector and its releases: they need a request
   * for every active company (ADR 0016), also from somebody who holds the grant in each.
   */
  const WHOLE_GROUP: readonly string[] = [
    'app.tally_connector_register(uuid,text,jsonb,text)',
    'app.tally_connector_rotate(uuid,jsonb,text)',
    'app.tally_connector_retire_key(uuid)',
    'app.tally_connector_revoke(uuid)',
    'app.tally_release_publish(uuid,text,text,text,text)',
  ];
  const executiveIn = (entityIds: number[]): Principal =>
    principalFor('executive', entityIds, { id: PHASE5_RECORDS.owner, teamId: ownerTeamOf(1) });

  it.each(WHOLE_GROUP)(
    '%s refuses an Executive acting for fewer than every company',
    async (fn) => {
      const shape = shapes.find((s) => s.fn === fn);
      if (shape === undefined) throw new Error(`${fn} is not a Phase 5 definer`);
      for (const entityIds of [[1], [2], [1, 2, 3]]) {
        const outcome = await call(shape, executiveIn(entityIds), 'app_user');
        expect({ entityIds, outcome }).toMatchObject({
          entityIds,
          outcome: { kind: 'error', code: REFUSED },
        });
      }
      // The control: with every company, the same call writes.
      expect(await call(shape, executiveIn([1, 2, 3, 4]), 'app_user')).toMatchObject({
        kind: 'answered',
        wrote: true,
      });
    },
  );

  /**
   * The hourly check's definers, with the platform-only `platform.jobs.check:all`: one run watches
   * the whole group, so it names every company's figures whichever companies it runs in.
   */
  const WHOLE_GROUP_CHECKS: Readonly<Record<string, string>> = {
    'app.finance_alert_counts()': 'each company’s vouchers waiting, by its code',
    'app.tally_connector_alerted(uuid,text)': 'that a connector’s alert went out',
    'app.tally_connector_alerts()': 'the health of each connector, which serves the whole group',
  };
  /** It takes no company: it lists the files of the request's own, so every row is company 2's. */
  const OWN_COMPANY_FILES = 'app.attendance_selfies_due(text,timestamp with time zone,integer)';

  it('refuses or answers nothing to anyone acting only in company 2, for company 1’s records', async () => {
    const found: unknown[] = [];
    const checks = new Set<string>();
    // The workers too: the definers only the platform calls refuse the others for their grant, so
    // no one else reaches the company's own line in them.
    for (const who of [
      owner('accounts', 2),
      owner('executive', 2),
      owner('system:workers', 2),
      connectorIn(2),
    ]) {
      for (const shape of shapes) {
        if (PHASE5_FUNCTIONS[shape.fn]?.caller !== undefined) continue;
        if (shape.fn === OWN_ROW_ONLY) continue;
        for (const pool of poolsOf(shape.fn)) {
          const outcome = await call(shape, who, pool);
          if (refusedOrNothing(shape.fn, outcome)) continue;
          const workers = who.roleKey === 'system:workers' && outcome.kind === 'answered';
          if (workers && shape.fn in WHOLE_GROUP_CHECKS) {
            checks.add(shape.fn);
            continue;
          }
          if (workers && shape.fn === OWN_COMPANY_FILES) {
            const companies = (outcome.answer as { entity_id: number }[]).map((r) => r.entity_id);
            if (companies.every((e) => e === 2)) continue;
          }
          found.push({ who: who.roleKey, fn: shape.fn, pool, outcome });
        }
      }
    }
    expect(found).toEqual([]);
    expect([...checks].sort()).toEqual(Object.keys(WHOLE_GROUP_CHECKS).sort());
  });

  it('the connector executes only its routes’ definers: every other refuses or answers nothing', async () => {
    const connector = connectorIn(1);
    const isRoute = (fn: string) =>
      JSON.stringify(PHASE5_FUNCTIONS[fn]?.callers ?? null).includes('tally.connector.sync');
    const routes = shapes.filter((s) => isRoute(s.fn));
    // The definers the connector's code calls (commands/tally/ingest.ts), and no other.
    expect(routes.map((s) => s.fn.replace(/\(.*$/, '')).sort()).toEqual(
      [
        'app.tally_connector_auth',
        'app.tally_cursor',
        'app.tally_cursor_lock',
        'app.tally_cursor_move',
        'app.tally_guids_elsewhere',
        'app.tally_heartbeat_write',
        'app.tally_ledger_balances_write',
        'app.tally_ledgers_write',
        'app.tally_refused_write',
        'app.tally_release_latest',
        'app.tally_require_connector',
        'app.tally_snapshot_part',
        'app.tally_snapshot_write',
        'app.tally_tombstone',
        'app.tally_update_report_write',
        'app.tally_vouchers_known',
        'app.tally_vouchers_reread',
        'app.tally_vouchers_write',
      ].sort(),
    );
    const answered: unknown[] = [];
    for (const shape of shapes.filter((s) => !isRoute(s.fn))) {
      for (const pool of poolsOf(shape.fn)) {
        const outcome = await call(shape, connector, pool);
        if (!refusedOrNothing(shape.fn, outcome)) {
          answered.push({ fn: shape.fn, pool, outcome });
        }
      }
    }
    expect(answered).toEqual([]);
    // Each route's definer checks the live connector and its mapping again: a revoked or unknown
    // connector, and a company not mapped to it, are refused.
    const stranger = principalFor('system:tally_connector', [1], { id: newId() });
    const refusedToStranger: string[] = [];
    for (const shape of routes) {
      const outcome = await call(shape, stranger, 'app_user');
      if (outcome.kind === 'error' && outcome.code === REFUSED) refusedToStranger.push(shape.fn);
    }
    expect(refusedToStranger.sort()).toEqual(routes.map((s) => s.fn).sort());
  });

  /**
   * Whom a definer's control asks as: every principal its rule names, or, where that is not the
   * fixture's owner in company 1, the one here: the managed person asks who manages them (the
   * owner's own record has no manager), and the whole group's writers need every company.
   */
  const CONTROLS: Readonly<Record<string, Principal>> = {
    'app.hr_own_manager_name(uuid)': {
      ...owner('tele_caller_cc', 1),
      id: PHASE5_RECORDS.otherUser,
    },
    ...Object.fromEntries(WHOLE_GROUP.map((fn) => [fn, executiveIn([1, 2, 3, 4])])),
  };
  const controlsOf = (fn: string): Principal[] => {
    const f = fnOf(fn);
    const rule: SweepRule | undefined = f.open !== undefined ? { kind: 'context' } : f.callers;
    const own = CONTROLS[fn];
    return own === undefined
      ? principals(1)
          .map((w) => w.principal)
          .filter((p) => ruleHolds(p, rule))
      : [own];
  };

  it('answers its control: a principal its rule names is answered a row, or writes one, with these arguments', async () => {
    const found: unknown[] = [];
    for (const shape of shapes) {
      const outcomes: SweepOutcome[] = [];
      for (const who of controlsOf(shape.fn)) outcomes.push(await call(shape, who, 'app_user'));
      const answered = outcomes.some((o) => o.kind === 'answered' && !didNothing(o));
      // A definer of either list is there for its reason alone: one that is answered comes out.
      const ok =
        shape.fn in PAST_GUARD
          ? !answered && outcomes.some((o) => isPastGuard(shape.fn, o))
          : shape.fn in NO_ANSWER
            ? !answered && outcomes.some(didNothing)
            : answered;
      if (!ok) found.push({ fn: shape.fn, outcomes });
    }
    expect(found).toEqual([]);
    // Neither list names a definer that is gone, and no refusal past a guard is the guard's own.
    const listed = [...Object.keys(PAST_GUARD), ...Object.keys(NO_ANSWER)];
    expect(listed.filter((fn) => !shapes.some((s) => s.fn === fn))).toEqual([]);
    expect(Object.values(PAST_GUARD).flatMap((p) => p.filter((r) => r.code === REFUSED))).toEqual(
      [],
    );
  });

  it('refuses or answers nothing to its control’s own principal once they hold no permission', async () => {
    const found: unknown[] = [];
    const answered: string[] = [];
    for (const shape of shapes) {
      if (fnOf(shape.fn).open !== undefined) continue;
      for (const who of controlsOf(shape.fn)) {
        const outcome = await call(shape, withoutGrants(who), 'app_user');
        if (refusedOrNothing(shape.fn, outcome)) continue;
        if (shape.fn in NO_GRANT_NEEDED) answered.push(shape.fn);
        else found.push({ fn: shape.fn, who: who.roleKey, outcome });
      }
    }
    expect(found).toEqual([]);
    expect([...new Set(answered)].sort()).toEqual(Object.keys(NO_GRANT_NEEDED).sort());
  });

  it('answers no cost, supplier rate or margin to anyone without finance.cost.read', async () => {
    const found: unknown[] = [];
    for (const who of principals(1)) {
      if (ruleHolds(who.principal, { kind: 'grant', key: 'finance.cost.read', scope: 'entity' })) {
        continue;
      }
      for (const shape of shapes) {
        const outcome = await call(shape, who.principal, 'app_user');
        if (outcome.kind === 'error') {
          // An error for another reason would hide the answer the check is for.
          if (outcome.code !== REFUSED && !isPastGuard(shape.fn, outcome)) {
            found.push({ who: who.label, fn: shape.fn, outcome });
          }
          continue;
        }
        const keys = forbiddenFields(outcome.answer, { keys: COST_KEYS });
        if (keys.length > 0) found.push({ who: who.label, fn: shape.fn, keys });
      }
    }
    expect(found).toEqual([]);
  });
});

// ---- point 3: other phases' functions Phase 5 redefined keep every earlier line -------------------

/** Every `create ... function app.<name>(` body in the migrations, in order. */
function definitionsOf(name: string): { file: string; body: string }[] {
  const out: { file: string; body: string }[] = [];
  const files = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const start = new RegExp(
    `create\\s+(?:or\\s+replace\\s+)?function\\s+app\\.${name}\\s*\\(`,
    'gi',
  );
  for (const file of files) {
    const text = readFileSync(`${MIGRATIONS}${file}`, 'utf8');
    for (const m of text.matchAll(start)) {
      const from = m.index;
      const open = text.indexOf('$$', from);
      const close = text.indexOf('$$', open + 2);
      if (open < 0 || close < 0) continue;
      out.push({ file, body: text.slice(open + 2, close) });
    }
  }
  return out;
}

const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();

async function liveBody(fn: string): Promise<string> {
  const [row] = await asMigrator(
    (m) => m<{ src: string }[]>`select prosrc as src from pg_proc where oid = ${fn}::regprocedure`,
  );
  if (row === undefined) throw new Error(`no function ${fn}`);
  return row.src;
}

describe('app.finance_alert_counts() answers the jobs check alone, with counts (point 8)', () => {
  const counts = async (who: Principal, pool: SweepPool) =>
    asPrincipalOn(who, pool, async ({ tx }) => {
      const rows = (await tx.execute(
        sql`select app.finance_alert_counts() as counts`,
      )) as unknown as { counts: { companies: Record<string, unknown>[] } }[];
      return rows[0]?.counts.companies ?? [];
    });

  it.each(SWEEP_POOLS)(
    'gives system:workers each company’s waiting vouchers and the oldest’s age (%s)',
    async (pool) => {
      const companies = await counts(owner('system:workers', 1), pool);
      const one = companies.find((c) => c.entityId === 1);
      // The two waiting vouchers this suite adds in company 1, at least, and nothing but counts.
      expect(Number(one?.waiting)).toBeGreaterThanOrEqual(2);
      expect(Number(one?.oldestWaitingSeconds)).toBeGreaterThanOrEqual(0);
      for (const c of companies) {
        expect(Object.keys(c).sort()).toEqual([
          'code',
          'entityId',
          'oldestWaitingSeconds',
          'waiting',
        ]);
      }
    },
  );

  it('refuses every person, agent and the connector, Executive included', async () => {
    const refused: string[] = [];
    for (const who of principals(1).filter((w) => w.principal.roleKey !== 'system:workers')) {
      const outcome = await counts(who.principal, 'app_user').then(
        () => 'answered',
        (e: unknown) => codeOf(e),
      );
      if (outcome === '42501') refused.push(who.label);
      else expect({ who: who.label, outcome }).toEqual({ who: who.label, outcome: '42501' });
    }
    expect(refused.length).toBeGreaterThan(20);
  });
});

describe('app.tally_connector_alerts() gives the jobs check depths and company codes (point 8)', () => {
  interface Answer {
    queue_depth: number | null;
    companies: Record<string, unknown>[];
  }
  const read = async (pool: SweepPool): Promise<Answer | undefined> =>
    asPrincipalOn(owner('system:workers', 1), pool, async ({ tx }) => {
      const rows = (await tx.execute(
        sql`select queue_depth, companies from app.tally_connector_alerts()
             where connector_id = ${PHASE5_RECORDS.connector}`,
      )) as unknown as Answer[];
      return rows[0];
    });
  const codes = async (): Promise<Map<number, string>> =>
    new Map(
      (
        await asMigrator((m) => m<{ id: number; code: string }[]>`select id, code from entities`)
      ).map((e) => [e.id, e.code]),
    );

  it.each(SWEEP_POOLS)(
    'answers the outbox depth and each company’s code with whether Tally went back (%s)',
    async (pool) => {
      const byId = await codes();
      const company = tallyCompanyOf(2);
      await asMigrator(
        (m) => m`update tally_connector_companies set problem = 'tally_behind_bos'
                  where connector_id = ${PHASE5_RECORDS.connector} and tally_company = ${company}`,
      );
      try {
        const answer = await read(pool);
        // Codes and a yes or no only: never a Tally company's name.
        for (const c of answer?.companies ?? []) {
          expect(Object.keys(c).sort()).toEqual(['code', 'wentBack']);
        }
        expect(answer?.companies).toContainEqual({ code: byId.get(2), wentBack: true });
        expect(answer?.companies).toContainEqual({ code: byId.get(1), wentBack: false });
        expect(JSON.stringify(answer)).not.toContain(company);
      } finally {
        await asMigrator(
          (m) => m`update tally_connector_companies set problem = null
                    where connector_id = ${PHASE5_RECORDS.connector} and tally_company = ${company}`,
        );
      }
    },
  );
});

describe('the functions of other phases that Phase 5 redefined keep every earlier line (point 3)', () => {
  it('app.platform_only_permissions() holds every key it ever held, and the contracts’ list', async () => {
    const [row] = await asMigrator(
      (m) => m<{ keys: string[] }[]>`select app.platform_only_permissions() as keys`,
    );
    const live = new Set(row?.keys ?? []);
    const ever = new Set<string>();
    for (const d of definitionsOf('platform_only_permissions')) {
      for (const m of d.body.matchAll(/'([a-z_]+(?:\.[a-z_]+)+)'/g)) {
        if (m[1] !== undefined) ever.add(m[1]);
      }
    }
    expect(ever.size).toBeGreaterThan(20);
    expect([...ever].filter((k) => !live.has(k))).toEqual([]);
    expect([...live].sort()).toEqual([...PLATFORM_ONLY_PERMISSIONS].sort());
  });

  it('app.file_purpose_grant() keeps every purpose it ever named, and each Phase 5 redefinition every branch it replaced', async () => {
    /** A body's branches by section (`write`, `read`): the purpose to its grant. */
    const branches = (body: string): Record<'write' | 'read', Map<string, string>> => {
      const [w, r] = squash(body).split("when 'read' then");
      const of = (section: string | undefined) =>
        new Map(
          [...(section ?? '').matchAll(/when '([a-z_]+)' then '([a-z_.:]+)'/g)].map(
            (m) => [m[1] ?? '', m[2] ?? ''] as const,
          ),
        );
      return { write: of(w), read: of(r) };
    };
    const live = branches(await liveBody('app.file_purpose_grant(text,text)'));
    const history = definitionsOf('file_purpose_grant');
    const missing: string[] = [];
    history.forEach((d, i) => {
      const then = branches(d.body);
      for (const section of ['write', 'read'] as const) {
        for (const [purpose, key] of then[section]) {
          // Every purpose it ever named is still named (a later slice may change its grant).
          if (!live[section].has(purpose)) missing.push(`${d.file} ${section}: ${purpose}`);
          // A Phase 5 migration's redefinition kept every branch of the one it replaced.
          const next = history[i + 1];
          if (next !== undefined && PHASE5_MIGRATION.test(next.file)) {
            if (branches(next.body)[section].get(purpose) !== key) {
              missing.push(`${next.file} dropped ${section}: ${purpose} → ${key}`);
            }
          }
        }
      }
    });
    expect(history.length).toBeGreaterThan(10);
    expect(missing).toEqual([]);
    // Every Phase 5 purpose is read by its own grant.
    expect(live.read.get('proforma_pdf')).toBe('finance.read');
    expect(live.read.get('salary_sheet')).toBe('hr.export');
  });

  it.each(Object.entries(PHASE5_SHARED_FRAGMENTS))(
    '%s keeps its earlier lines',
    async (fn, { fragments, in: within }) => {
      const bodies = await Promise.all((within ?? [fn]).map((f) => liveBody(f)));
      const live = squash(bodies.join(' '));
      expect(fragments.filter((f) => !live.includes(squash(f)))).toEqual([]);
    },
  );
});
