// AG3's journey (`e2e/chief-briefing.spec.ts`), written by the seed on the host: today's morning
// briefing of the company of `CHIEF_BRIEFING`, recorded through `agents.briefing.record` as the
// Chief of Staff itself, for a run it records first, with no model call. A seed run that finds
// today's briefing already there leaves it; the event it raised is delivered with the seed's
// backlog, so the notice reaches the company's Executives and General Managers. Beside it, one open
// lead with no owner, so the card's first check always has something to link to.
import { CHIEF_COMPOSE_ACTION_TYPE } from '@shakti/contracts';
import { asMigrator } from '@shakti/db/testing';
import {
  agentPrincipal,
  executeCommand,
  istCalendarDate,
  recordAgentRun,
  recordChiefBriefing,
} from '@shakti/domain';
import { CHIEF_BRIEFING } from '../support/users';
import { ensureUnownedLead } from './unowned-leads';

const E = CHIEF_BRIEFING.company.entityId;

export async function ensureChiefBriefingJourney(executiveId: string): Promise<void> {
  await ensureUnownedLead(executiveId, E, CHIEF_BRIEFING.unownedLead);
  const today = istCalendarDate(new Date());
  const [held] = await asMigrator(
    (m) => m<{ id: string }[]>`
      select id from chief_briefings where entity_id = ${E} and briefing_date = ${today}`,
  );
  if (held !== undefined) return;
  const chief = agentPrincipal('agent:chief', E);
  const run = await executeCommand(chief, { entityIds: [E] }, recordAgentRun, {
    entityId: E,
    agent: 'agent:chief',
    purpose: 'chief_briefing',
    actionType: CHIEF_COMPOSE_ACTION_TYPE,
    model: null,
    tokensIn: 0,
    tokensOut: 0,
    costPaise: 0,
    durationMs: 0,
    ended: 'completed',
  });
  await executeCommand(chief, { entityIds: [E] }, recordChiefBriefing, {
    entityId: E,
    briefingDate: today,
    narrative: CHIEF_BRIEFING.narrative,
    facts: {},
    agentRunId: run.runId,
  });
}
