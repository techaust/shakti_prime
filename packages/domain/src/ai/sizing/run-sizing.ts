import type { AgentRunDto } from '@shakti/contracts';
import { createHash } from 'node:crypto';
import { executeQuery } from '../../command/execute';
import type { KeyValue } from '../../ports/key-value';
import { previewQuote } from '../../queries/sales/quote-builder';
import { AGENT_DEFAULTS } from '../agent-defaults';
import { agentPrincipal, runAgentStep, type AgentStepDeps } from '../runtime';
import type { SizingFacts } from './facts';
import { filterSizingAnswer } from './filter';
import { buildSizingPrompt, type SizingPrompt } from './prompt';
import { readSizingFacts, readSizingGate, type SizedLead } from './read-facts';

// The Sizing & Quote agent (AG1, docs/03-roadmap-appendix/phase6.md §5, BLUEPRINT §9.3 agent 4):
// one run per sizing a person records, started by `crm.sizing.recorded`. It reads the lead as
// itself; when the sizing is the lead's newest, in bounds and of the lead's kind, and the lead is
// open with no quote that still stands, it asks the model once which lines make the quote, holds
// the answer to the output filter, and records the proposal of `sales.quote.create` as one step
// of the agent runtime, keyed by the event, so a redelivered event records nothing twice. It
// never records or proposes a sizing (ADR 0021) and never sends a quote.

export const SIZING_PURPOSE = 'sizing_quote';

/** The action type the agent proposes: the quote command itself. */
export const SIZING_ACTION_TYPE = 'sales.quote.create';

/** The key of the model's answer for one `crm.sizing.recorded` event. */
export const sizingAnswerKey = (eventId: string): string => `sizing:answer:${eventId}`;

export interface SizingDeps extends AgentStepDeps {
  /** Where the model's answer is kept under the event id for a redelivery. */
  keyValue?: KeyValue;
}

export interface SizingEvent extends SizedLead {
  /** The `crm.sizing.recorded` event: one run per event. */
  eventId: string;
}

/** Whether every sized part has a candidate on the list: without one no quote can be proposed. */
function coversSizedParts(facts: SizingFacts): boolean {
  const filled = (part: 'pump' | 'modules') => facts.candidates.some((c) => c.fills.includes(part));
  const modules =
    facts.sized.kind === 'rooftop'
      ? facts.sized.moduleCount
      : (facts.sized.solar?.moduleCount ?? 0);
  return (facts.sized.kind !== 'pump' || filled('pump')) && (modules === 0 || filled('modules'));
}

/** The hash of everything the model is sent: the labels are positional. */
const hashPrompt = (prompt: SizingPrompt): string =>
  createHash('sha256')
    .update(JSON.stringify([prompt.system, prompt.question, prompt.untrusted]))
    .digest('hex');

/** The answer an earlier delivery kept for the same prompt; null when none, another or away. */
async function keptAnswer(eventId: string, hash: string, deps: SizingDeps): Promise<string | null> {
  if (deps.keyValue === undefined) return null;
  try {
    const raw = await deps.keyValue.get(sizingAnswerKey(eventId));
    if (raw === null) return null;
    const kept = JSON.parse(raw) as { prompt?: unknown; text?: unknown } | null;
    return kept?.prompt === hash && typeof kept.text === 'string' ? kept.text : null;
  } catch (error) {
    deps.logger?.log('warn', 'agent.sizing_answer_not_read', { eventId, error });
    return null;
  }
}

/** Keeps the model's answer for a redelivery; a store that is away is only logged. */
async function keepAnswer(eventId: string, hash: string, text: string, deps: SizingDeps) {
  if (deps.keyValue === undefined) return;
  try {
    await deps.keyValue.set(
      sizingAnswerKey(eventId),
      JSON.stringify({ prompt: hash, text }),
      AGENT_DEFAULTS.sizing.answerTtlSeconds,
    );
  } catch (error) {
    deps.logger?.log('warn', 'agent.sizing_answer_not_kept', { eventId, error });
  }
}

/**
 * Runs the agent on one recorded sizing. Undefined when the gate stops it: nothing ran and nothing
 * was recorded. Otherwise the step's run: stopped when the agent is switched off or has no daily
 * spend cap (no model is called), nothing to do when no candidate fills a sized part, filtered
 * with the filter's reason, or the proposal as the settings file it (Suggest, where it starts).
 */
export async function runSizing(
  event: SizingEvent,
  deps: SizingDeps,
): Promise<AgentRunDto | undefined> {
  const now = deps.now ?? (() => new Date());
  const principal = agentPrincipal('agent:sizing', event.entityId);
  const scope = { entityIds: [event.entityId] };
  const gate = await executeQuery(principal, scope, (ctx) => readSizingGate(ctx, event), {
    name: 'agents.sizing.gate',
  });
  if (gate === undefined) return undefined;

  return runAgentStep(
    {
      agent: 'agent:sizing',
      entityId: event.entityId,
      eventId: event.eventId,
      purpose: SIZING_PURPOSE,
      actionType: SIZING_ACTION_TYPE,
      subject: { type: 'opportunity', id: event.opportunityId },
      decide: async (model) => {
        const facts = await executeQuery(
          principal,
          scope,
          (ctx) => readSizingFacts(ctx, event, now()),
          { name: 'agents.sizing.facts' },
        );
        if (facts === undefined || !coversSizedParts(facts)) return null;
        const prompt = buildSizingPrompt(facts);
        const hash = hashPrompt(prompt);
        let text = await keptAnswer(event.eventId, hash, deps);
        if (text === null) {
          const reply = await model.complete({
            model: prompt.model,
            effort: prompt.effort,
            system: prompt.system,
            question: prompt.question,
            untrusted: prompt.untrusted,
            maxTokens: prompt.maxTokens,
            totalTimeoutMs: AGENT_DEFAULTS.sizing.totalTimeoutMs,
          });
          text = reply.text;
          await keepAnswer(event.eventId, hash, text, deps);
        }
        return filterSizingAnswer(text, facts, (input) =>
          executeQuery(principal, scope, (ctx) => previewQuote(ctx, input, now()), {
            name: 'agents.sizing.preview',
          }),
        );
      },
    },
    deps,
  );
}
