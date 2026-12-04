import { DomainError, ExportReportInput, newId, REPORT_KEYS, ReportDto } from '@shakti/contracts';
import { defineCommand } from '../../command/define-command';
import { monthEndOf } from '../../queries/finance/stock-valuation';
import { readReport, reportRowCount, reportTooLarge } from '../../queries/reports/index';
import { REPORT_ANY_GRANT, REPORT_GRANT } from '../../queries/reports/shared';
import { requireEntity } from '../crm/opportunity-shared';

/**
 * `reports.report.export` (docs/03-roadmap-appendix/phase6.md §2 question 9 (a), PRD RPT-02): a
 * person downloads one report of the library for one company. It runs the query the report's
 * screen runs, under the caller's own grants (so `reports.read` and the report's own data grant
 * are checked again, and row security decides the rows), and answers the same figures; the file
 * is made in the browser from the answer. It is a command so that every download is on the audit
 * trail with the report, its filters and its row count: dates, keys and counts only, never a
 * name, a phone number or an amount. A report with more rows than it keeps
 * (`REPORT_ROWS_MAX`) is refused rather than cut short. `reports.export` at team scope or wider,
 * `reports.read` and the report's own grants (`REPORT_GRANT`), all in the guard; people only. No
 * event is sent, and nothing of the report is kept but the call's answer under its key, which only a caller who
 * passes the same guard is given again.
 */
export const exportReport = defineCommand({
  name: 'reports.report.export',
  permission: 'reports.export',
  minScope: 'team',
  alsoRequires: [{ permission: 'reports.read', minScope: 'team' }],
  // The report's own grant, in the guard: `finance.cost.read` for the stock valuation, so no one
  // without it is answered costs, not even from a stored call made with the same key. RP1b: and
  // any one of `REPORT_ANY_GRANT`'s (the incentive statements' pay grants), likewise.
  alsoRequiresByInput: {
    keys: [
      ...new Set(
        REPORT_KEYS.flatMap((key) =>
          [...REPORT_GRANT[key], ...(REPORT_ANY_GRANT[key] ?? [])].map((g) => g.permission),
        ),
      ),
    ],
    of: (input) => {
      const any = REPORT_ANY_GRANT[input.report];
      return [...REPORT_GRANT[input.report], ...(any === undefined ? [] : [{ anyOf: any }])];
    },
  },
  peopleOnly: true,
  input: ExportReportInput,
  output: ReportDto,
  auditFields: [
    'report',
    'from',
    'to',
    'groupBy',
    'segment',
    'asOf',
    'rowCount',
    // RP1b's part (point 7): the incentive statements' month, as HR3 records one (its last day).
    'monthEnd',
  ],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const report = await readReport(ctx, input, ctx.now);
    if (reportTooLarge(report)) {
      throw new DomainError('validation_failed', 'the report has more rows than a download holds', {
        reason: 'report_too_large',
      });
    }
    const filters =
      report.report === 'stock_valuation'
        ? { asOf: report.asOf }
        : // RP1b's part (point 7): the variance's view is its grouping; the statements' month.
          report.report === 'incentive_statements'
          ? report.month === null
            ? {}
            : { monthEnd: monthEndOf(report.month) }
          : report.report === 'job_cost_variance'
            ? { from: report.from, to: report.to, groupBy: report.view, segment: report.segment }
            : {
                from: report.from,
                to: report.to,
                ...('groupBy' in report
                  ? { groupBy: report.groupBy, segment: report.segment }
                  : {}),
              };
    ctx.audit({
      aggregateType: 'report_export',
      aggregateId: newId(),
      entityId: input.entityId,
      after: { report: report.report, ...filters, rowCount: reportRowCount(report) },
    });
    return report;
  },
});
