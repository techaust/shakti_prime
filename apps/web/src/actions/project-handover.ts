'use server';

import {
  CmcRegisterCountsInput,
  GetProjectInput,
  ListCmcRegisterInput,
  PrepareHandoverKitInput,
  RenewCmcInput,
  type CmcRegisterCountsDto,
  type CmcRegisterPageDto,
  type CmcRenewedDto,
  type HandoverKitRequestDto,
  type ProjectHandoverDto,
} from '@shakti/contracts';
import {
  cmcRegisterCounts as cmcRegisterCountsQuery,
  executeCommand,
  executeQuery,
  getProjectHandover as getProjectHandoverQuery,
  listCmcRegister as listCmcRegisterQuery,
  prepareHandoverKit as prepareHandoverKitCommand,
  renewCmc as renewCmcCommand,
  type AnyCommand,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn, type Schema } from './support';

// Thin wrappers (docs/06-api.md §4) for J11's screens: the project page's Handover tab and
// Projects › CMC register (`handover.ts` is the CRM's lead handover). Each runs in a request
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

/** The CMC register's page of one state. */
export async function listCmcRegister(
  rawInput: unknown,
): Promise<ActionResult<CmcRegisterPageDto>> {
  return toResult('listCmcRegister', async () => {
    const principal = await signedIn();
    const input = parseInput(ListCmcRegisterInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => listCmcRegisterQuery(context, input),
      { name: 'listCmcRegister' },
    );
  });
}

/** The CMC register's counts by state. */
export async function cmcRegisterCounts(
  rawInput: unknown,
): Promise<ActionResult<CmcRegisterCountsDto>> {
  return toResult('cmcRegisterCounts', async () => {
    const principal = await signedIn();
    const input = parseInput(CmcRegisterCountsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => cmcRegisterCountsQuery(context, input),
      { name: 'cmcRegisterCounts' },
    );
  });
}
