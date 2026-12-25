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

/** So many days, the day of the night the first, whoever the night closed is named. */
const NIGHT_CLOSED_DAYS = 7;

/**
 * Since when whoever the night closed is named: midnight in India, before the night's run, six days
 * before today. A slip closed in the night to a Sunday or a holiday is still read on the next
 * working day; after seven days nobody is named, back or not.
 */
export function nightClosedSince(now: Date): string {
  const first = new Date(now.getTime() - (NIGHT_CLOSED_DAYS - 1) * DAY_MS);
  return istMidnight(istCalendarDate(first)).toISOString();
}
