'use server';

import {
  ExportInventoryReportInput,
  type BackordersDto,
  type InventoryHomeDto,
  type InventoryReportExportDto,
  type MovementsDto,
  type PurchaseOrderReportDto,
  type StockAgeingDto,
  type StockOnHandDto,
} from '@shakti/contracts';
import {
  executeCommand,
  executeQuery,
  exportInventoryReport as exportCommand,
  readBackorders as readBackordersQuery,
  readInventoryHome as readHomeQuery,
  readMovements as readMovementsQuery,
  readPurchaseOrderReport as readOrdersQuery,
  readStockAgeing as readAgeingQuery,
  readStockOnHand as readOnHandQuery,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { parseInput, requestMeta, signedIn, unkeyedOptions } from './support';

// H4 the Inventory home and the stock reports (docs/03-roadmap-appendix/phase3.md §8.2): each read
// runs under the caller's own grants on the reader pool, and the download is the audited
// `inventory.report.export`.

/** One company's figures of the Inventory home, those the screen asks for. */
export async function readInventoryHome(
  rawInput: unknown,
): Promise<ActionResult<InventoryHomeDto>> {
  return toResult('readInventoryHome', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (c) => readHomeQuery(c, rawInput), {
      name: 'readInventoryHome',
    });
  });
}

/** Report 1: stock on hand per hub and category, a page of items at a time. */
export async function readStockOnHand(rawInput: unknown): Promise<ActionResult<StockOnHandDto>> {
  return toResult('readStockOnHand', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (c) => readOnHandQuery(c, rawInput), {
      name: 'readStockOnHand',
    });
  });
}

/** Report 2: movements by reason over a period, or one reason's movements. */
export async function readMovements(rawInput: unknown): Promise<ActionResult<MovementsDto>> {
  return toResult('readMovements', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (c) => readMovementsQuery(c, rawInput), {
      name: 'readMovements',
    });
  });
}

/** Report 3: ageing, oldest movement first. */
export async function readStockAgeing(rawInput: unknown): Promise<ActionResult<StockAgeingDto>> {
  return toResult('readStockAgeing', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (c) => readAgeingQuery(c, rawInput), {
      name: 'readStockAgeing',
    });
  });
}

/** Report 4: backorders, oldest first. */
export async function readBackorders(rawInput: unknown): Promise<ActionResult<BackordersDto>> {
  return toResult('readBackorders', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (c) => readBackordersQuery(c, rawInput), {
      name: 'readBackorders',
    });
  });
}

/** Report 5: purchase orders against receipts per vendor, or the orders overdue. */
export async function readPurchaseOrderReport(
  rawInput: unknown,
): Promise<ActionResult<PurchaseOrderReportDto>> {
  return toResult('readPurchaseOrderReport', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (c) => readOrdersQuery(c, rawInput), {
      name: 'readPurchaseOrderReport',
    });
  });
}

/**
 * A stock report's audited download (`inventory.report.export`). No idempotency key is kept, so
 * no answer is kept to be given again: each download reads under the caller's grants of the day.
 */
export async function exportInventoryReport(
  rawInput: unknown,
  sentWith?: unknown,
): Promise<ActionResult<InventoryReportExportDto>> {
  return toResult('exportInventoryReport', async () => {
    const principal = await signedIn();
    const input = parseInput(ExportInventoryReportInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      exportCommand,
      input,
      unkeyedOptions(meta, sentWith),
    );
  });
}
