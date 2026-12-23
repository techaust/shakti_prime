'use server';

import {
  ConvertingBoardInput,
  ConvertingTeamInput,
  type ConvertingBoardDto,
  type ConvertingTeamDto,
} from '@shakti/contracts';
import {
  executeQuery,
  loadConvertingBoard as loadConvertingBoardQuery,
  loadConvertingTeam as loadConvertingTeamQuery,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { parseInput, requestMeta, signedIn, testNow } from './support';

/**
 * The Lead Converter workspace's board (`/converting`, PRD TEL-03): the converter's open leads with
 * the next-best-action list the rules make from them (docs/06-api.md §4). The calls, sizings and
 * quotes the workspace makes go through the actions of the calling, sizing and quote screens.
 */
export async function loadConvertingBoard(
  rawInput: unknown,
): Promise<ActionResult<ConvertingBoardDto>> {
  return toResult('loadConvertingBoard', async () => {
    const principal = await signedIn();
    const input = parseInput(ConvertingBoardInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      input.entityId === undefined ? { requestId } : { entityIds: [input.entityId], requestId },
      (context) => loadConvertingBoardQuery(context, input),
      { name: 'loadConvertingBoard' },
    );
  });
}

/** Converting's team as its lead opens it: each converter, counted as their own board counts them. */
export async function loadConvertingTeam(
  rawInput: unknown,
): Promise<ActionResult<ConvertingTeamDto>> {
  return toResult('loadConvertingTeam', async () => {
    const principal = await signedIn();
    const input = parseInput(ConvertingTeamInput, rawInput);
    const { requestId } = await requestMeta();
    const now = await testNow();
    return loadConvertingTeamQuery(
      principal,
      (scope, read) =>
        executeQuery(principal, { ...scope, requestId }, read, { name: 'loadConvertingTeam' }),
      input,
      now,
    );
  });
}
