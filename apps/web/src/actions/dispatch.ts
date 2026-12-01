'use server';

import {
  CancelDispatchInput,
  CreateDispatchInput,
  DeliverDispatchInput,
  DepartDispatchInput,
  PickDispatchInput,
  ReadyDispatchInput,
  RecordEwayBillInput,
  type DispatchChangedDto,
  type DispatchListDto,
  type DispatchPickedDto,
  type DispatchRowDto,
  type DispatchScanDto,
  type DispatchSheetDto,
  type EwayBillRecordedDto,
  type OrderDispatchesDto,
} from '@shakti/contracts';
import {
  cancelDispatch as cancelCommand,
  createDispatch as createCommand,
  deliverDispatch as deliverCommand,
  departDispatch as departCommand,
  executeCommand,
  executeQuery,
  listDispatches as listDispatchesQuery,
  listLapsingDispatches as listLapsingQuery,
  listOrderDispatches as listOrderDispatchesQuery,
  pickDispatch as pickCommand,
  readDispatchSheet as readSheetQuery,
  readyDispatch as readyCommand,
  resolveDispatchScan as resolveScanQuery,
  recordEwayBill as recordEwayCommand,
  type AnyCommand,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn, type Schema } from './support';

// Thin wrappers (docs/06-api.md §4) for dispatches (docs/03-roadmap-appendix/phase3.md §8.1):
// parse → request context → command or query → DTO. No answer carries a cost: a transfer's
// consignment value comes only from the sheet, and only for a holder of finance.cost.read.

async function run<T>(
  name: string,
  schema: Schema<unknown>,
  command: AnyCommand,
  rawInput: unknown,
  idempotencyKey: unknown,
): Promise<ActionResult<T>> {
  return toResult(name, async () => {
    const principal = await signedIn();
    const input = parseInput(schema, rawInput);
    const meta = await requestMeta();
    return (await executeCommand(
      principal,
      { requestId: meta.requestId },
      command,
      input,
      commandOptions(meta, idempotencyKey),
    )) as T;
  });
}

export async function createDispatch(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<DispatchChangedDto>> {
  return run('createDispatch', CreateDispatchInput, createCommand, rawInput, idempotencyKey);
}

export async function pickDispatch(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<DispatchPickedDto>> {
  return run('pickDispatch', PickDispatchInput, pickCommand, rawInput, idempotencyKey);
}

export async function readyDispatch(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<DispatchChangedDto>> {
  return run('readyDispatch', ReadyDispatchInput, readyCommand, rawInput, idempotencyKey);
}

export async function recordEwayBill(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<EwayBillRecordedDto>> {
  return run('recordEwayBill', RecordEwayBillInput, recordEwayCommand, rawInput, idempotencyKey);
}

export async function departDispatch(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<DispatchChangedDto>> {
  return run('departDispatch', DepartDispatchInput, departCommand, rawInput, idempotencyKey);
}

export async function deliverDispatch(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<DispatchChangedDto>> {
  return run('deliverDispatch', DeliverDispatchInput, deliverCommand, rawInput, idempotencyKey);
}

export async function cancelDispatch(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<DispatchChangedDto>> {
  return run('cancelDispatch', CancelDispatchInput, cancelCommand, rawInput, idempotencyKey);
}

/** One company's dispatches in one section, a page at a time. */
export async function listDispatches(rawInput: unknown): Promise<ActionResult<DispatchListDto>> {
  return toResult('listDispatches', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (c) => listDispatchesQuery(c, rawInput), {
      name: 'listDispatches',
    });
  });
}

/** The company's dispatches on the road whose e-way bill lapses soon or has lapsed. */
export async function listLapsingDispatches(
  rawInput: unknown,
): Promise<ActionResult<DispatchRowDto[]>> {
  return toResult('listLapsingDispatches', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (c) => listLapsingQuery(c, rawInput), {
      name: 'listLapsingDispatches',
    });
  });
}

/** One dispatch's sheet. */
export async function readDispatchSheet(
  rawInput: unknown,
): Promise<ActionResult<DispatchSheetDto>> {
  return toResult('readDispatchSheet', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (c) => readSheetQuery(c, rawInput), {
      name: 'readDispatchSheet',
    });
  });
}

/** An order's Dispatch tab. */
export async function listOrderDispatches(
  rawInput: unknown,
): Promise<ActionResult<OrderDispatchesDto>> {
  return toResult('listOrderDispatches', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (c) => listOrderDispatchesQuery(c, rawInput), {
      name: 'listOrderDispatches',
    });
  });
}

/** What a code scanned on the picking screen is for one line. */
export async function resolveDispatchScan(
  rawInput: unknown,
): Promise<ActionResult<DispatchScanDto>> {
  return toResult('resolveDispatchScan', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (c) => resolveScanQuery(c, rawInput), {
      name: 'resolveDispatchScan',
    });
  });
}
