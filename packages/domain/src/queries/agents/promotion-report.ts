import {
  AGENT_ROLE_KEYS,
  DomainError,
  hasGrant,
  PromotionReportDto,
  type AgentRoleKey,
  type EntityId,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { AGENT_ACTION_TYPES } from '../../ai/action-types';
import { AGENT_DEFAULTS } from '../../ai/agent-defaults';
import {
  promotionDecisions,
  promotionFigures,
  promotionRuns,
  promotionSince,
} from '../../ai/promotion';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * The promotion report of one company (AU1, docs/03-roadmap-appendix/phase6.md §5): for every
 * agent and each of its action types, the runs and the Needs approval decisions of the window
 * (`AGENT_DEFAULTS.promotion`), the unedited share and whether the rule holds now. Read under the
 * viewer's own policies, as the agents screen reads, and opened with either agent control. It
 * names no cost.
 */
export async function loadPromotionReport(
  ctx: Ctx,
  input: { entityId: EntityId },
  options: { now?: Date } = {},
): Promise<PromotionReportDto> {
  const perms = ctx.principal.permissions;
  if (
    !hasGrant(perms, 'agents.killswitch', 'all') &&
    !hasGrant(perms, 'agents.autonomy.write', 'all')
  ) {
    throw new DomainError('forbidden', 'the promotion report needs an agent control');
  }
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const filter = { entityIds: [input.entityId], since: promotionSince(options.now ?? new Date()) };
  const decisions = await promotionDecisions(ctx.tx, filter);
  const runs = await promotionRuns(ctx.tx, filter);
  const rule = AGENT_DEFAULTS.promotion;
  return PromotionReportDto.parse({
    entityId: input.entityId,
    windowDays: rule.windowDays,
    minDecided: rule.minDecided,
    minUneditedShare: rule.minUneditedShare,
    rows: AGENT_ROLE_KEYS.flatMap((agent: AgentRoleKey) =>
      Object.values(AGENT_ACTION_TYPES)
        .filter((t) => t.agents.includes(agent))
        .map((t) =>
          promotionFigures(
            agent,
            t,
            decisions.find((d) => d.agent === agent && d.actionType === t.name),
            runs.find((r) => r.agent === agent && r.actionType === t.name)?.runs ?? 0,
          ),
        ),
    ),
  });
}
