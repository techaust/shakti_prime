import { z } from 'zod';
import { CallOutcomeDto, ExitCheckDto } from '../commands/crm/calls';
import {
  CustomerLanguageSchema,
  OpportunityLostReasonSchema,
  OpportunityNurtureReasonSchema,
  OpportunityStateSchema,
  SegmentSchema,
  StageKindSchema,
  TaskKindSchema,
} from '../crm/enums';
import { SizingKindSchema } from '../crm/sizing';
import { EntityIdSchema, IdSchema } from '../ids';
import {
  ConvertingOrderDto,
  ConvertingQuoteDto,
  ConvertingSizingStateSchema,
  NextActionRuleSchema,
  QuoteGapSchema,
} from './converting';
import { ActivityDto } from './customer';

/**
 * A lead's own page (`/leads/[entityId]/[opportunityId]`): one lead as everyone who may see leads
 * reads it, with what each reader may do on it. Never a full phone number, a cost or a margin.
 */

/** The most quotes of a lead its page lists: the live ones, then the newest. */
export const LEAD_PAGE_QUOTES = 10;

export const LoadLeadPageInput = z
  .object({ entityId: EntityIdSchema, opportunityId: IdSchema })
  .strict();
export type LoadLeadPageInput = z.infer<typeof LoadLeadPageInput>;

/** Who looks after a customer whose lead the reader has just handed on. */
export const LoadCustomerHolderInput = z
  .object({ entityId: EntityIdSchema, accountId: IdSchema })
  .strict();
export type LoadCustomerHolderInput = z.infer<typeof LoadCustomerHolderInput>;

/** `name` is null while it is the reader, someone whose customers they may change, or nobody. */
export const CustomerHolderDto = z.object({ name: z.string().nullable() }).strict();
export type CustomerHolderDto = z.infer<typeof CustomerHolderDto>;

/** One stage of the line a lead moves along, or where it ended. */
export const LeadStageDto = z
  .object({
    id: IdSchema,
    key: z.string(),
    name: z.string(),
    kind: StageKindSchema,
    /** The lead got here: it stands at this stage, or passed it on the way. */
    reached: z.boolean(),
    current: z.boolean(),
    /** When it last came here; null when nobody recorded it, and for a stage still ahead. */
    reachedAt: z.iso.datetime().nullable(),
  })
  .strict();
export type LeadStageDto = z.infer<typeof LeadStageDto>;

/**
 * What the lead waits for, one thing: a person to look after it (`owner`), what the converters'
 * list would say (`NextActionRule`), its first call, a call that is set, the customer's answer to
 * a quote, or the next call of Follow up later.
 */
export const LeadWaitKindSchema = z.enum([
  'owner',
  ...NextActionRuleSchema.options,
  'first_call',
  'call_set',
  'quote_answer',
  'follow_up',
]);
export type LeadWaitKind = z.infer<typeof LeadWaitKindSchema>;

export const LeadWaitDto = z
  .object({
    kind: LeadWaitKindSchema,
    /**
     * The time it is about: when the enquiry came for `owner` and `first_call`, the call's time,
     * the quote's last day or the hold's time; null for a quote or a size to make.
     */
    at: z.iso.datetime().nullable(),
    /** The pipeline's limit for the first call has passed, where the company set one. */
    late: z.boolean(),
  })
  .strict();
export type LeadWaitDto = z.infer<typeof LeadWaitDto>;

/**
 * Whether a quote can be made for the lead now, and what is missing when it cannot. `later` is a
 * lead in Follow up later, which is not closed and waits for its next call.
 */
export const LeadQuoteReadinessDto = z
  .object({
    state: z.enum(['ready', 'missing', 'too_early', 'quoted', 'later', 'closed']),
    gaps: z.array(QuoteGapSchema),
  })
  .strict();
export type LeadQuoteReadinessDto = z.infer<typeof LeadQuoteReadinessDto>;

/** The newest of the last call logged and the customer's last chat message. */
export const LeadLastContactDto = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('call'),
      at: z.iso.datetime(),
      outcome: z.string(),
      callerName: z.string().nullable(),
    })
    .strict(),
  z.object({ kind: z.literal('message'), at: z.iso.datetime() }).strict(),
]);
export type LeadLastContactDto = z.infer<typeof LeadLastContactDto>;

const Count = z.number().int().min(0);

export const LeadPageDto = z
  .object({
    opportunityId: IdSchema,
    entityId: EntityIdSchema,
    accountId: IdSchema,
    state: OpportunityStateSchema,
    customerName: z.string(),
    contactName: z.string().nullable(),
    /** The language the customer speaks. */
    language: CustomerLanguageSchema,
    village: z.string().nullable(),
    district: z.string().nullable(),
    phoneLast4: z.string().nullable(),
    consentWithdrawn: z.boolean(),
    segment: SegmentSchema,
    pipelineName: z.string(),
    stageId: IdSchema,
    stageName: z.string(),
    score: z.number().int(),
    createdAt: z.iso.datetime(),
    /** Where the lead came from, by the source's name; null when nobody recorded it. */
    source: z.string().nullable(),
    /** Who looks after the lead. */
    /** Who looks after the lead, and whether that is the reader. */
    owner: z
      .object({ id: IdSchema, name: z.string().nullable(), isReader: z.boolean() })
      .strict()
      .nullable(),
    /** The open stages in order, then Won or Lost once the lead ended there. */
    stages: z.array(LeadStageDto),
    waitsFor: LeadWaitDto.nullable(),
    /** Why the lead was closed as lost; null while it is not. */
    lostReason: OpportunityLostReasonSchema.nullable(),
    /** Why the lead is in Follow up later; null while it is not. */
    nurtureReason: OpportunityNurtureReasonSchema.nullable(),
    /** The last moment a lost lead can be opened again; null when it cannot. */
    reopenUntil: z.iso.datetime().nullable(),
    sizing: ConvertingSizingStateSchema,
    size: z
      .object({ kind: SizingKindSchema, hp: z.number().nullable(), kwp: z.number().nullable() })
      .strict()
      .nullable(),
    sizeGap: QuoteGapSchema.nullable(),
    /** At most `LEAD_PAGE_QUOTES`: a draft or a sent one first, then the newest. */
    quotes: z.array(ConvertingQuoteDto).max(LEAD_PAGE_QUOTES),
    /** Null for a reader who may not make quotes on this lead. */
    readiness: LeadQuoteReadinessDto.nullable(),
    heldOrder: ConvertingOrderDto.nullable(),
    /** A quote is accepted or an order confirmed, so the lead can be marked as won. */
    sold: z.boolean(),
    nextCall: z.object({ kind: TaskKindSchema, dueAt: z.iso.datetime() }).strict().nullable(),
    lastContact: LeadLastContactDto.nullable(),
    counts: z.object({ sizes: Count, calls: Count, chats: Count }).strict(),
    /** What the stage asks before the lead can move on. */
    exitChecks: z.array(ExitCheckDto),
    /** The outcomes a call can have, each with what it does; empty for a reader who logs none. */
    dispositions: z.array(CallOutcomeDto),
    attempts: Count,
    maxAttempts: z.number().int().min(1),
    /** The last things that passed between the customer and us: calls, enquiries and notes. */
    recentActivity: z.array(ActivityDto),
    /** What the reader may do on this lead as it stands. */
    can: z
      .object({
        /** Call the customer and log the call. */
        log: z.boolean(),
        /** Move the lead, follow it up later, close it or open it again. */
        write: z.boolean(),
        /** Give it to someone else. */
        assign: z.boolean(),
        /** Make a quote for it. */
        quote: z.boolean(),
        /** Answer a chat the customer has. */
        message: z.boolean(),
      })
      .strict(),
  })
  .strict();
export type LeadPageDto = z.infer<typeof LeadPageDto>;
