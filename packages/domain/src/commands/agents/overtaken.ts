import {
  IdSchema,
  ORCHESTRATOR_ACTION_TYPES,
  SubsidyVisitStageSchema,
  type AgentActionOvertaken,
} from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { stepHasVisit } from '../projects/schedule-shared';

/** What a suggestion about a project names, as its own command reads it. */
const Named = z.object({
  projectId: IdSchema,
  milestoneId: IdSchema.nullable().default(null),
  subsidyStage: SubsidyVisitStageSchema.nullable().default(null),
});

/**
 * What happened since the Orchestrator made a suggestion that has its approval refused: its project
 * ended, or the step it proposed a visit for got one (the customer picked a time first, or a person
 * booked it). The suggestion was right when it was made, so its rejection is left out of the
 * agent's record (`promotionDecisions()`, `app.agent_demotion_check()`). Null for every other
 * suggestion, whose rejection counts.
 */
export async function overtakenBy(
  tx: RequestTx,
  action: Pick<
    typeof schema.agentActions.$inferSelect,
    'agent' | 'actionType' | 'entityId' | 'inputJson'
  >,
): Promise<AgentActionOvertaken | null> {
  if (action.agent !== 'agent:orchestrator') return null;
  const named = Named.safeParse(action.inputJson);
  if (!named.success) return null;
  const { projectId } = named.data;
  const p = schema.projects;
  const [project] = await tx
    .select({ state: p.state })
    .from(p)
    .where(and(eq(p.id, projectId), eq(p.entityId, action.entityId)))
    .limit(1);
  if (project?.state === 'completed' || project?.state === 'cancelled') return 'project_end';
  if (action.actionType !== ORCHESTRATOR_ACTION_TYPES.visit) return null;
  return (await stepHasVisit(tx, action.entityId, projectId, named.data)) ? 'step_visit' : null;
}
