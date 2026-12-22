import { z } from 'zod';
import { OpportunityStateSchema } from '../crm/enums';
import { EntityIdSchema, IdSchema } from '../ids';
// H4: serials in ⌘K (RPT-03)
import { SerialSearchHitDto } from '../inventory/reports';
import { QuoteSearchHitDto } from './quote';
import { OrderSearchHitDto } from './sales-order';
import { SearchTextSchema } from './search-text';

export { SEARCH_MIN_CHARS, SearchTextSchema } from './search-text';

/** The most hits one search answers per kind: the palette shows a short list, not a page. */
export const SEARCH_MAX_HITS = 20;

/** A bounded search of one kind of record (docs/08-design-system.md §6, Command palette). */
export const SearchInput = z
  .object({
    q: SearchTextSchema,
    limit: z.number().int().min(1).max(SEARCH_MAX_HITS).default(8),
  })
  .strict();
export type SearchInput = z.input<typeof SearchInput>;

/**
 * A lead the search found: only what the palette shows and what its link needs (the company,
 * the pipeline and the status, which open the leads board where the lead sits). Never a phone
 * number, a price or a cost (AGENTS.md §5).
 */
export const LeadSearchHitDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    pipelineKey: z.string(),
    state: OpportunityStateSchema,
    customerName: z.string(),
    village: z.string().nullable(),
  })
  .strict();
export type LeadSearchHitDto = z.infer<typeof LeadSearchHitDto>;

/** A team member the search found, for a user administrator. */
export const PersonSearchHitDto = z
  .object({ id: IdSchema, displayName: z.string(), email: z.string() })
  .strict();
export type PersonSearchHitDto = z.infer<typeof PersonSearchHitDto>;

/** The palette's search: one text, looked for in every kind the caller may read. */
export const PaletteSearchInput = z.object({ q: SearchTextSchema }).strict();
export type PaletteSearchInput = z.input<typeof PaletteSearchInput>;

/** What the palette's search found; a kind the caller may not read comes back empty. */
export const PaletteSearchDto = z
  .object({
    leads: z.array(LeadSearchHitDto),
    /** Quotes by their number (RPT-03). */
    quotes: z.array(QuoteSearchHitDto),
    /** Orders by their number (RPT-03). */
    orders: z.array(OrderSearchHitDto),
    /** H4: serials by their last characters (RPT-03), for whoever opens the serial page. */
    serials: z.array(SerialSearchHitDto),
    people: z.array(PersonSearchHitDto),
  })
  .strict();
export type PaletteSearchDto = z.infer<typeof PaletteSearchDto>;
