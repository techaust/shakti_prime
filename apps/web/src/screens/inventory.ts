// H1's stock screens (docs/03-roadmap-appendix/phase3.md §6.2): links, and reading what a person
// types. Pure functions, so the screens and their tests share them.

import type { Route } from 'next';
import { groupIndian } from '../print/format';
import { PIECE_UNITS } from './contract-values';

/** A ledger quantity (`12.500`) as a person reads it: lakh grouping, no trailing zeros (`12.5`). */
export function formatQty(qty: string): string {
  const [whole = '0', fraction = ''] = qty.split('.');
  const kept = fraction.replace(/0+$/, '');
  const grouped = groupIndian(whole.replace(/^0+(?=\d)/, ''));
  return kept === '' ? grouped : `${grouped}.${kept}`;
}

/** A typed quantity as the commands take it: above zero, up to three decimals; else undefined. */
export function quantityFromTyped(typed: string): string | undefined {
  const text = typed.trim().replaceAll(',', '');
  if (!/^\d{1,9}(\.\d{1,3})?$/.test(text)) return undefined;
  return Number(text) > 0 ? text : undefined;
}

/** Whether a number typed is a part of a piece, of an item counted in pieces: nobody can take one. */
export function partOfPiece(unit: string, qty: number): boolean {
  return PIECE_UNITS.some((piece) => piece === unit) && !Number.isInteger(qty);
}

/**
 * A unit cost of four decimals (`42.3456`) as rupees and paise, rounded half up (`42.35`), for
 * `formatRupees`. Works on the digits, so no float rounding creeps in.
 */
export function rupeesOfRate(rate: string): string {
  const [whole = '0', fraction = ''] = rate.split('.');
  const digits = `${whole}${fraction.padEnd(4, '0').slice(0, 4)}`;
  const tenThousandths = BigInt(digits);
  const paise = (tenThousandths + 50n) / 100n;
  return `${(paise / 100n).toString()}.${(paise % 100n).toString().padStart(2, '0')}`;
}

/** An item's stock card in a company. */
export function stockCardHref(entityId: number, itemId: string): Route {
  return `/inventory/stock/${String(entityId)}/${itemId}` as Route;
}

/** A serial's page in a company. */
export function serialHref(entityId: number, serialId: string): Route {
  return `/inventory/serials/${serialId}?company=${String(entityId)}` as Route;
}

/** Today's calendar date in India, `YYYY-MM-DD`. */
export function istDate(now: Date): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}
