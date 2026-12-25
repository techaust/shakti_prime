import {
  HOME_TEAM_LANES_MAX,
  HOME_TEAM_NEXT_MAX,
  HomeCallbacksDto,
  HomeFirstCallsDto,
  HomeTeamCallbacksDto,
  HomeTeamCallsDto,
  HomeTeamCallsInput,
  type HomeMarkDto,
  type HomeWaitingDto,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { UNASSIGNED_LEAD } from '../../ai/chief/checks';
import { checkPermission } from '../../command/run-command';
import { parseQueryInput } from '../parse-input';
import { lane, MARK, readLane, type LaneRow } from './lanes';
import {
  at,
  byId,
  homeToday,
  isoOf,
  oneCompany,
  peopleById,
  readSet,
  waiting,
  waitingPage,
  waitingParts,
  type HomeCtx,
} from './waiting';

// The callers' and the team lead's part of Home's day: callbacks, first calls, leads nobody owns
// and chats. Row security decides the leads and the chats; each read adds the condition of its line.

/** A lead's words: its customer, the village of its site and who owns it. */
interface LeadWords {
  id: string;
  name: string | null;
  place: string | null;
  owner_id: string | null;
  account_id: string | null;
}

export function leadWords(ctx: HomeCtx, ids: readonly string[]): Promise<Map<string, LeadWords>> {
  return byId<LeadWords>(
    ctx,
    ids,
    (list) => sql`
      select o.id, a.name, cs.village as place, o.owner_id, o.account_id
        from opportunities o
        left join accounts a on a.id = o.account_id
        left join customer_sites cs on cs.id = o.site_id
       where o.id = any(${list})`,
  );
}

/** The waiting rows' words from their leads, with the owner named. */
async function leadRows(ctx: HomeCtx, rows: readonly { id: string }[]) {
  const words = await leadWords(
    ctx,
    rows.map((r) => r.id),
  );
  const people = await peopleById(
    ctx,
    [...words.values()].map((w) => w.owner_id),
  );
  return (r: { id: string }) => {
    const w = words.get(r.id);
    return {
      name: w?.name ?? null,
      place: w?.place ?? null,
      person: people.get(w?.owner_id ?? '') ?? null,
      accountId: w?.account_id ?? null,
    };
  };
}

/** The callbacks of one person on leads still in use, over the alias `t`. */
const callbacksOf = (entityId: number, personId: string): SQL => sql`
  from tasks t
  join opportunities o on o.id = t.opportunity_id and o.archived_at is null
 where t.entity_id = ${entityId} and t.kind = 'callback' and t.assignee_id = ${personId}::uuid`;

/** The person's late callbacks, one entry a lead, by when the earliest was due. */
const lateCallbacksSql = (entityId: number, personId: string, now: Date): SQL => sql`
  select t.opportunity_id as id, min(t.due_at) as at ${callbacksOf(entityId, personId)}
     and t.state = 'open' and t.due_at <= ${at(now)}
   group by t.opportunity_id`;

interface CallbackMark extends LaneRow {
  opportunity_id: string;
}

const callbackTone = (r: LaneRow, now: Date) =>
  r.done ? 'done' : new Date(r.starts_at) <= now ? 'late' : 'to_come';

/**
 * The person's own callbacks (`calls.log`, own): those due today in India on the line, the done
 * ones among them; every one whose time has passed; and the next still to come.
 */
export async function homeCallbacks(
  ctx: HomeCtx,
  now: Date = new Date(),
): Promise<HomeCallbacksDto> {
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'calls.log', 'own');
  const me = ctx.principal.id;
  const today = homeToday(now);
  const day = await readLane<CallbackMark>(
    ctx,
    sql`select t.id, t.opportunity_id, t.due_at as starts_at, t.state = 'done' as done
          ${callbacksOf(entityId, me)} and t.state in ('open', 'done')
           and t.due_at >= ${at(today.from)} and t.due_at < ${at(today.to)}`,
  );
  const late = await readSet(
    ctx,
    lateCallbacksSql(entityId, me, now),
    waitingPage({}, 'home.callbacks'),
  );
  const [next] = (await ctx.tx.execute(sql`
    select t.opportunity_id as id, t.due_at as at ${callbacksOf(entityId, me)}
       and t.state = 'open' and t.due_at > ${at(now)}
     order by t.due_at, t.id limit 1`)) as unknown as { id: string; at: Date | string }[];
  const words = await leadRows(ctx, [
    ...day.rows.map((r) => ({ id: r.opportunity_id })),
    ...late.rows,
    ...(next === undefined ? [] : [next]),
  ]);
  return HomeCallbacksDto.parse({
    entityId,
    lane: lane(
      'callbacks',
      entityId,
      day.rows.map((r) => {
        const { name, place, accountId } = words({ id: r.opportunity_id });
        return {
          ...MARK,
          id: r.id,
          opens: r.opportunity_id,
          startsAt: isoOf(r.starts_at),
          tone: callbackTone(r, now),
          name,
          place,
          accountId,
        };
      }),
      day.total,
    ),
    late: waitingParts('callbacks_late', entityId, late, words),
    next: next === undefined ? null : { id: next.id, at: isoOf(next.at), ...words(next) },
  });
}

/** The person's late callbacks alone, a page at a time: the same set `homeCallbacks` counts. */
export async function homeLateCallbacks(
  ctx: HomeCtx,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.callbacks_late');
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'calls.log', 'own');
  const set = await readSet(ctx, lateCallbacksSql(entityId, ctx.principal.id, now), page);
  return waiting('callbacks_late', entityId, set, await leadRows(ctx, set.rows));
}

/**
 * The person's own open leads nobody has called and no call is set for, as their queue lists them
 * (`rankedQueue`), by when each came in; `late` counts those past the first-contact limit.
 */
const newLeadsSql = (entityId: number, personId: string, now: Date): SQL => sql`
  select o.id, o.created_at as at,
         coalesce(o.created_at + make_interval(mins => pl.first_contact_sla_minutes) <= ${at(now)},
                  false) as past
    from opportunities o
    join pipelines pl on pl.id = o.pipeline_id
    join pipeline_stages ps on ps.id = o.stage_id and ps.kind = 'open'
    left join pipeline_stages f
      on f.pipeline_id = o.pipeline_id and f.key = 'qualified' and f.archived_at is null
   where o.entity_id = ${entityId} and o.owner_id = ${personId}::uuid and o.state = 'open'
     and o.archived_at is null and ps.position < coalesce(f.position, 2147483647)
     and not exists (select 1 from calls c where c.opportunity_id = o.id)
     and not exists (select 1 from tasks t
                      where t.opportunity_id = o.id and t.entity_id = o.entity_id
                        and t.account_id = o.account_id and t.assignee_id = o.owner_id
                        and t.state = 'open' and t.kind = 'callback' and t.due_at is not null)`;

export async function homeNewLeads(
  ctx: HomeCtx,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.leads_new');
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'calls.log', 'own');
  const set = await readSet<{ id: string; at: Date | string }, number>(
    ctx,
    newLeadsSql(entityId, ctx.principal.id, now),
    page,
    sql`select (count(*) filter (where s.past))::int from s`,
  );
  return waiting('leads_new', entityId, set, await leadRows(ctx, set.rows), {
    limitSet: await firstCallLimitSet(ctx, entityId),
    late: set.also,
  });
}

/**
 * The callbacks still open today, a lane for each caller (`calls.log`, team): a team lead's team, a
 * company-wide reader's every caller, as the tasks' row security answers them. Whose call was due
 * first comes first, so the late ones lead, each with a few marks: the first late call of today,
 * how many are late, and the `HOME_TEAM_NEXT_MAX` next to come.
 */
export async function homeTeamCallbacks(
  ctx: HomeCtx,
  now: Date = new Date(),
): Promise<HomeTeamCallbacksDto> {
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'calls.log', 'team');
  const today = homeToday(now);
  const rows = (await ctx.tx.execute(sql`
    with r as (
      select t.id, t.opportunity_id, t.assignee_id, t.due_at as starts_at, false as done,
             row_number() over (partition by t.assignee_id order by t.due_at, t.id) as place_no,
             row_number() over (partition by t.assignee_id, t.due_at <= ${at(now)}
                                order by t.due_at, t.id) as turn_no,
             (count(*) over (partition by t.assignee_id))::int as lane_total,
             (count(*) filter (where t.due_at <= ${at(now)})
                over (partition by t.assignee_id))::int as lane_late
        from tasks t
        join opportunities o on o.id = t.opportunity_id and o.archived_at is null
       where t.entity_id = ${entityId} and t.kind = 'callback' and t.state = 'open'
         and t.due_at >= ${at(today.from)} and t.due_at < ${at(today.to)}),
    callers as (
      select p.id, p.display_name as name,
             row_number() over (order by r.starts_at, lower(p.display_name), p.id) as lane_no,
             (count(*) over ())::int as lanes
        from r join principals p on p.id = r.assignee_id where r.place_no = 1)
    select r.*, c.name as caller_name, c.lanes
      from callers c
      join r on r.assignee_id = c.id
     where c.lane_no <= ${HOME_TEAM_LANES_MAX} and r.turn_no <= case when r.starts_at <= ${at(now)} then 1 else ${HOME_TEAM_NEXT_MAX} end
     order by c.lane_no, r.starts_at, r.id`)) as unknown as (CallbackMark & {
    assignee_id: string;
    caller_name: string;
    lane_total: number;
    lane_late: number;
    lanes: number;
  })[];
  const words = await leadWords(ctx, [...new Set(rows.map((r) => r.opportunity_id))]);
  const callers = [...new Set(rows.map((r) => r.assignee_id))];
  return HomeTeamCallbacksDto.parse({
    entityId,
    lanes: callers.map((id) => {
      const own = rows.filter((r) => r.assignee_id === id);
      const marks = own.map((r): HomeMarkDto => ({
        ...MARK,
        id: r.id,
        opens: r.opportunity_id,
        startsAt: isoOf(r.starts_at),
        tone: callbackTone(r, now),
        name: words.get(r.opportunity_id)?.name ?? null,
        place: words.get(r.opportunity_id)?.place ?? null,
        accountId: words.get(r.opportunity_id)?.account_id ?? null,
      }));
      const [first] = own;
      const caller = { id, name: first?.caller_name ?? '' };
      const late = first?.lane_late ?? 0;
      return lane('callbacks', entityId, marks, first?.lane_total ?? 0, caller, late);
    }),
    moreLanes: (rows[0]?.lanes ?? 0) - callers.length,
  });
}

/**
 * The chats waiting for a reply that the person may answer (`messaging.send`): the messages
 * list's own condition (`listChatsAcross` of those that wait), so both hold the same chats.
 */
const chatsWaitingSql = (entityId: number): SQL => sql`
  select t.id, coalesce(t.last_inbound_at, t.created_at) as at
    from whatsapp_threads t
   where t.needs_reply and t.entity_id = ${entityId}
     and app.whatsapp_send_scope_ok(t.entity_id, t.account_id, t.opportunity_id)`;

export async function homeChatsWaiting(
  ctx: HomeCtx,
  rawInput: unknown = {},
): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.chats_waiting');
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'messaging.send', 'own');
  const set = await readSet(ctx, chatsWaitingSql(entityId), page);
  const words = await byId<{ id: string; name: string | null }>(
    ctx,
    set.rows.map((r) => r.id),
    (list) => sql`
      select t.id, a.name from whatsapp_threads t left join accounts a on a.id = t.account_id
       where t.id = any(${list})`,
  );
  return waiting('chats_waiting', entityId, set, (r) => ({ name: words.get(r.id)?.name ?? null }));
}

/**
 * The open leads whose first call is late: past their pipeline's first-contact limit with no call
 * at all, the rule of the response-time figure (`responseTimeSql`), by when each came in.
 */
const lateFirstCallsSql = (entityId: number, now: Date): SQL => sql`
  select o.id, o.created_at as at, o.owner_id
    from opportunities o
    join pipelines pl on pl.id = o.pipeline_id
   where o.entity_id = ${entityId} and o.state = 'open' and o.archived_at is null
     and o.created_at + make_interval(mins => pl.first_contact_sla_minutes) <= ${at(now)}
     and not exists (select 1 from calls c where c.opportunity_id = o.id)`;

/** Whether any pipeline the company uses sets a first-contact limit. */
export async function firstCallLimitSet(ctx: HomeCtx, entityId: number): Promise<boolean> {
  const [row] = (await ctx.tx.execute(sql`
    select exists (select 1 from pipelines p
                    where p.first_contact_sla_minutes is not null and p.archived_at is null
                      and (p.entity_id is null or p.entity_id = ${entityId})) as limit_set`)) as unknown as {
    limit_set: boolean;
  }[];
  return row?.limit_set ?? false;
}

/** The late first calls the reader covers and who holds them (`crm.lead.read`, team). */
export async function homeLateFirstCalls(
  ctx: HomeCtx,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<HomeFirstCallsDto> {
  const page = waitingPage(rawInput, 'home.first_calls_late');
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'crm.lead.read', 'team');
  const set = await readSet<
    { id: string; at: Date | string },
    { owner_id: string | null; n: number; at: string }[]
  >(
    ctx,
    lateFirstCallsSql(entityId, now),
    page,
    sql`select coalesce(jsonb_agg(to_jsonb(g) order by g.n desc, g.at, g.owner_id), '[]'::jsonb)
          from (select owner_id, count(*)::int as n, min(at) as at from s group by owner_id) g`,
  );
  const words = await leadRows(ctx, set.rows);
  const people = await peopleById(
    ctx,
    set.also.map((g) => g.owner_id),
  );
  return HomeFirstCallsDto.parse({
    ...waitingParts('first_calls_late', entityId, set, words, {
      limitSet: await firstCallLimitSet(ctx, entityId),
    }),
    people: set.also.map((g) => ({
      person: people.get(g.owner_id ?? '') ?? null,
      count: g.n,
      at: isoOf(g.at),
    })),
  });
}

/**
 * The late calls of a team (`calls.log`, team), one a lead: a callback whose time has passed,
 * whatever stage its lead is at, by when the earliest was due; and a lead of theirs with no call at
 * all past the first-call limit (`lateFirstCallsSql`), by when it came in. The person is who has
 * the callback, or who owns the lead; a lead nobody owns is `leads_without_owner`.
 */
const teamCallsLateSql = (entityId: number, now: Date, personId?: string): SQL => sql`
  select * from (
    select distinct on (c.id) c.id, c.at, c.person_id, c.first from (
      select t.opportunity_id as id, t.due_at as at, t.assignee_id as person_id, false as first
        from tasks t
        join opportunities o on o.id = t.opportunity_id and o.archived_at is null
       where t.entity_id = ${entityId} and t.kind = 'callback' and t.state = 'open'
         and t.due_at <= ${at(now)}
      union all
      select f.id, f.at, f.owner_id, true from (${lateFirstCallsSql(entityId, now)}) f
       where f.owner_id is not null) c
     order by c.id, c.first, c.at, c.person_id) l
   where ${personId === undefined ? sql`true` : sql`l.person_id = ${personId}::uuid`}`;

/** The team's late calls and who has them, or one person's (`personId`): one set for both. */
export async function homeTeamCallsLate(
  ctx: HomeCtx,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<HomeTeamCallsDto> {
  const { personId, ...rest } = parseQueryInput(
    HomeTeamCallsInput,
    rawInput,
    'home.team_calls_late',
  );
  const page = waitingPage(rest, 'home.team_calls_late');
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'calls.log', 'team');
  const set = await readSet<
    { id: string; at: Date | string; person_id: string; first: boolean },
    { person_id: string; n: number; first: number; at: string }[]
  >(
    ctx,
    teamCallsLateSql(entityId, now, personId),
    page,
    sql`select coalesce(jsonb_agg(to_jsonb(g) order by g.n desc, g.at, g.person_id), '[]'::jsonb)
          from (select person_id, count(*)::int as n, (count(*) filter (where first))::int as first,
                       min(at) as at from s group by person_id) g`,
  );
  const words = await leadWords(
    ctx,
    set.rows.map((r) => r.id),
  );
  const people = await peopleById(
    ctx,
    set.also.map((g) => g.person_id),
  );
  const named = (id: string) => people.get(id) ?? { id, name: '' };
  return HomeTeamCallsDto.parse({
    ...waitingParts(
      'team_calls_late',
      entityId,
      set,
      (r) => ({
        name: words.get(r.id)?.name ?? null,
        place: words.get(r.id)?.place ?? null,
        accountId: words.get(r.id)?.account_id ?? null,
        person: named(r.person_id),
        reason: r.first ? 'first_call' : 'callback',
      }),
      { limitSet: await firstCallLimitSet(ctx, entityId) },
    ),
    people: set.also.map((g) => ({
      person: named(g.person_id),
      count: g.n,
      first: g.first,
      at: isoOf(g.at),
    })),
  });
}

/** The open leads nobody owns (`UNASSIGNED_LEAD`, the morning check's rule), by when each came in. */
const leadsWithoutOwnerSql = (entityId: number): SQL => sql`
  select o.id, o.created_at as at from opportunities o
   where o.entity_id = ${entityId} and ${UNASSIGNED_LEAD}`;

export async function homeLeadsWithoutOwner(
  ctx: HomeCtx,
  rawInput: unknown = {},
): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.leads_without_owner');
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'crm.lead.read', 'team');
  const set = await readSet(ctx, leadsWithoutOwnerSql(entityId), page);
  return waiting('leads_without_owner', entityId, set, await leadRows(ctx, set.rows));
}
