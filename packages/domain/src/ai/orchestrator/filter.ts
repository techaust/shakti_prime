import {
  OrchestratorVisitProposalInput,
  type AgentFilterReason,
  type AgentProposal,
} from '@shakti/contracts';
import { z } from 'zod';
import type { OrchestratorVisitFacts } from './facts';
import { NO_VISIT_REASONS, VISIT_CHOICE_REASONS } from './prompt';

// The Project Orchestrator's deterministic output filter (AG2, SECURITY §6, PRD AI-05). The
// model's answer is untrusted and closed: one JSON object naming one of the offered labels, or
// none, with a reason code. Anything else is refused: another key, a label not offered, a time,
// an engineer, a crew, any text, a number. What passes becomes the visit's input from the offered
// time itself (never from the answer), for the action type's command to check again; no word the
// model writes reaches a person or a customer.

/** What the visit proposal comes to: a proposal, nothing, or the filter's reason. */
export type OrchestratorDecision = AgentProposal | null | { filtered: AgentFilterReason };

const SLOT_LABEL = /^S\d{1,2}$/;

/** The answer's shape, strict at every level: nothing but the choice and its reason. */
const Answer = z
  .object({
    visit: z
      .object({
        choice: z.string().max(8),
        reason: z.enum(VISIT_CHOICE_REASONS),
      })
      .strict(),
  })
  .strict();

/** The JSON object in the answer, allowing for a fence around it; undefined when there is none. */
function parseJson(text: string): unknown {
  const trimmed = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return undefined;
  }
}

/** The filter's verdict on the model's answer for one step's visit. */
export function filterOrchestratorAnswer(
  text: string,
  facts: OrchestratorVisitFacts,
): OrchestratorDecision {
  const raw = parseJson(text);
  // A label the run did not offer is named as such, before the shape's other checks.
  const choice =
    typeof raw === 'object' && raw !== null && 'visit' in raw
      ? (raw as { visit?: { choice?: unknown } }).visit?.choice
      : undefined;
  if (
    typeof choice === 'string' &&
    SLOT_LABEL.test(choice) &&
    !facts.offers.some((o) => o.label === choice)
  ) {
    return { filtered: 'unknown_slot' };
  }
  const answer = Answer.safeParse(raw);
  if (!answer.success) return { filtered: 'unreadable_answer' };
  const { choice: picked, reason } = answer.data.visit;
  const none = NO_VISIT_REASONS.includes(reason);
  if (picked === 'none') return none ? null : { filtered: 'unreadable_answer' };
  if (none) return { filtered: 'unreadable_answer' };
  const offer = facts.offers.find((o) => o.label === picked);
  if (offer === undefined) {
    return { filtered: SLOT_LABEL.test(picked) ? 'unknown_slot' : 'unreadable_answer' };
  }
  const input = OrchestratorVisitProposalInput.safeParse({
    entityId: facts.entityId,
    projectId: facts.projectId,
    milestoneId: facts.milestoneId,
    engineerId: offer.engineerId,
    crewId: offer.crewId,
    startsAt: offer.startsAt.toISOString(),
    endsAt: offer.endsAt.toISOString(),
  });
  if (!input.success) return { filtered: 'unreadable_answer' };
  return {
    input: input.data,
    subjectType: 'project',
    subjectId: facts.projectId,
    ...(facts.ownerId === null ? {} : { assigneeId: facts.ownerId }),
  };
}
