import type { HolidayDto } from '@shakti/contracts';

/**
 * Whose day off stays once `gone` is taken off the list, because another holiday is on that day:
 * everyone's, under a company's holiday the whole group has too; or the companies' that have the
 * group's day on their own list. The office counts a day as a holiday when either names it.
 */
export function daysOffLeft(
  all: readonly HolidayDto[],
  gone: Pick<HolidayDto, 'entityId' | 'date'>,
): { group: boolean; companyIds: number[] } {
  const others = all.filter((h) => h.date === gone.date && h.entityId !== gone.entityId);
  if (gone.entityId !== null) {
    return { group: others.some((h) => h.entityId === null), companyIds: [] };
  }
  return {
    group: false,
    companyIds: others.flatMap((h) => (h.entityId === null ? [] : [h.entityId])),
  };
}
