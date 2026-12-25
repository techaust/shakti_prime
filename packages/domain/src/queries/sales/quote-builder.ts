import {
  QuoteDraftInput,
  DomainError,
  isStaleSizing,
  PRICED_SEARCH_LIMIT,
  PricedSearchDto,
  QuoteBuilderDto,
  QuoteBuilderInput,
  QuoteFormInput,
  QuotePreviewDto,
  SearchQuoteItemsInput,
  type QuoteChoiceDto,
  type Segment,
  type SizingKind,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, desc, eq, gte } from 'drizzle-orm';
import { checkPermission, checkPerson, isAgent } from '../../command/run-command';
import { istCalendarDate } from '../../numbering/financial-year';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { latestSizing } from '../crm/latest-sizing';
import { parseQueryInput } from '../parse-input';
import { listedChoices, matchingChoices, namedChoices } from './price-choices';
import { buildQuote, livePriceList, loadQuoteLead, quoteTier } from './quote-facts';

type BuilderContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** The most choices the builder lists: a price list's items and kits, not a catalogue page. */
const MAX_CHOICES = 500;

const SIZED_KIND: Partial<Record<string, SizingKind>> = {
  farmer_pumps: 'pump',
  residential_rooftop: 'rooftop',
};

/**
 * The quote builder of one lead (docs/03-roadmap-appendix/phase1.md §7.3): the customer, the tier and the live
 * list a quote would be priced from today (null when there is none, so the builder can say why
 * before anyone types a line), the lead's newest sizing in words, and the items and kits priced on
 * that list with their prices. The prices are shown as the list holds them; every amount of the
 * quote is worked out on the server (`previewQuote`, `sales.quote.create`).
 */
export async function loadQuoteBuilder(
  ctx: BuilderContext,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<QuoteBuilderDto> {
  const input = parseQueryInput(QuoteBuilderInput, rawInput, 'sales.quote.builder');
  checkPermission(ctx.principal, 'sales.quote.create', 'own');
  return formOf(ctx, input, now, async (priceListId) =>
    (await listedChoices(ctx, priceListId, MAX_CHOICES, true)).slice(0, MAX_CHOICES),
  );
}

/**
 * The quote form a person fills in: `loadQuoteBuilder()` with the choices of the filled lines
 * alone, since every other is searched for (`searchQuoteItems`).
 */
export async function loadQuoteForm(
  ctx: BuilderContext,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<QuoteBuilderDto> {
  const input = parseQueryInput(QuoteFormInput, rawInput, 'sales.quote.form');
  checkPerson(ctx.principal, 'sales.quote.form');
  checkPermission(ctx.principal, 'sales.quote.create', 'own');
  return formOf(ctx, input, now, (priceListId) => namedChoices(ctx, priceListId, input));
}

/**
 * The quote form's search: at most `PRICED_SEARCH_LIMIT` items and kits whose name or code holds the
 * text, of those on sale with a price on the customer's list in use today, the closest first. Kits
 * are left out of work a kit line is refused for (`quote_kit_tax_missing`). A customer with no list
 * finds nothing; the form says why.
 */
export async function searchQuoteItems(
  ctx: BuilderContext,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<PricedSearchDto> {
  const input = parseQueryInput(SearchQuoteItemsInput, rawInput, 'sales.quote.items');
  checkPerson(ctx.principal, 'sales.quote.items');
  checkPermission(ctx.principal, 'sales.quote.create', 'own');
  const { lead, priceListId } = await leadPricing(ctx, input, now);
  const kitsOffered = kitsOfferedFor(lead.segment);
  return PricedSearchDto.parse({
    ...(priceListId === null
      ? { choices: [], more: false }
      : await matchingChoices(ctx, priceListId, input.q, PRICED_SEARCH_LIMIT, kitsOffered)),
    kitsOffered,
  });
}

/** A kit has no rate of its own, so it is sold only where composite supply applies (PRICE-4). */
const kitsOfferedFor = (segment: Segment) =>
  WORKSHOP_DEFAULTS.tax.compositeSegments.includes(segment);

/** The lead, its customer's tier and the list a quote would be priced from today. */
async function leadPricing(
  ctx: BuilderContext,
  input: { entityId: number; opportunityId: string },
  now: Date,
) {
  const read = { ...ctx, now };
  const lead = await loadQuoteLead(read, input.entityId, input.opportunityId);
  const tier = await quoteTier(read, lead);
  const today = istCalendarDate(now);
  const priceListId =
    tier === null ? null : await livePriceList(read, tier.id, lead.entityId, today);
  return { lead, tier, priceListId, today };
}

/** The newest quote of a lead that is made, still in date and not sent, for the person asking. */
async function unsentQuoteOf(
  ctx: BuilderContext,
  opportunityId: string,
  now: Date,
): Promise<QuoteBuilderDto['unsentQuote']> {
  const q = schema.quotes;
  const [quote] = await ctx.tx
    .select({ id: q.id, quoteNo: q.quoteNo })
    .from(q)
    .where(and(eq(q.opportunityId, opportunityId), eq(q.state, 'draft'), gte(q.validUntil, now)))
    .orderBy(desc(q.createdAt), desc(q.id))
    .limit(1);
  return quote ?? null;
}

/** The form's facts, with the choices `choicesOn` takes from the customer's list. */
async function formOf(
  ctx: BuilderContext,
  input: { entityId: number; opportunityId: string },
  now: Date,
  choicesOn: (priceListId: string) => Promise<QuoteChoiceDto[]>,
): Promise<QuoteBuilderDto> {
  const { lead, tier, priceListId, today } = await leadPricing(ctx, input, now);
  const kind = SIZED_KIND[lead.segment];
  const sizing = await latestSizing(ctx, {
    entityId: lead.entityId,
    opportunityId: lead.id,
    ...(kind === undefined ? {} : { kind }),
  });

  const choices = priceListId === null ? [] : await choicesOn(priceListId);
  const unsentQuote = isAgent(ctx.principal) ? null : await unsentQuoteOf(ctx, lead.id, now);

  let summary: QuoteBuilderDto['sizing'] = null;
  if (sizing !== null) {
    if (isStaleSizing(sizing)) {
      summary = { kind: sizing.kind, inBounds: false, hp: null, kwp: null, stale: true };
    } else if (sizing.kind === 'pump') {
      summary = {
        kind: 'pump',
        inBounds: sizing.inBounds,
        hp: sizing.result.power.standardHp,
        kwp: sizing.result.solar?.arrayKwp ?? null,
        stale: false,
      };
    } else {
      summary = {
        kind: 'rooftop',
        inBounds: sizing.inBounds,
        hp: null,
        kwp: sizing.result.rooftop.recommendedKwp,
        stale: false,
      };
    }
  }

  return QuoteBuilderDto.parse({
    entityId: lead.entityId,
    opportunityId: lead.id,
    accountId: lead.accountId,
    customerName: lead.customerName,
    segment: lead.segment,
    pipelineName: lead.pipelineName,
    tierName: tier?.name ?? null,
    priceListId,
    sizing: summary,
    worksContractOffered: kitsOfferedFor(lead.segment),
    choices,
    unsentQuote,
    today,
  });
}

/**
 * A quote worked out exactly as `sales.quote.create` would make it now, without saving it: the
 * same guards, prices and tax, for the builder to show before the person makes it.
 */
export async function previewQuote(
  ctx: BuilderContext,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<QuotePreviewDto> {
  const input = parseQueryInput(QuoteDraftInput, rawInput, 'sales.quote.preview');
  checkPermission(ctx.principal, 'sales.quote.create', 'own');
  const built = await buildQuote({ ...ctx, now }, input);
  if (built.priced.lines.length === 0) throw new DomainError('internal', 'a quote with no lines');
  return QuotePreviewDto.parse({
    tierId: built.tier.id,
    tierName: built.tier.name,
    priceListId: built.priceListId,
    scheme: built.scheme,
    placeOfSupplyState: built.supply.stateCode,
    supplyKind: built.supply.kind,
    validUntil: built.validUntil.toISOString(),
    lines: built.priced.lines,
    totals: built.priced.totals,
  });
}
