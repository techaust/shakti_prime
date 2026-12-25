import type { ErrorCode } from '../errors';
import type { StockRefusal } from '../inventory/enums';
import type { ReservationRefusal } from '../inventory/reservations';

/**
 * The refusals of the commands the field app pushes (docs/03-roadmap-appendix/phase4.md §7.4, ADR
 * 0012), and how a push answers each: the one list that the office's push answers by, that the
 * phone has its sentences for, and that the office of the app's own tests refuses by, so that none
 * of the three can go its own way.
 */

/**
 * How a push reads a command that failed as a change of the record behind the person's back:
 * - `state`: transitions are the server's; a move the record's state no longer allows is
 *   `state_changed`.
 * - `fields`: an edit merges field by field; a field someone else changed later is
 *   `field_newer_on_server`, and an edit the record's state no longer allows (a survey submitted
 *   since) is `state_changed`.
 * - `stock`: a movement the stock cannot cover is `stock_short`.
 * - `none`: the collection takes no command (reference data).
 */
export type SyncConflictRule = 'state' | 'fields' | 'stock' | 'none';

export const SYNC_CONFLICT_REASONS = [
  'state_changed',
  'field_newer_on_server',
  'record_removed',
  'stock_short',
] as const;
export type SyncConflictReason = (typeof SYNC_CONFLICT_REASONS)[number];

interface Refusal {
  code: ErrorCode;
  /**
   * It names something the person can put right, or what the phone's record would not show, rather
   * than its record moving on: it is always answered with its reason, never as `state_changed`, nor
   * as `record_removed` of a record that the refusal itself kept from being made.
   */
  own?: true;
  /**
   * The command replaces this field of its record whole, or sends it as it stands, and the office's
   * is no longer the one the person began from: while the record is a draft it is answered
   * `field_newer_on_server` with the record as it stands, so the phone shows the two side by side.
   */
  replaces?: string;
}
const own = (code: ErrorCode): Refusal => ({ code, own: true });
const plain = (code: ErrorCode): Refusal => ({ code });

/** Any of a job's commands, once the person is off it or it is gone. */
const JOB = { project_missing: plain('not_found') };
/** A check-in or a claim of someone who is not on the company's staff list. */
const STAFF = { own_employee_missing: own('forbidden') };
/** An id made on the phone that another record already has: never "not now", which is sent again. */
const TAKEN = { record_id_taken: own('conflict') };
/** A photo that the office cleared a moment before the record that names it came. */
const PHOTO = { file_unused: own('validation_failed') };
const CLAIM_SPENDS = {
  expense_day_to_come: own('validation_failed'),
  expense_receipt_missing: own('not_found'),
  expense_receipt_used: own('conflict'),
  expense_project_missing: own('not_found'),
};
/** A claim's spends are changed whole, while it is a draft. */
const OTHER_SPENDS: Refusal = { code: 'conflict', replaces: 'lines' };
/** On hold or closed since. */
const SURVEY = {
  survey_project_not_active: own('conflict'),
  survey_transition_not_allowed: plain('conflict'),
};

export const SYNC_REFUSALS = {
  'hr.attendance.check_in': {
    rule: 'state',
    reasons: {
      ...STAFF,
      ...TAKEN,
      ...PHOTO,
      attendance_selfie_missing: own('not_found'),
      attendance_selfie_used: own('conflict'),
      attendance_visit_missing: own('not_found'),
      attendance_not_checked_in: own('not_found'),
    },
  },
  'finance.expense.claim.create': {
    rule: 'state',
    reasons: {
      ...STAFF,
      ...TAKEN,
      ...PHOTO,
      ...CLAIM_SPENDS,
      expense_claim_lines_differ: OTHER_SPENDS,
    },
  },
  'finance.expense.claim.update': {
    rule: 'state',
    reasons: {
      ...STAFF,
      ...TAKEN,
      ...PHOTO,
      ...CLAIM_SPENDS,
      expense_claim_missing: own('not_found'),
      expense_claim_not_draft: plain('conflict'),
      changed_since_read: OTHER_SPENDS,
    },
  },
  'finance.expense.claim.submit': {
    rule: 'state',
    reasons: {
      ...STAFF,
      expense_claim_missing: own('not_found'),
      expense_receipts_missing: own('validation_failed'),
      expense_claim_transition_not_allowed: plain('conflict'),
      changed_since_read: OTHER_SPENDS,
    },
  },
  'projects.milestone.complete': {
    rule: 'state',
    reasons: {
      ...JOB,
      milestone_missing: plain('not_found'),
      milestone_out_of_order: plain('conflict'),
      milestone_already_done: plain('conflict'),
      project_subsidy_flow: plain('conflict'),
      documents_missing: plain('validation_failed'),
      qc_not_signed_off: plain('validation_failed'),
    },
  },
  'projects.handover.sign': {
    rule: 'state',
    reasons: {
      ...JOB,
      ...PHOTO,
      signature_file: own('validation_failed'),
      signature_no_handover_step: own('conflict'),
      signature_project_not_active: own('conflict'),
      ...TAKEN,
    },
  },
  'projects.slot.done': {
    rule: 'state',
    reasons: {
      slot_missing: plain('not_found'),
      slot_not_started: own('conflict'),
      slot_ended_with_project: own('conflict'),
      schedule_slot_transition_not_allowed: plain('conflict'),
    },
  },
  'projects.qc.submit': {
    rule: 'state',
    reasons: {
      ...JOB,
      ...PHOTO,
      milestone_missing: plain('not_found'),
      qc_project_not_active: own('conflict'),
      qc_step_closed: own('conflict'),
      qc_no_checklist: own('conflict'),
      qc_checklist_changed: own('conflict'),
      qc_already_submitted: own('conflict'),
      qc_answers_missing: own('validation_failed'),
      qc_photo_missing: own('validation_failed'),
      qc_photo_repeated: own('validation_failed'),
    },
  },
  'projects.survey.save': {
    rule: 'fields',
    reasons: {
      ...JOB,
      ...SURVEY,
      survey_kind_mismatch: own('validation_failed'),
      survey_edit_no_fields: own('validation_failed'),
    },
  },
  'projects.survey.submit': {
    rule: 'state',
    reasons: {
      ...JOB,
      ...SURVEY,
      survey_missing: own('not_found'),
      survey_incomplete: own('validation_failed'),
    },
  },
  'projects.survey.photo.add': {
    rule: 'state',
    reasons: {
      ...JOB,
      ...SURVEY,
      ...PHOTO,
      survey_missing: own('not_found'),
      survey_photo_file: own('validation_failed'),
      survey_photo_requirement: own('validation_failed'),
      ...TAKEN,
    },
  },
  'projects.survey.photo.remove': {
    rule: 'state',
    reasons: {
      ...JOB,
      ...SURVEY,
      survey_missing: own('not_found'),
      survey_photo_missing: own('not_found'),
    },
  },
  'inventory.dispatch.arrive': {
    rule: 'state',
    reasons: {
      ...PHOTO,
      dispatch_missing: plain('not_found'),
      dispatch_arrive_delivery_only: own('validation_failed'),
      dispatch_transition_not_allowed: plain('conflict'),
      arrival_photo_missing: own('validation_failed'),
    },
  },
  'crm.site.upsert': {
    rule: 'fields',
    reasons: {
      site_missing: plain('not_found'),
      site_edit_no_fields: own('validation_failed'),
    },
  },
} as const satisfies Record<
  string,
  { rule: SyncConflictRule; reasons: Readonly<Record<string, Refusal>> }
>;

export type SyncCommandName = keyof typeof SYNC_REFUSALS;
export type SyncRefusalReason<N extends SyncCommandName> =
  keyof (typeof SYNC_REFUSALS)[N]['reasons'] & string;

export const isSyncCommandName = (name: string): name is SyncCommandName => name in SYNC_REFUSALS;

/** A refusal of a command by its name and reason, as the office gives it. */
export const syncRefusal = (name: SyncCommandName, reason: string): Refusal | undefined =>
  (SYNC_REFUSALS[name].reasons as Readonly<Record<string, Refusal | undefined>>)[reason];

/**
 * Reasons that say the call may succeed when sent again unchanged, not that the record moved on:
 * the app keeps such a command waiting and sends it with the next sync.
 */
export const RETRY_LATER_REASONS = ['concurrent_change'] as const;

/** Codes that say the same: the server or a service it needs could not answer just then. */
export const RETRY_LATER_CODES: readonly ErrorCode[] = [
  'internal',
  'integration_unavailable',
  'rate_limited',
];

/** Why a command failed, in the office's code and reason; `internal` for a fault of the office. */
export interface SyncFailure {
  code: ErrorCode;
  reason?: string | undefined;
}

export const isSyncRetryLater = ({ code, reason }: SyncFailure): boolean =>
  RETRY_LATER_CODES.includes(code) ||
  (RETRY_LATER_REASONS as readonly string[]).includes(reason ?? '');

/**
 * `state_changed`: the server refused the move as the record stands now, a step already done or
 * out of order, a project on hold. The record's machine answers `conflict` for those; a retry
 * reason or a reused key is not a change of state.
 */
export const isSyncStateChanged = ({ code, reason }: SyncFailure): boolean =>
  code === 'conflict' &&
  reason !== 'idempotency_mismatch' &&
  !(RETRY_LATER_REASONS as readonly string[]).includes(reason ?? '');

/**
 * The reasons a stock movement is refused for want of stock: the ledger's own, and a reservation's
 * (H2's `reservation_stock_short`), each checked against the refusals named with them.
 */
export const STOCK_SHORT_REASONS = [
  'stock_insufficient',
  'reservation_stock_short',
] as const satisfies readonly (StockRefusal | ReservationRefusal)[];

export const isSyncStockShort = ({ reason }: SyncFailure): boolean =>
  (STOCK_SHORT_REASONS as readonly string[]).includes(reason ?? '');

/**
 * `record_removed`: the command could not find its record, and the person no longer reads it:
 * removed, or taken off the project. A record still there with something else missing is a
 * rejection the person can act on, not a removal.
 */
export const isSyncRecordRemoved = ({ code }: SyncFailure, recordStillReadable: boolean): boolean =>
  code === 'not_found' && !recordStillReadable;

/** How a push answers a command that failed. */
export type SyncFailureAnswer =
  | { status: 'conflict'; reason: SyncConflictReason; fields?: readonly string[] }
  | { status: 'rejected'; code: ErrorCode; reason?: string };

/** What a command's refusals are read by: its rule, and the reasons that are its own. */
export interface SyncAnswerRule {
  rule: SyncConflictRule;
  own: readonly string[];
  /** The field a command replaces whole, by the reasons it is refused for another there. */
  replaces?: ReadonlyMap<string, string>;
}

export function syncAnswerRule(name: SyncCommandName): SyncAnswerRule {
  const { rule, reasons } = SYNC_REFUSALS[name];
  const listed: [string, Refusal][] = Object.entries(reasons);
  return {
    rule,
    own: listed.filter(([, refusal]) => refusal.own).map(([reason]) => reason),
    replaces: new Map(
      listed.flatMap(([reason, { replaces }]): [string, string][] =>
        replaces === undefined ? [] : [[reason, replaces]],
      ),
    ),
  };
}

/** The office's record of a command as the person holds it now, or null when they hold none. */
export type SyncServerRecord = Readonly<Record<string, unknown>> | null;

/**
 * The answer to a command that failed: another version of a draft it replaces, to choose between; a
 * refusal of its own with its reason, whatever is left of its record; then a removed record; then the
 * rule's conflict; else a rejection with the code and the reason.
 */
export function answerSyncFailure(
  failure: SyncFailure,
  { rule, own, replaces }: SyncAnswerRule,
  server: SyncServerRecord,
): SyncFailureAnswer {
  const { code, reason } = failure;
  const field = replaces?.get(reason ?? '');
  if (field !== undefined && server?.state === 'draft') {
    return { status: 'conflict', reason: 'field_newer_on_server', fields: [field] };
  }
  if (!own.includes(reason ?? '')) {
    if (isSyncRecordRemoved(failure, server !== null)) {
      return { status: 'conflict', reason: 'record_removed' };
    }
    if ((rule === 'state' || rule === 'fields') && isSyncStateChanged(failure)) {
      return { status: 'conflict', reason: 'state_changed' };
    }
  }
  if (rule === 'stock' && isSyncStockShort(failure)) {
    return { status: 'conflict', reason: 'stock_short' };
  }
  return {
    status: 'rejected',
    code,
    ...(reason !== undefined && /^[a-z_]+$/.test(reason) ? { reason } : {}),
  };
}
