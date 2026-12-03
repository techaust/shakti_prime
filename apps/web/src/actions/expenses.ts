'use server';

import {
  CreateExpenseClaimInput,
  SubmitExpenseClaimInput,
  UpdateExpenseClaimInput,
  type ExpenseClaimDto,
  type MyExpensesDto,
} from '@shakti/contracts';
import {
  createExpenseClaim as createExpenseClaimCommand,
  executeCommand,
  executeQuery,
  getMyExpenses as getMyExpensesQuery,
  submitExpenseClaim as submitExpenseClaimCommand,
  updateExpenseClaim as updateExpenseClaimCommand,
  type AnyCommand,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn, type Schema } from './support';

// Thin wrappers (docs/06-api.md §4) for the web's My expenses (docs/03-roadmap-appendix/phase4.md
// §8.5): parse → request context → command or query → DTO, each in the caller's own request. The
// commands check that the claim is the caller's own and in a company of the request.

async function claimCommand(
  action: string,
  schema: Schema<unknown>,
  command: AnyCommand,
  rawInput: unknown,
  idempotencyKey: unknown,
): Promise<ActionResult<ExpenseClaimDto>> {
  return toResult(action, async () => {
    const principal = await signedIn();
    const input = parseInput(schema, rawInput);
    const meta = await requestMeta();
    return (await executeCommand(
      principal,
      { requestId: meta.requestId },
      command,
      input,
      commandOptions(meta, idempotencyKey),
    )) as ExpenseClaimDto;
  });
}

/** The caller's own claims, the companies they may claim in and the jobs to claim against. */
export async function getMyExpenses(): Promise<ActionResult<MyExpensesDto>> {
  return toResult('getMyExpenses', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => getMyExpensesQuery(ctx), {
      name: 'getMyExpenses',
    });
  });
}

export async function createExpenseClaim(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ExpenseClaimDto>> {
  return claimCommand(
    'createExpenseClaim',
    CreateExpenseClaimInput,
    createExpenseClaimCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function updateExpenseClaim(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ExpenseClaimDto>> {
  return claimCommand(
    'updateExpenseClaim',
    UpdateExpenseClaimInput,
    updateExpenseClaimCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function submitExpenseClaim(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ExpenseClaimDto>> {
  return claimCommand(
    'submitExpenseClaim',
    SubmitExpenseClaimInput,
    submitExpenseClaimCommand,
    rawInput,
    idempotencyKey,
  );
}
