import {
  AGENT_ROLE_KEYS,
  AgentSettingsDto,
  DomainError,
  hasGrant,
  type AgentAutonomy,
  type AgentCompanyDto,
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

/** So many of an agent's latest runs in a row without the AI service, and it counts as down. */
const SERVICE_DOWN_RUNS = 5;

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

type StoredRow = AgentConfigRow & {
  demotedAt: Date | null;
  demotionCause: string | null;
  stoppedAt: Date | null;
  stoppedBy: string | null;
  limitRaisedAt: Date | null;
};

/** What an agent's runs in one company show: today's spend there, and how its latest ones ended. */
interface CompanyRuns {
  agent: string;
  entityId: number;
  spentPaise: number;
  /** The latest runs' outcomes, newest first, with when the newest was. */
  latest: string[];
  latestAt: Date | null;
}

/**
 * Each agent's runs in each company of the request, under the viewer's policies: today's spend, and
 * its latest `SERVICE_DOWN_RUNS` outcomes. One seek of `agent_runs_agent_day_idx` for each pair.
 */
async function companyRuns(ctx: Ctx, today: Date): Promise<CompanyRuns[]> {
  const rows = (await ctx.tx.execute(sql`
    select a.agent, e.entity_id, coalesce(d.paise, 0)::text as paise,
           coalesce(l.outcomes, '{}'::text[]) as outcomes,
           l.last_at
      from unnest(${`{${AGENT_ROLE_KEYS.join(',')}}`}::text[]) as a(agent)
      cross join unnest(${`{${ctx.entityIds.join(',')}}`}::smallint[]) as e(entity_id)
      left join lateral (
        select sum(r.cost_paise) as paise from agent_runs r
         where r.agent = a.agent and r.entity_id = e.entity_id
           and r.created_at >= ${today.toISOString()}::timestamptz) d on true
      left join lateral (
        select array_agg(n.outcome order by n.created_at desc, n.id desc) as outcomes,
               max(n.created_at) as last_at
          from (select r.id, r.outcome, r.created_at from agent_runs r
                 where r.agent = a.agent and r.entity_id = e.entity_id
                 order by r.created_at desc
                 limit ${SERVICE_DOWN_RUNS}) n) l on true`)) as unknown as {
    agent: string;
    entity_id: number;
    paise: string;
    outcomes: string[];
    last_at: string | null;
  }[];
  return rows.map((r) => ({
    agent: r.agent,
    entityId: r.entity_id,
    spentPaise: Number(r.paise),
    latest: r.outcomes,
    latestAt: r.last_at === null ? null : new Date(r.last_at),
  }));
}

/**
 * The assistants whose limit for all companies together is spent today: their names alone, never an
 * amount, since the spend is other companies' too (`app.agent_group_limits_spent()`).
 */
async function groupLimitsSpent(ctx: Ctx): Promise<ReadonlySet<string>> {
  const [row] = (await ctx.tx.execute(
    sql`select app.agent_group_limits_spent() as agents`,
  )) as unknown as { agents: string[] }[];
  return new Set(row?.agents ?? []);
}

/** What the standings are worked out from, beside the agent and the company. */
interface Standings {
  rows: readonly StoredRow[];
  runs: readonly CompanyRuns[];
  names: ReadonlyMap<string, string>;
  groupSpent: ReadonlySet<string>;
  /** Midnight of today in India. */
  today: Date;
}

/** How one agent stands in one company, from its settings, its runs there and the group's limit. */
function standingIn(
  { rows, runs, names, groupSpent, today }: Standings,
  agent: AgentRoleKey,
  entityId: number,
): AgentCompanyDto {
  const here = runs.find((r) => r.agent === agent && r.entityId === entityId);
  const latest = here?.latest ?? [];
  const without = latest.filter((o) => o === 'unavailable').length;
  const as = (standing: AgentCompanyDto['standing'], stop: AgentCompanyDto['stop'] = null) => ({
    entityId,
    standing,
    stop,
    unanswered: without === 0 ? null : { runs: without, of: latest.length },
  });
  const off = rows
    .filter(
      (r) =>
        !r.enabled &&
        r.actionType === null &&
        (r.agent === null || r.agent === agent) &&
        (r.entityId === null || r.entityId === entityId),
    )
    // The widest first: with it off, starting a narrower one again changes nothing.
    .sort(
      (a, b) =>
        Number(a.entityId !== null) - Number(b.entityId !== null) ||
        Number(a.agent !== null) - Number(b.agent !== null),
    )[0];
  const { enabled, caps } = resolveAgentConfig(rows, agent, NO_ACTION_TYPE, entityId);
  if (off !== undefined || !enabled) {
    return as('stopped', {
      everyAgent: off?.agent === null,
      everyCompany: off?.entityId === null,
      by: off?.stoppedBy == null ? null : (names.get(off.stoppedBy) ?? null),
      at: off?.stoppedAt?.toISOString() ?? null,
    });
  }
  // As a run finds it: no limit, or a limit of nothing, means no call at all.
  if (caps.length === 0 || caps.some((c) => c.paise === 0)) {
    return as('no_limit');
  }
  if (groupSpent.has(agent)) return as('group_limit_spent');
  if (caps.some((c) => c.entityId !== null && (here?.spentPaise ?? 0) >= c.paise)) {
    return as('limit_spent');
  }
  // A call that would pass the limit is refused before it is spent, so the refusal counts as well,
  // while the limits it met are the ones that hold now: one raised since may let the next call go.
  const raised = rows
    .filter(
      (r) =>
        r.agent === agent &&
        r.actionType === null &&
        (r.entityId === null || r.entityId === entityId),
    )
    .reduce((last, r) => Math.max(last, r.limitRaisedAt?.getTime() ?? 0), today.getTime());
  if (latest[0] === 'cap_reached' && (here?.latestAt?.getTime() ?? 0) >= raised) {
    return as('limit_spent');
  }
  return as(without === SERVICE_DOWN_RUNS ? 'service_down' : 'works');
}

/** An action type no setting names: resolving at it applies only the agent's own rows. */
const NO_ACTION_TYPE = '';

/**
 * The agents screen (`/admin/agents`): every agent at one level, the company the request is
 * narrowed to or (null) the group, with its switch and whether any switch stops it there; its
 * autonomy, the autonomy that applies and where it comes from, and what the empty choice would
 * inherit; its daily spend cap and, at a company, the group's cap, which applies as well; what it
 * spent today (from its runs); how it stands in each company of the request (`standingIn()`); and for each action type the same autonomies and the decisions the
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
  const every: StoredRow[] = await ctx.tx
    .select({
      agent: c.agent,
      actionType: c.actionType,
      entityId: c.entityId,
      autonomy: c.autonomy,
      dailySpendCapPaise: c.dailySpendCapPaise,
      enabled: c.enabled,
      demotedAt: c.demotedAt,
      demotionCause: c.demotionCause,
      stoppedAt: c.stoppedAt,
      stoppedBy: c.stoppedBy,
      limitRaisedAt: c.limitRaisedAt,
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

  const companies = [...ctx.entityIds].sort((x, y) => x - y);
  const today = istMidnight(options.now ?? new Date());
  const runs = await companyRuns(ctx, today);
  const groupSpent = await groupLimitsSpent(ctx);
  const stoppers = [...new Set(every.flatMap((r) => (r.stoppedBy === null ? [] : [r.stoppedBy])))];
  const p = schema.principals;
  const names = new Map(
    stoppers.length === 0
      ? []
      : (
          await ctx.tx
            .select({ id: p.id, name: p.displayName })
            .from(p)
            .where(inArray(p.id, stoppers))
        ).map((r) => [r.id, r.name] as const),
  );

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
        companies: companies.map((id) =>
          standingIn({ rows: every, runs, names, groupSpent, today }, agent, id),
        ),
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
