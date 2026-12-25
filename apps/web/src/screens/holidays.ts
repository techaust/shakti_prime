import type { HolidayDto } from '@shakti/contracts';
import { istToday } from './ist';

// HR › Holidays (docs/03-roadmap-appendix/phase5.md §5): a year's holidays in the order HR reads
// them. What is past is judged by the day in India. Pure, so the page and its tests share it.

export interface HolidayOrder {
  /**
   * The next day off of this year, today included: a holiday of the group first, then each
   * company's on the same day. Empty in another year, and once this year has none left.
   */
  next: HolidayDto[];
  /** The holidays from today on, `next` among them; all of them in another year. */
  toCome: HolidayDto[];
  /** This year's days before today. */
  earlier: HolidayDto[];
}

/** By day; on one day the group's before a company's. */
const byDay = (a: HolidayDto, b: HolidayDto) =>
  a.date === b.date ? (a.entityId ?? 0) - (b.entityId ?? 0) : a.date < b.date ? -1 : 1;

/** The holidays of `year` at the moment `now`. */
export function holidayOrder(
  holidays: readonly HolidayDto[],
  year: number,
  now: Date,
): HolidayOrder {
  const sorted = [...holidays].sort(byDay);
  const today = istToday(now);
  if (today.slice(0, 4) !== String(year)) return { next: [], toCome: sorted, earlier: [] };
  const toCome = sorted.filter((h) => h.date >= today);
  return {
    next: toCome.filter((h) => h.date === toCome[0]?.date),
    toCome,
    earlier: sorted.filter((h) => h.date < today),
  };
}

/** `?year=2027`, a year the list can be read for; undefined for none and for anything else. */
export function yearParam(value: string | string[] | undefined): number | undefined {
  if (typeof value !== 'string' || !/^\d{4}$/.test(value)) return undefined;
  const year = Number(value);
  return year >= 2000 && year <= 2100 ? year : undefined;
}
