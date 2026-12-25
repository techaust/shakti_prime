import type { TargetsGridDto } from '@shakti/contracts';
import { getTranslations } from 'next-intl/server';
import { formatDate } from '../../screens/format';

/** Whose targets the grid shows and for which days, in words. */
export interface TargetDays {
  /** The company's name. */
  company: string;
  /** "December 2026", "the week from 21-12-2026", a day's date. */
  words: string;
  /** The period before, as Copy names it: "November", "the week from 14-12-2026", a day's date. */
  lastWords: string;
  /** The first day of the period, and of the one before. */
  start: string;
  lastStart: string;
}

const month = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', month: 'long', ...options }).format(
    new Date(`${date}T00:00:00Z`),
  );

/** The grid's days in words, written on the server so that the page loads no code for dates. */
export async function targetDays(
  { period, startsOn, lastStartsOn }: TargetsGridDto,
  company: string,
): Promise<TargetDays> {
  const t = await getTranslations('targets');
  const start = formatDate(startsOn);
  const lastStart = formatDate(lastStartsOn);
  const inWords = (date: string, options: Intl.DateTimeFormatOptions, shown: string) =>
    period === 'month'
      ? month(date, options)
      : period === 'week'
        ? t('weekOf', { date: shown })
        : shown;
  return {
    company,
    words: inWords(startsOn, { year: 'numeric' }, start),
    lastWords: inWords(lastStartsOn, {}, lastStart),
    start,
    lastStart,
  };
}
