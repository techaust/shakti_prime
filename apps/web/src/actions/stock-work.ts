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
  type ReceiptsToPutAwayDto,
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
  listReceiptsToPutAway as listReceiptsToPutAwayQuery,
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
import { parseInput, requestMeta, signedIn, signedInIn } from './support';

// Thin wrappers (docs/06-api.md §4) for the reads of the stock, dispatch and stock count screens
// (vs-stock): request context → query → DTO. A read that names a company runs in a request narrowed
// to it, with the rights the caller's role holds there, as its page reads them; a list without one
// reads every company of the caller's request, with the rights held in each of them. Each query checks its input
// and the caller's rights. A rate and a value at cost come in answers of their own, never in a list.

type Request = Parameters<typeof executeQuery>;

/** The company an input names, which narrows the request; a list may leave it out. */
function companyOf(rawInput: unknown): number | undefined {
  if (typeof rawInput !== 'object' || rawInput === null || !('entityId' in rawInput)) {
    return undefined;
  }
  return parseInput(EntityIdSchema.optional(), rawInput.entityId);
}

/**
 * Runs one read for the signed-in person: in the company its input names, with the rights they hold
 * there and no others, or over every company they view.
 */
async function read<T>(
  name: string,
  rawInput: unknown,
  run: (who: Request[0], within: Request[1]) => Promise<T>,
): Promise<ActionResult<T>> {
  return toResult(name, async () => {
    const entityId = companyOf(rawInput);
    const principal = entityId === undefined ? await signedIn() : await signedInIn(entityId);
    const { requestId } = await requestMeta();
    return run(principal, {
      requestId,
      ...(entityId === undefined ? {} : { entityIds: [entityId] }),
    });
  });
}

/** The hubs in use by name, for a filter or a picker. */
export async function listHubNames(): Promise<ActionResult<HubNamesDto>> {
  return read('listHubNames', {}, (who, within) =>
    executeQuery(who, within, (ctx) => listHubNamesQuery(ctx), { name: 'listHubNames' }),
  );
}

/** All items of the Stock screen: an item once in each company, with where it stands. */
export async function listStockItems(rawInput: unknown): Promise<ActionResult<StockItemPageDto>> {
  return read('listStockItems', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => listStockItemsQuery(ctx, rawInput), {
      name: 'listStockItems',
    }),
  );
}

/** The goods receipts of a company that still stand in receiving, with the shelves of their hub. */
export async function listReceiptsToPutAway(
  rawInput: unknown,
): Promise<ActionResult<ReceiptsToPutAwayDto>> {
  return read('listReceiptsToPutAway', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => listReceiptsToPutAwayQuery(ctx, rawInput), {
      name: 'listReceiptsToPutAway',
    }),
  );
}

/** What runs low, and what each item needs. */
export async function listRunningLow(rawInput: unknown): Promise<ActionResult<RunningLowPageDto>> {
  return read('listRunningLow', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => listRunningLowQuery(ctx, rawInput), {
      name: 'listRunningLow',
    }),
  );
}

/** The numbers beside the Stock screen's tabs, for the tabs asked for. */
export async function readStockTabs(rawInput: unknown): Promise<ActionResult<StockTabsDto>> {
  return read('readStockTabs', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => readStockTabsQuery(ctx, rawInput), {
      name: 'readStockTabs',
    }),
  );
}

/** Who waits for an item, who holds it and what is due in. */
export async function readItemOrders(rawInput: unknown): Promise<ActionResult<ItemOrdersDto>> {
  return read('readItemOrders', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => readItemOrdersQuery(ctx, rawInput), {
      name: 'readItemOrders',
    }),
  );
}

/** Who supplies an item, with no rate. */
export async function listItemVendors(rawInput: unknown): Promise<ActionResult<ItemSuppliersDto>> {
  return read('listItemVendors', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => listItemVendorsQuery(ctx, rawInput), {
      name: 'listItemVendors',
    }),
  );
}

/** An item's live quotes, for a holder of `procurement.rate.read` alone. */
export async function listItemVendorRates(
  rawInput: unknown,
): Promise<ActionResult<ItemVendorRatesDto>> {
  return read('listItemVendorRates', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => listItemVendorRatesQuery(ctx, rawInput), {
      name: 'listItemVendorRates',
    }),
  );
}

/** An item's value at cost in each hub, for a holder of `finance.cost.read` alone. */
export async function readItemValue(rawInput: unknown): Promise<ActionResult<ItemValueDto>> {
  return read('readItemValue', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => readItemValueQuery(ctx, rawInput), {
      name: 'readItemValue',
    }),
  );
}

/** One hub with a page of its bins. */
export async function getHub(rawInput: unknown): Promise<ActionResult<HubPageDto>> {
  return read('getHub', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => getHubQuery(ctx, rawInput), { name: 'getHub' }),
  );
}

/** A page of a Dispatch tab. */
export async function listDispatchWork(
  rawInput: unknown,
): Promise<ActionResult<DispatchWorkPageDto>> {
  return read('listDispatchWork', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => listDispatchWorkQuery(ctx, rawInput), {
      name: 'listDispatchWork',
    }),
  );
}

/** The numbers beside the Dispatch tabs. */
export async function readDispatchTabs(rawInput: unknown): Promise<ActionResult<DispatchTabsDto>> {
  return read('readDispatchTabs', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => readDispatchTabsQuery(ctx, rawInput), {
      name: 'readDispatchTabs',
    }),
  );
}

/** The dispatches a text finds, of any age. */
export async function findDispatches(rawInput: unknown): Promise<ActionResult<DispatchFoundDto>> {
  return read('findDispatches', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => findDispatchesQuery(ctx, rawInput), {
      name: 'findDispatches',
    }),
  );
}

/** The bins each line of a dispatch is picked from. */
export async function readPickBins(rawInput: unknown): Promise<ActionResult<PickBinsDto>> {
  return read('readPickBins', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => readPickBinsQuery(ctx, rawInput), { name: 'readPickBins' }),
  );
}

/** A page of a Stock counts tab. */
export async function listCountWork(rawInput: unknown): Promise<ActionResult<CountWorkPageDto>> {
  return read('listCountWork', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => listCountWorkQuery(ctx, rawInput), {
      name: 'listCountWork',
    }),
  );
}

/** The numbers beside the Stock counts tabs. */
export async function readCountTabs(rawInput: unknown): Promise<ActionResult<CountTabsDto>> {
  return read('readCountTabs', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => readCountTabsQuery(ctx, rawInput), {
      name: 'readCountTabs',
    }),
  );
}

/** How many items differ in counts in review, for a holder of `inventory.stock.adjust` alone. */
export async function readCountDifferences(
  rawInput: unknown,
): Promise<ActionResult<CountDifferencesDto>> {
  return read('readCountDifferences', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => readCountDifferencesQuery(ctx, rawInput), {
      name: 'readCountDifferences',
    }),
  );
}
