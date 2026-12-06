'use server';

// G6 (docs/runs/phase6/g6-phase6-exit.md points 10 and 11): Admin › Agents › Runs and a run's
// trace, and the Sizing & Quote agent's and the Orchestrator's shadow figures and samples. Each
// reads in a request for its one company, under the viewer's own policies.

import {
  ListAgentRunsInput,
  ReadAgentRunTraceInput,
  ShadowSampleInput,
  type AgentRunPageDto,
  type AgentRunTraceDto,
  type AgentShadowFiguresDto,
  type ShadowSampleDto,
} from '@shakti/contracts';
import {
  executeQuery,
  listAgentRuns as listAgentRunsQuery,
  loadOrchestratorSample as loadOrchestratorSampleQuery,
  loadOrchestratorShadowReport as loadOrchestratorReportQuery,
  loadSizingSample as loadSizingSampleQuery,
  loadSizingShadowReport as loadSizingReportQuery,
  readAgentRunTrace as readAgentRunTraceQuery,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { parseInput, requestMeta, signedIn } from './support';

/** One company's agent runs of the last 30 days, newest first, a page at a time. */
export async function agentRuns(rawInput: unknown): Promise<ActionResult<AgentRunPageDto>> {
  return toResult('agentRuns', async () => {
    const principal = await signedIn();
    const input = parseInput(ListAgentRunsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => listAgentRunsQuery(context, input),
      { name: 'agentRuns' },
    );
  });
}

/** One run of the company and its trace: each call's masked prompt and answer, as stored. */
export async function agentRunTrace(rawInput: unknown): Promise<ActionResult<AgentRunTraceDto>> {
  return toResult('agentRunTrace', async () => {
    const principal = await signedIn();
    const input = parseInput(ReadAgentRunTraceInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readAgentRunTraceQuery(context, input),
      { name: 'agentRunTrace' },
    );
  });
}

/** The Sizing & Quote agent's shadow figures of one company and period. */
export async function sizingReport(
  rawInput: unknown,
): Promise<ActionResult<AgentShadowFiguresDto>> {
  return toResult('sizingReport', async () => {
    const principal = await signedIn();
    const input = parseInput(ShadowSampleInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => loadSizingReportQuery(context, input),
      { name: 'sizingReport' },
    );
  });
}

/** The Project Orchestrator's shadow figures of one company and period. */
export async function orchestratorReport(
  rawInput: unknown,
): Promise<ActionResult<AgentShadowFiguresDto>> {
  return toResult('orchestratorReport', async () => {
    const principal = await signedIn();
    const input = parseInput(ShadowSampleInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => loadOrchestratorReportQuery(context, input),
      { name: 'orchestratorReport' },
    );
  });
}

/** The Sizing & Quote agent's review sample: read-only, at most 50 pairs. */
export async function sizingSample(rawInput: unknown): Promise<ActionResult<ShadowSampleDto>> {
  return toResult('sizingSample', async () => {
    const principal = await signedIn();
    const input = parseInput(ShadowSampleInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => loadSizingSampleQuery(context, input),
      { name: 'sizingSample' },
    );
  });
}

/** The Project Orchestrator's review sample: read-only, at most 50 pairs. */
export async function orchestratorSample(
  rawInput: unknown,
): Promise<ActionResult<ShadowSampleDto>> {
  return toResult('orchestratorSample', async () => {
    const principal = await signedIn();
    const input = parseInput(ShadowSampleInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => loadOrchestratorSampleQuery(context, input),
      { name: 'orchestratorSample' },
    );
  });
}
