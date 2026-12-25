import {
  CONVERTING_BOARD_LIMIT,
  OpportunityStateSchema,
  type ConvertingLeadDto,
  type LeadWaitDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { leadWaitsFor } from '../../crm/lead-waits';
import { atQualified } from '../../sales/ready-to-quote';
import { heldOrdersOf, quotesOf, readyLeads, sizeGapsOf } from './converting-board';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** What the rule reads of a lead besides what is read here. */
interface WaitingLead {
  id: string;
  state: string;
  ownerId: string | null;
  createdAt: Date;
  segment: string;
  stagePosition: number;
  qualifiedPosition: number | null;
  firstContactMinutes: number | null;
}

/**
 * The one thing each of these leads waits for (`leadWaitsFor()`), as the band of its own page says
 * it, for a bounded set: a page of the list, the cards of a board, the leads of a customer. A
 * closed lead waits for nothing and is not asked about.
 */
export async function leadWaits(
  ctx: Ctx,
  all: readonly WaitingLead[],
  now: Date,
): Promise<ReadonlyMap<string, LeadWaitDto | null>> {
  const leads = all.filter((lead) => lead.state === 'open' || lead.state === 'nurture');
  if (leads.length === 0) return new Map();
  const ids = leads.map((lead) => lead.id);
  const qualified = leads.filter((lead) => lead.state === 'open' && atQualified(lead));

  // One transaction answers one statement at a time, so these run in turn.
  const calls = await nextCallsOf(ctx, ids);
  const called = await calledLeads(ctx, ids);
  const { gaps } = await sizeGapsOf(ctx, qualified);
  const quotes = await quotesOf(ctx, ids, now);
  const held = await heldOrdersOf(ctx, ids);
  const toQuote = qualified.flatMap((lead) => (gaps.get(lead.id) === null ? [lead.id] : []));
  const ready = new Set<string>();
  for (let from = 0; from < toQuote.length; from += CONVERTING_BOARD_LIMIT) {
    const some = toQuote.slice(from, from + CONVERTING_BOARD_LIMIT);
    for (const id of await readyLeads(ctx, some, now)) ready.add(id);
  }

  return new Map(
    leads.map((lead) => [
      lead.id,
      leadWaitsFor(
        {
          state: OpportunityStateSchema.parse(lead.state),
          hasOwner: lead.ownerId !== null,
          createdAt: lead.createdAt,
          firstContactMinutes: lead.firstContactMinutes,
          everCalled: called.has(lead.id),
          needsQuote: atQualified(lead),
          nextCall: calls.get(lead.id) ?? null,
          sizeGap: gaps.get(lead.id) ?? null,
          quote: quotes.get(lead.id) ?? null,
          quoteReady: ready.has(lead.id),
          heldOrder: held.get(lead.id) ?? null,
        },
        now,
      ),
    ]),
  );
}

/** What `leadWaits()` asks of these leads, for a caller that has only their ids. */
export async function waitingLeads(ctx: Ctx, ids: readonly string[]): Promise<WaitingLead[]> {
  if (ids.length === 0) return [];
  const o = schema.opportunities;
  const ps = schema.pipelineStages;
  const pl = schema.pipelines;
  const qualified = qualifiedStages(ctx);
  return ctx.tx
    .select({
      id: o.id,
      state: o.state,
      ownerId: o.ownerId,
      createdAt: o.createdAt,
      segment: pl.segment,
      stagePosition: ps.position,
      qualifiedPosition: qualified.position,
      firstContactMinutes: pl.firstContactSlaMinutes,
    })
    .from(o)
    .innerJoin(ps, eq(ps.id, o.stageId))
    .innerJoin(pl, eq(pl.id, o.pipelineId))
    .leftJoin(qualified, eq(qualified.pipelineId, o.pipelineId))
    .where(inArray(o.id, [...ids]));
}

/** Each pipeline's live Qualified stage, at most one, so a join on it keeps one row per lead. */
export function qualifiedStages(ctx: Ctx) {
  const ps = schema.pipelineStages;
  return ctx.tx
    .select({ pipelineId: ps.pipelineId, position: ps.position })
    .from(ps)
    .where(and(eq(ps.key, 'qualified'), isNull(ps.archivedAt)))
    .as('qualified');
}

/**
 * The next open call of each lead, set for its owner or for the reader: a nurture call only while
 * the lead is in Follow up later, as `callTasksOf()` reads one lead's.
 */
async function nextCallsOf(
  ctx: Ctx,
  ids: readonly string[],
): Promise<Map<string, NonNullable<ConvertingLeadDto['nextCall']>>> {
  const rows = (await ctx.tx.execute(sql`
    select distinct on (t.opportunity_id) t.opportunity_id as id, t.kind, t.due_at as "dueAt"
      from tasks t
      join opportunities o on o.id = t.opportunity_id and o.entity_id = t.entity_id
     where t.opportunity_id = any(${`{${ids.join(',')}}`}::uuid[]) and t.state = 'open'
       and (t.kind = 'callback' or (t.kind = 'nurture' and o.state = 'nurture'))
       and (t.assignee_id = o.owner_id or t.assignee_id = ${ctx.principal.id}::uuid)
     order by t.opportunity_id, t.due_at, t.id`)) as unknown as {
    id: string;
    kind: 'callback' | 'nurture';
    dueAt: Date | string;
  }[];
  return new Map(rows.map((r) => [r.id, { kind: r.kind, dueAt: new Date(r.dueAt).toISOString() }]));
}

/**
 * Which of these leads were ever called: one call of each is looked for
 * (`calls_opportunity_started_idx`), since the policies ask about every call that is read.
 */
async function calledLeads(ctx: Ctx, ids: readonly string[]): Promise<Set<string>> {
  const rows = (await ctx.tx.execute(sql`
    select l.id
      from unnest(${`{${ids.join(',')}}`}::uuid[]) as l (id)
      cross join lateral (select 1 from calls c where c.opportunity_id = l.id limit 1) c`)) as unknown as {
    id: string;
  }[];
  return new Set(rows.map((r) => r.id));
}
