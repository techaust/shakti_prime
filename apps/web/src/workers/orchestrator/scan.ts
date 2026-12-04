import {
  DomainError,
  OrchestratorScanWorkerResponse,
  type OrchestratorScanWorkerBody,
} from '@shakti/contracts';
import {
  companyStanding,
  executeQuery,
  istDay,
  scanCompany,
  type AgentStepDeps,
} from '@shakti/domain';
import { aiProvider } from '../../integrations/ai';
import { logger } from '../../log';
import { systemWorkersPrincipal } from '../events/system-principal';
import { ORCHESTRATOR_SCAN_PATH, publishWorkerRun, qstashConfig } from '../qstash';

/**
 * How long one scan call keeps starting projects: a project is one candidate read and at most
 * three recorded steps, one of them a model call within `AGENT_DEFAULTS.orchestrator`'s
 * `totalTimeoutMs`, so the last one started still ends inside the route's `maxDuration` of 60
 * seconds. A call out of time hands the rest on to the next call through QStash.
 */
export const ORCHESTRATOR_SCAN_RUN_BUDGET_MS = 20_000;

/** Hands the rest of a day's scan on to the next call: its body and its deduplication id. */
export type ScanHandOn = (
  next: OrchestratorScanWorkerBody,
  deduplicationId: string,
) => Promise<void>;

export interface OrchestratorScanOptions {
  budgetMs?: number | undefined;
  now?: () => number;
  requestId?: string | undefined;
  deps?: AgentStepDeps;
  /** Where the rest goes when the time runs out; QStash by default. */
  handOn?: ScanHandOn;
}

/**
 * The queue's deduplication id of a hand-over: the day in India and where it starts. A retried
 * hand-over names the same place and QStash sends it once; another day's has another id.
 */
export function scanRunId(next: OrchestratorScanWorkerBody & { day: string }): string {
  return `orchestrator-scan-${next.day}-${String(next.entityId ?? 1)}-${next.after?.id ?? 'start'}`;
}

/** Hands on through QStash, as the company batches do. */
const queueHandOn: ScanHandOn = async (next, deduplicationId) => {
  const config = qstashConfig();
  if (config === undefined) {
    throw new DomainError('integration_unavailable', 'no queue for the orchestrator scan');
  }
  await publishWorkerRun(config, ORCHESTRATOR_SCAN_PATH, next, deduplicationId);
};

/**
 * The Project Orchestrator's daily scan (AG2, docs/03-roadmap-appendix/phase6.md §5): every live
 * company in turn from the one the body names (the first when none), found as `system:workers`,
 * whose projects in progress are then run as `agent:orchestrator` of that company
 * (`scanCompany()`), never as the workers. When the call's time is spent, the company, the project
 * it stopped after, the company's count so far and the day go to the next call (`handOn`).
 */
export async function runOrchestratorScan(
  body: OrchestratorScanWorkerBody = {},
  options: OrchestratorScanOptions = {},
): Promise<OrchestratorScanWorkerResponse> {
  const now = options.now ?? Date.now;
  const started = now();
  const { requestId } = options;
  const day = body.day ?? istDay(new Date(started));
  const outOfTime = () => options.budgetMs !== undefined && now() - started >= options.budgetMs;
  const deps = options.deps ?? { provider: aiProvider() };
  const handOn = options.handOn ?? queueHandOn;
  let companies = 0;
  let projects = 0;
  let runs = 0;
  const answer = (done: boolean) =>
    OrchestratorScanWorkerResponse.parse({ companies, projects, runs, done });
  let start = { after: body.after ?? null, scanned: body.scanned ?? 0 };
  for (let entityId = body.entityId ?? 1; ; entityId += 1) {
    const standing = await executeQuery(
      systemWorkersPrincipal(entityId),
      requestId === undefined ? { entityIds: [entityId] } : { entityIds: [entityId], requestId },
      (context) => companyStanding(context, entityId),
      { name: 'orchestratorScanCompany' },
    );
    if (standing === 'missing') break;
    if (standing !== 'archived') {
      const scan = await scanCompany(entityId, { ...deps, outOfTime, day }, start);
      companies += 1;
      projects += scan.projects;
      runs += scan.runs;
      if (!scan.done) {
        const next: OrchestratorScanWorkerBody & { day: string } = {
          entityId,
          ...(scan.next === null ? {} : { after: scan.next }),
          scanned: scan.scanned,
          day,
        };
        await handOn(next, scanRunId(next));
        logger.log('info', 'agents.orchestrator_scan_continued', {
          requestId,
          entityId,
          projects,
          runs,
        });
        return answer(false);
      }
    }
    start = { after: null, scanned: 0 };
  }
  logger.log('info', 'agents.orchestrator_scan_run', { requestId, companies, projects, runs });
  return answer(true);
}
