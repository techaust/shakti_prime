import {
  CHIEF_COMPOSE_ACTION_TYPE,
  DomainError,
  type AgentFilterReason,
  type AgentRunDto,
  type ChiefBriefingDto,
  type ChiefFactsDto,
} from '@shakti/contracts';
import { createHash } from 'node:crypto';
import { executeCommand, executeQuery } from '../../command/execute';
import { recordChiefBriefing } from '../../commands/agents/briefing';
import { jsonLogger } from '../../ports/logger';
import { AGENT_DEFAULTS } from '../agent-defaults';
import type { SpendCap } from '../provider';
import { agentPrincipal, runAgentStep, type AgentStepDeps } from '../runtime';
import { composeNarrative } from './evaluate';
import { briefingFacts, readChiefFacts } from './facts';

// The Chief of Staff's 08:00 run for one company (AG3, docs/runs/phase6/ag3-chief-of-staff.md
// point 8): one step of the agent runtime (`runAgentStep()`) as `agent:chief`, of the shadow-only
// kind `agents.briefing.compose`, so the run, its spend, the kill switches, the caps and its trace
// go through the runtime as every agent's do. The step reads the facts, asks the model once and
// holds the answer to the output filter; its decision is always nothing or the filter's reason, so
// no action, autonomy or Automatic path ever applies. A passed narrative is then recorded with
// `agents.briefing.record`, as the Co-pilot records its note after its steps. Switched off, with no
// cap, past the cap, with the vendor down or the answer refused, nothing is recorded that day and
// the card shows its checks alone. The step and the briefing are keyed by the company and the day
// in India, so a redelivery or a second call that day records nothing twice.

export const CHIEF_BRIEFING_PURPOSE = 'chief_briefing';

/** The Chief's own cap for a company (`AGENT_DEFAULTS.chief.companyDailyCapPaise`). */
export function chiefCeilings(entityId: number): SpendCap[] {
  return [{ paise: AGENT_DEFAULTS.chief.companyDailyCapPaise, entityId }];
}

/** What keys one company's step for one day: hashed with the agent and kind by the runtime. */
export const chiefStepEvent = (entityId: number, briefingDate: string): string =>
  `chief-briefing:${String(entityId)}:${briefingDate}`;

/** The idempotency key of a company's briefing for one day, as 64 hex characters. */
export const chiefBriefingKey = (entityId: number, briefingDate: string): string =>
  createHash('sha256')
    .update(`${String(entityId)}\nagents.briefing.record\n${briefingDate}`)
    .digest('hex');

export interface ChiefRunInput {
  entityId: number;
  /** The day in India the briefing is for. */
  briefingDate: string;
}

export interface ChiefRunResult {
  run: AgentRunDto;
  /** The briefing this call recorded; absent when nothing was recorded. */
  briefing?: ChiefBriefingDto;
  /** Why the output filter refused the narrative, when it did. */
  refused?: AgentFilterReason;
}

/** A refusal that means the briefing is already there: not retried. */
const alreadyRecorded = (error: unknown): boolean =>
  error instanceof DomainError &&
  (error.code === 'conflict' ||
    (error.code === 'validation_failed' && error.details?.reason === 'chief_briefing_recorded'));

/** Runs the Chief of Staff once for one company and day, and records its briefing if it passed. */
export async function runChiefBriefing(
  input: ChiefRunInput,
  deps: AgentStepDeps,
): Promise<ChiefRunResult> {
  const logger = deps.logger ?? jsonLogger();
  const now = deps.now ?? (() => new Date());
  const principal = agentPrincipal('agent:chief', input.entityId);
  const scope = { entityIds: [input.entityId] };
  let kept: { narrative: string; facts: ChiefFactsDto } | undefined;
  let refused: AgentFilterReason | undefined;

  const run = await runAgentStep(
    {
      agent: 'agent:chief',
      entityId: input.entityId,
      eventId: chiefStepEvent(input.entityId, input.briefingDate),
      purpose: CHIEF_BRIEFING_PURPOSE,
      actionType: CHIEF_COMPOSE_ACTION_TYPE,
      ceilings: chiefCeilings(input.entityId),
      decide: async (model) => {
        const facts = await executeQuery(
          principal,
          scope,
          (ctx) => readChiefFacts(ctx, { entityId: input.entityId, now: now() }),
          { name: 'agents.chief.facts' },
        );
        const { verdict } = await composeNarrative((call) => model.complete(call), facts);
        if ('filtered' in verdict) {
          refused = verdict.filtered;
          return verdict;
        }
        kept = { narrative: verdict.narrative, facts };
        return null;
      },
    },
    deps,
  );

  if (kept === undefined) return { run, ...(refused === undefined ? {} : { refused }) };
  try {
    const briefing = await executeCommand(
      principal,
      scope,
      recordChiefBriefing,
      {
        entityId: input.entityId,
        briefingDate: input.briefingDate,
        narrative: kept.narrative,
        facts: briefingFacts(kept.facts),
        agentRunId: run.runId,
      },
      { drawnFor: undefined, idempotencyKey: chiefBriefingKey(input.entityId, input.briefingDate) },
    );
    return { run, briefing };
  } catch (error) {
    if (!alreadyRecorded(error)) throw error;
    logger.log('warn', 'agent.chief_briefing_refused', { entityId: input.entityId, error });
    return { run };
  }
}
