import type { ItemCategory, ItemUnit, PriceListState } from '@shakti/contracts';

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
