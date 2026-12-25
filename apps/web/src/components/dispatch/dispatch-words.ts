import type { DispatchHold, DispatchSheetDto } from '@shakti/contracts';
import { getTranslations } from 'next-intl/server';
import { formatDate, formatTime } from '../../screens/format';
import { istDay } from '../../screens/ist';
import { stockQty } from '../../screens/dispatch';
import { quantityWords } from '../../screens/quantity-words';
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
export async function factsOf(dispatch: DispatchSheetDto): Promise<DispatchFacts> {
  const qtyWords = quantityWords(await getTranslations('procurement.qty'));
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
    left: dispatch.lines.flatMap((line) => {
      const qty = stockQty(Number(line.qty) - Number(line.qtyPicked));
      return Number(qty) > 0
        ? [{ lineId: line.id, qty, item: line.itemName, words: qtyWords(qty, line.unit) }]
        : [];
    }),
  };
}

/**
 * A dispatch's challan: its file, which is the one marked cancelled once the dispatch is, and what
 * is said beside its number. That is that it is being printed, or, once the dispatch is cancelled,
 * that it is printed again with that mark and that a driver may hold the first.
 */
export function challanOf({ challan, state }: Pick<DispatchSheetDto, 'challan' | 'state'>): {
  fileId: string | null;
  note?: 'challanPrinting' | 'cancelledChallanPrinting' | 'challanPrintedBefore';
} {
  if (challan === null) return { fileId: null };
  const { pdfFileId, cancelledPdfFileId } = challan;
  if (state !== 'cancelled') {
    return pdfFileId === null ? { fileId: null, note: 'challanPrinting' } : { fileId: pdfFileId };
  }
  if (cancelledPdfFileId === null) return { fileId: null, note: 'cancelledChallanPrinting' };
  return pdfFileId === null
    ? { fileId: cancelledPdfFileId }
    : { fileId: cancelledPdfFileId, note: 'challanPrintedBefore' };
}
