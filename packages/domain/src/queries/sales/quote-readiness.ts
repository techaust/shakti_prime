import {
  CONVERTING_BOARD_LIMIT,
  DomainError,
  IdSchema,
  OpportunityStateSchema,
  SegmentSchema,
  type SizingKind,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import {
  and,
  eq,
  exists,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { checkPermission, isAgent } from '../../command/run-command';
import { istCalendarDate } from '../../numbering/financial-year';
import {
  quoteReadiness,
  type QuoteReadiness,
  type QuoteReadinessFacts,
} from '../../sales/ready-to-quote';
import { SIZED_KIND } from '../../sizing/quote-facts';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { parseQueryInput } from '../parse-input';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** As many leads as the converters' board shows at once. */
const LeadIdsInput = IdSchema.array().max(CONVERTING_BOARD_LIMIT);

/**
 * Whether a quote can be made for each of these leads now (`quoteReadiness()`), at most
 * `CONVERTING_BOARD_LIMIT` at once: for the converters' board and for the sellers who choose the
 * lead a new quote is for. It is for people, as that board is, and asks for the three rights the
 * answer rests on, so nobody who may not read price lists is told that there are none.
 *
 * A lead the person may not quote is absent from the answer, never "missing": one of another
 * company or team, and one they may see but not quote. A team belongs to one company, so a team
 * lead with All companies chosen asks through `readAcrossCompanies()`, which reads each company
 * with the team they lead there; in one read of the whole request only their own leads are here.
 */
export async function quoteReadinessOf(
  ctx: Ctx,
  input: { leadIds: readonly string[] },
  now: Date = new Date(),
): Promise<ReadonlyMap<string, QuoteReadiness>> {
  const facts = await quoteReadinessFactsOf(ctx, input, now);
  return new Map([...facts].map(([id, lead]) => [id, quoteReadiness(lead, now)]));
}

/** What the rule asks of a lead, and what a person reads beside it of its size and its prices. */
export type QuoteLeadFacts = QuoteReadinessFacts & {
  readonly sized: {
    readonly hp: number | null;
    readonly kwp: number | null;
    readonly at: Date;
  } | null;
  readonly tierName: string | null;
};

/** A number of a stored size, or null: an older engine's result may not have it. */
const figure = (value: string | null): number | null =>
  value !== null && Number.isFinite(Number(value)) ? Number(value) : null;

/** What the rule asks of each lead the person may quote, in five reads of the bounded set. */
export async function quoteReadinessFactsOf(
  ctx: Ctx,
  input: { leadIds: readonly string[] },
  now: Date,
): Promise<ReadonlyMap<string, QuoteLeadFacts>> {
  if (isAgent(ctx.principal)) {
    throw new DomainError('forbidden', 'who a quote can be made for is for people, not agents');
  }
  checkPermission(ctx.principal, 'crm.lead.read', 'own');
  checkPermission(ctx.principal, 'sales.quote.create', 'own');
  checkPermission(ctx.principal, 'pricing.read', 'entity');
  const asked = [...new Set(parseQueryInput(LeadIdsInput, input.leadIds, 'sales.quote.readiness'))];
  if (asked.length === 0) return new Map();

  // One transaction answers one statement at a time, so these run in turn.
  const leads = await quotableLeadsQuery(ctx, asked);
  if (leads.length === 0) return new Map();
  const ids = leads.map((lead) => lead.id);
  const quotes = await standingQuotesQuery(ctx, ids);
  const sizes = await newestSizesQuery(ctx, ids);
  const tierIds = [...new Set(leads.flatMap((l) => (l.tierId === null ? [] : [l.tierId])))];
  const today = istCalendarDate(now);
  const lists = tierIds.length === 0 ? [] : await liveListsQuery(ctx, tierIds, today);
  const sized = sizes.filter((size) => size.kind === 'pump').map((size) => size.itemId);
  const pumpIds = [...new Set(sized.filter((itemId) => itemId !== null))];
  const pumps =
    pumpIds.length === 0
      ? []
      : await sellablePumpsQuery(
          ctx,
          pumpIds,
          lists.map((list) => list.id),
          today,
        );

  const quotesOf = new Map<string, QuoteReadinessFacts['quotes'][number][]>();
  for (const { opportunityId, ...quote } of quotes) {
    const others = quotesOf.get(opportunityId);
    if (others === undefined) quotesOf.set(opportunityId, [quote]);
    else others.push(quote);
  }
  const sizeOf = new Map(sizes.map((size) => [`${size.opportunityId}:${size.kind}`, size]));
  const listOf = new Map(lists.map((list) => [`${list.tierId}:${String(list.entityId)}`, list.id]));
  const sellable = new Set(pumps.map((pump) => pump.itemId));
  const pricedOn = new Set(pumps.map((pump) => `${pump.itemId}:${String(pump.priceListId)}`));
  return new Map(
    leads.map((lead) => {
      const segment = SegmentSchema.parse(lead.segment);
      const kind: SizingKind | undefined = SIZED_KIND[segment];
      const size = kind === undefined ? undefined : sizeOf.get(`${lead.id}:${kind}`);
      const { tierId } = lead;
      // The company's own list stands before the group's (`livePriceList()`).
      const priceListId =
        tierId === null
          ? null
          : (listOf.get(`${tierId}:${String(lead.entityId)}`) ??
            listOf.get(`${tierId}:null`) ??
            null);
      const pumpId = size?.itemId ?? null;
      return [
        lead.id,
        {
          state: OpportunityStateSchema.parse(lead.state),
          archivedAt: lead.archivedAt,
          segment,
          stagePosition: lead.stagePosition,
          qualifiedPosition: lead.qualifiedPosition,
          quotes: quotesOf.get(lead.id) ?? [],
          size:
            size === undefined
              ? null
              : {
                  engineVersion: size.engineVersion,
                  inBounds: size.inBounds,
                  itemId: size.itemId,
                },
          pumpAvailable:
            pumpId !== null &&
            (priceListId === null
              ? sellable.has(pumpId)
              : pricedOn.has(`${pumpId}:${priceListId}`)),
          tierId,
          priceListId,
          sized:
            size === undefined
              ? null
              : { hp: figure(size.hp), kwp: figure(size.kwp), at: size.createdAt },
          tierName: lead.tierName,
        },
      ] as const;
    }),
  );
}

/**
 * The leads the person may quote, by the insert policy's own test (`quotes_insert`), each with its
 * place in the pipeline and its customer's price tier in use, as `quoteTier()` finds it: the
 * customer's own, else the one set for their kind. Unexecuted, as the reads below are, so the plan
 * can be read (`tests/spike/open-leads-explain.ts`).
 */
export function quotableLeadsQuery(ctx: Ctx, ids: readonly string[]) {
  const o = schema.opportunities;
  const p = schema.pipelines;
  const ps = schema.pipelineStages;
  const a = schema.accounts;
  const t = schema.priceTiers;
  // A pipeline has at most one live stage keyed qualified, so this join keeps one row per lead.
  const qualified = ctx.tx
    .select({ pipelineId: ps.pipelineId, position: ps.position })
    .from(ps)
    .where(and(eq(ps.key, 'qualified'), isNull(ps.archivedAt)))
    .as('qualified');
  const byKind: (SQL | undefined)[] = Object.entries(
    WORKSHOP_DEFAULTS.pricing.tierByAccountType,
  ).map(([type, code]) => and(isNull(a.tierId), eq(a.type, type), eq(t.code, code)));
  return ctx.tx
    .select({
      id: o.id,
      entityId: o.entityId,
      state: o.state,
      archivedAt: o.archivedAt,
      segment: p.segment,
      stagePosition: ps.position,
      qualifiedPosition: qualified.position,
      tierId: t.id,
      tierName: t.name,
    })
    .from(o)
    .innerJoin(p, eq(p.id, o.pipelineId))
    .innerJoin(ps, eq(ps.id, o.stageId))
    .innerJoin(a, eq(a.id, o.accountId))
    .leftJoin(qualified, eq(qualified.pipelineId, o.pipelineId))
    .leftJoin(t, and(or(eq(t.id, a.tierId), ...byKind), eq(t.isActive, true), isNull(t.archivedAt)))
    .where(
      and(
        inArray(o.id, [...ids]),
        inArray(o.entityId, [...ctx.entityIds]),
        sql`app.scope_ok('sales.quote.create', ${o.ownerId}, ${o.teamId})`,
      ),
    );
}

/** The leads' quotes that may still stand; the rule judges the day of each. */
export function standingQuotesQuery(ctx: Ctx, ids: readonly string[]) {
  const q = schema.quotes;
  return ctx.tx
    .select({ opportunityId: q.opportunityId, state: q.state, validUntil: q.validUntil })
    .from(q)
    .where(
      and(inArray(q.opportunityId, [...ids]), inArray(q.state, ['draft', 'sent', 'accepted'])),
    );
}

/** The newest size of each kind a person recorded on each lead, as `latestSizing()` picks one. */
export function newestSizesQuery(ctx: Ctx, ids: readonly string[]) {
  const s = schema.sizings;
  const p = schema.principals;
  return ctx.tx
    .selectDistinctOn([s.opportunityId, s.kind], {
      opportunityId: s.opportunityId,
      kind: s.kind,
      engineVersion: s.engineVersion,
      inBounds: s.inBounds,
      itemId: s.itemId,
      createdAt: s.createdAt,
      hp: sql<string | null>`${s.resultJson} #>> '{power,standardHp}'`,
      kwp: sql<
        string | null
      >`coalesce(${s.resultJson} #>> '{rooftop,recommendedKwp}', ${s.resultJson} #>> '{solar,arrayKwp}')`,
    })
    .from(s)
    .innerJoin(p, and(eq(p.id, s.createdBy), eq(p.kind, 'user')))
    .where(inArray(s.opportunityId, [...ids]))
    .orderBy(
      s.opportunityId,
      s.kind,
      sql`${s.createdAt} desc nulls last`,
      sql`${s.id} desc nulls last`,
    );
}

/** The approved lists of these tiers that price `day`, by the conditions of `livePriceList()`. */
export function liveListsQuery(ctx: Ctx, tierIds: readonly string[], day: string) {
  const pl = schema.priceLists;
  return ctx.tx
    .select({ id: pl.id, tierId: pl.tierId, entityId: pl.entityId })
    .from(pl)
    .where(
      and(
        inArray(pl.tierId, [...tierIds]),
        or(isNull(pl.entityId), inArray(pl.entityId, [...ctx.entityIds])),
        isNull(pl.archivedAt),
        isNotNull(pl.approvedAt),
        lte(pl.effectiveFrom, day),
        or(isNull(pl.effectiveTo), gt(pl.effectiveTo, day)),
      ),
    );
}

/**
 * The sized pumps that can be sold on `day`, one row for each of the lists that prices the pump
 * and one with no list when none does: on sale (`loadQuoteSources()`), with a tax rate of their own
 * or of their HSN code (`resolveRate()`).
 */
export function sellablePumpsQuery(
  ctx: Ctx,
  itemIds: readonly string[],
  listIds: readonly string[],
  day: string,
) {
  const i = schema.items;
  const pli = schema.priceListItems;
  const tr = schema.taxRates;
  const taxed = ctx.tx
    .select({ one: sql`1` })
    .from(tr)
    .where(
      and(
        or(eq(tr.itemId, i.id), and(isNull(tr.itemId), eq(tr.hsn, i.hsn))),
        lte(tr.effectiveFrom, day),
        or(isNull(tr.effectiveTo), gt(tr.effectiveTo, day)),
      ),
    );
  return ctx.tx
    .select({ itemId: i.id, priceListId: pli.priceListId })
    .from(i)
    .leftJoin(pli, and(eq(pli.itemId, i.id), inArray(pli.priceListId, [...listIds])))
    .where(
      and(inArray(i.id, [...itemIds]), eq(i.isActive, true), isNull(i.archivedAt), exists(taxed)),
    );
}
