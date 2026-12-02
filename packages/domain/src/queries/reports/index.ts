import { REPORT_ROWS_MAX, type ExportReportInput, type ReportDto } from '@shakti/contracts';
import type { z } from 'zod';
import { readAdRoi } from './ad-roi';
import { readFulfilment } from './fulfilment';
import { readFunnel } from './funnel';
import { readLoanStatus } from './loan-status';
import { readProjectCycle } from './project-cycle';
import { readQuoteToOrder } from './quote-to-order';
import type { ReportCtx } from './shared';
import { readStockValuationReport } from './stock-valuation';
import { readSubsidyStatus } from './subsidy-status';

export { readAdRoi } from './ad-roi';
export { readFulfilment } from './fulfilment';
export { readFunnel } from './funnel';
export { readLoanStatus } from './loan-status';
export { readProjectCycle } from './project-cycle';
export { readQuoteToOrder } from './quote-to-order';
export { readStockValuationReport } from './stock-valuation';
export { readSubsidyStatus } from './subsidy-status';

type ExportInput = z.output<typeof ExportReportInput>;

/**
 * One report as its screen reads it, from the download's input (`reports.report.export`): the
 * same query, under the caller's own grants, with the filters the screen sent.
 */
export function readReport(ctx: ReportCtx, input: ExportInput, now: Date): Promise<ReportDto> {
  const { entityId } = input;
  switch (input.report) {
    case 'funnel':
      return readFunnel(ctx, { entityId, ...input.filters }, now);
    case 'ad_roi':
      return readAdRoi(ctx, { entityId, ...input.filters }, now);
    case 'quote_to_order':
      return readQuoteToOrder(ctx, { entityId, ...input.filters }, now);
    case 'fulfilment':
      return readFulfilment(ctx, { entityId, ...input.filters }, now);
    case 'project_cycle':
      return readProjectCycle(ctx, { entityId, ...input.filters }, now);
    case 'loan_status':
      return readLoanStatus(ctx, { entityId, ...input.filters }, now);
    case 'subsidy_status':
      return readSubsidyStatus(ctx, { entityId, ...input.filters }, now);
    case 'stock_valuation':
      return readStockValuationReport(ctx, { entityId, asOf: input.filters.asOf });
  }
}

/**
 * The rows a report's download carries (its file has one line per row): project cycle's file
 * carries its subsidy gates after its steps.
 */
export function reportRowCount(report: ReportDto): number {
  return report.report === 'project_cycle'
    ? report.rows.length + report.gates.length
    : report.rows.length;
}

/** Whether a report answered more rows than it keeps, so its download would be cut short. */
export function reportTooLarge(report: ReportDto): boolean {
  if (report.report === 'stock_valuation') {
    return report.rows.length > REPORT_ROWS_MAX.stock_valuation;
  }
  return report.truncated;
}
