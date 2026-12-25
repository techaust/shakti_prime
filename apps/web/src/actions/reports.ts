'use server';

import {
  DomainError,
  ExportReportInput,
  JobCostsAgainstBudgetInput,
  LeadsAndOrdersInput,
  ReportBeforeInput,
  ReportPageInput,
  type ConfirmedOrdersDto,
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
  readOrdersConfirmed as readConfirmedQuery,
  readReportBefore as readBeforeQuery,
  readReportPage as readPageQuery,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import {
  commandOptions,
  parseInput,
  requestMeta,
  signedIn,
  signedInIn,
  type Schema,
} from './support';

// The report library (docs/03-roadmap-appendix/phase6.md §5, docs/runs/phase7/vs-insight.md): each
// report as its page reads it, the days it is compared with, and its audited download, each in a
// request narrowed to the one company. The report's own query checks its grants.

/**
 * What is asked for, and who asks, as they act in the report's own company: a person whose roles
 * differ by company reads there what their role there shows, whichever companies they view. A
 * company they do not view is refused, though they hold a role in it. Each call below writes its
 * one company out, where `several-company-reads.test.ts` can see it.
 */
async function asking<I extends { entityId: number }>(schema: Schema<I>, rawInput: unknown) {
  const { entityIds } = await signedIn();
  const input = parseInput(schema, rawInput);
  if (!entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'the report is of a company not in view');
  }
  const principal = await signedInIn(input.entityId);
  return { principal, input, ...(await requestMeta()) };
}

/** Where leads and orders come from (`reports.read` and `crm.lead.read`). */
export async function readLeadsAndOrders(
  rawInput: unknown,
): Promise<ActionResult<LeadsAndOrdersDto>> {
  return toResult('readLeadsAndOrders', async () => {
    const { principal, input, requestId } = await asking(LeadsAndOrdersInput, rawInput);
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readLeadsQuery(context, input),
      {
        name: 'readLeadsAndOrders',
      },
    );
  });
}

/** Its totals for the matching earlier days, which the page puts in once they are read. */
export async function readLeadsAndOrdersBefore(
  rawInput: unknown,
): Promise<ActionResult<LeadsAndOrdersBeforeDto>> {
  return toResult('readLeadsAndOrdersBefore', async () => {
    const { principal, input, requestId } = await asking(LeadsAndOrdersInput, rawInput);
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readLeadsBeforeQuery(context, input),
      {
        name: 'readLeadsAndOrdersBefore',
      },
    );
  });
}

/**
 * The orders confirmed in its days, by Home's own count, read beside it; null for whoever does not
 * read the company's leads.
 */
export async function readOrdersConfirmed(
  rawInput: unknown,
): Promise<ActionResult<ConfirmedOrdersDto | null>> {
  return toResult('readOrdersConfirmed', async () => {
    const { principal, input, requestId } = await asking(LeadsAndOrdersInput, rawInput);
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readConfirmedQuery(context, input),
      {
        name: 'readOrdersConfirmed',
      },
    );
  });
}

/** One of the other reports over a period, with the filters its page sends. */
export async function readReportPage(rawInput: unknown): Promise<ActionResult<ReportPageDto>> {
  return toResult('readReportPage', async () => {
    const { principal, input, requestId } = await asking(ReportPageInput, rawInput);
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readPageQuery(context, input),
      {
        name: 'readReportPage',
      },
    );
  });
}

/** Its totals for the matching earlier days. */
export async function readReportBefore(rawInput: unknown): Promise<ActionResult<ReportBeforeDto>> {
  return toResult('readReportBefore', async () => {
    const { principal, input, requestId } = await asking(ReportBeforeInput, rawInput);
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readBeforeQuery(context, input),
      {
        name: 'readReportBefore',
      },
    );
  });
}

/** Job costs against budget, over budget first (`finance.cost.read`, people only). */
export async function readJobCostsAgainstBudget(
  rawInput: unknown,
): Promise<ActionResult<JobCostsAgainstBudgetDto>> {
  return toResult('readJobCostsAgainstBudget', async () => {
    const { principal, input, requestId } = await asking(JobCostsAgainstBudgetInput, rawInput);
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readJobCostsQuery(context, input),
      {
        name: 'readJobCostsAgainstBudget',
      },
    );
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
    const { principal, input, ...meta } = await asking(ExportReportInput, rawInput);
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      exportReportCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}
