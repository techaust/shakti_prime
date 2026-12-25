'use client';

import type { ItemPackDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { formatQty } from '../../screens/inventory';

/** How an item is bought, in words: "pieces", or "sets, 6 in each" where one holds several. */
export function usePackWords(): (pack: ItemPackDto) => string {
  const t = useTranslations('procurement.pack');
  const units = useTranslations('procurement.units');
  return ({ unit, factor }) => {
    const count = formatQty(factor);
    return count === '1' ? units(unit) : t('holds', { units: units(unit), count });
  };
}
