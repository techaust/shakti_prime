import type { ItemSupplyDto, RunningLowRowDto } from '@shakti/contracts';
import { getTranslations } from 'next-intl/server';
import { formatDate } from '../../screens/format';
import { formatQty } from '../../screens/inventory';

/** What is on its way of an item, in one sentence: the late order, what is due in, the draft. */
export async function supplyWords() {
  const t = await getTranslations('inventory.lowList');
  const late = (order: { poNo: string; expectedAt: string | null }) =>
    order.expectedAt === null
      ? t('lateNoDay', { number: order.poNo })
      : t('lateSince', { number: order.poNo, date: formatDate(order.expectedAt) });
  const due = (supply: ItemSupplyDto) =>
    supply.nextDueOn === null
      ? t('dueNoDay', { qty: formatQty(supply.dueIn) })
      : t('dueOn', { qty: formatQty(supply.dueIn), date: formatDate(supply.nextDueOn) });
  const coming = (supply: ItemSupplyDto) => {
    if (supply.lateOrder !== null) return late(supply.lateOrder);
    if (Number(supply.dueIn) > 0) return due(supply);
    if (supply.draftOrder !== null) return t('drafted', { number: supply.draftOrder.poNo });
    return t('nothingComes');
  };
  /** The one fact that goes with what an item that runs low needs. */
  const forNeed = (row: RunningLowRowDto) => {
    if (row.need !== 'nothing_ordered') return coming(row.supply);
    return row.hasPreferredVendor ? t('belowLevel') : t('noVendor');
  };
  return { coming, due, forNeed };
}
