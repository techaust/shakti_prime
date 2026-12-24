import type { HolidayListDto, Principal } from '@shakti/contracts';
import { asPrincipal } from '@shakti/db/testing';
import { listHolidays } from '../../src/queries/hr/hr';

/**
 * The input of `hr.holiday.set` for a day as `reader` reads it now: over the holiday there is, one
 * of an earlier run among them, or over none.
 */
export async function onDayAsRead(
  reader: Principal,
  day: { entityId: number | null; date: string; name: string | null },
) {
  const { holidays }: HolidayListDto = await asPrincipal(reader, (ctx) =>
    listHolidays(ctx, { year: Number(day.date.slice(0, 4)) }),
  );
  const there = holidays.find((h) => h.date === day.date && h.entityId === day.entityId);
  return { ...day, expectedUpdatedAt: there?.updatedAt ?? null };
}

/**
 * A setting (a shift, a kind of leave, an office) as the form that changes it sends it back: the
 * whole row, with the time it was read at in the place of the row's own.
 */
export function asRead<T extends { updatedAt: string }>({ updatedAt, ...row }: T) {
  return { ...row, expectedUpdatedAt: updatedAt };
}
