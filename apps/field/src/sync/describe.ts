import { SITE_EDIT_FIELDS } from '@shakti/contracts';
import { moneyText, rupees, sumOf } from '../capture/capture';
import { t, type MessageKey } from '../i18n';
import type { OutboxStatus } from './models';

/** One field of a change, theirs beside the office's. */
export interface ConflictRow {
  field: string;
  label: MessageKey;
  mine: Shown;
  office: Shown;
  /** The office kept its own: the person chooses. The change's other fields were made. */
  asked: boolean;
  /** When the person changed it, and when someone else did after them, and who, where known. */
  mineAt?: string | undefined;
  officeAt?: string | undefined;
  officeBy?: string | undefined;
}

/**
 * What the Conflicts screen shows of a command waiting for the person (ADR 0012: both versions and
 * their choice): what they did, why it was not made as sent, and, field by field, theirs beside
 * the office's. Values are the catalogue's words or the person's own entries, never a code.
 */
export interface ConflictView {
  title: MessageKey;
  why: MessageKey;
  rows: ConflictRow[];
  /** An edit whose fields someone changed later: the person may send theirs again. */
  canSendAgain: boolean;
  /** A step both marked done: when the person did, and who did first, and when. */
  alreadyDone?: { by: string | undefined; at: string | undefined };
  /** The step whose checklist the person can put right, where that is what stopped the change. */
  checklistStep?: string;
}

/** A value as the screen shows it: the person's or the office's text, or a catalogue word. */
export type Shown = { text: string } | { key: MessageKey };

const COMMAND_TITLES: Readonly<Record<string, MessageKey>> = {
  'projects.milestone.complete': 'conflicts.commands.completeStep',
  'crm.site.upsert': 'conflicts.commands.editSite',
  // F3 field jobs in the app.
  'projects.survey.save': 'conflicts.commands.saveSurvey',
  'projects.survey.submit': 'conflicts.commands.submitSurvey',
  'projects.survey.photo.add': 'conflicts.commands.addSurveyPhoto',
  'projects.survey.photo.remove': 'conflicts.commands.removeSurveyPhoto',
  'projects.qc.submit': 'conflicts.commands.submitChecklist',
  'inventory.dispatch.arrive': 'conflicts.commands.arrive',
  'projects.handover.sign': 'conflicts.commands.sign',
  'projects.slot.done': 'conflicts.commands.visitDone',
  // F4 attendance and expense capture; a check-in's own words are `checkInTitle`'s.
  'finance.expense.claim.create': 'conflicts.commands.saveClaim',
  'finance.expense.claim.update': 'conflicts.commands.saveClaim',
  'finance.expense.claim.submit': 'conflicts.commands.sendClaim',
};

/** What a command did, in the catalogue's words. */
export const commandTitle = (name: string, input: Record<string, unknown>): MessageKey =>
  name === 'hr.attendance.check_in'
    ? checkInTitle(input)
    : (COMMAND_TITLES[name] ?? 'conflicts.commands.other');

/** A check-in says whether the person came or left. */
function checkInTitle(input: Record<string, unknown>): MessageKey {
  return input.type === 'office_out' || input.type === 'site_out'
    ? 'conflicts.commands.checkOut'
    : 'conflicts.commands.checkIn';
}

const REASONS: Readonly<Record<string, MessageKey>> = {
  state_changed: 'conflicts.reasons.state_changed',
  field_newer_on_server: 'conflicts.reasons.field_newer_on_server',
  record_removed: 'conflicts.reasons.record_removed',
  stock_short: 'conflicts.reasons.stock_short',
};

const REFUSALS: Readonly<Record<string, MessageKey>> = {
  expense_day_to_come: 'conflicts.refused.expense_day_to_come',
  forbidden: 'conflicts.refused.forbidden',
  not_found: 'conflicts.refused.not_found',
  validation_failed: 'conflicts.refused.validation_failed',
  database_rejected: 'conflicts.refused.validation_failed',
  conflict: 'conflicts.refused.conflict',
  sync_command_unknown: 'conflicts.refused.sync_command_unknown',
  site_edit_no_fields: 'conflicts.refused.site_edit_no_fields',
  // The job, the step, the visit or the site itself, no longer the person's.
  project_missing: 'conflicts.reasons.record_removed',
  milestone_missing: 'conflicts.reasons.record_removed',
  slot_missing: 'conflicts.reasons.record_removed',
  site_missing: 'conflicts.reasons.record_removed',
  // The phone's own id for it is another record's.
  record_id_taken: 'conflicts.refused.record_id_taken',
  documents_missing: 'conflicts.refused.documents_missing',
  qc_not_signed_off: 'conflicts.refused.qc_not_signed_off',
  // F4: the phone no longer has the photo the change names.
  photo_missing: 'conflicts.refused.photo_missing',
  // The office dropped a photo that waited too long for this change.
  file_unused: 'conflicts.refused.file_unused',
  // F3: a survey, its photos, the signature, an arrival, a checklist and a visit refused.
  survey_incomplete: 'conflicts.refused.survey_incomplete',
  survey_edit_no_fields: 'conflicts.refused.survey_edit_no_fields',
  survey_kind_mismatch: 'conflicts.refused.survey_kind_mismatch',
  survey_project_not_active: 'conflicts.refused.survey_project_not_active',
  survey_missing: 'conflicts.refused.survey_missing',
  survey_photo_file: 'conflicts.refused.survey_photo_file',
  survey_photo_requirement: 'conflicts.refused.survey_photo_requirement',
  survey_photo_missing: 'conflicts.refused.survey_photo_missing',
  signature_file: 'conflicts.refused.signature_file',
  signature_no_handover_step: 'conflicts.refused.signature_no_handover_step',
  signature_project_not_active: 'conflicts.refused.signature_project_not_active',
  dispatch_missing: 'conflicts.refused.dispatch_missing',
  dispatch_arrive_delivery_only: 'conflicts.refused.dispatch_arrive_delivery_only',
  arrival_photo_missing: 'conflicts.refused.arrival_photo_missing',
  qc_checklist_changed: 'conflicts.refused.qc_checklist_changed',
  qc_answers_missing: 'conflicts.refused.qc_answers_missing',
  qc_photo_missing: 'conflicts.refused.qc_photo_missing',
  qc_photo_repeated: 'conflicts.refused.qc_photo_repeated',
  qc_already_submitted: 'conflicts.refused.qc_already_submitted',
  qc_step_closed: 'conflicts.refused.qc_step_closed',
  qc_project_not_active: 'conflicts.refused.qc_project_not_active',
  qc_no_checklist: 'conflicts.refused.qc_no_checklist',
  slot_not_started: 'conflicts.refused.slot_not_started',
  slot_ended_with_project: 'conflicts.refused.slot_ended_with_project',
  // F4: a check-in or a claim refused.
  own_employee_missing: 'conflicts.refused.own_employee_missing',
  attendance_visit_missing: 'conflicts.refused.attendance_visit_missing',
  attendance_not_checked_in: 'conflicts.refused.attendance_not_checked_in',
  attendance_selfie_missing: 'conflicts.refused.attendance_selfie_missing',
  attendance_selfie_used: 'conflicts.refused.attendance_selfie_used',
  expense_receipt_missing: 'conflicts.refused.expense_receipt_missing',
  expense_project_missing: 'conflicts.refused.expense_project_missing',
  expense_receipt_used: 'conflicts.refused.expense_receipt_used',
  expense_receipts_missing: 'conflicts.refused.expense_receipts_missing',
  expense_claim_missing: 'conflicts.refused.expense_claim_missing',
  expense_claim_not_draft: 'conflicts.refused.expense_claim_not_draft',
  expense_claim_lines_differ: 'conflicts.refused.expense_claim_lines_differ',
  changed_since_read: 'conflicts.refused.changed_since_read',
};

/** What a claim's refusal says in the claim's own words: it opens again, to be put right there. */
const CLAIM_REFUSALS: Readonly<Record<string, MessageKey>> = {
  record_id_taken: 'conflicts.refused.expense_id_taken',
  validation_failed: 'conflicts.refused.expense_details',
  database_rejected: 'conflicts.refused.expense_details',
  photo_missing: 'conflicts.refused.expense_photo_missing',
  file_unused: 'conflicts.refused.expense_photo_missing',
};
/** A claim's conflicts: one moved on is one sent for approval. */
const CLAIM_CONFLICTS: Readonly<Record<string, MessageKey>> = {
  field_newer_on_server: 'conflicts.reasons.claim_changed',
  state_changed: 'conflicts.refused.expense_claim_not_draft',
};
/** A change refused to a claim the office has. */
const CLAIM_CHANGE_REFUSALS: Readonly<Record<string, MessageKey>> = {
  expense_receipt_missing: 'conflicts.refused.expense_change_receipt_missing',
  expense_project_missing: 'conflicts.refused.expense_change_project_missing',
};

const STATES: Readonly<Record<string, MessageKey>> = {
  open: 'conflicts.states.open',
  done: 'conflicts.states.done',
  skipped: 'conflicts.states.skipped',
};

const SITE_TYPES: Readonly<Record<string, MessageKey>> = {
  borewell: 'conflicts.siteTypes.borewell',
  rooftop: 'conflicts.siteTypes.rooftop',
  factory: 'conflicts.siteTypes.factory',
};

const NOT_FILLED: Shown = { key: 'conflicts.notFilled' };
const GONE: Shown = { key: 'conflicts.gone' };
/** The office's value of a field the phone does not keep (the address line). */
const NOT_ON_PHONE: Shown = { key: 'conflicts.notOnPhone' };

function shownText(value: unknown): Shown {
  if (typeof value === 'number') return { text: String(value) };
  return typeof value === 'string' && value !== '' ? { text: value } : NOT_FILLED;
}

function point(lat: unknown, lng: unknown): Shown {
  return typeof lat === 'number' && typeof lng === 'number'
    ? { text: `${lat.toFixed(6)}, ${lng.toFixed(6)}` }
    : NOT_FILLED;
}

function siteField(field: string, values: Record<string, unknown>, fromInput: boolean): Shown {
  if (field === 'address' && !fromInput) return NOT_ON_PHONE;
  if (field === 'location') {
    if (!fromInput) return point(values.lat, values.lng);
    const loc = values.location as { lat?: unknown; lng?: unknown } | null | undefined;
    return loc === null || loc === undefined ? NOT_FILLED : point(loc.lat, loc.lng);
  }
  if (field === 'type') {
    const key = SITE_TYPES[String(values.type)];
    return key === undefined ? NOT_FILLED : { key };
  }
  return shownText(values[field]);
}

/**
 * The fields of a site edit to show: those the office kept as it has them first (`kept`, the
 * address included), then the others the person changed (`editedAt`, or every field the edit sets
 * when it names none).
 */
function siteFieldsShown(
  input: Record<string, unknown>,
  kept: readonly string[],
): (typeof SITE_EDIT_FIELDS)[number][] {
  const named = input.editedAt;
  const edited = SITE_EDIT_FIELDS.filter((field) =>
    typeof named === 'object' && named !== null
      ? field in named && input[field] !== undefined
      : input[field] !== undefined,
  );
  const first = SITE_EDIT_FIELDS.filter((field) => kept.includes(field));
  return [...first, ...edited.filter((field) => !first.includes(field))];
}

/** F3: a survey's fields as the Conflicts screen names them, and the words of its choices. */
const SURVEY_FIELDS = [
  'pumpType',
  'drive',
  'pipeMaterial',
  'staticLevelM',
  'drawdownM',
  'deliveryHeightM',
  'pipeLengthM',
  'pipeInnerDiameterMm',
  'flowLph',
  'monthlyUnitsKwh',
  'roofAreaSqm',
  'sanctionedLoadKw',
  'remarks',
] as const;
const SURVEY_CHOICES: Readonly<Record<string, readonly string[]>> = {
  pumpType: ['submersible', 'surface'],
  drive: ['grid', 'solar'],
  pipeMaterial: ['hdpe', 'gi'],
};

function surveyValue(field: string, value: unknown): Shown {
  if (typeof value === 'string' && SURVEY_CHOICES[field]?.includes(value) === true) {
    return { key: `survey.choices.${field}.${value}` as MessageKey };
  }
  return shownText(value);
}

/** The survey's fields to show: those the office kept first, then the others the person changed. */
function surveyRows(
  input: Record<string, unknown>,
  server: Record<string, unknown> | null,
  kept: readonly string[],
): ConflictRow[] {
  const named = input.editedAt;
  const mine = (input.answers ?? {}) as Record<string, unknown>;
  const office = (server?.answers ?? {}) as Record<string, unknown>;
  const edited = SURVEY_FIELDS.filter((field) =>
    typeof named === 'object' && named !== null ? field in named : mine[field] !== undefined,
  );
  const first = SURVEY_FIELDS.filter((field) => kept.includes(field));
  const at = (server?.answeredAt ?? {}) as Record<string, string | undefined>;
  const by = (server?.answeredBy ?? {}) as Record<string, string | undefined>;
  return [...first, ...edited.filter((field) => !first.includes(field))].map((field) => ({
    field,
    label: `conflicts.fields.${field}` as MessageKey,
    mine: surveyValue(field, mine[field]),
    office: server === null ? GONE : surveyValue(field, office[field]),
    asked: kept.length === 0 || first.includes(field),
    mineAt: editedAt(input, field),
    officeAt: at[field],
    officeBy: by[field],
  }));
}

/** A claim in a line: its total, and each spend by what was paid for and its amount. */
function claimWords(claim: Record<string, unknown>): Shown {
  const lines = (claim.lines ?? []) as { description: string; amount: string }[];
  if (lines.length === 0) return { key: 'conflicts.noSpends' };
  const amounts = lines.map(({ amount }) => moneyText(amount) ?? '0.00');
  return {
    text: t('conflicts.claimWords', {
      total: rupees(sumOf(amounts)),
      spends: lines
        .map(({ description }, i) =>
          t('conflicts.spendWords', { what: description, amount: rupees(amounts[i] ?? '0.00') }),
        )
        .join(', '),
    }),
  };
}

/** When the person changed a field, as the edit dates it. */
const editedAt = (input: Record<string, unknown>, field: string): string | undefined =>
  (input.editedAt as Record<string, string | undefined> | undefined)?.[field];

export function describeConflict(item: {
  name: string;
  status: OutboxStatus;
  reason: string | null;
  input: Record<string, unknown>;
  server: Record<string, unknown> | null;
  /** The fields the office kept as it has them (`field_newer_on_server`). */
  kept?: readonly string[];
}): ConflictView {
  // A step someone else finished first is as the person wanted it: there is nothing to compare.
  const alreadyDone =
    item.status === 'conflict' &&
    item.name === 'projects.milestone.complete' &&
    item.server?.state === 'done';
  const ofClaim = item.name.startsWith('finance.expense.claim.');
  const reason = item.reason ?? '';
  const why = alreadyDone
    ? 'conflicts.reasons.step_already_done'
    : ((item.status === 'conflict'
        ? ((ofClaim ? CLAIM_CONFLICTS[reason] : undefined) ?? REASONS[reason])
        : ((item.name === 'finance.expense.claim.update'
            ? CLAIM_CHANGE_REFUSALS[reason]
            : undefined) ??
          (ofClaim ? CLAIM_REFUSALS[reason] : undefined) ??
          REFUSALS[reason])) ?? 'conflicts.refused.other');
  const rows: ConflictRow[] = [];
  const server = item.server;
  if (item.status === 'conflict' && item.name === 'projects.milestone.complete' && !alreadyDone) {
    const state = server === null ? undefined : STATES[String(server.state)];
    rows.push({
      field: 'step',
      asked: false,
      label: 'conflicts.fields.step',
      mine: { key: 'conflicts.states.done' },
      office: server === null ? GONE : state === undefined ? NOT_FILLED : { key: state },
    });
  }
  if (item.status === 'conflict' && item.name === 'crm.site.upsert') {
    const kept: readonly string[] = item.kept ?? [];
    for (const field of siteFieldsShown(item.input, kept)) {
      rows.push({
        field,
        label: `conflicts.fields.${field}`,
        mine: siteField(field, item.input, true),
        office: server === null ? GONE : siteField(field, server, false),
        asked: kept.length === 0 || kept.includes(field),
        mineAt: editedAt(item.input, field),
      });
    }
  }
  if (item.status === 'conflict' && item.name === 'projects.survey.save') {
    rows.push(...surveyRows(item.input, server, item.kept ?? []));
  }
  const claim = item.status === 'conflict' && item.reason === 'field_newer_on_server';
  if (claim && ofClaim) {
    rows.push({
      field: 'lines',
      label: 'conflicts.fields.claim',
      mine: claimWords(item.input),
      office: server === null ? GONE : claimWords(server),
      asked: true,
    });
  }
  const step = item.input.milestoneKey;
  return {
    title: commandTitle(item.name, item.input),
    why,
    rows,
    canSendAgain: item.status === 'conflict' && item.reason === 'field_newer_on_server',
    ...(alreadyDone
      ? { alreadyDone: { by: textOf(server?.doneByName), at: textOf(server?.doneAt) } }
      : {}),
    ...(item.status === 'rejected' &&
    CHECKLIST_REFUSALS.has(item.reason ?? '') &&
    typeof step === 'string'
      ? { checklistStep: step }
      : {}),
  };
}

const textOf = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

/** What the person puts right in the step's checklist itself. */
const CHECKLIST_REFUSALS: ReadonlySet<string> = new Set([
  'qc_not_signed_off',
  'qc_checklist_changed',
  'qc_answers_missing',
  'qc_photo_missing',
  'qc_photo_repeated',
]);
