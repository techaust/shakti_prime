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

/** A page of one view of the purchase orders, or a vendor's open orders. */
export async function listPurchaseWork(
  rawInput: unknown,
): Promise<ActionResult<PurchaseWorkPageDto>> {
  return toResult('listPurchaseWork', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => listPurchaseWorkQuery(ctx, rawInput), {
      name: 'listPurchaseWork',
    });
  });
}

/** The numbers beside the tabs of Purchase orders. */
export async function readPurchaseTabs(rawInput: unknown): Promise<ActionResult<PurchaseTabsDto>> {
  return toResult('readPurchaseTabs', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => readPurchaseTabsQuery(ctx, rawInput), {
      name: 'readPurchaseTabs',
    });
  });
}

/** What a page of orders comes to with GST, for a reader of supplier rates. */
export async function readPurchaseOrderWorth(
  rawInput: unknown,
): Promise<ActionResult<PurchaseOrdersWorthDto>> {
  return toResult('readPurchaseOrderWorth', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (ctx) => readPurchaseOrderWorthQuery(ctx, rawInput),
      { name: 'readPurchaseOrderWorth' },
    );
  });
}

/** What came in on an order, and whom to call about the rest. */
export async function readPurchaseArrivals(
  rawInput: unknown,
): Promise<ActionResult<PurchaseArrivalsDto>> {
  return toResult('readPurchaseArrivals', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (ctx) => readPurchaseArrivalsQuery(ctx, rawInput),
      { name: 'readPurchaseArrivals' },
    );
  });
}

/** A page of one tab of the vendors. */
export async function listVendorWork(rawInput: unknown): Promise<ActionResult<VendorWorkPageDto>> {
  return toResult('listVendorWork', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => listVendorWorkQuery(ctx, rawInput), {
      name: 'listVendorWork',
    });
  });
}

/** The numbers beside the tabs of Vendors. */
export async function readVendorTabs(): Promise<ActionResult<VendorTabsDto>> {
  return toResult('readVendorTabs', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => readVendorTabsQuery(ctx), {
      name: 'readVendorTabs',
    });
  });
}
