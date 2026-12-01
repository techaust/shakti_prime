import { z } from 'zod';
import { DateOnlySchema } from '../api/common';
import { ExpenseCategorySchema } from '../api/expenses';
import { MoneySchema } from '../catalogue/enums';
import { EntityIdSchema, IdSchema } from '../ids';
import { ExpenseClaimStateSchema } from './expenses';
import { StockCheckMonthSchema } from './stock-valuation';

/**
 * FN5 expense approval and reimbursement (docs/03-roadmap-appendix/phase5.md §8.1, PRD FIN-07):
 * a submitted claim's manager step, then Accounts' step by someone else, or its rejection with a
 * reason; nobody decides their own claim. An approved claim's project lines become job cost
 * entries (restricted by `finance.cost.read`), and Accounts pays each month's approved claims
 * once, in one run per company, downloaded as a file.
 */

/** The kinds of a job cost entry (DATABASE §6.7): FN5 writes `expense`, FN6 the others. */
export const JOB_COST_TYPES = ['material', 'labour', 'expense', 'warranty', 'other'] as const;
export const JobCostTypeSchema = z.enum(JOB_COST_TYPES);
export type JobCostType = z.infer<typeof JobCostTypeSchema>;

/** A rejection's reason, as the database holds it. */
export const EXPENSE_REJECTION_REASON_MIN = 3;
export const EXPENSE_REJECTION_REASON_MAX = 300;

/** `finance.expense.claim.manager_approve` and `.accounts_approve`: one claim's next step. */
export const DecideExpenseClaimInput = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
  })
  .strict();
export type DecideExpenseClaimInput = z.infer<typeof DecideExpenseClaimInput>;

/** `finance.expense.claim.reject`: the whole claim, with the reason the person will read. */
export const RejectExpenseClaimInput = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    reason: z.string().trim().min(EXPENSE_REJECTION_REASON_MIN).max(EXPENSE_REJECTION_REASON_MAX),
  })
  .strict();
export type RejectExpenseClaimInput = z.infer<typeof RejectExpenseClaimInput>;

/** A claim as its approvers' decisions leave it: its state and each step's day. */
export const ExpenseClaimDecisionDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    employeeId: IdSchema,
    state: ExpenseClaimStateSchema,
    total: MoneySchema,
    submittedAt: z.iso.datetime().nullable(),
    managerApprovedAt: z.iso.datetime().nullable(),
    approvedAt: z.iso.datetime().nullable(),
    rejectedAt: z.iso.datetime().nullable(),
    rejectionReason: z.string().nullable(),
    reimbursedAt: z.iso.datetime().nullable(),
  })
  .strict();
export type ExpenseClaimDecisionDto = z.infer<typeof ExpenseClaimDecisionDto>;

/** A calendar month, `2026-10`. */
export const ExpenseMonthSchema = StockCheckMonthSchema;

/**
 * `finance.expense.reimburse`: pays a company's month, once it is over in India: every claim
 * approved before the next month began and not yet paid.
 */
export const ReimburseExpensesInput = z
  .object({
    entityId: EntityIdSchema,
    month: ExpenseMonthSchema,
  })
  .strict();
export type ReimburseExpensesInput = z.infer<typeof ReimburseExpensesInput>;

/** One company's monthly reimbursement. */
export const ExpenseReimbursementDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    /** The month's last day. */
    monthEnd: DateOnlySchema,
    claimCount: z.number().int().positive(),
    total: MoneySchema,
    createdAt: z.iso.datetime(),
  })
  .strict();
export type ExpenseReimbursementDto = z.infer<typeof ExpenseReimbursementDto>;

/** `finance.expense.reimbursement.export`: one run's file. */
export const ExportExpenseReimbursementInput = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
  })
  .strict();
export type ExportExpenseReimbursementInput = z.infer<typeof ExportExpenseReimbursementInput>;

/** One claim of a run's file: whose, which company, its days, total and its lines' categories. */
export const ExpenseReimbursementExportRow = z
  .object({
    claimId: IdSchema,
    person: z.string(),
    company: z.string(),
    submittedOn: DateOnlySchema,
    approvedOn: DateOnlySchema,
    total: MoneySchema,
    categories: z.array(ExpenseCategorySchema),
  })
  .strict();
export type ExpenseReimbursementExportRow = z.infer<typeof ExpenseReimbursementExportRow>;

export const ExpenseReimbursementExportDto = z
  .object({
    reimbursement: ExpenseReimbursementDto,
    rows: z.array(ExpenseReimbursementExportRow),
  })
  .strict();
export type ExpenseReimbursementExportDto = z.infer<typeof ExpenseReimbursementExportDto>;
