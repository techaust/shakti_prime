import {
  ConvertingBoardDto,
  ConvertingBoardInput,
  CONVERTING_BOARD_LIMIT,
  DomainError,
  hasGrant,
  OpportunityStateSchema,
  SegmentSchema,
  type ConvertingLeadDto,
  type ConvertingSizingState,
  type QuoteGap,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { checkPermission, isAgent } from '../../command/run-command';
import { nextBestActions } from '../../crm/next-best-action';
import { atQualified, sizeGap } from '../../sales/ready-to-quote';
import { SIZED_KIND } from '../../sizing/quote-facts';
import { checkMember } from '../calls/call-queue';
import { shownQuoteState } from '../sales/quote-dto';
import { newestSizesQuery, quoteReadinessOf } from '../sales/quote-readiness';
import { parseQueryInput } from '../parse-input';
import { sizesOf, stageMovesOf } from './lead-facts';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * The Lead Converter's board (`/converting`, PRD TEL-03, docs/03-roadmap-appendix/phase1.md §9): the open
 * leads the owner looks after, newest change first, at most `CONVERTING_BOARD_LIMIT`, each with the
 * few facts the next-best-action rules read (`nextBestActions`), and the list those rules make.
 * The owner is the caller, or for a team lead (`calls.log` at team scope or wider) a person of
 * their team, read in one company by a team reader (`checkMember()`); RLS decides which of those
 * leads the reader sees. The leads are found first on `opportunities` alone (its owner index), and
 * the facts of that bounded set are read after: the owner's earliest open callback, the newest
 * sizing and quote, whether a quote can be made now, and an order held for credit.
 * Nothing here reads a supplier rate, an item cost or a margin.
 */
export async function loadConvertingBoard(
  ctx: Ctx,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<ConvertingBoardDto> {
  const input = parseQueryInput(ConvertingBoardInput, rawInput, 'crm.converting.board');
  if (isAgent(ctx.principal)) {
    throw new DomainError('forbidden', 'the converter workspace is for people, not agents');
  }
  checkPermission(ctx.principal, 'calls.log', 'own');
  checkPermission(ctx.principal, 'crm.lead.read', 'own');
  const ownerId = input.ownerId ?? ctx.principal.id;
  checkMember(ctx, ownerId);
  if (input.entityId !== undefined && !ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const entityIds = input.entityId === undefined ? [...ctx.entityIds] : [input.entityId];

  const rows = await convertingLeadsQuery(ctx, ownerId, entityIds);
  const shown = rows.slice(0, CONVERTING_BOARD_LIMIT);
  const ids = shown.map((r) => r.id);

  // One transaction answers one statement at a time, so these run in turn.
  const moves = await stageMovesOf(ctx, ids);
  const sizes = await sizesOf(ctx, ids);
  const { sized, gaps } = await sizeGapsOf(ctx, shown);
  const calls = await callbacksOf(ctx, ids, ownerId);
  const quotes = await quotesOf(ctx, ids, now);
  const held = await heldOrdersOf(ctx, ids);
  const ready = await readyLeads(
    ctx,
    shown.flatMap((r) => (atQualified(r) && gaps.get(r.id) === null ? [r.id] : [])),
    now,
  );

  const leads = shown.map((r): ConvertingLeadDto => {
    const size = sizes.get(r.id) ?? null;
    const sizing: ConvertingSizingState =
      size !== null ? 'current' : sized.has(r.id) ? 'stale' : 'none';
    return {
      opportunityId: r.id,
      entityId: r.entityId,
      accountId: r.accountId,
      customerName: r.customerName,
      village: r.village ?? null,
      segment: SegmentSchema.parse(r.segment),
      pipelineName: r.pipelineName,
      stageId: r.stageId,
      stageKey: r.stageKey,
      stageName: r.stageName,
      stagePosition: r.stagePosition,
      needsQuote: atQualified(r),
      state: OpportunityStateSchema.parse(r.state),
      score: r.score,
      stageSince: (moves.get(r.id) ?? r.createdAt).toISOString(),
      nextCall: calls.get(r.id) ?? null,
      sizing,
      size,
      sizeGap: gaps.get(r.id) ?? null,
      quote: quotes.get(r.id) ?? null,
      quoteReady: ready.has(r.id),
      heldOrder: held.get(r.id) ?? null,
    };
  });

  return ConvertingBoardDto.parse({
    asOf: now.toISOString(),
    leads,
    actions: nextBestActions(leads, now),
    truncated: rows.length > CONVERTING_BOARD_LIMIT,
  });
}

/**
 * The query that finds the board's leads, unexecuted so the plan can be read
 * (`tests/spike/converting-explain.ts`): the owner's open leads, newest change first, one past the
 * limit to say whether there are more.
 */
export function convertingLeadsQuery(ctx: Ctx, ownerId: string, entityIds: readonly number[]) {
  const o = schema.opportunities;
  const ps = schema.pipelineStages;
  const pl = schema.pipelines;
  const a = schema.accounts;
  const cs = schema.customerSites;
  // A pipeline has at most one live stage keyed qualified, so this join keeps one row per lead.
  const qualified = ctx.tx
    .select({ pipelineId: ps.pipelineId, position: ps.position })
    .from(ps)
    .where(and(eq(ps.key, 'qualified'), isNull(ps.archivedAt)))
    .as('qualified');
  return ctx.tx
    .select({
      id: o.id,
      entityId: o.entityId,
      accountId: o.accountId,
      state: o.state,
      score: o.score,
      createdAt: o.createdAt,
      customerName: a.name,
      village: cs.village,
      segment: pl.segment,
      pipelineName: pl.name,
      stageId: ps.id,
      stageKey: ps.key,
      stageName: ps.name,
      stagePosition: ps.position,
      qualifiedPosition: qualified.position,
    })
    .from(o)
    .innerJoin(ps, eq(ps.id, o.stageId))
    .innerJoin(pl, eq(pl.id, o.pipelineId))
    .innerJoin(a, eq(a.id, o.accountId))
    .leftJoin(cs, eq(cs.id, o.siteId))
    .leftJoin(qualified, eq(qualified.pipelineId, o.pipelineId))
    .where(
      and(
        eq(o.ownerId, ownerId),
        inArray(o.entityId, [...entityIds]),
        eq(o.state, 'open'),
        isNull(o.archivedAt),
      ),
    )
    .orderBy(desc(o.updatedAt), desc(o.id))
    .limit(CONVERTING_BOARD_LIMIT + 1);
}

/**
 * What each lead's newest size lacks for a quote of its kind of work, and which leads have a size
 * at all, of any kind and engine (`sizesOf` finds today's).
 */
export async function sizeGapsOf(
  ctx: Ctx,
  leads: readonly { id: string; segment: string }[],
): Promise<{ sized: ReadonlySet<string>; gaps: ReadonlyMap<string, QuoteGap | null> }> {
  if (leads.length === 0) return { sized: new Set(), gaps: new Map() };
  const rows = await newestSizesQuery(
    ctx,
    leads.map((l) => l.id),
  );
  const newest = new Map(rows.map((r) => [`${r.opportunityId}:${r.kind}`, r]));
  return {
    sized: new Set(rows.map((r) => r.opportunityId)),
    gaps: new Map(
      leads.map((lead) => {
        const segment = SegmentSchema.parse(lead.segment);
        const kind = SIZED_KIND[segment];
        const size = kind === undefined ? undefined : newest.get(`${lead.id}:${kind}`);
        return [lead.id, sizeGap({ segment, size: size ?? null })];
      }),
    ),
  };
}

/**
 * The leads a quote can be made for now, of those whose size lacks nothing; none for a person who
 * may not make one (`quoteReadinessOf()` asks for these rights).
 */
export async function readyLeads(
  ctx: Ctx,
  ids: readonly string[],
  now: Date,
): Promise<ReadonlySet<string>> {
  const { permissions } = ctx.principal;
  const mayQuote =
    hasGrant(permissions, 'sales.quote.create', 'own') &&
    hasGrant(permissions, 'pricing.read', 'entity');
  if (!mayQuote || ids.length === 0) return new Set();
  const readiness = await quoteReadinessOf(ctx, { leadIds: ids }, now);
  return new Set([...readiness].flatMap(([id, { state }]) => (state === 'ready' ? [id] : [])));
}

/** The owner's earliest open callback on each lead, due or not, as the call queue reads it. */
async function callbacksOf(
  ctx: Ctx,
  ids: readonly string[],
  ownerId: string,
): Promise<Map<string, NonNullable<ConvertingLeadDto['nextCall']>>> {
  if (ids.length === 0) return new Map();
  const rows = await callbacksQuery(ctx, ids, ownerId);
  return new Map(
    rows.map((r) => [r.id, { kind: 'callback' as const, dueAt: r.dueAt.toISOString() }]),
  );
}

/** The query `callbacksOf` runs, unexecuted, so the plan can be read. */
export function callbacksQuery(ctx: Ctx, ids: readonly string[], ownerId: string) {
  const t = schema.tasks;
  return ctx.tx
    .select({ id: t.opportunityId, dueAt: sql<Date>`min(${t.dueAt})`.mapWith(t.dueAt) })
    .from(t)
    .where(
      and(
        inArray(t.opportunityId, [...ids]),
        eq(t.assigneeId, ownerId),
        eq(t.state, 'open'),
        eq(t.kind, 'callback'),
      ),
    )
    .groupBy(t.opportunityId);
}

/**
 * Each lead's quote: its newest draft or sent one, else its newest of any state, with the state a
 * person sees (a lapsed draft or sent quote reads as expired).
 */
export async function quotesOf(
  ctx: Ctx,
  ids: readonly string[],
  now: Date,
): Promise<Map<string, NonNullable<ConvertingLeadDto['quote']>>> {
  if (ids.length === 0) return new Map();
  const rows = await quotesQuery(ctx, ids);
  return new Map(
    rows.map((r) => [
      r.opportunityId,
      {
        id: r.id,
        quoteNo: r.quoteNo,
        state: shownQuoteState(r.state, r.validUntil, now),
        validUntil: r.validUntil.toISOString(),
        grandTotal: r.grandTotal,
      },
    ]),
  );
}

/** The query `quotesOf` runs, unexecuted, so the plan can be read. */
export function quotesQuery(ctx: Ctx, ids: readonly string[]) {
  const q = schema.quotes;
  return ctx.tx
    .selectDistinctOn([q.opportunityId], {
      opportunityId: q.opportunityId,
      id: q.id,
      quoteNo: q.quoteNo,
      state: q.state,
      validUntil: q.validUntil,
      grandTotal: q.grandTotal,
    })
    .from(q)
    .where(inArray(q.opportunityId, [...ids]))
    .orderBy(
      q.opportunityId,
      sql`(${q.state} in ('draft', 'sent')) desc`,
      desc(q.createdAt),
      desc(q.id),
    );
}

/** The order of each lead that the dealer credit check holds, newest hold first. */
export async function heldOrdersOf(
  ctx: Ctx,
  ids: readonly string[],
): Promise<Map<string, NonNullable<ConvertingLeadDto['heldOrder']>>> {
  if (ids.length === 0) return new Map();
  const rows = await heldOrdersQuery(ctx, ids);
  return new Map(
    rows.flatMap((r) =>
      r.opportunityId === null || r.heldAt === null
        ? []
        : [
            [
              r.opportunityId,
              { id: r.id, soNo: r.soNo, heldAt: r.heldAt.toISOString(), grandTotal: r.grandTotal },
            ] as const,
          ],
    ),
  );
}

/** The query `heldOrdersOf` runs, unexecuted, so the plan can be read. */
export function heldOrdersQuery(ctx: Ctx, ids: readonly string[]) {
  const so = schema.salesOrders;
  return ctx.tx
    .selectDistinctOn([so.opportunityId], {
      opportunityId: so.opportunityId,
      id: so.id,
      soNo: so.soNo,
      heldAt: so.creditHeldAt,
      grandTotal: so.grandTotal,
    })
    .from(so)
    .where(
      and(inArray(so.opportunityId, [...ids]), eq(so.state, 'draft'), isNotNull(so.creditHeldAt)),
    )
    .orderBy(so.opportunityId, desc(so.creditHeldAt), desc(so.id));
}
