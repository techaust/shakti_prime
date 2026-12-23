import type { DispatchHold } from '@shakti/contracts';
import { getTranslations } from 'next-intl/server';
import { formatDate, formatTime } from '../../screens/format';
import { istDay } from '../../screens/ist';

/** The holds an e-way bill recorded again lets go. */
export const EWAY_HOLDS: ReadonlySet<DispatchHold> = new Set([
  'eway_bill_required',
  'vehicle_required',
  'eway_bill_not_yet_valid',
  'eway_bill_expired',
]);

/** A time as a list says it: "Today, 10:40" on the day itself, else the day and the time. */
export async function dayWords(now: Date) {
  const t = await getTranslations('dispatch.days');
  const today = istDay(now);
  return (value: string) => {
    const at = new Date(value);
    return istDay(at) === today
      ? t('today', { time: formatTime(at) })
      : t('on', { date: formatDate(at), time: formatTime(at) });
  };
}
