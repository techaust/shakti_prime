'use client';

import type { ItemPackDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { formatQty } from '../../screens/inventory';

/**
 * How an item is bought, in words: "pieces", or "sets, 6 in each" where one holds several; with a
 * quantity in its unit, "20 sets, 6 in each".
 */
export function usePackWords(): (pack: ItemPackDto, qty?: string) => string {
  const t = useTranslations('procurement.pack');
  const units = useTranslations('procurement.units');
  return ({ unit, factor }, qty = units(unit)) => {
    const count = formatQty(factor);
    return count === '1' ? qty : t('holds', { units: qty, count });
  };
}
