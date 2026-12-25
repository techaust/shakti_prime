'use server';

import {
  ArchiveIncentiveRuleInput,
  CancelIncentiveInput,
  ConfirmIncentiveMonthInput,
  ListIncentiveMonthInput,
  ListIncentiveMonthsInput,
  ListIncentivePayeesInput,
  ListIncentiveRulesInput,
  PublishIncentiveRuleInput,
  ReadIncentiveMonthSummaryInput,
  ReadIncentiveStatementInput,
  ResumeIncentiveRuleInput,
  type IncentiveAccrualMovedDto,
  type IncentiveMonthConfirmedDto,
  type IncentiveMonthPageDto,
  type IncentiveMonthSummaryDto,
  type IncentiveMonthsDto,
  type IncentivePayeePageDto,
  type IncentiveRuleDto,
  type IncentiveRuleListDto,
  type IncentiveRulesResumedDto,
  type IncentiveStatementDto,
  type OwnIncentiveLinesDto,
} from '@shakti/contracts';
import {
  archiveIncentiveRule as archiveCommand,
  cancelIncentive as cancelCommand,
  confirmIncentiveMonth as confirmCommand,
  executeCommand,
  executeQuery,
  listIncentiveMonth as listMonthQuery,
  listIncentiveMonths as listMonthsQuery,
  listIncentivePayees as listPayeesQuery,
  listIncentiveRules as listRulesQuery,
  publishIncentiveRule as publishCommand,
  readIncentiveMonthSummary as monthSummaryQuery,
  readIncentiveStatement as readStatementQuery,
  readOwnIncentiveLines as ownLinesQuery,
  resumeIncentiveRule as resumeCommand,
  type AnyCommand,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn, type Schema } from './support';

// HR3 incentives (docs/03-roadmap-appendix/phase5.md §8.3): HR › Incentives and HR › Incentive
// rules, each call in a request narrowed to the company named. Every read runs under the
// viewer's own rights, so a person reads their own statement and HR and the Executive the
// company's; every write is HR's, in person, audited.

/** The caller, the input and the request id of a read narrowed to the company named. */
async function companyRead<I extends { entityId: number }>(schema: Schema<I>, rawInput: unknown) {
  const principal = await signedIn();
  const input = parseInput(schema, rawInput);
  const { requestId } = await requestMeta();
  return { principal, input, scope: { entityIds: [input.entityId], requestId } };
}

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

/** A company's closed months, newest first. */
export async function listIncentiveMonths(
  rawInput: unknown,
): Promise<ActionResult<IncentiveMonthsDto>> {
  return toResult('listIncentiveMonths', async () => {
    const { principal, input, scope } = await companyRead(ListIncentiveMonthsInput, rawInput);
    return executeQuery(principal, scope, (context) => listMonthsQuery(context, input), {
      name: 'listIncentiveMonths',
    });
  });
}

/** A month's payees the caller reads, a page at a time. */
export async function listIncentiveMonth(
  rawInput: unknown,
): Promise<ActionResult<IncentiveMonthPageDto>> {
  return toResult('listIncentiveMonth', async () => {
    const { principal, input, scope } = await companyRead(ListIncentiveMonthInput, rawInput);
    return executeQuery(principal, scope, (context) => listMonthQuery(context, input), {
      name: 'listIncentiveMonth',
    });
  });
}

/** A month of the company in figures: what it came to, whether it is confirmed, whom it pays. */
export async function readIncentiveMonthSummary(
  rawInput: unknown,
): Promise<ActionResult<IncentiveMonthSummaryDto>> {
  return toResult('readIncentiveMonthSummary', async () => {
    const { principal, input, scope } = await companyRead(ReadIncentiveMonthSummaryInput, rawInput);
    return executeQuery(principal, scope, (context) => monthSummaryQuery(context, input), {
      name: 'readIncentiveMonthSummary',
    });
  });
}

/** The people or the partners of a month, by name, a page at a time. */
export async function listIncentivePayees(
  rawInput: unknown,
): Promise<ActionResult<IncentivePayeePageDto>> {
  return toResult('listIncentivePayees', async () => {
    const { principal, input, scope } = await companyRead(ListIncentivePayeesInput, rawInput);
    return executeQuery(principal, scope, (context) => listPayeesQuery(context, input), {
      name: 'listIncentivePayees',
    });
  });
}

/** One payee's statement of a month. */
export async function readIncentiveStatement(
  rawInput: unknown,
): Promise<ActionResult<IncentiveStatementDto>> {
  return toResult('readIncentiveStatement', async () => {
    const { principal, input, scope } = await companyRead(ReadIncentiveStatementInput, rawInput);
    return executeQuery(principal, scope, (context) => readStatementQuery(context, input), {
      name: 'readIncentiveStatement',
    });
  });
}

/** A company's rules, every version. */
export async function listIncentiveRules(
  rawInput: unknown,
): Promise<ActionResult<IncentiveRuleListDto>> {
  return toResult('listIncentiveRules', async () => {
    const { principal, input, scope } = await companyRead(ListIncentiveRulesInput, rawInput);
    return executeQuery(principal, scope, (context) => listRulesQuery(context, input), {
      name: 'listIncentiveRules',
    });
  });
}

export async function publishIncentiveRule(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<IncentiveRuleDto>> {
  return companyCommand(
    'publishIncentiveRule',
    PublishIncentiveRuleInput,
    publishCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function archiveIncentiveRule(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<IncentiveRuleDto>> {
  return companyCommand(
    'archiveIncentiveRule',
    ArchiveIncentiveRuleInput,
    archiveCommand,
    rawInput,
    idempotencyKey,
  );
}

/** Takes back the stop of a rule: what stood before it is published again, all of it or none. */
export async function resumeIncentiveRule(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<IncentiveRulesResumedDto>> {
  return companyCommand(
    'resumeIncentiveRule',
    ResumeIncentiveRuleInput,
    resumeCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function confirmIncentiveMonth(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<IncentiveMonthConfirmedDto>> {
  return companyCommand(
    'confirmIncentiveMonth',
    ConfirmIncentiveMonthInput,
    confirmCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function cancelIncentive(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<IncentiveAccrualMovedDto>> {
  return companyCommand(
    'cancelIncentive',
    CancelIncentiveInput,
    cancelCommand,
    rawInput,
    idempotencyKey,
  );
}

/** Whether the caller has any incentive of their own, for the tab of My work. */
export async function readOwnIncentiveLines(): Promise<ActionResult<OwnIncentiveLinesDto>> {
  return toResult('readOwnIncentiveLines', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => ownLinesQuery(ctx), {
      name: 'readOwnIncentiveLines',
    });
  });
}
