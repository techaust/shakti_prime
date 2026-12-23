import { z } from 'zod';
import { MoneySchema } from '../catalogue/enums';
import { OpportunityStateSchema, SegmentSchema, TaskKindSchema } from '../crm/enums';
import { SizingKindSchema } from '../crm/sizing';
import { CallerPresenceSchema } from '../commands/crm/handover';
import { EntityIdSchema, IdSchema } from '../ids';
import { QuoteStateSchema } from './quote';

/**
 * The Lead Converter workspace (`/converting`, PRD TEL-03, docs/03-roadmap-appendix/phase1.md §9): the
 * converter's open leads with the few facts the next-best-action rules read, and the list those
 * rules make. Never a phone number, a cost or a margin.
 */

/** The most leads the board reads at once; a converter works far fewer. */
export const CONVERTING_BOARD_LIMIT = 200;

/** Whose leads and which company: the caller's own unless a team lead names a colleague. */
export const ConvertingBoardInput = z
  .object({
    entityId: EntityIdSchema.optional(),
    /** A member of the caller's team (needs `calls.log` at team scope or wider). */
    ownerId: IdSchema.optional(),
  })
  .strict();
export type ConvertingBoardInput = z.input<typeof ConvertingBoardInput>;

/** Whether the lead's newest sizing was made by today's engine, an older one, or not at all. */
export const ConvertingSizingStateSchema = z.enum(['none', 'stale', 'current']);
export type ConvertingSizingState = z.infer<typeof ConvertingSizingStateSchema>;

/**
 * What a lead still lacks before its quote can be made: its size, a pump that can be sold, or a
 * price list (`quoteReadiness()` in the domain decides). `pump_unavailable` is a pump lead whose
 * sized pump is off sale, has no price on the customer's list or has no tax rate today: the quote
 * takes that pump alone, so the lead waits for the pump to be sold again or for a size with another
 * one.
 */
export const QuoteGapSchema = z.enum([
  'size_missing',
  'size_old',
  'size_out_of_bounds',
  'pump_not_chosen',
  'pump_unavailable',
  'price_tier_missing',
  'price_list_missing',
]);
export type QuoteGap = z.infer<typeof QuoteGapSchema>;

/** The lead's newest live quote (a draft or a sent one), or its newest quote of any state. */
export const ConvertingQuoteDto = z
  .object({
    id: IdSchema,
    quoteNo: z.string(),
    state: QuoteStateSchema,
    /** End of the last valid day, in IST. */
    validUntil: z.iso.datetime(),
    grandTotal: MoneySchema,
  })
  .strict();
export type ConvertingQuoteDto = z.infer<typeof ConvertingQuoteDto>;

/** An order of the lead that the dealer credit check holds. */
export const ConvertingOrderDto = z
  .object({
    id: IdSchema,
    soNo: z.string(),
    heldAt: z.iso.datetime(),
    grandTotal: MoneySchema,
  })
  .strict();
export type ConvertingOrderDto = z.infer<typeof ConvertingOrderDto>;

/** One lead on the converter's board, with the facts the rules read. */
export const ConvertingLeadDto = z
  .object({
    opportunityId: IdSchema,
    entityId: EntityIdSchema,
    accountId: IdSchema,
    customerName: z.string(),
    village: z.string().nullable(),
    segment: SegmentSchema,
    pipelineName: z.string(),
    stageId: IdSchema,
    /** The stage's key, which the same stage of every pipeline shares. */
    stageKey: z.string(),
    stageName: z.string(),
    stagePosition: z.number().int(),
    /** The lead's stage is Qualified or past it, so a quote is the next thing it needs. */
    needsQuote: z.boolean(),
    state: OpportunityStateSchema,
    score: z.number().int(),
    stageSince: z.iso.datetime(),
    /** The owner's earliest open callback, due or not; null when none is set. */
    nextCall: z.object({ kind: TaskKindSchema, dueAt: z.iso.datetime() }).strict().nullable(),
    sizing: ConvertingSizingStateSchema,
    /** A pump's standard HP or a rooftop system's kWp, from today's engine; null without one. */
    size: z
      .object({ kind: SizingKindSchema, hp: z.number().nullable(), kwp: z.number().nullable() })
      .strict()
      .nullable(),
    /** What the size still lacks for a quote of this kind of work; null when it lacks nothing. */
    sizeGap: QuoteGapSchema.nullable(),
    quote: ConvertingQuoteDto.nullable(),
    /** A quote can be made now by the person who reads the board; false when they may not quote. */
    quoteReady: z.boolean(),
    heldOrder: ConvertingOrderDto.nullable(),
  })
  .strict();
export type ConvertingLeadDto = z.infer<typeof ConvertingLeadDto>;

/** Why a lead is on the next-best-action list, most urgent kind first. */
export const NextActionRuleSchema = z.enum([
  'callback_due',
  'quote_expiring',
  'order_held',
  'quote_ready',
  'sizing_missing',
]);
export type NextActionRule = z.infer<typeof NextActionRuleSchema>;

/** The part of the lead's workspace a row opens. */
export const ConvertingPanelSchema = z.enum(['calls', 'sizing', 'quote', 'order']);
export type ConvertingPanel = z.infer<typeof ConvertingPanelSchema>;

/** One row of the list: a lead, the rule that put it there, and the time the rule is about. */
export const NextActionDto = z
  .object({
    opportunityId: IdSchema,
    entityId: EntityIdSchema,
    customerName: z.string(),
    rule: NextActionRuleSchema,
    panel: ConvertingPanelSchema,
    /** The callback's due time, the quote's last day or the hold's time; null for a lead that waits for its quote or its size. */
    at: z.iso.datetime().nullable(),
  })
  .strict();
export type NextActionDto = z.infer<typeof NextActionDto>;

/** The converter's board and the list the rules make from it, read as of one moment. */
export const ConvertingBoardDto = z
  .object({
    asOf: z.iso.datetime(),
    leads: z.array(ConvertingLeadDto),
    actions: z.array(NextActionDto),
    /** More leads than the board reads; the newest changes are shown. */
    truncated: z.boolean(),
  })
  .strict();
export type ConvertingBoardDto = z.infer<typeof ConvertingBoardDto>;

/** Converting's team, of the whole request or of one company. */
export const ConvertingTeamInput = z.object({ entityId: EntityIdSchema.optional() }).strict();
export type ConvertingTeamInput = z.input<typeof ConvertingTeamInput>;

const Count = z.number().int().min(0);

/**
 * One converter of the team, counted as their own board counts them: a lead is in `late`, `held` or
 * `unsized` when the board's list has a row of that rule for it, so it can be in more than one.
 */
export const ConverterDto = z
  .object({
    userId: IdSchema,
    name: z.string(),
    entityId: EntityIdSchema,
    presence: CallerPresenceSchema,
    /** Leads whose call back is due (`callback_due`). */
    late: Count,
    /** Since when the oldest of those calls is due; null with none. */
    lateSince: z.iso.datetime().nullable(),
    /** Leads with an order the credit check holds (`order_held`). */
    held: Count,
    /** Leads that need a size before their quote (`sizing_missing`). */
    unsized: Count,
    /** Leads whose live quote runs out within `QUOTES_ENDING_DAYS`. */
    quotesEnding: Count,
    /** The open leads they look after, of those the reader can see. */
    openLeads: Count,
    /** The most open leads they take from the handover; null where no limit is set. */
    maxOpen: z.number().int().min(1).nullable(),
  })
  .strict();
export type ConverterDto = z.infer<typeof ConverterDto>;

/** How far ahead the team's view looks for quotes that run out, in days. */
export const QUOTES_ENDING_DAYS = 7;

export const ConvertingTeamDto = z
  .object({ asOf: z.iso.datetime(), people: z.array(ConverterDto) })
  .strict();
export type ConvertingTeamDto = z.infer<typeof ConvertingTeamDto>;
