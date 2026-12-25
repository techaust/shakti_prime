import {
  CallerPresenceSchema,
  CallLeadDto,
  CallQueueItemDto,
  CallQueuePageDto,
  DialNumberDto,
  DialNumberInput,
  DomainError,
  hasGrant,
  ListCallQueueInput,
  ListTeamQueuesInput,
  LoadCallLeadInput,
  OpportunityStateSchema,
  SegmentSchema,
  TeamQueueDto,
  type CallerPresence,
  type CallLeadDto as CallLead,
  type CallQueuePageDto as CallQueuePage,
  type CallQueueReason,
  type CallQueueView,
  type DialNumberDto as DialNumber,
  type PermissionKey,
  type Principal,
  type TeamQueueDto as TeamQueue,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission, isAgent } from '../../command/run-command';
import { opportunityRecord } from '../../commands/crm/opportunity-shared';
import { istDayStart } from '../../numbering/financial-year';
import { unansweredAttempts } from '../../telecom/call-schedule';
import { withinCallingHours } from '../../telecom/dial-policy';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { readAcrossCompanies, readsTeamsApart, type CompanyRead } from '../across-companies';
import { listTimeline } from '../crm/customers';
import { teamIn } from '../crm/list-lead-assignees';
import {
  callsOf,
  callTasksOf,
  coversLead,
  exitChecksOf,
  leadCustomer,
  leadFor,
  leadOutcomes,
  pipelineOf,
  stageOf,
  stagesOf,
} from '../crm/lead-parts';
import { currentStarts, effectiveTargetsSql } from '../sales/targets';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { callOptOutSql, phoneOnDndSql } from './consent';
import { dialFacts } from './dial-plan';
import { callPurpose } from '../../telecom/call-purpose';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** Postgres's text form of a timestamp, as the cursor carries it. */
const PG_TIME = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/;

const QueueCursor = z
  .object({
    asOf: z.iso.datetime(),
    b: z.number().int().min(0).max(3),
    d: z.string().regex(PG_TIME).nullable(),
    s: z.number().int(),
    c: z.string().regex(PG_TIME),
    id: z.uuid(),
  })
  .strict();

const DAY_MS = 86_400_000;
/** The recent timeline rows the workspace shows of a lead. */
const RECENT_ACTIVITY = 8;
/** The most callers a team view lists. */
const MAX_TEAM_CALLERS = 200;

/** The queue screens are for people; an agent never works a caller's queue. */
function checkCaller(ctx: Ctx): void {
  if (isAgent(ctx.principal)) {
    throw new DomainError('forbidden', 'the calling screens are for people, not agents');
  }
  checkPermission(ctx.principal, 'calls.log', 'own');
}

/** What a queue is read under: the leads in it and the calls made. */
const QUEUE_READ: readonly PermissionKey[] = ['calls.log', 'crm.lead.read'];

/**
 * Refuses a reader who may not see the leads another person works: they need `calls.log` at team
 * scope, and a team reader the request of one company, where their team is. A request for several
 * carries no team (`readsTeamsApart()`), so it would show them none of the person's leads and the
 * screen would say there are none.
 */
export function checkMember(ctx: Pick<Ctx, 'principal' | 'entityIds'>, personId: string): void {
  if (personId === ctx.principal.id) return;
  checkPermission(ctx.principal, 'calls.log', 'team');
  if (readsTeamsApart({ ...ctx.principal, entityIds: [...ctx.entityIds] }, QUEUE_READ)) {
    throw new DomainError('validation_failed', 'a team member’s leads are read in one company', {
      reason: 'member_needs_company',
    });
  }
}

/** The request's companies, narrowed to one when the input names it. */
function companies(ctx: Ctx, entityId: number | undefined): number[] {
  if (entityId === undefined) return [...ctx.entityIds];
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
  return [entityId];
}

/**
 * The leads in callers' queues as of `asOf`, ranked (docs/03-roadmap-appendix/phase1.md §7.2, PRD TEL-01): the
 * owners' open leads in their pipeline's first stages (the open stages before Qualified) and their
 * nurtured leads, each with
 * - `next_call_at`, the owner's earliest open callback on it, or nurture call while it is in
 *   nurture (a nurture call never holds back an open lead);
 * - `bucket`: 0 when that call is due, 1 for a lead never called whose first-contact limit
 *   (`pipelines.first_contact_sla_minutes`) has passed, 2 for any other lead with no call set, and
 *   null for a lead whose next call is later or a nurtured lead with no call due, which stays out
 *   of the queue until then.
 * RLS decides which leads the reader sees; `owners` names whose queues.
 */
function rankedQueue(owners: SQL, entityIds: readonly number[], asOf: Date): SQL {
  const at = asOf.toISOString();
  return sql`
    select q.*,
           case
             when q.next_call_at is not null and q.next_call_at <= ${at}::timestamptz then 0
             when q.next_call_at is not null or q.state = 'nurture' then null
             when q.last_call_at is null and q.sla_minutes is not null
                  and q.created_at + make_interval(mins => q.sla_minutes) <= ${at}::timestamptz then 1
             else 2
           end as bucket
      from (
        select o.id, o.entity_id, o.account_id, o.site_id, o.owner_id, o.score, o.created_at,
               o.state, pl.segment, pl.first_contact_sla_minutes as sla_minutes, ps.name as stage_name,
               nc.next_call_at,
               o.state_changed_at,
               lc.started_at as last_call_at, lc.attempt_no as last_attempt_no,
               lc.next_action as last_next_action
          from opportunities o
          join pipeline_stages ps on ps.id = o.stage_id
          join pipelines pl on pl.id = o.pipeline_id
          -- A pipeline has at most one stage keyed qualified (pipeline_stages_pipeline_key_unique),
          -- so the join keeps one row per lead and is planned once, not once per lead.
          left join pipeline_stages f
            on f.pipeline_id = o.pipeline_id and f.key = 'qualified' and f.archived_at is null
          -- An aggregate in a lateral join runs once per lead; as a column the planner copies it
          -- into every place the bucket and the counts read it.
          left join lateral (
            select min(t.due_at) as next_call_at from tasks t
             where t.opportunity_id = o.id and t.entity_id = o.entity_id
               and t.account_id = o.account_id and t.assignee_id = o.owner_id
               and t.state = 'open'
               and (t.kind = 'callback' or (t.kind = 'nurture' and o.state = 'nurture'))) nc on true
          left join lateral (
            select c.started_at, c.attempt_no, d.next_action
              from calls c join call_dispositions d on d.id = c.disposition_id
             where c.opportunity_id = o.id
             order by c.started_at desc, c.id desc
             limit 1) lc on true
         where ${owners}
           and o.entity_id = any(${`{${entityIds.join(',')}}`}::int[])
           and o.archived_at is null
           and ((o.state = 'open' and ps.kind = 'open'
                 and ps.position < coalesce(f.position, 2147483647))
                or o.state = 'nurture')
      ) q`;
}

/** The lead waits for a call set on it: one that is due, or one of later today (no bucket). */
const isCall = (bucket: number | null): boolean => bucket === 0 || bucket === null;

function reasonOf(bucket: number | null, state: string, lastCallAt: Date | null): CallQueueReason {
  if (isCall(bucket)) return state === 'nurture' ? 'nurture_due' : 'call_due';
  if (bucket === 1) return 'first_call_late';
  return lastCallAt === null ? 'not_called' : 'to_call';
}

interface QueueRow extends Record<string, unknown> {
  id: string;
  entity_id: number;
  account_id: string;
  score: number;
  created_at: Date | string;
  created_text: string;
  state: string;
  segment: string;
  stage_name: string;
  next_call_at: Date | string | null;
  due_text: string | null;
  state_changed_at: Date | string;
  last_call_at: Date | string | null;
  last_attempt_no: number | null;
  last_next_action: string | null;
  bucket: number | null;
}

/** A row of the page beside the size of each view; the lead is null when the page is empty. */
type QueuePageRow = { now_count: number; later_count: number } & (QueueRow | { id: null });

const toDate = (v: Date | string): Date => (v instanceof Date ? v : new Date(v));

/**
 * One page of a caller's queue as SQL, in the queue's order (bucket, the due call's time, score
 * highest first, age, id) after the keyset `after`, with how many leads each view holds: the leads
 * are ranked once, and the page and both counts are taken from that. The view `later` holds the
 * leads kept out of the queue now whose next call falls before the end of the day in India.
 * Exported so the calling spike explains the very statement the queue runs.
 */
export function callQueuePageSql(
  callerId: string,
  entityIds: readonly number[],
  asOf: Date,
  limit: number,
  view: CallQueueView = 'now',
  after?: z.output<typeof QueueCursor>,
): SQL {
  const dayEnd = new Date(istDayStart(asOf).getTime() + DAY_MS).toISOString();
  const later = sql`(r.bucket is null and r.next_call_at < ${dayEnd}::timestamptz)`;
  const inView = view === 'now' ? sql`r.bucket is not null` : later;
  const keyset =
    after === undefined
      ? sql`true`
      : sql`(coalesce(r.bucket, 3), coalesce(r.next_call_at, '-infinity'::timestamptz), -r.score, r.created_at, r.id)
            > (${after.b}, coalesce(${after.d}::text::timestamptz, '-infinity'::timestamptz),
               ${after.s}, ${after.c}::text::timestamptz, ${after.id}::uuid)`;
  return sql`
    with ranked as materialized (
      ${rankedQueue(sql`o.owner_id = ${callerId}::uuid`, entityIds, asOf)}
    )
    select n.now_count, n.later_count, s.*
      from (select (count(*) filter (where r.bucket is not null))::int as now_count,
                   (count(*) filter (where ${later}))::int as later_count
              from ranked r) n
      left join (
        select r.id, r.entity_id, r.account_id, r.score, r.created_at,
               r.created_at::text as created_text, r.state, r.segment, r.stage_name, r.next_call_at,
               r.next_call_at::text as due_text, r.state_changed_at, r.last_call_at,
               r.last_attempt_no, r.last_next_action, r.bucket
          from ranked r
         where ${inView} and ${keyset}
         order by coalesce(r.bucket, 3), coalesce(r.next_call_at, '-infinity'::timestamptz),
                  r.score desc, r.created_at, r.id
         limit ${limit}) s on true
     order by coalesce(s.bucket, 3), coalesce(s.next_call_at, '-infinity'::timestamptz),
              s.score desc, s.created_at, s.id`;
}

/**
 * A caller's queue (`/calling`, PRD TEL-01), a page at a time: due callbacks, retries and nurture
 * calls first (earliest due first), then new leads whose first call is late, then the rest, each
 * by score (highest first) and age (oldest first), keyset on that order. The view `later` lists
 * the leads whose call is set for later today, earliest first, and each page says how many leads
 * both views hold. The page is read as of
 * one moment (`asOf`), which the cursor carries, so a lead does not jump between pages as calls
 * fall due. `callerId` names a member of the caller's team (a team lead's view, `calls.log` at
 * team scope or wider, a team reader in one company: `checkMember()`); RLS still decides which of
 * their leads the reader sees. Only the page's customers are read after: name, village, the main
 * phone's last four digits, whether consent to calls was withdrawn and whether the number is on the
 * do-not-disturb list.
 */
export async function listCallQueue(
  ctx: Ctx,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<CallQueuePage> {
  const input = parseQueryInput(ListCallQueueInput, rawInput, 'calls.queue.list');
  checkCaller(ctx);
  const callerId = input.callerId ?? ctx.principal.id;
  checkMember(ctx, callerId);
  const entityIds = companies(ctx, input.entityId);
  const after = input.cursor === undefined ? undefined : decodeCursor(QueueCursor, input.cursor);
  const asOf = after === undefined ? now : new Date(after.asOf);

  const found = (await ctx.tx.execute(
    callQueuePageSql(callerId, entityIds, asOf, input.limit + 1, input.view, after),
  )) as unknown as QueuePageRow[];
  const counts = { now: found[0]?.now_count ?? 0, later: found[0]?.later_count ?? 0 };
  const rows = found.filter((r): r is QueuePageRow & QueueRow => r.id !== null);

  const page = rows.slice(0, input.limit);
  const details = await customersOf(
    ctx,
    page.map((r) => r.id),
  );
  const last = page.at(-1);
  return CallQueuePageDto.parse({
    items: page.flatMap((r) => {
      const customer = details.get(r.id);
      if (customer === undefined) return [];
      const lastCallAt = r.last_call_at === null ? null : toDate(r.last_call_at);
      return [
        CallQueueItemDto.parse({
          opportunityId: r.id,
          entityId: r.entity_id,
          accountId: r.account_id,
          customerName: customer.name,
          village: customer.village,
          phoneLast4: customer.last4,
          segment: SegmentSchema.parse(r.segment),
          stageName: r.stage_name,
          state: OpportunityStateSchema.parse(r.state),
          score: r.score,
          createdAt: toDate(r.created_at).toISOString(),
          reason: reasonOf(r.bucket, r.state, lastCallAt),
          dueAt:
            isCall(r.bucket) && r.next_call_at !== null
              ? toDate(r.next_call_at).toISOString()
              : null,
          attempts: unansweredAttempts(
            lastCallAt === null || r.last_attempt_no === null || r.last_next_action === null
              ? undefined
              : {
                  attemptNo: r.last_attempt_no,
                  nextAction: r.last_next_action,
                  startedAt: lastCallAt,
                },
            toDate(r.state_changed_at),
          ),
          lastCallAt: lastCallAt?.toISOString() ?? null,
          consentWithdrawn: customer.withdrawn,
          onDnd: customer.onDnd,
        }),
      ];
    }),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor({
            asOf: asOf.toISOString(),
            b: last.bucket ?? 3,
            d: last.due_text,
            s: -last.score,
            c: last.created_text,
            id: last.id,
          })
        : null,
    counts,
    asOf: asOf.toISOString(),
  });
}

/** The customers of a page of leads: name, the site's village, the main phone's last digits. */
async function customersOf(ctx: Ctx, opportunityIds: readonly string[]) {
  const out = new Map<
    string,
    {
      name: string;
      village: string | null;
      last4: string | null;
      withdrawn: boolean;
      onDnd: boolean;
    }
  >();
  if (opportunityIds.length === 0) return out;
  const rows = (await ctx.tx.execute(sql`
    select o.id, a.name, s.village, right(p.e164, 4) as last4,
           ${callOptOutSql(sql`a.id`)} as withdrawn, ${phoneOnDndSql(sql`p.id`)} as on_dnd
      from opportunities o
      join accounts a on a.id = o.account_id
      left join customer_sites s on s.id = o.site_id
      left join account_contacts ac on ac.account_id = a.id and ac.role = 'owner'
      left join contact_phones p on p.contact_id = ac.contact_id and p.is_primary
     where o.id = any(${`{${opportunityIds.join(',')}}`}::uuid[])`)) as unknown as {
    id: string;
    name: string;
    village: string | null;
    last4: string | null;
    withdrawn: boolean;
    on_dnd: boolean;
  }[];
  for (const r of rows) {
    out.set(r.id, {
      name: r.name,
      village: r.village,
      last4: r.last4,
      withdrawn: r.withdrawn,
      onDnd: r.on_dnd,
    });
  }
  return out;
}

/**
 * One lead as the workspace shows it (`/calling`): the customer and their call language (the
 * script variant, ADR 0014), the stage and what its exit rules ask, the outcomes the caller may
 * press (`effectiveDispositions`) with what each does to this lead (`outcomeEffect()`), the
 * unanswered attempts so far, the next call set and the lead's recent timeline. The phone shows
 * only its last four digits; `dialNumber` shows it in full inside calling hours.
 */
export async function loadCallLead(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<CallLead> {
  const input = parseQueryInput(LoadCallLeadInput, rawInput, 'calls.lead.load');
  checkCaller(ctx);
  companies(ctx, input.entityId);
  const lead = await leadFor(ctx, input.entityId, input.opportunityId);

  // One transaction answers one statement at a time, so these run in turn.
  const pipeline = await pipelineOf(ctx, lead);
  const stages = await stagesOf(ctx, lead.pipelineId);
  const customer = await leadCustomer(ctx, lead);
  const record = await opportunityRecord(ctx, lead);
  const calls = await callsOf(ctx, lead.id);
  const tasks = await callTasksOf(ctx, lead, now);
  const timeline = await listTimeline(ctx, {
    entityId: lead.entityId,
    opportunityId: lead.id,
    limit: RECENT_ACTIVITY,
  });

  const state = OpportunityStateSchema.parse(lead.state);
  return CallLeadDto.parse({
    opportunityId: lead.id,
    entityId: lead.entityId,
    accountId: lead.accountId,
    state,
    customerName: customer.name,
    contactName: customer.contactName,
    language: customer.language,
    segment: pipeline.segment,
    pipelineName: pipeline.name,
    stageName: stageOf(stages, lead).name,
    score: lead.score,
    village: customer.village,
    district: customer.district,
    phoneLast4: customer.phoneLast4,
    consentWithdrawn: customer.consentWithdrawn,
    canLog: coversLead(ctx, 'calls.log', lead) && (state === 'open' || state === 'nurture'),
    exitChecks: exitChecksOf(record),
    dispositions: await leadOutcomes(
      ctx,
      lead,
      { segment: pipeline.segment, stages, calls, nextFollowUpAt: tasks.nextFollowUpAt },
      now,
    ),
    attempts: unansweredAttempts(calls.last ?? undefined, lead.stateChangedAt),
    maxAttempts: WORKSHOP_DEFAULTS.calling.attemptDays.length,
    nextCall: tasks.next,
    recentActivity: timeline.items,
  });
}

/**
 * The full number to dial for a lead (the workspace's `D`): the main phone of the customer's owner
 * contact, shown only inside calling hours (`outside_calling_hours`, TRAI 9 AM to 9 PM), never for a
 * number the dial rules refuse on what is recorded (`app.dial_facts()`, design phase2 §5.2): a
 * customer who withdrew consent to calls, or anyone holding the number who did
 * (`call_consent_withdrawn`), and a sales call to a number the platform recorded on the DND list
 * (`recipient_on_dnd`). Only a recorded answer refuses, so calling by hand on production, which has
 * no DND register, is not stopped by a check that cannot be made.
 */
export async function dialNumber(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<DialNumber> {
  const input = parseQueryInput(DialNumberInput, rawInput, 'calls.dial_number');
  checkCaller(ctx);
  companies(ctx, input.entityId);
  const lead = await leadFor(ctx, input.entityId, input.opportunityId);
  if (!withinCallingHours(now)) {
    throw new DomainError('validation_failed', 'numbers are shown in calling hours', {
      reason: 'outside_calling_hours',
    });
  }
  const [row] = (await ctx.tx.execute(sql`
    select p.id, p.e164
      from account_contacts ac
      join contact_phones p on p.contact_id = ac.contact_id and p.is_primary
     where ac.account_id = ${lead.accountId}::uuid and ac.role = 'owner'
     limit 1`)) as unknown as { id: string; e164: string }[];
  if (!row) {
    throw new DomainError('not_found', 'the customer has no main number', {
      reason: 'dial_number_missing',
    });
  }
  const facts = await dialFacts(ctx, {
    entityId: input.entityId,
    opportunityId: input.opportunityId,
    contactPhoneId: row.id,
  });
  if (facts.callConsentWithdrawn) {
    throw new DomainError('conflict', 'the customer withdrew consent to calls', {
      reason: 'call_consent_withdrawn',
    });
  }
  if (callPurpose(facts).purpose === 'promotional' && facts.phoneIsDnd) {
    throw new DomainError('conflict', 'a sales call to a number on the DND list', {
      reason: 'recipient_on_dnd',
    });
  }
  return DialNumberDto.parse({ e164: row.e164, dialledAt: now.toISOString() });
}

/**
 * How many leads wait in each of `ownerIds`' queues as of `asOf`, how many of them are due calls
 * (bucket 0) and late first calls (bucket 1), and since when the oldest of those two waits: from
 * the call's time, or from the end of the first-contact limit. By owner and company. Exported so the calling
 * spike explains the very statement the team view runs.
 */
export function teamQueueCountsSql(
  ownerIds: readonly string[],
  entityIds: readonly number[],
  asOf: Date,
): SQL {
  return sql`
    select r.owner_id, r.entity_id,
           count(*)::int as waiting,
           count(*) filter (where r.bucket = 0)::int as due,
           count(*) filter (where r.bucket = 1)::int as late,
           min(case r.bucket when 0 then r.next_call_at
                             when 1 then r.created_at + make_interval(mins => r.sla_minutes)
               end) as behind_since
      from (${rankedQueue(sql`o.owner_id = any(${`{${ownerIds.join(',')}}`}::uuid[])`, entityIds, asOf)}) r
     where r.bucket is not null
     group by r.owner_id, r.entity_id`;
}

/**
 * The team lead's view (`/calling`, PRD TEL-01): every person of the caller's team who logs calls,
 * in the request's companies, with how many leads wait in their queue, how many of those are due
 * calls and late first calls and since when, how many calls they logged today (IST) of their
 * daily target where one is set, and whether they take new leads now. A company-wide reader
 * (`calls.log` at company scope) sees every caller of the company. Needs `calls.log` at team
 * scope or wider; RLS decides which leads and calls are counted.
 */
export async function listTeamQueues(
  ctx: Ctx,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<TeamQueue[]> {
  const input = parseQueryInput(ListTeamQueuesInput, rawInput, 'calls.team_queues.list');
  const members = await teamMembers(ctx, input);
  if (members.length === 0) return [];
  return teamQueues(members, [
    await queueCounts(ctx, members, companies(ctx, input.entityId), now),
  ]);
}

/**
 * The team lead's view of a whole request: the callers of their teams in one read, as ever, and for
 * a team reader of several companies what waits in the queues counted company by company
 * (`readAcrossCompanies()`), since a request for them all carries no team and would count nothing.
 */
export async function listTeamQueuesAcross(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<TeamQueue[]> {
  const input = parseQueryInput(ListTeamQueuesInput, rawInput, 'calls.team_queues.list');
  if (input.entityId !== undefined) {
    return read({ entityIds: [input.entityId] }, (ctx) => listTeamQueues(ctx, input, now));
  }
  if (!readsTeamsApart(principal, QUEUE_READ)) {
    return read({}, (ctx) => listTeamQueues(ctx, input, now));
  }
  const members = await read({}, (ctx) => teamMembers(ctx, input));
  if (members.length === 0) return [];
  return teamQueues(
    members,
    await readAcrossCompanies(principal, QUEUE_READ, undefined, read, (ctx) =>
      queueCounts(ctx, members, ctx.entityIds, now),
    ),
  );
}

type TeamQueuesInput = z.output<typeof ListTeamQueuesInput>;

/** A caller of a team in one company. */
interface TeamMember {
  id: string;
  name: string;
  entityId: number;
}

/** The callers the caller sees in each company, by name. */
async function teamMembers(ctx: Ctx, input: TeamQueuesInput): Promise<TeamMember[]> {
  checkCaller(ctx);
  checkPermission(ctx.principal, 'calls.log', 'team');
  const entityIds = companies(ctx, input.entityId);
  const wide = hasGrant(ctx.principal.permissions, 'calls.log', 'entity');

  const uer = schema.userEntityRoles;
  const rp = schema.rolePermissions;
  const p = schema.principals;
  const teams = entityIds.flatMap((e) => {
    const team = teamIn(ctx, e);
    return team === undefined ? [] : [{ entityId: e, teamId: team }];
  });
  if (!wide && teams.length === 0) return [];
  const reach = wide
    ? undefined
    : sql`(${uer.entityId}, ${uer.teamId}) in (${sql.join(
        teams.map((t) => sql`(${t.entityId}::smallint, ${t.teamId}::uuid)`),
        sql`, `,
      )})`;
  return ctx.tx
    .selectDistinct({ id: p.id, name: p.displayName, entityId: uer.entityId })
    .from(uer)
    .innerJoin(p, and(eq(p.id, uer.userId), eq(p.kind, 'user'), isNull(p.archivedAt)))
    .innerJoin(rp, and(eq(rp.roleId, uer.roleId), eq(rp.permissionKey, 'calls.log')))
    .where(and(inArray(uer.entityId, entityIds), reach, sql`app.user_is_active(${p.id})`))
    .orderBy(asc(p.displayName), asc(p.id), asc(uer.entityId))
    .limit(MAX_TEAM_CALLERS);
}

/** What waits in the members' queues in some companies, their calls today and whether they are there. */
async function queueCounts(
  ctx: Ctx,
  members: readonly TeamMember[],
  entityIds: readonly number[],
  now: Date,
) {
  const ids = [...new Set(members.map((m) => m.id))];
  const counts = (await ctx.tx.execute(teamQueueCountsSql(ids, entityIds, now))) as unknown as {
    owner_id: string;
    entity_id: number;
    waiting: number;
    due: number;
    late: number;
    behind_since: Date | string | null;
  }[];
  const presences = await presencesOf(ctx, ids, entityIds);
  const targets = await dailyCallTargets(ctx, ids, entityIds, now);
  const today = await ctx.tx
    .select({
      callerId: schema.calls.callerId,
      entityId: schema.calls.entityId,
      n: sql<number>`count(*)::int`,
    })
    .from(schema.calls)
    .where(
      and(
        inArray(schema.calls.callerId, ids),
        inArray(schema.calls.entityId, [...entityIds]),
        sql`${schema.calls.startedAt} >= ${istDayStart(now).toISOString()}::timestamptz`,
      ),
    )
    .groupBy(schema.calls.callerId, schema.calls.entityId);
  return { counts, today, presences, targets };
}

/** The members each with their queue; a caller's queue in a company is counted in that company. */
function teamQueues(
  members: readonly TeamMember[],
  parts: readonly Awaited<ReturnType<typeof queueCounts>>[],
): TeamQueue[] {
  const counts = parts.flatMap((p) => p.counts);
  const today = parts.flatMap((p) => p.today);
  const presences = new Map(parts.flatMap((p) => [...p.presences]));
  const targets = new Map(parts.flatMap((p) => [...p.targets]));
  return members.map((m) => {
    const c = counts.find((x) => x.owner_id === m.id && x.entity_id === m.entityId);
    const n = today.find((x) => x.callerId === m.id && x.entityId === m.entityId);
    const callsToday = n?.n ?? 0;
    return TeamQueueDto.parse({
      callerId: m.id,
      callerName: m.name,
      entityId: m.entityId,
      waiting: c?.waiting ?? 0,
      due: c?.due ?? 0,
      late: c?.late ?? 0,
      behindSince:
        c === undefined || c.behind_since === null ? null : toDate(c.behind_since).toISOString(),
      callsToday,
      dailyTarget: targets.get(personIn(m.id, m.entityId)) ?? null,
      // Nobody recorded it: whoever called today is not away.
      presence: presences.get(personIn(m.id, m.entityId)) ?? (callsToday > 0 ? 'present' : 'away'),
    });
  });
}

const personIn = (userId: string, entityId: number): string => `${userId}:${String(entityId)}`;

/**
 * Who of these people takes new leads now (`caller_profiles.presence`), as the profile policy
 * shows it to whoever gives leads out, as every reader of a team does (`app.user_is_active()` asks
 * for `crm.lead.assign` too). A person with no row has none here, and gets no lead by handover.
 */
async function presencesOf(
  ctx: Ctx,
  userIds: readonly string[],
  entityIds: readonly number[],
): Promise<Map<string, CallerPresence>> {
  const cp = schema.callerProfiles;
  const rows = await ctx.tx
    .select({ userId: cp.userId, entityId: cp.entityId, presence: cp.presence })
    .from(cp)
    .where(and(inArray(cp.userId, [...userIds]), inArray(cp.entityId, [...entityIds])));
  return new Map(
    rows.map((r) => [personIn(r.userId, r.entityId), CallerPresenceSchema.parse(r.presence)]),
  );
}

/** The calls each person is asked for in a day, where a target the reader may see is in force. */
async function dailyCallTargets(
  ctx: Ctx,
  userIds: readonly string[],
  entityIds: readonly number[],
  now: Date,
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (const entityId of entityIds) {
    const rows = (await ctx.tx.execute(
      effectiveTargetsSql(entityId, 'caller', userIds, currentStarts(now)),
    )) as unknown as { subject_id: string; metric: string; period: string; value: string }[];
    for (const r of rows) {
      // A target of 0 is "no target".
      if (r.metric === 'calls' && r.period === 'day' && Number(r.value) > 0) {
        out.set(personIn(r.subject_id, entityId), Number(r.value));
      }
    }
  }
  return out;
}
