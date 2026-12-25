import type {
  CustomerSort,
  ImportJobSort,
  ItemSort,
  KitPriceSort,
  KitSort,
  LeadSort,
  PriceSort,
  SavedViewScreen,
  UserSort,
} from '@shakti/contracts';

// Saved views, sorting and searching lists: the contract values browser code reads (see `contract-values.ts`).

/** The grids whose views a person may save. */
export const SAVED_VIEW_SCREENS = [
  'leads',
  'team_members',
  'price_lists',
  'imports',
  'catalogue_items',
  'catalogue_kits',
  'customers',
] as const satisfies readonly SavedViewScreen[];

/** The columns each list sorts on the server (the contracts' `*_SORT_COLUMNS`). */
export const LEAD_SORT_COLUMNS = [
  'updated',
  'score',
] as const satisfies readonly LeadSort['column'][];

export const CUSTOMER_SORT_COLUMNS = ['name'] as const satisfies readonly CustomerSort['column'][];

export const USER_SORT_COLUMNS = [
  'name',
  'email',
  'authenticator',
  'lastSignIn',
] as const satisfies readonly UserSort['column'][];

export const PRICE_SORT_COLUMNS = [
  'item',
  'code',
  'category',
  'price',
  'updated',
] as const satisfies readonly PriceSort['column'][];

export const IMPORT_JOB_SORT_COLUMNS = [
  'file',
  'total',
  'valid',
  'committed',
  'startedBy',
  'started',
] as const satisfies readonly ImportJobSort['column'][];

export const ITEM_SORT_COLUMNS = [
  'name',
  'sku',
  'category',
  'hsn',
  'updated',
] as const satisfies readonly ItemSort['column'][];

export const KIT_SORT_COLUMNS = [
  'name',
  'sku',
  'updated',
] as const satisfies readonly KitSort['column'][];

export const KIT_PRICE_SORT_COLUMNS = [
  'kit',
  'code',
  'price',
  'updated',
] as const satisfies readonly KitPriceSort['column'][];

/** The fewest characters the palette searches for. */
export const SEARCH_MIN_CHARS = 2;

/** The most characters the palette searches for. */
export const SEARCH_MAX_CHARS = 80;

/** A customers search looks for a name, contact or village from three characters. */
export const CUSTOMER_SEARCH_MIN_CHARS = 3;

/** A tab's number is counted no further than this (`readStockTabs()` and its like). */
export const TAB_COUNT_LIMIT = 100;
