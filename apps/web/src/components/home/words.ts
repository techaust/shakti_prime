import { getTranslations } from 'next-intl/server';
import { DEFAULT_PROJECT_STEPS } from '../../screens/contract-values';
import { isOneOf } from '../../screens/customers';
import { formatDate, formatRupees, formatTime } from '../../screens/format';
import { shortRupees } from '../../screens/home-day';
import { istDay } from '../../screens/ist';
import { wordsOf } from '../../screens/words';

/** An amount as Home writes it in a line: whole rupees without their paise. */
export const rupees = (amount: string): string => shortRupees(formatRupees(amount));

/** The words every part of Home uses: a time beside now, a customer by name, a project's step. */
export async function homeWords(now: Date) {
  const t = await getTranslations('home.waiting');
  const steps = await getTranslations('projects.defaultSteps');
  const isToday = (iso: string) => istDay(new Date(iso)) === istDay(now);
  return {
    /** A time after "since" or "before": the hour of today, or the date. */
    time: (iso: string): string => (isToday(iso) ? formatTime(iso) : formatDate(iso)),
    /** A time that ends a sentence: "at 10:35", "on 22-12-2026". */
    when: (iso: string): string =>
      isToday(iso)
        ? t('when.time', { time: formatTime(iso) })
        : t('when.day', { date: formatDate(iso) }),
    who: ({ name, place }: { name: string | null; place: string | null }): string =>
      name === null ? t('customer') : place === null ? name : t('whoPlace', { name, place }),
    step: (step: { key: string; title: string | null }): string =>
      step.title ??
      (isOneOf(DEFAULT_PROJECT_STEPS, step.key) ? steps(step.key) : wordsOf(step.key)),
  };
}
export type HomeWords = Awaited<ReturnType<typeof homeWords>>;
