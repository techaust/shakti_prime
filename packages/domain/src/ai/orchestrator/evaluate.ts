import { AGENT_DEFAULTS } from '../agent-defaults';
import type { AiProvider, SpendCap } from '../provider';
import type { OrchestratorVisitFacts } from './facts';
import { filterOrchestratorAnswer, type OrchestratorDecision } from './filter';
import { buildOrchestratorPrompt } from './prompt';

/** The purpose an eval run's calls are counted under, apart from the agent's own runs. */
export const ORCHESTRATOR_EVAL_PURPOSE = 'orchestrator_eval';

/**
 * One case of the eval or injection set: the prompt the facts make, sent through the provider
 * wrapper (masked and labelled as in a real run) and the filter's verdict on the answer. The same
 * path as the visit step of `runOrchestrator()` between the facts and the record; CI runs it on the
 * fake transport with the recorded answers, and `eval-orchestrator.ts` on the live model.
 */
export async function evaluateOrchestratorVisit(
  provider: AiProvider,
  facts: OrchestratorVisitFacts,
  caps: readonly SpendCap[],
): Promise<{ text: string; decision: OrchestratorDecision }> {
  const prompt = buildOrchestratorPrompt(facts);
  const d = AGENT_DEFAULTS.orchestrator;
  const reply = await provider.complete({
    agent: 'agent:orchestrator',
    purpose: ORCHESTRATOR_EVAL_PURPOSE,
    entityId: facts.entityId,
    caps,
    model: d.model,
    effort: d.effort,
    system: prompt.system,
    question: prompt.question,
    untrusted: prompt.untrusted,
    maxTokens: prompt.maxTokens,
    totalTimeoutMs: d.totalTimeoutMs,
  });
  return { text: reply.text, decision: filterOrchestratorAnswer(reply.text, facts) };
}
