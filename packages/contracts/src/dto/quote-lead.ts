import { z } from 'zod';
import { SegmentSchema } from '../crm/enums';
import { EntityIdSchema, IdSchema } from '../ids';
import { SearchTextSchema } from './search-text';

/** The most leads each group of "who a new quote is for" shows. */
export const QUOTE_LEADS_SHOWN = 25;

/** What a lead lacks before its quote can be made (`quoteReadiness()` in the domain). */
export const QuoteGapSchema = z.enum([
  'size_missing',
  'size_old',
  'size_out_of_bounds',
  'pump_not_chosen',
  'pump_unavailable',
  'price_tier_missing',
  'price_list_missing',
]);

/** One lead a new quote may be for: whose it is, and what it lacks (none when it is ready). */
export const QuoteLeadRowDto = z
  .object({
    opportunityId: IdSchema,
    entityId: EntityIdSchema,
    accountId: IdSchema,
    customerName: z.string(),
    village: z.string().nullable(),
    segment: SegmentSchema,
    pipelineName: z.string(),
    ownerName: z.string().nullable(),
    gaps: z.array(QuoteGapSchema),
    /** The newest size of the kind the work needs, and the day it was worked out. */
    size: z
      .object({ hp: z.number().nullable(), kwp: z.number().nullable(), at: z.iso.datetime() })
      .strict()
      .nullable(),
    /** The price list the quote is made from, by its tier's name. */
    tierName: z.string().nullable(),
  })
  .strict();
export type QuoteLeadRowDto = z.infer<typeof QuoteLeadRowDto>;

/** Who a new quote is for (`/quotes/new` with no lead): the newest of each group. */
export const QuoteLeadsDto = z
  .object({
    ready: z.array(QuoteLeadRowDto).max(QUOTE_LEADS_SHOWN),
    missing: z.array(QuoteLeadRowDto).max(QUOTE_LEADS_SHOWN),
    /** There are leads not shown: a search or a person finds them. */
    more: z.boolean(),
  })
  .strict();
export type QuoteLeadsDto = z.infer<typeof QuoteLeadsDto>;

export const ListQuoteLeadsInput = z
  .object({
    entityId: EntityIdSchema.optional(),
    /** A customer, by a name, a village or the last digits of a phone. */
    q: SearchTextSchema.optional(),
    /** The person who looks after the lead. */
    ownerId: IdSchema.optional(),
  })
  .strict();
export type ListQuoteLeadsInput = z.input<typeof ListQuoteLeadsInput>;
