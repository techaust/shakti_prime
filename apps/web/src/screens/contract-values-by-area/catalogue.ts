import type {
  ItemCategory,
  ItemUnit,
  PricedSort,
  PriceListState,
  PriceSheetView,
} from '@shakti/contracts';

// Items, kits and price lists: the contract values browser code reads (see `contract-values.ts`).

/** Item categories, in the order the item form offers them. */
export const ITEM_CATEGORIES = [
  'pump',
  'motor',
  'solar_module',
  'controller',
  'structure',
  'cable',
  'pipe',
  'inverter',
  'battery',
  'other',
] as const satisfies readonly ItemCategory[];

/** Units an item is counted in. */
export const ITEM_UNITS = [
  'nos',
  'set',
  'metre',
  'kg',
  'litre',
  'kw',
  'hour',
] as const satisfies readonly ItemUnit[];

/** The units that count pieces, so a quantity in one is a whole number. */
export const PIECE_UNITS = ['nos', 'set'] as const satisfies readonly ItemUnit[];

/** Where a price list stands today. */
export const PRICE_LIST_STATES = [
  'draft',
  'scheduled',
  'live',
  'ended',
] as const satisfies readonly PriceListState[];

/** The price tiers the group sells at (docs/01-blueprint.md §8.3), in the order lists are offered. */
export const PRICE_TIER_CODES = ['retail', 'dealer', 'commercial'] as const;

/** The views of one price list, typed down (`PRICE_SHEET_VIEWS`). */
export const PRICE_SHEET_VIEWS = [
  'not_priced',
  'changed',
  'all',
] as const satisfies readonly PriceSheetView[];

/** What the items and kits with their prices can be ordered by (`PRICED_SORT_COLUMNS`). */
export const PRICED_SORT_COLUMNS = [
  'name',
  'code',
  'updated',
] as const satisfies readonly PricedSort['column'][];

/** How many of the prices others set last a draft's approval shows (`PRICES_BY_OTHERS_SHOWN`). */
export const PRICES_BY_OTHERS_SHOWN = 5;
