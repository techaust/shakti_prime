import { z } from 'zod';
import {
  CustomerLanguageSchema,
  OpportunityLostReasonSchema,
  OpportunityNurtureReasonSchema,
  OpportunityStateSchema,
  SegmentSchema,
  StageExitFieldSchema,
  TaskKindSchema,
} from '../../crm/enums';
import { DispositionNextActionSchema } from '../../crm/config';
import { DispositionDto } from './config';
import { CallerPresenceSchema } from './handover';
import { ActivityDto } from '../../dto/customer';
import { SearchTextSchema } from '../../dto/search';
import { EntityIdSchema, IdSchema } from '../../ids';

/**
 * The Cold Caller workspace (docs/03-roadmap-appendix/phase1.md §7.2, PRD TEL-01): the `calls` log, the
 * `calls.log` command, the caller's queue and the team lead's view of the team's queues. Every
 * Phase 1 call is dialled by hand on a phone outside the system; click-to-dial is Phase 2.
 */

/** Which way a call went (`calls.direction`). */
export const CallDirectionSchema = z.enum(['outbound', 'inbound']);
export type CallDirection = z.infer<typeof CallDirectionSchema>;

/**
 * The line a call used (`calls.number_series`): a DLT 140 (promotional) or 160 (service) number
 * of the dialler, an inbound virtual number, or `manual`, a call dialled by hand on a phone
 * outside the system, as every Phase 1 call is.
 */
export const CallNumberSeriesSchema = z.enum(['manual', '140', '160', 'inbound']);
export type CallNumberSeries = z.infer<typeof CallNumberSeriesSchema>;

/** The longest call a caller may log, in seconds: four hours. */
export const CALL_DURATION_MAX_SECONDS = 4 * 60 * 60;

/** How far ahead a callback may be set, in days. */
export const CALLBACK_MAX_DAYS = 90;

const LeadRef = { entityId: EntityIdSchema, opportunityId: IdSchema };

/**
 * `calls.log`: a call the caller just made to a lead, with its outcome. What else the outcome
 * needs depends on its next step: a callback time (`callback`), a reason for losing the lead
 * (`not_interested`, `wrong_number`) or for parking it (`nurture`); the command refuses a missing
 * one with its reason.
 */
export const LogCallInput = z
  .object({
    ...LeadRef,
    dispositionId: IdSchema,
    durationSeconds: z.number().int().min(0).max(CALL_DURATION_MAX_SECONDS).optional(),
    /**
     * When the call started: the server's time of the dial (`DialNumberDto.dialledAt`), which the
     * workspace sends back (DOM-6). Calling hours are checked on it, never later than now less the
     * duration, and the call keeps it. Left out, the call started its duration before now.
     */
    startedAt: z.iso.datetime({ offset: true }).optional(),
    callbackAt: z.iso.datetime({ offset: true }).optional(),
    lostReason: OpportunityLostReasonSchema.optional(),
    nurtureReason: OpportunityNurtureReasonSchema.optional(),
    /**
     * The click-to-dial call this log is of (`calls.call.dial`): its start and length then come
     * from the provider's call, not from the screen, and the call keeps its line (140 or 160).
     */
    providerCallId: IdSchema.optional(),
  })
  .strict();
export type LogCallInput = z.infer<typeof LogCallInput>;

/** A logged call. Strict. */
export const CallDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    opportunityId: IdSchema,
    callerId: IdSchema,
    direction: CallDirectionSchema,
    numberSeries: CallNumberSeriesSchema,
    dispositionId: IdSchema,
    attemptNo: z.number().int().min(1),
    startedAt: z.iso.datetime(),
    durationS: z.number().int().min(0).nullable(),
  })
  .strict();
export type CallDto = z.infer<typeof CallDto>;

/** What `calls.log` answers: the call, what it did to the lead and the next call it set, if any. */
export const LogCallResultDto = z
  .object({
    call: CallDto,
    nextAction: DispositionNextActionSchema,
    leadState: OpportunityStateSchema,
    stageId: IdSchema,
    /** The next call the outcome set: a callback, a retry or the first nurture call. */
    nextCall: z.object({ kind: TaskKindSchema, dueAt: z.iso.datetime() }).strict().nullable(),
    /** The unanswered attempts ran out, so the lead moved to nurture. */
    attemptsUsedUp: z.boolean(),
  })
  .strict();
export type LogCallResultDto = z.infer<typeof LogCallResultDto>;

/** Why a lead stands where it does in the queue, first to last. */
export const CallQueueReasonSchema = z.enum([
  'call_due',
  'nurture_due',
  'first_call_late',
  'not_called',
  'to_call',
]);
export type CallQueueReason = z.infer<typeof CallQueueReasonSchema>;

/**
 * The queue's two views: `now`, the leads to call at once, and `later`, those with a call set for
 * later today (IST), earliest first.
 */
export const CallQueueViewSchema = z.enum(['now', 'later']);
export type CallQueueView = z.infer<typeof CallQueueViewSchema>;

/**
 * A caller's queue, a page at a time. `callerId` names a member of the team for a team lead (it
 * needs `calls.log` at team scope or wider); left out, the caller's own queue.
 */
export const ListCallQueueInput = z
  .object({
    entityId: EntityIdSchema.optional(),
    callerId: IdSchema.optional(),
    view: CallQueueViewSchema.default('now'),
    cursor: z.string().max(512).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();
export type ListCallQueueInput = z.input<typeof ListCallQueueInput>;

/** One lead in a queue. Phones show only their last four digits. */
export const CallQueueItemDto = z
  .object({
    opportunityId: IdSchema,
    entityId: EntityIdSchema,
    accountId: IdSchema,
    customerName: z.string(),
    village: z.string().nullable(),
    phoneLast4: z.string().nullable(),
    segment: SegmentSchema,
    stageName: z.string(),
    state: OpportunityStateSchema,
    score: z.number().int(),
    createdAt: z.iso.datetime(),
    reason: CallQueueReasonSchema,
    /** When the call falls due, for `call_due` and `nurture_due`: later today in the view `later`. */
    dueAt: z.iso.datetime().nullable(),
    /** Unanswered attempts in a row so far. */
    attempts: z.number().int().min(0),
    lastCallAt: z.iso.datetime().nullable(),
    /** A contact of the customer withdrew consent to calls: the lead cannot be called. */
    consentWithdrawn: z.boolean(),
    /** The number is on the do-not-disturb list, by any record that holds it (`app.phone_on_dnd()`). */
    onDnd: z.boolean(),
  })
  .strict();
export type CallQueueItemDto = z.infer<typeof CallQueueItemDto>;

export const CallQueuePageDto = z
  .object({
    items: z.array(CallQueueItemDto),
    nextCursor: z.string().nullable(),
    /** How many leads each view holds in all, whatever page or view is read. */
    counts: z.object({ now: z.number().int().min(0), later: z.number().int().min(0) }).strict(),
    /** The moment the queue was read at; the next page reads as of the same moment. */
    asOf: z.iso.datetime(),
  })
  .strict();
export type CallQueuePageDto = z.infer<typeof CallQueuePageDto>;

/**
 * What pressing an outcome does to the lead, worked out for the lead as it stands
 * (`outcomeEffect()` in the domain, by the rules `calls.call.log` follows):
 * - `asks_time`: the caller picks when to call back;
 * - `calls_again`: the next attempt is set for `at`;
 * - `follow_up_later`: the last attempt is used, so the lead goes to Follow up later, first called
 *   at `at`; `asks_follow_up_reason` does the same once the caller gives a reason;
 * - `keeps_follow_up`: a lead already in Follow up later stays there, next called at `at` (null
 *   when no call of it is left);
 * - `qualifies`: the lead moves to Qualified; `stays_qualified`: it is there or past it already;
 * - `closes`: the lead is closed as lost once the caller gives a reason.
 */
export const OutcomeEffectSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('asks_time') }).strict(),
  z.object({ kind: z.literal('calls_again'), at: z.iso.datetime() }).strict(),
  z.object({ kind: z.literal('follow_up_later'), at: z.iso.datetime().nullable() }).strict(),
  z.object({ kind: z.literal('asks_follow_up_reason'), at: z.iso.datetime().nullable() }).strict(),
  z.object({ kind: z.literal('keeps_follow_up'), at: z.iso.datetime().nullable() }).strict(),
  z.object({ kind: z.literal('qualifies') }).strict(),
  z.object({ kind: z.literal('stays_qualified') }).strict(),
  z.object({ kind: z.literal('closes') }).strict(),
]);
export type OutcomeEffect = z.infer<typeof OutcomeEffectSchema>;

/** An outcome the caller may press, with what it does to this lead now. */
export const CallOutcomeDto = DispositionDto.extend({ effect: OutcomeEffectSchema }).strict();
export type CallOutcomeDto = z.infer<typeof CallOutcomeDto>;

/** The lead open in the workspace. */
export const LoadCallLeadInput = z.object(LeadRef).strict();
export type LoadCallLeadInput = z.infer<typeof LoadCallLeadInput>;

/** One exit rule of the lead's stage and whether the lead meets it. */
export const ExitCheckDto = z.object({ field: StageExitFieldSchema, met: z.boolean() }).strict();
export type ExitCheckDto = z.infer<typeof ExitCheckDto>;

/** Everything the workspace shows of one lead. Phones show only their last four digits. */
export const CallLeadDto = z
  .object({
    opportunityId: IdSchema,
    entityId: EntityIdSchema,
    accountId: IdSchema,
    state: OpportunityStateSchema,
    customerName: z.string(),
    contactName: z.string().nullable(),
    /** The script variant the customer's calls use (ADR 0014). */
    language: CustomerLanguageSchema,
    segment: SegmentSchema,
    pipelineName: z.string(),
    stageName: z.string(),
    score: z.number().int(),
    village: z.string().nullable(),
    district: z.string().nullable(),
    phoneLast4: z.string().nullable(),
    consentWithdrawn: z.boolean(),
    /** The caller may log a call on this lead (`calls.log` covers it and it is open or nurtured). */
    canLog: z.boolean(),
    /** What the current stage asks before the lead can move on. */
    exitChecks: z.array(ExitCheckDto),
    dispositions: z.array(CallOutcomeDto),
    attempts: z.number().int().min(0),
    maxAttempts: z.number().int().min(1),
    nextCall: z.object({ kind: TaskKindSchema, dueAt: z.iso.datetime() }).strict().nullable(),
    recentActivity: z.array(ActivityDto),
  })
  .strict();
export type CallLeadDto = z.infer<typeof CallLeadDto>;

/** The number to dial for a lead, shown only inside calling hours and with consent in force. */
export const DialNumberInput = z.object(LeadRef).strict();
export type DialNumberInput = z.infer<typeof DialNumberInput>;

/**
 * The number to dial, and when the server showed it: the call's start the workspace sends back
 * when the call is logged (DOM-6), on the server's clock rather than the device's.
 */
export const DialNumberDto = z.object({ e164: z.string(), dialledAt: z.iso.datetime() }).strict();
export type DialNumberDto = z.infer<typeof DialNumberDto>;

/** The workspace's search (`/`): the caller's leads by name, village or the phone's last digits. */
export const SearchCallLeadsInput = z.object({ q: SearchTextSchema }).strict();
export type SearchCallLeadsInput = z.input<typeof SearchCallLeadsInput>;

/** The team lead's view: the queue of each caller of the team. */
export const ListTeamQueuesInput = z.object({ entityId: EntityIdSchema.optional() }).strict();
export type ListTeamQueuesInput = z.input<typeof ListTeamQueuesInput>;

export const TeamQueueDto = z
  .object({
    callerId: IdSchema,
    callerName: z.string(),
    entityId: EntityIdSchema,
    /** Leads waiting in the caller's queue now. */
    waiting: z.number().int().min(0),
    /** Of those, callbacks, retries and nurture calls that are due. */
    due: z.number().int().min(0),
    /** Of those, new leads whose first call is late. */
    late: z.number().int().min(0),
    /** Since when the oldest of the due calls and the late first calls waits; null with none. */
    behindSince: z.iso.datetime().nullable(),
    /** Calls the caller logged today (IST). */
    callsToday: z.number().int().min(0),
    /** The caller's target of calls for a day; null when none is set, or the reader may not see it. */
    dailyTarget: z.number().min(0).nullable(),
    /** The caller's own word on whether they take new leads now. */
    presence: CallerPresenceSchema,
  })
  .strict();
export type TeamQueueDto = z.infer<typeof TeamQueueDto>;

/** The open leads nobody looks after in one company: how many, and when the oldest came in. */
export const UnownedLeadsDto = z
  .object({
    entityId: EntityIdSchema,
    leads: z.number().int().min(0),
    oldestAt: z.iso.datetime().nullable(),
  })
  .strict();
export type UnownedLeadsDto = z.infer<typeof UnownedLeadsDto>;

/** Calling's team as its lead opens it: the leads nobody has, and everybody's queue. */
export const CallingTeamDto = z
  .object({
    asOf: z.iso.datetime(),
    unowned: z.array(UnownedLeadsDto),
    people: z.array(TeamQueueDto),
  })
  .strict();
export type CallingTeamDto = z.infer<typeof CallingTeamDto>;
