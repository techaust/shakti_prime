import { z } from 'zod';
import { AgentAutonomySchema } from '../agents';
import { SubsidySchemeSchema } from '../crm/sizing';
import { EntityIdSchema, IdSchema } from '../ids';
import { LineAvailabilityDto } from '../inventory/reservations';
import { QuotePreviewDto, QuoteSizingSummaryDto } from './quote';

// AG1: the Sizing & Quote agent's suggestion as the Inbox card and the quote builder read it
// (docs/03-roadmap-appendix/phase6.md §5). Everything priced is worked out when it is read, under
// the viewer's own permissions; nothing priced is ever stored with the suggestion.

/** One suggestion of the Inbox (`sales.quote.create`), in its company. */
export const QuoteSuggestionInput = z
  .object({ entityId: EntityIdSchema, itemId: IdSchema })
  .strict();
export type QuoteSuggestionInput = z.input<typeof QuoteSuggestionInput>;

/** A proposed line as the builder is filled in with it: an item or a kit and its quantity. */
export const SuggestedQuoteLineDto = z
  .object({
    itemId: IdSchema.optional(),
    kitId: IdSchema.optional(),
    qty: z.string().regex(/^\d{1,9}(\.\d{1,3})?$/),
    worksContract: z.boolean(),
  })
  .strict();
export type SuggestedQuoteLineDto = z.infer<typeof SuggestedQuoteLineDto>;

/** A suggested quote as its card shows it and the builder opens it. Strict. */
export const QuoteSuggestionDto = z
  .object({
    itemId: IdSchema,
    entityId: EntityIdSchema,
    opportunityId: IdSchema,
    accountId: IdSchema,
    autonomy: AgentAutonomySchema,
    scheme: SubsidySchemeSchema,
    lines: z.array(SuggestedQuoteLineDto),
    /** The lead's newest sizing in words, as the builder shows it. */
    sizing: QuoteSizingSummaryDto.nullable(),
    /** The customer's tier, or null when the customer has none. */
    tierName: z.string().nullable(),
    /** The lead was sized again after the suggestion: approving it is refused. */
    sizedAgain: z.boolean(),
    /** The lead has a quote that still stands (draft, sent or accepted). */
    liveQuote: z.boolean(),
    /** The quote as `sales.quote.preview` works it out now for the viewer; null when it cannot. */
    preview: QuotePreviewDto.nullable(),
    /** Why it cannot be worked out, as an `errors.*` reason; null when it can. */
    problem: z
      .string()
      .regex(/^[a-z_]{1,64}$/)
      .nullable(),
    /** Each line's availability as the viewer may read it (H2); null when it cannot be read. */
    availability: LineAvailabilityDto.nullable(),
  })
  .strict();
export type QuoteSuggestionDto = z.infer<typeof QuoteSuggestionDto>;
