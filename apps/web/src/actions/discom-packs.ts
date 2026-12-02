'use server';

import {
  ListDiscomPacksInput,
  PrepareDiscomPackInput,
  type DiscomPackDto,
  type DiscomPackListDto,
} from '@shakti/contracts';
import {
  executeCommand,
  executeQuery,
  listDiscomPacks as listDiscomPacksQuery,
  prepareDiscomPack as prepareDiscomPackCommand,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn } from './support';

// Thin wrappers (docs/06-api.md §4) for J10's packs for the electricity company on the Subsidy
// tab: parse → request context → command or query → DTO, each in a request narrowed to the company
// the input names. The PDF opens with `openFile`, which the pack's row security decides.

/** A project's packs, every gate's, newest first. */
export async function listDiscomPacks(
  rawInput: unknown,
): Promise<ActionResult<DiscomPackListDto>> {
  return toResult('listDiscomPacks', async () => {
    const principal = await signedIn();
    const input = parseInput(ListDiscomPacksInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => listDiscomPacksQuery(context, input),
      { name: 'listDiscomPacks' },
    );
  });
}

/** Prepare the pack: a new pack of a gate at its project's stage, printed by the render worker. */
export async function prepareDiscomPack(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<DiscomPackDto>> {
  return toResult('prepareDiscomPack', async () => {
    const principal = await signedIn();
    const input = parseInput(PrepareDiscomPackInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      prepareDiscomPackCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}
