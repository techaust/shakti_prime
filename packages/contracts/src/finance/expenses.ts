import { z } from 'zod';
import { DateOnlySchema } from '../api/common';
import { ExpenseCategorySchema } from '../api/expenses';
import { MoneySchema } from '../catalogue/enums';
import { EntityIdSchema, IdSchema } from '../ids';

/**
 * F4 expense capture (docs/03-roadmap-appendix/phase4.md §8.5, PRD FIN-07): a person's claim of
 * their spends, each with its receipt photo, against a project or overhead, through the
 * `expense-claim` machine's `create` and `submit`. Approval and reimbursement are FN5's.
 */

export const EXPENSE_CLAIM_STATES = [
  'draft',
  'submitted',
  'manager_approved',
  'approved',
  'rejected',
  'reimbursed',
] as const;
export const ExpenseClaimStateSchema = z.enum(EXPENSE_CLAIM_STATES);
export type ExpenseClaimState = z.infer<typeof ExpenseClaimStateSchema>;

/** The most lines a claim carries, as the API's `CreateExpenseRequest` takes. */
export const EXPENSE_CLAIM_MAX_LINES = 30;

/**
 * One line of a draft: its receipt may follow before the claim is submitted, and no project is
 * overhead. `id` is the client's, so a line sent again is the same line.
 */
export const ExpenseClaimLineInput = z
  .object({
    id: IdSchema,
    category: ExpenseCategorySchema,
    spentOn: DateOnlySchema,
    amount: MoneySchema.refine((a) => !/^0+\.00$/.test(a), { error: 'a spend is more than 0' }),
    description: z.string().trim().min(2).max(200),
    receiptFileId: IdSchema.nullable(),
    projectId: IdSchema.nullable(),
  })
  .strict();
export type ExpenseClaimLineInput = z.infer<typeof ExpenseClaimLineInput>;

const Lines = z
  .array(ExpenseClaimLineInput)
  .max(EXPENSE_CLAIM_MAX_LINES)
  .refine((lines) => new Set(lines.map((l) => l.id)).size === lines.length, {
    error: 'each line once',
  });

/** `finance.expense.claim.create`: a draft claim, with the lines known so far. */
export const CreateExpenseClaimInput = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    lines: Lines,
  })
  .strict();
export type CreateExpenseClaimInput = z.infer<typeof CreateExpenseClaimInput>;

/** What of a line its person gives: two claims with the same of each are the same claim. */
const SpendFacts = z.object({
  id: IdSchema,
  category: ExpenseCategorySchema,
  spentOn: DateOnlySchema,
  amount: MoneySchema,
  description: z.string(),
  receiptFileId: IdSchema.nullable(),
  projectId: IdSchema.nullable(),
});

/**
 * The facts of a draft that a change of it rests on (`assertAsRead()`): its spends, whose order says
 * nothing, so they are put in one.
 */
export const ExpenseClaimFacts = z.object({
  lines: z
    // An amount may come with zeros before it (`0640.50`), which the office does not keep.
    .array(SpendFacts.extend({ amount: MoneySchema.transform((a) => a.replace(/^0+(?=\d)/, '')) }))
    .transform((lines) => [...lines].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))),
});

/**
 * The spends of a claim as its person saw them: every fact of each, or it is another claim. A phone
 * sends the facts its version knows, and an older one lost its changes if another were asked of it:
 * a fact added to `SpendFacts` is optional here.
 */
const SeenClaim = z
  .object({ lines: z.array(SpendFacts.strict()).max(EXPENSE_CLAIM_MAX_LINES) })
  .strict();

/**
 * `finance.expense.claim.update`: the draft's lines as the person now has them; a line left out
 * is removed. Only a draft changes. `seen` is the claim as they began their change from it: one the
 * office has with other spends since is not written over. The website and the field app send it; a
 * field app older than that writes over whatever is there.
 */
export const UpdateExpenseClaimInput = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    lines: Lines,
    seen: SeenClaim.optional(),
  })
  .strict();
export type UpdateExpenseClaimInput = z.infer<typeof UpdateExpenseClaimInput>;

/**
 * `finance.expense.claim.submit`: the draft goes for approval, a receipt on every line, with the
 * spends the person saw as they sent it (`seen`): with others at the office by then, it is not sent.
 */
export const SubmitExpenseClaimInput = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    seen: SeenClaim.optional(),
  })
  .strict();
export type SubmitExpenseClaimInput = z.infer<typeof SubmitExpenseClaimInput>;

export const ExpenseLineDto = z
  .object({
    id: IdSchema,
    category: ExpenseCategorySchema,
    spentOn: DateOnlySchema,
    amount: MoneySchema,
    description: z.string(),
    receiptFileId: IdSchema.nullable(),
    projectId: IdSchema.nullable(),
    overLimit: z.boolean(),
  })
  .strict();
export type ExpenseLineDto = z.infer<typeof ExpenseLineDto>;

export const ExpenseClaimDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    employeeId: IdSchema,
    state: ExpenseClaimStateSchema,
    total: MoneySchema,
    submittedAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    lines: z.array(ExpenseLineDto),
  })
  .strict();
export type ExpenseClaimDto = z.infer<typeof ExpenseClaimDto>;

/** A job a person may claim a spend against: one they run or are on, live. */
export const ExpenseProjectOptionDto = z
  .object({ id: IdSchema, entityId: EntityIdSchema, projectNo: z.string() })
  .strict();
export type ExpenseProjectOptionDto = z.infer<typeof ExpenseProjectOptionDto>;

/**
 * The web's My expenses (`getMyExpenses`): the person's own claims in the companies of the
 * request, newest first, at most `MY_EXPENSES_LIMIT`; the companies they may claim in (where they
 * are on the staff list); the jobs they may claim against; and the jobs their claims name, live or
 * finished, as far as they still read them.
 */
export const MY_EXPENSES_LIMIT = 100;

/**
 * FN5 (docs/03-roadmap-appendix/phase5.md §8.1): a claim's progress past its draft, which My
 * expenses shows beside it: each step's day and a rejection's reason.
 */
export const ExpenseClaimProgressDto = z
  .object({
    claimId: IdSchema,
    managerApprovedAt: z.iso.datetime().nullable(),
    approvedAt: z.iso.datetime().nullable(),
    rejectedAt: z.iso.datetime().nullable(),
    rejectionReason: z.string().nullable(),
    reimbursedAt: z.iso.datetime().nullable(),
  })
  .strict();
export type ExpenseClaimProgressDto = z.infer<typeof ExpenseClaimProgressDto>;

export const MyExpensesDto = z
  .object({
    claims: z.array(ExpenseClaimDto),
    companies: z.array(EntityIdSchema),
    projects: z.array(ExpenseProjectOptionDto),
    claimedProjects: z.array(ExpenseProjectOptionDto),
    // FN5: each listed claim's progress past its draft.
    progress: z.array(ExpenseClaimProgressDto),
    /** The person's claims approved and not paid yet: money on its way to them. */
    toPay: z.object({ claims: z.number().int().min(0), total: MoneySchema }).strict(),
    /** By company, who decides a claim of theirs there now, by name. */
    goesTo: z.array(z.object({ entityId: EntityIdSchema, names: z.array(z.string()) }).strict()),
  })
  .strict();
export type MyExpensesDto = z.infer<typeof MyExpensesDto>;
