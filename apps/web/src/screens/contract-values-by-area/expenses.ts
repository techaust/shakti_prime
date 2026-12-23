import type { ExpenseApprovalView, ExpenseCategory, ExpenseClaimState } from '@shakti/contracts';

// Expense claims: the contract values browser code reads (see `contract-values.ts`).

/** What an expense line is for. */
export const EXPENSE_CATEGORIES = [
  'travel',
  'fuel',
  'food',
  'site_purchase',
] as const satisfies readonly ExpenseCategory[];

/** The states of an expense claim, in the order the machine moves through them. */
export const EXPENSE_CLAIM_STATES = [
  'draft',
  'submitted',
  'manager_approved',
  'approved',
  'rejected',
  'reimbursed',
] as const satisfies readonly ExpenseClaimState[];

/** The most lines a claim carries (`EXPENSE_CLAIM_MAX_LINES`). */
export const EXPENSE_CLAIM_MAX_LINES = 30;

// FN5 expense approval and reimbursement
/** The approvers' views of a company's claims (`EXPENSE_APPROVAL_VIEWS`). */
export const EXPENSE_APPROVAL_VIEWS = [
  'waiting',
  'submitted',
  'manager_approved',
  'approved',
  'rejected',
  'reimbursed',
] as const satisfies readonly ExpenseApprovalView[];

/** A rejection's reason, 3 to 300 characters (`EXPENSE_REJECTION_REASON_MIN` and `_MAX`). */
export const EXPENSE_REJECTION_REASON_MIN = 3;

export const EXPENSE_REJECTION_REASON_MAX = 300;
