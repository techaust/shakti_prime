import type { ItemUnit } from '@shakti/contracts';
import { formatQty } from './inventory';

/** The translator of `procurement.qty`, on the server or in the browser. */
export type QuantityTranslator = (
  unit: ItemUnit,
  values: { amount: string; one: 'yes' | 'no' },
) => string;

/** A stored quantity with its unit in words: "1 piece", "12 sets", "2.5 metres". */
export function quantityWords(t: QuantityTranslator) {
  return (qty: string, unit: ItemUnit): string => {
    const amount = formatQty(qty);
    return t(unit, { amount, one: amount === '1' ? 'yes' : 'no' });
  };
}
