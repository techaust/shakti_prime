import { PressOutcomeDto, PressOutcomeInput } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { getCommand } from '../command/registry';
import { checkMayRun, checkPerson, storedAnswer } from '../command/run-command';
import { findIdempotentCall } from '../idempotency/store';
import { parseQueryInput } from './parse-input';

/**
 * What became of a person's own press whose answer never arrived (docs/06-api.md §1): the page asks
 * by the key it pressed with, before it says that something was saved or was not. Only their own
 * keys are looked up, and the answer is read again as a repeat of the press would read it: through
 * the command's DTO, for someone who may still run it in a company they still have.
 */
export async function readPressOutcome(
  ctx: Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>,
  rawInput: unknown,
): Promise<PressOutcomeDto> {
  const query = 'press.outcome';
  const { key } = parseQueryInput(PressOutcomeInput, rawInput, query);
  checkPerson(ctx.principal, query);
  const call = await findIdempotentCall(ctx.tx, ctx.principal.id, key);
  if (call === undefined) return { state: 'none' };
  if (call === 'running') return { state: 'running' };
  const command = getCommand(call.command);
  checkMayRun(ctx.principal, command);
  return PressOutcomeDto.parse({
    state: 'saved',
    answer: storedAnswer(command, ctx.entityIds, call.response, undefined),
  });
}
