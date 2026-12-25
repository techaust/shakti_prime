// What the questions about a call and a call back start on and check. In a file of its own, as they
// come with the question, and the calling screens carry `calling.ts` in their first load.

import type { DispositionNextAction, OpportunityLostReason } from '@shakti/contracts';
import { localFromIso } from './customers';
import { IST_OFFSET_MS } from './ist';

/** The lost reason the dialog starts on for an outcome: the caller may choose another. */
export function suggestedLostReason(nextAction: DispositionNextAction): OpportunityLostReason {
  return nextAction === 'wrong_number' ? 'not_reachable' : 'not_interested';
}

const HOUR_MS = 3_600_000;

/**
 * The time a callback field starts on, as a `datetime-local` value in India time: 10:00 the next
 * day, a time inside calling hours the caller changes as the customer asks.
 */
export function defaultCallbackLocal(now: Date): string {
  const local = new Date(now.getTime() + IST_OFFSET_MS);
  const nextDay = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1);
  return localFromIso(new Date(nextDay + 10 * HOUR_MS - IST_OFFSET_MS).toISOString());
}

/**
 * Whether a time of a `datetime-local` box, which is India's, lies in the calling hours, 9 AM to
 * 9 PM (`withinCallingHours()`, which the server asks).
 */
export function inCallingHours(local: string): boolean {
  const time = local.slice(11, 16);
  return time >= '09:00' && time < '21:00';
}
