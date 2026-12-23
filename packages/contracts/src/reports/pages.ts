import { z } from 'zod';
import { MoneySchema, SignedMoneySchema } from '../catalogue/enums';
import { SegmentSchema } from '../crm/enums';
import { EntityIdSchema } from '../ids';
import {
  FulfilmentDto,
  FulfilmentFiguresDto,
  FulfilmentFilters,
  FunnelFiguresDto,
  FunnelFilters,
  FunnelGroupSchema,
  FunnelRowDto,
  LoanStatusDto,
  LoanStatusFilters,
  ProjectCycleDto,
  ProjectCycleFilters,
  ProjectCycleRowDto,
  QuoteToOrderDto,
  QuoteToOrderFiguresDto,
  QuoteToOrderFilters,
  REPORT_ROWS_MAX,
  SubsidyStatusDto,
  SubsidyStatusFilters,
} from './library';
import { JobCostVarianceDto, JobCostVarianceFilters } from './margins';

/**
 * What the pages of the report library read (docs/runs/phase7/vs-insight.md): the library itself,
 * and each report over a chosen period with the matching earlier days beside it. A page's answer
 * holds the report its download gives, under the same viewer; the downloads (`library.ts`) keep
 * the period asked for and carry no comparison.
 */

// The library.

/** The groups the library shows its reports in. */
export const REPORT_LIBRARY_GROUPS = ['sales', 'stock', 'projects', 'money', 'people'] as const;
export const ReportLibraryGroupSchema = z.enum(REPORT_LIBRARY_GROUPS);
export type ReportLibraryGroup = z.infer<typeof ReportLibraryGroupSchema>;

/** Every report the library lists, group by group, in its order. */
export const LIBRARY_REPORTS = [
  // Leads by source, campaign, caller and business line, with their orders (`funnel`, `ad_roi`).
  'leads_and_orders',
  'quote_to_order',
  'fulfilment',
  // The five stock reports, and what the stock is worth.
  'stock_on_hand',
  'backorders',
  'stock_ageing',
  'movements',
  'stock_valuation',
  'purchase_orders',
  'job_cost_variance',
  'project_cycle',
  'subsidy_status',
  'payments_due',
  'loan_status',
  'incentive_statements',
] as const;
export const LibraryReportSchema = z.enum(LIBRARY_REPORTS);
export type LibraryReport = z.infer<typeof LibraryReportSchema>;

/** The dates a report takes: a period, now, one day, or a closed month. */
export const ReportDatesSchema = z.enum(['period', 'now', 'day', 'month']);
export type ReportDates = z.infer<typeof ReportDatesSchema>;

/** The reports one person may read, in the library's order; a group with none is left out. */
export const ReportLibraryDto = z.array(
  z
    .object({
      group: ReportLibraryGroupSchema,
      reports: z
        .array(z.object({ report: LibraryReportSchema, dates: ReportDatesSchema }).strict())
        .min(1),
    })
    .strict(),
);
export type ReportLibraryDto = z.infer<typeof ReportLibraryDto>;

// The period, and the days set beside it.

/**
 * How a page asks for its dates: this month to today, the month before it, this month and the two
 * before it to today, or the dates a person chose.
 */
export const REPORT_PERIODS = ['this_month', 'last_month', 'last_3_months', 'dates'] as const;
export const ReportPeriodSchema = z.enum(REPORT_PERIODS);
export type ReportPeriodChoice = z.infer<typeof ReportPeriodSchema>;

const PeriodChoice = { period: ReportPeriodSchema.default('this_month') };

/** Chosen dates name their first day; every other choice names none, so the server's clock decides. */
function checkChoice(
  v: {
    period: ReportPeriodChoice;
    filters: { from?: string | undefined; to?: string | undefined };
  },
  ctx: z.RefinementCtx,
): void {
  if (v.period === 'dates') {
    if (v.filters.from === undefined) {
      ctx.addIssue({ code: 'custom', message: 'chosen dates name a first day', path: ['filters'] });
    }
  } else if (v.filters.from !== undefined || v.filters.to !== undefined) {
    ctx.addIssue({ code: 'custom', message: 'this choice sets its own dates', path: ['filters'] });
  }
}

/** The earlier days a report is compared with, named so the page can say which they are. */
const Before = { from: z.iso.date(), to: z.iso.date() };

// Where leads and orders come from: the funnel and ad ROI as one page.

export const LeadsAndOrdersInput = z
  .object({ entityId: EntityIdSchema, ...PeriodChoice, filters: FunnelFilters })
  .strict()
  .superRefine(checkChoice);
export type LeadsAndOrdersInput = z.input<typeof LeadsAndOrdersInput>;

const count = z.number().int().min(0);

/**
 * The funnel's figures, with ad ROI's orders confirmed from the same leads and their value. `won`
 * counts leads that ordered; `orders` counts orders.
 */
export const LeadsAndOrdersFiguresDto = FunnelFiguresDto.extend({
  orders: count,
  ordersValue: MoneySchema,
}).strict();
export type LeadsAndOrdersFiguresDto = z.infer<typeof LeadsAndOrdersFiguresDto>;

/** One group; `orders` and `ordersValue` are null for a caller or a business line. */
export const LeadsAndOrdersRowDto = FunnelRowDto.extend({
  orders: count.nullable(),
  ordersValue: MoneySchema.nullable(),
}).strict();
export type LeadsAndOrdersRowDto = z.infer<typeof LeadsAndOrdersRowDto>;

export const LeadsAndOrdersDto = z
  .object({
    entityId: EntityIdSchema,
    from: z.iso.date(),
    to: z.iso.date(),
    groupBy: FunnelGroupSchema,
    segment: SegmentSchema.nullable(),
    rows: z.array(LeadsAndOrdersRowDto).max(REPORT_ROWS_MAX.funnel),
    /** More groups matched than the page keeps; the totals still count every lead. */
    truncated: z.boolean(),
    totals: LeadsAndOrdersFiguresDto,
    before: z.object({ ...Before, totals: LeadsAndOrdersFiguresDto }).strict(),
  })
  .strict();
export type LeadsAndOrdersDto = z.infer<typeof LeadsAndOrdersDto>;

// The other reports over a period.

/** One report over a chosen period, with the filters its download takes. */
export const ReportPageInput = z
  .discriminatedUnion('report', [
    z
      .object({
        report: z.literal('quote_to_order'),
        entityId: EntityIdSchema,
        ...PeriodChoice,
        filters: QuoteToOrderFilters,
      })
      .strict(),
    z
      .object({
        report: z.literal('fulfilment'),
        entityId: EntityIdSchema,
        ...PeriodChoice,
        filters: FulfilmentFilters,
      })
      .strict(),
    z
      .object({
        report: z.literal('project_cycle'),
        entityId: EntityIdSchema,
        ...PeriodChoice,
        filters: ProjectCycleFilters,
      })
      .strict(),
    z
      .object({
        report: z.literal('loan_status'),
        entityId: EntityIdSchema,
        ...PeriodChoice,
        filters: LoanStatusFilters,
      })
      .strict(),
    z
      .object({
        report: z.literal('subsidy_status'),
        entityId: EntityIdSchema,
        ...PeriodChoice,
        filters: SubsidyStatusFilters,
      })
      .strict(),
  ])
  .superRefine(checkChoice);
export type ReportPageInput = z.input<typeof ReportPageInput>;

/**
 * A report and, where it covers what was done in its days, the totals of the matching earlier days.
 * Loans and subsidy applications are counted by where they stand now, and no picture of an earlier
 * day is kept, so they have none.
 */
export const ReportPageDto = z.discriminatedUnion('report', [
  z
    .object({
      report: z.literal('quote_to_order'),
      answer: QuoteToOrderDto,
      before: z.object({ ...Before, totals: QuoteToOrderFiguresDto }).strict(),
    })
    .strict(),
  z
    .object({
      report: z.literal('fulfilment'),
      answer: FulfilmentDto,
      before: z.object({ ...Before, totals: FulfilmentFiguresDto }).strict(),
    })
    .strict(),
  z
    .object({
      report: z.literal('project_cycle'),
      answer: ProjectCycleDto,
      /** The projects started in the earlier days, and each of their steps' usual days. */
      before: z
        .object({
          ...Before,
          projects: count,
          steps: z.array(ProjectCycleRowDto.pick({ key: true, medianDays: true }).strict()),
        })
        .strict(),
    })
    .strict(),
  z.object({ report: z.literal('loan_status'), answer: LoanStatusDto, before: z.null() }).strict(),
  z
    .object({ report: z.literal('subsidy_status'), answer: SubsidyStatusDto, before: z.null() })
    .strict(),
]);
export type ReportPageDto = z.infer<typeof ReportPageDto>;

// Job costs against budget (`finance.cost.read`, people only).

export const JobCostsAgainstBudgetInput = z
  .object({ entityId: EntityIdSchema, ...PeriodChoice, filters: JobCostVarianceFilters })
  .strict()
  .superRefine(checkChoice);
export type JobCostsAgainstBudgetInput = z.input<typeof JobCostsAgainstBudgetInput>;

/**
 * The job-cost variance with, in its `job` view, the jobs over budget first (the furthest over
 * first, then the rest as the report lists them) and what the rows come to. `jobs` counts the rows
 * read: when `answer.truncated`, they are the first of more, and the page says so. A job without a
 * full budget is neither over nor under, and is counted apart. `budget` is null for the views that
 * add jobs up.
 */
export const JobCostsAgainstBudgetDto = z
  .object({
    answer: JobCostVarianceDto,
    budget: z
      .object({
        jobs: count,
        over: count,
        /** What the jobs over budget are past it by, together. */
        overBy: SignedMoneySchema,
        withoutFullBudget: count,
      })
      .strict()
      .nullable(),
  })
  .strict();
export type JobCostsAgainstBudgetDto = z.infer<typeof JobCostsAgainstBudgetDto>;
