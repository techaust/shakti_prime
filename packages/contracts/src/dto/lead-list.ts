import { z } from 'zod';
import { OpportunityStateSchema, SegmentSchema } from '../crm/enums';
import { SizingKindSchema } from '../crm/sizing';
import { EntityIdSchema, IdSchema } from '../ids';
import { LeadWaitDto } from './lead-page';
import { LeadSortSchema } from './list-sort';
import { SearchTextSchema } from './search-text';

/**
 * The views of the leads list (vs-customers point 9).
 * - `attention`: a call that is due, a first call past its pipeline's limit, or an open lead nobody
 *   looks after;
 * - `to_call`: the reader's own leads to call before the end of today, as their queue has them, and
 *   those past Qualified with a call due;
 * - `unowned`: open leads nobody looks after;
 * - `open`: every open lead the reader sees;
 * - `later`: Follow up later;
 * - `closed`: won or lost.
 */
export const LEAD_VIEWS = ['attention', 'to_call', 'unowned', 'open', 'later', 'closed'] as const;
export const LeadViewSchema = z.enum(LEAD_VIEWS);
export type LeadView = z.infer<typeof LeadViewSchema>;

/** The views a reader is offered, first the one the list opens at. */
export const TEAM_LEAD_VIEWS = ['attention', 'unowned', 'open', 'later', 'closed'] as const;
export const OWN_LEAD_VIEWS = ['to_call', 'open', 'later', 'closed'] as const;

/** The leads of a page: a view's rows carry more words than the older list's, so fewer of them. */
export const LEAD_ROWS_PAGE = 25;
/** Closed leads are counted to this many; past it a screen says "more than". */
export const CLOSED_LEADS_COUNTED = 1000;

const leadFilters = {
  /** One of the request's companies; all of them without it. */
  entityId: EntityIdSchema.optional(),
  /** The person who looks after the lead. */
  ownerId: IdSchema.optional(),
  /** The stage by its key, which the pipelines share (`new`, `qualified`). */
  stageKey: z.string().min(1).max(64).optional(),
  /** The kind of work. */
  segment: SegmentSchema.optional(),
  /** Set by the address alone, for a report that names a source or a campaign. */
  sourceId: IdSchema.optional(),
  campaign: z.string().min(1).max(200).optional(),
  /** A name, a village or the end of a number, as the search of leads takes it. */
  q: SearchTextSchema.optional(),
};

/** One page of a view of the leads list. */
export const ListLeadRowsInput = z
  .object({
    view: LeadViewSchema,
    ...leadFilters,
    /** Without it, what waits longest first in `attention` and `to_call`, else the newest change. */
    sort: LeadSortSchema.optional(),
    cursor: z.string().max(512).optional(),
    limit: z.number().int().min(1).max(100).default(LEAD_ROWS_PAGE),
  })
  .strict();
export type ListLeadRowsInput = z.input<typeof ListLeadRowsInput>;

/** Why a lead's customer cannot be called from the list; null when they can. */
export const CALL_BLOCKS = ['no_number', 'on_dnd', 'consent_withdrawn'] as const;
export const CallBlockSchema = z.enum(CALL_BLOCKS);
export type CallBlock = z.infer<typeof CallBlockSchema>;

/**
 * One row of a view: who, where, what they need, what the lead waits for and with whom it is. The
 * number shows its last four digits alone; the lead's page and the dial read it in full.
 */
export const LeadRowDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    accountId: IdSchema,
    state: OpportunityStateSchema,
    customerName: z.string(),
    village: z.string().nullable(),
    segment: SegmentSchema,
    /** The newest size a person recorded, as a board's card has it. */
    size: z
      .object({ kind: SizingKindSchema, hp: z.number().nullable(), kwp: z.number().nullable() })
      .strict()
      .nullable(),
    stageName: z.string(),
    /** When an open lead came to its stage, or a lead of any other state to that state. */
    since: z.iso.datetime(),
    owner: z.object({ id: IdSchema, name: z.string().nullable() }).strict().nullable(),
    waitsFor: LeadWaitDto.nullable(),
    phoneLast4: z.string().nullable(),
    callBlock: CallBlockSchema.nullable(),
    /** The reader may call for this lead: their right covers it, and it is not closed. */
    mayCall: z.boolean(),
    /** Nobody looks after the lead and the reader may give it to someone. */
    mayGiveOut: z.boolean(),
  })
  .strict();
export type LeadRowDto = z.infer<typeof LeadRowDto>;

export const LeadRowsPageDto = z
  .object({
    items: z.array(LeadRowDto),
    nextCursor: z.string().nullable(),
    /** The search took its most matches (200), so an older one may be left out. */
    searchCapped: z.boolean(),
  })
  .strict();
export type LeadRowsPageDto = z.infer<typeof LeadRowsPageDto>;

/** The views' counts under the same filters, so that a figure is what its view then lists. */
export const CountLeadViewsInput = z.object(leadFilters).strict();
export type CountLeadViewsInput = z.input<typeof CountLeadViewsInput>;

export const LeadViewCountDto = z
  .object({
    view: LeadViewSchema,
    count: z.number().int().min(0),
    /** There are more than `count`: only closed leads are counted to a limit. */
    more: z.boolean(),
  })
  .strict();
export type LeadViewCountDto = z.infer<typeof LeadViewCountDto>;

/** The views offered to the reader, in order, each with its count. */
export const LeadViewCountsDto = z.array(LeadViewCountDto);
export type LeadViewCountsDto = z.infer<typeof LeadViewCountsDto>;
