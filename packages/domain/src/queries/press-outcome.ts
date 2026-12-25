import {
  DomainError,
  hasGrant,
  PressOutcomeDto,
  PressOutcomeInput,
  type Principal,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { getCommand } from '../command/registry';
import type { AnyCommand } from '../command/define-command';
import { checkPermission, checkPerson, storedAnswer } from '../command/run-command';
import { findIdempotentCall } from '../idempotency/store';
import { parseQueryInput } from './parse-input';

/**
 * Whether someone may run a command at all, without an input: for a permission named by the input,
 * any one it can name.
 */
function checkMayRun(
  principal: Principal,
  command: Pick<AnyCommand, 'name' | 'permission' | 'minScope'>,
): void {
  if (typeof command.permission === 'string') {
    checkPermission(principal, command.permission, command.minScope ?? 'own');
    return;
  }
  if (!command.permission.keys.some((key) => hasGrant(principal.permissions, key, 'own'))) {
    throw new DomainError('forbidden', `${principal.roleKey} may not run ${command.name}`);
  }
}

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
  const answer: unknown = storedAnswer(command, ctx.entityIds, call.response, undefined);
  return PressOutcomeDto.parse({ state: 'saved', answer });
}
