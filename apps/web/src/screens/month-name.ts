import { getTranslations } from 'next-intl/server';
import { monthKey, monthParts } from './stock-valuation';

/** A month (`2026-11`) by its name, "November 2026", for a page. */
export async function monthNamer(): Promise<(month: string) => string> {
  const t = await getTranslations('stockValuation');
  return (month) =>
    t('monthLabel', { month: t(`months.${monthKey(month)}`), year: monthParts(month).year });
}
