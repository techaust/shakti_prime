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
  PHASE5_RECORDS,
  REFUSED,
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
  callDefiner,
  closeDb,
  definerShapes,
  didNothing,
  entityMatrixFixture,
  forbiddenFields,
  matrixId,
  principalFor,
  removeEntityMatrixFixture,
  sweepPrincipals,
  tallyCompanyOf,
  withoutContextOn,
  type EntityMatrixFixture,
  type RestrictedDefiner,
  type SweepDefinerShape,
  type SweepOutcome,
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

/** Company 1's records of the fixture the definers' arguments name. */
const REC = {
  order: matrixId(1, 0x91),
  /** A cancelled count with one line, which a review answers. */
  reviewedCount: matrixId(1, 0x84),
  customerReturn: matrixId(1, 0xf0),
  supplierReturn: matrixId(1, 0xf4),
} as const;
/** The fixture's item, bin and import, read once it is written. */
let fixtureRows: { item: string; bin: string; importJob: string };

/**
 * Company 1's records this sweep adds beside the fixture's, each in the state its definer takes, so
 * the call reaches its answer instead of stopping at the record's state. Their ids are the
 * fixture's own kind (`matrixId`), so its clean-up removes them with the rest.
 */
const ADDED = {
  /** A draft delivery with a picked line and no challan, and one already ready, above the limit. */
  draftDispatch: matrixId(1, 0x28),
  draftDispatchLine: matrixId(1, 0x29),
  readyDispatch: matrixId(1, 0x2a),
  /** A goods receipt of the fixture's order not yet in stock. */
  receipt: matrixId(1, 0x2b),
  receiptLine: matrixId(1, 0x2c),
  /** An open count at a hub of its own (a count holds its hub's stock still). */
  countHub: matrixId(1, 0x2d),
  countBin: matrixId(1, 0x2e),
  count: matrixId(1, 0x2f),
  /** A claim whose replacement left stock, and one waiting for its supplier. */
  claim: matrixId(1, 0x39),
  replacement: matrixId(1, 0x3a),
  supplierClaim: matrixId(1, 0x3b),
  claimSerial: matrixId(1, 0x3c),
  replacementSerial: matrixId(1, 0x3f),
  /** A sale from Tally nothing links, and a snapshot held for a person. */
  sale: matrixId(1, 0x3d),
  snapshot: matrixId(1, 0x3e),
  /** A draft purchase order whose one line has its rate. */
  draftOrder: matrixId(1, 0x96),
  draftOrderLine: matrixId(1, 0x97),
} as const;

/** The fixture's matrix item, hub, bin, customer, site and owner, which the added rows name. */
async function addRecords(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const [at] = await tx<{ item: string; hub: string; bin: string; line: string }[]>`
        select g.item_id::text as item, r.warehouse_id::text as hub, g.bin_id::text as bin,
               g.po_line_id::text as line
          from goods_receipt_lines g join goods_receipts r on r.id = g.receipt_id
         where r.po_id = ${REC.order}`;
      const [claim] = await tx<{ account: string; site: string }[]>`
        select account_id::text as account, site_id::text as site
          from warranty_claims where id = ${matrixId(1, 0x83)}`;
      const [sold] = await tx<{ order: string; line: string }[]>`
        select d.sales_order_id::text as "order", l.sales_order_line_id::text as line
          from dispatches d join dispatch_lines l on l.dispatch_id = d.id
         where d.id = ${firstOf('dispatches')}`;
      if (at === undefined || claim === undefined || sold === undefined) {
        throw new Error('the fixture has no receipt, claim or dispatch of company 1');
      }
      const by = fx.ownerId;
      await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id,
                                       state, consignment_value, created_by)
        values (${ADDED.draftDispatch}, 1, 9101, 'delivery', ${sold.order}, ${at.hub}, 'draft', null, ${by}),
               (${ADDED.readyDispatch}, 1, 9102, 'delivery', ${sold.order}, ${at.hub}, 'ready', 9000000, ${by})`;
      await tx`insert into dispatch_lines (id, entity_id, dispatch_id, position, sales_order_line_id, item_id,
                                           qty, qty_picked, created_by)
        values (${ADDED.draftDispatchLine}, 1, ${ADDED.draftDispatch}, 1, ${sold.line}, ${at.item}, 1, 1, ${by})`;
      // The challan's number just drawn is 2 (the fixture's own challan has 1).
      await tx`update document_sequences set next_no = 3
                where entity_id = 1 and doc_type = 'challan' and fy = '2098-99'`;
      await tx`insert into goods_receipts (id, entity_id, grn_no, po_id, warehouse_id, received_at,
                                           received_by, created_by)
        values (${ADDED.receipt}, 1, 'MX1/GRN/2098-99/0002', ${REC.order}, ${at.hub}, now(), ${by}, ${by})`;
      await tx`insert into goods_receipt_lines (id, receipt_id, entity_id, po_line_id, item_id, bin_id, qty,
                                                stock_qty, is_serial_tracked, created_by)
        values (${ADDED.receiptLine}, ${ADDED.receipt}, 1, ${at.line}, ${at.item}, ${at.bin}, 1, 1, false, ${by})`;
      await tx`insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id, state,
                                            drafted_by, place_of_supply_state_code, created_by)
        select ${ADDED.draftOrder}, 1, 'MX1/PO/2098-99/0002', vendor_id, deliver_to_warehouse_id, 'draft',
               ${by}, place_of_supply_state_code, ${by}
          from purchase_orders where id = ${REC.order}`;
      await tx`insert into po_lines (id, po_id, entity_id, line_no, item_id, qty, purchase_unit, unit_factor,
                                     hsn, created_by)
        select ${ADDED.draftOrderLine}, ${ADDED.draftOrder}, 1, 1, id, 2, coalesce(purchase_unit, unit),
               coalesce(purchase_unit_factor, 1), hsn, ${by}
          from items where id = ${at.item}`;
      await tx`insert into po_line_rates (po_line_id, entity_id, unit_rate, amount, created_by)
        values (${ADDED.draftOrderLine}, 1, 95.0000, 190.00, ${by})`;
      await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
        values (${ADDED.countHub}, 'MX-HUB-2', 'matrix count hub', 'godown', '08', '302001', ${by})`;
      await tx`insert into bins (id, warehouse_id, code, kind, created_by)
        values (${ADDED.countBin}, ${ADDED.countHub}, 'MX-BIN-2', 'storage', ${by})`;
      await tx`insert into stock_counts (id, entity_id, warehouse_id, scope, state, started_by)
        values (${ADDED.count}, 1, ${ADDED.countHub}, 'hub', 'open', ${by})`;
      await tx`insert into serials (id, entity_id, item_id, serial_no, state, bin_id, created_by)
        values (${ADDED.claimSerial}, 1, ${at.item}, 'MX-SERIAL-1-OLD', 'in_stock', ${at.bin}, ${by}),
               (${ADDED.replacementSerial}, 1, ${at.item}, 'MX-SERIAL-1-NEW', 'in_stock', ${at.bin}, ${by})`;
      await tx`insert into warranty_claims (id, entity_id, claim_no, account_id, site_id, item_id, serial_id,
                                            replacement_serial_id, vendor_id, supplier_rma_ref, reported_fault, state, created_by)
        values (${ADDED.claim}, 1, 'MX1/WC/0002', ${claim.account}, ${claim.site}, ${at.item},
                null, null, null, null, 'matrix fault', 'raised', ${by}),
               (${ADDED.supplierClaim}, 1, 'MX1/WC/0003', ${claim.account}, ${claim.site}, ${at.item},
                ${ADDED.claimSerial}, ${ADDED.replacementSerial},
                (select vendor_id from purchase_orders where id = ${REC.order}), 'MX-RMA', 'matrix fault', 'rma_raised', ${by})`;
      await tx`insert into stock_movements (id, entity_id, item_id, from_bin_id, qty, reason, batch_id, ref_type,
                                            ref_id, moved_by)
        values (${ADDED.replacement}, 1, ${at.item}, ${at.bin}, 1, 'warranty_replacement',
                ${ADDED.replacement}, 'warranty_claim', ${ADDED.claim}, ${by})`;
      await tx`insert into stock_movement_costs (movement_id, entity_id, unit_cost)
        values (${ADDED.replacement}, 1, 100.0000)`;
      await tx`insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id, type,
                 type_name, voucher_no, voucher_date, amount, is_cancelled, is_optional, payload_json,
                 state, state_changed_at, received_at, updated_at)
        values (${ADDED.sale}, 1, ${TALLY_COMPANY}, ${PHASE5_RECORDS.connector}, ${ADDED.sale}, 1, 'sales',
                'Sales', 'G3/1', '2090-01-01', 10.00, false, false, '{}'::jsonb, 'received', now(), now(), now())`;
      await tx`insert into tally_snapshots (id, entity_id, tally_company, connector_id, as_of, from_date, guid_count,
                                            live, tombstoned, missing, reappeared, state, held_guids, compared_at)
        values (${ADDED.snapshot}, 1, ${TALLY_COMPANY}, ${PHASE5_RECORDS.connector}, now(), '2090-01-01', 0, 1, 0, 0, 0,
                'held', ${[ADDED.sale]}, now())`;
      fixtureRows = { item: at.item, bin: at.bin, importJob: firstOf('import_jobs') };
      await tx`update import_jobs set kind = 'vendors' where id = ${fixtureRows.importJob}`;
    }),
  );
}

const TALLY_COMPANY = tallyCompanyOf(1);

const firstOf = (table: string, entity = 1): string => {
  const row = (fx.rows as Record<string, readonly { key: string; entities: readonly number[] }[]>)[
    table
  ]?.find((r) => r.entities.length === 1 && r.entities[0] === entity);
  if (row === undefined)
    throw new Error(`the fixture has no ${table} row of company ${String(entity)}`);
  return row.key;
};

/**
 * The supplier's claim names the fixture's vendor, which its clean-up removes before the claims:
 * the claim goes first, also where a run stopped before its end left it.
 */
const removeSupplierClaim = () =>
  asMigrator((m) => m`delete from warranty_claims where id = ${ADDED.supplierClaim}`);

beforeAll(async () => {
  await removeSupplierClaim();
  fx = await entityMatrixFixture();
  await addRecords();
});

afterAll(async () => {
  await removeSupplierClaim();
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

/**
 * The same principals acting as the fixture's owner, as the Phase 5 sweep does: a writer records
 * who made the change, so a principal with no row of its own would fail there and never answer.
 */
const asOwner = ({ label, principal }: SweepPrincipal): SweepPrincipal => ({
  label,
  principal: { ...principal, id: PHASE5_RECORDS.owner },
});

/** The Tally connector as itself, which alone reaches the ingest's definers. */
const CONNECTOR: SweepPrincipal = {
  label: 'system:tally_connector',
  principal: principalFor('system:tally_connector', [1], { id: PHASE5_RECORDS.connector }),
};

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
      const read = (column: string) =>
        asPrincipalOn(who.principal, pool, ({ tx }) =>
          tx.execute(sql`select ${sql.identifier(column)} from stock_count_lines limit 1`),
        ).then(
          () => 'read',
          (e: unknown) => (e as { cause?: { code?: string } }).cause?.code,
        );
      // The control: the same read of a column it may select goes through.
      expect({
        who: who.label,
        counted: await read('counted_qty'),
        expected: await read('expected_qty'),
      }).toEqual({ who: who.label, counted: 'read', expected: REFUSED });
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

/**
 * How each callable definer is called, with company 1's records in the state it takes, and its
 * control: whom it is for (the Executive by default), who must reach its answer, so a figure in it
 * would be seen. Where the fixture holds no record in that state, `refused` names the refusal past
 * its permission check; any other error is a failure, since the check may not have been reached.
 */
interface DefinerCall {
  args: () => SQL[];
  by?: 'system:workers' | 'system:tally_connector';
  refused?: { code: string; message: RegExp };
  /** The refusal of a record outside the request's companies, where its SQLSTATE is another. */
  missing?: { code: string; message: RegExp };
}

/** How a stock return's definers refuse a return of another company: as one that is not there. */
const RETURN_MISSING = { code: '23514', message: /return_missing/ } as const;

const id = (v: string): SQL => sql`${v}::uuid`;
const one = sql`1::smallint`;
const company = sql`${TALLY_COMPANY}::text`;
/** A batch, a list of ids or of texts with nothing in it. */
const noRows = sql`'[]'::jsonb`;
const noIds = sql`'{}'::uuid[]`;
const noTexts = sql`'{}'::text[]`;
const none = sql`null`;

const CALLS: Readonly<Record<string, DefinerCall>> = {
  'app.dispatch_needs_eway(uuid)': { args: () => [id(ADDED.readyDispatch)] },
  'app.dispatch_ready(uuid,text,integer,text,jsonb,text,text,text)': {
    args: () => [
      id(ADDED.draftDispatch),
      sql`'2098-99'`,
      sql`2`,
      sql`'G3/DC/0002'`,
      noRows,
      none,
      none,
      none,
    ],
  },
  'app.finance_alert_counts()': { args: () => [], by: 'system:workers' },
  'app.goods_receipt_post(uuid,jsonb)': { args: () => [id(ADDED.receipt), sql`'{}'::jsonb`] },
  'app.import_vendors_undo(smallint,uuid,uuid[])': {
    args: () => [one, id(fixtureRows.importJob), noIds],
  },
  'app.po_lines_replace(uuid,jsonb)': {
    args: () => [
      id(ADDED.draftOrder),
      sql`${JSON.stringify([{ item_id: fixtureRows.item, qty: '3', purchase_unit: 'nos', unit_factor: '1' }])}::jsonb`,
    ],
  },
  'app.purchase_order_for_print(uuid,integer)': {
    args: () => [id(REC.order), sql`1`],
    by: 'system:workers',
  },
  'app.recon_voucher_state(uuid,text)': {
    args: () => [id(ADDED.sale), sql`'unlinked'`],
    by: 'system:workers',
  },
  'app.recon_waiting(smallint,integer)': { args: () => [one, sql`50`], by: 'system:workers' },
  'app.stock_count_record(uuid,uuid,uuid,numeric,text[])': {
    args: () => [id(ADDED.count), id(ADDED.countBin), id(fixtureRows.item), sql`1::numeric`, none],
  },
  'app.stock_count_review(uuid)': { args: () => [id(REC.reviewedCount)] },
  'app.stock_count_start(uuid)': { args: () => [id(ADDED.count)] },
  'app.stock_move(jsonb)': {
    args: () => [
      sql`${JSON.stringify([
        {
          reason: 'opening',
          entity_id: 1,
          item_id: fixtureRows.item,
          to_bin_id: fixtureRows.bin,
          qty: 1,
          unit_cost: 5,
        },
      ])}::jsonb`,
    ],
  },
  'app.stock_return_receive(uuid)': {
    args: () => [id(REC.customerReturn)],
    // The return's order is a draft: no order of the fixture has goods with its customer.
    refused: { code: '23514', message: /return_order_state/ },
    missing: RETURN_MISSING,
  },
  'app.stock_return_send(uuid,text,text,timestamp with time zone)': {
    args: () => [id(REC.supplierReturn), none, none, none],
    missing: RETURN_MISSING,
  },
  'app.stock_valuation_check_follows(smallint,date,integer,numeric)': {
    args: () => [one, sql`'2090-01-31'::date`, sql`2`, sql`100::numeric`],
  },
  'app.tally_guids_elsewhere(smallint,text,text,text[])': {
    args: () => [one, company, sql`'voucher'`, noTexts],
    by: 'system:tally_connector',
  },
  'app.tally_refused_write(smallint,text,jsonb)': {
    args: () => [one, company, noRows],
    by: 'system:tally_connector',
  },
  'app.tally_tombstone(uuid,text[],uuid[])': {
    args: () => [
      id(ADDED.snapshot),
      sql`${`{${ADDED.sale}}`}::text[]`,
      sql`array[${newId()}::uuid]`,
    ],
  },
  'app.tally_vouchers_known(smallint,text,text[])': {
    args: () => [one, company, sql`null::text[]`],
  },
  'app.tally_vouchers_reread(smallint,text,jsonb)': {
    args: () => [one, company, noRows],
    by: 'system:tally_connector',
  },
  'app.tally_vouchers_write(smallint,text,jsonb)': {
    args: () => [one, company, noRows],
    by: 'system:tally_connector',
  },
  'app.warranty_claim_record_cost(uuid,uuid)': {
    args: () => [id(ADDED.claim), id(ADDED.replacement)],
  },
  'app.warranty_claim_record_credit(uuid,numeric)': {
    args: () => [id(ADDED.supplierClaim), sql`1::numeric`],
  },
};

function callOf(fn: string): DefinerCall {
  const call = CALLS[fn];
  if (call === undefined) throw new Error(`no arguments for ${fn}`);
  return call;
}

/** Calls the definer as `who` (or with no context), in a transaction that is always undone. */
const callAs = (
  shape: SweepDefinerShape,
  who: Principal | null,
  pool: SweepPool,
): Promise<SweepOutcome> => callDefiner(shape, who, pool, {}, { args: callOf(shape.fn).args() });

const matches = (outcome: SweepOutcome, refusal: DefinerCall['refused']): boolean =>
  outcome.kind === 'error' &&
  outcome.code === refusal?.code &&
  refusal.message.test(outcome.message);

/** Whether an error is a refusal: the missing grant or company, or one its call names. */
const isRefusal = (fn: string, outcome: SweepOutcome): boolean =>
  outcome.kind === 'error' &&
  (outcome.code === REFUSED ||
    matches(outcome, callOf(fn).refused) ||
    matches(outcome, callOf(fn).missing));

describe('every callable definer reading a restricted table answers no figure without its grant', () => {
  const everyone = [...EVERYONE.map(asOwner), CONNECTOR];
  let shapes: SweepDefinerShape[];
  const shapeOf = (fn: string): SweepDefinerShape => {
    const shape = shapes.find((s) => s.fn === fn);
    if (shape === undefined) throw new Error(`no definer ${fn}`);
    return shape;
  };
  beforeAll(async () => {
    const callable = Object.entries(RESTRICTED_DEFINERS)
      .filter(([, d]) => (d as RestrictedDefiner).answers !== 'closed')
      .map(([fn]) => fn);
    shapes = await definerShapes(callable);
    expect(shapes.map((s) => s.fn).sort()).toEqual(callable.sort());
    expect(Object.keys(CALLS).sort()).toEqual(callable.sort());
  });

  it('answers its control: whom it is for reaches its answer with these arguments', async () => {
    const found: unknown[] = [];
    for (const shape of shapes) {
      const call = callOf(shape.fn);
      const by = call.by ?? 'executive';
      const who = everyone.find((p) => p.label === by);
      if (who === undefined) throw new Error(`no ${by}`);
      const outcome = await callAs(shape, who.principal, 'app_user');
      const reached =
        call.refused === undefined ? outcome.kind === 'answered' : matches(outcome, call.refused);
      // A control that comes to nothing shows no difference from a silent refusal, so the definer
      // must refuse aloud where nobody is signed in.
      const silent = didNothing(outcome);
      const denied = silent ? await callAs(shape, null, 'app_user') : undefined;
      if (
        !reached ||
        (denied !== undefined && !(denied.kind === 'error' && denied.code === REFUSED))
      ) {
        found.push({ fn: shape.fn, by, outcome });
      }
    }
    expect(found).toEqual([]);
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
        if (outcome.kind === 'error') {
          if (!isRefusal(shape.fn, outcome)) {
            found.push({ who: who?.label ?? 'no context', fn: shape.fn, pool, outcome });
          }
          continue;
        }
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

  it.each(everyone.map((p) => [p.label, p] as const))('as %s', async (_label, who) => {
    expect(await leaks(who)).toEqual([]);
  });

  it('the expected quantity reaches a holder of inventory.stock.adjust only, never a counter', async () => {
    const shape = shapeOf('app.stock_count_review(uuid)');
    for (const who of ONE.map(asOwner)) {
      const outcome = await callAs(shape, who.principal, 'app_user');
      if (!holds(who.principal, 'inventory.stock.adjust')) {
        expect({ who: who.label, outcome }).toMatchObject({
          who: who.label,
          outcome: { kind: 'error', code: REFUSED },
        });
        continue;
      }
      // The control: a holder's answer carries the expected quantity the sweep looks for.
      if (outcome.kind !== 'answered') throw new Error(`${who.label}: ${outcome.message}`);
      expect(forbiddenFields(outcome.answer, { keys: ['expectedQty'] }).length).toBeGreaterThan(0);
    }
  });

  it('the vendor PDF’s rates reach the workers principal alone', async () => {
    const shape = shapeOf(WORKERS_RATE_EXCEPTION);
    for (const who of EVERYONE.map(asOwner)) {
      const outcome = await callAs(shape, who.principal, 'app_user');
      const workers = who.principal.roleKey === 'system:workers';
      if (!workers) {
        expect({ who: who.label, outcome }).toMatchObject({
          who: who.label,
          outcome: { kind: 'error', code: REFUSED },
        });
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
