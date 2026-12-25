// G5's inventory of every Phase 5 object and the rule each is held to (docs/runs/phase5/
// g5-phase5-exit.md point 1): each table and view, each `app.` function a Phase 5 migration made
// or redefined, each event and file purpose. The three Phase 5 isolation sweeps read it, and a
// completeness guard fails on any object of the phase's stems that is not in it, so a later slice
// that adds one without a rule fails there. F4's tables (Phase 4) are listed only for the policies
// Phase 5 added to them (FN5's approvers, HR2's team readers); G4 sweeps the rest.
import {
  hasGrant,
  VOICE_DROPPED_PERMISSIONS,
  type PermissionKey,
  type Principal,
  type Scope,
} from '@shakti/contracts';
import { ENTITY_MATRIX_FIXTURE_PREFIX, type MatrixRow } from './entity-matrix-fixture';
import type { SweepPool } from './sweep';

/**
 * The stems a Phase 5 object's name holds (point 1). A table, view or `app.` function whose name
 * contains one is in the inventory, or the guard fails.
 */
export const PHASE5_STEMS = [
  'tally_',
  'proforma',
  'payment_',
  'payments',
  'reconciliation_',
  'unlinked_vouchers',
  'stock_valuation_',
  'job_cost',
  'job_budget',
  'expense_',
  'employee',
  'shift',
  'holiday',
  'leave_',
  'attendance_',
  'regularisation',
  'incentive_',
  'salary_sheet',
  'recon_',
  'finance_',
  'hr_',
] as const;

/** The stems as one Postgres regular expression, for the guard's catalogue reads. */
export const PHASE5_STEM_PATTERN = `(${PHASE5_STEMS.join('|')})`;

/** Whether a name holds one of the stems. */
export const hasPhase5Stem = (name: string): boolean => PHASE5_STEMS.some((s) => name.includes(s));

/** The Phase 5 slices, and F4 (Phase 4) for its tables' Phase 5 policies. */
export type Phase5Slice =
  | 'TC2'
  | 'TC3'
  | 'TC4'
  | 'FN1'
  | 'FN3'
  | 'FN4'
  | 'FN5'
  | 'FN6'
  | 'HR1'
  | 'HR2'
  | 'HR3'
  | 'HR4'
  | 'F4'
  | 'G5';

/**
 * Who a row, or a function's answer, is for. The same shape as the role × company matrix's rules
 * (role-entity-matrix.test.ts), read as the fixture's owner in their team:
 * - `context`: any principal acting in the company;
 * - `grant`: a holder of the key at the scope or wider;
 * - `person`: a person as themselves, never an agent, the platform or a voice session;
 * - `staff`: anyone but an agent or the platform (a voice session included);
 * - `never`: nobody;
 * - `any`, `all`: either or every rule.
 */
export type SweepRule =
  | { kind: 'context' }
  | { kind: 'grant'; key: PermissionKey; scope: Scope }
  | { kind: 'person' }
  | { kind: 'staff' }
  | { kind: 'never' }
  | { kind: 'any'; rules: readonly SweepRule[] }
  | { kind: 'all'; rules: readonly SweepRule[] };

export const CONTEXT: SweepRule = { kind: 'context' };
export const NEVER: SweepRule = { kind: 'never' };
export const PERSON: SweepRule = { kind: 'person' };
export const STAFF: SweepRule = { kind: 'staff' };
export const grant = (key: PermissionKey, scope: Scope): SweepRule => ({
  kind: 'grant',
  key,
  scope,
});
export const anyOf = (...rules: SweepRule[]): SweepRule => ({ kind: 'any', rules });
export const allOf = (...rules: SweepRule[]): SweepRule => ({ kind: 'all', rules });

const roleOf = (p: Principal): string => p.roleKey;
const isAgentOrPlatform = (p: Principal): boolean =>
  p.kind === 'agent' ||
  p.kind === 'system' ||
  roleOf(p).startsWith('agent:') ||
  roleOf(p).startsWith('system:');

/** Whether `rule` holds for `principal` (pure; the sweeps compare the database's answer to it). */
export function ruleHolds(principal: Principal, rule: SweepRule | undefined): boolean {
  if (rule === undefined) return false;
  switch (rule.kind) {
    case 'never':
      return false;
    case 'context':
      return true;
    case 'person':
      return principal.kind === 'user' && !isAgentOrPlatform(principal);
    case 'staff':
      return !isAgentOrPlatform(principal);
    case 'grant':
      return hasGrant(principal.permissions, rule.key, rule.scope);
    case 'any':
      return rule.rules.some((r) => ruleHolds(principal, r));
    case 'all':
      return rule.rules.every((r) => ruleHolds(principal, r));
  }
}

/**
 * A voice session's principal as the domain builds it (`voiceSessionPrincipal()`): the person's
 * grants without the cost and pay permissions, which no spoken answer reads.
 */
export function asVoiceSession(person: Principal, voiceSessionId: string): Principal {
  const dropped: readonly string[] = VOICE_DROPPED_PERMISSIONS;
  return {
    ...person,
    kind: 'voice_session',
    voiceSessionId,
    permissions: person.permissions.filter((g) => !dropped.includes(g.key)),
  };
}

// ---- the rules the tables are held to (the matrix's, as each slice wrote them) ------------------

/** TC2: the Tally mirror's readers (finance.read for the company). */
const TALLY_READ = grant('finance.read', 'entity');
/** TC2: a connector's companies and cursors, to an Executive too. */
const TALLY_SETUP_READ = anyOf(TALLY_READ, grant('admin.integrations.write', 'all'));
/** U1, U2: a supplier's rates. */
const RATE_READ = grant('procurement.rate.read', 'entity');
/** FN1, FN3, TC3: an order's money with finance.read over the order (the owner's order). */
const FINANCE_READ = grant('finance.read', 'own');
/** FN4, FN5, FN6: a company's costs. */
const COST_READ = grant('finance.cost.read', 'entity');
/** HR1: an employee row and what is read with it, by whose it is. */
const HR_ROW = (row: MatrixRow): SweepRule =>
  row.hr === 'managed'
    ? anyOf(grant('hr.employee.write', 'all'), grant('hr.leave.approve', 'team'))
    : row.hr === 'unmanaged'
      ? anyOf(grant('hr.employee.write', 'all'), grant('hr.leave.approve', 'entity'))
      : CONTEXT;
/** F4, FN5: a claim of the person's own, or past its draft to the company's deciders and payers. */
const CLAIM_APPROVERS = anyOf(
  grant('finance.expense.verify', 'all'),
  grant('finance.expense.approve', 'team'),
  grant('finance.expense.verify', 'entity'),
  grant('finance.payment.write', 'entity'),
);
const OWN_OR =
  (wider: SweepRule) =>
  (row: MatrixRow): SweepRule =>
    row.hr === 'own' ? CONTEXT : wider;
/** HR2: a check-in, a request to correct a day and a decision on a check-in. */
const ATTENDANCE_ROW = (row: MatrixRow): SweepRule =>
  row.hr === 'own'
    ? CONTEXT
    : anyOf(
        grant('hr.attendance.manage', 'all'),
        grant('hr.attendance.read', row.hr === 'managed' ? 'team' : 'entity'),
      );
/** HR3: rules and everyone's statements. */
const INCENTIVE_MANAGE = grant('hr.incentive.manage', 'all');
/** HR4: a month's sheets, with hr.export alone. */
const HR_EXPORT = grant('hr.export', 'all');

/** What a table holds that only its own grant reads (points 2's costs, supplier rates and pay). */
export type Phase5Restricted = 'cost' | 'rate' | 'pay';

/** `app_user`'s write privileges on a table (`app_reader` and `readonly_reporter` hold none). */
export interface Phase5Writes {
  insert?: true;
  /** Any column. */
  update?: true;
  delete?: true;
}

export interface Phase5Table {
  slice: Phase5Slice;
  /** Who reads a row of their own company. */
  read: SweepRule;
  /** Where rows of one table are read by different rules: the row's rule. */
  readRow?: (row: MatrixRow) => SweepRule;
  /** Who reads a group-wide row (`entity_id null`); absent where the table has none. */
  group?: SweepRule;
  /** The grant that gates it, in words. */
  gate: string;
  restricted?: Phase5Restricted;
  /**
   * Append-only or written by definers alone (point 2's last list): no request role writes it
   * beyond its own insert rule.
   */
  appendOnly?: true;
  /** `app_user`'s write privileges; none when absent. */
  writes?: Phase5Writes;
  /** The table has no company column (the connectors, which serve several companies). */
  noCompany?: true;
}

/** Every Phase 5 table, and F4's for Phase 5's policies, with its rule (point 1). */
export const PHASE5_TABLES = {
  // TC2: the connectors, of no company, read by an Executive only, column by column.
  tally_connectors: {
    slice: 'TC2',
    read: NEVER,
    group: grant('admin.integrations.write', 'all'),
    gate: 'admin.integrations.write for every company (its sealed keys never)',
    noCompany: true,
  },
  // TC4: the connector's releases and its update reports, of no company, read as the connectors
  // are (an Executive, in a request with a company) and written only by their definers.
  tally_connector_releases: {
    slice: 'TC4',
    read: NEVER,
    group: grant('admin.integrations.write', 'all'),
    gate: 'admin.integrations.write for every company',
    appendOnly: true,
    noCompany: true,
  },
  tally_connector_update_reports: {
    slice: 'TC4',
    read: NEVER,
    group: grant('admin.integrations.write', 'all'),
    gate: 'admin.integrations.write for every company',
    appendOnly: true,
    noCompany: true,
  },
  tally_connector_companies: {
    slice: 'TC2',
    read: TALLY_SETUP_READ,
    gate: 'finance.read for the company, or admin.integrations.write',
  },
  tally_cursors: {
    slice: 'TC2',
    read: TALLY_SETUP_READ,
    gate: 'finance.read for the company, or admin.integrations.write',
  },
  tally_vouchers: { slice: 'TC2', read: TALLY_READ, gate: 'finance.read for the company' },
  tally_purchase_vouchers: {
    slice: 'TC2',
    read: allOf(TALLY_READ, RATE_READ),
    gate: 'finance.read and procurement.rate.read for the company',
    restricted: 'rate',
  },
  tally_ledgers: { slice: 'TC2', read: TALLY_READ, gate: 'finance.read for the company' },
  tally_snapshots: { slice: 'TC2', read: TALLY_READ, gate: 'finance.read for the company' },
  tally_voucher_tombstones: {
    slice: 'TC2',
    read: TALLY_READ,
    gate: 'finance.read for the company',
    appendOnly: true,
  },
  tally_refused_rows: { slice: 'TC2', read: TALLY_READ, gate: 'finance.read for the company' },
  // FN1: proformas, their lines, the terms and an order's milestones.
  proformas: {
    slice: 'FN1',
    read: FINANCE_READ,
    gate: 'finance.read over the order',
    writes: { insert: true, update: true },
  },
  proforma_lines: {
    slice: 'FN1',
    read: FINANCE_READ,
    gate: 'finance.read over the order',
    writes: { insert: true },
  },
  payment_milestone_templates: {
    slice: 'FN1',
    read: FINANCE_READ,
    gate: 'finance.read',
    writes: { insert: true },
  },
  payment_milestones: {
    slice: 'FN1',
    read: FINANCE_READ,
    gate: 'finance.read over the order',
    writes: { update: true },
  },
  // FN3: a milestone's reminders.
  payment_reminders: {
    slice: 'FN3',
    read: FINANCE_READ,
    gate: 'finance.read over the order',
    appendOnly: true,
  },
  // TC3: a voucher's links and the payments they made.
  reconciliation_links: {
    slice: 'TC3',
    read: FINANCE_READ,
    gate: 'finance.read over the order',
    appendOnly: true,
  },
  payments: {
    slice: 'TC3',
    read: FINANCE_READ,
    gate: 'finance.read over the order',
    appendOnly: true,
  },
  // fu-goods-and-money: what Accounts did with money an order has no use for.
  order_money_settlements: {
    slice: 'TC3',
    read: FINANCE_READ,
    gate: 'finance.read over the order',
    appendOnly: true,
  },
  // fu-goods-and-money: goods that came back and were credited, whose credit note is to come.
  order_goods_credited: {
    slice: 'TC3',
    read: FINANCE_READ,
    gate: 'finance.read over the order',
  },
  // FN4: the month-end stock valuation checks.
  stock_valuation_checks: {
    slice: 'FN4',
    read: COST_READ,
    gate: 'finance.cost.read for the company',
    restricted: 'cost',
    appendOnly: true,
    writes: { insert: true },
  },
  // FN5: a job's cost entries and a month's reimbursement runs.
  job_cost_entries: {
    slice: 'FN5',
    read: COST_READ,
    gate: 'finance.cost.read for the company',
    restricted: 'cost',
    appendOnly: true,
  },
  expense_reimbursements: {
    slice: 'FN5',
    read: grant('finance.payment.write', 'entity'),
    gate: 'finance.payment.write for the company',
    appendOnly: true,
  },
  // FN6: an order's job budget.
  job_budgets: {
    slice: 'FN6',
    read: COST_READ,
    gate: 'finance.cost.read for the company',
    restricted: 'cost',
    appendOnly: true,
  },
  // HR1: people and their leave by whose they are; the company's and the group's set-up to all.
  employees: {
    slice: 'HR1',
    read: CONTEXT,
    readRow: HR_ROW,
    gate: 'their own; hr.leave.approve (team, company) or hr.employee.write',
    writes: { insert: true, update: true },
  },
  leave_requests: {
    slice: 'HR1',
    read: CONTEXT,
    readRow: HR_ROW,
    gate: 'as the employee row',
    writes: { insert: true, update: true },
  },
  leave_balances: {
    slice: 'HR1',
    read: CONTEXT,
    readRow: HR_ROW,
    gate: 'as the employee row',
    writes: { insert: true },
  },
  shifts: {
    slice: 'HR1',
    read: CONTEXT,
    group: CONTEXT,
    gate: 'anyone acting in the company',
    writes: { insert: true, update: true },
  },
  holidays: {
    slice: 'HR1',
    read: CONTEXT,
    group: CONTEXT,
    gate: 'anyone acting in the company',
    writes: { insert: true, update: true, delete: true },
  },
  leave_types: {
    slice: 'HR1',
    read: CONTEXT,
    group: CONTEXT,
    gate: 'anyone acting in the company',
    writes: { insert: true, update: true },
  },
  // F4 (Phase 4): offices, check-ins and claims, for HR2's and FN5's readers.
  attendance_sites: {
    slice: 'F4',
    read: CONTEXT,
    gate: 'anyone acting in the company',
    writes: { insert: true, update: true },
  },
  attendance_events: {
    slice: 'F4',
    read: CONTEXT,
    readRow: ATTENDANCE_ROW,
    gate: 'their own; hr.attendance.read (team, company) or hr.attendance.manage',
    writes: { insert: true },
  },
  expense_claims: {
    slice: 'F4',
    read: CONTEXT,
    readRow: OWN_OR(CLAIM_APPROVERS),
    gate: "their own; past its draft, FN5's approvers and payers",
    writes: { insert: true, update: true },
  },
  expense_lines: {
    slice: 'F4',
    read: CONTEXT,
    readRow: OWN_OR(CLAIM_APPROVERS),
    gate: 'as the claim',
    writes: { insert: true, update: true, delete: true },
  },
  // HR2: a request to correct a day and a decision on a check-in.
  regularisations: {
    slice: 'HR2',
    read: CONTEXT,
    readRow: ATTENDANCE_ROW,
    gate: 'their own; hr.attendance.read (team, company) or hr.attendance.manage',
    writes: { insert: true, update: true },
  },
  attendance_event_reviews: {
    slice: 'HR2',
    read: CONTEXT,
    readRow: ATTENDANCE_ROW,
    gate: 'as the check-in',
    writes: { insert: true },
  },
  // HR3: rules, slabs, closed months and the ledger.
  incentive_rules: {
    slice: 'HR3',
    read: INCENTIVE_MANAGE,
    gate: 'hr.incentive.manage',
    restricted: 'pay',
  },
  incentive_rule_slabs: {
    slice: 'HR3',
    read: INCENTIVE_MANAGE,
    gate: 'hr.incentive.manage',
    restricted: 'pay',
  },
  incentive_closes: {
    slice: 'HR3',
    read: anyOf(grant('hr.incentive.read', 'own'), INCENTIVE_MANAGE),
    gate: 'any statement reader',
  },
  incentive_accruals: {
    slice: 'HR3',
    read: CONTEXT,
    readRow: (row) =>
      row.hr === 'own'
        ? grant('hr.incentive.read', 'own')
        : anyOf(grant('hr.incentive.read', 'all'), INCENTIVE_MANAGE),
    gate: 'the payee (hr.incentive.read), everyone by HR and the Executive',
    restricted: 'pay',
    appendOnly: true,
  },
  // HR4: the sheets for the CA, their lines and the runs they took.
  salary_sheets: {
    slice: 'HR4',
    read: HR_EXPORT,
    gate: 'hr.export',
    restricted: 'pay',
    appendOnly: true,
  },
  salary_sheet_lines: {
    slice: 'HR4',
    read: HR_EXPORT,
    gate: 'hr.export',
    restricted: 'pay',
    appendOnly: true,
  },
  salary_sheet_runs: {
    slice: 'HR4',
    read: HR_EXPORT,
    gate: 'hr.export',
    restricted: 'pay',
    appendOnly: true,
  },
} as const satisfies Record<string, Phase5Table>;

export type Phase5TableName = keyof typeof PHASE5_TABLES;
export const PHASE5_TABLE_NAMES = Object.keys(PHASE5_TABLES) as Phase5TableName[];

/** The Phase 5 views: TC3's review queue, which reads as its caller (`security_invoker`). */
export const PHASE5_VIEWS = {
  unlinked_vouchers: {
    slice: 'TC3',
    /** A sale's row, read from `tally_vouchers`. */
    read: TALLY_READ,
    /** A purchase's row (`restricted`), read from `tally_purchase_vouchers`: its rate too. */
    restrictedRow: allOf(TALLY_READ, RATE_READ),
    gate: 'finance.read for the company; a purchase row with procurement.rate.read as well',
  },
  order_money_back: {
    slice: 'TC3',
    read: FINANCE_READ,
    restrictedRow: null,
    gate: 'finance.read over the order',
  },
  order_credit_notes_due: {
    slice: 'TC3',
    read: FINANCE_READ,
    restrictedRow: null,
    gate: 'finance.read over the order',
  },
} as const;

// ---- functions -----------------------------------------------------------------------------------

/**
 * What an `app.` function is:
 * - `definer`: security definer a request role may execute, answering only its `callers`;
 * - `internal`: security definer no request role may execute, called by other definers or
 *   triggers only;
 * - `trigger`: a trigger function, which Postgres never lets anyone call directly;
 * - `helper`: security invoker (a policy's or a definer's helper, or a pure lookup), which reads
 *   only what its caller may.
 */
export type Phase5FunctionKind = 'definer' | 'internal' | 'trigger' | 'helper';

export interface Phase5Function {
  slice: Phase5Slice | `${Phase5Slice}, redefining ${string}`;
  kind: Phase5FunctionKind;
  /** The request pools that may execute it (`definer` and `helper`); none when absent. */
  pools?: readonly SweepPool[];
  /** Who it answers, for the arguments the sweep passes (`PHASE5_ARGUMENTS`). */
  callers?: SweepRule;
  /**
   * Answers whoever acts in the company, naming no record nor figure of anyone else: the reason.
   */
  open?: string;
  /**
   * Answers only of the caller's own records, in any company it acts in (a policy's helper, or the
   * connector's own keys): why another company's caller may get an answer.
   */
  caller?: string;
  /**
   * A record the sweep passes in place of the default for a parameter (`PHASE5_RECORDS`' keys).
   */
  with?: Readonly<Record<string, Phase5RecordKey>>;
  /**
   * Postgres lets `public` execute it, and why that opens nothing: a trigger function, which
   * nobody can call directly, or a lookup that reads no table.
   */
  public?: string;
}

/** Why a trigger function `public` may execute opens nothing (another slice's grant, left alone). */
const TRIGGER_ONLY = 'a trigger function, which Postgres refuses to call directly';

/** A definer callable on `app_user` alone (a write or a platform read). */
const APP: readonly SweepPool[] = ['app_user'];
/** A definer callable on both request pools (a read). */
const BOTH: readonly SweepPool[] = ['app_user', 'app_reader'];

/** The connector's own routes: `tally.connector.sync`, held only by `system:tally_connector`. */
const CONNECTOR = grant('tally.connector.sync', 'entity');
/** An Executive's Tally set-up (`app.tally_require_admin()`). */
const TALLY_ADMIN = allOf(PERSON, grant('admin.integrations.write', 'all'));
/** TC3's reconciler (`app.recon_caller()`): the platform, or a person with the review queue. */
const RECONCILER = anyOf(
  grant('finance.recon.match', 'all'),
  allOf(PERSON, grant('finance.recon.write', 'entity')),
);
/** HR3's ledger worker (`app.incentive_caller()`): the platform, or a person who manages it. */
const INCENTIVE_WORKER = anyOf(
  grant('hr.incentives.process', 'all'),
  allOf(PERSON, INCENTIVE_MANAGE),
);
/** HR4's sheet (`app.salary_sheet_caller()`): a person, never a voice session, with hr.export. */
const SHEET_MAKER = allOf(PERSON, HR_EXPORT);
const FILES = grant('files.process', 'entity');
const MILESTONES = grant('finance.milestones.process', 'all');
const REMINDERS = grant('finance.reminders.process', 'all');
const JOBS_CHECK = grant('platform.jobs.check', 'all');
/** HR2's attendance readers of a person nobody manages (the sweep's default employee). */
const ATTENDANCE_OF_UNMANAGED = anyOf(
  grant('hr.attendance.manage', 'all'),
  grant('hr.attendance.read', 'entity'),
);

/** Every `app.` function a Phase 5 migration made or redefined, by its signature. */
export const PHASE5_FUNCTIONS: Readonly<Record<string, Phase5Function>> = {
  // ---- TC2 -----------------------------------------------------------------------------------
  'app.tally_company_synced(smallint)': {
    slice: 'TC2',
    kind: 'definer',
    pools: BOTH,
    open: 'whether the company’s Tally has synced at all: a yes or no, for its screens',
  },
  'app.tally_connector_alerted(uuid,text)': {
    slice: 'TC2',
    kind: 'definer',
    pools: APP,
    callers: JOBS_CHECK,
  },
  'app.tally_connector_alerts()': {
    slice: 'TC2',
    kind: 'definer',
    pools: BOTH,
    callers: JOBS_CHECK,
  },
  // G5: the review queue's counts for the Phase 5 alerts (point 8).
  'app.finance_alert_counts()': {
    slice: 'G5',
    kind: 'definer',
    pools: BOTH,
    callers: JOBS_CHECK,
  },
  'app.tally_connector_auth(uuid)': {
    slice: 'TC2',
    kind: 'definer',
    pools: BOTH,
    callers: CONNECTOR,
    caller: 'the connector’s own keys and companies, read before a call names its company',
  },
  'app.tally_connector_map(uuid,text,smallint)': {
    slice: 'TC2',
    kind: 'definer',
    pools: APP,
    callers: TALLY_ADMIN,
  },
  'app.tally_connector_register(uuid,text,jsonb,text)': {
    slice: 'TC2',
    kind: 'definer',
    pools: APP,
    callers: TALLY_ADMIN,
  },
  'app.tally_connector_retire_key(uuid)': {
    slice: 'TC2',
    kind: 'definer',
    pools: APP,
    callers: TALLY_ADMIN,
  },
  'app.tally_connector_revoke(uuid)': {
    slice: 'TC2',
    kind: 'definer',
    pools: APP,
    callers: TALLY_ADMIN,
  },
  'app.tally_connector_rotate(uuid,jsonb,text)': {
    slice: 'TC2',
    kind: 'definer',
    pools: APP,
    callers: TALLY_ADMIN,
  },
  'app.tally_connector_unmap(uuid,smallint,text)': {
    slice: 'TC2',
    kind: 'definer',
    pools: APP,
    callers: TALLY_ADMIN,
  },
  // G5 question a: an Executive reads a Tally company again after a restored backup.
  'app.tally_company_read_again(smallint,text)': {
    slice: 'G5',
    kind: 'definer',
    pools: APP,
    callers: TALLY_ADMIN,
  },
  'app.tally_require_admin()': {
    slice: 'TC2',
    kind: 'definer',
    pools: APP,
    callers: TALLY_ADMIN,
    caller: 'checks the caller’s own grant, names no company and has no answer',
  },
  'app.tally_require_connector(smallint,text)': {
    slice: 'TC2',
    kind: 'definer',
    pools: APP,
    callers: CONNECTOR,
  },
  'app.tally_cursor(smallint,text)': {
    slice: 'TC2',
    kind: 'definer',
    pools: BOTH,
    callers: CONNECTOR,
  },
  'app.tally_cursor_lock(smallint,text,uuid)': {
    slice: 'TC2',
    kind: 'definer',
    pools: APP,
    callers: CONNECTOR,
  },
  'app.tally_cursor_move(smallint,text,bigint)': {
    slice: 'TC2',
    kind: 'definer',
    pools: APP,
    callers: CONNECTOR,
  },
  'app.tally_guids_elsewhere(smallint,text,text,text[])': {
    slice: 'TC2',
    kind: 'definer',
    pools: APP,
    callers: CONNECTOR,
  },
  // TC4: an Executive publishes a release; the connector reads the latest and reports an update
  // that failed, neither naming a company.
  'app.tally_release_publish(uuid,text,text,text,text)': {
    slice: 'TC4',
    kind: 'definer',
    pools: APP,
    callers: TALLY_ADMIN,
  },
  'app.tally_release_latest()': {
    slice: 'TC4',
    kind: 'definer',
    pools: BOTH,
    callers: CONNECTOR,
    caller: 'the latest release is the same for every company and names none',
  },
  'app.tally_update_report_write(text,text)': {
    slice: 'TC4',
    kind: 'definer',
    pools: APP,
    callers: CONNECTOR,
    caller: 'writes only the calling connector’s own report and answers nothing',
  },
  'app.tally_heartbeat_write(text,text,integer,integer,jsonb)': {
    slice: 'TC2',
    kind: 'definer',
    pools: APP,
    callers: CONNECTOR,
  },
  'app.tally_ledger_balances_write(smallint,text,jsonb)': {
    slice: 'TC2',
    kind: 'definer',
    pools: APP,
    callers: CONNECTOR,
  },
  'app.tally_ledgers_write(smallint,text,jsonb)': {
    slice: 'TC2',
    kind: 'definer',
    pools: APP,
    callers: CONNECTOR,
  },
  // G5 question a: which stored vouchers of an earlier reading a batch changed.
  'app.tally_vouchers_reread(smallint,text,jsonb)': {
    slice: 'G5',
    kind: 'definer',
    pools: APP,
    callers: CONNECTOR,
  },
  'app.tally_refused_write(smallint,text,jsonb)': {
    slice: 'TC2',
    kind: 'definer',
    pools: APP,
    callers: CONNECTOR,
  },
  'app.tally_snapshot_part(uuid,smallint,text,timestamp with time zone,date,uuid,smallint,smallint,text[])':
    { slice: 'TC2', kind: 'definer', pools: APP, callers: CONNECTOR },
  'app.tally_snapshot_write(uuid,smallint,text,timestamp with time zone,date,integer,integer,integer,integer,integer,text,text[],text[])':
    { slice: 'TC2', kind: 'definer', pools: APP, callers: CONNECTOR },
  'app.tally_vouchers_write(smallint,text,jsonb)': {
    slice: 'TC2',
    kind: 'definer',
    pools: APP,
    callers: CONNECTOR,
  },
  'app.tally_snapshot_held(uuid)': {
    slice: 'TC2',
    kind: 'definer',
    pools: APP,
    callers: allOf(PERSON, grant('finance.recon.write', 'entity')),
  },
  'app.tally_tombstone(uuid,text[],uuid[])': {
    slice: 'TC2',
    kind: 'definer',
    pools: APP,
    callers: anyOf(CONNECTOR, allOf(PERSON, grant('finance.recon.write', 'entity'))),
  },
  'app.tally_vouchers_known(smallint,text,text[])': {
    slice: 'TC2',
    kind: 'definer',
    pools: BOTH,
    callers: anyOf(CONNECTOR, allOf(PERSON, grant('finance.recon.write', 'entity'))),
  },
  'app.tally_company_unreachable()': { slice: 'TC2', kind: 'trigger' },
  'app.tally_voucher_tombstones_guard()': { slice: 'TC2', kind: 'trigger' },
  // ---- FN1 -----------------------------------------------------------------------------------
  'app.attach_proforma_pdf(smallint,uuid,uuid,integer)': {
    slice: 'FN1',
    kind: 'definer',
    pools: APP,
    callers: FILES,
  },
  'app.proforma_for_print(uuid)': { slice: 'FN1', kind: 'definer', pools: BOTH, callers: FILES },
  'app.order_milestone_facts(uuid)': {
    slice: 'FN1',
    kind: 'definer',
    pools: APP,
    callers: anyOf(MILESTONES, grant('finance.payment.write', 'entity')),
  },
  'app.orders_to_follow(smallint,uuid,integer)': {
    slice: 'FN1',
    kind: 'definer',
    pools: BOTH,
    callers: MILESTONES,
  },
  'app.record_order_milestones(uuid,uuid,jsonb)': {
    slice: 'FN1',
    kind: 'definer',
    pools: APP,
    callers: anyOf(MILESTONES, grant('finance.payment.write', 'entity')),
  },
  'app.record_order_milestone_failure(uuid,text)': {
    slice: 'FN1',
    kind: 'definer',
    pools: APP,
    callers: MILESTONES,
  },
  'app.cancel_order_finance(uuid)': {
    slice: 'FN1',
    kind: 'definer',
    pools: APP,
    callers: MILESTONES,
  },
  'app.order_loan_gate(uuid)': {
    slice: 'FN1, redefining J2',
    kind: 'definer',
    pools: BOTH,
    // J2's rule: the operations grants, the customer's readers (an agent too, at company scope),
    // or a lead's reader who is not an agent or the platform.
    callers: anyOf(
      grant('inventory.dispatch.write', 'entity'),
      grant('finance.payment.write', 'entity'),
      MILESTONES,
      grant('crm.account.read', 'entity'),
      allOf(STAFF, anyOf(grant('crm.account.read', 'own'), grant('crm.lead.read', 'own'))),
    ),
  },
  'app.notice_finance_people(smallint,uuid)': {
    slice: 'FN1',
    kind: 'definer',
    pools: APP,
    callers: grant('notifications.send', 'entity'),
  },
  'app.whatsapp_send_extras(uuid)': {
    slice: 'FN1, redefining S3',
    kind: 'definer',
    pools: BOTH,
    callers: grant('messaging.process', 'entity'),
  },
  // fu-goods-and-money: a payment held while it is decided on, and the goods let go before it.
  'app.order_payments_lock(uuid)': {
    slice: 'FN1',
    kind: 'definer',
    pools: APP,
    callers: grant('finance.payment.write', 'entity'),
  },
  'app.payment_let_go(uuid,text)': {
    slice: 'FN1',
    kind: 'definer',
    pools: APP,
    callers: allOf(PERSON, grant('finance.payment.write', 'all')),
  },
  'app.payment_milestone_loan_held(uuid,text)': { slice: 'FN1', kind: 'helper', pools: APP },
  'app.guard_payment_milestone()': { slice: 'FN1', kind: 'trigger' },
  'app.guard_proforma()': { slice: 'FN1', kind: 'trigger' },
  'app.file_purpose_grant(text,text)': {
    slice: 'FN1, redefining U1',
    kind: 'helper',
    pools: BOTH,
    public: 'a fixed lookup of a purpose’s grant name that reads no table (0066)',
  },
  'app.platform_only_permissions()': {
    slice: 'FN1, redefining the role editor',
    kind: 'helper',
    pools: APP,
  },
  // ---- FN3 -----------------------------------------------------------------------------------
  'app.payment_reminder_facts(uuid)': {
    slice: 'FN3',
    kind: 'definer',
    pools: APP,
    callers: REMINDERS,
  },
  'app.payment_reminder_queue(uuid,date,smallint[],jsonb,text)': {
    slice: 'FN3',
    kind: 'definer',
    pools: APP,
    callers: REMINDERS,
  },
  'app.payment_reminders_due(smallint,date,smallint[],uuid,integer)': {
    slice: 'FN3',
    kind: 'definer',
    pools: BOTH,
    callers: REMINDERS,
  },
  'app.payment_reminder_step(date,date,smallint[])': { slice: 'FN3', kind: 'helper', pools: APP },
  'app.payment_reminders_append_only()': { slice: 'FN3', kind: 'trigger', public: TRIGGER_ONLY },
  // TC3's payments, whose guard lets a customer merge change the customer alone.
  'app.payments_append_only()': { slice: 'TC3', kind: 'trigger' },
  // ---- FN4 -----------------------------------------------------------------------------------
  'app.stock_valuation_check_follows(smallint,date,integer,numeric)': {
    slice: 'FN4',
    kind: 'definer',
    pools: APP,
    callers: COST_READ,
  },
  // ---- TC3 -----------------------------------------------------------------------------------
  'app.recon_candidates(smallint,text,text)': {
    slice: 'TC3',
    kind: 'definer',
    pools: BOTH,
    callers: RECONCILER,
  },
  'app.recon_commission(uuid)': { slice: 'TC3', kind: 'definer', pools: APP, callers: RECONCILER },
  'app.recon_link(jsonb)': { slice: 'TC3', kind: 'definer', pools: APP, callers: RECONCILER },
  // fu-goods-and-money: an order's payments follow its goods, its invoices and the day.
  'app.order_payments_follow(uuid,jsonb)': {
    slice: 'TC3',
    kind: 'definer',
    pools: APP,
    callers: RECONCILER,
  },
  'app.order_ready_on(uuid)': { slice: 'TC3', kind: 'internal' },
  'app.order_installed_on(uuid)': { slice: 'TC3', kind: 'internal' },
  'app.order_sales(uuid)': { slice: 'TC3', kind: 'internal' },
  'app.recon_link_payments(uuid)': { slice: 'TC3', kind: 'internal' },
  // fu-goods-and-money: money to give back, settled by a person who sees to payments.
  'app.order_money_owed(uuid)': {
    slice: 'TC3',
    kind: 'definer',
    pools: APP,
    callers: allOf(PERSON, grant('finance.payment.write', 'entity')),
  },
  'app.order_money_settle(uuid,uuid,numeric,text)': {
    slice: 'TC3',
    kind: 'definer',
    pools: APP,
    callers: allOf(PERSON, grant('finance.payment.write', 'entity')),
  },
  'app.order_money_unsettle(uuid,uuid,text)': {
    slice: 'TC3',
    kind: 'definer',
    pools: APP,
    callers: allOf(PERSON, grant('finance.payment.write', 'entity')),
  },
  // Goods that came back, credited: what is left to send, what stays paid, the room for credit notes.
  'app.order_line_left(uuid)': { slice: 'TC3', kind: 'internal' },
  'app.order_paid_kept(uuid)': { slice: 'TC3', kind: 'internal' },
  'app.order_note_room(uuid)': { slice: 'TC3', kind: 'internal' },
  'app.order_note_rooms(smallint,uuid[])': {
    slice: 'TC3',
    kind: 'definer',
    pools: BOTH,
    callers: RECONCILER,
  },
  'app.order_goods_gone(uuid)': { slice: 'TC3', kind: 'internal' },
  'app.order_goods_returned(uuid)': { slice: 'TC3', kind: 'internal' },
  'app.order_goods_credit_keep(uuid)': { slice: 'TC3', kind: 'internal' },
  'app.order_goods_never_invoiced(uuid,text,jsonb,numeric)': {
    slice: 'TC3',
    kind: 'definer',
    pools: APP,
    callers: allOf(PERSON, grant('finance.payment.write', 'entity')),
  },
  'app.recon_order(uuid,boolean)': {
    slice: 'TC3',
    kind: 'definer',
    pools: APP,
    callers: RECONCILER,
  },
  'app.recon_order_state(uuid,text,text)': {
    slice: 'TC3',
    kind: 'definer',
    pools: APP,
    callers: RECONCILER,
  },
  'app.recon_ref_order(smallint,text,uuid)': {
    slice: 'TC3',
    kind: 'definer',
    pools: APP,
    callers: RECONCILER,
  },
  'app.recon_undo(jsonb)': { slice: 'TC3', kind: 'definer', pools: APP, callers: RECONCILER },
  'app.recon_voucher(uuid)': { slice: 'TC3', kind: 'definer', pools: APP, callers: RECONCILER },
  'app.recon_voucher_state(uuid,text)': {
    slice: 'TC3',
    kind: 'definer',
    pools: APP,
    callers: RECONCILER,
  },
  'app.recon_waiting(smallint,integer)': {
    slice: 'TC3',
    kind: 'definer',
    pools: APP,
    callers: RECONCILER,
  },
  'app.recon_caller(smallint)': { slice: 'TC3', kind: 'internal' },
  'app.recon_live_link(uuid)': { slice: 'TC3', kind: 'internal' },
  'app.recon_order_balance(uuid)': { slice: 'TC3', kind: 'internal' },
  'app.recon_voucher_facts(uuid)': { slice: 'TC3', kind: 'internal' },
  'app.dealer_tally_ledger(smallint,uuid)': { slice: 'TC3', kind: 'internal' },
  'app.order_finance_readable(uuid)': {
    slice: 'TC3',
    kind: 'definer',
    pools: BOTH,
    callers: FINANCE_READ,
  },
  // The payment gate's answer without its question of who asks, for that gate and for
  // app.dispatch_waits_on_accounts() (vs-stock), which both ask it.
  'app.order_payment_gate_now(uuid)': { slice: 'FN1', kind: 'internal' },
  'app.order_dispatch_payment_gate(uuid)': {
    slice: 'TC3',
    kind: 'definer',
    pools: BOTH,
    // Whoever reads the order learns that a payment is awaited, never how much.
    callers: anyOf(
      grant('inventory.dispatch.write', 'entity'),
      FINANCE_READ,
      allOf(PERSON, anyOf(grant('crm.lead.read', 'own'), grant('crm.account.read', 'own'))),
    ),
  },
  'app.dealer_outstanding_from_tally(smallint,uuid)': {
    slice: 'TC3',
    kind: 'definer',
    pools: BOTH,
    open: 'whether a dealer’s outstanding comes from Tally: a yes or no, with no figure',
  },
  'app.dealer_credit_position(smallint,uuid,uuid)': {
    slice: 'TC3, redefining S2',
    kind: 'definer',
    pools: BOTH,
    callers: grant('sales.credit.write', 'entity'),
  },
  // ---- FN5 (and F4's functions of the stems) -------------------------------------------------
  'app.expense_claim_cost_entries(uuid)': {
    slice: 'FN5',
    kind: 'definer',
    pools: APP,
    callers: grant('finance.expense.verify', 'entity'),
  },
  'app.expense_claimants(uuid[])': {
    slice: 'FN5',
    kind: 'definer',
    pools: BOTH,
    callers: CLAIM_APPROVERS,
  },
  'app.expense_managed_employees()': {
    slice: 'FN5',
    kind: 'definer',
    pools: BOTH,
    callers: grant('finance.expense.approve', 'team'),
    caller: 'the people the caller manages in the companies it acts in',
  },
  'app.expense_manages(uuid)': {
    slice: 'FN5',
    kind: 'definer',
    pools: BOTH,
    callers: grant('finance.expense.approve', 'team'),
    with: { p_employee: 'managedEmployee' },
  },
  'app.expense_reimburse_month(smallint,date)': {
    slice: 'FN5',
    kind: 'definer',
    pools: APP,
    callers: grant('finance.payment.write', 'entity'),
  },
  'app.expense_draft_is_mine(uuid,smallint)': { slice: 'F4', kind: 'helper', pools: APP },
  'app.expense_line_refs_ok(smallint,uuid,uuid)': { slice: 'F4', kind: 'helper', pools: APP },
  'app.expense_claims_guard()': { slice: 'F4', kind: 'trigger', public: TRIGGER_ONLY },
  'app.expense_receipts_release()': { slice: 'FN5', kind: 'trigger' },
  'app.attendance_selfies_due(text,timestamp with time zone,integer)': {
    slice: 'F4',
    kind: 'definer',
    pools: APP,
    callers: FILES,
  },
  'app.attendance_open_visit(smallint,uuid,timestamp with time zone)': {
    slice: 'F4',
    kind: 'definer',
    pools: APP,
    callers: grant('hr.attendance.record', 'own'),
  },
  'app.drop_attendance_selfie(smallint,uuid,timestamp with time zone)': {
    slice: 'F4',
    kind: 'definer',
    pools: APP,
    callers: FILES,
  },
  // ---- FN6 -----------------------------------------------------------------------------------
  'app.job_budget_take(uuid)': { slice: 'FN6', kind: 'internal' },
  'app.job_cost_entry_add(smallint,uuid,uuid,text,numeric,date,text,uuid,uuid)': {
    slice: 'FN6',
    kind: 'internal',
  },
  'app.job_costs_backfill(uuid[])': { slice: 'FN6', kind: 'internal' },
  'app.warranty_claim_order(uuid)': { slice: 'FN6', kind: 'internal' },
  'app.job_budget_on_confirm()': { slice: 'FN6', kind: 'trigger' },
  'app.job_cost_from_charge()': { slice: 'FN6', kind: 'trigger' },
  'app.job_cost_from_movement()': { slice: 'FN6', kind: 'trigger' },
  'app.job_cost_from_warranty()': { slice: 'FN6', kind: 'trigger' },
  // ---- HR1 -----------------------------------------------------------------------------------
  'app.hr_manages(uuid)': {
    slice: 'HR1',
    kind: 'definer',
    pools: BOTH,
    callers: grant('hr.leave.approve', 'team'),
    with: { p_manager: 'ownEmployee' },
    caller:
      'whether an employee record is the caller’s own: a helper of the leave policies, which read the row’s company first',
  },
  'app.hr_own_manager_name(uuid)': {
    slice: 'HR1',
    kind: 'definer',
    pools: BOTH,
    callers: CONTEXT,
    with: { p_employee: 'managedEmployee' },
  },
  'app.leave_requests_guard()': { slice: 'HR1', kind: 'trigger', public: TRIGGER_ONLY },
  // Whether an Executive who typed a request is the only one who may approve it.
  'app.leave_sole_approver(uuid)': {
    slice: 'HR1',
    kind: 'definer',
    pools: BOTH,
    callers: grant('hr.leave.approve', 'team'),
    with: { p_request: 'approvedLeave' },
  },
  'app.leave_balances_return_guard()': { slice: 'HR1', kind: 'trigger' },
  'app.leave_stretches(smallint,uuid[])': { slice: 'HR1', kind: 'internal' },
  // Whether the leave HR is about to cancel stands on the visit schedule.
  'app.leave_on_schedule(uuid)': {
    slice: 'HR1',
    kind: 'definer',
    pools: BOTH,
    callers: grant('hr.employee.write', 'all'),
    with: { p_request: 'approvedLeave' },
  },
  // Leave that meets a visit about to be saved, before the schedule holds it: who, and no date.
  'app.leave_meeting_visit(smallint,uuid[],timestamp with time zone,timestamp with time zone)': {
    slice: 'HR1',
    kind: 'definer',
    pools: APP,
    callers: grant('projects.schedule.write', 'entity'),
  },
  // The leave of a company under way since before today, as its schedulers are told it: from today.
  'app.leave_under_way(smallint)': {
    slice: 'HR1',
    kind: 'definer',
    pools: BOTH,
    callers: grant('projects.schedule.write', 'entity'),
  },
  // Which companies hold a person's leave, for the platform alone: a visit of one moves them all.
  'app.person_leave_companies(uuid)': {
    slice: 'HR1',
    kind: 'definer',
    pools: BOTH,
    callers: grant('projects.unavailability.process', 'all'),
    with: { p_person: 'otherUser' },
    caller:
      'company ids alone, in every company: the worker then puts each one right as that company’s own',
  },
  'app.sync_leave_unavailability(smallint,uuid[])': { slice: 'HR1', kind: 'internal' },
  // Approved leave as time away on J5's schedule, written by the workers principal alone.
  'app.record_leave_unavailability(smallint,uuid)': {
    slice: 'HR1',
    kind: 'definer',
    pools: APP,
    callers: grant('projects.unavailability.process', 'all'),
    with: { p_request: 'approvedLeave' },
  },
  'app.record_person_leave_unavailability(smallint,uuid,uuid)': {
    slice: 'HR1',
    kind: 'definer',
    pools: APP,
    callers: grant('projects.unavailability.process', 'all'),
    with: { p_employee: 'managedEmployee' },
  },
  'app.settle_leave_unavailability(smallint)': {
    slice: 'HR1',
    kind: 'definer',
    pools: APP,
    callers: grant('projects.unavailability.process', 'all'),
  },
  // What HR is told of a person's sign-in before it marks them as left.
  'app.employee_leaving(uuid)': {
    slice: 'HR1',
    kind: 'definer',
    pools: BOTH,
    callers: grant('hr.employee.write', 'all'),
    with: { p_employee: 'managedEmployee' },
  },
  // ---- HR2 -----------------------------------------------------------------------------------
  'app.attendance_covers(smallint,uuid,uuid)': { slice: 'HR2', kind: 'helper' },
  'app.attendance_leave_days(uuid[],date,date)': {
    slice: 'HR2',
    kind: 'definer',
    pools: BOTH,
    callers: ATTENDANCE_OF_UNMANAGED,
  },
  'app.attendance_manages(uuid)': {
    slice: 'HR2',
    kind: 'definer',
    pools: BOTH,
    callers: grant('hr.attendance.read', 'team'),
    with: { p_employee: 'managedEmployee' },
  },
  'app.attendance_people(uuid[])': {
    slice: 'HR2',
    kind: 'definer',
    pools: BOTH,
    callers: ATTENDANCE_OF_UNMANAGED,
  },
  'app.attendance_person(uuid)': {
    slice: 'HR2',
    kind: 'definer',
    pools: BOTH,
    callers: ATTENDANCE_OF_UNMANAGED,
  },
  'app.attendance_roster(smallint,text,uuid,integer,date)': {
    slice: 'HR2',
    kind: 'definer',
    pools: BOTH,
    callers: anyOf(ATTENDANCE_OF_UNMANAGED, grant('hr.attendance.read', 'team')),
  },
  'app.attendance_event_reviews_check()': { slice: 'HR2', kind: 'trigger', public: TRIGGER_ONLY },
  'app.regularisations_guard()': { slice: 'HR2', kind: 'trigger', public: TRIGGER_ONLY },
  // ---- HR3 -----------------------------------------------------------------------------------
  'app.incentive_accrual_details(smallint,uuid[])': {
    slice: 'HR3',
    kind: 'definer',
    pools: BOTH,
    callers: anyOf(grant('hr.incentive.read', 'all'), INCENTIVE_MANAGE),
  },
  'app.incentive_payees(smallint,uuid[],uuid[])': {
    slice: 'HR3',
    kind: 'definer',
    pools: BOTH,
    callers: anyOf(grant('hr.incentive.read', 'all'), INCENTIVE_MANAGE),
  },
  'app.incentive_accrual_facts(smallint,uuid)': {
    slice: 'HR3',
    kind: 'definer',
    pools: APP,
    callers: INCENTIVE_WORKER,
  },
  'app.incentive_actuals(smallint,timestamp with time zone,timestamp with time zone,uuid[])': {
    slice: 'HR3',
    kind: 'definer',
    pools: APP,
    callers: INCENTIVE_WORKER,
  },
  'app.incentive_cancel(jsonb)': {
    slice: 'HR3',
    kind: 'definer',
    pools: APP,
    callers: INCENTIVE_WORKER,
  },
  'app.incentive_close_facts(smallint,date)': {
    slice: 'HR3',
    kind: 'definer',
    pools: APP,
    callers: INCENTIVE_WORKER,
  },
  'app.incentive_close_record(jsonb)': {
    slice: 'HR3',
    kind: 'definer',
    pools: APP,
    callers: INCENTIVE_WORKER,
  },
  'app.incentive_commission_facts(smallint,uuid)': {
    slice: 'HR3',
    kind: 'definer',
    pools: APP,
    callers: INCENTIVE_WORKER,
  },
  'app.incentive_confirm_month(jsonb)': {
    slice: 'HR3',
    kind: 'definer',
    pools: APP,
    callers: INCENTIVE_WORKER,
  },
  'app.incentive_copy_partner(jsonb)': {
    slice: 'HR3',
    kind: 'definer',
    pools: APP,
    callers: INCENTIVE_WORKER,
  },
  'app.incentive_month_facts(smallint,date)': {
    slice: 'HR3',
    kind: 'definer',
    pools: APP,
    callers: INCENTIVE_WORKER,
  },
  'app.incentive_months_due(smallint,integer)': {
    slice: 'HR3',
    kind: 'definer',
    pools: BOTH,
    callers: INCENTIVE_WORKER,
  },
  'app.incentive_move(jsonb)': {
    slice: 'HR3',
    kind: 'definer',
    pools: APP,
    callers: INCENTIVE_WORKER,
  },
  'app.incentive_order_facts(smallint,uuid)': {
    slice: 'HR3',
    kind: 'definer',
    pools: APP,
    callers: INCENTIVE_WORKER,
  },
  'app.incentive_orders_paid(smallint,uuid[])': {
    slice: 'HR3',
    kind: 'definer',
    pools: APP,
    callers: INCENTIVE_WORKER,
  },
  'app.incentive_rule_publish(jsonb)': {
    slice: 'HR3',
    kind: 'definer',
    pools: APP,
    callers: INCENTIVE_WORKER,
  },
  'app.incentive_caller(smallint)': { slice: 'HR3', kind: 'internal' },
  'app.incentive_insert_movement(jsonb,text)': { slice: 'HR3', kind: 'helper' },
  'app.incentive_lock_orders(uuid[])': { slice: 'HR3', kind: 'helper' },
  'app.incentive_order_paid(uuid)': { slice: 'HR3', kind: 'helper' },
  'app.incentive_order_settlement(uuid)': { slice: 'HR3', kind: 'helper' },
  'app.incentive_accruals_guard()': { slice: 'HR3', kind: 'trigger' },
  'app.incentive_closes_guard()': { slice: 'HR3', kind: 'trigger' },
  'app.guard_commission_accrual()': { slice: 'HR3, redefining S2', kind: 'trigger' },
  'app.target_actuals(smallint,timestamp with time zone,timestamp with time zone,uuid[])': {
    slice: 'HR3, redefining T1',
    kind: 'definer',
    pools: BOTH,
    // A team lead asks app.team_actuals() (team-membership.test.ts), never for another person here.
    callers: allOf(STAFF, grant('sales.targets.write', 'entity')),
  },
  'app.target_actuals_figures(smallint,timestamp with time zone,timestamp with time zone,uuid[])': {
    slice: 'HR3',
    kind: 'helper',
  },
  'app.target_counted_orders(smallint,timestamp with time zone,timestamp with time zone,uuid[])': {
    slice: 'HR3',
    kind: 'helper',
  },
  // ---- HR4 -----------------------------------------------------------------------------------
  'app.salary_sheet_attach_file(uuid,uuid,text,text,text,integer,text)': {
    slice: 'HR4',
    kind: 'definer',
    pools: APP,
    callers: SHEET_MAKER,
  },
  'app.salary_sheet_attendance(smallint,date)': {
    slice: 'HR4',
    kind: 'definer',
    pools: BOTH,
    callers: SHEET_MAKER,
  },
  'app.salary_sheet_claims(uuid)': {
    slice: 'HR4',
    kind: 'definer',
    pools: BOTH,
    callers: SHEET_MAKER,
  },
  'app.salary_sheet_first_month(smallint)': {
    slice: 'HR4',
    kind: 'definer',
    pools: BOTH,
    callers: SHEET_MAKER,
  },
  'app.salary_sheet_issue(smallint,date,integer,text,jsonb)': {
    slice: 'HR4',
    kind: 'definer',
    pools: APP,
    callers: SHEET_MAKER,
  },
  'app.salary_sheet_money(smallint,date)': {
    slice: 'HR4',
    kind: 'definer',
    pools: BOTH,
    callers: SHEET_MAKER,
  },
  'app.salary_sheet_people(smallint,date)': {
    slice: 'HR4',
    kind: 'definer',
    pools: BOTH,
    callers: SHEET_MAKER,
  },
  'app.salary_sheet_caller(smallint)': { slice: 'HR4', kind: 'helper' },
  'app.salary_sheet_month_claims(smallint,date)': { slice: 'HR4', kind: 'helper' },
  'app.salary_sheet_month_incentives(smallint,date)': { slice: 'HR4', kind: 'helper' },
  'app.salary_sheet_month_people(smallint,date)': { slice: 'HR4', kind: 'helper' },
  'app.salary_sheet_month_runs(smallint,date)': { slice: 'HR4', kind: 'helper' },
  'app.salary_sheets_guard()': { slice: 'HR4', kind: 'trigger' },
};

/**
 * The functions of another phase that a Phase 5 migration redefined, with the lines of the earlier
 * phases each must still hold (point 3; slice-integration §10's dropped lines). The keys of
 * `app.platform_only_permissions()` and the branches of `app.file_purpose_grant()` are read from
 * every migration that defined them; these two are named by their fragments, whitespace aside.
 */
export const PHASE5_SHARED_FRAGMENTS: Readonly<
  Record<string, { of: string; fragments: readonly string[]; in?: readonly string[] }>
> = {
  'app.dealer_credit_position(smallint,uuid,uuid)': {
    of: 'S2 (0117): the guard and the outstanding entered by hand, now in the helper it calls',
    in: [
      'app.dealer_credit_position(smallint,uuid,uuid)',
      'app.dealer_credit_figures(smallint,uuid,uuid)',
    ],
    fragments: [
      "app.has_perm('sales.credit.write:entity')",
      'app.may_confirm_order(p_exclude)',
      'from public.dealer_outstanding d',
      'or so.confirmed_at > v_entered',
      'from public.dealer_terms dt',
    ],
  },
  'app.target_actuals(smallint,timestamp with time zone,timestamp with time zone,uuid[])': {
    of: 'T1 (0127): the guard',
    fragments: [
      "like 'agent:%'",
      "like 'system:%'",
      "app.has_perm('sales.targets.write:entity')",
      "raise exception 'progress is answered for yourself, or for the company to its managers'",
    ],
  },
  'app.target_actuals_figures(smallint,timestamp with time zone,timestamp with time zone,uuid[])': {
    of: 'T1 (0127): the four figures, moved by HR3 into this helper and the orders it counts',
    in: [
      'app.target_actuals_figures(smallint,timestamp with time zone,timestamp with time zone,uuid[])',
      'app.target_counted_orders(smallint,timestamp with time zone,timestamp with time zone,uuid[])',
    ],
    fragments: [
      'from public.calls ca',
      "a.payload_json ->> 'toStageKey' = 'qualified'",
      "so.state <> 'cancelled'",
      "'recommendedKwp'",
      "'standardKw'",
    ],
  },
};

// ---- the records a sweep's calls name --------------------------------------------------------

const fixtureId = (n: number): string =>
  `${ENTITY_MATRIX_FIXTURE_PREFIX}${n.toString(16).padStart(4, '0')}`;
/** A matrix fixture row's id in company `e` (entity-matrix-fixture.ts's `per`). */
export const matrixId = (e: number, offset: number): string => fixtureId((e << 8) | offset);

/** The fixture's records in company 1 the definers' arguments name (entity-matrix-fixture.ts). */
export const PHASE5_RECORDS = {
  /** The fixture's owner, whom the matrix acts as, and the second person. */
  owner: fixtureId(0x0001),
  otherUser: fixtureId(0x0007),
  /** The connector serving every company. */
  connector: fixtureId(0x0801),
  /** TC4: the release the sweep publishes, the lowest version there is. */
  release: fixtureId(0x0802),
  account: matrixId(1, 0x02),
  /** The lead's order, owned by the fixture's owner. */
  order: matrixId(1, 0x31),
  /** The dealer's order, with a job budget. */
  dealerOrder: matrixId(1, 0x32),
  proforma: matrixId(1, 0xa0),
  milestone: matrixId(1, 0xa2),
  project: matrixId(1, 0x90),
  ownEmployee: matrixId(1, 0xb3),
  managedEmployee: matrixId(1, 0xb4),
  unmanagedEmployee: matrixId(1, 0xb5),
  /** The company's leave type. */
  leaveType: matrixId(1, 0xb2),
  /** The managed person's approved leave. */
  approvedLeave: matrixId(1, 0xb7),
  /** The managed person's submitted claim. */
  claim: matrixId(1, 0xc8),
  /** The owner's own request to correct a day, still waiting. */
  ownCorrection: matrixId(1, 0xcb),
  sale: matrixId(1, 0xc1),
  snapshot: matrixId(1, 0xc4),
  /** The sale's link to the lead's order. */
  link: matrixId(1, 0xd0),
  /** The second person's accrual. */
  accrual: matrixId(1, 0xf5),
  sheet: matrixId(1, 0xf8),
  /** FN5's month of reimbursements, which the sheet took. */
  reimbursement: matrixId(1, 0xd1),
} as const;
export type Phase5RecordKey = keyof typeof PHASE5_RECORDS;
/** The fixture owner's team in company `e`. */
export const ownerTeamOf = (e: number): string => matrixId(e, 0x01);
/** The fixture's Tally company name in company `e`. */
export const tallyCompanyOf = (e: number): string => `MX Tally ${e.toString()}`;

// ---- events and file purposes ------------------------------------------------------------------

/**
 * Every event of the catalogue Phase 5 added, with the payload fields that carry money (point 4's
 * events: only a payment's amount, `finance.read` data, where the schema already holds it).
 */
export const PHASE5_EVENTS: Readonly<Record<string, { slice: Phase5Slice; money?: string[] }>> = {
  'hr.leave.approved': { slice: 'HR1' },
  'hr.leave.changed': { slice: 'HR1' },
  'hr.employee.sign_in_changed': { slice: 'HR1' },
  'hr.employee.left': { slice: 'HR1' },
  'hr.employee.reinstated': { slice: 'HR1' },
  'finance.proforma.issued': { slice: 'FN1' },
  'finance.proforma.cancelled': { slice: 'FN1' },
  'finance.milestones.planned': { slice: 'FN1' },
  'finance.milestones.plan_failed': { slice: 'FN1' },
  'finance.milestone.waived': { slice: 'FN1' },
  'finance.milestone.let_go': { slice: 'FN1' },
  'finance.terms.published': { slice: 'FN1' },
  'tally.batch.ingested': { slice: 'TC2' },
  'tally.vouchers.tombstoned': { slice: 'TC2' },
  'finance.order.paid': { slice: 'TC3' },
  'finance.order.unpaid': { slice: 'TC3' },
};

/** Whether an event's type is of the phase: Finance, HR or Tally, or a name of the stems. */
export const isPhase5EventType = (type: string): boolean =>
  /^(finance|hr|tally)\./.test(type) || hasPhase5Stem(type.replaceAll('.', '_'));

/** Every file purpose of the stems, with who reads it (`app.file_purpose_grant()` and policies). */
export const PHASE5_FILE_PURPOSES: Readonly<
  Record<string, { slice: Phase5Slice; read: SweepRule }>
> = {
  // FN1: a proforma's PDF, with finance.read; stored by the render worker alone.
  proforma_pdf: { slice: 'FN1', read: FINANCE_READ },
  // HR4: a month's sheet for the CA, with hr.export alone; never by the file checks.
  salary_sheet: { slice: 'HR4', read: HR_EXPORT },
  // F4 (Phase 4): a selfie by its person and HR; a receipt by its person, and FN5's approvers.
  attendance_selfie: {
    slice: 'F4',
    read: anyOf(grant('hr.attendance.record', 'own'), grant('hr.attendance.manage', 'all')),
  },
  expense_receipt: { slice: 'F4', read: grant('finance.expense.submit', 'own') },
};

// ---- routes, pages, exports and commands (point 4) ------------------------------------------------

/** How a Phase 5 route under `/api/v1` lets a caller in. */
export type Phase5RouteAuth =
  /** The connector's signature under its current or next key (API §3.5). */
  | 'connector'
  /** QStash's signature on the worker's own path (`nightlyWorkerRoute`). */
  | 'qstash'
  /** An address signed with the WhatsApp button secret, a week at most (`upiLinkOf()`). */
  | 'signed_address';

/**
 * Every route under `apps/web/src/app/api/v1` the phase added, by its folder there. The web sweep
 * fails on a route of the phase's folders that is not listed.
 */
export const PHASE5_ROUTES: Readonly<
  Record<string, { slice: Phase5Slice; auth: Phase5RouteAuth }>
> = {
  'connector/tally/batches': { slice: 'TC2', auth: 'connector' },
  'connector/tally/cursor': { slice: 'TC2', auth: 'connector' },
  'connector/tally/heartbeat': { slice: 'TC2', auth: 'connector' },
  'connector/tally/release': { slice: 'TC2', auth: 'connector' },
  'connector/tally/snapshot': { slice: 'TC2', auth: 'connector' },
  'pay/qr/[token]': { slice: 'FN3', auth: 'signed_address' },
  'workers/finance/reminders': { slice: 'FN3', auth: 'qstash' },
  'workers/finance/payments-due': { slice: 'FN1', auth: 'qstash' },
  'workers/hr/incentives/close': { slice: 'HR3', auth: 'qstash' },
};

/** The folders under `api/v1` whose routes are all the phase's. */
export const PHASE5_ROUTE_FOLDERS = [
  'connector/tally',
  'pay',
  'workers/finance',
  'workers/hr',
] as const;

/** A page's guard: the menu item `screenAccess(navRequires(...))` names, and what it asks. */
export interface Phase5Page {
  slice: Phase5Slice;
  nav: string;
  /** Every grant of these (`NavItem.requires`). */
  requires: readonly { key: PermissionKey; scope: Scope }[];
  /** At least one of these, checked by the page after `screenAccess()` (`NavItem.anyOf`). */
  anyOf?: readonly { key: PermissionKey; scope: Scope }[];
  /** Grants the page asks beside its menu item's, in the same `screenAccess()` call. */
  also?: readonly { key: PermissionKey; scope: Scope }[];
  /** The menu item whose people are led to a page of their own; whoever is not one is refused. */
  othersTo?: string;
  /** An address of before, which reads nothing and only leads to the page that has the guard. */
  leadsOn?: true;
}

const g = (key: PermissionKey, scope: Scope) => ({ key, scope });

/**
 * Every page under `(bos)` the phase added, by its folder there. The web sweep reads each page's
 * module for its guard and fails on one that asks another, or on a page of the phase's folders
 * that is not listed.
 */
export const PHASE5_PAGES: Readonly<Record<string, Phase5Page>> = {
  'admin/integrations/tally': {
    slice: 'TC2',
    nav: 'admin-tally',
    requires: [g('admin.integrations.write', 'all')],
  },
  'admin/integrations/tally/new': {
    slice: 'TC2',
    nav: 'admin-tally',
    requires: [g('admin.integrations.write', 'all')],
  },
  'admin/integrations/tally/versions': {
    slice: 'TC2',
    nav: 'admin-tally',
    requires: [g('admin.integrations.write', 'all')],
  },
  'tally-checks': {
    slice: 'TC2',
    nav: 'tally-checks',
    requires: [g('finance.recon.write', 'entity')],
  },
  'tally-checks/[snapshotId]': {
    slice: 'TC2',
    nav: 'tally-checks',
    requires: [g('finance.recon.write', 'entity')],
  },
  'finance/reconciliation': {
    slice: 'TC3',
    nav: 'reconciliation',
    requires: [g('finance.recon.write', 'entity')],
  },
  'finance/reconciliation/[voucherId]': {
    slice: 'TC3',
    nav: 'reconciliation',
    requires: [g('finance.recon.write', 'entity')],
  },
  'finance/reconciliation/[voucherId]/left-over': {
    slice: 'TC3',
    nav: 'reconciliation',
    requires: [g('finance.recon.write', 'entity')],
    // The page answers "not found" without the right to payments as well.
  },
  'settings/payment-terms': {
    slice: 'FN1',
    nav: 'settings-payment-terms',
    requires: [g('finance.payment.write', 'all')],
  },
  'finance/ageing': { slice: 'FN3', nav: 'finance-ageing', requires: [g('finance.read', 'own')] },
  'finance/ageing/[accountId]': {
    slice: 'FN3',
    nav: 'finance-ageing',
    requires: [g('finance.read', 'own')],
  },
  'finance/stock-valuation': {
    slice: 'FN4',
    nav: 'stock-valuation-checks',
    requires: [g('finance.recon.write', 'entity'), g('finance.cost.read', 'entity')],
  },
  'finance/stock-valuation/new': {
    slice: 'FN4',
    nav: 'stock-valuation-checks',
    requires: [g('finance.recon.write', 'entity'), g('finance.cost.read', 'entity')],
  },
  'finance/expenses': {
    slice: 'FN5',
    nav: 'finance-expenses',
    requires: [],
    anyOf: [
      g('finance.expense.approve', 'team'),
      g('finance.expense.verify', 'entity'),
      g('finance.payment.write', 'entity'),
    ],
  },
  'finance/expenses/[id]': {
    slice: 'FN5',
    nav: 'finance-expenses',
    requires: [],
    anyOf: [
      g('finance.expense.approve', 'team'),
      g('finance.expense.verify', 'entity'),
      g('finance.payment.write', 'entity'),
    ],
  },
  'finance/expenses/reimbursements': {
    slice: 'FN5',
    nav: 'finance-expenses',
    requires: [],
    also: [g('finance.payment.write', 'entity')],
  },
  'finance/job-costs': {
    slice: 'FN6',
    nav: 'finance-job-costs',
    requires: [g('finance.cost.read', 'entity'), g('finance.read', 'entity')],
  },
  'finance/job-costs/[orderId]': {
    slice: 'FN6',
    nav: 'finance-job-costs',
    requires: [g('finance.cost.read', 'entity'), g('finance.read', 'entity')],
  },
  'hr/people': { slice: 'HR1', nav: 'hr-people', requires: [g('hr.leave.approve', 'team')] },
  'hr/people/new': {
    slice: 'HR1',
    nav: 'hr-people',
    requires: [g('hr.leave.approve', 'team')],
    also: [g('hr.employee.write', 'all')],
  },
  'hr/people/[id]': { slice: 'HR1', nav: 'my-leave', requires: [g('hr.leave.request', 'own')] },
  'hr/people/[id]/edit': {
    slice: 'HR1',
    nav: 'hr-people',
    requires: [g('hr.leave.approve', 'team')],
    also: [g('hr.employee.write', 'all')],
  },
  'hr/leave': { slice: 'HR1', nav: 'hr-leave', requires: [g('hr.leave.approve', 'team')] },
  'hr/leave/[id]': { slice: 'HR1', nav: 'hr-leave', requires: [g('hr.leave.approve', 'team')] },
  'hr/shifts': { slice: 'HR1', nav: 'hr-shifts', requires: [g('hr.employee.write', 'all')] },
  'hr/holidays': { slice: 'HR1', nav: 'hr-holidays', requires: [g('hr.employee.write', 'all')] },
  'hr/leave-types': {
    slice: 'HR1',
    nav: 'hr-leave-types',
    requires: [g('hr.employee.write', 'all')],
  },
  // The address of before; My work › Attendance asks for the grant.
  'hr/attendance': { slice: 'HR2', nav: 'hr-attendance', requires: [], leadsOn: true },
  'hr/attendance/team': {
    slice: 'HR2',
    nav: 'hr-attendance-team',
    requires: [g('hr.attendance.read', 'team')],
  },
  'hr/attendance/team/[kind]/[id]': {
    slice: 'HR2',
    nav: 'hr-attendance-team',
    requires: [g('hr.attendance.read', 'team')],
  },
  'hr/offices': { slice: 'HR2', nav: 'hr-offices', requires: [g('hr.employee.write', 'all')] },
  'hr/incentives': {
    slice: 'HR3',
    nav: 'hr-incentives',
    requires: [],
    anyOf: [g('hr.incentive.read', 'all'), g('hr.incentive.manage', 'all')],
    othersTo: 'my-incentives',
  },
  'hr/incentive-rules': {
    slice: 'HR3',
    nav: 'hr-incentive-rules',
    requires: [g('hr.incentive.manage', 'all')],
  },
  'hr/incentive-rules/new': {
    slice: 'HR3',
    nav: 'hr-incentive-rules',
    requires: [g('hr.incentive.manage', 'all')],
  },
  'hr/salary-sheets': {
    slice: 'HR4',
    nav: 'hr-salary-sheets',
    requires: [g('hr.export', 'all')],
  },
  'hr/salary-sheets/[month]': {
    slice: 'HR4',
    nav: 'hr-salary-sheets',
    requires: [g('hr.export', 'all')],
  },
};

/** The folders under `(bos)` whose pages are all the phase's (F4's `/expenses` is Phase 4's). */
export const PHASE5_PAGE_FOLDERS = [
  'admin/integrations/tally',
  'tally-checks',
  'finance',
  'settings/payment-terms',
  'hr',
] as const;

/**
 * Every export command of the phase: an audited download, for people only, and what it asks. The
 * domain sweep refuses each without these, in another company and to every agent, and reads its
 * audit fields for an amount, a rate, a cost or a phone.
 */
export const PHASE5_EXPORTS: Readonly<Record<string, { slice: Phase5Slice; holds: SweepRule }>> = {
  'finance.ageing.export': {
    slice: 'FN3',
    holds: allOf(grant('reports.export', 'team'), grant('finance.read', 'own')),
  },
  'finance.expense.reimbursement.export': {
    slice: 'FN5',
    holds: allOf(grant('reports.export', 'team'), grant('finance.payment.write', 'entity')),
  },
  'finance.expense.to_pay.export': {
    slice: 'FN5',
    holds: allOf(grant('reports.export', 'team'), grant('finance.payment.write', 'entity')),
  },
  'hr.salary_sheet.download': { slice: 'HR4', holds: HR_EXPORT },
};

/** The registry's Phase 5 commands: these prefixes, without Phase 4's (F4's) of the same. */
export const PHASE5_COMMAND_PREFIXES = ['tally.', 'finance.', 'hr.'] as const;
export const PHASE4_COMMANDS_OF_THE_PREFIXES = [
  'finance.expense.claim.create',
  'finance.expense.claim.update',
  'finance.expense.claim.submit',
  'hr.attendance.check_in',
  'hr.attendance.site.set',
] as const;
export const isPhase5Command = (name: string): boolean =>
  PHASE5_COMMAND_PREFIXES.some((p) => name.startsWith(p)) &&
  !(PHASE4_COMMANDS_OF_THE_PREFIXES as readonly string[]).includes(name);

/**
 * The Phase 5 commands a service principal may call (not `peopleOnly`), with the principals that
 * hold them. Every other Phase 5 command is for people only or needs a grant no agent holds, so
 * the agent refusal sweep (`agent-refusals.test.ts`) covers it; the domain sweep fails on one that
 * is neither.
 */
export const PHASE5_SERVICE_COMMANDS: Readonly<Record<string, readonly string[]>> = {
  'tally.batch.ingest': ['system:tally_connector'],
  'tally.snapshot.record': ['system:tally_connector'],
  'tally.heartbeat.record': ['system:tally_connector'],
  'tally.connector.record_alert': ['system:workers'],
  'finance.milestone.plan_confirmed': ['system:workers'],
  'finance.order.settle_cancelled': ['system:workers'],
  'finance.order.follow': ['system:workers'],
  'finance.recon.match': ['system:workers'],
  'finance.proforma.pdf.attach': ['system:workers'],
  'finance.reminder.send': ['system:workers'],
  'hr.sign_in.close_left': ['system:workers'],
  'hr.incentive.close': ['system:workers'],
  'hr.incentive.release': ['system:workers'],
  'hr.incentive.withdraw': ['system:workers'],
  'hr.incentive.cancel_order': ['system:workers'],
  'hr.incentive.copy_partner': ['system:workers'],
};

// ---- the queries' answers (point 4) --------------------------------------------------------------

/**
 * A DTO's fields that carry a cost (`finance.cost.read`), a supplier's rate
 * (`procurement.rate.read`) or pay (`hr.incentive.read`, `hr.incentive.manage` or `hr.export`).
 * `rows` narrows a list to the objects it applies to (a purchase voucher's amount, not a sale's).
 */
export interface Phase5Restriction {
  keys: readonly string[];
  rows?: (row: Readonly<Record<string, unknown>>) => boolean;
}

/**
 * Every field of every DTO a Phase 5 query answers with, and those of them restricted. The domain
 * sweep compares each DTO's schema with `fields`, so a new field fails it until it is listed here,
 * restricted or not.
 */
export interface Phase5Dto {
  slice: Phase5Slice;
  fields: readonly string[];
  restricted?: Partial<Record<Phase5Restricted, Phase5Restriction>>;
}

const words = (text: string): readonly string[] => text.split(/\s+/).filter((w) => w !== '');

const JOB_COST_FIGURES = words(
  'budget costs expense labour margin marginShareBp material other rollup totalCost variance warranty',
);
const SHEET_FIGURES = words(`absentDays dayOffWorkedDays daysPresent extraMinutes halfDays holidays
  incentiveAmount lateDays paidLeaveDays reimbursedAmount scheduledDays undecidedDays
  unpaidLeaveDays weeklyOffDays`);

export const PHASE5_DTOS: Readonly<Record<string, Phase5Dto>> = {
  TallyCursorDto: { slice: 'TC2', fields: words('company lastAlterId updatedAt') },
  TallyConnectorDto: {
    slice: 'TC2',
    fields: words(`companies connectorVersion createdAt entityId heldRows id keyHint lastAlterId
      lastHeartbeatAt name nextKeyHint problem queueDepth reachable reportedAt revokedAt
      tallyCompany tallyLastAlterId tallyVersion`),
  },
  ConnectorHealth: {
    slice: 'TC2',
    fields: words(`company connectorId connectorVersion entityId health heldRows lag lastBatchAt
      lastHeartbeatAt latestVersion name problem queueDepth reachable reportedAt silent
      unreachableSince updateAvailable updateFailed version`),
  },
  UnlinkedConnector: { slice: 'TC2', fields: words('connectorId health lastHeartbeatAt name') },
  // TC4: the releases an Executive lists, and the latest a connector reads.
  TallyReleaseDto: {
    slice: 'TC4',
    fields: words('id publishedAt publishedBy sha256 signature url version'),
  },
  ConnectorReleaseResponse: {
    slice: 'TC4',
    fields: words('publishedAt sha256 signature url version'),
  },
  HeldTallySnapshotDto: {
    slice: 'TC2',
    fields: words('asOf entityId live receivedAt snapshotId tallyCompany wouldRemove'),
  },
  HeldTallyVoucherPageDto: {
    slice: 'TC2',
    fields: words(`guid id items mark nextCursor order partyName paymentsUndone recordsMarked soNo
      total type voucherDate voucherNo`),
  },
  TallyWorkCountsDto: {
    slice: 'TC3',
    fields: words(`creditNotes entityId heldChecks matched months monthsToRecord oldest toGiveBack
      toMatch`),
  },
  TallyLastReadDto: { slice: 'TC3', fields: words('book entityId lastReadAt') },
  ReconQueuePageDto: {
    slice: 'TC3',
    fields: words(`amount buyerOrderNo candidates customerName entityId items method nextCursor
      noteRoom number orderId orderState owed partyGstin partyName refId refType restricted soNo state
      tallyCompany type version voucherDate voucherId voucherNo`),
    // A purchase voucher (its row marked restricted) is a supplier's rate: only its readers see it.
    restricted: { rate: { keys: ['amount'], rows: (r) => r.type === 'purchase' } },
  },
  LinkedVoucherPageDto: {
    slice: 'TC3',
    fields: words(`amount applied entityId items linkId linkedAt method nextCursor orderId over
      partyName refType rest soNo type voucherDate voucherId voucherNo`),
  },
  MoneyToGiveBackPageDto: {
    slice: 'TC3',
    fields: words(`accountId customerName items left linkId nextCursor orderId orderState owed rests
      since soNo voucherDate voucherId voucherNo`),
  },
  OrderMoneyDto: {
    slice: 'TC3',
    fields: words('amount at byName canSettle id note orderId owed settlements since takenBack'),
  },
  ReceiptRestDto: {
    slice: 'TC3',
    fields:
      words(`customerName dueNow label left linkId more noteRoom orderId orderState orders owed
      payment soNo village voucherDate voucherId voucherNo`),
  },
  MoneyToGiveBackCountDto: { slice: 'TC3', fields: words('entityId orders owed') },
  CreditNotesDuePageDto: {
    slice: 'TC3',
    fields: words(`accountId amount creditedId customerName invoiced items nextCursor orderId
      orderState since soNo`),
  },
  CreditNotesDueCountDto: { slice: 'TC3', fields: words('amount entityId notes') },
  OrderGoodsCreditedDto: {
    slice: 'TC3',
    fields: words(`amount at byName canAnswer creditedId due id invoiced neverInvoiced note orderId
      since`),
  },
  ReconCandidateDto: {
    slice: 'TC3',
    fields: words('customerName method noteRoom number orderId orderState owed refId refType soNo'),
  },
  ReconOrderSearchDto: {
    slice: 'TC3',
    fields:
      words(`customerName dueNow items label more noteRoom orderId orderState owed payment soNo
      village`),
  },
  ReconVoucherDto: {
    slice: 'TC3',
    fields: words(`amount buyerOrderNo candidates customerName difference dueNow entityId label
      method near noteRoom number orderId orderState owed partyGstin partyName payment refId refType
      restricted soNo state tallyCompany type version village voucher voucherDate voucherId
      voucherNo`),
    restricted: { rate: { keys: ['amount'], rows: (r) => r.type === 'purchase' } },
  },
  OrderPaymentsDto: {
    slice: 'FN1',
    fields: words(`amount canCancelProforma canIssue canPlan canWaive cancelReason cancelledAt
      cancelledByName cgst compositeRuleId description dispatchGate dueDays dueOn dueRule entityId
      goodsRatePct goodsTaxable grandTotal hsn id igst invoicedOn issuedAt issuedByName itemId key kitId label
      lineTotal lines loanGate milestones orderId paidAmount pdfFileId percent placeOfSupplyState
      planFailure position proformaNo proformas qty roundOff seq servicesRatePct servicesTaxable
      sgst sku soNo state subtotal supplyKind taxRateId taxRatePct taxTotal taxableValue totals
      unit unitPrice letGoAt letGoByName letGoReason waiveReason waivedAt waivedByName worksContract`),
  },
  PaymentTermsDto: {
    slice: 'FN1',
    fields: words(`amount defaultSteps dueDays dueRule entityId id key label loanGate percent
      publishedAt publishedByName segment steps templates version`),
  },
  DueReminderDto: {
    slice: 'FN3',
    fields: words('amountDue daysAfterDue dueOn label milestoneId orderId orderNo'),
  },
  PaymentReminderDto: {
    slice: 'FN3',
    fields: words('amountDue daysAfterDue id label milestoneId remindedOn withUpi'),
  },
  AgeingDto: {
    slice: 'FN3',
    fields: words(`accountId amounts asOf beyond bucketDays dealer entityId first kind name rows
      second third total totals truncated`),
  },
  PaymentsDuePageDto: {
    slice: 'FN3',
    fields: words(`accountId all asOf beyond bucketDays customers daysLate dealer entityId first id
      items kind lastReminderOn late long_late name newly_late nextCursor oldestDueOn order orders
      owed second soNo sort third total totals type view views village`),
  },
  CustomerDuesDto: {
    slice: 'FN3',
    fields: words(`accountId amount amountDue asOf daysAfterDue daysLate dueOn entityId id label
      name oldestDueOn orderId orders owed payments remindedOn reminderDays reminders remindersOver
      soNo soldByName type village withUpi`),
  },
  CustomerReachDto: {
    slice: 'FN3',
    fields: words('accountId contactName e164 noCall phone threadId'),
  },
  StockValuationCheckPageDto: {
    slice: 'FN4',
    fields: words(`bosValue difference entityId id items month monthEnd nextCursor note recordedAt
      recordedByName reviseReason tallySource tallyValue version`),
    restricted: { cost: { keys: words('bosValue difference tallyValue') } },
  },
  MonthStockValueDto: {
    slice: 'FN4',
    fields: words('bosValue entityId month monthEnd recorded'),
    restricted: { cost: { keys: ['bosValue'] } },
  },
  StockValuationHistoryDto: {
    slice: 'FN4',
    fields: words(`bosValue difference entityId id month monthEnd note recordedAt recordedByName
      reviseReason tallySource tallyValue version versions`),
    restricted: { cost: { keys: words('bosValue difference tallyValue') } },
  },
  ExpenseApprovalPageDto: {
    slice: 'FN5',
    fields: words(`categories entityId id items mine nextCursor overLimitLines person state
      submittedAt total withinLimits`),
  },
  ExpenseClaimCountsDto: {
    slice: 'FN5',
    fields: words('claims entityId others toPay total waiting'),
  },
  ExpenseApprovalClaimDto: {
    slice: 'FN5',
    fields: words(`accountsApproval accountsApprove amount at by can category description entityId
      id lines managerApproval managerApprove mine overBy overLimit person policyLimit project
      projectNo reason receiptFileId reimbursedAt reject rejection spentOn state submittedAt total`),
  },
  ExpenseReimbursementListDto: {
    slice: 'FN5',
    fields: words('claimCount createdAt entityId id monthEnd runs total'),
  },
  ExpenseReimbursementExportDto: {
    slice: 'FN5',
    fields: words(`approvedOn categories claimCount claimId company createdAt entityId fingerprint
      id monthEnd person reimbursement rows submittedOn total`),
  },
  ExpensesToPayExportDto: {
    slice: 'FN5',
    fields: words(`approvedOn categories claimCount claimId company entityId fingerprint month
      monthEnd person rows submittedOn total`),
  },
  ExpenseReimbursementPreviewDto: {
    slice: 'FN5',
    fields: words(`approvedAt claimCount claims entityId fingerprint id month monthEnd open paid
      person total`),
  },
  JobCostPageDto: {
    slice: 'FN6',
    fields: words(`budget budgetIncomplete confirmedAt costs credited customerName entityId expense
      from items labour margin marginShareBp material nextCursor noRevenue orderId other projectId
      projectNo revenue rollup segment soNo state to totalCost variance warranty`),
    restricted: { cost: { keys: JOB_COST_FIGURES } },
  },
  JobsOverBudgetPageDto: {
    slice: 'FN6',
    fields: words(`budget budgetIncomplete confirmedAt costs credited customerName entityId expense
      from items jobs jobsOver labour margin marginShareBp material nextCursor noRevenue orderId other
      projectId projectNo revenue rollup segment soNo state to totalCost variance warranty`),
    restricted: { cost: { keys: [...JOB_COST_FIGURES, 'jobsOver'] } },
  },
  JobCostSheetDto: {
    slice: 'FN6',
    fields: words(`amount budget budgetIncomplete chargeKind chargeNote confirmedAt costs
      credited customerName dispatchNo engineers entityId entries entriesCut expense expenseCategory
      expenseClaimId id incurredOn kind labour margin marginShareBp material name noRevenue orderId
      other projectId projectNo projects revenue reversal rollup segment soNo source sourceId state
      takenAt taxableValue totalCost type uncostedItems variance voucherDate voucherNo vouchers
      warranty warrantyClaimNo`),
    restricted: { cost: { keys: [...JOB_COST_FIGURES, 'amount', 'entries', 'vouchers'] } },
  },
  JobCostSummaryDto: {
    slice: 'FN6',
    fields:
      words(`budget budgetedMaterial budgetIncompleteJobs by costs creditedJobs entityId entityIds
      expense from groups jobs key labour margin marginShareBp material name noRevenueJobs other revenue to total totalCost
      variance warranty`),
    restricted: {
      cost: {
        keys: [...JOB_COST_FIGURES.filter((k) => k !== 'rollup'), 'budgetedMaterial', 'total'],
      },
    },
  },
  EmployeePageDto: {
    slice: 'HR1',
    fields:
      words(`active entityId id items joinedOn leftOn managerName name nextCursor office shiftName
      signsIn`),
  },
  EmployeeSheetDto: {
    slice: 'HR1',
    fields: words(`active approvedToDate archived balances canCancel canTakeBack createdAt days
      decidedAt decisionNote employee employeeId employeeName endTime entityId fromDate graceMinutes
      id isPaid joinedOn kind leaveRequestId leaveTypeId leaveTypeName leaveTypes leftOn lunchMinutes
      managerId managerName movementCount movements name note office phone phoneShown reason
      requestCount requests shift shiftId
      startTime state toDate userId weeklyOffDays withdrawReason withdrawnAt`),
  },
  HrChoicesDto: { slice: 'HR1', fields: words('id managers name people shifts') },
  LeaveScreenDto: {
    slice: 'HR1',
    fields: words(`approvedToDate balance balances canApprove canCancel canTakeBack count days
      decidedAt decisionNote employeeId employeeName entityId fromDate id leaveTypeId leaveTypeName
      leaveTypes left leftAfter name names note otherWaitingDays othersAway own requests state toDate toDecide
      withdrawReason withdrawnAt`),
  },
  LeaveDecisionDto: {
    slice: 'HR1',
    fields: words(`approvedToDate balance canApprove canCancel canDecide canTakeBack count days
      decidedAt decisionNote employeeId employeeName entityId fromDate id leaveTypeId leaveTypeName
      leftAfter mine names note otherWaitingDays othersAway state toDate withdrawReason
      withdrawnAt`),
  },
  // My work and people: leave before it is asked for, who is away, and the staff.
  DaysOffDto: { slice: 'HR1', fields: words('date days kind') },
  LeavePreviewDto: {
    slice: 'HR1',
    fields: words('balance days fromDate leftAfter overlaps state toDate waitingDays'),
  },
  LeaveAwayDto: {
    slice: 'HR1',
    fields: words('date days employeeId fromDate name people peopleCount toDate wholeCompany'),
  },
  StaffPageDto: {
    slice: 'HR1',
    fields: words(`any counts entityId here id joinedOn leave left leftOn manager managerName
      missing name nextCursor office rows shift shiftName signsIn today`),
  },
  PersonFiguresDto: {
    slice: 'HR1',
    fields: words(`absent attendance confirmed daysPresent earned halfDays holidays incentives late
      leaveDays missing month onLeave present released totals waiting waitingReview weeklyOff
      withdrawn workingDays`),
    restricted: { pay: { keys: ['incentives'] } },
  },
  LeaveWithdrawalDto: {
    slice: 'HR1',
    fields:
      words(`balanceAfter cancelledFrom cancelledTo daysAbsent daysKept daysReturned leaveToDate
      onSchedule sheetMonths`),
  },
  // `updatedAt` of a shift, a kind of leave, a holiday and an office: the settings pages alone read these
  // lists, and their forms send it back, so that nobody saves over another's change.
  ShiftListDto: {
    slice: 'HR1',
    fields: words(`archived endTime entityId graceMinutes id lunchMinutes name shifts startTime
      updatedAt weeklyOffDays`),
  },
  LeaveTypeListDto: {
    slice: 'HR1',
    fields: words('archived carriesForward daysPerYear entityId id leaveTypes name paid updatedAt'),
  },
  HolidayListDto: { slice: 'HR1', fields: words('date entityId holidays id name updatedAt') },
  ShiftPeopleDto: { slice: 'HR1', fields: words('people shiftId shifts withoutShift') },
  MyAttendanceMonthDto: {
    slice: 'HR2',
    fields:
      words(`absent atSite checkIns date dayOff days daysPresent distanceM elsewhere employeeId
      entityId firstInAt halfDays holidays id lastOutAt late leaveDays marks minutesWorked month
      needsReview occurredAt onLeave placeName presence present records review status today totals type
      waitingRegularisationId waitingReview weeklyOff withinGeofence workingDays`),
  },
  TeamAttendanceDayDto: {
    slice: 'HR2',
    fields: words(`atSite date employeeId firstInAt isSelf lastOutAt marks minutesWorked name
      nextCursor placeName presence rows status`),
  },
  TeamAttendanceMonthDto: {
    slice: 'HR2',
    fields: words(`absent daysPresent employeeId halfDays holidays isSelf late month name
      nextCursor onLeave present rows totals waitingReview weeklyOff`),
  },
  CheckInsToReviewDto: {
    slice: 'HR2',
    fields:
      words(`accuracyM atSite canDecide distanceM employeeId employeeName id nextCursor noJobSite
      occurredAt placeName rows selfieFileId type`),
  },
  // My work and people: the one queue to decide, one of it, and a company's day in numbers.
  AttendanceToDecidePageDto: {
    slice: 'HR2',
    fields:
      words(`accepted atSite cause checkInAt checkIns checkOutAt corrections counts day distanceM
      employeeId employeeName id kind nextCursor occurredAt placeName reason requestedAt rows
      type`),
  },
  AttendanceDecisionDto: {
    slice: 'HR2',
    fields:
      words(`accepted accuracyM after allowedM atSite before cause checkInAt checkOutAt day distanceM
      employeeId employeeName firstInAt id kind lastOutAt marks minutesWorked occurredAt placeName
      reason requestedAt selfieFileId status type`),
  },
  AttendanceDayCountsDto: { slice: 'HR2', fields: words('byPresence date people') },
  RegularisationListDto: {
    slice: 'HR2',
    fields: words(`askedByMe canDecide checkInAt checkOutAt decidedAt decisionNote employeeId
      employeeName entityId id nextCursor onDate reason requestedAt rows state`),
  },
  AttendanceSiteListDto: {
    slice: 'HR2',
    fields: words('archivedAt entityId id kind lat lng name radiusM sites updatedAt'),
  },
  IncentiveMonthsDto: { slice: 'HR3', fields: words('confirmed entityId month months') },
  IncentiveMonthPageDto: {
    slice: 'HR3',
    fields: words(`earned entityId id kind leftOn month name nextCursor released rows totals
      waiting withdrawn`),
    restricted: { pay: { keys: words('earned released totals waiting withdrawn') } },
  },
  // My work and people: a month in one line, its people or partners, and the caller's own.
  IncentiveMonthSummaryDto: {
    slice: 'HR3',
    fields: words(`amount before closed confirmed earned month onConfirm partner payees people
      person released totals waiting withdrawn`),
    restricted: { pay: { keys: words('amount earned payees people released totals') } },
  },
  IncentivePayeePageDto: {
    slice: 'HR3',
    fields: words(`count earned id leftOn month name nextCursor orders released rows settled totals
      waiting waitsFor withdrawn`),
    restricted: { pay: { keys: words('rows totals') } },
  },
  OwnIncentiveLinesDto: { slice: 'HR3', fields: ['any'] },
  IncentiveStatementDto: {
    slice: 'HR3',
    fields: words(`accrualId actual amount confirmed earned entityId id kind leftOn lines measure
      metric month name orderId orderNo outcome payee phone phoneLast4 rate releaseOn released
      settledByCreditNote slabPct state target totals waiting withdrawn`),
    restricted: {
      pay: {
        keys: words(`actual amount earned lines measure rate released slabPct target totals
          waiting withdrawn`),
      },
    },
  },
  IncentiveRuleListDto: {
    slice: 'HR3',
    fields: words(`archived effectiveFrom entityId fromPct id metric mode perUnit releaseOn roleKey
      rules slabs version`),
    restricted: { pay: { keys: words('fromPct perUnit slabs') } },
  },
  SalarySheetCheckDto: {
    slice: 'HR4',
    fields: words(`absentDays changed changedCount claimCount claimMonths claims counted
      currentVersion dayOffWorkedDays daysPresent employed employeeId entityId extraMinutes
      figures forOthers halfDays hasShift holidays incentiveAmount incentives joinedOn lateDays leaveAsked
      leaveAskedPeople leftOn lines month monthOver name nextCursor noShift noShiftPeople office
      paidLeaveDays payeesNotOnStaff peopleCount reimbursedAmount scheduledDays totals undecided
      undecidedDays undecidedPeople unpaidLeaveDays userId waiting waitingPeople
      waitingRegularisations warnings weeklyOffDays`),
    restricted: {
      pay: { keys: [...SHEET_FIGURES, 'claimMonths', 'claims', 'incentives', 'lines', 'totals'] },
    },
  },
  SalarySheetStaffDto: { slice: 'HR4', fields: words('employeeId from name people to userId') },
  SalarySheetMonthPageDto: {
    slice: 'HR4',
    fields: words(`current entityId fileStored id items madeAt madeByName month nextCursor
      peopleCount reason version`),
  },
  SalarySheetVersionsDto: {
    slice: 'HR4',
    fields: words(
      'entityId fileStored id madeAt madeByName month peopleCount reason version versions',
    ),
  },
  SalarySheetContentDto: {
    slice: 'HR4',
    fields: words(`absentDays approvedOn claimCount claimId claims dayOffWorkedDays daysPresent
      employed employeeId entityId extraMinutes fileStored halfDays hasShift holidays id
      incentiveAmount joinedOn lateDays leftOn lines madeAt madeByName month name office
      paidLeaveDays peopleCount reason reimbursedAmount runMonth scheduledDays sheet submittedOn
      total undecidedDays unpaidLeaveDays version weeklyOffDays`),
    restricted: { pay: { keys: [...SHEET_FIGURES, 'lines', 'claims'] } },
  },
  SalarySheetPageDto: {
    slice: 'HR4',
    fields: words(`absentDays claimCount dayOffWorkedDays daysPresent employed employeeId entityId
      extraMinutes fileStored halfDays hasShift holidays id incentiveAmount joinedOn lateDays leftOn
      lines madeAt madeByName month name nextCursor office paidLeaveDays peopleCount reason
      reimbursedAmount scheduledDays sheet undecidedDays unpaidLeaveDays version weeklyOffDays`),
    restricted: { pay: { keys: [...SHEET_FIGURES, 'lines'] } },
  },
};
