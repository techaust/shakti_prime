'use server';

import {
  ExportReportInput,
  JobCostsAgainstBudgetInput,
  LeadsAndOrdersInput,
  ReportBeforeInput,
  ReportPageInput,
  type JobCostsAgainstBudgetDto,
  type LeadsAndOrdersBeforeDto,
  type LeadsAndOrdersDto,
  type ReportBeforeDto,
  type ReportDto,
  type ReportPageDto,
} from '@shakti/contracts';
import {
  executeCommand,
  executeQuery,
  exportReport as exportReportCommand,
  readJobCostsAgainstBudget as readJobCostsQuery,
  readLeadsAndOrdersBefore as readLeadsBeforeQuery,
  readLeadsAndOrders as readLeadsQuery,
  readReportBefore as readBeforeQuery,
  readReportPage as readPageQuery,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn, type Schema } from './support';

type Context = Parameters<typeof readPageQuery>[0];

// The report library (docs/03-roadmap-appendix/phase6.md §5, docs/runs/phase7/vs-insight.md): each
// report as its page reads it, the days it is compared with, and its audited download, each in a
// request narrowed to the one company. The report's own query checks its grants.

/** Reads one company's report in a request of that company alone. */
function reading<I extends { entityId: number }, T>(
  name: string,
  schema: Schema<I>,
  rawInput: unknown,
  read: (context: Context, input: I) => Promise<T>,
): Promise<ActionResult<T>> {
  return toResult(name, async () => {
    const principal = await signedIn();
    const input = parseInput(schema, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => read(context, input),
      { name },
    );
  });
}

/** Where leads and orders come from (`reports.read` and `crm.lead.read`). */
export async function readLeadsAndOrders(
  rawInput: unknown,
): Promise<ActionResult<LeadsAndOrdersDto>> {
  return reading('readLeadsAndOrders', LeadsAndOrdersInput, rawInput, readLeadsQuery);
}

/** Its totals for the matching earlier days, which the page puts in once they are read. */
export async function readLeadsAndOrdersBefore(
  rawInput: unknown,
): Promise<ActionResult<LeadsAndOrdersBeforeDto>> {
  return reading('readLeadsAndOrdersBefore', LeadsAndOrdersInput, rawInput, readLeadsBeforeQuery);
}

/** One of the other reports over a period, with the filters its page sends. */
export async function readReportPage(rawInput: unknown): Promise<ActionResult<ReportPageDto>> {
  return reading('readReportPage', ReportPageInput, rawInput, readPageQuery);
}

/** Its totals for the matching earlier days. */
export async function readReportBefore(rawInput: unknown): Promise<ActionResult<ReportBeforeDto>> {
  return reading('readReportBefore', ReportBeforeInput, rawInput, readBeforeQuery);
}

/** Job costs against budget, over budget first (`finance.cost.read`, people only). */
export async function readJobCostsAgainstBudget(
  rawInput: unknown,
): Promise<ActionResult<JobCostsAgainstBudgetDto>> {
  return reading(
    'readJobCostsAgainstBudget',
    JobCostsAgainstBudgetInput,
    rawInput,
    readJobCostsQuery,
  );
}

/**
 * A report's download, audited with its filters and row count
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
