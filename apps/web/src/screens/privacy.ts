// Addresses and display rules of Admin › Privacy (DP1, docs/runs/phase7/dp1-privacy-rights.md).
// Browser code: types only from the contracts.
import type { PrivacyRequestState, PrivacyRequestView, PrivacySubjectDto } from '@shakti/contracts';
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

/**
 * A `datetime-local` value (the person's own clock, India for the staff) as the instant the
 * commands take; undefined when it is not one.
 */
export function instantFromLocal(value: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return undefined;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? undefined : at.toISOString();
}
