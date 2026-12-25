'use client';

import { useTranslations } from 'next-intl';

/** A company a setting or a person belongs to, or the whole group (`id` null). */
export interface CompanyOption {
  id: number | null;
  name: string;
}

type WeekdayCode = '1' | '2' | '3' | '4' | '5' | '6' | '7';

/** A day of the week (ISO 1 to 7) in words. */
export function useDayName(): (day: number) => string {
  const t = useTranslations('hr');
  return (day) => t(`weekday.${String(day) as WeekdayCode}`);
}

/** A shift's days off in words, joined; "None" when it has none. */
export function useWeekdayText(): (days: readonly number[]) => string {
  const t = useTranslations('hr');
  const dayName = useDayName();
  return (days) =>
    days.length === 0 ? t('noDaysOff') : days.map(dayName).join(t('listSeparator'));
}

/** A company's name by id; the whole group for null. */
export function companyName(companies: readonly CompanyOption[], id: number | null): string {
  return companies.find((c) => c.id === id)?.name ?? '';
}
