import {
  AgentWeeksDto,
  AgentWeeksInput,
  type AgentWeekDto,
  type RecordAgent,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { AGENT_ACTION_TYPES } from '../../ai/action-types';
import { AGENT_DEFAULTS } from '../../ai/agent-defaults';
import { shareOf } from '../../ai/shares';
import { parseQueryInput } from '../parse-input';
import { comparesWithTeam, shadowActionsSql } from './shadow-pack';
import { checkShadowReader, istEndAfter, istStart, shadowedSql } from './shadow-report';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const DAY_MS = 86_400_000;

/** The Mondays of the weeks a period of IST days touches, oldest first. */
export function weeksOf(from: string, to: string): string[] {
  const first = Date.parse(`${from}T00:00:00Z`);
  // getUTCDay() counts from Sunday; a week here starts on Monday, as Postgres' date_trunc has it.
  const monday = first - ((new Date(first).getUTCDay() + 6) % 7) * DAY_MS;
  const weeks: string[] = [];
  for (let at = monday; at <= Date.parse(`${to}T00:00:00Z`); at += 7 * DAY_MS) {
    weeks.push(new Date(at).toISOString().slice(0, 10));
  }
  return weeks;
}

/** The Monday, in India, of the week a time falls in. */
const weekOf = (column: string) =>
  sql.raw(`to_char(date_trunc('week', ${column} at time zone 'Asia/Kolkata'), 'YYYY-MM-DD')`);

/**
 * What the agent proposed without asking for an approval, by the week it was proposed, beside what
 * people did: the reports' own statements (`shadowedSql()` for the Triage agent,
 * `shadowActionsSql()` for the others) and their own verdicts, so a week never differs from the
 * report. A suggestion a person approved or rejected is left out: it is the other measure's.
 */
export function practiceWeeksSql(
  agent: RecordAgent,
  entityId: number,
  from: string,
  until: string,
  compare: boolean,
) {
  const proposals =
    agent === 'agent:triage'
      ? shadowedSql(entityId, from, until)
      : sql`select p.* from (${shadowActionsSql(agent, entityId, from, until, { compare })}) p
             where p.state in ('shadowed', 'dismissed')`;
  return sql`
    select ${weekOf('s.created_at')} as week,
           count(*) filter (where s.agreement in ('agree', 'edited', 'disagree'))::int as compared,
           count(*) filter (where s.agreement = 'agree')::int as same
      from (${proposals}) s
     group by 1`;
}

/**
 * The decisions the promotion rule counts, by the week they were taken: the conditions of
 * `promotionDecisions()`, whose totals a test holds these weeks to. Off
 * `agent_actions_record_idx`, one range for each of the agent's action types.
 */
export function approvalWeeksSql(
  agent: RecordAgent,
  entityId: number,
  from: string,
  until: string,
) {
  const types = Object.values(AGENT_ACTION_TYPES)
    .filter((t) => t.agents.includes(agent))
    .map((t) => t.name);
  return sql`
    select ${weekOf('a.decided_at')} as week, count(*)::int as decided,
           count(*) filter (where a.state = 'approved' and not a.edited)::int as unedited
      from agent_actions a
     where a.entity_id = ${entityId} and a.agent = ${agent}
       and a.action_type = any(${`{${types.join(',')}}`}::text[])
       and a.autonomy = ${AGENT_DEFAULTS.promotion.countedAutonomy}
       and a.state in ('approved', 'rejected') and a.overtaken_by is null
       and a.decided_at >= ${from}::timestamptz and a.decided_at < ${until}::timestamptz
     group by 1`;
}

/**
 * `agents.record.weeks`: one agent's record in one company week by week over a period of IST days,
 * in its two measures kept apart (`AgentWeekDto`). Every week of the period is there, and a week
 * with nothing to divide has no share. Read as the shadow reports are, with either agent control,
 * under the viewer's own policies.
 */
export async function loadAgentWeeks(ctx: Ctx, rawInput: unknown): Promise<AgentWeeksDto> {
  const input = parseQueryInput(AgentWeeksInput, rawInput, 'agents.record.weeks');
  checkShadowReader(ctx, input.entityId);
  const { agent, entityId } = input;
  const from = istStart(input.from);
  const until = istEndAfter(input.to);
  // The Triage agent's proposals are compared with the leads themselves, the others' with the
  // audit trail.
  const compared = agent === 'agent:triage' || comparesWithTeam(ctx);
  const practice = (await ctx.tx.execute(
    practiceWeeksSql(agent, entityId, from, until, compared),
  )) as unknown as { week: string; compared: number; same: number }[];
  const approvals = (await ctx.tx.execute(
    approvalWeeksSql(agent, entityId, from, until),
  )) as unknown as { week: string; decided: number; unedited: number }[];
  const weeks: AgentWeekDto[] = weeksOf(input.from, input.to).map((week) => {
    const p = practice.find((r) => r.week === week) ?? { compared: 0, same: 0 };
    const a = approvals.find((r) => r.week === week) ?? { decided: 0, unedited: 0 };
    return {
      week,
      practice: { compared: p.compared, same: p.same, share: shareOf(p.same, p.compared) },
      approvals: {
        decided: a.decided,
        unedited: a.unedited,
        share: shareOf(a.unedited, a.decided),
      },
    };
  });
  return AgentWeeksDto.parse({
    agent,
    entityId,
    from: input.from,
    to: input.to,
    minUneditedShare: AGENT_DEFAULTS.promotion.minUneditedShare,
    compared,
    weeks,
  });
}
