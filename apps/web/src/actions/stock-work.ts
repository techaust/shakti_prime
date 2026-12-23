'use server';

import {
  EntityIdSchema,
  type CountDifferencesDto,
  type CountTabsDto,
  type CountWorkPageDto,
  type DispatchFoundDto,
  type DispatchTabsDto,
  type DispatchWorkPageDto,
  type HubNamesDto,
  type HubPageDto,
  type ItemOrdersDto,
  type ItemSuppliersDto,
  type ItemValueDto,
  type ItemVendorRatesDto,
  type PickBinsDto,
  type RunningLowPageDto,
  type StockItemPageDto,
  type StockTabsDto,
} from '@shakti/contracts';
import {
  executeQuery,
  findDispatches as findDispatchesQuery,
  getHub as getHubQuery,
  listCountWork as listCountWorkQuery,
  listDispatchWork as listDispatchWorkQuery,
  listHubNames as listHubNamesQuery,
  listItemVendorRates as listItemVendorRatesQuery,
  listItemVendors as listItemVendorsQuery,
  listRunningLow as listRunningLowQuery,
  listStockItems as listStockItemsQuery,
  readCountDifferences as readCountDifferencesQuery,
  readCountTabs as readCountTabsQuery,
  readDispatchTabs as readDispatchTabsQuery,
  readItemOrders as readItemOrdersQuery,
  readItemValue as readItemValueQuery,
  readPickBins as readPickBinsQuery,
  readStockTabs as readStockTabsQuery,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { parseInput, requestMeta, signedIn } from './support';

// Thin wrappers (docs/06-api.md §4) for the reads of the stock, dispatch and stock count screens
// (vs-stock): request context → query → DTO. A read that names a company runs in a request narrowed
// to it; a list without one reads every company of the caller's request. Each query checks its input
// and the caller's rights. A rate and a value at cost come in answers of their own, never in a list.

type Read<T> = (ctx: Parameters<typeof listStockItemsQuery>[0], input: unknown) => Promise<T>;

/** The company an input names, which narrows the request; a list may leave it out. */
function companyOf(rawInput: unknown): number | undefined {
  if (typeof rawInput !== 'object' || rawInput === null || !('entityId' in rawInput)) {
    return undefined;
  }
  return parseInput(EntityIdSchema.optional(), rawInput.entityId);
}

async function read<T>(name: string, query: Read<T>, rawInput: unknown): Promise<ActionResult<T>> {
  return toResult(name, async () => {
    const principal = await signedIn();
    const entityId = companyOf(rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId, ...(entityId === undefined ? {} : { entityIds: [entityId] }) },
      (ctx) => query(ctx, rawInput),
      { name },
    );
  });
}

/** The hubs in use by name, for a filter or a picker. */
export async function listHubNames(): Promise<ActionResult<HubNamesDto>> {
  return read('listHubNames', (ctx) => listHubNamesQuery(ctx), {});
}

/** All items of the Stock screen: an item once in each company, with where it stands. */
export async function listStockItems(rawInput: unknown): Promise<ActionResult<StockItemPageDto>> {
  return read('listStockItems', listStockItemsQuery, rawInput);
}

/** What runs low, and what each item needs. */
export async function listRunningLow(rawInput: unknown): Promise<ActionResult<RunningLowPageDto>> {
  return read('listRunningLow', listRunningLowQuery, rawInput);
}

/** The numbers beside the Stock screen's tabs, for the tabs asked for. */
export async function readStockTabs(rawInput: unknown): Promise<ActionResult<StockTabsDto>> {
  return read('readStockTabs', readStockTabsQuery, rawInput);
}

/** Who waits for an item, who holds it and what is due in. */
export async function readItemOrders(rawInput: unknown): Promise<ActionResult<ItemOrdersDto>> {
  return read('readItemOrders', readItemOrdersQuery, rawInput);
}

/** Who supplies an item, with no rate. */
export async function listItemVendors(rawInput: unknown): Promise<ActionResult<ItemSuppliersDto>> {
  return read('listItemVendors', listItemVendorsQuery, rawInput);
}

/** An item's live quotes, for a holder of `procurement.rate.read` alone. */
export async function listItemVendorRates(
  rawInput: unknown,
): Promise<ActionResult<ItemVendorRatesDto>> {
  return read('listItemVendorRates', listItemVendorRatesQuery, rawInput);
}

/** An item's value at cost in each hub, for a holder of `finance.cost.read` alone. */
export async function readItemValue(rawInput: unknown): Promise<ActionResult<ItemValueDto>> {
  return read('readItemValue', readItemValueQuery, rawInput);
}

/** One hub with a page of its bins. */
export async function getHub(rawInput: unknown): Promise<ActionResult<HubPageDto>> {
  return read('getHub', getHubQuery, rawInput);
}

/** A page of a Dispatch tab. */
export async function listDispatchWork(
  rawInput: unknown,
): Promise<ActionResult<DispatchWorkPageDto>> {
  return read('listDispatchWork', listDispatchWorkQuery, rawInput);
}

/** The numbers beside the Dispatch tabs. */
export async function readDispatchTabs(rawInput: unknown): Promise<ActionResult<DispatchTabsDto>> {
  return read('readDispatchTabs', readDispatchTabsQuery, rawInput);
}

/** The dispatches a text finds, of any age. */
export async function findDispatches(rawInput: unknown): Promise<ActionResult<DispatchFoundDto>> {
  return read('findDispatches', findDispatchesQuery, rawInput);
}

/** The bins each line of a dispatch is picked from. */
export async function readPickBins(rawInput: unknown): Promise<ActionResult<PickBinsDto>> {
  return read('readPickBins', readPickBinsQuery, rawInput);
}

/** A page of a Stock counts tab. */
export async function listCountWork(rawInput: unknown): Promise<ActionResult<CountWorkPageDto>> {
  return read('listCountWork', listCountWorkQuery, rawInput);
}

/** The numbers beside the Stock counts tabs. */
export async function readCountTabs(rawInput: unknown): Promise<ActionResult<CountTabsDto>> {
  return read('readCountTabs', readCountTabsQuery, rawInput);
}

/** How many items differ in counts in review, for a holder of `inventory.stock.adjust` alone. */
export async function readCountDifferences(
  rawInput: unknown,
): Promise<ActionResult<CountDifferencesDto>> {
  return read('readCountDifferences', readCountDifferencesQuery, rawInput);
}
