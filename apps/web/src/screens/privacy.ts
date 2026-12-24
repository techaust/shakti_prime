// Addresses and display rules of Admin › Privacy (DP1, docs/runs/phase7/dp1-privacy-rights.md).
// Browser code: types only from the contracts.
import type {
  PrivacyRequestDto,
  PrivacyRequestRowDto,
  PrivacyRequestState,
  PrivacyRequestView,
  PrivacySubjectDto,
} from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';
import type { Route } from 'next';
import { customerHref } from './customers';

/** A company's privacy cases, open or all. */
export function privacyListHref(entityId: number, view?: PrivacyRequestView): Route {
  const query = new URLSearchParams({ company: String(entityId) });
  if (view !== undefined && view !== 'open') query.set('view', view);
  return `/admin/privacy?${query.toString()}` as Route;
}

/** One case's page. */
export function privacyCaseHref(entityId: number, requestId: string): Route {
  return `/admin/privacy/${requestId}?company=${String(entityId)}` as Route;
}

/** A company's privacy incidents. */
export function privacyIncidentsHref(entityId: number): Route {
  return `/admin/privacy/incidents?company=${String(entityId)}` as Route;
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
 * Undefined for a day further off, and for a case that is answered or refused.
 */
export function daysUntilDue(
  { dueOn, state }: Pick<PrivacyRequestRowDto, 'dueOn' | 'state'>,
  today: string,
): number | undefined {
  if (isClosed(state)) return undefined;
  const days = Math.round((Date.parse(dueOn) - Date.parse(today)) / DAY_MS);
  return days <= NEAR_DAYS ? days : undefined;
}

/** Whether a case is answered or refused, after which nothing of it changes. */
export function isClosed(state: PrivacyRequestState): boolean {
  return state === 'answered' || state === 'refused';
}

/** What an open case waits for, in the order its work goes; none once it is closed. */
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
  c: Pick<PrivacyRequestDto, 'kind' | 'state' | 'export' | 'erasedAt'>,
): PrivacyCaseWait | undefined {
  if (isClosed(c.state)) return undefined;
  if (c.state === 'received') return 'start';
  switch (c.kind) {
    case 'access':
      if (c.export === null || c.export.expired) return 'prepareCopy';
      return c.export.fileId === null ? 'copyComing' : 'sendCopy';
    case 'erasure':
      return c.erasedAt === null ? 'erase' : 'tellErased';
    case 'correction':
      return 'correct';
    default:
      return 'answer';
  }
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
