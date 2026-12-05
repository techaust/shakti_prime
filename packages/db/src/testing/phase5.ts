// G5's inventory of every Phase 5 object and the rule each is held to (docs/runs/phase5/
// g5-phase5-exit.md point 1): each table and view, each `app.` function a Phase 5 migration made
// or redefined, each event and file purpose. The three Phase 5 isolation sweeps read it, and a
// completeness guard fails on any object of the phase's stems that is not in it, so a later slice
// that adds one without a rule fails there. F4's tables (Phase 4) are listed only for the policies
// Phase 5 added to them (FN5's approvers, HR2's team readers); G4 sweeps the rest.
import {
  COST_PERMISSIONS,
  hasGrant,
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
  | 'FN1'
  | 'FN3'
  | 'FN4'
  | 'FN5'
  | 'FN6'
  | 'HR1'
  | 'HR2'
  | 'HR3'
  | 'HR4'
  | 'F4';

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
 * grants without the cost permissions, which no spoken answer reads.
 */
export function asVoiceSession(person: Principal, voiceSessionId: string): Principal {
  const costs: readonly string[] = COST_PERMISSIONS;
  return {
    ...person,
    kind: 'voice_session',
    voiceSessionId,
    permissions: person.permissions.filter((g) => !costs.includes(g.key)),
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
   * Why the sweep cannot show it answering those its rule names with the fixture's records (its
   * own check of the record refuses them with `42501` too).
   */
  reach?: string;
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
const INCENTIVE_WORKER = anyOf(grant('hr.incentives.process', 'all'), allOf(PERSON, INCENTIVE_MANAGE));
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
  'app.tally_require_admin()': { slice: 'TC2', kind: 'definer', pools: APP, callers: TALLY_ADMIN },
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
  'app.tally_voucher_tombstones_guard()': { slice: 'TC2', kind: 'trigger' },
  // ---- FN1 -----------------------------------------------------------------------------------
  'app.attach_proforma_pdf(smallint,uuid,uuid)': {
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
  'app.order_waiting_milestones(uuid)': {
    slice: 'FN1',
    kind: 'definer',
    pools: APP,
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
  'app.milestones_fall_due(uuid,uuid[],date)': {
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
  'app.recon_milestones_fall_due(uuid,jsonb)': {
    slice: 'TC3',
    kind: 'definer',
    pools: APP,
    callers: RECONCILER,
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
  'app.order_dispatch_payment_gate(uuid)': {
    slice: 'TC3',
    kind: 'definer',
    pools: BOTH,
    callers: anyOf(grant('inventory.dispatch.write', 'entity'), FINANCE_READ),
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
    reach: 'the fixture’s claim is submitted, and only an approved claim is costed (42501)',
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
  'app.attendance_selfies_due(text,timestamp with time zone,integer)': {
    slice: 'F4',
    kind: 'definer',
    pools: APP,
    callers: FILES,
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
    caller: 'whether an employee record is the caller’s own: a helper of the leave policies, which read the row’s company first',
  },
  'app.hr_own_manager_name(uuid)': {
    slice: 'HR1',
    kind: 'definer',
    pools: BOTH,
    callers: CONTEXT,
    with: { p_employee: 'managedEmployee' },
  },
  'app.leave_requests_guard()': { slice: 'HR1', kind: 'trigger', public: TRIGGER_ONLY },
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
    callers: allOf(
      STAFF,
      anyOf(grant('sales.targets.write', 'entity'), grant('sales.targets.write', 'team')),
    ),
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
    of: 'S2 (0117): the guard and the outstanding entered by hand',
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
      "app.has_perm('sales.targets.write:team')",
      "raise exception 'progress is answered for yourself, or for your team to a team lead'",
    ],
  },
  'app.target_actuals_figures(smallint,timestamp with time zone,timestamp with time zone,uuid[])':
    {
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
  /** The managed person's submitted claim. */
  claim: matrixId(1, 0xc8),
  sale: matrixId(1, 0xc1),
  snapshot: matrixId(1, 0xc4),
  /** The sale's link to the lead's order. */
  link: matrixId(1, 0xd0),
  /** The second person's accrual. */
  accrual: matrixId(1, 0xf5),
  sheet: matrixId(1, 0xf8),
} as const;
export type Phase5RecordKey = keyof typeof PHASE5_RECORDS;
/** The fixture owner's team in company `e`. */
export const ownerTeamOf = (e: number): string => matrixId(e, 0x01);
/** The fixture's Tally company name in company `e`. */
export const tallyCompanyOf = (e: number): string => `MX Tally ${e.toString()}`;

// ---- findings that wait for a decision ---------------------------------------------------------

/**
 * Holes the sweep found whose fix would change what a role sees by design (point 5): each waits
 * for the lead's or the owner's decision and is reported, not fixed. The sweep holds every other
 * principal and table to the rule, and a test fails once one of these no longer holds, so the
 * entry is taken out with its fix.
 */
export const PHASE5_PENDING_FINDINGS = {
  /**
   * A voice session reads the pay tables its person reads (`voiceSessionPrincipal()` drops only
   * the cost grants, and HR3's and HR4's policies do not ask for a person), where point 2 holds
   * that no voice session reads a pay row.
   */
  voicePay: {
    tables: [
      'incentive_rules',
      'incentive_rule_slabs',
      'incentive_accruals',
      'salary_sheets',
      'salary_sheet_lines',
      'salary_sheet_runs',
    ],
  },
} as const;

// ---- events and file purposes ------------------------------------------------------------------

/**
 * Every event of the catalogue Phase 5 added, with the payload fields that carry money (point 4's
 * events: only a payment's amount, `finance.read` data, where the schema already holds it).
 */
export const PHASE5_EVENTS: Readonly<Record<string, { slice: Phase5Slice; money?: string[] }>> = {
  'hr.leave.approved': { slice: 'HR1' },
  'finance.proforma.issued': { slice: 'FN1' },
  'finance.proforma.cancelled': { slice: 'FN1' },
  'finance.milestones.planned': { slice: 'FN1' },
  'finance.milestones.plan_failed': { slice: 'FN1' },
  'finance.milestone.waived': { slice: 'FN1' },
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
export const PHASE5_FILE_PURPOSES: Readonly<Record<string, { slice: Phase5Slice; read: SweepRule }>> =
  {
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
