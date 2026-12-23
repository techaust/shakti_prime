'use server';

import type {
  PurchaseArrivalsDto,
  PurchaseOrdersWorthDto,
  PurchaseTabsDto,
  PurchaseWorkPageDto,
  VendorTabsDto,
  VendorWorkPageDto,
} from '@shakti/contracts';
import {
  executeQuery,
  listPurchaseWork as listPurchaseWorkQuery,
  listVendorWork as listVendorWorkQuery,
  readPurchaseArrivals as readPurchaseArrivalsQuery,
  readPurchaseOrderWorth as readPurchaseOrderWorthQuery,
  readPurchaseTabs as readPurchaseTabsQuery,
  readVendorTabs as readVendorTabsQuery,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { requestMeta, signedIn } from './support';

// Thin wrappers (docs/06-api.md §4) for the buying screens' reads (vs-buying): the session's request
// context, then the query, which parses its input and checks who may ask. The totals have an action
// of their own, which refuses anyone without procurement.rate.read.

type Query<T> = Parameters<typeof executeQuery<T>>[2];

/** Reads in the companies the person is viewing, under the action's own name. */
function read<T>(name: string, query: Query<T>): Promise<ActionResult<T>> {
  return toResult(name, async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, query, { name });
  });
}

/** A page of one view of the purchase orders, or a vendor's open orders. */
export async function listPurchaseWork(
  rawInput: unknown,
): Promise<ActionResult<PurchaseWorkPageDto>> {
  return read('listPurchaseWork', (ctx) => listPurchaseWorkQuery(ctx, rawInput));
}

/** The numbers beside the tabs of Purchase orders. */
export async function readPurchaseTabs(rawInput: unknown): Promise<ActionResult<PurchaseTabsDto>> {
  return read('readPurchaseTabs', (ctx) => readPurchaseTabsQuery(ctx, rawInput));
}

/** What a page of orders comes to with GST, for a reader of supplier rates. */
export async function readPurchaseOrderWorth(
  rawInput: unknown,
): Promise<ActionResult<PurchaseOrdersWorthDto>> {
  return read('readPurchaseOrderWorth', (ctx) => readPurchaseOrderWorthQuery(ctx, rawInput));
}

/** What came in on an order, and whom to call about the rest. */
export async function readPurchaseArrivals(
  rawInput: unknown,
): Promise<ActionResult<PurchaseArrivalsDto>> {
  return read('readPurchaseArrivals', (ctx) => readPurchaseArrivalsQuery(ctx, rawInput));
}

/** A page of one tab of the vendors. */
export async function listVendorWork(rawInput: unknown): Promise<ActionResult<VendorWorkPageDto>> {
  return read('listVendorWork', (ctx) => listVendorWorkQuery(ctx, rawInput));
}

/** The numbers beside the tabs of Vendors. */
export async function readVendorTabs(): Promise<ActionResult<VendorTabsDto>> {
  return read('readVendorTabs', (ctx) => readVendorTabsQuery(ctx));
}
