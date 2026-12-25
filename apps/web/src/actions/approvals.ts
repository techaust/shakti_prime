'use server';

import {
  ApprovalsQueueInput,
  PaperToCheckInput,
  type ApprovalsQueueDto,
  type PaperToCheckDto,
} from '@shakti/contracts';
import { executeQuery, readApprovalsQueue, readPaperToCheck } from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { parseInput, requestMeta, signedIn } from './support';

/*
 * Papers and approvals (docs/runs/phase7/vs-visits.md): both lists over every company chosen in the
 * top bar, and one paper beside its form. What each row offers is done by the commands the
 * project's own page uses.
 */

/** A page of what the person does, or of what others do, with the counts of both. */
export async function loadApprovalsQueue(
  rawInput: unknown,
): Promise<ActionResult<ApprovalsQueueDto>> {
  return toResult('loadApprovalsQueue', async () => {
    const principal = await signedIn();
    const input = parseInput(ApprovalsQueueInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: principal.entityIds, requestId },
      (context) => readApprovalsQueue(context, input),
      { name: 'loadApprovalsQueue' },
    );
  });
}

/** One paper waiting for a check, and the paper after it. */
export async function loadPaperToCheck(rawInput: unknown): Promise<ActionResult<PaperToCheckDto>> {
  return toResult('loadPaperToCheck', async () => {
    const principal = await signedIn();
    const input = parseInput(PaperToCheckInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: principal.entityIds, requestId },
      (context) => readPaperToCheck(context, input),
      { name: 'loadPaperToCheck' },
    );
  });
}
