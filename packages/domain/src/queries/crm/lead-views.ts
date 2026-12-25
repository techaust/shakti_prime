import {
  CLOSED_LEADS_COUNTED,
  CountLeadViewsInput,
  DomainError,
  hasGrant,
  LeadViewCountsDto,
  OWN_LEAD_VIEWS,
  TEAM_LEAD_VIEWS,
  type LeadView,
  type Principal,
  type Segment,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import { checkPermission, checkPerson } from '../../command/run-command';
import { istDayStart } from '../../numbering/financial-year';
import { readAcrossCompanies, type CompanyRead } from '../across-companies';
import { useNameSimilarity } from '../name-match';
import { parseQueryInput } from '../parse-input';
import { LEAD_CAMPAIGN_SQL } from '../reports/lead-figures';
import { matchesBySimilarity, phoneDigits, reversedDigits } from '../search-text';
import { scopeFilter } from './list-leads';

/*
 * What each view of the leads list holds (vs-customers points 9 and 10). The list, its counts and
 * the board take their leads from here, so a figure is what its view then lists. Row security
 * decides which leads the reader sees; `scopeFilter` only lets the owner and team indexes serve a
 * narrower reader (AUDIT M33).
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const o = schema.opportunities;
const DAY_MS = 86_400_000;
/** The most leads `app.lead_search_ids()` answers. */
const SEARCH_CAP = 200;

export interface LeadFilters {
  entityId?: number | undefined;
  ownerId?: string | undefined;
  stageKey?: string | undefined;
  segment?: Segment | undefined;
  sourceId?: string | undefined;
  campaign?: string | undefined;
  q?: string | undefined;
}

/** The leads the reader asks among, whatever the view, and whether the search was cut. */
export interface LeadScope {
  where: SQL;
  searchCapped: boolean;
}

/** The views a reader is offered: a team's, or those of a person who sees their own leads alone. */
export function leadViewsOf(principal: Principal): readonly LeadView[] {
  const reaches = (scope: 'team' | 'entity') =>
    hasGrant(principal.permissions, 'crm.lead.read', scope);
  return reaches('team') || reaches('entity') ? TEAM_LEAD_VIEWS : OWN_LEAD_VIEWS;
}

/** The leads of the request's companies under these filters; checks who asks, and where. */
export async function leadScope(ctx: Ctx, filters: LeadFilters): Promise<LeadScope> {
  checkPerson(ctx.principal, 'the leads list');
  checkPermission(ctx.principal, 'crm.lead.read', 'own');
  const { entityId } = filters;
  if (entityId !== undefined && !ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
  const { where, searchCapped } = await leadsAmong(ctx, filters);
  const among = and(
    isNull(o.archivedAt),
    inArray(o.entityId, entityId === undefined ? [...ctx.entityIds] : [entityId]),
    scopeFilter(ctx),
    where,
  );
  // `and()` is empty only without conditions, and there are always two.
  return { where: among ?? sql`true`, searchCapped };
}

/**
 * The filters alone as one condition, undefined without any, for a read that has its companies
 * and its reader's scope already (the board). It checks nothing.
 */
export async function leadsAmong(
  ctx: Ctx,
  filters: Omit<LeadFilters, 'entityId'>,
): Promise<{ where: SQL | undefined; searchCapped: boolean }> {
  const found = filters.q === undefined ? undefined : await searchedLeads(ctx, filters.q);
  return {
    where: and(
      ...conditions(filters),
      found === undefined ? undefined : sql`${o.id} = any(${`{${found.join(',')}}`}::uuid[])`,
    ),
    searchCapped: (found?.length ?? 0) >= SEARCH_CAP,
  };
}

function conditions(f: LeadFilters): (SQL | undefined)[] {
  // Read once as an array, so the stage and pipeline indexes can serve them.
  return [
    f.ownerId === undefined ? undefined : eq(o.ownerId, f.ownerId),
    f.stageKey === undefined
      ? undefined
      : sql`${o.stageId} = any(array(select ps.id from pipeline_stages ps where ps.key = ${f.stageKey}))`,
    f.segment === undefined
      ? undefined
      : sql`${o.pipelineId} = any(array(select pl.id from pipelines pl where pl.segment = ${f.segment}))`,
    f.sourceId === undefined ? undefined : eq(o.sourceId, f.sourceId),
    f.campaign === undefined ? undefined : sql`${campaignOf()} = ${f.campaign}`,
  ];
}

/** The lead's campaign as the reports name it (`LEAD_CAMPAIGN_SQL` reads a lead called `o`). */
const campaignOf = () =>
  sql`(select ${LEAD_CAMPAIGN_SQL}
         from (select ${o.anonymisedAt} as anonymised_at, ${o.campaignJson} as campaign_json) o)`;

/** The leads a typed text finds, as the search of leads does (`leadSearchQuery()`). */
async function searchedLeads(ctx: Ctx, q: string): Promise<string[]> {
  const digits = phoneDigits(q);
  const bySpelling = matchesBySimilarity(q);
  if (bySpelling) await useNameSimilarity(ctx.tx);
  const reversed = digits === undefined ? null : reversedDigits(digits);
  const rows = (await ctx.tx.execute(
    sql`select x.id from app.lead_search_ids(${q}::text, ${bySpelling}::boolean,
                              ${reversed}::text, ${SEARCH_CAP}::integer) as x(id)`,
  )) as unknown as { id: string }[];
  return rows.map((r) => r.id);
}

/** What every branch of a view selects: the lead, what it is sorted by, and since when it waits. */
const columns = (since: SQL) =>
  sql`${o.id} as id, ${o.updatedAt} as updated_at, ${o.score} as score, ${since} as since`;

/**
 * The leads of a view as a set of `(id, updated_at, score, since)`, each lead once. `since` is what
 * `attention` and `to_call` are ordered by: the time of the call that is due, else when the enquiry
 * came. The other views are one plain read of the leads, so their indexes serve the order.
 */
export function leadViewSql(ctx: Ctx, view: LeadView, scope: LeadScope, now: Date): SQL {
  const { where } = scope;
  const enquiry = sql`${o.createdAt}`;
  const me = ctx.principal.id;
  switch (view) {
    case 'unowned':
      return sql`select ${columns(enquiry)} from opportunities
                  where ${where} and ${o.state} = 'open' and ${o.ownerId} is null`;
    case 'open':
      return sql`select ${columns(enquiry)} from opportunities
                  where ${where} and ${o.state} = 'open'`;
    case 'later':
      return sql`select ${columns(enquiry)} from opportunities
                  where ${where} and ${o.state} = 'nurture'`;
    case 'closed':
      return sql`select ${columns(enquiry)} from opportunities
                  where ${where} and ${o.state} in ('won', 'lost')`;
    case 'attention':
      return sql`
        with called as materialized (
          ${callsBefore(where, now, sql`(t.assignee_id = ${me}::uuid or t.assignee_id = ${o.ownerId})`)})
        select * from called
        union all
        select ${columns(enquiry)} from opportunities
         where ${where} and ${o.state} = 'open' and ${o.ownerId} is null
           and ${o.id} not in (select c.id from called c)
        union all
        select ${columns(enquiry)} from opportunities
          join pipelines pl on pl.id = ${o.pipelineId}
         where ${where} and ${o.state} = 'open' and ${o.ownerId} is not null
           and ${o.pipelineId} = any(array(
                 select l.id from pipelines l where l.first_contact_sla_minutes is not null))
           and ${o.createdAt} + make_interval(mins => pl.first_contact_sla_minutes)
                 <= ${now.toISOString()}::timestamptz
           and ${o.stageId} = any(${beforeQualified()})
           and not exists (select 1 from calls c where c.opportunity_id = ${o.id})
           and not exists (
             select 1 from tasks t
              where t.opportunity_id = ${o.id} and t.state = 'open' and t.kind = 'callback'
                and (t.assignee_id = ${me}::uuid or t.assignee_id = ${o.ownerId}))`;
    case 'to_call': {
      const mine = sql`${where} and ${o.ownerId} = ${me}::uuid`;
      const dayEnd = new Date(istDayStart(now).getTime() + DAY_MS - 1);
      return sql`
        ${callsBefore(mine, dayEnd, sql`t.assignee_id = ${me}::uuid`)}
        union all
        select ${columns(enquiry)} from opportunities
         where ${mine} and ${o.state} = 'open' and ${o.stageId} = any(${beforeQualified()})
           and not exists (
             select 1 from tasks t
              where t.opportunity_id = ${o.id} and t.entity_id = ${o.entityId} and t.state = 'open'
                and t.kind = 'callback' and t.assignee_id = ${me}::uuid)`;
    }
  }
}

/**
 * The leads with an open call at `until` or before, which is a nurture call only while the lead is
 * in Follow up later (as the queue and a lead's page read it), since the earliest of them. It starts
 * from the calls (`tasks_open_calls_due_idx`), which are few beside the leads.
 */
function callsBefore(where: SQL, until: Date, assignee: SQL): SQL {
  return sql`
    select ${columns(sql`min(t.due_at)`)}
      from tasks t
      join opportunities on ${o.id} = t.opportunity_id and ${o.entityId} = t.entity_id
     where t.state = 'open' and t.kind in ('callback', 'nurture')
       and t.due_at <= ${until.toISOString()}::timestamptz and ${assignee}
       and ${where} and ${o.state} in ('open', 'nurture')
       and (t.kind = 'callback' or ${o.state} = 'nurture')
     group by ${o.id}`;
}

/**
 * The stages before their pipeline's live Qualified stage, where a lead waits for its first calls:
 * every open stage of a pipeline that has none. An array, read once.
 */
export const beforeQualified = () => sql`array(
  select ps.id from pipeline_stages ps
    left join pipeline_stages f
      on f.pipeline_id = ps.pipeline_id and f.key = 'qualified' and f.archived_at is null
   where ps.kind = 'open' and ps.position < coalesce(f.position, 2147483647))`;

/**
 * The views offered to the reader with how many leads each holds under the filters, a team
 * reader's company by company (`readAcrossCompanies()`). Closed leads are counted to
 * `CLOSED_LEADS_COUNTED`, since nothing bounds them.
 */
export async function countLeadViewsAcross(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<LeadViewCountsDto> {
  const input = parseQueryInput(CountLeadViewsInput, rawInput, 'crm.lead.views');
  const views = leadViewsOf(principal);
  const parts = await readAcrossCompanies(
    principal,
    ['crm.lead.read'],
    input.entityId,
    read,
    async (ctx) => {
      const query = leadViewCountsQuery(ctx, views, await leadScope(ctx, input), now);
      const [row] = (await ctx.tx.execute(query)) as unknown as Record<LeadView, number>[];
      return row;
    },
  );
  return LeadViewCountsDto.parse(
    views.map((view) => {
      const count = parts.reduce((sum, row) => sum + (row?.[view] ?? 0), 0);
      return view === 'closed'
        ? { view, count: Math.min(count, CLOSED_LEADS_COUNTED), more: count > CLOSED_LEADS_COUNTED }
        : { view, count, more: false };
    }),
  );
}

/**
 * The statement `countLeadViewsAcross` runs in one request context, so its plan can be read. The views
 * that are a plain condition are counted in one pass over the open and followed-up leads.
 */
export function leadViewCountsQuery(
  ctx: Ctx,
  views: readonly LeadView[],
  scope: LeadScope,
  now: Date,
): SQL {
  const waiting = views.includes('attention') ? 'attention' : 'to_call';
  return sql`
    select live.unowned, live.open, live.later,
           (select count(*)::int from (${leadViewSql(ctx, waiting, scope, now)}) w)
             as ${sql.identifier(waiting)},
           (select count(*)::int from (${leadViewSql(ctx, 'closed', scope, now)}
                                        limit ${CLOSED_LEADS_COUNTED + 1}) c) as closed
      from (select (count(*) filter (where ${o.state} = 'open' and ${o.ownerId} is null))::int as unowned,
                   (count(*) filter (where ${o.state} = 'open'))::int as open,
                   (count(*) filter (where ${o.state} = 'nurture'))::int as later
              from opportunities
             where ${scope.where} and ${o.state} in ('open', 'nurture')) live`;
}
