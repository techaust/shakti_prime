// What the screens of prices, items and kits keep in their address, and where they stand. Whoever
// reads prices works under `/price-master`; whoever keeps the catalogue and reads no price works
// under `/catalogue`, on the same pages without one. Browser code: types only from the contracts.
import type {
  ItemCategory,
  ListPricedItemsInput,
  PriceListDto,
  PriceSheetView,
} from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';
import type { Route } from 'next';
import { ITEM_CATEGORIES, PRICE_SHEET_VIEWS } from './contract-values';
import { one, searchedFor, type AddressParams } from './sales-lists';
import { oneOf } from './words';

export const PRICES = '/price-master';
export const CATALOGUE = '/catalogue';
/** Where the person's pages of items and kits stand. */
export type ItemsBase = typeof PRICES | typeof CATALOGUE;
export type CatalogueKind = 'items' | 'kits';

export const kindHref = (base: ItemsBase, kind: CatalogueKind) =>
  (kind === 'items' ? base : `${base}/kits`) as Route;
export const newHref = (base: ItemsBase, kind: CatalogueKind) => `${base}/${kind}/new` as Route;
export const recordHref = (base: ItemsBase, kind: CatalogueKind, id: string) =>
  `${base}/${kind}/${id}` as Route;
export const editHref = (base: ItemsBase, kind: CatalogueKind, id: string) =>
  `${base}/${kind}/${id}/edit` as Route;

export const PRICE_LISTS = `${PRICES}/lists` as Route;
export const priceListHref = (id: string) => `${PRICES}/lists/${id}` as Route;

/** One view of a list typed down, with the search and the kind that were asked for. */
export function sheetHref(id: string, view: PriceSheetView, params: AddressParams): Route {
  const next = new URLSearchParams({ view });
  for (const name of ['q', 'category']) {
    const value = one(params, name);
    if (value !== undefined) next.set(name, value);
  }
  return `${priceListHref(id)}?${next.toString()}` as Route;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** An id of the address, or none, so that a typed address never reaches the database. */
export const isId = (value: string): boolean => UUID.test(value);

const categoryOf = (params: AddressParams): ItemCategory | undefined => {
  const value = one(params, 'category');
  return value !== undefined && oneOf<ItemCategory>(ITEM_CATEGORIES, value) ? value : undefined;
};

/** What a list of items or kits is narrowed to, as its address says. */
export function pricedFilters(params: AddressParams): {
  q?: string;
  category?: ItemCategory;
  notPriced: boolean;
  notSold: boolean;
} {
  const q = searchedFor(params);
  const category = categoryOf(params);
  return {
    ...(q === undefined ? {} : { q }),
    ...(category === undefined ? {} : { category }),
    notPriced: one(params, 'unpriced') !== undefined,
    notSold: one(params, 'stopped') !== undefined,
  } satisfies ListPricedItemsInput;
}

/** What a list typed down shows: its view where the address names one, the search and the kind. */
export function sheetFilters(params: AddressParams): {
  view?: PriceSheetView;
  q?: string;
  category?: ItemCategory | 'kit';
} {
  const view = one(params, 'view');
  const q = searchedFor(params);
  const category = one(params, 'category') === 'kit' ? 'kit' : categoryOf(params);
  return {
    ...(view !== undefined && oneOf<PriceSheetView>(PRICE_SHEET_VIEWS, view) ? { view } : {}),
    ...(q === undefined ? {} : { q }),
    ...(category === undefined ? {} : { category }),
  };
}

/** The same page under the other base, with what was searched for: `/catalogue/kits?q=solar`. */
export function sameUnder(base: ItemsBase, path: string, params: AddressParams = {}): Route {
  const kept = new URLSearchParams();
  for (const name of Object.keys(params)) {
    const value = one(params, name);
    if (value !== undefined) kept.set(name, value);
  }
  const search = kept.toString();
  return `${base}${path}${search === '' ? '' : `?${search}`}` as Route;
}

export const PRICE_LIST_TONE: Record<PriceListDto['state'], StatusTone> = {
  draft: 'warning',
  scheduled: 'info',
  live: 'success',
  ended: 'neutral',
};

/**
 * Whether the list may be changed by who may set prices now: it is open, and it is a company's own
 * or the person acts for every company. The commands check both again.
 */
export const mayChangeList = (
  list: Pick<PriceListDto, 'entityId' | 'open'>,
  acts: { setsPrices: boolean; forEveryCompany: boolean },
): boolean => acts.setsPrices && list.open && (list.entityId !== null || acts.forEveryCompany);
