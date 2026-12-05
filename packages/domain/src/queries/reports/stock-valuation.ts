import { DomainError, type StockValuationReportDto } from '@shakti/contracts';
import { checkPermission } from '../../command/run-command';
import { readStockValuation } from '../inventory/stock';
import type { ReportCtx } from './shared';

/**
 * The stock valuation as a report of the library (RP1a point 4.7): `/inventory/valuation`'s own
 * query (`readStockValuation`, `finance.cost.read`), called under the viewer's grants with the
 * library's `reports.read` besides; its figures are the view's, never worked out again here.
 */
export async function readStockValuationReport(
  ctx: ReportCtx,
  input: { entityId: number; asOf: string },
): Promise<StockValuationReportDto> {
  checkPermission(ctx.principal, 'reports.read', 'team');
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const valuation = await readStockValuation(ctx, input);
  return { report: 'stock_valuation', ...valuation };
}
