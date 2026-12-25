import { z } from 'zod';
import { MoneySchema, SignedMoneySchema } from '../catalogue/enums';
import { SegmentSchema } from '../crm/enums';
import { SalesOrderStateSchema } from '../dto/sales-order';
import { SearchTextSchema } from '../dto/search-text';
import { EntityIdSchema, IdSchema } from '../ids';
import { CalendarDateSchema } from '../tax/engine';
import { JobCostTypeSchema } from './expense-approval';

/**
 * FN6 job costing and project profit (docs/03-roadmap-appendix/phase5.md §8.2, PRD FIN-05, the
 * margin part of RPT-01). A job is a sales order with its projects: its cost by type from
 * `job_cost_entries`, its budget (the order's bill of materials at cost, fixed at confirmation),
 * its revenue (the taxable value of the Tally sales vouchers linked to it, less its credit notes)
 * and its margin. Read only with `finance.cost.read` and `finance.read` for the company; these
 * whitelisted DTOs are the only place the figures leave the database (no event, audit value,
 * notification, log line or agent input carries them). Amounts are strings in rupees.
 */

/** The longest period a job list or summary covers. */
export const JOB_COST_PERIOD_MAX_DAYS = 366;
export const JOB_COST_PAGE_SIZE = 50;

/** A filter on the segment: one of the segments, or the jobs with none. */
export const JobCostSegmentFilterSchema = z.union([SegmentSchema, z.literal('none')]);
export type JobCostSegmentFilter = z.infer<typeof JobCostSegmentFilterSchema>;

/** A filter on the engineer: one person, or the jobs no engineer visited. */
export const JobCostEngineerFilterSchema = z.union([z.uuid(), z.literal('none')]);

function periodDays(from: string, to: string): number {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
}

/** A period of IST dates, both included, at most a year; this month in India when left out. */
const PeriodShape = {
  from: CalendarDateSchema.optional(),
  to: CalendarDateSchema.optional(),
};

function checkPeriod(
  v: { from?: string | undefined; to?: string | undefined },
  ctx: z.RefinementCtx,
): void {
  if ((v.from === undefined) !== (v.to === undefined)) {
    ctx.addIssue({ code: 'custom', message: 'a period names both its days', path: ['to'] });
    return;
  }
  if (v.from === undefined || v.to === undefined) return;
  const days = periodDays(v.from, v.to);
  if (!Number.isFinite(days) || days < 1 || days > JOB_COST_PERIOD_MAX_DAYS) {
    ctx.addIssue({ code: 'custom', message: 'a period is one day to a year', path: ['to'] });
  }
}

/** `/finance/job-costs`: one company's jobs confirmed in the period, newest first, 50 a page. */
export const ListJobCostsInput = z
  .object({
    entityId: EntityIdSchema,
    ...PeriodShape,
    segment: JobCostSegmentFilterSchema.optional(),
    engineerId: JobCostEngineerFilterSchema.optional(),
    state: SalesOrderStateSchema.optional(),
    /** Part of the order's number, or of the customer's name as the caller reads customers. */
    q: SearchTextSchema.optional(),
    cursor: z.string().max(200).optional(),
    limit: z.number().int().min(1).max(JOB_COST_PAGE_SIZE).default(JOB_COST_PAGE_SIZE),
  })
  .strict()
  .superRefine(checkPeriod);
export type ListJobCostsInput = z.input<typeof ListJobCostsInput>;

/** A job's cost by type. */
export const JobCostAmountsDto = z
  .object({
    material: SignedMoneySchema,
    labour: SignedMoneySchema,
    expense: SignedMoneySchema,
    warranty: SignedMoneySchema,
    other: SignedMoneySchema,
  })
  .strict();
export type JobCostAmountsDto = z.infer<typeof JobCostAmountsDto>;

/** A job's figures, as `rollupJobCost()` works them out. */
export const JobCostRollupDto = z
  .object({
    costs: JobCostAmountsDto,
    totalCost: SignedMoneySchema,
    /** The budget; null when the order has none. */
    budget: MoneySchema.nullable(),
    /** The actual material less the budget. */
    variance: SignedMoneySchema.nullable(),
    revenue: SignedMoneySchema,
    margin: SignedMoneySchema,
    /** The margin as a share of revenue in basis points (1 % is 100); null without revenue. */
    marginShareBp: z.number().int().nullable(),
    noRevenue: z.boolean(),
    /** Without revenue because credit notes took back all that was billed, not for want of a bill. */
    credited: z.boolean(),
    budgetIncomplete: z.boolean(),
  })
  .strict();
export type JobCostRollupDto = z.infer<typeof JobCostRollupDto>;

/** One row of the job list. */
export const JobCostRowDto = z
  .object({
    orderId: IdSchema,
    entityId: EntityIdSchema,
    soNo: z.string(),
    state: SalesOrderStateSchema,
    confirmedAt: z.iso.datetime(),
    /** The order's live project (else its latest), when it has one. */
    projectId: z.uuid().nullable(),
    projectNo: z.string().nullable(),
    /** Null when the viewer does not read the customer. */
    customerName: z.string().nullable(),
    segment: SegmentSchema.nullable(),
    rollup: JobCostRollupDto,
  })
  .strict();
export type JobCostRowDto = z.infer<typeof JobCostRowDto>;

export const JobCostPageDto = z
  .object({
    entityId: EntityIdSchema,
    from: CalendarDateSchema,
    to: CalendarDateSchema,
    items: z.array(JobCostRowDto),
    nextCursor: z.string().nullable(),
  })
  .strict();
export type JobCostPageDto = z.infer<typeof JobCostPageDto>;

/**
 * The jobs that used more material than their budget, the furthest over first: the list's filters,
 * with a cursor of its own. A job without a full budget (none, or items that had no cost when it
 * was taken) is never over it.
 */
export const ListJobsOverBudgetInput = ListJobCostsInput;
export type ListJobsOverBudgetInput = z.input<typeof ListJobsOverBudgetInput>;

export const JobsOverBudgetPageDto = JobCostPageDto.extend({
  /** How many jobs of the period and filters are over: the rows of every page together. */
  jobsOver: z.number().int().min(0),
  /** How many jobs the period and filters hold in all. */
  jobs: z.number().int().min(0),
}).strict();
export type JobsOverBudgetPageDto = z.infer<typeof JobsOverBudgetPageDto>;

/** `/finance/job-costs/[orderId]`: one job's sheet. */
export const GetJobCostInput = z
  .object({
    entityId: EntityIdSchema,
    orderId: z.uuid(),
  })
  .strict();
export type GetJobCostInput = z.input<typeof GetJobCostInput>;

/** What wrote a job cost entry (its `ref_type`). */
export const JOB_COST_SOURCES = [
  'stock_movement',
  'project_cost_line',
  'expense_line',
  'warranty_replacement',
  'warranty_credit',
] as const;
export const JobCostSourceSchema = z.enum(JOB_COST_SOURCES);
export type JobCostSource = z.infer<typeof JobCostSourceSchema>;

/** The kinds of a J6 charge, which name a `project_cost_line` source. */
export const JobCostChargeKindSchema = z.enum(['labour', 'contractor', 'other_direct']);

/** One job cost entry with its source named, as far as the viewer reads the source. */
export const JobCostEntryDto = z
  .object({
    id: IdSchema,
    type: JobCostTypeSchema,
    amount: SignedMoneySchema,
    incurredOn: CalendarDateSchema,
    source: JobCostSourceSchema,
    sourceId: z.uuid(),
    /** The project it was charged to; null for an entry on the order. */
    projectId: z.uuid().nullable(),
    /** The dispatch's number, for a dispatch's goods. */
    dispatchNo: z.number().int().nullable(),
    /** The charge's kind and note, for a J6 charge; `reversal` when it undoes another. */
    chargeKind: JobCostChargeKindSchema.nullable(),
    chargeNote: z.string().nullable(),
    reversal: z.boolean(),
    /** The claim's number, for a warranty replacement or a supplier's credit. */
    warrantyClaimNo: z.string().nullable(),
    /** The expense claim and the line's category, for an approved expense. */
    expenseClaimId: z.uuid().nullable(),
    expenseCategory: z.string().nullable(),
  })
  .strict();
export type JobCostEntryDto = z.infer<typeof JobCostEntryDto>;

export const JOB_REVENUE_VOUCHER_KINDS = ['sales', 'credit_note'] as const;

/** A revenue voucher linked to the job: a sale counts up, a credit note down. */
export const JobRevenueVoucherDto = z
  .object({
    id: IdSchema,
    kind: z.enum(JOB_REVENUE_VOUCHER_KINDS),
    voucherNo: z.string(),
    voucherDate: CalendarDateSchema,
    /** Without GST; a credit note's is subtracted from the revenue. */
    taxableValue: MoneySchema,
  })
  .strict();
export type JobRevenueVoucherDto = z.infer<typeof JobRevenueVoucherDto>;

/**
 * The most costs a job sheet lists, oldest first. Its figures count every cost of the job, from
 * the same sums as the list and the totals; past this many, `entriesCut` says the list is cut.
 */
export const JOB_COST_SHEET_ENTRIES_MAX = 2000;

export const JobCostSheetDto = z
  .object({
    orderId: IdSchema,
    entityId: EntityIdSchema,
    soNo: z.string(),
    state: SalesOrderStateSchema,
    confirmedAt: z.iso.datetime().nullable(),
    customerName: z.string().nullable(),
    segment: SegmentSchema.nullable(),
    projects: z.array(
      z.object({ id: z.uuid(), projectNo: z.string(), state: z.string() }).strict(),
    ),
    engineers: z.array(z.object({ id: z.uuid(), name: z.string().nullable() }).strict()),
    budget: z
      .object({
        amount: MoneySchema,
        uncostedItems: z.number().int().min(0),
        takenAt: z.iso.datetime(),
      })
      .strict()
      .nullable(),
    /** The oldest `JOB_COST_SHEET_ENTRIES_MAX` costs at most. */
    entries: z.array(JobCostEntryDto),
    /** True when the job has more costs than `entries` lists; the roll-up counts them all. */
    entriesCut: z.boolean(),
    vouchers: z.array(JobRevenueVoucherDto),
    rollup: JobCostRollupDto,
  })
  .strict();
export type JobCostSheetDto = z.infer<typeof JobCostSheetDto>;

/** How the summary adds jobs up. */
export const JOB_COST_GROUPINGS = ['company', 'segment', 'engineer'] as const;
export const JobCostGroupingSchema = z.enum(JOB_COST_GROUPINGS);
export type JobCostGrouping = z.infer<typeof JobCostGroupingSchema>;

/**
 * `readJobCostSummary`: the period's jobs added up by company, segment or engineer, for one
 * company, or (no `entityId`) for every company the viewer reads at `all` scope.
 */
export const JobCostSummaryInput = z
  .object({
    entityId: EntityIdSchema.optional(),
    ...PeriodShape,
    by: JobCostGroupingSchema,
  })
  .strict()
  .superRefine(checkPeriod);
export type JobCostSummaryInput = z.input<typeof JobCostSummaryInput>;

/** One group's jobs added up. */
export const JobCostGroupDto = z
  .object({
    /** The company's id, the segment, the engineer's id, or `none`. */
    key: z.string(),
    /** The engineer's name; null for the other groupings. */
    name: z.string().nullable(),
    jobs: z.number().int().min(0),
    costs: JobCostAmountsDto,
    totalCost: SignedMoneySchema,
    /** Of the jobs with a full budget alone, as are the two beside it. */
    budget: MoneySchema,
    budgetedMaterial: SignedMoneySchema,
    variance: SignedMoneySchema,
    /** Of the jobs with revenue alone, as is the margin beside it: one credited in full is in neither. */
    revenue: SignedMoneySchema,
    /** The revenue less the costs of the jobs it came from; `totalCost` counts every job's. */
    margin: SignedMoneySchema,
    marginShareBp: z.number().int().nullable(),
    /** The jobs without revenue, and of those the ones credited in full. */
    noRevenueJobs: z.number().int().min(0),
    creditedJobs: z.number().int().min(0),
    budgetIncompleteJobs: z.number().int().min(0),
  })
  .strict();
export type JobCostGroupDto = z.infer<typeof JobCostGroupDto>;

export const JobCostSummaryDto = z
  .object({
    entityId: EntityIdSchema.nullable(),
    entityIds: z.array(EntityIdSchema),
    from: CalendarDateSchema,
    to: CalendarDateSchema,
    by: JobCostGroupingSchema,
    groups: z.array(JobCostGroupDto),
    /**
     * Every job of the period once; under engineers a job counts in each engineer’s group, so the
     * groups need not add up to this.
     */
    total: JobCostGroupDto,
  })
  .strict();
export type JobCostSummaryDto = z.infer<typeof JobCostSummaryDto>;
