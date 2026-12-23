import { ReportPageDto, ReportPageInput } from '@shakti/contracts';
import { parseQueryInput } from '../parse-input';
import { fulfilmentTotals, readFulfilment } from './fulfilment';
import { readLoanStatus } from './loan-status';
import { projectCycleBefore, readProjectCycle } from './project-cycle';
import { quoteToOrderTotals, readQuoteToOrder } from './quote-to-order';
import { chosenPeriod, comparedPeriod, requireReport, type ReportCtx } from './shared';
import { readSubsidyStatus } from './subsidy-status';

/**
 * A report as its page shows it (docs/runs/phase7/vs-insight.md point 4): the report its download
 * gives for the chosen days, and the totals of the matching earlier days (`comparedPeriod()`), read
 * in the same transaction under the same viewer with the same filters, so both sides are of the same
 * rows a person may see. Loans and subsidy applications are counted by where they stand now, so
 * they have no earlier days. Gated as the report itself is.
 */
export async function readReportPage(
  ctx: ReportCtx,
  raw: unknown,
  now: Date = new Date(),
): Promise<ReportPageDto> {
  const input = parseQueryInput(ReportPageInput, raw, 'reports.page');
  requireReport(ctx, input.entityId, input.report);
  const period = chosenPeriod(input.period, input.filters, now);
  const earlier = comparedPeriod(input.period, period);
  const { from, to } = earlier;
  /** What the report's own query takes: the filters, with the chosen days. */
  const asked = <F>(filters: F) => ({
    ...filters,
    entityId: input.entityId,
    from: period.from,
    to: period.to,
  });
  switch (input.report) {
    case 'quote_to_order': {
      const query = asked(input.filters);
      const [answer, totals] = await Promise.all([
        readQuoteToOrder(ctx, query, now),
        quoteToOrderTotals(ctx, query, earlier),
      ]);
      return ReportPageDto.parse({ report: input.report, answer, before: { from, to, totals } });
    }
    case 'fulfilment': {
      const query = asked(input.filters);
      const [answer, totals] = await Promise.all([
        readFulfilment(ctx, query, now),
        fulfilmentTotals(ctx, query, earlier, now),
      ]);
      return ReportPageDto.parse({ report: input.report, answer, before: { from, to, totals } });
    }
    case 'project_cycle': {
      const query = asked(input.filters);
      const [answer, before] = await Promise.all([
        readProjectCycle(ctx, query, now),
        projectCycleBefore(ctx, query, earlier),
      ]);
      return ReportPageDto.parse({ report: input.report, answer, before: { from, to, ...before } });
    }
    case 'loan_status': {
      const answer = await readLoanStatus(ctx, asked(input.filters), now);
      return ReportPageDto.parse({ report: input.report, answer, before: null });
    }
    case 'subsidy_status': {
      const answer = await readSubsidyStatus(ctx, asked(input.filters), now);
      return ReportPageDto.parse({ report: input.report, answer, before: null });
    }
  }
}
