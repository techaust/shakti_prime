import type { AgentRoleKey, PromotionFiguresDto } from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { and, eq, gte, inArray, lte, sql, type SQL } from 'drizzle-orm';
import { automaticAvailable, automaticEarned, type AgentActionType } from './action-types';
import { AGENT_DEFAULTS } from './agent-defaults';

// The promotion report's figures (AU1, docs/03-roadmap-appendix/phase6.md §5, BLUEPRINT §9.3): for
// one agent, action type and company, the decisions people took in the window on the suggestions
// filed under Needs approval (`AGENT_DEFAULTS.promotion`), and the runs recorded for it. Read under
// the caller's own policies (the agent controls read `agent_actions` and `agent_runs`), so the
// screen, the report and the sign-off all count what the viewer may see. No cost is read.

const DAY_MS = 86_400_000;

/** The promotion window that ends at `now`. */
export function promotionWindow(now: Date): { since: Date; until: Date } {
  return { since: new Date(now.getTime() - AGENT_DEFAULTS.promotion.windowDays * DAY_MS), until: now };
}

/** One agent's decisions on one action type in the window. */
export interface DecisionCounts {
  agent: string;
  actionType: string;
  decided: number;
  unedited: number;
  edited: number;
  rejected: number;
}

export interface FigureFilter {
  entityIds: readonly number[];
  since: Date;
  until: Date;
  agent?: AgentRoleKey;
  actionType?: string;
}

/**
 * The decisions the promotion rule counts, per agent and action type, in the request's companies
 * named in `entityIds` (`agent_actions_record_idx`).
 */
export async function promotionDecisions(
  tx: RequestTx,
  filter: FigureFilter,
): Promise<DecisionCounts[]> {
  const a = schema.agentActions;
  const where: SQL[] = [
    inArray(a.entityId, [...filter.entityIds]),
    eq(a.autonomy, AGENT_DEFAULTS.promotion.countedAutonomy),
    inArray(a.state, ['approved', 'rejected']),
    gte(a.decidedAt, filter.since),
    lte(a.decidedAt, filter.until),
  ];
  if (filter.agent !== undefined) where.push(eq(a.agent, filter.agent));
  if (filter.actionType !== undefined) where.push(eq(a.actionType, filter.actionType));
  return tx
    .select({
      agent: a.agent,
      actionType: a.actionType,
      decided: sql<number>`count(*)::int`,
      unedited: sql<number>`(count(*) filter (where ${a.state} = 'approved' and not ${a.edited}))::int`,
      edited: sql<number>`(count(*) filter (where ${a.state} = 'approved' and ${a.edited}))::int`,
      rejected: sql<number>`(count(*) filter (where ${a.state} = 'rejected'))::int`,
    })
    .from(a)
    .where(and(...where))
    .groupBy(a.agent, a.actionType);
}

/** The runs recorded per agent and action type in the window (`agent_runs_agent_day_idx`). */
export async function promotionRuns(
  tx: RequestTx,
  filter: FigureFilter,
): Promise<{ agent: string; actionType: string; runs: number }[]> {
  const r = schema.agentRuns;
  const where: SQL[] = [
    inArray(r.entityId, [...filter.entityIds]),
    gte(r.createdAt, filter.since),
    lte(r.createdAt, filter.until),
  ];
  if (filter.agent !== undefined) where.push(eq(r.agent, filter.agent));
  if (filter.actionType !== undefined) where.push(eq(r.actionType, filter.actionType));
  return tx
    .select({ agent: r.agent, actionType: r.actionType, runs: sql<number>`count(*)::int` })
    .from(r)
    .where(and(...where))
    .groupBy(r.agent, r.actionType);
}

/** A share kept to four places, or null with nothing to divide. */
export function shareOf(part: number, whole: number): number | null {
  return whole === 0 ? null : Math.round((part / whole) * 10_000) / 10_000;
}

/** A share as a percentage to two places, as the Activity log shows it. */
export function percentOf(share: number | null): number | null {
  return share === null ? null : Math.round(share * 10_000) / 100;
}

/** One row of the report: the counts, the unedited share and whether the rule holds now. */
export function promotionFigures(
  agent: AgentRoleKey,
  type: AgentActionType,
  counts: Omit<DecisionCounts, 'agent' | 'actionType'> | undefined,
  runs: number,
): PromotionFiguresDto {
  const c = counts ?? { decided: 0, unedited: 0, edited: 0, rejected: 0 };
  const available = automaticAvailable(type);
  return {
    agent,
    actionType: type.name,
    runs,
    decided: c.decided,
    unedited: c.unedited,
    edited: c.edited,
    rejected: c.rejected,
    uneditedShare: shareOf(c.unedited, c.decided),
    meetsRule: available && automaticEarned(c.decided, c.unedited),
    automaticAvailable: available,
  };
}
