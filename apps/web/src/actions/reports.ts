'use server';

import { ExportReportInput, type ReportDto } from '@shakti/contracts';
import {
  executeCommand,
  executeQuery,
  exportReport as exportReportCommand,
  readReport as readReportQuery,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn } from './support';

// RP1a the report library (docs/03-roadmap-appendix/phase6.md §5, PRD RPT-01 and RPT-02): one
// report of one company as its page reads it, and its audited download, each in a request
// narrowed to that company. The report's own query checks `reports.read` and its data grant.

/** One report, with the filters its page sends (`reports.read` and the report's own grant). */
export async function readReport(rawInput: unknown): Promise<ActionResult<ReportDto>> {
  return toResult('readReport', async () => {
    const principal = await signedIn();
    const input = parseInput(ExportReportInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readReportQuery(context, input, new Date()),
      { name: 'readReport' },
    );
  });
}

/**
 * The same report for the download, audited with its filters and row count
 * (`reports.report.export`: `reports.export`, `reports.read` and the report's own grant).
 */
export async function exportReport(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ReportDto>> {
  return toResult('exportReport', async () => {
    const principal = await signedIn();
    const input = parseInput(ExportReportInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      exportReportCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}
