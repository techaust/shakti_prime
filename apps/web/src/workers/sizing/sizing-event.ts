import type { AgentRunDto, DeliveredEvent } from '@shakti/contracts';
import { runSizing, type SizingDeps } from '@shakti/domain';
import { aiProvider } from '../../integrations/ai';
import type { EventHandlerContext } from '../events/registry';

/**
 * The Sizing & Quote agent's worker for one `crm.sizing.recorded` event (AG1,
 * docs/03-roadmap-appendix/phase6.md §5): the agent reads the sized lead as itself and, when the
 * sizing is the lead's newest, in bounds and of its kind and the lead has no quote that still
 * stands, records the draft quote it proposes through the agent runtime; at Suggest, where it
 * starts, the suggestion goes to the lead owner's inbox and nothing is made. It runs as the
 * agent's own principal, never as `system:workers`, whose principal the delivery is given. The
 * event's id keys the step, so a repeat delivery records nothing twice, and keys the model's
 * answer in the shared store. Without a spending limit, with a switch off or without
 * `ANTHROPIC_API_KEY`, the run is recorded as stopped or unavailable and no model is called; when
 * the gate stops it, nothing runs and nothing is recorded.
 */
export async function handleSizingEvent(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
  deps: SizingDeps = { provider: aiProvider(), keyValue: ctx.keyValue },
): Promise<AgentRunDto | undefined> {
  const opportunityId = event.payload.opportunityId;
  if (typeof opportunityId !== 'string') return undefined;
  return runSizing(
    { eventId: event.id, entityId: event.entityId, opportunityId, sizingId: event.aggregateId },
    deps,
  );
}
