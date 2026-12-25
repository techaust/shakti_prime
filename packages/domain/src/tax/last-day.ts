import type { CalendarDate } from '@shakti/contracts';
import { addDays } from '../projects/schedule';

// The one place where the two ways to end a rate meet. A person types and reads the last day a rate
// applies; the tables and the engine keep the first day it no longer applies (`effectiveOn()`). Both
// are calendar days in India, never instants.

/** What the tables keep for the last day a person typed: the day after. Null is until changed. */
export function endAfterLastDay(lastDay: CalendarDate | null | undefined): CalendarDate | null {
  return lastDay === null || lastDay === undefined ? null : addDays(lastDay, 1);
}

/** The last day a person reads for what the tables keep: the day before. */
export function lastDayBefore(effectiveTo: CalendarDate | null): CalendarDate | null {
  return effectiveTo === null ? null : addDays(effectiveTo, -1);
}
