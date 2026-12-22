import { z } from 'zod';
import { EntityIdSchema } from '../ids';
import {
  JobCostGroupDto,
  JobCostRowDto,
  JobCostSegmentFilterSchema,
  JobCostSummaryDto,
} from '../finance/job-costs';
import { IncentiveMonthSchema, IncentivePayeeRowDto } from '../hr/incentives';

/**
 * RP1b margins, job-cost variance and incentive statements (docs/03-roadmap-appendix/phase6.md
 * §5, PRD RPT-01's margins and RPT-02; docs/runs/phase6/rp1b-margins.md). Every figure here is
 * FN6's (`listJobCosts`, `readJobCostSummary`) or HR3's (`listIncentiveMonth`), called under the
 * viewer's own grants and row security and passed on as they answer it: these DTOs only wrap
 * theirs, so no figure is worked out again and no field leaves that their whitelists leave out (a
 * referral partner's phone is not in HR3's month rows, so it is not in a statement or its file).
 */

/** The most jobs, engineers or business lines the job-cost variance keeps; past it, `truncated`. */
export const JOB_COST_VARIANCE_ROWS_MAX = 500;
/** The most payees the incentive statements keep; past it, `truncated`. */
export const INCENTIVE_STATEMENTS_ROWS_MAX = 500;

/** How the job-cost variance shows the period's jobs: each job, or added up by one grouping. */
export const JOB_COST_VARIANCE_VIEWS = ['job', 'segment', 'engineer'] as const;
export const JobCostVarianceViewSchema = z.enum(JOB_COST_VARIANCE_VIEWS);
export type JobCostVarianceView = z.infer<typeof JobCostVarianceViewSchema>;

const CalendarDate = z.iso.date();

// Job-cost variance (`/reports/job-cost-variance`, report key `job_cost_variance`).

/**
 * One company's period of IST dates (RP1a's: this month so far when left out, at most
 * `REPORT_PERIOD_DAYS_MAX` days), the view, and with the `job` view a business line as FN6's list
 * takes it (`none` for the jobs with none).
 */
export const JobCostVarianceFilters = z
  .object({
    from: CalendarDate.optional(),
    to: CalendarDate.optional(),
    view: JobCostVarianceViewSchema.default('job'),
    segment: JobCostSegmentFilterSchema.optional(),
  })
  .strict();
export const JobCostVarianceInput = JobCostVarianceFilters.extend({
  entityId: EntityIdSchema,
}).strict();
export type JobCostVarianceInput = z.input<typeof JobCostVarianceInput>;

/**
 * The job-cost variance as its page and its download read it. With the `job` view, `rows` holds
 * the orders confirmed in the period, newest first, as `listJobCosts` answers them (at most
 * `JOB_COST_VARIANCE_ROWS_MAX`); with `segment` or `engineer`, `groups` holds
 * `readJobCostSummary`'s groups. `totals` is always `readJobCostSummary`'s for the same company and
 * period (the business line's group when one is chosen), so it counts every job even when the rows
 * stop at the cap. Under engineers a job counts in full under each engineer who visited it, so
 * the groups need not add up to the totals.
 */
export const JobCostVarianceDto = z
  .object({
    report: z.literal('job_cost_variance'),
    entityId: EntityIdSchema,
    from: CalendarDate,
    to: CalendarDate,
    /** More rows matched than `JOB_COST_VARIANCE_ROWS_MAX` allows; the totals still count all. */
    truncated: z.boolean(),
    view: JobCostVarianceViewSchema,
    segment: JobCostSegmentFilterSchema.nullable(),
    rows: z.array(JobCostRowDto).max(JOB_COST_VARIANCE_ROWS_MAX),
    groups: z.array(JobCostGroupDto).max(JOB_COST_VARIANCE_ROWS_MAX),
    totals: JobCostGroupDto,
  })
  .strict();
export type JobCostVarianceDto = z.infer<typeof JobCostVarianceDto>;

// Incentive statements (HR3's `/hr/incentives`, report key `incentive_statements`).

/** One closed month of one company; the newest closed month when left out. */
export const IncentiveStatementsFilters = z
  .object({ month: IncentiveMonthSchema.optional() })
  .strict();
export const IncentiveStatementsInput = IncentiveStatementsFilters.extend({
  entityId: EntityIdSchema,
}).strict();
export type IncentiveStatementsInput = z.input<typeof IncentiveStatementsInput>;

/**
 * A closed month's payees as `listIncentiveMonth` answers them, in payee order, at most
 * `INCENTIVE_STATEMENTS_ROWS_MAX`. `month` is null only when the company has no closed month.
 * HR3's rows carry a payee's kind, name, leaving day and amounts: no phone, no role.
 */
export const IncentiveStatementsDto = z
  .object({
    report: z.literal('incentive_statements'),
    entityId: EntityIdSchema,
    month: IncentiveMonthSchema.nullable(),
    truncated: z.boolean(),
    rows: z.array(IncentivePayeeRowDto).max(INCENTIVE_STATEMENTS_ROWS_MAX),
  })
  .strict();
export type IncentiveStatementsDto = z.infer<typeof IncentiveStatementsDto>;

// The Executive home's margin on jobs and project margins.

/**
 * The Executive home's "Margin on jobs" (point 3) and project margins (point 4), over the orders
 * confirmed this financial year so far in India: per company, `readJobCostSummary` by business
 * line (its `total` carries the company's budget, material, variance and flags); and, when the
 * home shows more than one company and the viewer reads every one at `all` scope, one
 * `readJobCostSummary` by company for all of them, never a sum made here. A company where the
 * viewer lacks `finance.cost.read` or `finance.read` is left out; with none left, the part is
 * absent.
 */
export const MarginsOverviewDto = z
  .object({
    from: CalendarDate,
    to: CalendarDate,
    companies: z.array(JobCostSummaryDto),
    group: JobCostSummaryDto.nullable(),
  })
  .strict();
export type MarginsOverviewDto = z.infer<typeof MarginsOverviewDto>;
