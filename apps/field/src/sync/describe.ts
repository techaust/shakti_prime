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
};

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

export function describeConflict(item: {
  name: string;
  status: 'pending' | 'conflict' | 'rejected';
  reason: string | null;
  input: Record<string, unknown>;
  server: Record<string, unknown> | null;
  /** The fields the office kept as it has them (`field_newer_on_server`). */
  kept?: readonly string[];
}): ConflictView {
  const title = COMMAND_TITLES[item.name] ?? 'conflicts.commands.other';
  const why =
    item.status === 'conflict'
      ? (REASONS[item.reason ?? ''] ?? 'conflicts.refused.other')
      : (REFUSALS[item.reason ?? ''] ?? 'conflicts.refused.other');
  const rows: ConflictView['rows'] = [];
  const server = item.server;
  if (item.status === 'conflict' && item.name === 'projects.milestone.complete') {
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
  return {
    title,
    why,
    rows,
    canSendAgain: item.status === 'conflict' && item.reason === 'field_newer_on_server',
  };
}
