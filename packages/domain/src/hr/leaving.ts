import { istCalendarDate } from '../numbering/financial-year';
import { istMidnight } from '../projects/schedule';
import { WORKSHOP_DEFAULTS, type SignInAfterLeaving } from '../workshop-defaults';

const DAY_MS = 86_400_000;

/**
 * The latest last day whose sign-ins the Executives have to close by hand, in India's calendar.
 * Where they are only told (`tell`), today: a person is named from their last day on. Where the
 * platform closes them itself the night after (`close`), yesterday: whoever is still open then is
 * one it could not close, or its run did not come, and they are told in its place.
 */
export function leftSignInsDay(
  now: Date,
  after: SignInAfterLeaving = WORKSHOP_DEFAULTS.hr.signInAfterLeaving,
): string {
  return istCalendarDate(after === 'close' ? new Date(now.getTime() - DAY_MS) : now);
}

/**
 * Where the platform closes the sign-ins itself, only a leaving written down before today has had a
 * night's run since: one entered today is the next night's, and nobody is asked to close by hand
 * what closes by itself (review DR8). Null where the Executives are only told.
 */
export function leftSignInsRecordedBefore(
  now: Date,
  after: SignInAfterLeaving = WORKSHOP_DEFAULTS.hr.signInAfterLeaving,
): string | null {
  return after === 'close' ? istMidnight(istCalendarDate(now)).toISOString() : null;
}

/** Since when a sign-in counts as closed last night: midnight in India, before the night's run. */
export function lastNight(now: Date): string {
  return istMidnight(istCalendarDate(now)).toISOString();
}
