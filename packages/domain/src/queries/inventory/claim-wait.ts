import type { WarrantyClaimState } from '@shakti/contracts';
import { addDays, istDay, istMidnight } from '../../projects/schedule';
import { istDaysBetween } from '../../projects/sla';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';

/**
 * How long a claim has waited for its vendor's answer (vs-returns), by the dates in India: the day
 * it was sent is day 0. On the day it has waited `warranty.vendorAnswerDays`, and on every day
 * after, a person has to ask the vendor; the day before, not yet.
 */
export interface VendorWait {
  days: number;
  ask: boolean;
}

const LONGEST = WORKSHOP_DEFAULTS.warranty.vendorAnswerDays;

/** Null for a claim that is not with its vendor. */
export function vendorWait(state: WarrantyClaimState, sentAt: Date, now: Date): VendorWait | null {
  if (state !== 'rma_raised') return null;
  const days = Math.max(0, istDaysBetween(sentAt, now));
  return { days, ask: days >= LONGEST };
}

/** A claim sent before this has waited so long that a person has to ask. */
export function askSentBefore(now: Date): Date {
  return istMidnight(addDays(istDay(now), 1 - LONGEST));
}
