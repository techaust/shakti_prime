'use server';

import {
  GetProjectInput,
  PrepareHandoverKitInput,
  RenewCmcInput,
  type CmcRenewedDto,
  type HandoverKitRequestDto,
  type ProjectHandoverDto,
} from '@shakti/contracts';
import {
  executeCommand,
  executeQuery,
  getProjectHandover as getProjectHandoverQuery,
  prepareHandoverKit as prepareHandoverKitCommand,
  renewCmc as renewCmcCommand,
  type AnyCommand,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn, type Schema } from './support';

// Thin wrappers (docs/06-api.md §4) for J11's screens: the project page's Handover tab and
// Projects' maintenance contracts (`handover.ts` is the CRM's lead handover). Each runs in a request
// narrowed to the company the input names.

async function companyCommand<T>(
  action: string,
  schema: Schema<{ entityId: number }>,
  command: AnyCommand,
  rawInput: unknown,
  idempotencyKey: unknown,
): Promise<ActionResult<T>> {
  return toResult(action, async () => {
    const principal = await signedIn();
    const input = parseInput(schema, rawInput);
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

/** The Handover tab of one project. */
export async function getProjectHandover(
  rawInput: unknown,
): Promise<ActionResult<ProjectHandoverDto>> {
  return toResult('getProjectHandover', async () => {
    const principal = await signedIn();
    const input = parseInput(GetProjectInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => getProjectHandoverQuery(context, input),
      { name: 'getProjectHandover' },
    );
  });
}

/** `projects.handover.kit.prepare`: the kit printed again. */
export async function prepareHandoverKit(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<HandoverKitRequestDto>> {
  return companyCommand(
    'prepareHandoverKit',
    PrepareHandoverKitInput,
    prepareHandoverKitCommand,
    rawInput,
    idempotencyKey,
  );
}

/** `projects.cmc.renew`: a due or expired term renewed for 1 to 5 years. */
export async function renewCmc(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<CmcRenewedDto>> {
  return companyCommand('renewCmc', RenewCmcInput, renewCmcCommand, rawInput, idempotencyKey);
}
