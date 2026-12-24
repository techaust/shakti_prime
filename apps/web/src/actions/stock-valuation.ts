'use server';

import {
  ListStockValuationChecksInput,
  ReadStockValuationHistoryInput,
  RecordStockValuationInput,
  ReviseStockValuationInput,
  type StockValuationCheckDto,
  type StockValuationCheckPageDto,
  type StockValuationHistoryDto,
  ReadMonthStockValueInput,
  type MonthStockValueDto,
} from '@shakti/contracts';
import {
  executeCommand,
  executeQuery,
  listStockValuationChecks as listChecksQuery,
  readStockValuationHistory as readHistoryQuery,
  recordStockValuation as recordCommand,
  reviseStockValuation as reviseCommand,
  type AnyCommand,
  readMonthStockValue as readMonthStockValueQuery,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn, type Schema } from './support';

// FN4 stock valuation reconciliation (docs/03-roadmap-appendix/phase5.md §7.3): the month-end
// stock check's screen, each call in a request narrowed to the company named. Values are read only
// through the two queries, which ask finance.cost.read, as the table's policy does.

async function companyCommand(
  action: string,
  schema: Schema<{ entityId: number }>,
  command: AnyCommand,
  rawInput: unknown,
  idempotencyKey: unknown,
): Promise<ActionResult<StockValuationCheckDto>> {
  return toResult(action, async () => {
    const principal = await signedIn();
    const input = parseInput(schema, rawInput);
    const meta = await requestMeta();
    return (await executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      command,
      input,
      commandOptions(meta, idempotencyKey),
    )) as StockValuationCheckDto;
  });
}

/** A company's checked months, newest first, a page at a time. */
export async function listStockValuationChecks(
  rawInput: unknown,
): Promise<ActionResult<StockValuationCheckPageDto>> {
  return toResult('listStockValuationChecks', async () => {
    const principal = await signedIn();
    const input = parseInput(ListStockValuationChecksInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => listChecksQuery(context, input),
      { name: 'listStockValuationChecks' },
    );
  });
}

/** One month's check: every version, newest first. */
export async function readStockValuationHistory(
  rawInput: unknown,
): Promise<ActionResult<StockValuationHistoryDto>> {
  return toResult('readStockValuationHistory', async () => {
    const principal = await signedIn();
    const input = parseInput(ReadStockValuationHistoryInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readHistoryQuery(context, input),
      { name: 'readStockValuationHistory' },
    );
  });
}

export async function recordStockValuation(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<StockValuationCheckDto>> {
  return companyCommand(
    'recordStockValuation',
    RecordStockValuationInput,
    recordCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function reviseStockValuation(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<StockValuationCheckDto>> {
  return companyCommand(
    'reviseStockValuation',
    ReviseStockValuationInput,
    reviseCommand,
    rawInput,
    idempotencyKey,
  );
}

/** What the stock was worth here at the end of a month, before the month is recorded. */
export async function readMonthStockValue(
  rawInput: unknown,
): Promise<ActionResult<MonthStockValueDto>> {
  return toResult('readMonthStockValue', async () => {
    const principal = await signedIn();
    const input = parseInput(ReadMonthStockValueInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readMonthStockValueQuery(context, input),
      { name: 'readMonthStockValue' },
    );
  });
}
