import {
  DomainError,
  hasGrant,
  LEAD_PAGE_QUOTES,
  LeadPageDto,
  LoadLeadPageInput,
  OpportunityLostReasonSchema,
  OpportunityNurtureReasonSchema,
  OpportunityStateSchema,
  type ActivityType,
  type LeadLastContactDto,
  type LeadQuoteReadinessDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { checkPermission, isAgent } from '../../command/run-command';
import { opportunityRecord, type OpportunityRow } from '../../commands/crm/opportunity-shared';
import { leadWaitsFor } from '../../crm/lead-waits';
import { stageLine, type StageStep } from '../../crm/stage-line';
import { unansweredAttempts } from '../../telecom/call-schedule';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { parseQueryInput } from '../parse-input';
import { shownQuoteState } from '../sales/quote-dto';
import { quoteReadinessOf } from '../sales/quote-readiness';
import { heldOrdersOf, sizeGapsOf } from './converting-board';
import { listTimeline } from './customers';
import {
  callsOf,
  callTasksOf,
  coversLead,
  exitChecksOf,
  leadCustomer,
  leadFor,
  leadMissing,
  leadOutcomes,
  pipelineOf,
  stageOf,
  stagesOf,
  type LeadCalls,
} from './lead-parts';
import { sizesOf } from './list-board-leads';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const DAY_MS = 86_400_000;
/** The recent timeline rows the page shows beside the lead. */
const RECENT_ACTIVITY = 8;
/**
 * What passed between the customer and us. One call also writes tasks and a stage, which would
 * push the calls before it out of the few rows; those stand in the customer's whole timeline.
 */
const CONTACT_ACTIVITY: readonly ActivityType[] = [
  'lead_created',
  'enquiry_repeated',
  'call_logged',
  'note',
];

/**
 * A lead's own page (`/leads/[entityId]/[opportunityId]`), for everyone who may see leads
 * (`crm.lead.read`): the lead and its customer, the stages it went through with their days, the
 * one thing it waits for, its size, quotes and held order, the next call and the last contact. It
 * says what the reader may do on it (`can`), and holds the outcomes of a call only for a reader who
 * logs calls; Accounts and the Project Manager read the same page with nothing to press.
 *
 * A lead of another company, an archived one and one outside the reader's scope are all the same
 * `lead_missing`, so the answer never tells that a lead is there. The request is the one of
 * `customerScope()`, as for a customer's page, so that a team lead of several companies reads the
 * lead with the team they lead in its company. The phone shows only its last four
 * digits: `dialNumber` shows it in full, under `calls.log`. For people, as the workspaces are.
 */
export async function loadLeadPage(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<LeadPageDto> {
  const input = parseQueryInput(LoadLeadPageInput, rawInput, 'crm.lead.page');
  if (isAgent(ctx.principal)) {
    throw new DomainError('forbidden', 'a lead’s page is for people, not agents');
  }
  checkPermission(ctx.principal, 'crm.lead.read', 'own');
  if (!ctx.entityIds.includes(input.entityId)) throw leadMissing(input.opportunityId);
  const lead = await leadFor(ctx, input.entityId, input.opportunityId);
  const state = OpportunityStateSchema.parse(lead.state);
  const open = state === 'open';

  // One transaction answers one statement at a time, so these run in turn.
  const pipeline = await pipelineOf(ctx, lead);
  const stages = await stagesOf(ctx, lead.pipelineId);
  const customer = await leadCustomer(ctx, lead);
  const record = await opportunityRecord(ctx, lead);
  const names = await namesOf(ctx, lead);
  const history = await historyOf(ctx, lead.id);
  const calls = await callsOf(ctx, lead.id);
  const tasks = await callTasksOf(ctx, lead, now);
  const chats = await chatsOf(ctx, lead);
  const { gaps, sized } = await sizeGapsOf(ctx, [{ id: lead.id, segment: pipeline.segment }]);
  const size = (await sizesOf(ctx, [lead.id])).get(lead.id) ?? null;
  const sizes = await sizeCountOf(ctx, lead.id);
  const quotes = await quotesOf(ctx, lead.id, now);
  const heldOrder = (await heldOrdersOf(ctx, [lead.id])).get(lead.id) ?? null;
  const timeline = await listTimeline(
    ctx,
    { entityId: lead.entityId, opportunityId: lead.id, limit: RECENT_ACTIVITY },
    CONTACT_ACTIVITY,
  );

  const mayQuote = coversLead(ctx, 'sales.quote.create', lead);
  const readiness = mayQuote ? await readinessOf(ctx, lead.id, now) : null;
  const logs = coversLead(ctx, 'calls.log', lead) && (open || state === 'nurture');
  const writes = coversLead(ctx, 'crm.lead.write', lead);
  const stage = stageOf(stages, lead);
  const qualified = stages.find((s) => s.key === 'qualified' && !s.archived);
  const sizeGap = gaps.get(lead.id) ?? null;

  return LeadPageDto.parse({
    opportunityId: lead.id,
    entityId: lead.entityId,
    accountId: lead.accountId,
    state,
    customerName: customer.name,
    contactName: customer.contactName,
    language: customer.language,
    village: customer.village,
    district: customer.district,
    phoneLast4: customer.phoneLast4,
    consentWithdrawn: customer.consentWithdrawn,
    segment: pipeline.segment,
    pipelineName: pipeline.name,
    stageId: stage.id,
    stageName: stage.name,
    score: lead.score,
    createdAt: lead.createdAt.toISOString(),
    source: names.source,
    owner:
      lead.ownerId === null
        ? null
        : {
            id: lead.ownerId,
            name: names.owner,
            isReader: lead.ownerId === ctx.principal.id,
          },
    stages: stageLine({ ...lead, state }, stages, history.steps),
    waitsFor: leadWaitsFor(
      {
        state,
        hasOwner: lead.ownerId !== null,
        createdAt: lead.createdAt,
        firstContactMinutes: pipeline.firstContactMinutes,
        everCalled: calls.count > 0,
        needsQuote: qualified !== undefined && stage.position >= qualified.position,
        nextCall: tasks.next,
        sizeGap,
        quote: quotes[0] ?? null,
        quoteReady: readiness?.state === 'ready',
        heldOrder,
      },
      now,
    ),
    lostReason: state === 'lost' ? history.lostReason : null,
    nurtureReason: state === 'nurture' ? history.nurtureReason : null,
    reopenUntil: writes && state === 'lost' ? reopenUntil(lead, now) : null,
    sizing: size !== null ? 'current' : sized.has(lead.id) ? 'stale' : 'none',
    size,
    sizeGap,
    quotes,
    readiness,
    heldOrder,
    sold: record.hasAcceptedQuoteOrConfirmedOrder,
    nextCall: tasks.next,
    lastContact: lastContact(calls, chats.lastInboundAt),
    counts: { sizes, calls: calls.count, chats: chats.count },
    exitChecks: exitChecksOf(record),
    dispositions: logs
      ? await leadOutcomes(
          ctx,
          lead,
          { segment: pipeline.segment, stages, calls, nextFollowUpAt: tasks.nextFollowUpAt },
          now,
        )
      : [],
    attempts: unansweredAttempts(calls.last ?? undefined, lead.stateChangedAt),
    maxAttempts: WORKSHOP_DEFAULTS.calling.attemptDays.length,
    recentActivity: timeline.items,
    can: {
      log: logs,
      write: writes,
      assign: (open || state === 'nurture') && coversLead(ctx, 'crm.lead.assign', lead),
      quote: open && mayQuote,
      message: chats.mayAnswer,
    },
  });
}

/** The names of the lead's owner and of its source. */
async function namesOf(
  ctx: Ctx,
  lead: Pick<OpportunityRow, 'ownerId' | 'sourceId'>,
): Promise<{ owner: string | null; source: string | null }> {
  const [row] = (await ctx.tx.execute(sql`
    select (select p.display_name from principals p where p.id = ${lead.ownerId}::uuid) as owner,
           (select s.name from lead_sources s where s.id = ${lead.sourceId}::uuid) as source`)) as unknown as {
    owner: string | null;
    source: string | null;
  }[];
  return row ?? { owner: null, source: null };
}

const STEP_TYPES = ['stage_moved', 'reopened', 'won', 'lost'] as const;

interface LeadHistory {
  steps: StageStep[];
  lostReason: string | null;
  nurtureReason: string | null;
}

/** The lead's way through its stages, oldest step first, from its timeline. */
async function historyOf(ctx: Ctx, leadId: string): Promise<LeadHistory> {
  const a = schema.activities;
  const rows = await ctx.tx
    .select({ type: a.type, at: a.createdAt, payload: a.payloadJson })
    .from(a)
    .where(and(eq(a.opportunityId, leadId), inArray(a.type, [...STEP_TYPES, 'nurtured'])))
    .orderBy(asc(a.createdAt), asc(a.id));
  const text = (payload: unknown, key: string): string | null => {
    const value = (payload as Record<string, unknown>)[key];
    return typeof value === 'string' ? value : null;
  };
  const reason = (type: string) => {
    const last = rows.filter((r) => r.type === type).at(-1);
    return last === undefined ? null : text(last.payload, 'reasonCode');
  };
  return {
    steps: rows.flatMap((r) => {
      const type = STEP_TYPES.find((t) => t === r.type);
      return type === undefined
        ? []
        : [
            {
              type,
              at: r.at,
              stageId: text(r.payload, type === 'stage_moved' ? 'toStageId' : 'stageId'),
              fromStageId: text(r.payload, 'fromStageId'),
            },
          ];
    }),
    lostReason: OpportunityLostReasonSchema.nullable().catch(null).parse(reason('lost')),
    nurtureReason: OpportunityNurtureReasonSchema.nullable().catch(null).parse(reason('nurtured')),
  };
}

/** The customer's chats in the lead's company, as the tab lists them (`listAccountThreads`). */
async function chatsOf(
  ctx: Ctx,
  lead: Pick<OpportunityRow, 'accountId' | 'entityId'>,
): Promise<{ count: number; lastInboundAt: Date | null; mayAnswer: boolean }> {
  const t = schema.whatsappThreads;
  const [row] = await ctx.tx
    .select({
      count: sql<number>`count(*)::int`,
      lastInboundAt: sql<Date | null>`max(${t.lastInboundAt})`.mapWith(t.lastInboundAt),
      mayAnswer: sql<boolean>`coalesce(bool_or(app.whatsapp_send_scope_ok(
        ${t.entityId}, ${t.accountId}, ${t.opportunityId})), false)`,
    })
    .from(t)
    .where(and(eq(t.accountId, lead.accountId), eq(t.entityId, lead.entityId)));
  return row ?? { count: 0, lastInboundAt: null, mayAnswer: false };
}

/** How many sizes people recorded on the lead (SECURITY §3.3). */
async function sizeCountOf(ctx: Ctx, leadId: string): Promise<number> {
  const s = schema.sizings;
  const p = schema.principals;
  const [row] = await ctx.tx
    .select({ n: sql<number>`count(*)::int` })
    .from(s)
    .innerJoin(p, and(eq(p.id, s.createdBy), eq(p.kind, 'user')))
    .where(eq(s.opportunityId, leadId));
  return row?.n ?? 0;
}

/** The lead's quotes, a draft or a sent one first and then the newest, as a person sees their state. */
async function quotesOf(ctx: Ctx, leadId: string, now: Date): Promise<LeadPageDto['quotes']> {
  const q = schema.quotes;
  const rows = await ctx.tx
    .select({
      id: q.id,
      quoteNo: q.quoteNo,
      state: q.state,
      validUntil: q.validUntil,
      grandTotal: q.grandTotal,
    })
    .from(q)
    .where(eq(q.opportunityId, leadId))
    .orderBy(
      sql`(${q.state} in ('draft', 'sent')) desc`,
      sql`${q.createdAt} desc`,
      sql`${q.id} desc`,
    )
    .limit(LEAD_PAGE_QUOTES);
  return rows.map((r) => ({
    ...r,
    state: shownQuoteState(r.state, r.validUntil, now),
    validUntil: r.validUntil.toISOString(),
  }));
}

/** Whether a quote can be made now; null for a reader without the price lists the answer rests on. */
async function readinessOf(
  ctx: Ctx,
  leadId: string,
  now: Date,
): Promise<LeadQuoteReadinessDto | null> {
  if (!hasGrant(ctx.principal.permissions, 'pricing.read', 'entity')) return null;
  const answer = (await quoteReadinessOf(ctx, { leadIds: [leadId] }, now)).get(leadId);
  if (answer === undefined) return null;
  return { state: answer.state, gaps: answer.state === 'missing' ? [...answer.gaps] : [] };
}

/** The last moment the lost lead can be opened again (the reopen's own window), if it still can. */
function reopenUntil(lead: Pick<OpportunityRow, 'stateChangedAt'>, now: Date): string | null {
  const until =
    lead.stateChangedAt.getTime() + WORKSHOP_DEFAULTS.opportunity.reopenWindowDays * DAY_MS;
  return now.getTime() <= until ? new Date(until).toISOString() : null;
}

function lastContact(calls: LeadCalls, message: Date | null): LeadLastContactDto | null {
  const { last } = calls;
  if (last !== null && (message === null || last.startedAt.getTime() >= message.getTime())) {
    return {
      kind: 'call',
      at: last.startedAt.toISOString(),
      outcome: last.outcome,
      callerName: last.callerName,
    };
  }
  return message === null ? null : { kind: 'message', at: message.toISOString() };
}
