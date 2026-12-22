import { AgentDemotionWorkerBody } from '@shakti/contracts';
import {
  AGENT_DEMOTION_RUN_BUDGET_MS,
  runAgentDemotion,
} from '../../../../../../workers/agent-demotion';
import { nightlyWorkerRoute } from '../../../../../../workers/nightly-route';
import { AGENT_DEMOTION_PATH } from '../../../../../../workers/qstash';

export const dynamic = 'force-dynamic';
/** Seconds; the worker stops taking new companies well before this (`AGENT_DEMOTION_RUN_BUDGET_MS`). */
export const maxDuration = 60;

/**
 * The nightly demotion check (AU1, docs/03-roadmap-appendix/phase6.md §5, docs/06-api.md §3.6).
 * Only QStash calls it, on the schedule `agent-demotion-<environment>` each night; the signature,
 * the body and the answers are `nightlyWorkerRoute`'s. The body carries nothing the run reads.
 */
export const POST = nightlyWorkerRoute({
  path: AGENT_DEMOTION_PATH,
  job: 'agent-demotion',
  logPrefix: 'agents.demotion',
  body: AgentDemotionWorkerBody,
  budgetMs: AGENT_DEMOTION_RUN_BUDGET_MS,
  run: (_body, options) => runAgentDemotion(options),
});
