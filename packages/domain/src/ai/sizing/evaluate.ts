import { AGENT_DEFAULTS } from '../agent-defaults';
import type { AiProvider, SpendCap } from '../provider';
import type { SizingFacts } from './facts';
import { filterSizingAnswer, type PreviewAsAgent, type SizingDecision } from './filter';
import { buildSizingPrompt } from './prompt';

/** The purpose an eval run's calls are counted under, apart from the agent's own runs. */
export const SIZING_EVAL_PURPOSE = 'sizing_eval';

/**
 * One case of the eval or injection set: the prompt the facts make, sent through the provider
 * wrapper (masked and labelled as in a real run) and the filter's verdict on the answer, with the
 * case's own stand-in for the preview. The same path as `runSizing()` between the facts and the
 * record; CI runs it on the fake transport with the recorded answers, and `eval-sizing.ts` on the
 * live model.
 */
export async function evaluateSizing(
  provider: AiProvider,
  facts: SizingFacts,
  caps: readonly SpendCap[],
  preview: PreviewAsAgent,
): Promise<{ text: string; decision: SizingDecision }> {
  const prompt = buildSizingPrompt(facts);
  const reply = await provider.complete({
    agent: 'agent:sizing',
    purpose: SIZING_EVAL_PURPOSE,
    entityId: facts.entityId,
    caps,
    model: prompt.model,
    effort: prompt.effort,
    system: prompt.system,
    question: prompt.question,
    untrusted: prompt.untrusted,
    maxTokens: prompt.maxTokens,
    totalTimeoutMs: AGENT_DEFAULTS.sizing.totalTimeoutMs,
  });
  return { text: reply.text, decision: await filterSizingAnswer(reply.text, facts, preview) };
}
