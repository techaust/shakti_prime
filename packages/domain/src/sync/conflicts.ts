import {
  isDomainError,
  type ErrorCode,
  type ReservationRefusal,
  type StockRefusal,
} from '@shakti/contracts';

/**
 * The conflict rules of the field app's push (ADR 0012, docs/03-roadmap-appendix/phase4.md §7.4),
 * each a pure function. A collection names the rule its commands follow (`collections.ts`); the
 * push applies it to the command's outcome and answers `conflict` with the server's record, or
 * `rejected` with the error's code and reason. Nothing here decides for the person: a conflict
 * goes to the app's Conflicts screen, where they choose.
 */

export type SyncConflictReason =
  'state_changed' | 'field_newer_on_server' | 'record_removed' | 'stock_short';

/**
 * - `state`: transitions are the server's; a move the record's state no longer allows is
 *   `state_changed`.
 * - `fields`: an edit merges field by field by `clientTime`; a field someone else changed on the
 *   server after the engineer did is `field_newer_on_server`, and the others apply; an edit the
 *   record's state no longer allows (a survey submitted since) is `state_changed`.
 * - `stock`: a movement the stock cannot cover is `stock_short`.
 * - `none`: the collection takes no command (reference data).
 */
export type ConflictRule = 'state' | 'fields' | 'stock' | 'none';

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

export function reasonOf(error: unknown): string | undefined {
  if (!isDomainError(error)) return undefined;
  const reason = error.details?.reason;
  return typeof reason === 'string' ? reason : undefined;
}

/**
 * `state_changed`: the server refused the move as the record stands now, a step already done or
 * out of order, a project on hold. The record's machine answers `conflict` for those; a retry
 * reason or a reused key is not a change of state.
 */
export function isStateChanged(error: unknown): boolean {
  if (!isDomainError(error) || error.code !== 'conflict') return false;
  const reason = reasonOf(error);
  return (
    reason !== 'idempotency_mismatch' &&
    !(RETRY_LATER_REASONS as readonly string[]).includes(reason ?? '')
  );
}

/**
 * The reasons a stock movement is refused for want of stock: the ledger's own, and a reservation's
 * (H2's `reservation_stock_short`), each checked against the refusals `@shakti/contracts` names.
 */
export const STOCK_SHORT_REASONS = [
  'stock_insufficient',
  'reservation_stock_short',
] as const satisfies readonly (StockRefusal | ReservationRefusal)[];

/** `stock_short`: the stock could not cover the movement or its reservation. */
export function isStockShort(error: unknown): boolean {
  return (STOCK_SHORT_REASONS as readonly string[]).includes(reasonOf(error) ?? '');
}

/**
 * A refusal that says "not now" (`RETRY_LATER_REASONS`, `RETRY_LATER_CODES`): the command may run
 * when sent again unchanged, so the push holds the later commands of its project behind it.
 */
export function isRetryLater(error: unknown): boolean {
  if (!isDomainError(error)) return true;
  return (
    (RETRY_LATER_CODES as readonly string[]).includes(error.code) ||
    (RETRY_LATER_REASONS as readonly string[]).includes(reasonOf(error) ?? '')
  );
}

/**
 * `record_removed`: the command could not find its record, and the person no longer reads it:
 * removed, or taken off the project. A record still there with something else missing is a
 * rejection the person can act on, not a removal.
 */
export function isRecordRemoved(error: unknown, recordStillReadable: boolean): boolean {
  return isDomainError(error) && error.code === 'not_found' && !recordStillReadable;
}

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
export const FIELDS_NEWER_ON_SERVER: FailureAnswer = {
  status: 'conflict',
  reason: 'field_newer_on_server',
};

/**
 * The reasons a command that replaces a field of its record whole (a claim's spends) is refused with
 * when the office's record is not the one it began from.
 */
const OTHER_THAN_SEEN = ['changed_since_read', 'expense_claim_lines_differ'];

/** Whether the command was refused because the field it replaces is another at the office since. */
export const isOtherThanSeen = (error: unknown): boolean =>
  OTHER_THAN_SEEN.includes(reasonOf(error) ?? '');

/** How a push answers a command that failed. */
export type FailureAnswer =
  | { status: 'conflict'; reason: SyncConflictReason }
  | { status: 'rejected'; code: ErrorCode; reason?: string };

/**
 * The answer to a command that failed, by its collection's rule: a removed record first (any
 * collection), then the rule's own conflict, else a rejection with the error's code and reason.
 * A reason the command names in `refusals` (F3) is always a rejection with that reason, and comes
 * before all of these.
 */
export function answerFailure(
  error: unknown,
  rule: ConflictRule,
  recordStillReadable: boolean,
  refusals: readonly string[] = [],
): FailureAnswer {
  const ownRefusal = refusals.includes(reasonOf(error) ?? '');
  if (!ownRefusal && isRecordRemoved(error, recordStillReadable)) {
    return { status: 'conflict', reason: 'record_removed' };
  }
  // F3: a record whose edits merge by field may also have moved on in its state (a survey
  // submitted since), which no edit may change.
  if ((rule === 'state' || rule === 'fields') && !ownRefusal && isStateChanged(error))
    return { status: 'conflict', reason: 'state_changed' };
  if (rule === 'stock' && isStockShort(error)) return { status: 'conflict', reason: 'stock_short' };
  if (!isDomainError(error)) return { status: 'rejected', code: 'internal' };
  const reason = reasonOf(error);
  return {
    status: 'rejected',
    code: error.code,
    ...(reason !== undefined && /^[a-z_]+$/.test(reason) ? { reason } : {}),
  };
}
