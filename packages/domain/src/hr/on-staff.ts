import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { istCalendarDate } from '../numbering/financial-year';

/**
 * Whether a person with this last day is on the staff list now: with none, or with one that is not
 * over yet in India. They work as before until then and are off the list the day after, by the date
 * alone (docs/03-roadmap-appendix/phase5.md §6.4).
 */
export function isOnStaff(leftOn: string | null, now: Date = new Date()): boolean {
  return leftOn === null || leftOn >= istCalendarDate(now);
}

/** The same question of a column, `app.on_staff()`. */
export const onStaffSql = (leftOn: SQLWrapper): SQL<boolean> =>
  sql<boolean>`app.on_staff(${leftOn})`;
