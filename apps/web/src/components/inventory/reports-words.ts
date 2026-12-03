import { getTranslations } from 'next-intl/server';
import {
  ITEM_CATEGORIES,
  ITEM_UNITS,
  PURCHASE_ORDER_STATES,
  STOCK_REASONS,
} from '../../screens/contract-values';
import { COLUMN_IDS, type ReportWords } from '../../screens/inventory-reports';

/**
 * The words a stock report's table needs (H4), read on the server from the catalogue and handed
 * to the page and its download as plain text, so both make the same table.
 */
export async function reportWords(): Promise<ReportWords> {
  const t = await getTranslations('inventoryReports');
  const catalogue = await getTranslations('catalogue');
  const inventory = await getTranslations('inventory');
  const procurement = await getTranslations('procurement');
  return {
    columns: Object.fromEntries(
      COLUMN_IDS.map((id) => [id, t(`columns.${id}`)]),
    ) as ReportWords['columns'],
    categories: Object.fromEntries(ITEM_CATEGORIES.map((c) => [c, catalogue(`categories.${c}`)])),
    units: Object.fromEntries(ITEM_UNITS.map((u) => [u, catalogue(`units.${u}`)])),
    reasons: Object.fromEntries(STOCK_REASONS.map((r) => [r, inventory(`reasons.${r}`)])),
    orderStates: Object.fromEntries(
      PURCHASE_ORDER_STATES.map((s) => [s, procurement(`orderStates.${s}`)]),
    ),
    yes: t('yes'),
  };
}
