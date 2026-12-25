'use server';

import {
  SetTargetInput,
  TargetsGridInput,
  TeamProgressInput,
  type MyProgressDto,
  type TargetDto,
  type TargetsGridDto,
  type TeamProgressDto,
} from '@shakti/contracts';
import {
  executeCommand,
  executeQuery,
  myProgress as myProgressQuery,
  setTarget as setTargetCommand,
  targetsGrid as targetsGridQuery,
  teamProgress as teamProgressQuery,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import {
  commandOptions,
  parseInput,
  requestMeta,
  sessionSectionEntities,
  signedIn,
  signedInIn,
  testNow,
} from './support';

/**
 * A team lead, the GM or an Executive sets a caller's or a team's target, as they act in that
 * company: a manager of one who leads a team in another holds in each the rights they have there.
 */
export async function setTarget(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<TargetDto>> {
  return toResult('setTarget', async () => {
    const input = parseInput(SetTargetInput, rawInput);
    const principal = await signedInIn(input.entityId);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      setTargetCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** What the Targets page of one company shows, to the person as they act there. */
export async function targetsGrid(rawInput: unknown): Promise<ActionResult<TargetsGridDto>> {
  return toResult('targetsGrid', async () => {
    const input = parseInput(TargetsGridInput, rawInput);
    const principal = await signedInIn(input.entityId);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => targetsGridQuery(context, input),
      { name: 'targetsGrid' },
    );
  });
}

/**
 * The signed-in person's targets and progress in each company where they are a caller, as they
 * act there. The companies come from the session, not from the caller's arguments.
 */
export async function myProgress(): Promise<ActionResult<MyProgressDto[]>> {
  return toResult('myProgress', async () => {
    const entityIds = await sessionSectionEntities('caller', 'converter');
    const { requestId } = await requestMeta();
    const now = await testNow();
    const parts = await Promise.all(
      entityIds.map(async (entityId) => {
        const principal = await signedInIn(entityId);
        return executeQuery(
          principal,
          { entityIds: [entityId], requestId },
          (context) => myProgressQuery(context, {}, now),
          { name: 'myProgress' },
        );
      }),
    );
    return parts.flat();
  });
}

/**
 * A team lead's team progress and leaderboard for a period. A request for one company acts with
 * the caller's team there (AUDIT M24), which the database's team scope needs to count a team.
 */
export async function teamProgress(rawInput: unknown): Promise<ActionResult<TeamProgressDto[]>> {
  return toResult('teamProgress', async () => {
    const input = parseInput(TeamProgressInput, rawInput);
    const principal =
      input.entityId === undefined ? await signedIn() : await signedInIn(input.entityId);
    const { requestId } = await requestMeta();
    const now = await testNow();
    return executeQuery(
      principal,
      input.entityId === undefined ? { requestId } : { entityIds: [input.entityId], requestId },
      (context) => teamProgressQuery(context, input, now),
      { name: 'teamProgress' },
    );
  });
}
