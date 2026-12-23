import type { OpportunityState, Segment } from '@shakti/contracts';
import { shownQuoteState } from '../queries/sales/quote-dto';
import { SIZED_KIND } from '../sizing/quote-facts';
import { SIZING_ENGINE_VERSION } from '../sizing/size';

/**
 * What a lead still lacks before its quote can be made: its size, a pump that can be sold, or a
 * price list. `pump_unavailable` is a pump lead whose sized pump is off sale, has no price on the
 * customer's list or has no tax rate today: the quote takes that pump alone, so the lead waits for
 * the pump to be sold again or for a size with another one.
 */
export type QuoteGap =
  | 'size_missing'
  | 'size_old'
  | 'size_out_of_bounds'
  | 'pump_not_chosen'
  | 'pump_unavailable'
  | 'price_tier_missing'
  | 'price_list_missing';

/**
 * `closed` is a lead won, lost or archived; `later` one set to follow up later, which is not
 * closed and waits for its next call.
 */
export type QuoteReadiness =
  | { state: 'ready' }
  | { state: 'missing'; gaps: readonly QuoteGap[] }
  | { state: 'too_early' | 'quoted' | 'later' | 'closed' };

/** What the rule asks of a lead, as `quoteReadinessOf()` reads it. */
export interface QuoteReadinessFacts {
  readonly state: OpportunityState;
  readonly archivedAt: Date | null;
  /** The kind of work: the segment of the lead's pipeline. */
  readonly segment: Segment;
  readonly stagePosition: number;
  /** Where the pipeline's live Qualified stage stands, or null when it has none. */
  readonly qualifiedPosition: number | null;
  /** The lead's quotes as they are stored; any state may be among them. */
  readonly quotes: readonly { readonly state: string; readonly validUntil: Date }[];
  /** The newest size a person recorded, of the kind the work needs; null when there is none. */
  readonly size: {
    readonly engineVersion: string;
    readonly inBounds: boolean;
    /** The catalogue pump the size was checked against. */
    readonly itemId: string | null;
  } | null;
  /**
   * Whether the pump of that size can be sold today: on sale, with a tax rate, and with a price on
   * the list below where there is one. False too when no pump is chosen; asked of pump leads alone.
   */
  readonly pumpAvailable: boolean;
  /** The customer's price tier in use, and the approved list of it that prices today. */
  readonly tierId: string | null;
  readonly priceListId: string | null;
}

/**
 * Whether a lead's stage is its pipeline's Qualified stage or past it, from when a quote is due.
 * A pipeline with no live Qualified stage never is.
 */
export function atQualified(
  lead: Pick<QuoteReadinessFacts, 'stagePosition' | 'qualifiedPosition'>,
): boolean {
  return lead.qualifiedPosition !== null && lead.stagePosition >= lead.qualifiedPosition;
}

/**
 * Whether a quote can be made for a lead now, and what is missing when it cannot: the one rule of
 * the converters' "ready to quote" and of the sellers' "who a new quote is for". It agrees with
 * the guards of `sales.quote.create` (the quote machine over `quoteSizingFacts()`), so a lead it
 * calls ready is not refused for its size, its tier or its price list, nor a pump lead for the pump
 * it was sized with. The gap of the size comes first, since a lead is sized before it is priced.
 *
 * It promises nothing about the other lines, which are judged when the quote is made: that the pump
 * quoted is the pump sized, that each other line is on sale with a price and a tax rate, the
 * origin of the panels and the sanctioned load. A screen says "ready" and no more.
 */
export function quoteReadiness(facts: QuoteReadinessFacts, now: Date): QuoteReadiness {
  if (facts.state === 'nurture' && facts.archivedAt === null) return { state: 'later' };
  if (facts.state !== 'open' || facts.archivedAt !== null) return { state: 'closed' };
  if (facts.quotes.some((quote) => stands(quote, now))) return { state: 'quoted' };
  if (!atQualified(facts)) return { state: 'too_early' };
  const gaps = [sizeGap(facts) ?? pumpGap(facts), priceGap(facts)].filter((gap) => gap !== null);
  return gaps.length === 0 ? { state: 'ready' } : { state: 'missing', gaps };
}

/** An accepted quote stands for good; a draft or a sent one until its last day has passed. */
function stands(quote: QuoteReadinessFacts['quotes'][number], now: Date): boolean {
  return ['draft', 'sent', 'accepted'].includes(
    shownQuoteState(quote.state, quote.validUntil, now),
  );
}

/** What the size lacks, one thing at a time: sizing the lead again answers whichever it is. */
function sizeGap({ segment, size }: QuoteReadinessFacts): QuoteGap | null {
  const kind = SIZED_KIND[segment];
  if (kind === undefined) return null;
  if (size === null) return 'size_missing';
  if (size.engineVersion !== SIZING_ENGINE_VERSION) return 'size_old';
  if (!size.inBounds) return 'size_out_of_bounds';
  return kind === 'pump' && size.itemId === null ? 'pump_not_chosen' : null;
}

/** Asked once the size holds: a size to be made again may choose another pump. */
function pumpGap({ segment, pumpAvailable }: QuoteReadinessFacts): QuoteGap | null {
  return SIZED_KIND[segment] === 'pump' && !pumpAvailable ? 'pump_unavailable' : null;
}

function priceGap({ tierId, priceListId }: QuoteReadinessFacts): QuoteGap | null {
  if (tierId === null) return 'price_tier_missing';
  return priceListId === null ? 'price_list_missing' : null;
}
