import {
  AGENT_ROLE_KEYS,
  AgentSettingsDto,
  DomainError,
  hasGrant,
  type AgentAutonomy,
  type AgentRoleKey,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, gte, inArray, sql } from 'drizzle-orm';
import { AGENT_ACTION_TYPES } from '../../ai/action-types';
import { appliedAutonomy, resolveAgentConfig, type AgentConfigRow } from '../../ai/config';
import { AGENT_DEFAULTS } from '../../ai/agent-defaults';
import {
  promotionDecisions,
  promotionFigures,
  promotionWindow,
  type DecisionCounts,
} from '../../ai/promotion';
import { istCalendarDate } from '../../numbering/financial-year';
import { requestCoversAllCompanies } from '../tax/tax-settings';
import { readVoiceSpend } from '../voice/spend';
import { readVoiceStopped } from '../voice/stop';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** The kinds of work an agent may propose. */
const actionTypesOf = (agent: AgentRoleKey) =>
  Object.values(AGENT_ACTION_TYPES).filter((t) => t.agents.includes(agent));

/** A company id no company has: resolving at it applies only the group's settings. */
const GROUP_LEVEL = 0;

/** Midnight IST of the day `at` falls on, as a UTC moment. */
function istMidnight(at: Date): Date {
  return new Date(`${istCalendarDate(at)}T00:00:00+05:30`);
}

/** The agents screen's reads are for whoever holds either agent control for every company. */
export function assertAgentControl(ctx: Pick<Ctx, 'principal'>): void {
  const perms = ctx.principal.permissions;
  if (
    !hasGrant(perms, 'agents.killswitch', 'all') &&
    !hasGrant(perms, 'agents.autonomy.write', 'all')
  ) {
    throw new DomainError('forbidden', 'the agents screen needs an agent control');
  }
}

/** An action type no setting names: resolving at it applies only the agent's own rows. */
const NO_ACTION_TYPE = '';

/**
 * The agents screen (`/admin/agents`): every agent at one level, the company the request is
 * narrowed to or (null) the group, with its switch and whether any switch stops it there; its
 * autonomy, the autonomy that applies and where it comes from, and what the empty choice would
 * inherit; its daily spend cap and, at a company, the group's cap, which applies as well; what it
 * spent today (from its runs); and for each action type the same autonomies and the decisions the
 * promotion rule counts in its window. Beside them, the action types that have earned the sign-off
 * in a company of the request and still wait for it (`earned`); whether the request may set the
 * group's level; and Talk to Shakti's spend at the level and whether the group's stop switch for it
 * is on. Opens with either agent control.
 */
export async function loadAgentSettings(
  ctx: Ctx,
  options: { now?: Date } = {},
): Promise<AgentSettingsDto> {
  assertAgentControl(ctx);
  const level = ctx.entityIds.length === 1 ? (ctx.entityIds[0] ?? null) : null;
  const c = schema.agentConfigs;
  const every: (AgentConfigRow & { demotedAt: Date | null; demotionCause: string | null })[] =
    await ctx.tx
      .select({
        agent: c.agent,
        actionType: c.actionType,
        entityId: c.entityId,
        autonomy: c.autonomy,
        dailySpendCapPaise: c.dailySpendCapPaise,
        enabled: c.enabled,
        demotedAt: c.demotedAt,
        demotionCause: c.demotionCause,
      })
      .from(c);
  const rows = every.filter((r) => r.entityId === null || r.entityId === level);
  const at = (agent: string | null, actionType: string | null, entityId = level) =>
    rows.find((r) => r.agent === agent && r.actionType === actionType && r.entityId === entityId);

  const r = schema.agentRuns;
  const spend = await ctx.tx
    .select({
      agent: r.agent,
      // A bigint comes back as text.
      paise: sql<string>`coalesce(sum(${r.costPaise}), 0)::bigint`,
      runs: sql<number>`count(*)::int`,
    })
    .from(r)
    .where(
      and(
        inArray(r.entityId, [...ctx.entityIds]),
        gte(r.createdAt, istMidnight(options.now ?? new Date())),
      ),
    )
    .groupBy(r.agent);

  // The rule is earned company by company, so the decisions are read by company and added up.
  const window = promotionWindow(options.now ?? new Date());
  const byCompany: { entityId: number; decisions: DecisionCounts[] }[] = [];
  for (const entityId of [...ctx.entityIds].sort((x, y) => x - y)) {
    const decisions = await promotionDecisions(ctx.tx, { entityIds: [entityId], ...window });
    byCompany.push({ entityId, decisions });
  }
  const record = (agent: AgentRoleKey, name: string) => {
    const all = byCompany.flatMap(({ decisions }) =>
      decisions.filter((d) => d.agent === agent && d.actionType === name),
    );
    const sum = (key: 'decided' | 'unedited' | 'edited' | 'rejected') =>
      all.reduce((total, d) => total + d[key], 0);
    return {
      decided: sum('decided'),
      unedited: sum('unedited'),
      edited: sum('edited'),
      rejected: sum('rejected'),
    };
  };
  const earned = byCompany.flatMap(({ entityId, decisions }) => {
    const here = every.filter((r) => r.entityId === null || r.entityId === entityId);
    return AGENT_ROLE_KEYS.flatMap((agent) =>
      actionTypesOf(agent).flatMap((type) => {
        const counts = decisions.find((d) => d.agent === agent && d.actionType === type.name);
        const { meetsRule, decided, unedited } = promotionFigures(agent, type, counts, 0);
        const waits =
          meetsRule && appliedAutonomy(here, agent, type.name, entityId).autonomy !== 'automatic';
        return waits ? [{ entityId, agent, actionType: type.name, decided, unedited }] : [];
      }),
    );
  });

  const voice = await readVoiceSpend(ctx, options.now ?? new Date());
  const voiceStopped = await readVoiceStopped(ctx);

  const resolveAt = level ?? GROUP_LEVEL;
  /** What applies with, and without, the row at this level for the agent and action type. */
  const applied = (agent: AgentRoleKey, actionType: string | null) => {
    const name = actionType ?? NO_ACTION_TYPE;
    const here = at(agent, actionType);
    return {
      effective: appliedAutonomy(rows, agent, name, resolveAt),
      inherited: appliedAutonomy(
        rows.filter((r) => r !== here),
        agent,
        name,
        resolveAt,
      ),
    };
  };
  return AgentSettingsDto.parse({
    entityId: level,
    allEnabled: at(null, null)?.enabled ?? true,
    promotionRule: {
      windowDays: AGENT_DEFAULTS.promotion.windowDays,
      minDecided: AGENT_DEFAULTS.promotion.minDecided,
      minUneditedShare: AGENT_DEFAULTS.promotion.minUneditedShare,
    },
    demotionRule: {
      windowDays: AGENT_DEFAULTS.demotion.windowDays,
      minUneditedShare: AGENT_DEFAULTS.demotion.minUneditedShare,
    },
    agents: AGENT_ROLE_KEYS.map((agent: AgentRoleKey) => {
      const own = at(agent, null);
      const spent = spend.find((s) => s.agent === agent);
      const group = level === null ? undefined : at(agent, null, null);
      return {
        agent,
        enabled: own?.enabled ?? true,
        stopped: !resolveAgentConfig(rows, agent, NO_ACTION_TYPE, resolveAt).enabled,
        autonomy: (own?.autonomy as AgentAutonomy | null | undefined) ?? null,
        ...applied(agent, null),
        dailySpendCapPaise: own?.dailySpendCapPaise ?? null,
        groupCapPaise: group?.dailySpendCapPaise ?? null,
        companiesWithCap:
          level !== null
            ? 0
            : every.filter(
                (r) =>
                  r.agent === agent &&
                  r.actionType === null &&
                  r.entityId !== null &&
                  r.dailySpendCapPaise !== null,
              ).length,
        spentTodayPaise: Number(spent?.paise ?? 0),
        runsToday: spent?.runs ?? 0,
        actionTypes: actionTypesOf(agent).map((t) => {
          const own = at(agent, t.name);
          const figures = promotionFigures(agent, t, record(agent, t.name), 0);
          return {
            actionType: t.name,
            shadowOnly: t.command === undefined,
            autonomy: (own?.autonomy as AgentAutonomy | undefined) ?? null,
            ...applied(agent, t.name),
            decided: figures.decided,
            unedited: figures.unedited,
            edited: figures.edited,
            rejected: figures.rejected,
            uneditedShare: figures.uneditedShare,
            // The rule is earned in one company: at the group it is never met.
            meetsRule: level !== null && figures.meetsRule,
            automaticAvailable: figures.automaticAvailable,
            lastDemotion:
              own?.demotedAt == null || own.demotionCause == null
                ? null
                : { at: own.demotedAt.toISOString(), cause: own.demotionCause },
          };
        }),
      };
    }),
    earned,
    coversGroup: await requestCoversAllCompanies(ctx),
    voice: { ...voice, stopped: voiceStopped },
  });
}
