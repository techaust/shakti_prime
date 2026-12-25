import { getTranslations } from 'next-intl/server';
import { formatDate } from '../../screens/format';
import { istDay } from '../../screens/ist';

/** The day a list row says: "Today" on the day itself, else the date. The hour is on its page. */
export async function listDay(now: Date) {
  const t = await getTranslations('inventory');
  const today = istDay(now);
  return (value: string) => {
    const at = new Date(value);
    return istDay(at) === today ? t('today') : formatDate(at);
  };
}
