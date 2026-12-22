'use server';

import {
  CancelReturnInput,
  CreateReturnInput,
  DisposeReturnInput,
  LogSurplusInput,
  ReceiveReturnInput,
  ReuseSurplusInput,
  ScrapSurplusInput,
  SendReturnInput,
  UnholdSurplusInput,
  UpdateReturnInput,
  type ReturnChangedDto,
  type ReturnListDto,
  type ReturnSheetDto,
  type ReturnSourceDto,
  type SurplusChangedDto,
  type SurplusListDto,
  type SurplusSuggestionsDto,
} from '@shakti/contracts';
import {
  cancelReturn as cancelReturnCommand,
  createReturn as createReturnCommand,
  disposeReturn as disposeReturnCommand,
  executeCommand,
  executeQuery,
  findDeliveredDispatch as findDeliveredDispatchQuery,
  listReturns as listReturnsQuery,
  listSurplus as listSurplusQuery,
  listSurplusSuggestions as listSuggestionsQuery,
  logSurplus as logSurplusCommand,
  readReturnSheet as readReturnSheetQuery,
  readReturnSource as readReturnSourceQuery,
  receiveReturn as receiveReturnCommand,
  reuseSurplus as reuseSurplusCommand,
  scrapSurplus as scrapSurplusCommand,
  sendReturn as sendReturnCommand,
  unholdSurplus as unholdSurplusCommand,
  updateReturn as updateReturnCommand,
  type AnyCommand,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn, type Schema } from './support';

// Thin wrappers (docs/06-api.md §4) for returns and leftover stock (docs/03-roadmap-appendix/
// phase3.md §9.1): parse → request context → command or query → DTO. No answer carries a cost; a
// supplier return's value comes only from its sheet, and only for a holder of procurement.rate.read.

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

export async function createReturn(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ReturnChangedDto>> {
  return run('createReturn', CreateReturnInput, createReturnCommand, rawInput, idempotencyKey);
}

export async function updateReturn(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ReturnChangedDto>> {
  return run('updateReturn', UpdateReturnInput, updateReturnCommand, rawInput, idempotencyKey);
}

export async function receiveReturn(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ReturnChangedDto>> {
  return run('receiveReturn', ReceiveReturnInput, receiveReturnCommand, rawInput, idempotencyKey);
}

export async function disposeReturn(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ReturnChangedDto>> {
  return run('disposeReturn', DisposeReturnInput, disposeReturnCommand, rawInput, idempotencyKey);
}

export async function sendReturn(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ReturnChangedDto>> {
  return run('sendReturn', SendReturnInput, sendReturnCommand, rawInput, idempotencyKey);
}

export async function cancelReturn(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ReturnChangedDto>> {
  return run('cancelReturn', CancelReturnInput, cancelReturnCommand, rawInput, idempotencyKey);
}

export async function logSurplus(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SurplusChangedDto>> {
  return run('logSurplus', LogSurplusInput, logSurplusCommand, rawInput, idempotencyKey);
}

export async function reuseSurplus(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SurplusChangedDto>> {
  return run('reuseSurplus', ReuseSurplusInput, reuseSurplusCommand, rawInput, idempotencyKey);
}

export async function unholdSurplus(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SurplusChangedDto>> {
  return run('unholdSurplus', UnholdSurplusInput, unholdSurplusCommand, rawInput, idempotencyKey);
}

export async function scrapSurplus(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SurplusChangedDto>> {
  return run('scrapSurplus', ScrapSurplusInput, scrapSurplusCommand, rawInput, idempotencyKey);
}

/** One company's returns in one section, a page at a time. */
export async function listReturns(rawInput: unknown): Promise<ActionResult<ReturnListDto>> {
  return toResult('listReturns', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (c) => listReturnsQuery(c, rawInput), {
      name: 'listReturns',
    });
  });
}

/** One return's sheet. */
export async function readReturnSheet(rawInput: unknown): Promise<ActionResult<ReturnSheetDto>> {
  return toResult('readReturnSheet', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (c) => readReturnSheetQuery(c, rawInput), {
      name: 'readReturnSheet',
    });
  });
}

/** What a new return may take back from a dispatch or a receipt. */
export async function readReturnSource(rawInput: unknown): Promise<ActionResult<ReturnSourceDto>> {
  return toResult('readReturnSource', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (c) => readReturnSourceQuery(c, rawInput), {
      name: 'readReturnSource',
    });
  });
}

/** One company's leftover stock, a page at a time. */
export async function listSurplus(rawInput: unknown): Promise<ActionResult<SurplusListDto>> {
  return toResult('listSurplus', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (c) => listSurplusQuery(c, rawInput), {
      name: 'listSurplus',
    });
  });
}

/** The leftover stock of some items, where they are reserved or picked. */
export async function listSurplusSuggestions(
  rawInput: unknown,
): Promise<ActionResult<SurplusSuggestionsDto>> {
  return toResult('listSurplusSuggestions', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (c) => listSuggestionsQuery(c, rawInput), {
      name: 'listSurplusSuggestions',
    });
  });
}

/** A delivered dispatch of the company by its number. */
export async function findDeliveredDispatch(
  rawInput: unknown,
): Promise<ActionResult<{ dispatchId: string | null }>> {
  return toResult('findDeliveredDispatch', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (c) => findDeliveredDispatchQuery(c, rawInput), {
      name: 'findDeliveredDispatch',
    });
  });
}
