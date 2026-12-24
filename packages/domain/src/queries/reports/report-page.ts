import {
  ReportBeforeDto,
  ReportBeforeInput,
  ReportPageInput,
  type ReportPageDto,
} from '@shakti/contracts';
import { parseQueryInput } from '../parse-input';
import { fulfilmentTotals, readFulfilment } from './fulfilment';
import { readLoanStatus } from './loan-status';
import { projectCycleBefore, readProjectCycle } from './project-cycle';
import { quoteToOrderTotals, readQuoteToOrder } from './quote-to-order';
import { chosenPeriod, comparedPeriod, dayAsked, requireReport, type ReportCtx } from './shared';
import { readSubsidyStatus } from './subsidy-status';

/**
 * A report as its page shows it (docs/runs/phase7/vs-insight.md point 5): the report its download
 * gives, for the days the page's choice names, under the same viewer. Gated as the report is.
 */
export async function readReportPage(
  ctx: ReportCtx,
  raw: unknown,
  now: Date = new Date(),
): Promise<ReportPageDto> {
  const input = parseQueryInput(ReportPageInput, raw, 'reports.page');
  const { from, to } = chosenPeriod(input.period, input.filters, dayAsked(input.today, now));
  /** What the report's own query takes: the filters, with the chosen days. */
  const asked = <F>(filters: F) => ({ ...filters, entityId: input.entityId, from, to });
  switch (input.report) {
    case 'quote_to_order':
      return readQuoteToOrder(ctx, asked(input.filters), now);
    case 'fulfilment':
      return readFulfilment(ctx, asked(input.filters), now);
    case 'project_cycle':
      return readProjectCycle(ctx, asked(input.filters), now);
    case 'loan_status':
      return readLoanStatus(ctx, asked(input.filters), now);
    case 'subsidy_status':
      return readSubsidyStatus(ctx, asked(input.filters), now);
  }
}

/**
 * The totals of the matching earlier days (point 4, `comparedPeriod()`), under the same viewer and
 * with the filters the page sent, so both sides are of the rows that person may see. A read of its
 * own: the page shows the chosen days without waiting for it.
 */
export async function readReportBefore(
  ctx: ReportCtx,
  raw: unknown,
  now: Date = new Date(),
): Promise<ReportBeforeDto> {
  const input = parseQueryInput(ReportBeforeInput, raw, 'reports.before');
  requireReport(ctx, input.entityId, input.report);
  const earlier = comparedPeriod(
    input.period,
    chosenPeriod(input.period, input.filters, dayAsked(input.today, now)),
  );
  const { from, to } = earlier;
  const query = { ...input.filters, entityId: input.entityId };
  switch (input.report) {
    case 'quote_to_order': {
      const totals = await quoteToOrderTotals(ctx, query, earlier);
      return ReportBeforeDto.parse({ report: input.report, from, to, totals });
    }
    case 'fulfilment': {
      const totals = await fulfilmentTotals(ctx, query, earlier, now);
      return ReportBeforeDto.parse({ report: input.report, from, to, totals });
    }
    case 'project_cycle': {
      const before = await projectCycleBefore(ctx, query, earlier);
      return ReportBeforeDto.parse({ report: input.report, from, to, ...before });
    }
  }
}
