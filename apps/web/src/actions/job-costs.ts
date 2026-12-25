'use server';

import {
  GetJobCostInput,
  JobCostSummaryInput,
  ListJobCostsInput,
  type JobCostPageDto,
  type JobCostSheetDto,
  type JobCostSummaryDto,
  ListJobsOverBudgetInput,
  type JobsOverBudgetPageDto,
} from '@shakti/contracts';
import {
  executeQuery,
  getJobCost as getJobCostQuery,
  listJobCosts as listJobCostsQuery,
  readJobCostSummary as readJobCostSummaryQuery,
  listJobsOverBudget as listJobsOverBudgetQuery,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { parseInput, requestMeta, signedIn } from './support';

// FN6 job costing (docs/03-roadmap-appendix/phase5.md §8.2): the job list, a job's sheet and the
// totals, each read in a request narrowed to the company asked for (every company of the caller
// for the totals of every company). The queries refuse without finance.cost.read and finance.read.

/** One company's jobs confirmed in the period, newest first, 50 a page. */
export async function listJobCosts(rawInput: unknown): Promise<ActionResult<JobCostPageDto>> {
  return toResult('listJobCosts', async () => {
    const principal = await signedIn();
    const input = parseInput(ListJobCostsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => listJobCostsQuery(context, input),
      { name: 'listJobCosts' },
    );
  });
}

/** One job: its entries with their sources, its budget, its revenue and its roll-up. */
export async function getJobCost(rawInput: unknown): Promise<ActionResult<JobCostSheetDto>> {
  return toResult('getJobCost', async () => {
    const principal = await signedIn();
    const input = parseInput(GetJobCostInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => getJobCostQuery(context, input),
      { name: 'getJobCost' },
    );
  });
}

/** The period's jobs added up by company, segment or engineer. */
export async function readJobCostSummary(
  rawInput: unknown,
): Promise<ActionResult<JobCostSummaryDto>> {
  return toResult('readJobCostSummary', async () => {
    const principal = await signedIn();
    const input = parseInput(JobCostSummaryInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      {
        entityIds: input.entityId === undefined ? [...principal.entityIds] : [input.entityId],
        requestId,
      },
      (context) => readJobCostSummaryQuery(context, input),
      { name: 'readJobCostSummary' },
    );
  });
}

/** One company's jobs of the period that used more material than their budget. */
export async function listJobsOverBudget(
  rawInput: unknown,
): Promise<ActionResult<JobsOverBudgetPageDto>> {
  return toResult('listJobsOverBudget', async () => {
    const principal = await signedIn();
    const input = parseInput(ListJobsOverBudgetInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => listJobsOverBudgetQuery(context, input),
      { name: 'listJobsOverBudget' },
    );
  });
}
