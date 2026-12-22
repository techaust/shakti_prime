import type { ChiefFactsDto } from '@shakti/contracts';
import { AGENT_DEFAULTS } from '../agent-defaults';
import type { AiProvider, CompleteCall, CompleteResult, SpendCap } from '../provider';
import { filterChiefNarrative, type ChiefVerdict } from './filter';
import { buildChiefPrompt } from './prompt';

/** The purpose an eval run's calls are counted under, apart from the agent's own runs. */
export const CHIEF_EVAL_PURPOSE = 'chief_eval';

/** The model call one company's facts make, without the run's agent, purpose, company and caps. */
export type ChiefCall = Omit<CompleteCall, 'agent' | 'purpose' | 'entityId' | 'caps'>;

/** What the model is asked for one company's facts. */
export function chiefCall(facts: ChiefFactsDto): ChiefCall {
  const prompt = buildChiefPrompt(facts);
  return {
    model: prompt.model,
    effort: prompt.effort,
    system: prompt.system,
    question: prompt.question,
    untrusted: prompt.untrusted,
    maxTokens: prompt.maxTokens,
    totalTimeoutMs: AGENT_DEFAULTS.chief.totalTimeoutMs,
  };
}

/**
 * Asks the model once for one company's narrative and holds the answer to the output filter: the
 * one path between the facts and the verdict, shared by the 08:00 run (through the run's model)
 * and the eval sets (through the provider wrapper itself).
 */
export async function composeNarrative(
  complete: (call: ChiefCall) => Promise<Pick<CompleteResult, 'text'>>,
  facts: ChiefFactsDto,
): Promise<{ text: string; verdict: ChiefVerdict }> {
  const reply = await complete(chiefCall(facts));
  return { text: reply.text, verdict: filterChiefNarrative(reply.text, facts) };
}

/**
 * One case of the Chief's eval or injection set: the prompt the facts make, sent through the
 * provider wrapper (masked and labelled as in a real run), and the filter's verdict on the answer.
 * CI runs it on the fake transport with the recorded answers; G6 adds the live run.
 */
export function evaluateChief(
  provider: AiProvider,
  facts: ChiefFactsDto,
  caps: readonly SpendCap[],
): Promise<{ text: string; verdict: ChiefVerdict }> {
  return composeNarrative(
    (call) =>
      provider.complete({
        ...call,
        agent: 'agent:chief',
        purpose: CHIEF_EVAL_PURPOSE,
        entityId: facts.entityId,
        caps,
      }),
    facts,
  );
}
