'use server';

import {
  AnswerReturnInput,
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
  type ReturnSheetDto,
  type ReturnSourceDto,
  type SurplusChangedDto,
  type SurplusSuggestionsDto,
} from '@shakti/contracts';
import {
  answerReturn as answerReturnCommand,
  cancelReturn as cancelReturnCommand,
  createReturn as createReturnCommand,
  disposeReturn as disposeReturnCommand,
  executeCommand,
  executeQuery,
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
import {
  commandOptions,
  parseInput,
  readAsHeld,
  requestMeta,
  signedInIn,
  type Schema,
} from './support';

// Thin wrappers (docs/06-api.md §4) for returns and leftover stock (docs/03-roadmap-appendix/
// phase3.md §9.1): parse → the person as they act in the record's company → command or query → DTO.
// Over all their companies a person can do there what they can with that company chosen, no more and
// no less. No answer carries a cost; a supplier return's value comes only from its sheet, and only for a holder of procurement.rate.read.

async function run<T>(
  name: string,
  schema: Schema<{ entityId: number }>,
  command: AnyCommand,
  rawInput: unknown,
  idempotencyKey: unknown,
): Promise<ActionResult<T>> {
  return toResult(name, async () => {
    const input = parseInput(schema, rawInput);
    const principal = await signedInIn(input.entityId);
    const meta = await requestMeta();
    return (await executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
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

export async function answerReturn(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ReturnChangedDto>> {
  return run('answerReturn', AnswerReturnInput, answerReturnCommand, rawInput, idempotencyKey);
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

/** One return's sheet. */
export async function readReturnSheet(rawInput: unknown): Promise<ActionResult<ReturnSheetDto>> {
  return readAsHeld('readReturnSheet', rawInput, (who, within) =>
    executeQuery(who, within, (c) => readReturnSheetQuery(c, rawInput), {
      name: 'readReturnSheet',
    }),
  );
}

/** What a new return may take back from a dispatch or a receipt. */
export async function readReturnSource(rawInput: unknown): Promise<ActionResult<ReturnSourceDto>> {
  return readAsHeld('readReturnSource', rawInput, (who, within) =>
    executeQuery(who, within, (c) => readReturnSourceQuery(c, rawInput), {
      name: 'readReturnSource',
    }),
  );
}

/** The leftover stock of some items, where they are reserved or picked. */
export async function listSurplusSuggestions(
  rawInput: unknown,
): Promise<ActionResult<SurplusSuggestionsDto>> {
  return readAsHeld('listSurplusSuggestions', rawInput, (who, within) =>
    executeQuery(who, within, (c) => listSuggestionsQuery(c, rawInput), {
      name: 'listSurplusSuggestions',
    }),
  );
}
