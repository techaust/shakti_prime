'use server';

import {
  CancelSubsidyInput,
  CreditSubsidyInput,
  GetSubsidyFlowInput,
  ApproveSubsidyGateInput,
  RejectSubsidyGateInput,
  SubsidyGateInput,
  SubsidyProjectInput,
  SubsidyQueueInput,
  UpdateSubsidyApplicationInput,
  type SubsidyFlowDto,
  type SubsidyQueueDto,
  type SubsidyViewDto,
} from '@shakti/contracts';
import {
  type AnyCommand,
  approveSubsidyGate as approveSubsidyGateCommand,
  cancelSubsidy as cancelSubsidyCommand,
  completeSubsidyInstallation as completeSubsidyInstallationCommand,
  completeSubsidySurvey as completeSubsidySurveyCommand,
  creditSubsidy as creditSubsidyCommand,
  deliverSubsidyMaterial as deliverSubsidyMaterialCommand,
  enhanceSubsidyLoad as enhanceSubsidyLoadCommand,
  executeCommand,
  executeQuery,
  getSubsidyFlow as getSubsidyFlowQuery,
  listSubsidyQueue as listSubsidyQueueQuery,
  openSubsidy as openSubsidyCommand,
  rejectSubsidyGate as rejectSubsidyGateCommand,
  resubmitSubsidyGate as resubmitSubsidyGateCommand,
  sanctionSubsidyLoad as sanctionSubsidyLoadCommand,
  signoffSubsidyQc as signoffSubsidyQcCommand,
  signSubsidyAgreement as signSubsidyAgreementCommand,
  submitSubsidyGate as submitSubsidyGateCommand,
  updateSubsidyApplication as updateSubsidyApplicationCommand,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn, type Schema } from './support';

// Thin wrappers (docs/06-api.md §4) for J4's Subsidy tab and `/projects/subsidy`: parse → request
// context → command or query → DTO, each in a request narrowed to the company the input names.

async function companyCommand(
  action: string,
  schema: Schema<{ entityId: number }>,
  command: AnyCommand,
  rawInput: unknown,
  idempotencyKey: unknown,
): Promise<ActionResult<SubsidyFlowDto>> {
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
    )) as SubsidyFlowDto;
  });
}

/** The Subsidy tab: the project's flow, the stages' requirements and the people named. */
export async function getSubsidyFlow(rawInput: unknown): Promise<ActionResult<SubsidyViewDto>> {
  return toResult('getSubsidyFlow', async () => {
    const principal = await signedIn();
    const input = parseInput(GetSubsidyFlowInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => getSubsidyFlowQuery(context, input),
      { name: 'getSubsidyFlow' },
    );
  });
}

/** `/projects/subsidy`: one company's flows per stage and the gates waiting. */
export async function listSubsidyQueue(rawInput: unknown): Promise<ActionResult<SubsidyQueueDto>> {
  return toResult('listSubsidyQueue', async () => {
    const principal = await signedIn();
    const input = parseInput(SubsidyQueueInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => listSubsidyQueueQuery(context, input),
      { name: 'listSubsidyQueue' },
    );
  });
}

export async function openSubsidy(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SubsidyFlowDto>> {
  return companyCommand(
    'openSubsidy',
    SubsidyProjectInput,
    openSubsidyCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function updateSubsidyApplication(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SubsidyFlowDto>> {
  return companyCommand(
    'updateSubsidyApplication',
    UpdateSubsidyApplicationInput,
    updateSubsidyApplicationCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function enhanceSubsidyLoad(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SubsidyFlowDto>> {
  return companyCommand(
    'enhanceSubsidyLoad',
    SubsidyProjectInput,
    enhanceSubsidyLoadCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function completeSubsidySurvey(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SubsidyFlowDto>> {
  return companyCommand(
    'completeSubsidySurvey',
    SubsidyProjectInput,
    completeSubsidySurveyCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function sanctionSubsidyLoad(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SubsidyFlowDto>> {
  return companyCommand(
    'sanctionSubsidyLoad',
    SubsidyProjectInput,
    sanctionSubsidyLoadCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function signSubsidyAgreement(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SubsidyFlowDto>> {
  return companyCommand(
    'signSubsidyAgreement',
    SubsidyProjectInput,
    signSubsidyAgreementCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function deliverSubsidyMaterial(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SubsidyFlowDto>> {
  return companyCommand(
    'deliverSubsidyMaterial',
    SubsidyProjectInput,
    deliverSubsidyMaterialCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function completeSubsidyInstallation(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SubsidyFlowDto>> {
  return companyCommand(
    'completeSubsidyInstallation',
    SubsidyProjectInput,
    completeSubsidyInstallationCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function signoffSubsidyQc(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SubsidyFlowDto>> {
  return companyCommand(
    'signoffSubsidyQc',
    SubsidyProjectInput,
    signoffSubsidyQcCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function creditSubsidy(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SubsidyFlowDto>> {
  return companyCommand(
    'creditSubsidy',
    CreditSubsidyInput,
    creditSubsidyCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function cancelSubsidy(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SubsidyFlowDto>> {
  return companyCommand(
    'cancelSubsidy',
    CancelSubsidyInput,
    cancelSubsidyCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function submitSubsidyGate(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SubsidyFlowDto>> {
  return companyCommand(
    'submitSubsidyGate',
    SubsidyGateInput,
    submitSubsidyGateCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function resubmitSubsidyGate(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SubsidyFlowDto>> {
  return companyCommand(
    'resubmitSubsidyGate',
    SubsidyGateInput,
    resubmitSubsidyGateCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function approveSubsidyGate(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SubsidyFlowDto>> {
  return companyCommand(
    'approveSubsidyGate',
    ApproveSubsidyGateInput,
    approveSubsidyGateCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function rejectSubsidyGate(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SubsidyFlowDto>> {
  return companyCommand(
    'rejectSubsidyGate',
    RejectSubsidyGateInput,
    rejectSubsidyGateCommand,
    rawInput,
    idempotencyKey,
  );
}
