import { z } from 'zod';
import { MoneySchema } from '../catalogue/enums';
import { SegmentSchema } from '../crm/enums';
import { CustomerLoanStateSchema } from '../crm/loans';
import { EntityIdSchema, IdSchema } from '../ids';
import { StockValuationDto } from '../inventory/stock';
import { ProjectSegmentSchema } from '../projects/enums';
import { SUBSIDY_GATE_KEYS, SubsidyGateKeySchema, SubsidyStageSchema } from '../projects/subsidy';
// RP1b's reports (point 7): the job-cost variance and the incentive statements.
import {
  INCENTIVE_STATEMENTS_ROWS_MAX,
  IncentiveStatementsDto,
  IncentiveStatementsFilters,
  JOB_COST_VARIANCE_ROWS_MAX,
  JobCostVarianceDto,
  JobCostVarianceFilters,
} from './margins';

/**
 * RP1a the report library (docs/03-roadmap-appendix/phase6.md §2 question 9 (a), §5, PRD RPT-01
 * and RPT-02; BLUEPRINT §8.10): each report is a query of one company over a period of calendar
 * dates in India, read under the viewer's own grants (`reports.read` and the report's own data
 * grant) and row security. Its download is the command `reports.report.export`, audited with the
 * report, its filters and its row count. Every figure is a count or a selling value: no cost,
 * margin or rate leaves a report but the stock valuation's and RP1b's job-cost variance, which
 * need `finance.cost.read`; RP1b's incentive statements carry pay under HR3's row security.
 */

/** The library's reports, in the order the library lists them. */
export const REPORT_KEYS = [
  'funnel',
  'ad_roi',
  'quote_to_order',
  // D2's part (point 10): order fulfilment time, read from the dispatches.
  'fulfilment',
  'project_cycle',
  'loan_status',
  // J4's part (point 10): the PM Surya Ghar applications by stage.
  'subsidy_status',
  'stock_valuation',
  // RP1b's part (point 7): job-cost variance (FN6) and incentive statements (HR3).
  'job_cost_variance',
  'incentive_statements',
] as const;
export const ReportKeySchema = z.enum(REPORT_KEYS);
export type ReportKey = z.infer<typeof ReportKeySchema>;

/** The longest period a report reads, in days, both ends counted. */
export const REPORT_PERIOD_DAYS_MAX = 366;

/**
 * The most rows each report answers. The screen shows that many and says more were left out; a
 * download over it is refused (`report_too_large`), never cut short.
 */
export const REPORT_ROWS_MAX = {
  funnel: 500,
  ad_roi: 500,
  quote_to_order: 500,
  // One row per business line.
  fulfilment: 10,
  project_cycle: 200,
  loan_status: 20,
  // One row per stage of the flow.
  subsidy_status: 20,
  stock_valuation: 2000,
  // RP1b's part (point 7): one row per job (or engineer), and one per payee.
  job_cost_variance: JOB_COST_VARIANCE_ROWS_MAX,
  incentive_statements: INCENTIVE_STATEMENTS_ROWS_MAX,
} as const satisfies Record<ReportKey, number>;

const count = z.number().int().min(0);
const CalendarDate = z.iso.date();

/**
 * A period of calendar dates in India, both ends counted. Left out, a report reads this month so
 * far; `to` may not come before `from`, nor the period run past `REPORT_PERIOD_DAYS_MAX` days.
 */
const PeriodFilters = {
  from: CalendarDate.optional(),
  to: CalendarDate.optional(),
};

const PeriodAnswer = {
  entityId: EntityIdSchema,
  from: CalendarDate,
  to: CalendarDate,
  /** More rows matched than `REPORT_ROWS_MAX` allows; the totals still count every one. */
  truncated: z.boolean(),
};

// Funnel by source, campaign, caller and business line.

export const FUNNEL_GROUPS = ['source', 'campaign', 'caller', 'segment'] as const;
export const FunnelGroupSchema = z.enum(FUNNEL_GROUPS);
export type FunnelGroup = z.infer<typeof FunnelGroupSchema>;

export const FunnelFilters = z
  .object({
    ...PeriodFilters,
    groupBy: FunnelGroupSchema.default('source'),
    segment: SegmentSchema.optional(),
  })
  .strict();
export const FunnelInput = FunnelFilters.extend({ entityId: EntityIdSchema }).strict();
export type FunnelInput = z.input<typeof FunnelInput>;

/** How far the leads of one group got: every figure counts leads made in the period. */
export const FunnelFiguresDto = z
  .object({ leads: count, qualified: count, quoted: count, won: count, lost: count })
  .strict();
export type FunnelFiguresDto = z.infer<typeof FunnelFiguresDto>;

/**
 * One group of the funnel: a source (`key` its id), a campaign (`key` its name as the lead
 * carries it), a caller (`key` the lead's owner) or a business line (`key` the segment, which every
 * lead has). A null `key` is the leads with none: no source, no campaign, or no owner. `name` is
 * the source's or caller's name; a campaign's is its key, and a business line has none.
 */
export const FunnelRowDto = FunnelFiguresDto.extend({
  key: z.string().nullable(),
  name: z.string().nullable(),
}).strict();
export type FunnelRowDto = z.infer<typeof FunnelRowDto>;

export const FunnelDto = z
  .object({
    report: z.literal('funnel'),
    ...PeriodAnswer,
    groupBy: FunnelGroupSchema,
    segment: SegmentSchema.nullable(),
    rows: z.array(FunnelRowDto).max(REPORT_ROWS_MAX.funnel),
    totals: FunnelFiguresDto,
  })
  .strict();
export type FunnelDto = z.infer<typeof FunnelDto>;

// Ad ROI: attribution only, since the BOS holds no ad spend.

export const AdRoiFilters = z.object({ ...PeriodFilters }).strict();
export const AdRoiInput = AdRoiFilters.extend({ entityId: EntityIdSchema }).strict();
export type AdRoiInput = z.input<typeof AdRoiInput>;

/** The leads made in the period, those won, and the orders confirmed from them with their value. */
export const AdRoiFiguresDto = z
  .object({ leads: count, won: count, orders: count, ordersValue: MoneySchema })
  .strict();
export type AdRoiFiguresDto = z.infer<typeof AdRoiFiguresDto>;

export const AdRoiRowDto = AdRoiFiguresDto.extend({
  sourceId: IdSchema.nullable(),
  sourceName: z.string().nullable(),
  /** The campaign as the lead carries it; null for none. */
  campaign: z.string().nullable(),
}).strict();
export type AdRoiRowDto = z.infer<typeof AdRoiRowDto>;

export const AdRoiDto = z
  .object({
    report: z.literal('ad_roi'),
    ...PeriodAnswer,
    rows: z.array(AdRoiRowDto).max(REPORT_ROWS_MAX.ad_roi),
    totals: AdRoiFiguresDto,
  })
  .strict();
export type AdRoiDto = z.infer<typeof AdRoiDto>;

// Quote to order.

export const QUOTE_ORDER_GROUPS = ['segment', 'caller'] as const;
export const QuoteOrderGroupSchema = z.enum(QUOTE_ORDER_GROUPS);
export type QuoteOrderGroup = z.infer<typeof QuoteOrderGroupSchema>;

export const QuoteToOrderFilters = z
  .object({
    ...PeriodFilters,
    groupBy: QuoteOrderGroupSchema.default('segment'),
    segment: SegmentSchema.optional(),
  })
  .strict();
export const QuoteToOrderInput = QuoteToOrderFilters.extend({ entityId: EntityIdSchema }).strict();
export type QuoteToOrderInput = z.input<typeof QuoteToOrderInput>;

/**
 * The quotes sent to the customer in the period (not replaced by a re-quote), those accepted, and
 * the orders confirmed from them; `ratePercent` is orders per quote, to one decimal, null with no
 * quote.
 */
export const QuoteToOrderFiguresDto = z
  .object({ quotes: count, accepted: count, orders: count, ratePercent: z.number().nullable() })
  .strict();
export type QuoteToOrderFiguresDto = z.infer<typeof QuoteToOrderFiguresDto>;

/** One segment (`key` the segment) or caller (`key` the lead's owner, null for none). */
export const QuoteToOrderRowDto = QuoteToOrderFiguresDto.extend({
  key: z.string().nullable(),
  name: z.string().nullable(),
}).strict();
export type QuoteToOrderRowDto = z.infer<typeof QuoteToOrderRowDto>;

export const QuoteToOrderDto = z
  .object({
    report: z.literal('quote_to_order'),
    ...PeriodAnswer,
    groupBy: QuoteOrderGroupSchema,
    segment: SegmentSchema.nullable(),
    rows: z.array(QuoteToOrderRowDto).max(REPORT_ROWS_MAX.quote_to_order),
    totals: QuoteToOrderFiguresDto,
    /**
     * The quotes made in the period that were sent before the time of sending was kept: left out
     * of every figure, since no other date says when they were sent.
     */
    withoutSentTime: count,
  })
  .strict();
export type QuoteToOrderDto = z.infer<typeof QuoteToOrderDto>;

// Order fulfilment time (D2's part, point 10).

export const FulfilmentFilters = z.object({ ...PeriodFilters }).strict();
export const FulfilmentInput = FulfilmentFilters.extend({ entityId: EntityIdSchema }).strict();
export type FulfilmentInput = z.input<typeof FulfilmentInput>;

/**
 * The orders confirmed in the period (not cancelled): how many, how many are delivered in full
 * (dispatched, invoiced or closed) and how many are still open (confirmed, or partly delivered).
 * `medianDays` and `p90Days` are the days from confirming a delivered order to its last delivered
 * dispatch, to one decimal, null with none delivered; `oldestOpenDays` is the whole days the
 * oldest open order has waited since it was confirmed, null with none open.
 */
export const FulfilmentFiguresDto = z
  .object({
    orders: count,
    delivered: count,
    open: count,
    medianDays: z.number().min(0).nullable(),
    p90Days: z.number().min(0).nullable(),
    oldestOpenDays: count.nullable(),
  })
  .strict();
export type FulfilmentFiguresDto = z.infer<typeof FulfilmentFiguresDto>;

/** One business line: the segment of the order's lead, and dealers' orders without a lead. */
export const FulfilmentRowDto = FulfilmentFiguresDto.extend({ segment: SegmentSchema }).strict();
export type FulfilmentRowDto = z.infer<typeof FulfilmentRowDto>;

export const FulfilmentDto = z
  .object({
    report: z.literal('fulfilment'),
    ...PeriodAnswer,
    rows: z.array(FulfilmentRowDto).max(REPORT_ROWS_MAX.fulfilment),
    totals: FulfilmentFiguresDto,
  })
  .strict();
export type FulfilmentDto = z.infer<typeof FulfilmentDto>;

// Project cycle time per step.

/**
 * One kind of project at a time, by the flow it follows: a business line's own checklist, or PM
 * Surya Ghar's, whose projects have stages and gates in place of steps.
 */
export const PROJECT_CYCLE_KINDS = [...ProjectSegmentSchema.options, 'surya_ghar'] as const;
export const ProjectCycleKindSchema = z.enum(PROJECT_CYCLE_KINDS);
export type ProjectCycleKind = z.infer<typeof ProjectCycleKindSchema>;

export const ProjectCycleFilters = z
  .object({ ...PeriodFilters, kind: ProjectCycleKindSchema.optional() })
  .strict();
export const ProjectCycleInput = ProjectCycleFilters.extend({ entityId: EntityIdSchema }).strict();
export type ProjectCycleInput = z.input<typeof ProjectCycleInput>;

/**
 * One step of the projects started in the period: how many did it, skipped it or still have it
 * open, and the days from the step before it was done (or the project's start) to it being done,
 * skipped steps left out: the median, and the days nine in ten took at most; null when none did
 * it. `waitingNow` counts the active projects whose current step it is, whenever they started: the
 * projects list by that step (and business line) in progress.
 */
export const ProjectCycleRowDto = z
  .object({
    key: z.string(),
    /** The step's own title where the project's checklist names one; else the key's name. */
    title: z.string().nullable(),
    position: z.number().int().min(1),
    done: count,
    skipped: count,
    open: count,
    medianDays: z.number().nullable(),
    p90Days: z.number().nullable(),
    waitingNow: count,
  })
  .strict();
export type ProjectCycleRowDto = z.infer<typeof ProjectCycleRowDto>;

/**
 * One subsidy gate (J4's part, point 10) of the PM Surya Ghar projects started in the period: how
 * many are approved, returned (rejected, not yet sent again), waiting for the portal's or the
 * DISCOM's answer, and not sent yet, and the median days from a gate's last sending to its answer
 * (approved or returned), as a step's are counted: gates without an answer are counted and left
 * out of the median, which is null when none was answered.
 */
export const ProjectCycleGateRowDto = z
  .object({
    gate: SubsidyGateKeySchema,
    approved: count,
    returned: count,
    waiting: count,
    notSent: count,
    medianDays: z.number().min(0).nullable(),
  })
  .strict();
export type ProjectCycleGateRowDto = z.infer<typeof ProjectCycleGateRowDto>;

export const ProjectCycleDto = z
  .object({
    report: z.literal('project_cycle'),
    ...PeriodAnswer,
    /** The kind of project read; null for every kind together. */
    kind: ProjectCycleKindSchema.nullable(),
    /** The projects started in the period, other than cancelled ones. */
    projects: count,
    rows: z.array(ProjectCycleRowDto).max(REPORT_ROWS_MAX.project_cycle),
    /** J4's gates, in their order; none when no project of the period follows the subsidy flow. */
    gates: z.array(ProjectCycleGateRowDto).max(SUBSIDY_GATE_KEYS.length),
  })
  .strict();
export type ProjectCycleDto = z.infer<typeof ProjectCycleDto>;

// Loan status.

export const LoanStatusFilters = z.object({ ...PeriodFilters }).strict();
export const LoanStatusInput = LoanStatusFilters.extend({ entityId: EntityIdSchema }).strict();
export type LoanStatusInput = z.input<typeof LoanStatusInput>;

/** The customer loans applied for in the period now in one state, and the oldest's days in it. */
export const LoanStatusRowDto = z
  .object({ state: CustomerLoanStateSchema, loans: count, oldestDays: count.nullable() })
  .strict();
export type LoanStatusRowDto = z.infer<typeof LoanStatusRowDto>;

export const LoanStatusDto = z
  .object({
    report: z.literal('loan_status'),
    ...PeriodAnswer,
    rows: z.array(LoanStatusRowDto).max(REPORT_ROWS_MAX.loan_status),
    loans: count,
  })
  .strict();
export type LoanStatusDto = z.infer<typeof LoanStatusDto>;

// Subsidy status (J4's part, point 10).

export const SubsidyStatusFilters = z.object({ ...PeriodFilters }).strict();
export const SubsidyStatusInput = SubsidyStatusFilters.extend({
  entityId: EntityIdSchema,
}).strict();
export type SubsidyStatusInput = z.input<typeof SubsidyStatusInput>;

/**
 * The PM Surya Ghar applications opened in the period now at one stage of the flow, and the
 * oldest's whole days at it.
 */
export const SubsidyStatusRowDto = z
  .object({ stage: SubsidyStageSchema, applications: count, oldestDays: count.nullable() })
  .strict();
export type SubsidyStatusRowDto = z.infer<typeof SubsidyStatusRowDto>;

export const SubsidyStatusDto = z
  .object({
    report: z.literal('subsidy_status'),
    ...PeriodAnswer,
    rows: z.array(SubsidyStatusRowDto).max(REPORT_ROWS_MAX.subsidy_status),
    applications: count,
  })
  .strict();
export type SubsidyStatusDto = z.infer<typeof SubsidyStatusDto>;

// Stock valuation: the existing view (`readStockValuation`, `finance.cost.read`), downloaded.

export const StockValuationFilters = z.object({ asOf: CalendarDate }).strict();

/** The stock valuation as its download answers it: the view's own answer, named. */
export const StockValuationReportDto = StockValuationDto.extend({
  report: z.literal('stock_valuation'),
}).strict();
export type StockValuationReportDto = z.infer<typeof StockValuationReportDto>;

// The download.

/** `reports.report.export`: one report of one company, with the filters its screen sends. */
export const ExportReportInput = z.discriminatedUnion('report', [
  z
    .object({ report: z.literal('funnel'), entityId: EntityIdSchema, filters: FunnelFilters })
    .strict(),
  z
    .object({ report: z.literal('ad_roi'), entityId: EntityIdSchema, filters: AdRoiFilters })
    .strict(),
  z
    .object({
      report: z.literal('quote_to_order'),
      entityId: EntityIdSchema,
      filters: QuoteToOrderFilters,
    })
    .strict(),
  z
    .object({
      report: z.literal('fulfilment'),
      entityId: EntityIdSchema,
      filters: FulfilmentFilters,
    })
    .strict(),
  z
    .object({
      report: z.literal('project_cycle'),
      entityId: EntityIdSchema,
      filters: ProjectCycleFilters,
    })
    .strict(),
  z
    .object({
      report: z.literal('loan_status'),
      entityId: EntityIdSchema,
      filters: LoanStatusFilters,
    })
    .strict(),
  z
    .object({
      report: z.literal('subsidy_status'),
      entityId: EntityIdSchema,
      filters: SubsidyStatusFilters,
    })
    .strict(),
  z
    .object({
      report: z.literal('stock_valuation'),
      entityId: EntityIdSchema,
      filters: StockValuationFilters,
    })
    .strict(),
  // RP1b's part (point 7).
  z
    .object({
      report: z.literal('job_cost_variance'),
      entityId: EntityIdSchema,
      filters: JobCostVarianceFilters,
    })
    .strict(),
  z
    .object({
      report: z.literal('incentive_statements'),
      entityId: EntityIdSchema,
      filters: IncentiveStatementsFilters,
    })
    .strict(),
]);
export type ExportReportInput = z.input<typeof ExportReportInput>;

/** What a download answers: the report as its screen reads it. */
export const ReportDto = z.discriminatedUnion('report', [
  FunnelDto,
  AdRoiDto,
  QuoteToOrderDto,
  FulfilmentDto,
  ProjectCycleDto,
  LoanStatusDto,
  SubsidyStatusDto,
  StockValuationReportDto,
  // RP1b's part (point 7).
  JobCostVarianceDto,
  IncentiveStatementsDto,
]);
export type ReportDto = z.infer<typeof ReportDto>;
