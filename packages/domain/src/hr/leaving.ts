import { istCalendarDate } from '../numbering/financial-year';
import { istMidnight } from '../projects/schedule';
import { WORKSHOP_DEFAULTS, type SignInAfterLeaving } from '../workshop-defaults';

const DAY_MS = 86_400_000;

/**
 * Whom the Executives are asked about, from the last day on, where the platform closes the sign-ins
 * itself (`close`): whom the night leaves (an Executive, whoever another company still has at work,
 * a sign-in merely taken off a record), and whoever it should have closed and did not. The second
 * is known by this moment, midnight in India, before the night's run: what was so before it, a run
 * has had its turn at; what was written down since waits for the next (`app.left_to_close()`).
 * Null where the Executives are only told (`tell`), and everybody is named.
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
