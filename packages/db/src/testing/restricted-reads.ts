// G3's registry of restricted reads (docs/runs/phase3/g3-phase3-exit.md point 1; SECURITY §3.4):
// every table, column, view and security-definer function that holds a cost, a supplier rate or
// H3's expected quantity, with the permission that opens it. The Phase 3 isolation sweep reads it
// as every role, agent principal and the workers principal on both pools
// (packages/db/tests/security/phase3-isolation.test.ts, and the domain and web sweeps beside it),
// and its structural guard fails when a Phase 3 column or a definer reading one of these tables is
// in neither this registry nor its reviewed list.
import type { PermissionKey } from '@shakti/contracts';

/** The three permissions a restricted read needs (design §4; H3 for the expected quantity). */
export const RESTRICTING_PERMISSIONS = [
  'procurement.rate.read',
  'finance.cost.read',
  'inventory.stock.adjust',
] as const satisfies readonly PermissionKey[];
export type RestrictingPermission = (typeof RESTRICTING_PERMISSIONS)[number];

/**
 * The tables of Phase 3, by slice: the testing lists' Phase 3 blocks (`ENTITY_TABLES` from U1 to
 * R2, and `PERMISSION_SHARED_TABLES`), the tables the structural guard reads column by column.
 */
export const PHASE3_TABLES = {
  // U1
  vendors: 'U1',
  vendor_contacts: 'U1',
  item_vendors: 'U1',
  vendor_quotes: 'U1',
  // H1
  warehouses: 'H1',
  bins: 'H1',
  serials: 'H1',
  stock_movements: 'H1',
  stock_movement_costs: 'H1',
  stock_balances: 'H1',
  // H3
  stock_counts: 'H3',
  stock_count_lines: 'H3',
  // R3
  warranty_claims: 'R3',
  warranty_claim_costs: 'R3',
  // U2
  reorder_rules: 'U2',
  purchase_orders: 'U2',
  po_lines: 'U2',
  po_line_rates: 'U2',
  goods_receipts: 'U2',
  goods_receipt_lines: 'U2',
  goods_receipt_line_rates: 'U2',
  // H2
  reservation_needs: 'H2',
  reservations: 'H2',
  // D2
  dispatches: 'D2',
  dispatch_costs: 'D2',
  dispatch_lines: 'D2',
  dispatch_picks: 'D2',
  dispatch_serials: 'D2',
  dispatch_packages: 'D2',
  delivery_challans: 'D2',
  eway_bills: 'D2',
  // R2
  stock_returns: 'R2',
  stock_return_lines: 'R2',
  stock_return_serials: 'R2',
  surplus_pool: 'R2',
} as const;
export type Phase3Table = keyof typeof PHASE3_TABLES;

/** A table every row of which is restricted: read only with `permission` (and `alsoNeeds`). */
export interface RestrictedTable {
  permission: RestrictingPermission;
  /** Another grant the read policy asks for beside it, where it asks for one. */
  alsoNeeds?: PermissionKey;
  /** The slice that made it, or the phase it came in when it is not Phase 3's. */
  of: string;
}

/** Every restricted table, Phase 3's and the earlier and later ones Phase 3's reads reach. */
export const RESTRICTED_TABLES = {
  vendor_quotes: { permission: 'procurement.rate.read', of: 'U1' },
  po_line_rates: { permission: 'procurement.rate.read', of: 'U2' },
  goods_receipt_line_rates: { permission: 'procurement.rate.read', of: 'U2' },
  tally_purchase_vouchers: {
    permission: 'procurement.rate.read',
    alsoNeeds: 'finance.read',
    of: 'TC2 (Phase 5)',
  },
  item_costs: { permission: 'finance.cost.read', of: 'Phase 1, kept by H1 and U2' },
  stock_movement_costs: { permission: 'finance.cost.read', of: 'H1' },
  warranty_claim_costs: { permission: 'finance.cost.read', of: 'R3' },
  stock_valuation_checks: { permission: 'finance.cost.read', of: 'FN4 (Phase 5)' },
  dispatch_costs: { permission: 'finance.cost.read', of: 'D2' },
} as const satisfies Readonly<Record<string, RestrictedTable>>;
export type RestrictedTableName = keyof typeof RESTRICTED_TABLES;

/**
 * A restricted column of a table whose other columns are open: no request role may select it at
 * all, and only the definers below read it, each checking `permission`.
 */
export const RESTRICTED_COLUMNS = {
  'stock_count_lines.expected_qty': {
    permission: 'inventory.stock.adjust',
    of: 'H3',
    how: 'no request role selects it; H3’s review definer answers it only with inventory.stock.adjust, and a counter never sees it (blind counting)',
  },
} as const;

/**
 * Columns of a Phase 3 table whose names sound like a cost, a rate, a value, an amount, a price or
 * a margin but are none of them, each with the reason it was reviewed as open. A new such column
 * fails the guard until it is restricted or reviewed here.
 */
export const REVIEWED_COLUMNS: Readonly<Record<string, string>> = {
  'dispatches.consignment_value':
    'a sale’s value with GST from the order’s snapshot (a delivery’s, never a transfer’s), read by the order’s readers and the e-way bill gate (D2)',
  'dispatch_lines.value':
    'the picked share of the order line’s total with GST, a sale’s price from the order, never a cost (D2)',
  'po_lines.tax_rate_id':
    'the GST rate the line is taxed at, a tax version, not a supplier rate (U2)',
  'po_lines.tax_rate_pct': 'the GST percentage of that tax version, not a supplier rate (U2)',
};

/** Words in a column's name that call for the guard: each `_`-part is compared. */
export const RESTRICTED_NAME_PARTS = [
  'cost',
  'costs',
  'rate',
  'rates',
  'value',
  'values',
  'amount',
  'amounts',
  'price',
  'prices',
  'margin',
  'margins',
] as const;

/**
 * What a definer reading a restricted table answers its caller:
 * - `nothing`: no figure (ids, a count, a yes or no, nothing at all), whoever calls;
 * - `gated`: a restricted figure, only to a caller holding `opens`;
 * - `closed`: no request role may call it (a trigger's or a job's helper).
 */
export type DefinerAnswer = 'nothing' | 'gated' | 'closed';

export interface RestrictedDefiner {
  of: string;
  /** The restricted tables or column its body reads. */
  reads: readonly (RestrictedTableName | keyof typeof RESTRICTED_COLUMNS)[];
  /** The permission its body checks before it reads them (in words where a helper checks it). */
  checks: string;
  answers: DefinerAnswer;
  /** For `gated`: the permission that opens the figure it answers. */
  opens?: PermissionKey;
  /**
   * Paths of its answer (`[*]` for any item) that carry a figure the registry does not restrict,
   * reviewed as open: a sale's amount, never a supplier rate or a cost.
   */
  openPaths?: readonly string[];
}

/**
 * Every security-definer function whose body reads a restricted table or column, with what it
 * checks and what it answers. Trigger functions are left out: no caller reads their answer.
 * `app.purchase_order_for_print()` is the one way the workers principal reads a rate
 * (`procurement.po.print`, the vendor's PDF; U2): the registry's one exception.
 */
export const RESTRICTED_DEFINERS = {
  'app.dispatch_gate(dispatches)': {
    of: 'D2',
    reads: ['dispatch_costs'],
    checks:
      'none of its own: called only inside D2’s depart definer, which checks inventory.dispatch.write',
    answers: 'closed',
  },
  'app.dispatch_needs_eway(uuid)': {
    of: 'D2',
    reads: ['dispatch_costs'],
    checks:
      'inventory.stock.read, inventory.dispatch.write or inventory.eway.write for the company',
    answers: 'nothing',
  },
  'app.dispatch_ready(uuid,text,integer,text,jsonb,text,text,text)': {
    of: 'D2',
    reads: ['item_costs', 'dispatch_costs'],
    checks: 'inventory.dispatch.write for the company',
    answers: 'nothing',
  },
  'app.finance_alert_counts()': {
    of: 'G5 (Phase 5)',
    reads: ['tally_purchase_vouchers'],
    checks: 'platform.jobs.check at scope all: the hourly jobs check’s, a platform-only grant',
    answers: 'nothing',
  },
  'app.goods_receipt_post(uuid,jsonb)': {
    of: 'U2',
    reads: ['po_line_rates', 'goods_receipt_line_rates'],
    checks: 'procurement.grn.write for the company',
    answers: 'nothing',
  },
  'app.import_vendors_undo(smallint,uuid,uuid[])': {
    of: 'U1',
    reads: ['vendor_quotes'],
    checks: 'procurement.po.write and imports.write for the company',
    answers: 'nothing',
  },
  'app.job_budget_take(uuid)': {
    of: 'FN6 (Phase 5)',
    reads: ['item_costs'],
    checks: 'none of its own: called only inside FN6’s definers',
    answers: 'closed',
  },
  'app.job_costs_backfill(uuid[])': {
    of: 'FN5 (Phase 5)',
    reads: ['stock_movement_costs', 'warranty_claim_costs'],
    checks: 'none of its own: called only inside FN5’s definers',
    answers: 'closed',
  },
  'app.po_lines_replace(uuid,jsonb)': {
    of: 'U2',
    reads: ['po_line_rates'],
    checks: 'procurement.po.write for the company, a person, a draft',
    answers: 'nothing',
  },
  'app.purchase_order_for_print(uuid,integer)': {
    of: 'U2',
    reads: ['po_line_rates'],
    checks: 'procurement.po.print at scope all: the workers principal’s alone',
    answers: 'gated',
    opens: 'procurement.po.print',
  },
  'app.recon_voucher_state(uuid,text)': {
    of: 'TC3 (Phase 5)',
    reads: ['tally_purchase_vouchers'],
    checks: 'finance.recon.write for the company (app.recon_caller)',
    answers: 'nothing',
  },
  'app.recon_waiting(smallint,integer)': {
    of: 'TC3 (Phase 5)',
    reads: ['tally_purchase_vouchers'],
    checks:
      'finance.recon.match at scope all, the matcher’s (app.recon_caller): the workers principal alone',
    answers: 'nothing',
    // A sales voucher's amount and its payments' (the matcher's own reading of sales), and a
    // tombstoned purchase voucher by its id only: no purchase amount.
    openPaths: ['vouchers[*].amount', 'vouchers[*].link.payments[*].amount'],
  },
  'app.stock_count_record(uuid,uuid,uuid,numeric,text[])': {
    of: 'H3',
    reads: ['stock_count_lines.expected_qty'],
    checks: 'inventory.count.record for the company',
    answers: 'nothing',
  },
  'app.stock_count_review(uuid)': {
    of: 'H3',
    reads: ['stock_count_lines.expected_qty'],
    checks: 'inventory.stock.adjust for the company',
    answers: 'gated',
    opens: 'inventory.stock.adjust',
  },
  'app.stock_count_start(uuid)': {
    of: 'H3',
    reads: ['stock_count_lines.expected_qty'],
    checks: 'inventory.stock.adjust for the company',
    answers: 'nothing',
  },
  'app.stock_move(jsonb)': {
    of: 'H1',
    reads: ['item_costs', 'stock_movement_costs'],
    checks: 'each line’s reason’s permission in X4’s registry, for the company',
    answers: 'nothing',
  },
  'app.stock_return_receive(uuid)': {
    of: 'R2',
    reads: ['stock_movement_costs'],
    checks:
      'inventory.stock.adjust for the company, a customer return’s (app.stock_return_for_change)',
    answers: 'nothing',
  },
  'app.stock_return_send(uuid,text,text,timestamp with time zone)': {
    of: 'R2',
    reads: ['goods_receipt_line_rates'],
    checks:
      'procurement.grn.write for the company, a supplier return’s (app.stock_return_for_change)',
    answers: 'nothing',
  },
  'app.stock_valuation_check_follows(smallint,date,integer,numeric)': {
    of: 'FN4 (Phase 5)',
    reads: ['stock_valuation_checks'],
    checks: 'finance.cost.read for the company',
    answers: 'nothing',
  },
  'app.tally_guids_elsewhere(smallint,text,text,text[])': {
    of: 'TC2 (Phase 5)',
    reads: ['tally_purchase_vouchers'],
    checks: 'the Tally connector’s own principal (app.tally_require_connector)',
    answers: 'nothing',
  },
  'app.tally_refused_write(smallint,text,jsonb)': {
    of: 'TC2 (Phase 5)',
    reads: ['tally_purchase_vouchers'],
    checks: 'the Tally connector’s own principal (app.tally_require_connector)',
    answers: 'nothing',
  },
  'app.tally_tombstone(uuid,text[],uuid[])': {
    of: 'TC2 (Phase 5)',
    reads: ['tally_purchase_vouchers'],
    checks: 'tally.connector.sync or finance.recon.write for the company',
    answers: 'nothing',
  },
  'app.tally_vouchers_known(smallint,text,text[])': {
    of: 'TC2 (Phase 5)',
    reads: ['tally_purchase_vouchers'],
    checks: 'tally.connector.sync or finance.recon.write for the company',
    answers: 'nothing',
  },
  'app.tally_vouchers_reread(smallint,text,jsonb)': {
    of: 'G5 (Phase 5)',
    reads: ['tally_purchase_vouchers'],
    checks: 'the Tally connector’s own principal (app.tally_require_connector)',
    answers: 'nothing',
  },
  'app.tally_vouchers_write(smallint,text,jsonb)': {
    of: 'TC2 (Phase 5)',
    reads: ['tally_purchase_vouchers'],
    checks: 'the Tally connector’s own principal (app.tally_require_connector)',
    answers: 'nothing',
  },
  'app.warranty_claim_record_cost(uuid,uuid)': {
    of: 'R3',
    reads: ['stock_movement_costs', 'warranty_claim_costs'],
    checks: 'inventory.warranty.write for the company',
    answers: 'nothing',
  },
  'app.warranty_claim_record_credit(uuid,numeric)': {
    of: 'R3',
    reads: ['warranty_claim_costs'],
    checks: 'procurement.grn.write for the company',
    answers: 'nothing',
  },
} as const satisfies Readonly<Record<string, RestrictedDefiner>>;

/** The one definer through which the workers principal reads a rate (U2's vendor PDF). */
export const WORKERS_RATE_EXCEPTION = 'app.purchase_order_for_print(uuid,integer)' as const;

/**
 * Views in public whose definition reads a restricted table, each reading as its caller
 * (`security_invoker`), so the table's own policy holds.
 */
export const RESTRICTED_VIEWS = {
  unlinked_vouchers: {
    of: 'TC3 (Phase 5)',
    reads: ['tally_purchase_vouchers'],
    how: 'security_invoker: a purchase voucher’s row (restricted = true) only under its policy',
  },
} as const;

/**
 * The views of `public` and `app` that read past their caller's row security (no `security_invoker`,
 * which a materialised view never has), each with the suite that holds its rows to the caller's: a
 * view missing here fails phase3-isolation.test.ts, whatever tables it reads.
 */
export const OWNER_RIGHTS_VIEWS = {
  'app.finance_readable_orders': {
    of: 'fu-finance-speed (Phase 7)',
    answers: 'the ids of the orders whose money the caller reads',
    heldBy: 'finance-readable-orders.test.ts',
  },
} as const;

/**
 * The figures the registry restricts, as keys of an answer, an event's payload, an audit value or
 * a notice (compared without case or separators by `forbiddenFields`): any of them reaching a
 * caller without its grant is a leak.
 */
export const RESTRICTED_FIELD_KEYS = [
  'rate',
  'unitRate',
  'amount',
  'lineAmount',
  'unitCost',
  'cost',
  'movingAvgCost',
  'lastPurchaseRate',
  'lastPositiveAvgCost',
  'replacementCost',
  'supplierCreditAmount',
  'bosValue',
  'tallyValue',
  'expectedQty',
  'margin',
  'valuation',
] as const;
