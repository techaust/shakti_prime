import type { DeliveredEvent } from '@shakti/contracts';
import { runOrchestrator, type OrchestratorResult } from '@shakti/domain';
import type { AgentStepDeps } from '@shakti/domain';
import { aiProvider } from '../../integrations/ai';
import type { EventHandlerContext } from '../events/registry';

/**
 * The Project Orchestrator's worker for `projects.project.drafted` (a project's first step) and
 * `projects.project.milestone_completed` (its next step) (AG2, docs/03-roadmap-appendix/phase6.md
 * §5): the agent reads the project as itself and records what it proposes, kind by kind, through
 * the agent runtime; in Shadow, where it starts, nothing acts and nothing reaches an inbox. It
 * runs as the agent's own principal, never as `system:workers`. The event's id keys every step,
 * so a repeat delivery records nothing twice.
 */
export function handleOrchestratorEvent(
  event: DeliveredEvent,
  _ctx: EventHandlerContext,
  deps: AgentStepDeps = { provider: aiProvider() },
): Promise<OrchestratorResult> {
  return runOrchestrator(
    { entityId: event.entityId, projectId: event.aggregateId, eventId: event.id },
    deps,
  );
}
