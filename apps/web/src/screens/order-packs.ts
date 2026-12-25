// The pack an item is bought in, on the lines of a purchase order (docs/03-roadmap-appendix/phase3.md
// §7.2): a quantity and a rate are for one pack, so neither is carried into another. Apart from the
// draft, so that it comes with the lines' own part.
import type { ItemPackDto, ItemUnit } from '@shakti/contracts';
import { plainNumber, shownRate, type DraftLine } from './order-draft';

/** Whether two packs are one; both as the server writes them. */
export const samePack = (a: ItemPackDto, b: ItemPackDto): boolean =>
  a.unit === b.unit && a.factor === b.factor;

/** A line of a saved draft as the order gives it. */
interface OrderedLine {
  itemId: string;
  itemName: string;
  sku: string;
  purchaseUnit: ItemUnit;
  unitFactor: string;
  boughtIn: ItemPackDto;
  qty: string;
}

/**
 * A line of a saved draft, as its form starts. An item that is bought in another pack by now starts
 * with empty boxes, beside what was ordered: ten pieces are not ten sets, nor is the rate the same.
 */
export function savedLine(line: OrderedLine, saved: string | null | undefined): DraftLine {
  const pack = { unit: line.purchaseUnit, factor: line.unitFactor };
  const qty = plainNumber(line.qty);
  const rate = saved == null ? undefined : plainNumber(saved);
  const about = { itemId: line.itemId, name: line.itemName, sku: line.sku, ...line.boughtIn };
  return samePack(pack, line.boughtIn)
    ? { ...about, qty, savedRate: rate }
    : { ...about, qty: '', before: { ...pack, qty, rate: rate ?? '' } };
}

/**
 * A line of an item bought in another pack since it was written: its boxes are empty again, and what
 * was in them is said beside them. Nothing typed for the pack before is sent for the pack of now.
 */
export function inPack(line: DraftLine, pack: ItemPackDto): DraftLine {
  if (samePack(line, pack)) return line;
  const { itemId, name, sku, unit, factor, qty } = line;
  const rate = shownRate(line);
  const typed = qty !== '' || rate !== '';
  return {
    itemId,
    name,
    sku,
    unit: pack.unit,
    factor: pack.factor,
    qty: '',
    before: typed ? { unit, factor, qty, rate } : line.before,
  };
}

/** A rate as its box holds it, written as the order keeps it: with its four decimals. */
export function storedRate(shown: string): string {
  const [whole = '0', decimals = ''] = shown.split('.');
  return `${whole}.${decimals.padEnd(4, '0')}`;
}
