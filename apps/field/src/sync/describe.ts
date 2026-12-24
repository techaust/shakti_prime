import { SITE_EDIT_FIELDS } from '@shakti/contracts';
import type { MessageKey } from '../i18n';

/**
 * What the Conflicts screen shows of a command waiting for the person (ADR 0012: both versions and
 * their choice): what they did, why it was not made as sent, and, field by field, theirs beside
 * the office's. Values are the catalogue's words or the person's own entries, never a code.
 */
export interface ConflictView {
  title: MessageKey;
  why: MessageKey;
  rows: { label: MessageKey; mine: Shown; office: Shown }[];
  /** An edit whose fields someone changed later: the person may send theirs again. */
  canSendAgain: boolean;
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
  forbidden: 'conflicts.refused.forbidden',
  not_found: 'conflicts.refused.not_found',
  validation_failed: 'conflicts.refused.validation_failed',
  conflict: 'conflicts.refused.conflict',
  sync_command_unknown: 'conflicts.refused.sync_command_unknown',
  site_edit_no_fields: 'conflicts.refused.site_edit_no_fields',
  documents_missing: 'conflicts.refused.documents_missing',
  // F4: the phone no longer has the photo the change names.
  photo_missing: 'conflicts.refused.photo_missing',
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
  qc_already_submitted: 'conflicts.refused.qc_already_submitted',
  qc_step_closed: 'conflicts.refused.qc_step_closed',
  qc_project_not_active: 'conflicts.refused.qc_project_not_active',
  qc_no_checklist: 'conflicts.refused.qc_no_checklist',
  slot_not_started: 'conflicts.refused.slot_not_started',
  // F4: a check-in or a claim refused.
  own_employee_missing: 'conflicts.refused.own_employee_missing',
  attendance_visit_missing: 'conflicts.refused.attendance_visit_missing',
  attendance_selfie_missing: 'conflicts.refused.attendance_selfie_missing',
  expense_receipt_missing: 'conflicts.refused.expense_receipt_missing',
  expense_project_missing: 'conflicts.refused.expense_project_missing',
};

/** A change refused to a claim the office has: the claim is still in My expenses, to open again. */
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
): ConflictView['rows'] {
  const named = input.editedAt;
  const mine = (input.answers ?? {}) as Record<string, unknown>;
  const office = (server?.answers ?? {}) as Record<string, unknown>;
  const edited = SURVEY_FIELDS.filter((field) =>
    typeof named === 'object' && named !== null ? field in named : mine[field] !== undefined,
  );
  const first = SURVEY_FIELDS.filter((field) => kept.includes(field));
  return [...first, ...edited.filter((field) => !first.includes(field))].map((field) => ({
    label: `conflicts.fields.${field}` as MessageKey,
    mine: surveyValue(field, mine[field]),
    office: server === null ? GONE : surveyValue(field, office[field]),
  }));
}

export function describeConflict(item: {
  name: string;
  status: 'pending' | 'conflict' | 'rejected';
  reason: string | null;
  input: Record<string, unknown>;
  server: Record<string, unknown> | null;
  /** The fields the office kept as it has them (`field_newer_on_server`). */
  kept?: readonly string[];
}): ConflictView {
  const title =
    item.name === 'hr.attendance.check_in'
      ? checkInTitle(item.input)
      : (COMMAND_TITLES[item.name] ?? 'conflicts.commands.other');
  // A step someone else finished first is as the person wanted it: there is nothing to compare.
  const alreadyDone =
    item.status === 'conflict' &&
    item.name === 'projects.milestone.complete' &&
    item.server?.state === 'done';
  const why = alreadyDone
    ? 'conflicts.reasons.step_already_done'
    : item.status === 'conflict'
      ? (REASONS[item.reason ?? ''] ?? 'conflicts.refused.other')
      : ((item.name === 'finance.expense.claim.update'
          ? CLAIM_CHANGE_REFUSALS[item.reason ?? '']
          : undefined) ??
        REFUSALS[item.reason ?? ''] ??
        'conflicts.refused.other');
  const rows: ConflictView['rows'] = [];
  const server = item.server;
  if (item.status === 'conflict' && item.name === 'projects.milestone.complete' && !alreadyDone) {
    const state = server === null ? undefined : STATES[String(server.state)];
    rows.push({
      label: 'conflicts.fields.step',
      mine: { key: 'conflicts.states.done' },
      office: server === null ? GONE : state === undefined ? NOT_FILLED : { key: state },
    });
  }
  if (item.status === 'conflict' && item.name === 'crm.site.upsert') {
    for (const field of siteFieldsShown(item.input, item.kept ?? [])) {
      rows.push({
        label: `conflicts.fields.${field}`,
        mine: siteField(field, item.input, true),
        office: server === null ? GONE : siteField(field, server, false),
      });
    }
  }
  if (item.status === 'conflict' && item.name === 'projects.survey.save') {
    rows.push(...surveyRows(item.input, server, item.kept ?? []));
  }
  return {
    title,
    why,
    rows,
    canSendAgain: item.status === 'conflict' && item.reason === 'field_newer_on_server',
  };
}
