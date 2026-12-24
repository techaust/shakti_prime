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
 * and each report over a chosen period. A page's answer is the report its download gives, under the
 * same viewer. The totals of the matching earlier days are a read of their own, so a page shows the
 * days asked for without waiting for the days before; a download carries none.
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

const PeriodChoice = {
  period: ReportPeriodSchema.default('this_month'),
  /**
   * The day in India on which the page asked, which every choice but chosen dates counts from. A
   * page reads several times, and each has to mean the days its header names, though midnight
   * passes between two of them. Without it the server's own clock is asked.
   */
  today: z.iso.date().optional(),
};

/** Chosen dates name their first day; every other choice names none, so the day asked decides. */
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
const EarlierDays = { from: z.iso.date(), to: z.iso.date() };

// Where leads and orders come from: the funnel and ad ROI as one page.

export const LeadsAndOrdersInput = z
  .object({ entityId: EntityIdSchema, ...PeriodChoice, filters: FunnelFilters })
  .strict()
  .superRefine(checkChoice);
export type LeadsAndOrdersInput = z.input<typeof LeadsAndOrdersInput>;

const count = z.number().int().min(0);

/**
 * The orders confirmed in the chosen days, as Home counts them: whichever lead they came from, or
 * none.
 */
export const ConfirmedOrdersDto = z.object({ orders: count, ordersValue: MoneySchema }).strict();
export type ConfirmedOrdersDto = z.infer<typeof ConfirmedOrdersDto>;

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
    /** Beside the orders of these leads; null for a reader Home shows no such count. */
    confirmed: ConfirmedOrdersDto.nullable(),
  })
  .strict();
export type LeadsAndOrdersDto = z.infer<typeof LeadsAndOrdersDto>;

/** The same totals for the matching earlier days, asked for with the page's own input. */
export const LeadsAndOrdersBeforeDto = z
  .object({ ...EarlierDays, totals: LeadsAndOrdersFiguresDto })
  .strict();
export type LeadsAndOrdersBeforeDto = z.infer<typeof LeadsAndOrdersBeforeDto>;

// The other reports over a period.

const asPage = <K extends ReportPageKey, F extends z.ZodType>(report: K, filters: F) =>
  z
    .object({ report: z.literal(report), entityId: EntityIdSchema, ...PeriodChoice, filters })
    .strict();
type ReportPageKey =
  'quote_to_order' | 'fulfilment' | 'project_cycle' | 'loan_status' | 'subsidy_status';

const QuoteToOrderPage = asPage('quote_to_order', QuoteToOrderFilters);
const FulfilmentPage = asPage('fulfilment', FulfilmentFilters);
const ProjectCyclePage = asPage('project_cycle', ProjectCycleFilters);

/** One report over a chosen period, with the filters its download takes. */
export const ReportPageInput = z
  .discriminatedUnion('report', [
    QuoteToOrderPage,
    FulfilmentPage,
    ProjectCyclePage,
    asPage('loan_status', LoanStatusFilters),
    asPage('subsidy_status', SubsidyStatusFilters),
  ])
  .superRefine(checkChoice);
export type ReportPageInput = z.input<typeof ReportPageInput>;

/** A report as its page shows it: the one its download gives for the chosen days. */
export const ReportPageDto = z.discriminatedUnion('report', [
  QuoteToOrderDto,
  FulfilmentDto,
  ProjectCycleDto,
  LoanStatusDto,
  SubsidyStatusDto,
]);
export type ReportPageDto = z.infer<typeof ReportPageDto>;

/**
 * The reports that tell what was done in their days, which can be set beside the days before. Loans
 * and subsidy applications are counted by where they stand now, and no picture of an earlier day is
 * kept, so they have none.
 */
export const ReportBeforeInput = z
  .discriminatedUnion('report', [QuoteToOrderPage, FulfilmentPage, ProjectCyclePage])
  .superRefine(checkChoice);
export type ReportBeforeInput = z.input<typeof ReportBeforeInput>;

/** The totals of the matching earlier days, under the filters the page sent. */
export const ReportBeforeDto = z.discriminatedUnion('report', [
  z
    .object({
      report: z.literal('quote_to_order'),
      ...EarlierDays,
      totals: QuoteToOrderFiguresDto,
    })
    .strict(),
  z
    .object({ report: z.literal('fulfilment'), ...EarlierDays, totals: FulfilmentFiguresDto })
    .strict(),
  z
    .object({
      report: z.literal('project_cycle'),
      ...EarlierDays,
      /** The projects started in the earlier days, and each of their steps' usual days. */
      projects: count,
      steps: z.array(ProjectCycleRowDto.pick({ key: true, medianDays: true }).strict()),
    })
    .strict(),
]);
export type ReportBeforeDto = z.infer<typeof ReportBeforeDto>;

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
