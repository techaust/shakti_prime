import {
  ExportInventoryReportInput,
  InventoryReportExportDto,
  newId,
  type InventoryReportExportDto as ExportDto,
} from '@shakti/contracts';
import { defineCommand } from '../../command/define-command';
import { exportRowCount, readInventoryReportWhole } from '../../queries/inventory/reports';
import { requireEntity } from '../crm/opportunity-shared';

/** What the audit row records of a download: the report's filters, by name, and nothing else. */
function filtersOf(filters: object, report: ExportDto) {
  const f = filters as Record<string, unknown>;
  return {
    ...(typeof f.hubId === 'string' ? { hubId: f.hubId } : {}),
    ...(typeof f.category === 'string' ? { category: f.category } : {}),
    ...(typeof f.binKind === 'string' ? { binKind: f.binKind } : {}),
    ...(f.belowReorder === true ? { belowReorder: true } : {}),
    ...(f.noMovement === true ? { noMovement: true } : {}),
    // The period read, as the report answered it (this month when none was given).
    ...('from' in report && 'to' in report ? { from: report.from, to: report.to } : {}),
    ...(typeof f.reason === 'string' ? { movementReason: f.reason } : {}),
    ...('view' in report && report.report === 'purchase_orders' ? { ordersView: report.view } : {}),
  };
}

/**
 * `inventory.report.export` (H4, docs/03-roadmap-appendix/phase3.md §8.2, PRD RPT-02, brief point
 * 5; the pattern of FN3's `finance.ageing.export`): a person downloads one stock report of one
 * company. It answers the report's every row, read by the report's own query under the caller's
 * own grants, so the value columns come only with `finance.cost.read` (costs) or
 * `procurement.rate.read` (supplier rates), and row security decides the rows; the file is made
 * in the browser from the answer. Every download is on the audit trail with the report, its
 * filters, whether values were included and its row count: never a value, a name or a row. A
 * report of more than `INVENTORY_EXPORT_ROWS_MAX` rows is refused, never cut short.
 * `reports.export` with `inventory.stock.read`, each for the company; people only; no event.
 */
export const exportInventoryReport = defineCommand({
  name: 'inventory.report.export',
  permission: 'reports.export',
  minScope: 'entity',
  alsoRequires: [{ permission: 'inventory.stock.read', minScope: 'entity' }],
  peopleOnly: true,
  input: ExportInventoryReportInput,
  output: InventoryReportExportDto,
  auditFields: [
    'inventoryReport',
    'hubId',
    'category',
    'binKind',
    'belowReorder',
    'noMovement',
    'from',
    'to',
    'movementReason',
    'ordersView',
    'withValues',
    'rowCount',
  ],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const report = await readInventoryReportWhole(ctx, input, ctx.now);
    ctx.audit({
      aggregateType: 'inventory_report_export',
      aggregateId: newId(),
      entityId: input.entityId,
      after: {
        inventoryReport: input.report,
        ...filtersOf(input.filters, report),
        withValues: 'withValues' in report && report.withValues,
        rowCount: exportRowCount(report),
      },
    });
    return report;
  },
});
