// H1's stock screens (docs/03-roadmap-appendix/phase3.md §6.2): links, and reading what a person
// types. Pure functions, so the screens and their tests share them.

import { withoutCommas } from '@shakti/ui/number-value';
import type { Route } from 'next';
import { groupIndian } from '../print/format';
import { withQuery } from './grown-list';

/** A ledger quantity (`12.500`) as a person reads it: lakh grouping, no trailing zeros (`12.5`). */
export function formatQty(qty: string): string {
  const [whole = '0', fraction = ''] = qty.split('.');
  const kept = fraction.replace(/0+$/, '');
  const grouped = groupIndian(whole.replace(/^0+(?=\d)/, ''));
  return kept === '' ? grouped : `${grouped}.${kept}`;
}

/**
 * What is on hand and neither held for orders nor free, as people read it: picked and waiting to
 * leave, or in quarantine. Undefined when there is none, and the other two make up the whole.
 */
export function setApart(onHand: number, held: number, free: number): string | undefined {
  // To the ledger's three decimals, without the stray digits of binary fractions.
  const rest = (onHand - held - free).toFixed(3);
  return Number(rest) > 0 ? formatQty(rest) : undefined;
}

/** A typed quantity as the commands take it: above zero, up to three decimals; else undefined. */
export function quantityFromTyped(typed: string): string | undefined {
  const text = withoutCommas(typed) ?? '';
  if (!/^\d{1,9}(\.\d{1,3})?$/.test(text)) return undefined;
  return Number(text) > 0 ? text : undefined;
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

/**
 * An item's page in a company; `list` is the address of the Stock list it is opened from, without
 * its path, so that the way back finds the list as it was.
 */
export function stockCardHref(entityId: number, itemId: string, list?: string): Route {
  return withQuery(`/inventory/stock/${String(entityId)}/${itemId}`, { list });
}

/** What of the Stock list's address its way back keeps. */
const LIST_ADDRESS = ['view', 'company', 'hub', 'category', 'only', 'q', 'show'] as const;

/**
 * The Stock list an item's page goes back to: as it was, when the item was opened from it, else
 * the list of the item's company. Only what the list's own address holds is taken.
 */
export function stockListHref(entityId: number, list: string | string[] | undefined): string {
  const was = new URLSearchParams(typeof list === 'string' ? list : '');
  const kept = LIST_ADDRESS.flatMap((name) => {
    const value = was.get(name);
    return value === null ? [] : [[name, value] as const];
  });
  return withQuery(
    '/inventory/stock',
    kept.length === 0 ? { company: String(entityId) } : Object.fromEntries(kept),
  );
}

/** A serial's page in a company. */
export function serialHref(entityId: number, serialId: string): Route {
  return `/inventory/serials/${serialId}?company=${String(entityId)}` as Route;
}

/** Today's calendar date in India, `YYYY-MM-DD`. */
export function istDate(now: Date): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}
