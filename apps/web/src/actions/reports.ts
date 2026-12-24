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

// The report library (docs/03-roadmap-appendix/phase6.md §5, docs/runs/phase7/vs-insight.md): each
// report as its page reads it, the days it is compared with, and its audited download, each in a
// request narrowed to the one company. The report's own query checks its grants.

/** Who asks for a report, what they ask for, and the request of its one company alone. */
async function asking<I extends { entityId: number }>(schema: Schema<I>, rawInput: unknown) {
  const principal = await signedIn();
  const input = parseInput(schema, rawInput);
  const { requestId } = await requestMeta();
  return { principal, input, scope: { entityIds: [input.entityId], requestId } };
}

/** Where leads and orders come from (`reports.read` and `crm.lead.read`). */
export async function readLeadsAndOrders(
  rawInput: unknown,
): Promise<ActionResult<LeadsAndOrdersDto>> {
  return toResult('readLeadsAndOrders', async () => {
    const { principal, input, scope } = await asking(LeadsAndOrdersInput, rawInput);
    return executeQuery(principal, scope, (context) => readLeadsQuery(context, input), {
      name: 'readLeadsAndOrders',
    });
  });
}

/** Its totals for the matching earlier days, which the page puts in once they are read. */
export async function readLeadsAndOrdersBefore(
  rawInput: unknown,
): Promise<ActionResult<LeadsAndOrdersBeforeDto>> {
  return toResult('readLeadsAndOrdersBefore', async () => {
    const { principal, input, scope } = await asking(LeadsAndOrdersInput, rawInput);
    return executeQuery(principal, scope, (context) => readLeadsBeforeQuery(context, input), {
      name: 'readLeadsAndOrdersBefore',
    });
  });
}

/** One of the other reports over a period, with the filters its page sends. */
export async function readReportPage(rawInput: unknown): Promise<ActionResult<ReportPageDto>> {
  return toResult('readReportPage', async () => {
    const { principal, input, scope } = await asking(ReportPageInput, rawInput);
    return executeQuery(principal, scope, (context) => readPageQuery(context, input), {
      name: 'readReportPage',
    });
  });
}

/** Its totals for the matching earlier days. */
export async function readReportBefore(rawInput: unknown): Promise<ActionResult<ReportBeforeDto>> {
  return toResult('readReportBefore', async () => {
    const { principal, input, scope } = await asking(ReportBeforeInput, rawInput);
    return executeQuery(principal, scope, (context) => readBeforeQuery(context, input), {
      name: 'readReportBefore',
    });
  });
}

/** Job costs against budget, over budget first (`finance.cost.read`, people only). */
export async function readJobCostsAgainstBudget(
  rawInput: unknown,
): Promise<ActionResult<JobCostsAgainstBudgetDto>> {
  return toResult('readJobCostsAgainstBudget', async () => {
    const { principal, input, scope } = await asking(JobCostsAgainstBudgetInput, rawInput);
    return executeQuery(principal, scope, (context) => readJobCostsQuery(context, input), {
      name: 'readJobCostsAgainstBudget',
    });
  });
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
