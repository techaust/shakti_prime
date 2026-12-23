import {
  COST_PERMISSIONS,
  hasGrant,
  newId,
  type PermissionKey,
  type Principal,
} from '@shakti/contracts';
import { getTableName, is, sql, type SQL } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as dispatch from '../../src/schema/dispatch';
import * as procurement from '../../src/schema/procurement';
import * as reservations from '../../src/schema/reservations';
import * as returns from '../../src/schema/returns';
import * as stockCounts from '../../src/schema/stock-counts';
import * as stock from '../../src/schema/stock';
import * as vendors from '../../src/schema/vendors';
import * as warranty from '../../src/schema/warranty';
import {
  OWNER_RIGHTS_VIEWS,
  PHASE3_TABLES,
  RESTRICTED_COLUMNS,
  RESTRICTED_DEFINERS,
  RESTRICTED_FIELD_KEYS,
  RESTRICTED_NAME_PARTS,
  RESTRICTED_TABLES,
  RESTRICTED_VIEWS,
  REVIEWED_COLUMNS,
  SWEEP_POOLS,
  WORKERS_RATE_EXCEPTION,
  asMigrator,
  asPrincipalOn,
  closeDb,
  entityMatrixFixture,
  forbiddenFields,
  removeEntityMatrixFixture,
  sweepPrincipals,
  withoutContextOn,
  type EntityMatrixFixture,
  type RestrictedDefiner,
  type SweepPool,
  type SweepPrincipal,
} from '../../src/testing/index';

// G3's isolation sweep over Phase 3's restricted reads (docs/runs/phase3/g3-phase3-exit.md point 1;
// the exit gate's second item): `procurement.rate.read` and `finance.cost.read` hold on every row,
// column, view and definer that carries a supplier rate or a cost, and `inventory.stock.adjust` on
// H3's expected quantity, read on both request pools as every seeded role, every agent principal,
// the workers principal and voice sessions, acting in one company and in two. The registry
// (`packages/db/src/testing/restricted-reads.ts`) names what is restricted; the guards below fail
// when a Phase 3 column or definer is in neither the registry nor its reviewed list. The rows are
// the role × company matrix's fixture (entity-matrix-fixture.ts), reused: a row in each restricted
// table in every company. DTOs, events, audit values and notices are swept in the domain suite
// (packages/domain/tests/security/phase3-isolation.test.ts); routes and exports in the web suite
// (apps/web/tests/phase3-isolation.test.ts).

/** The Phase 3 schema modules (docs/03-roadmap-appendix/phase3.md §3), in slice order. */
const PHASE3_MODULES = {
  vendors, // U1
  stock, // H1
  stockCounts, // H3
  warranty, // R3
  procurement, // U2
  reservations, // H2
  dispatch, // D2
  returns, // R2
} as const;

function moduleTables(): string[] {
  const names = new Set<string>();
  for (const module of Object.values(PHASE3_MODULES)) {
    for (const value of Object.values(module)) {
      if (is(value, PgTable)) names.add(getTableName(value));
    }
  }
  return [...names].sort();
}

const RESTRICTED_TABLE_NAMES = Object.keys(RESTRICTED_TABLES) as (keyof typeof RESTRICTED_TABLES)[];
const REGISTRY_WORDS = [
  ...RESTRICTED_TABLE_NAMES,
  ...Object.keys(RESTRICTED_COLUMNS).map((c) => c.split('.')[1] ?? c),
];
const wordsPattern = `\\m(${REGISTRY_WORDS.join('|')})\\M`;

const isAgent = (p: Principal) => p.kind === 'agent';
const holds = (p: Principal, key: PermissionKey) =>
  !isAgent(p) && hasGrant(p.permissions, key, 'entity');

let fx: EntityMatrixFixture;

/** Company 1's records the definers' arguments name. */
interface Records {
  dispatch: string;
  order: string;
  receipt: string;
  count: string;
  countBin: string;
  countItem: string;
  claim: string;
  movement: string;
  stockReturn: string;
}
let rec: Records;

const firstOf = (table: string, entity = 1): string => {
  const row = (fx.rows as Record<string, readonly { key: string; entities: readonly number[] }[]>)[
    table
  ]?.find((r) => r.entities.length === 1 && r.entities[0] === entity);
  if (row === undefined)
    throw new Error(`the fixture has no ${table} row of company ${String(entity)}`);
  return row.key;
};

beforeAll(async () => {
  fx = await entityMatrixFixture();
  const count = firstOf('stock_counts');
  const [line] = await asMigrator(
    (m) => m<{ bin: string; item: string }[]>`
      select bin_id::text as bin, item_id::text as item from stock_count_lines
       where count_id = ${count} limit 1`,
  );
  rec = {
    dispatch: firstOf('dispatches'),
    order: firstOf('purchase_orders'),
    receipt: firstOf('goods_receipts'),
    count,
    countBin: line?.bin ?? newId(),
    countItem: line?.item ?? newId(),
    claim: firstOf('warranty_claims'),
    movement: firstOf('stock_movements'),
    stockReturn: firstOf('stock_returns'),
  };
});

afterAll(async () => {
  await removeEntityMatrixFixture();
  await closeDb();
});

/**
 * Every principal of the sweep acting in company 1, and the same acting in companies 1 and 2. A
 * voice session holds its person's grants without either cost permission, as the domain's
 * `voiceSessionPrincipal` builds it (SECURITY §3.4); `sweepPrincipals` keeps the person's grants.
 */
const ONE: SweepPrincipal[] = sweepPrincipals(1).map(({ label, principal }) => ({
  label,
  principal:
    principal.kind === 'voice_session'
      ? {
          ...principal,
          permissions: principal.permissions.filter(
            (g) => !(COST_PERMISSIONS as readonly string[]).includes(g.key),
          ),
        }
      : principal,
}));
const TWO: SweepPrincipal[] = ONE.map((p) => ({
  label: `${p.label} in companies 1 and 2`,
  principal: { ...p.principal, entityIds: [1, 2] },
}));
const EVERYONE = [...ONE, ...TWO];

// ---- the registry and its structural guard ------------------------------------------------------

describe('the registry of restricted reads (its structural guard)', () => {
  it('names every table a Phase 3 schema module declares', () => {
    expect(Object.keys(PHASE3_TABLES).sort()).toEqual(moduleTables());
  });

  it('every restricted table exists, with forced row security', async () => {
    const rows = await withoutContextOn<{ name: string; rls: boolean; forced: boolean }>(
      'app_user',
      sql`select c.relname as name, c.relrowsecurity as rls, c.relforcerowsecurity as forced
            from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public'
             and c.relname = any(${`{${RESTRICTED_TABLE_NAMES.join(',')}}`}::text[])
           order by 1`,
    );
    expect(rows).toEqual(
      [...RESTRICTED_TABLE_NAMES].sort().map((name) => ({ name, rls: true, forced: true })),
    );
  });

  it('every column of a Phase 3 table named as a cost, rate, value, amount, price or margin is restricted or reviewed', async () => {
    const tables = [...new Set([...Object.keys(PHASE3_TABLES), ...RESTRICTED_TABLE_NAMES])];
    const columns = await withoutContextOn<{ table: string; column: string }>(
      'app_user',
      // pg_attribute, not information_schema, which hides the columns app_user may not select.
      sql`select c.relname::text as table, a.attname::text as column
            from pg_attribute a
            join pg_class c on c.oid = a.attrelid
            join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and a.attnum > 0 and not a.attisdropped
             and c.relname = any(${`{${tables.join(',')}}`}::text[])
           order by 1, 2`,
    );
    const parts = new Set<string>(RESTRICTED_NAME_PARTS);
    // A whole restricted table's columns are covered by its policy; any other is named here.
    const restrictedTables = new Set<string>(RESTRICTED_TABLE_NAMES);
    const unreviewed = columns
      .filter((c) => !restrictedTables.has(c.table))
      .filter((c) => c.column.split('_').some((part) => parts.has(part)))
      .map((c) => `${c.table}.${c.column}`)
      .filter((name) => !(name in RESTRICTED_COLUMNS) && !(name in REVIEWED_COLUMNS));
    expect(unreviewed).toEqual([]);
    // Every restricted or reviewed column still exists.
    const all = new Set(columns.map((c) => `${c.table}.${c.column}`));
    for (const name of [...Object.keys(RESTRICTED_COLUMNS), ...Object.keys(REVIEWED_COLUMNS)]) {
      expect(all.has(name), name).toBe(true);
    }
  });

  it('every security definer reading a restricted table or column is in the registry, callable only as it says', async () => {
    const found = await withoutContextOn<{ fn: string; app: boolean; reader: boolean }>(
      'app_user',
      sql`select p.oid::regprocedure::text as fn,
                 has_function_privilege('app_user', p.oid, 'EXECUTE') as app,
                 has_function_privilege('app_reader', p.oid, 'EXECUTE') as reader
            from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where p.prosecdef and n.nspname in ('app', 'public')
             and p.prorettype <> 'trigger'::regtype
             and p.prosrc ~ ${wordsPattern}
           order by 1`,
    );
    expect(found.map((d) => d.fn).sort()).toEqual(Object.keys(RESTRICTED_DEFINERS).sort());
    for (const d of found) {
      const rule: RestrictedDefiner = RESTRICTED_DEFINERS[d.fn as keyof typeof RESTRICTED_DEFINERS];
      if (rule.answers === 'closed')
        expect({ fn: d.fn, app: d.app, reader: d.reader }).toEqual({
          fn: d.fn,
          app: false,
          reader: false,
        });
      else expect({ fn: d.fn, app: d.app }).toEqual({ fn: d.fn, app: true });
    }
  });

  it('each definer reads what the registry says it reads', async () => {
    const bodies = await withoutContextOn<{ fn: string; src: string }>(
      'app_user',
      sql`select p.oid::regprocedure::text as fn, p.prosrc as src from pg_proc p
           where p.oid::regprocedure::text = any(${`{${Object.keys(RESTRICTED_DEFINERS)
             .map((f) => `"${f}"`)
             .join(',')}}`}::text[])`,
    );
    for (const { fn, src } of bodies) {
      const rule: RestrictedDefiner = RESTRICTED_DEFINERS[fn as keyof typeof RESTRICTED_DEFINERS];
      const named = REGISTRY_WORDS.filter((w) => new RegExp(`\\b${w}\\b`).test(src)).sort();
      const listed = rule.reads.map((r) => r.split('.').at(-1) ?? r).sort();
      expect({ fn, reads: named }).toEqual({ fn, reads: listed });
    }
  });

  it('every view reading a restricted table is listed and reads as its caller', async () => {
    const views = await withoutContextOn<{ name: string; invoker: boolean }>(
      'app_user',
      sql`select c.relname as name,
                 coalesce('security_invoker=true' = any(c.reloptions), false) as invoker
            from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('v', 'm')
             and pg_get_viewdef(c.oid) ~ ${wordsPattern}
           order by 1`,
    );
    expect(views).toEqual(Object.keys(RESTRICTED_VIEWS).map((name) => ({ name, invoker: true })));
  });

  it('every view that reads with its owner’s rights is listed, in public and in app', async () => {
    const views = await withoutContextOn<{ name: string }>(
      'app_user',
      sql`select n.nspname || '.' || c.relname as name
            from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname in ('public', 'app') and c.relkind in ('v', 'm')
             and not coalesce('security_invoker=true' = any(c.reloptions), false)
           order by 1`,
    );
    expect(views.map((v) => v.name)).toEqual(Object.keys(OWNER_RIGHTS_VIEWS).sort());
    for (const [name, { heldBy }] of Object.entries(OWNER_RIGHTS_VIEWS)) {
      expect(readFileSync(new URL(heldBy, import.meta.url), 'utf8')).toContain(name);
    }
  });

  it('every read policy of a restricted table asks for its permission', async () => {
    const policies = await withoutContextOn<{ table: string; qual: string | null }>(
      'app_user',
      sql`select tablename::text as table, qual from pg_policies
           where schemaname = 'public' and cmd in ('SELECT', 'ALL')
             and tablename = any(${`{${RESTRICTED_TABLE_NAMES.join(',')}}`}::text[])`,
    );
    for (const table of RESTRICTED_TABLE_NAMES) {
      const own = policies.filter((p) => p.table === table);
      expect(own.length, table).toBeGreaterThan(0);
      for (const p of own) {
        expect(p.qual ?? '', table).toContain(
          `app.has_perm('${RESTRICTED_TABLES[table].permission}:`,
        );
      }
    }
  });

  it('no request role may select the expected quantity of a count line', async () => {
    const [grants] = await withoutContextOn<Record<string, boolean>>(
      'app_user',
      sql`select has_column_privilege('app_user', 'public.stock_count_lines', 'expected_qty', 'SELECT') as app,
                 has_column_privilege('app_reader', 'public.stock_count_lines', 'expected_qty', 'SELECT') as reader,
                 has_column_privilege('app_user', 'public.stock_count_lines', 'counted_qty', 'SELECT') as counted`,
    );
    expect(grants).toEqual({ app: false, reader: false, counted: true });
  });
});

// ---- rows ----------------------------------------------------------------------------------------

interface Seen {
  table: string;
  total: number;
  otherCompany: number;
}

async function seenOf(who: SweepPrincipal, pool: SweepPool): Promise<Seen[]> {
  const acting = `{${who.principal.entityIds.join(',')}}`;
  return asPrincipalOn(who.principal, pool, async ({ tx }) => {
    const out: Seen[] = [];
    for (const table of RESTRICTED_TABLE_NAMES) {
      const [row] = (await tx.execute(sql`
        select count(*)::int as total,
               (count(*) filter (where x.entity_id is not null
                                   and x.entity_id <> all(${acting}::int[])))::int as "otherCompany"
          from ${sql.identifier(table)} x`)) as unknown as Omit<Seen, 'table'>[];
      out.push({ table, total: row?.total ?? -1, otherCompany: row?.otherCompany ?? -1 });
    }
    // The view's restricted rows, as its caller.
    const [view] = (await tx.execute(
      sql`select count(*)::int as total, 0 as "otherCompany" from unlinked_vouchers where restricted`,
    )) as unknown as Omit<Seen, 'table'>[];
    out.push({ table: 'unlinked_vouchers', total: view?.total ?? -1, otherCompany: 0 });
    return out;
  });
}

const opens = (principal: Principal, table: string): boolean => {
  if (table === 'unlinked_vouchers') {
    return holds(principal, 'procurement.rate.read') && holds(principal, 'finance.read');
  }
  const rule = RESTRICTED_TABLES[table as keyof typeof RESTRICTED_TABLES] as {
    permission: PermissionKey;
    alsoNeeds?: PermissionKey;
  };
  return (
    holds(principal, rule.permission) &&
    (rule.alsoNeeds === undefined || holds(principal, rule.alsoNeeds))
  );
};

describe.each(SWEEP_POOLS)('every restricted table on the %s pool', (pool) => {
  it('answers nothing with no settings at all (fail closed)', async () => {
    for (const table of [...RESTRICTED_TABLE_NAMES, 'unlinked_vouchers']) {
      const [row] = await withoutContextOn<{ n: number }>(
        pool,
        sql`select count(*)::int as n from ${sql.identifier(table)}`,
      );
      expect({ table, rows: row?.n }).toEqual({ table, rows: 0 });
    }
  });

  it.each(EVERYONE.map((p) => [p.label, p] as const))(
    'as %s: a holder reads its companies’ rows, nobody else reads one',
    async (_label, who) => {
      const problems: unknown[] = [];
      for (const seen of await seenOf(who, pool)) {
        if (seen.otherCompany !== 0) problems.push({ ...seen, line: 'another company' });
        const open = opens(who.principal, seen.table);
        if (!open && seen.total !== 0) problems.push({ ...seen, line: 'read without its grant' });
        // A holder reads the fixture's row of each acting company (the view has none restricted:
        // the fixture's purchase voucher is received, not unlinked).
        if (open && seen.table !== 'unlinked_vouchers' && seen.total === 0) {
          problems.push({ ...seen, line: 'a holder read nothing' });
        }
      }
      expect(problems).toEqual([]);
    },
  );

  it('no principal may select the expected quantity, holder or not', async () => {
    const some = ['executive', 'inventory_manager', 'store_manager', 'system:workers'];
    for (const who of ONE.filter((p) => some.includes(p.label))) {
      let refused = false;
      try {
        await asPrincipalOn(who.principal, pool, ({ tx }) =>
          tx.execute(sql`select expected_qty from stock_count_lines limit 1`),
        );
      } catch {
        refused = true;
      }
      expect({ who: who.label, refused }).toEqual({ who: who.label, refused: true });
    }
  });
});

describe('the workers principal', () => {
  it('holds neither cost permission, and reads a rate only through the vendor PDF’s definer', () => {
    const workers = ONE.find((p) => p.label === 'system:workers');
    if (workers === undefined) throw new Error('no workers principal');
    expect(holds(workers.principal, 'procurement.rate.read')).toBe(false);
    expect(holds(workers.principal, 'finance.cost.read')).toBe(false);
    expect(holds(workers.principal, 'inventory.stock.adjust')).toBe(false);
    expect(hasGrant(workers.principal.permissions, 'procurement.po.print', 'all')).toBe(true);
    const gated = Object.entries(RESTRICTED_DEFINERS)
      .filter(([, d]) => (d as RestrictedDefiner).opens === 'procurement.po.print')
      .map(([fn]) => fn);
    expect(gated).toEqual([WORKERS_RATE_EXCEPTION]);
  });
});

// ---- definers ------------------------------------------------------------------------------------

/** The arguments each callable definer is called with: company 1's records where it names one. */
function argumentsOf(fn: string): SQL {
  const id = (v: string) => sql`${v}::uuid`;
  const any = () => sql`${newId()}::uuid`;
  const list: Record<string, SQL[]> = {
    'app.dispatch_needs_eway(uuid)': [id(rec.dispatch)],
    'app.dispatch_ready(uuid,text,integer,text,jsonb,text,text,text)': [
      id(rec.dispatch),
      sql`'2098-99'`,
      sql`1`,
      sql`'G3/DC/0001'`,
      sql`'[]'::jsonb`,
      sql`null`,
      sql`null`,
      sql`null`,
    ],
    'app.finance_alert_counts()': [],
    'app.goods_receipt_post(uuid,jsonb)': [id(rec.receipt), sql`'[]'::jsonb`],
    'app.import_vendors_undo(smallint,uuid,uuid[])': [sql`1::smallint`, any(), sql`'{}'::uuid[]`],
    'app.purchase_order_for_print(uuid,integer)': [id(rec.order), sql`1`],
    'app.recon_voucher_state(uuid,text)': [any(), sql`'linked'`],
    'app.recon_waiting(smallint,integer)': [sql`1::smallint`, sql`50`],
    'app.stock_count_record(uuid,uuid,uuid,numeric,text[])': [
      id(rec.count),
      id(rec.countBin),
      id(rec.countItem),
      sql`1::numeric`,
      sql`'{}'::text[]`,
    ],
    'app.stock_count_review(uuid)': [id(rec.count)],
    'app.stock_count_start(uuid)': [id(rec.count)],
    'app.stock_move(jsonb)': [sql`'[]'::jsonb`],
    'app.stock_return_receive(uuid)': [id(rec.stockReturn)],
    'app.stock_return_send(uuid,text,text,timestamp with time zone)': [
      id(rec.stockReturn),
      sql`null`,
      sql`null`,
      sql`null`,
    ],
    'app.stock_valuation_check_follows(smallint,date,integer,numeric)': [
      sql`1::smallint`,
      sql`'2090-01-31'::date`,
      sql`1`,
      sql`100::numeric`,
    ],
    'app.tally_guids_elsewhere(smallint,text,text,text[])': [
      sql`1::smallint`,
      sql`'matrix'`,
      sql`'purchase'`,
      sql`'{}'::text[]`,
    ],
    'app.tally_refused_write(smallint,text,jsonb)': [
      sql`1::smallint`,
      sql`'matrix'`,
      sql`'[]'::jsonb`,
    ],
    'app.tally_tombstone(uuid,text[],uuid[])': [any(), sql`'{}'::text[]`, sql`'{}'::uuid[]`],
    'app.tally_vouchers_known(smallint,text,text[])': [
      sql`1::smallint`,
      sql`'matrix'`,
      sql`'{}'::text[]`,
    ],
    'app.tally_vouchers_reread(smallint,text,jsonb)': [
      sql`1::smallint`,
      sql`'matrix'`,
      sql`'[]'::jsonb`,
    ],
    'app.tally_vouchers_write(smallint,text,jsonb)': [
      sql`1::smallint`,
      sql`'matrix'`,
      sql`'[]'::jsonb`,
    ],
    'app.warranty_claim_record_cost(uuid,uuid)': [id(rec.claim), id(rec.movement)],
    'app.warranty_claim_record_credit(uuid,numeric)': [id(rec.claim), sql`1::numeric`],
  };
  const args = list[fn];
  if (args === undefined) throw new Error(`no arguments for ${fn}`);
  return sql.join(args, sql`, `);
}

interface Shape {
  fn: string;
  name: string;
  set: boolean;
  reader: boolean;
}

class Undo extends Error {
  constructor(readonly answer: unknown) {
    super('undo');
  }
}

type Outcome = { kind: 'refused'; message: string } | { kind: 'answered'; answer: unknown };

/** Calls the definer as `who` (or with no context), in a transaction that is always undone. */
async function callAs(shape: Shape, who: Principal | null, pool: SweepPool): Promise<Outcome> {
  const fn = sql.raw(shape.name);
  const args = argumentsOf(shape.fn);
  const statement = shape.set
    ? sql`select coalesce(json_agg(r), '[]'::json) as answer from ${fn}(${args}) r`
    : sql`select to_json(${fn}(${args})) as answer`;
  try {
    if (who === null) {
      const rows = await withoutContextOn<{ answer: unknown }>(pool, statement);
      return { kind: 'answered', answer: rows[0]?.answer ?? null };
    }
    await asPrincipalOn(who, pool, async ({ tx }) => {
      const rows = (await tx.execute(statement)) as unknown as { answer: unknown }[];
      throw new Undo(rows[0]?.answer ?? null);
    });
  } catch (e) {
    if (e instanceof Undo) return { kind: 'answered', answer: e.answer };
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    return { kind: 'refused', message: cause instanceof Error ? cause.message : String(cause) };
  }
  return { kind: 'refused', message: 'no answer' };
}

describe('every callable definer reading a restricted table answers no figure without its grant', () => {
  let shapes: Shape[];
  beforeAll(async () => {
    const callable = Object.entries(RESTRICTED_DEFINERS)
      .filter(([, d]) => (d as RestrictedDefiner).answers !== 'closed')
      .map(([fn]) => fn);
    shapes = await withoutContextOn<Shape>(
      'app_user',
      sql`select p.oid::regprocedure::text as fn, n.nspname || '.' || p.proname as name,
                 p.proretset as set,
                 has_function_privilege('app_reader', p.oid, 'EXECUTE') as reader
            from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where p.oid::regprocedure::text = any(${`{${callable.map((f) => `"${f}"`).join(',')}}`}::text[])`,
    );
    expect(shapes.map((s) => s.fn).sort()).toEqual(callable.sort());
  });

  const leaks = async (who: SweepPrincipal | null) => {
    const found: unknown[] = [];
    for (const shape of shapes) {
      const rule: RestrictedDefiner =
        RESTRICTED_DEFINERS[shape.fn as keyof typeof RESTRICTED_DEFINERS];
      // A holder of the figure's permission may read it: the one place it is answered.
      if (who !== null && rule.opens !== undefined) {
        const scope = rule.opens === 'procurement.po.print' ? 'all' : 'entity';
        if (hasGrant(who.principal.permissions, rule.opens, scope) && !isAgent(who.principal)) {
          continue;
        }
      }
      for (const pool of shape.reader ? SWEEP_POOLS : (['app_user'] as const)) {
        const outcome = await callAs(shape, who?.principal ?? null, pool);
        if (outcome.kind !== 'answered') continue;
        // Paths the registry reviewed as open figures (a sale's amount, never a rate or cost).
        const open = (rule.openPaths ?? []).map((p) => p.replace(/\[\*\]/g, '[]'));
        const keys = forbiddenFields(outcome.answer, { keys: RESTRICTED_FIELD_KEYS }).filter(
          (path) => !open.includes(path.replace(/\[\d+\]/g, '[]')),
        );
        if (keys.length > 0)
          found.push({ who: who?.label ?? 'no context', fn: shape.fn, pool, keys });
      }
    }
    return found;
  };

  it('with no settings at all', async () => {
    expect(await leaks(null)).toEqual([]);
  });

  it.each(EVERYONE.map((p) => [p.label, p] as const))('as %s', async (_label, who) => {
    expect(await leaks(who)).toEqual([]);
  });

  it('the expected quantity reaches a holder of inventory.stock.adjust only, never a counter', async () => {
    const shape = shapes.find((s) => s.fn === 'app.stock_count_review(uuid)');
    if (shape === undefined) throw new Error('no review definer');
    for (const who of ONE) {
      const outcome = await callAs(shape, who.principal, 'app_user');
      const answered =
        outcome.kind === 'answered' && Array.isArray(outcome.answer) && outcome.answer.length > 0;
      if (!holds(who.principal, 'inventory.stock.adjust')) {
        expect({ who: who.label, answered }).toEqual({ who: who.label, answered: false });
      } else if (outcome.kind === 'answered') {
        // The control: a holder's answer carries the expected quantity the sweep looks for.
        expect(forbiddenFields(outcome.answer, { keys: ['expectedQty'] }).length).toBeGreaterThan(
          0,
        );
      }
    }
  });

  it('the vendor PDF’s rates reach the workers principal alone', async () => {
    const shape = shapes.find((s) => s.fn === WORKERS_RATE_EXCEPTION);
    if (shape === undefined) throw new Error('no print definer');
    for (const who of EVERYONE) {
      const outcome = await callAs(shape, who.principal, 'app_user');
      const workers = who.principal.roleKey === 'system:workers';
      if (!workers) {
        expect({ who: who.label, kind: outcome.kind }).toEqual({ who: who.label, kind: 'refused' });
      } else {
        // The exception holds, and the sweep's check would have seen a rate: the control.
        expect(outcome.kind).toBe('answered');
        if (outcome.kind === 'answered') {
          expect(
            forbiddenFields(outcome.answer, { keys: RESTRICTED_FIELD_KEYS }).length,
          ).toBeGreaterThan(0);
        }
      }
    }
  });
});
