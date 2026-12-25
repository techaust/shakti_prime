// Addresses and display rules of Admin › Privacy (DP1, docs/runs/phase7/dp1-privacy-rights.md).
// Browser code: types only from the contracts.
import type {
  PrivacyItemDto,
  PrivacyRequestDto,
  PrivacyRequestRowDto,
  PrivacyRequestState,
  PrivacyRequestView,
  PrivacySubjectDto,
  PrivacyWaits,
} from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';
import type { Route } from 'next';
import { PRIVACY_ITEM_KINDS } from './contract-values';
import { customerHref } from './customers';

/** A company's privacy cases, open or all. */
export function privacyListHref(entityId: number, view?: PrivacyRequestView): Route {
  const query = new URLSearchParams({ company: String(entityId) });
  if (view !== undefined && view !== 'open') query.set('view', view);
  return `/admin/privacy?${query.toString()}` as Route;
}

/** One case's page, with what an erasure takes unasked listed when `theirs`. */
export function privacyCaseHref(entityId: number, requestId: string, theirs = false): Route {
  return `/admin/privacy/${requestId}?company=${String(entityId)}${theirs ? '&theirs=all' : ''}` as Route;
}

/** A company's privacy incidents. */
export function privacyIncidentsHref(entityId: number): Route {
  return `/admin/privacy/incidents?company=${String(entityId)}` as Route;
}

/**
 * The register with the entry for a lost phone filled in, or that entry when it is there already;
 * without a company, the first of those the phone's person works in.
 */
export function phoneIncidentHref(phoneId: string, entityId?: number): Route {
  const query = new URLSearchParams(entityId === undefined ? {} : { company: String(entityId) });
  query.set('phone', phoneId);
  return `/admin/privacy/incidents?${query.toString()}` as Route;
}

/** One incident's page. */
export function privacyIncidentHref(entityId: number, incidentId: string): Route {
  return `/admin/privacy/incidents/${incidentId}?company=${String(entityId)}` as Route;
}

/**
 * Where a case's person is kept, for a correction made through the record's own screens: the
 * customer of a lead or a customer's person, or the staff member's page; none when the viewer
 * cannot read them.
 */
export function privacySubjectHref(subject: PrivacySubjectDto, entityId: number): Route | null {
  if (subject.kind === 'employee') {
    return subject.name === null ? null : (`/hr/people/${subject.id}` as Route);
  }
  return subject.accountId === null ? null : customerHref(subject.accountId, entityId);
}

/** How each state of a case reads as a badge. */
export const PRIVACY_STATE_TONE: Record<PrivacyRequestState, StatusTone> = {
  received: 'accent',
  in_progress: 'info',
  answered: 'success',
  refused: 'neutral',
};

/** From how many days before it is due a case says the days left rather than the date alone. */
const NEAR_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The days until a case is due while that is near or past: 0 today, below it for each day late.
 * Undefined for a day further off, for a case that is answered or refused, and for one that waits
 * for an order: nobody can finish it, and its day is counted anew once they can.
 */
export function daysUntilDue(
  { dueOn, state, waits }: Pick<PrivacyRequestRowDto, 'dueOn' | 'state' | 'waits'>,
  today: string,
): number | undefined {
  if (isClosed(state) || waits === 'order') return undefined;
  const days = Math.round((Date.parse(dueOn) - Date.parse(today)) / DAY_MS);
  return days <= NEAR_DAYS ? days : undefined;
}

/** Whether a case is answered or refused, after which nothing of it changes. */
export function isClosed(state: PrivacyRequestState): boolean {
  return state === 'answered' || state === 'refused';
}

/**
 * What an open case waits for, in the order its work goes; none once it is closed, and none where
 * the erasure's own part of the page says it: a case that must name the person who asked, and one
 * of whose records some wait for an order.
 */
export type PrivacyCaseWait =
  | 'start'
  | 'prepareCopy'
  | 'copyComing'
  | 'sendCopy'
  | 'erase'
  | 'tellErased'
  | 'correct'
  | 'answer';

export function privacyCaseWait(
  c: Pick<PrivacyRequestDto, 'kind' | 'state' | 'export' | 'erasedAt' | 'leadOfSeveral' | 'waits'>,
): PrivacyCaseWait | undefined {
  if (isClosed(c.state)) return undefined;
  if (c.state === 'received') return 'start';
  switch (c.kind) {
    case 'access':
      if (c.export === null || c.export.expired) return 'prepareCopy';
      return c.export.fileId === null ? 'copyComing' : 'sendCopy';
    case 'erasure':
      if (c.leadOfSeveral || c.waits !== null) return undefined;
      return c.erasedAt === null ? 'erase' : 'tellErased';
    case 'correction':
      return 'correct';
    default:
      return 'answer';
  }
}

export const PRIVACY_WAITS_TONE: Record<PrivacyWaits, StatusTone> = {
  order: 'neutral',
  ready: 'accent',
};

/** One record an erasure asks about, told apart from every other. */
export const privacyItemKey = (item: Pick<PrivacyItemDto, 'kind' | 'recordId'>): string =>
  `${item.kind}:${item.recordId}`;

/** The records of each kind in the order the page shows the kinds, without the empty ones. */
export function privacyItemGroups<T extends Pick<PrivacyItemDto, 'kind'>>(
  items: readonly T[],
): { kind: T['kind']; items: T[] }[] {
  return PRIVACY_ITEM_KINDS.map((kind) => ({
    kind,
    items: items.filter((i) => i.kind === kind),
  })).filter((g) => g.items.length > 0);
}

/**
 * A `datetime-local` value (the person's own clock, India for the staff) as the instant the
 * commands take; undefined when it is not one.
 */
export function instantFromLocal(value: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return undefined;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? undefined : at.toISOString();
}
