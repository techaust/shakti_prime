import {
  AGENT_ROLE_KEYS,
  AgentNameSchema,
  AgentSpendSummaryDto,
  type AgentRoleKey,
  type AgentSpend,
  type IntegrationHealthResponse,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { istCalendarDate } from '../../numbering/financial-year';
import { moneyFromPaise } from '../../money/paise';
import { readVoiceSpend } from '../voice/spend';
import { assertAgentControl } from './settings';

type Ctx = Pick<RequestContext, 'tx' | 'entityIds' | 'principal'>;

// AI spend per agent for Integration health (docs/03-roadmap-appendix/phase1.md §9, A1; the PRD's
// Integration health criterion "AI spend per agent joins it with the Triage agent"): for each agent and company
// of the request, today's and this month's spend and runs (IST) from `agent_runs`, beside the
// caps `agent_configs` sets for the agent there and for the group. Read under the viewer's
// policies: the runs with the agent controls (`agent_runs_read`). Talk to Shakti's own spend stands
// beside them (`readVoiceSpend`), with the same controls and outside the totals.

const rupees = (paise: bigint | number | string): string => moneyFromPaise(BigInt(paise));

/** An agent's role key as Integration health names it (`agent:triage` is `triage`). */
function agentName(key: string) {
  const parsed = AgentNameSchema.safeParse(key.replace(/^agent:/, ''));
  return parsed.success ? parsed.data : undefined;
}

export async function readAgentSpend(
  ctx: Ctx,
  now: Date = new Date(),
): Promise<IntegrationHealthResponse['aiSpend']> {
  const day = istCalendarDate(now);
  const dayStart = `${day}T00:00:00+05:30`;
  const monthStart = `${day.slice(0, 8)}01T00:00:00+05:30`;
  const ids = [...ctx.entityIds];
  // A Postgres array literal: drizzle would spread a JavaScript array into a list of values.
  const idList = `{${ids.map(String).join(',')}}`;
  const runs = (await ctx.tx.execute(sql`
    select r.agent, r.entity_id,
           coalesce(sum(r.cost_paise) filter (where r.created_at >= ${dayStart}::timestamptz), 0)::text as today,
           coalesce(sum(r.cost_paise), 0)::text as month,
           (count(*) filter (where r.created_at >= ${dayStart}::timestamptz))::int as runs_today,
           count(*)::int as runs_month,
           coalesce(bool_or(r.outcome = 'cap_reached' and r.created_at >= ${dayStart}::timestamptz), false) as stopped
      from agent_runs r
     where r.entity_id = any(${idList}::smallint[]) and r.created_at >= ${monthStart}::timestamptz
     group by r.agent, r.entity_id`)) as unknown as {
    agent: string;
    entity_id: number;
    today: string;
    month: string;
    runs_today: number;
    runs_month: number;
    stopped: boolean;
  }[];
  const caps = (await ctx.tx.execute(sql`
    select c.agent, c.entity_id, c.daily_spend_cap_paise::text as cap
      from agent_configs c
     where c.agent is not null and c.action_type is null and c.daily_spend_cap_paise is not null
       and (c.entity_id is null or c.entity_id = any(${idList}::smallint[]))`)) as unknown as {
    agent: string;
    entity_id: number | null;
    cap: string;
  }[];
  const capOf = (agent: string, entityId: number | null) =>
    caps.find((c) => c.agent === agent && c.entity_id === entityId)?.cap;

  const byAgent: AgentSpend[] = [];
  for (const agent of AGENT_ROLE_KEYS as readonly AgentRoleKey[]) {
    const name = agentName(agent);
    if (name === undefined) continue;
    for (const entityId of [...ids].sort((a, b) => a - b)) {
      const run = runs.find((r) => r.agent === agent && r.entity_id === entityId);
      const cap = capOf(agent, entityId);
      const groupCap = capOf(agent, null);
      // An agent that has neither run here this month nor a limit here is left out.
      if (run === undefined && cap === undefined) continue;
      byAgent.push({
        agent: name,
        entityId,
        today: rupees(run?.today ?? 0),
        monthToDate: rupees(run?.month ?? 0),
        runsToday: run?.runs_today ?? 0,
        runsMonthToDate: run?.runs_month ?? 0,
        dailyCap: cap === undefined ? null : rupees(cap),
        groupDailyCap: groupCap === undefined ? null : rupees(groupCap),
        // With no limit at all the agent makes no call and its runs read as stopped; that is not
        // a limit reached.
        stoppedByCap: (run?.stopped ?? false) && (cap !== undefined || groupCap !== undefined),
      });
    }
  }
  const total = (key: 'today' | 'month') =>
    rupees(runs.reduce((sum, r) => sum + BigInt(r[key]), 0n));
  return {
    today: total('today'),
    monthToDate: total('month'),
    byAgent,
    voice: await readVoiceSpend(ctx, now),
  };
}

/** A daily limit set for one agent, in a company or (null) for the group, in paise. */
export interface AgentLimit {
  agent: string;
  entityId: number | null;
  paise: number;
}

/**
 * The most the agents may spend in a day in `entityIds` together, or null when none has a limit
 * there. A company's limit and the group's both apply, so an agent with a limit in each company is
 * held to the smaller of their sum and the group's; without the group's, a company where it has
 * none adds nothing, since it makes no call there.
 */
export function dailyLimitOf(
  limits: readonly AgentLimit[],
  entityIds: readonly number[],
): number | null {
  const each = [...new Set(limits.map((l) => l.agent))].flatMap((agent) => {
    const of = (entityId: number | null) =>
      limits.find((l) => l.agent === agent && l.entityId === entityId)?.paise;
    const group = of(null);
    const own = entityIds.map(of).filter((paise) => paise !== undefined);
    const sum = own.reduce((total, paise) => total + paise, 0);
    if (group === undefined) return own.length === 0 ? [] : [sum];
    return [own.length === entityIds.length ? Math.min(group, sum) : group];
  });
  return each.length === 0 ? null : each.reduce((total, paise) => total + paise, 0);
}

/**
 * The part of last month that the month so far is set beside, for an IST day: from its first day to
 * the end of the same day of the month, or of its last day when it was shorter.
 */
export function lastMonthToSameDay(day: string): { from: string; until: string } {
  const [year = 0, month = 0, date = 0] = day.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month - 1, 0)).getUTCDate();
  const iso = (d: number) => new Date(Date.UTC(year, month - 2, d)).toISOString().slice(0, 10);
  const midnight = (d: number) => `${iso(d)}T00:00:00+05:30`;
  return { from: midnight(1), until: midnight(Math.min(date, lastDay) + 1) };
}

/**
 * What every agent together spent at the level viewed (`AgentSpendSummaryDto`), for the head of the
 * assistants' page: with either agent control, not the Integration health permission. One scan of
 * `agent_runs_entity_created_idx` from the first of last month; a read of its own, so Integration
 * health and Home, which show no last month, do not read one.
 */
export async function loadAgentSpendSummary(
  ctx: Ctx,
  options: { now?: Date } = {},
): Promise<AgentSpendSummaryDto> {
  assertAgentControl(ctx);
  const day = istCalendarDate(options.now ?? new Date());
  const last = lastMonthToSameDay(day);
  const idList = `{${ctx.entityIds.map(String).join(',')}}`;
  const [spent] = (await ctx.tx.execute(sql`
    select coalesce(sum(r.cost_paise) filter (where r.created_at >= ${`${day}T00:00:00+05:30`}::timestamptz), 0)::text as today,
           coalesce(sum(r.cost_paise) filter (where r.created_at >= ${`${day.slice(0, 8)}01T00:00:00+05:30`}::timestamptz), 0)::text as month,
           coalesce(sum(r.cost_paise) filter (where r.created_at < ${last.until}::timestamptz), 0)::text as last_month
      from agent_runs r
     where r.entity_id = any(${idList}::smallint[]) and r.created_at >= ${last.from}::timestamptz
       and r.created_at < ${`${day}T00:00:00+05:30`}::timestamptz + interval '1 day'`)) as unknown as {
    today: string;
    month: string;
    last_month: string;
  }[];
  const limits = (await ctx.tx.execute(sql`
    select c.agent, c.entity_id as "entityId", c.daily_spend_cap_paise::text as paise
      from agent_configs c
     where c.agent is not null and c.action_type is null and c.daily_spend_cap_paise is not null
       and (c.entity_id is null or c.entity_id = any(${idList}::smallint[]))`)) as unknown as {
    agent: string;
    entityId: number | null;
    paise: string;
  }[];
  const limit = dailyLimitOf(
    limits.map((l) => ({ ...l, paise: Number(l.paise) })),
    ctx.entityIds,
  );
  return AgentSpendSummaryDto.parse({
    entityId: ctx.entityIds.length === 1 ? ctx.entityIds[0] : null,
    today: rupees(spent?.today ?? 0),
    dailyLimit: limit === null ? null : rupees(limit),
    monthToDate: rupees(spent?.month ?? 0),
    lastMonthToSameDay: rupees(spent?.last_month ?? 0),
  });
}
