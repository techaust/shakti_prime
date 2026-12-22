import { ChiefBriefingDto, DomainError, newId, RecordChiefBriefingInput } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { moneyProblem } from '../../ai/chief/filter';
import { copilotTextProblem } from '../../ai/copilot/filter';
import { defineCommand } from '../../command/define-command';
import { isAgent } from '../../command/run-command';
import { maskIdentityNumbers } from '../../privacy/identity-numbers';
import { requireEntity } from '../crm/opportunity-shared';

/**
 * `agents.briefing.record` (AG3, docs/runs/phase6/ag3-chief-of-staff.md point 7): the Chief of
 * Staff records a company's morning briefing for one day in India, as its own principal
 * (`agents.briefing.write`, held by `agent:chief` alone; the insert policy asks for that role and
 * for a run of the company it recorded itself). The narrative is the one its output filter passed,
 * checked again for identity and contact numbers, instructions, links and money, cost or rate
 * words, and masked again before it is stored. A company gets one briefing a day: a second is refused
 * (`chief_briefing_recorded`). The audit row keeps the day, how many checks it was made from and
 * the narrative's length, never its words; the event names the briefing alone.
 */
export const recordChiefBriefing = defineCommand({
  name: 'agents.briefing.record',
  permission: 'agents.briefing.write',
  minScope: 'entity',
  input: RecordChiefBriefingInput,
  output: ChiefBriefingDto,
  auditFields: ['briefingDate', 'checks', 'narrativeLength'],
  // The narrative names people and never reaches the audit row: the day and the run.
  auditInput: (input) => ({
    briefingDate: input.briefingDate,
    agentRunId: input.agentRunId,
    checks: Object.keys(input.facts).length,
    narrativeLength: input.narrative.length,
  }),
  constraintReasons: { chief_briefings_entity_date_unique: 'chief_briefing_recorded' },
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    if (!isAgent(ctx.principal) || ctx.principal.roleKey !== 'agent:chief') {
      throw new DomainError('forbidden', 'only the Chief of Staff records its briefing', {
        reason: 'agent_action_not_open',
      });
    }
    // Checked again as the output filters check them, with no facts needed: no identity number,
    // contact detail, instruction or link, and no money, share, cost, margin, rate or price.
    if (
      copilotTextProblem(input.narrative) !== undefined ||
      moneyProblem(input.narrative) !== undefined
    ) {
      throw new DomainError('validation_failed', 'the briefing did not pass the output filter', {
        reason: 'chief_briefing_refused',
      });
    }
    const id = newId();
    const checks = Object.keys(input.facts).length;
    const narrative = maskIdentityNumbers(input.narrative).text;
    // No `returning`: the row is read back only by a holder of every grant it was made from.
    await ctx.tx.insert(schema.chiefBriefings).values({
      id,
      entityId: input.entityId,
      briefingDate: input.briefingDate,
      narrative,
      factsJson: input.facts,
      agentRunId: input.agentRunId,
      createdAt: ctx.now,
      createdBy: ctx.principal.id,
    });
    ctx.audit({
      aggregateType: 'chief_briefing',
      aggregateId: id,
      entityId: input.entityId,
      after: { briefingDate: input.briefingDate, checks, narrativeLength: narrative.length },
    });
    ctx.emit({
      type: 'agents.briefing.recorded',
      entityId: input.entityId,
      aggregateType: 'chief_briefing',
      aggregateId: id,
      payload: {},
    });
    return {
      id,
      entityId: input.entityId,
      briefingDate: input.briefingDate,
      checks,
      createdAt: ctx.now.toISOString(),
    };
  },
});
