import { OrchestratorScanWorkerResponse } from '@shakti/contracts';
import { companyStanding, executeQuery, scanCompany, type AgentStepDeps } from '@shakti/domain';
import { aiProvider } from '../../integrations/ai';
import { logger } from '../../log';
import { systemWorkersPrincipal } from '../events/system-principal';

/**
 * How long one scan call keeps starting projects: a project is one candidate read and at most
 * three recorded steps, one of them a model call within `AGENT_DEFAULTS.orchestrator`'s
 * `totalTimeoutMs`, so the last one started still ends inside the route's `maxDuration` of 60
 * seconds. A call out of time answers not done; QStash's retry the same day answers the projects
 * already run from their records and goes on with the rest.
 */
export const ORCHESTRATOR_SCAN_RUN_BUDGET_MS = 20_000;

export interface OrchestratorScanOptions {
  budgetMs?: number | undefined;
  now?: () => number;
  requestId?: string | undefined;
  deps?: AgentStepDeps;
}

/**
 * The Project Orchestrator's daily scan (AG2, docs/03-roadmap-appendix/phase6.md §5): every live
 * company in turn, found as `system:workers`, whose projects in progress are then run as
 * `agent:orchestrator` of that company (`scanCompany()`), never as the workers.
 */
export async function runOrchestratorScan(
  options: OrchestratorScanOptions = {},
): Promise<OrchestratorScanWorkerResponse> {
  const now = options.now ?? Date.now;
  const started = now();
  const { requestId } = options;
  const outOfTime = () => options.budgetMs !== undefined && now() - started >= options.budgetMs;
  const deps = options.deps ?? { provider: aiProvider() };
  let companies = 0;
  let projects = 0;
  let runs = 0;
  const answer = (done: boolean) =>
    OrchestratorScanWorkerResponse.parse({ companies, projects, runs, done });
  for (let entityId = 1; ; entityId += 1) {
    const standing = await executeQuery(
      systemWorkersPrincipal(entityId),
      requestId === undefined ? { entityIds: [entityId] } : { entityIds: [entityId], requestId },
      (context) => companyStanding(context, entityId),
      { name: 'orchestratorScanCompany' },
    );
    if (standing === 'missing') break;
    if (standing === 'archived') continue;
    const scan = await scanCompany(entityId, { ...deps, outOfTime });
    companies += 1;
    projects += scan.projects;
    runs += scan.runs;
    if (!scan.done) {
      logger.log('info', 'agents.orchestrator_scan_stopped', {
        requestId,
        companies,
        projects,
        runs,
      });
      return answer(false);
    }
  }
  logger.log('info', 'agents.orchestrator_scan_run', { requestId, companies, projects, runs });
  return answer(true);
}
