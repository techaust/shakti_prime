import type { DispatchHold, DispatchSheetDto } from '@shakti/contracts';
import { getTranslations } from 'next-intl/server';
import { formatDate, formatTime } from '../../screens/format';
import { istDay } from '../../screens/ist';
import type { DispatchFacts } from './dispatch-dialogs';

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

/** What a dispatch's forms need of it. */
export function factsOf(dispatch: DispatchSheetDto): DispatchFacts {
  return {
    id: dispatch.id,
    entityId: dispatch.entityId,
    dispatchNo: dispatch.dispatchNo,
    kind: dispatch.kind,
    vehicleNo: dispatch.vehicleNo,
    driverName: dispatch.driverName,
    driverPhone: dispatch.driverPhone,
    challanNo: dispatch.challan?.challanNo ?? null,
    picked: dispatch.lines
      .filter((line) => Number(line.qtyPicked) > 0)
      .map((line) => ({ lineId: line.id, qty: line.qtyPicked })),
  };
}
