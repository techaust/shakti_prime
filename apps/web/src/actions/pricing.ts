'use server';

import {
  ApprovePriceListInput,
  ArchivePriceListInput,
  CreatePriceListInput,
  SetPriceInput,
  type PriceChangePageDto,
  type PricedItemPageDto,
  type PricedKitPageDto,
  type PriceListDto,
  type PriceListItemDto,
  type PriceListOverviewDto,
  type PriceSheetDto,
  type PricesOnListsDto,
  type UnpricedCountDto,
} from '@shakti/contracts';
import {
  approvePriceList as approvePriceListCommand,
  archivePriceList as archivePriceListCommand,
  countUnpriced as countUnpricedQuery,
  createPriceList as createPriceListCommand,
  executeCommand,
  executeQuery,
  listPriceChanges as listPriceChangesQuery,
  listPricedItems as listPricedItemsQuery,
  listPricedKits as listPricedKitsQuery,
  readPriceLists as readPriceListsQuery,
  readPriceSheet as readPriceSheetQuery,
  readPricesOnLists as readPricesOnListsQuery,
  requestCoversAllCompanies,
  setPrice as setPriceCommand,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn } from './support';

/** Thin wrapper (docs/06-api.md §4): parse → request context → command → DTO. */
export async function setPrice(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<PriceListItemDto>> {
  return toResult('setPrice', async () => {
    const principal = await signedIn();
    const input = parseInput(SetPriceInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { requestId: meta.requestId },
      setPriceCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** Prices and items: the items with every tier's price in use, a page at a time. */
export async function listPricedItems(rawInput: unknown): Promise<ActionResult<PricedItemPageDto>> {
  return toResult('listPricedItems', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (context) => listPricedItemsQuery(context, rawInput),
      { name: 'listPricedItems' },
    );
  });
}

/** Prices and items › Kits: the kits with every tier's price in use, a page at a time. */
export async function listPricedKits(rawInput: unknown): Promise<ActionResult<PricedKitPageDto>> {
  return toResult('listPricedKits', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (context) => listPricedKitsQuery(context, rawInput),
      { name: 'listPricedKits' },
    );
  });
}

/** Prices and items › Price lists: each list with how many items and kits it leaves out. */
export async function readPriceLists(
  rawInput: unknown,
): Promise<ActionResult<PriceListOverviewDto>> {
  return toResult('readPriceLists', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (context) => readPriceListsQuery(context, rawInput),
      { name: 'readPriceLists' },
    );
  });
}

/** One price list typed down, held against the prices of today, a page at a time. */
export async function readPriceSheet(rawInput: unknown): Promise<ActionResult<PriceSheetDto>> {
  return toResult('readPriceSheet', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (context) => readPriceSheetQuery(context, rawInput),
      { name: 'readPriceSheet' },
    );
  });
}

/** One item's or kit's price today, and on every list that may still change. */
export async function readPricesOnLists(
  rawInput: unknown,
): Promise<ActionResult<PricesOnListsDto>> {
  return toResult('readPricesOnLists', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (context) => readPricesOnListsQuery(context, rawInput),
      { name: 'readPricesOnLists' },
    );
  });
}

/** A draft price list for a tier, from a date, holding a copy of the live prices. */
export async function createPriceList(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<PriceListDto>> {
  return toResult('createPriceList', async () => {
    const principal = await signedIn();
    const input = parseInput(CreatePriceListInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { requestId: meta.requestId },
      createPriceListCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** A draft becomes its tier's list from its start date. */
export async function approvePriceList(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<PriceListDto>> {
  return toResult('approvePriceList', async () => {
    const principal = await signedIn();
    const input = parseInput(ApprovePriceListInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { requestId: meta.requestId },
      approvePriceListCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** How many items and kits have no price on a list, for the question that approves it. */
export async function countUnpriced(rawInput: unknown): Promise<ActionResult<UnpricedCountDto>> {
  return toResult('countUnpriced', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (context) => countUnpricedQuery(context, rawInput),
      { name: 'countUnpriced' },
    );
  });
}

/** The price history of one item or kit, newest first. */
export async function listPriceChanges(
  rawInput: unknown,
): Promise<ActionResult<PriceChangePageDto>> {
  return toResult('listPriceChanges', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (context) => listPriceChangesQuery(context, rawInput),
      { name: 'listPriceChanges' },
    );
  });
}

/** Whether the caller acts for every company now, as a list for all companies needs. */
export async function readCoversAllCompanies(): Promise<ActionResult<boolean>> {
  return toResult('readCoversAllCompanies', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (context) => requestCoversAllCompanies(context), {
      name: 'readCoversAllCompanies',
    });
  });
}

/** Withdraws a draft or a scheduled list. */
export async function archivePriceList(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<PriceListDto>> {
  return toResult('archivePriceList', async () => {
    const principal = await signedIn();
    const input = parseInput(ArchivePriceListInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { requestId: meta.requestId },
      archivePriceListCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}
