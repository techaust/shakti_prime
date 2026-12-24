import { CLOSED_SIGN_INS_DAYS } from '@shakti/contracts';
import { istCalendarDate } from '../numbering/financial-year';
import { WORKSHOP_DEFAULTS, type SignInAfterLeaving } from '../workshop-defaults';

const HOUR_MS = 3_600_000;

/** Which people who left the Executives have to look at by now. */
export interface LeftSignInsTurn {
  /** The latest last day, in India's calendar. */
  day: string;
  /** Marked as left before this moment alone, an ISO timestamp; null for every one. */
  markedBefore: string | null;
}

/**
 * Whose sign-ins the Executives have to close by hand. Where they are only told (`tell`), everybody
 * from their last day on. Where the platform closes them itself in the night (`close`, 00:30 in
 * India), whoever its last run could have closed and did not: their last day before that night and
 * marked as left before it began. A run has an hour, its retries among it, before it is read as done.
 */
export function leftSignInsTurn(
  now: Date,
  after: SignInAfterLeaving = WORKSHOP_DEFAULTS.hr.signInAfterLeaving,
): LeftSignInsTurn {
  if (after === 'tell') return { day: istCalendarDate(now), markedBefore: null };
  const night = istCalendarDate(new Date(now.getTime() - 1.5 * HOUR_MS));
  const began = new Date(`${night}T00:30:00+05:30`);
  return {
    day: istCalendarDate(new Date(began.getTime() - HOUR_MS)),
    markedBefore: began.toISOString(),
  };
}

/** Since when a sign-in the platform closed is named to whoever may put the person back. */
export const closedSignInsSince = (now: Date): string =>
  new Date(now.getTime() - CLOSED_SIGN_INS_DAYS * 24 * HOUR_MS).toISOString();
