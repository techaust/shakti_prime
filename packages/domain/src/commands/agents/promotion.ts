import { DomainError, PromotionSignoffDto, SignOffPromotionInput } from '@shakti/contracts';
import { actionTypeOf, automaticAvailable } from '../../ai/action-types';
import { AGENT_DEFAULTS } from '../../ai/agent-defaults';
import { lockAgentSettingsForChange } from '../../ai/config';
import { promotionDecisions, promotionFigures, promotionWindow } from '../../ai/promotion';
import { percentOf } from '../../ai/shares';
import { defineCommand } from '../../command/define-command';
import { requireEntity } from '../crm/opportunity-shared';
import { upsertAgentConfig } from './config';

/**
 * `agents.promotion.signoff` (AU1, docs/03-roadmap-appendix/phase6.md §5, BLUEPRINT §9.3): the
 * Executive's recorded sign-off that one agent's action type runs on its own (Automatic) in one
 * company. It takes the agent's settings lock first, so no decision commits meanwhile, then counts
 * the promotion report's figures again in its own transaction, under the Executive's own policies,
 * and refuses unless the rule holds at that moment (`promotion_rule_not_met`): at least
 * `AGENT_DEFAULTS.promotion.minDecided` decisions in the window, with the unedited share at least
 * `minUneditedShare`. Its audit row names the figures it saw. An action type that cannot run on its
 * own (one for people only, one that runs no command, one with no named undo) is refused
 * (`agent_action_not_automatic`).
 */
export const signOffPromotion = defineCommand({
  name: 'agents.promotion.signoff',
  permission: 'agents.promotion.signoff',
  minScope: 'all',
  peopleOnly: true,
  input: SignOffPromotionInput,
  output: PromotionSignoffDto,
  auditFields: [
    'autonomy',
    'decided',
    'unedited',
    'editedCount',
    'rejectedCount',
    'uneditedPct',
    'windowDays',
  ],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const type = actionTypeOf(input.actionType);
    if (!type.agents.includes(input.agent)) {
      throw new DomainError('validation_failed', `${input.agent} does not take this action`, {
        reason: 'agent_action_unknown',
      });
    }
    if (!automaticAvailable(type)) {
      throw new DomainError('conflict', `${type.name} cannot run on its own`, {
        reason: 'agent_action_not_automatic',
      });
    }
    // Every decision in flight commits before this reads, or waits until it has committed.
    await lockAgentSettingsForChange(ctx.tx, input.agent);
    const [counts] = await promotionDecisions(ctx.tx, {
      entityIds: [input.entityId],
      ...promotionWindow(ctx.now),
      agent: input.agent,
      actionType: type.name,
    });
    const figures = promotionFigures(input.agent, type, counts, 0);
    if (!figures.meetsRule) {
      throw new DomainError('conflict', 'the promotion rule is not met', {
        reason: 'promotion_rule_not_met',
        decided: figures.decided,
        unedited: figures.unedited,
      });
    }
    const key = { agent: input.agent, actionType: type.name, entityId: input.entityId };
    const { before, after } = await upsertAgentConfig(ctx, key, { autonomy: 'automatic' });
    ctx.audit({
      aggregateType: 'agent_config',
      aggregateId: after.id,
      entityId: input.entityId,
      before: before === undefined ? null : { autonomy: before.autonomy },
      after: {
        autonomy: 'automatic',
        decided: figures.decided,
        unedited: figures.unedited,
        editedCount: figures.edited,
        rejectedCount: figures.rejected,
        uneditedPct: percentOf(figures.uneditedShare),
        windowDays: AGENT_DEFAULTS.promotion.windowDays,
      },
    });
    return {
      configId: after.id,
      entityId: input.entityId,
      agent: input.agent,
      actionType: type.name,
      autonomy: 'automatic' as const,
      decided: figures.decided,
      unedited: figures.unedited,
      uneditedShare: figures.uneditedShare,
    };
  },
});
