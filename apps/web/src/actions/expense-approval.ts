'use server';

import {
  DecideExpenseClaimInput,
  ExportExpenseReimbursementInput,
  ExportExpensesToPayInput,
  ListExpenseClaimsInput,
  ListExpenseReimbursementsInput,
  PreviewExpenseReimbursementInput,
  ReadExpenseClaimInput,
  ReimburseExpensesInput,
  RejectExpenseClaimInput,
  type ExpenseApprovalClaimDto,
  type ExpenseApprovalPageDto,
  type ExpenseClaimDecisionDto,
  type ExpenseReimbursementDto,
  type ExpenseReimbursementExportDto,
  type ExpenseReimbursementListDto,
  type ExpenseReimbursementPreviewDto,
  CountExpenseClaimsInput,
  type ExpenseClaimCountsDto,
  type ExpensesToPayExportDto,
} from '@shakti/contracts';
import {
  accountsApproveExpenseClaim as accountsApproveCommand,
  executeCommand,
  executeQuery,
  exportExpenseReimbursement as exportCommand,
  exportExpensesToPay as exportToPayCommand,
  listExpenseClaims as listClaimsQuery,
  listExpenseReimbursements as listRunsQuery,
  managerApproveExpenseClaim as managerApproveCommand,
  previewExpenseReimbursement as previewQuery,
  readExpenseClaim as readClaimQuery,
  reimburseExpenses as reimburseCommand,
  rejectExpenseClaim as rejectCommand,
  type AnyCommand,
  countExpenseClaims as countExpenseClaimsQuery,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn, type Schema } from './support';

// FN5 expense approval and reimbursement (docs/03-roadmap-appendix/phase5.md §8.1): the approvers'
// list and claim page, Accounts' monthly payment and its file, each call in a request narrowed to
// the company named. The commands and the row security decide who may do what.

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

/** A company's claims past their draft, by view, a page at a time. */
export async function listExpenseClaims(
  rawInput: unknown,
): Promise<ActionResult<ExpenseApprovalPageDto>> {
  return toResult('listExpenseClaims', async () => {
    const principal = await signedIn();
    const input = parseInput(ListExpenseClaimsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => listClaimsQuery(context, input),
      { name: 'listExpenseClaims' },
    );
  });
}

/** One claim as its approvers see it, with the steps the caller may take. */
export async function readExpenseClaim(
  rawInput: unknown,
): Promise<ActionResult<ExpenseApprovalClaimDto>> {
  return toResult('readExpenseClaim', async () => {
    const principal = await signedIn();
    const input = parseInput(ReadExpenseClaimInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readClaimQuery(context, input),
      { name: 'readExpenseClaim' },
    );
  });
}

/** A company's monthly payments, newest first. */
export async function listExpenseReimbursements(
  rawInput: unknown,
): Promise<ActionResult<ExpenseReimbursementListDto>> {
  return toResult('listExpenseReimbursements', async () => {
    const principal = await signedIn();
    const input = parseInput(ListExpenseReimbursementsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => listRunsQuery(context, input),
      { name: 'listExpenseReimbursements' },
    );
  });
}

/** What paying a month would take: its approved claims not yet paid, and their total. */
export async function previewExpenseReimbursement(
  rawInput: unknown,
): Promise<ActionResult<ExpenseReimbursementPreviewDto>> {
  return toResult('previewExpenseReimbursement', async () => {
    const principal = await signedIn();
    const input = parseInput(PreviewExpenseReimbursementInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => previewQuery(context, input, new Date()),
      { name: 'previewExpenseReimbursement' },
    );
  });
}

export async function managerApproveExpenseClaim(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ExpenseClaimDecisionDto>> {
  return companyCommand(
    'managerApproveExpenseClaim',
    DecideExpenseClaimInput,
    managerApproveCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function accountsApproveExpenseClaim(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ExpenseClaimDecisionDto>> {
  return companyCommand(
    'accountsApproveExpenseClaim',
    DecideExpenseClaimInput,
    accountsApproveCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function rejectExpenseClaim(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ExpenseClaimDecisionDto>> {
  return companyCommand(
    'rejectExpenseClaim',
    RejectExpenseClaimInput,
    rejectCommand,
    rawInput,
    idempotencyKey,
  );
}

export async function reimburseExpenses(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ExpenseReimbursementDto>> {
  return companyCommand(
    'reimburseExpenses',
    ReimburseExpensesInput,
    reimburseCommand,
    rawInput,
    idempotencyKey,
  );
}

/** One month's file, audited with the company, the month and the row count. */
export async function exportExpenseReimbursement(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ExpenseReimbursementExportDto>> {
  return companyCommand(
    'exportExpenseReimbursement',
    ExportExpenseReimbursementInput,
    exportCommand,
    rawInput,
    idempotencyKey,
  );
}

/** A month's list before it is paid: the claims the page shows, or a refusal when they changed. */
export async function exportExpensesToPay(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ExpensesToPayExportDto>> {
  return companyCommand(
    'exportExpensesToPay',
    ExportExpensesToPayInput,
    exportToPayCommand,
    rawInput,
    idempotencyKey,
  );
}

/** How many claims stand under each tab, and their sums. */
export async function countExpenseClaims(
  rawInput: unknown,
): Promise<ActionResult<ExpenseClaimCountsDto>> {
  return toResult('countExpenseClaims', async () => {
    const principal = await signedIn();
    const input = parseInput(CountExpenseClaimsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => countExpenseClaimsQuery(context, input),
      { name: 'countExpenseClaims' },
    );
  });
}
