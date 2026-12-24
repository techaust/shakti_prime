'use server';

import { PressOutcomeInput, type PressOutcomeDto } from '@shakti/contracts';
import { executeQuery, readPressOutcome } from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { parseInput, requestMeta, signedInQuietly } from './support';

/**
 * What became of the caller's own press whose answer never arrived, by the key it was made with.
 * The page asks by itself, so it does not extend the session.
 */
export async function pressOutcome(rawInput: unknown): Promise<ActionResult<PressOutcomeDto>> {
  return toResult('pressOutcome', async () => {
    const principal = await signedInQuietly();
    const input = parseInput(PressOutcomeInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: principal.entityIds, requestId },
      (context) => readPressOutcome(context, input),
      // Where the keys are written: a copy a moment behind would say that nothing was saved.
      { name: 'pressOutcome', pool: 'app_user' },
    );
  });
}
