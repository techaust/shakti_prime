import { z } from 'zod';
import { DateOnlySchema } from '../api/common';
import { ExpenseCategorySchema } from '../api/expenses';
import { MoneySchema } from '../catalogue/enums';
import { SearchTextSchema } from '../dto/search-text';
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

/** The two steps a claim waits at: its manager's, then Accounts'. */
export const EXPENSE_CLAIM_STEPS = ['submitted', 'manager_approved'] as const;
export const ExpenseClaimStepSchema = z.enum(EXPENSE_CLAIM_STEPS);
export type ExpenseClaimStep = z.infer<typeof ExpenseClaimStepSchema>;

/**
 * `finance.expense.claim.manager_approve` and `.accounts_approve`: one claim's next step. Each names
 * the step the person was asked about by itself.
 */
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
    /** The step the claim stood at when the person was asked; once it has moved on, nothing is done. */
    step: z.enum(EXPENSE_CLAIM_STEPS, { error: 'page_opened_before' }),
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
 * A plain digest of a list of claims, each with its sum (`claimsFingerprint()` in the domain): the
 * page, the file downloaded from it and the payment work it out alike, so two lists with the same
 * one are the same claims at the same sums. It is no secret and grants nothing.
 */
export const ClaimsFingerprintSchema = z.string().regex(/^[a-p]{12}$/);

/** The claims to be paid as the person was shown them. */
export const ShownClaimsSchema = z
  .object({
    fingerprint: ClaimsFingerprintSchema,
    claimCount: z.number().int().nonnegative(),
    total: MoneySchema,
  })
  .strict();
export type ShownClaims = z.infer<typeof ShownClaimsSchema>;

/**
 * `finance.expense.reimburse`: pays a company's month, once it is over in India: every claim
 * approved before the next month began and not yet paid. `shown` only decides whether to go on:
 * when the claims found are not those, nothing is paid (`expense_month_changed`).
 */
export const ReimburseExpensesInput = z
  .object({
    entityId: EntityIdSchema,
    month: ExpenseMonthSchema,
    shown: ShownClaimsSchema,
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
    /** Of the claims the run paid: the one the list held when it was downloaded before. */
    fingerprint: ClaimsFingerprintSchema,
    rows: z.array(ExpenseReimbursementExportRow),
  })
  .strict();
export type ExpenseReimbursementExportDto = z.infer<typeof ExpenseReimbursementExportDto>;

/**
 * `finance.expense.to_pay.export`: the list a month is paid from, before it is paid. The file holds
 * the claims the person was shown, or none (`expense_month_changed`).
 */
export const ExportExpensesToPayInput = ReimburseExpensesInput;
export type ExportExpensesToPayInput = z.infer<typeof ExportExpensesToPayInput>;

export const ExpensesToPayExportDto = z
  .object({
    entityId: EntityIdSchema,
    month: ExpenseMonthSchema,
    monthEnd: DateOnlySchema,
    claimCount: z.number().int().positive(),
    total: MoneySchema,
    fingerprint: ClaimsFingerprintSchema,
    rows: z.array(ExpenseReimbursementExportRow),
  })
  .strict();
export type ExpensesToPayExportDto = z.infer<typeof ExpensesToPayExportDto>;

/**
 * Finance › Expense claims (`/finance/expenses`): a company's claims past their draft, by view.
 * `waiting` holds the claims whose next step the caller may take, never their own, oldest first;
 * each state's view is newest first.
 */
export const EXPENSE_APPROVAL_VIEWS = [
  'waiting',
  'submitted',
  'manager_approved',
  'approved',
  'rejected',
  'reimbursed',
] as const;
export const ExpenseApprovalViewSchema = z.enum(EXPENSE_APPROVAL_VIEWS);
export type ExpenseApprovalView = z.infer<typeof ExpenseApprovalViewSchema>;

/**
 * What `listExpenseClaims` lists: a view, or `others`, the claims that wait for someone other than
 * the caller (submitted or approved by the manager, and not in the caller's `waiting`), the
 * caller's own included, oldest first. The two together are every claim not yet decided that the
 * caller reads, each once.
 */
export const ExpenseClaimListSchema = z.enum([...EXPENSE_APPROVAL_VIEWS, 'others']);
export type ExpenseClaimList = z.infer<typeof ExpenseClaimListSchema>;

export const EXPENSE_APPROVAL_PAGE_LIMIT = 50;

export const ListExpenseClaimsInput = z
  .object({
    entityId: EntityIdSchema,
    view: ExpenseClaimListSchema,
    /** Part of the name of the person who sent the claim. */
    q: SearchTextSchema.optional(),
    /** The last row of the page before, as `nextCursor` gave it. */
    cursor: z.string().max(80).nullable().default(null),
  })
  .strict();
export type ListExpenseClaimsInput = z.input<typeof ListExpenseClaimsInput>;

/**
 * One claim in the approvers' list: whose, what for, when sent, its total, how many lines are over
 * their limit and whether every line has a limit and is within it.
 */
export const ExpenseApprovalRowDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    person: z.string(),
    state: ExpenseClaimStateSchema,
    submittedAt: z.iso.datetime(),
    total: MoneySchema,
    /** The kinds of spend on the claim, each once, in the catalogue's order. */
    categories: z.array(ExpenseCategorySchema),
    overLimitLines: z.number().int().nonnegative(),
    /** Every spend has a limit and none is over it; false while a spend has none. */
    withinLimits: z.boolean(),
    /** The caller's own claim: never theirs to decide. */
    mine: z.boolean(),
  })
  .strict();
export type ExpenseApprovalRowDto = z.infer<typeof ExpenseApprovalRowDto>;

export const ExpenseApprovalPageDto = z
  .object({
    items: z.array(ExpenseApprovalRowDto),
    nextCursor: z.string().nullable(),
  })
  .strict();
export type ExpenseApprovalPageDto = z.infer<typeof ExpenseApprovalPageDto>;

/** The three tabs of Expense claims: how many claims each lists for the caller, and their total. */
export const CountExpenseClaimsInput = z
  .object({ entityId: EntityIdSchema, q: SearchTextSchema.optional() })
  .strict();
export type CountExpenseClaimsInput = z.input<typeof CountExpenseClaimsInput>;

export const ExpenseClaimSumDto = z
  .object({ claims: z.number().int().nonnegative(), total: MoneySchema })
  .strict();
export type ExpenseClaimSumDto = z.infer<typeof ExpenseClaimSumDto>;

export const ExpenseClaimCountsDto = z
  .object({
    entityId: EntityIdSchema,
    waiting: ExpenseClaimSumDto,
    others: ExpenseClaimSumDto,
    /** Approved by Accounts and not yet paid (the view `approved`). */
    toPay: ExpenseClaimSumDto,
  })
  .strict();
export type ExpenseClaimCountsDto = z.infer<typeof ExpenseClaimCountsDto>;

/** `/finance/expenses/[id]`: one claim as its approvers see it. */
export const ReadExpenseClaimInput = z.object({ id: IdSchema, entityId: EntityIdSchema }).strict();
export type ReadExpenseClaimInput = z.infer<typeof ReadExpenseClaimInput>;

/** A step taken: by whom (their name) and when. */
export const ExpenseStepDto = z.object({ by: z.string(), at: z.iso.datetime() }).strict();
export type ExpenseStepDto = z.infer<typeof ExpenseStepDto>;

export const ExpenseApprovalLineDto = z
  .object({
    id: IdSchema,
    category: ExpenseCategorySchema,
    spentOn: DateOnlySchema,
    amount: MoneySchema,
    description: z.string(),
    receiptFileId: IdSchema.nullable(),
    /** The job the spend is for, its number when the caller reads the job; null is overhead. */
    project: z.object({ id: IdSchema, projectNo: z.string().nullable() }).strict().nullable(),
    overLimit: z.boolean(),
    /** The limit the line had when the claim was submitted; null for none. */
    policyLimit: MoneySchema.nullable(),
    /** By how much the line is over its limit; null when it is not. */
    overBy: MoneySchema.nullable(),
  })
  .strict();
export type ExpenseApprovalLineDto = z.infer<typeof ExpenseApprovalLineDto>;

export const ExpenseApprovalClaimDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    person: z.string(),
    state: ExpenseClaimStateSchema,
    total: MoneySchema,
    submittedAt: z.iso.datetime(),
    managerApproval: ExpenseStepDto.nullable(),
    accountsApproval: ExpenseStepDto.nullable(),
    rejection: ExpenseStepDto.extend({ reason: z.string() }).strict().nullable(),
    reimbursedAt: z.iso.datetime().nullable(),
    mine: z.boolean(),
    /** Who decides it now, by name, while it waits for the manager's step. */
    goesTo: z.array(z.string()),
    /** The steps the caller may take now. */
    can: z
      .object({ managerApprove: z.boolean(), accountsApprove: z.boolean(), reject: z.boolean() })
      .strict(),
    lines: z.array(ExpenseApprovalLineDto),
  })
  .strict();
export type ExpenseApprovalClaimDto = z.infer<typeof ExpenseApprovalClaimDto>;

/** `/finance/expenses/reimbursements`: a company's runs, newest first, at most 24. */
export const ListExpenseReimbursementsInput = z.object({ entityId: EntityIdSchema }).strict();
export type ListExpenseReimbursementsInput = z.infer<typeof ListExpenseReimbursementsInput>;

export const EXPENSE_REIMBURSEMENT_LIST_LIMIT = 24;

export const ExpenseReimbursementListDto = z
  .object({ runs: z.array(ExpenseReimbursementDto) })
  .strict();
export type ExpenseReimbursementListDto = z.infer<typeof ExpenseReimbursementListDto>;

/** What paying a month would take: the approved claims not yet paid, and their total. */
export const PreviewExpenseReimbursementInput = z
  .object({ entityId: EntityIdSchema, month: ExpenseMonthSchema })
  .strict();
export type PreviewExpenseReimbursementInput = z.infer<typeof PreviewExpenseReimbursementInput>;

/** The most claims the preview lists; its count and total cover them all. */
export const EXPENSE_REIMBURSEMENT_PREVIEW_LIMIT = 200;

export const ExpenseReimbursementPreviewDto = z
  .object({
    entityId: EntityIdSchema,
    month: ExpenseMonthSchema,
    monthEnd: DateOnlySchema,
    /** The month is still running in India, so it cannot be paid yet. */
    open: z.boolean(),
    /** The month already has its run. */
    paid: z.boolean(),
    claimCount: z.number().int().nonnegative(),
    total: MoneySchema,
    /** Of all the month's claims to be paid, not only those listed. */
    fingerprint: ClaimsFingerprintSchema,
    claims: z.array(
      z
        .object({
          id: IdSchema,
          person: z.string(),
          approvedAt: z.iso.datetime(),
          total: MoneySchema,
        })
        .strict(),
    ),
  })
  .strict();
export type ExpenseReimbursementPreviewDto = z.infer<typeof ExpenseReimbursementPreviewDto>;
