import { AgentDemotionWorkerResponse } from '@shakti/contracts';
import { checkDemotions, companyStanding, executeCommand, executeQuery } from '@shakti/domain';
import { logger } from '../log';
import { systemWorkersPrincipal } from './events/system-principal';

/**
 * How long one run keeps starting companies: each is one `agents.autonomy.demote_check` of a few
 * indexed counts, well inside the twenty seconds left to the route's `maxDuration` of 60 seconds.
 * A run out of time leaves the rest to the next night's call; QStash retries a failed one.
 */
export const AGENT_DEMOTION_RUN_BUDGET_MS = 40_000;

export interface AgentDemotionOptions {
  budgetMs?: number | undefined;
  now?: () => number;
  requestId?: string | undefined;
}

/**
 * The nightly demotion check (AU1, docs/03-roadmap-appendix/phase6.md §5): every live company in
 * turn, as `system:workers` scoped to it, which holds the platform-only `agents.autonomy.demote`
 * and nothing a person's role holds; each company is one `agents.autonomy.demote_check` in its own
 * transaction, which sends every Automatic action type there under 90% unedited over the last
 * seven days back to Needs approval and tells every Executive.
 */
export async function runAgentDemotion(
  options: AgentDemotionOptions = {},
): Promise<AgentDemotionWorkerResponse> {
  const now = options.now ?? Date.now;
  const started = now();
  const { requestId } = options;
  const scope = (entityId: number) =>
    requestId === undefined ? { entityIds: [entityId] } : { entityIds: [entityId], requestId };
  let companies = 0;
  let checked = 0;
  let demoted = 0;
  const answer = (done: boolean) =>
    AgentDemotionWorkerResponse.parse({ companies, checked, demoted, done });
  for (let entityId = 1; ; entityId += 1) {
    if (options.budgetMs !== undefined && now() - started >= options.budgetMs) {
      logger.log('info', 'agents.demotion_stopped', { requestId, companies, checked, demoted });
      return answer(false);
    }
    const principal = systemWorkersPrincipal(entityId);
    const standing = await executeQuery(
      principal,
      scope(entityId),
      (context) => companyStanding(context, entityId),
      { name: 'agentDemotionCompany' },
    );
    if (standing === 'missing') break;
    if (standing === 'archived') continue;
    const out = await executeCommand(principal, scope(entityId), checkDemotions, { entityId });
    companies += 1;
    checked += out.checked;
    demoted += out.demoted;
  }
  logger.log('info', 'agents.demotion_run', { requestId, companies, checked, demoted });
  return answer(true);
}
