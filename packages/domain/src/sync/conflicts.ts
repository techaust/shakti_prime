import {
  answerSyncFailure,
  isDomainError,
  isSyncRecordRemoved,
  isSyncRetryLater,
  isSyncStateChanged,
  isSyncStockShort,
  type SyncConflictRule,
  type SyncFailure,
  type SyncFailureAnswer,
} from '@shakti/contracts';

/**
 * The conflict rules of the field app's push (ADR 0012, docs/03-roadmap-appendix/phase4.md §7.4),
 * each a pure function. A command's rule and its own refusals are the contracts' (`SYNC_REFUSALS`),
 * which the phone's side reads too; the push applies them to the command's outcome and answers
 * `conflict` with the server's record, or `rejected` with the error's code and reason. Nothing here
 * decides for the person: a conflict goes to the app's Conflicts screen, where they choose.
 */

/** A failure as the contracts' rules read it: a fault that is no domain error is `internal`. */
export function syncFailureOf(error: unknown): SyncFailure {
  if (!isDomainError(error)) return { code: 'internal' };
  const reason = error.details?.reason;
  return { code: error.code, ...(typeof reason === 'string' ? { reason } : {}) };
}

/** `state_changed`: the server refused the move as the record stands now. */
export const isStateChanged = (error: unknown): boolean => isSyncStateChanged(syncFailureOf(error));

/** `record_removed`: the record is not found, and the person no longer reads it. */
export const isRecordRemoved = (error: unknown, recordStillReadable: boolean): boolean =>
  isSyncRecordRemoved(syncFailureOf(error), recordStillReadable);

/** `stock_short`: the stock could not cover the movement or its reservation. */
export const isStockShort = (error: unknown): boolean => isSyncStockShort(syncFailureOf(error));

/**
 * A refusal that says "not now": the command may run when sent again unchanged, so the push holds
 * the later commands of its project behind it.
 */
export const isRetryLater = (error: unknown): boolean => isSyncRetryLater(syncFailureOf(error));

/** When a field last changed on the server, and by whom (`customer_sites.field_changed_at`). */
export interface FieldStamp {
  at: string;
  by: string | null;
}

/**
 * The fields of an edit that the server changed later than the person did: someone else's change,
 * stamped after the field's `editedAt` (when the person changed it on the phone), to a value other
 * than the person's. A field changed to what the server holds already is no conflict; neither is
 * one the same person changed last (their own earlier edit, sent before this one), nor one with no
 * time. A time after `now` (the server's, as the edit arrives) is taken as `now`: a phone clock
 * running ahead never dates an edit later than the server received it.
 */
export function fieldsNewerOnServer(args: {
  sent: Readonly<Record<string, unknown>>;
  server: Readonly<Record<string, unknown>>;
  stamps: Readonly<Record<string, FieldStamp | undefined>>;
  editedAt: Readonly<Record<string, string | undefined>>;
  personId: string;
  now: Date;
}): string[] {
  return Object.keys(args.sent)
    .filter((field) => {
      const stamp = args.stamps[field];
      const edited = args.editedAt[field];
      if (stamp === undefined || edited === undefined || stamp.by === args.personId) return false;
      const changed = Date.parse(stamp.at);
      const when = Math.min(Date.parse(edited), args.now.getTime());
      if (Number.isNaN(changed) || Number.isNaN(when) || changed <= when) return false;
      return !sameValue(args.sent[field], args.server[field]);
    })
    .sort();
}

/** The stamps a row keeps (`customer_sites.field_changed_at`), each `{ at, by }`. */
export function fieldStamps(value: unknown): Record<string, FieldStamp | undefined> {
  if (typeof value !== 'object' || value === null) return {};
  const stamps: Record<string, FieldStamp | undefined> = {};
  for (const [field, raw] of Object.entries(value as Record<string, unknown>)) {
    const stamp = raw as { at?: unknown; by?: unknown } | null;
    if (typeof stamp?.at === 'string') {
      stamps[field] = { at: stamp.at, by: typeof stamp.by === 'string' ? stamp.by : null };
    }
  }
  return stamps;
}

/** Two field values alike, as JSON reads them (`{ lat, lng }` objects compared by value). */
export function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(canonical(a ?? null)) === JSON.stringify(canonical(b ?? null));
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([x], [y]) => x.localeCompare(y))
        .map(([k, v]) => [k, canonical(v)]),
    );
  }
  return value;
}

/** The answer to an edit whose fields someone else changed later: the rest of it applied. */
export const FIELDS_NEWER_ON_SERVER: SyncFailureAnswer = {
  status: 'conflict',
  reason: 'field_newer_on_server',
};

/** The answer to a command that failed, by its rule and the refusals that are its own. */
export const answerFailure = (
  error: unknown,
  rule: SyncConflictRule,
  recordStillReadable: boolean,
  own: readonly string[] = [],
): SyncFailureAnswer =>
  answerSyncFailure(syncFailureOf(error), { rule, own }, recordStillReadable ? {} : null);
