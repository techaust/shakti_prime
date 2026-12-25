'use server';

import {
  AddCostLineInput,
  ChecklistsInput,
  ContractorsInput,
  ProjectCostsInput,
  ProjectQcInput,
  PublishChecklistInput,
  RejectQcInput,
  ReverseCostLineInput,
  SignoffQcInput,
  SubmitQcInput,
  type ChecklistDto,
  type ChecklistsDto,
  type ContractorsDto,
  type CostLineDto,
  type ProjectCostsDto,
  type ProjectQcDto,
  type QcInspectionDto,
  type SignedOffQcDto,
} from '@shakti/contracts';
import {
  addCostLine as addCostLineCommand,
  executeCommand,
  executeQuery,
  getProjectCosts as getProjectCostsQuery,
  getProjectQc as getProjectQcQuery,
  listChecklists as listChecklistsQuery,
  listContractors as listContractorsQuery,
  publishChecklist as publishChecklistCommand,
  rejectQc as rejectQcCommand,
  reverseCostLine as reverseCostLineCommand,
  signoffQc as signoffQcCommand,
  submitQc as submitQcCommand,
  type AnyCommand,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn, type Schema } from './support';

// Thin wrappers (docs/06-api.md §4) for J6's screens: the project page's QC and Costs tabs and
// Settings › Checklists. Each runs in a request narrowed to the company the input names; the cost
// reads and commands are refused without finance.cost.read before anything is read.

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

export async function getProjectQc(rawInput: unknown): Promise<ActionResult<ProjectQcDto>> {
  return toResult('getProjectQc', async () => {
    const principal = await signedIn();
    const input = parseInput(ProjectQcInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => getProjectQcQuery(context, input),
      { name: 'getProjectQc' },
    );
  });
}

export async function getProjectCosts(rawInput: unknown): Promise<ActionResult<ProjectCostsDto>> {
  return toResult('getProjectCosts', async () => {
    const principal = await signedIn();
    const input = parseInput(ProjectCostsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => getProjectCostsQuery(context, input),
      { name: 'getProjectCosts' },
    );
  });
}

export async function listContractors(rawInput: unknown): Promise<ActionResult<ContractorsDto>> {
  return toResult('listContractors', async () => {
    const principal = await signedIn();
    const input = parseInput(ContractorsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => listContractorsQuery(context, input),
      { name: 'listContractors' },
    );
  });
}

export async function listChecklists(rawInput: unknown): Promise<ActionResult<ChecklistsDto>> {
  return toResult('listChecklists', async () => {
    const principal = await signedIn();
    const input = parseInput(ChecklistsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => listChecklistsQuery(context, input),
      { name: 'listChecklists' },
    );
  });
}

export async function publishChecklist(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ChecklistDto>> {
  return companyCommand(
    'publishChecklist',
    PublishChecklistInput,
    publishChecklistCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function submitQc(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<QcInspectionDto>> {
  return companyCommand('submitQc', SubmitQcInput, submitQcCommand, rawInput, idempotencyKey);
}

export async function signoffQc(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SignedOffQcDto>> {
  return companyCommand('signoffQc', SignoffQcInput, signoffQcCommand, rawInput, idempotencyKey);
}

export async function rejectQc(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<QcInspectionDto>> {
  return companyCommand('rejectQc', RejectQcInput, rejectQcCommand, rawInput, idempotencyKey);
}

export async function addCostLine(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<CostLineDto>> {
  return companyCommand(
    'addCostLine',
    AddCostLineInput,
    addCostLineCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function reverseCostLine(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<CostLineDto>> {
  return companyCommand(
    'reverseCostLine',
    ReverseCostLineInput,
    reverseCostLineCommand,
    rawInput,
    idempotencyKey,
  );
}
