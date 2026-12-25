import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../ids';
import { WhatsAppMilestoneOutcomeSchema } from '../whatsapp';
import { ProposeSlotInput } from './schedule';

/**
 * Visit booking and the customer's messages (J9, docs/03-roadmap-appendix/phase4.md §8.2, PRD
 * PRJ-04): a person books a visit from the slot finder's free times; the WhatsApp Concierge offers
 * the chat's customer up to three of them and records the one they pick as a proposed visit, which
 * a person confirms on the board; the customer is told when a visit is confirmed and reminded the
 * day before.
 */

/** The most free times one offer holds. */
export const VISIT_OFFER_MAX = 3;

/**
 * `projects.visit.book`: a person books one of the slot finder's free times for a project's step
 * (or any time they choose) in one save: J5's `projects.slot.propose`, then `.confirm`, each with
 * its own conflict check; saving over a conflict takes the person's reason, as on the board.
 */
export const BookVisitInput = ProposeSlotInput;
export type BookVisitInput = z.input<typeof BookVisitInput>;

/**
 * `projects.visit.offer`: the Concierge's tool asks the slot finder for up to three free times for
 * the current step of a project of the chat's own customer, in the chat's company, and keeps them
 * as one offer. The project is one the run read for the chat (`app.visit_projects()`), never one
 * named in the customer's words.
 */
export const OfferVisitInput = z
  .object({ entityId: EntityIdSchema, threadId: IdSchema, projectId: IdSchema })
  .strict();
export type OfferVisitInput = z.input<typeof OfferVisitInput>;

/** One free time of an offer, at its place (1 to 3) in the offer the customer reads. */
export const VisitOfferDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    threadId: IdSchema,
    projectId: IdSchema,
    milestoneId: IdSchema,
    /** The offer the time belongs to: every time offered in one answer. */
    batchId: IdSchema,
    position: z.number().int().min(1).max(VISIT_OFFER_MAX),
    engineerId: IdSchema,
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    /** After this the time can no longer be picked; a new offer is made. */
    expiresAt: z.iso.datetime(),
    /** When the customer's pick made it a proposed visit, and which. */
    chosenAt: z.iso.datetime().nullable(),
    slotId: IdSchema.nullable(),
  })
  .strict();
export type VisitOfferDto = z.infer<typeof VisitOfferDto>;

/** An offer as made: its times by place; none when the finder found no free time. */
export const VisitOffersDto = z
  .object({ batchId: IdSchema.nullable(), offers: z.array(VisitOfferDto).max(VISIT_OFFER_MAX) })
  .strict();
export type VisitOffersDto = z.infer<typeof VisitOffersDto>;

/**
 * `projects.visit.propose`: the Concierge's tool records the time the customer picked, by the
 * offer's own id (which the run finds from the place the customer named, 1 to 3), as a proposed
 * visit by the agent. Nothing of the customer's words gives a date, time, engineer or project.
 */
export const ProposeVisitInput = z
  .object({ entityId: EntityIdSchema, threadId: IdSchema, offerId: IdSchema })
  .strict();
export type ProposeVisitInput = z.input<typeof ProposeVisitInput>;

/**
 * `projects.visit.bind`: the Concierge's run binds what its tool made to the reply that speaks of
 * it (the reply's agent action), once the run recorded that reply: the offer (`batchId`) to the
 * reply that carries its times, a time of it being picked only once that very reply was sent to the
 * customer; or the visit picked (`slotId`) to the reply that gives thanks for it. Neither reply is
 * sent once the project has ended.
 */
const VisitReplyRef = { entityId: EntityIdSchema, threadId: IdSchema, actionId: IdSchema };
export const BindVisitOfferInput = z.union([
  z.object({ ...VisitReplyRef, batchId: IdSchema }).strict(),
  z.object({ ...VisitReplyRef, slotId: IdSchema }).strict(),
]);
export type BindVisitOfferInput = z.input<typeof BindVisitOfferInput>;

/** How many times of the offer were bound, or the one picked (none when already bound). */
export const VisitOfferBoundDto = z
  .object({ actionId: IdSchema, bound: z.number().int().min(0) })
  .strict();
export type VisitOfferBoundDto = z.infer<typeof VisitOfferBoundDto>;

/** Where one reminder batch reached: the last visit it read, by start. */
export const VisitReminderCursor = z
  .object({ startsAt: z.iso.datetime(), slotId: IdSchema })
  .strict();
export type VisitReminderCursor = z.infer<typeof VisitReminderCursor>;

/**
 * `projects.visit.remind`: one batch of a company's visits due their reminder (the platform's),
 * after the place the batch before reached (`after`, none for the first).
 */
export const RemindVisitsInput = z
  .object({ entityId: EntityIdSchema, after: VisitReminderCursor.nullable().default(null) })
  .strict();
export type RemindVisitsInput = z.input<typeof RemindVisitsInput>;

const Count = z.number().int().min(0);

/**
 * What one batch of reminders did: queued on the customer's chat, held (the template not approved,
 * WA-01), or not sent (no map, no chat, opted out, no consent, already sent, moved meanwhile), and
 * where the next batch starts (null when no visit is left).
 */
export const VisitRemindersDto = z
  .object({
    queued: Count,
    held: Count,
    notSent: Count,
    next: VisitReminderCursor.nullable(),
  })
  .strict();
export type VisitRemindersDto = z.infer<typeof VisitRemindersDto>;

/** `projects.visit.offers` (a read): the visit times the assistant offered on one chat. */
export const ThreadVisitOffersInput = z
  .object({ entityId: EntityIdSchema, threadId: IdSchema })
  .strict();
export type ThreadVisitOffersInput = z.input<typeof ThreadVisitOffersInput>;

/**
 * One time the assistant offered on a chat, as the chat shows it: its place, when, the project (its
 * number only when the viewer reads the project), whether the customer picked it, and the state of
 * the visit the pick made (null when the viewer does not read it).
 */
export const ThreadVisitOfferDto = z
  .object({
    id: IdSchema,
    batchId: IdSchema,
    position: z.number().int().min(1).max(VISIT_OFFER_MAX),
    projectId: IdSchema,
    projectNo: z.string().nullable(),
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    offeredAt: z.iso.datetime(),
    expiresAt: z.iso.datetime(),
    chosenAt: z.iso.datetime().nullable(),
    slotId: IdSchema.nullable(),
    slotState: z.enum(['proposed', 'confirmed', 'done', 'cancelled']).nullable(),
    /**
     * Whether the reply that carries the offer's times was sent to the customer and did not fail;
     * false in Shadow, for a discarded draft, or before a person sends it.
     */
    replySent: z.boolean(),
  })
  .strict();
export type ThreadVisitOfferDto = z.infer<typeof ThreadVisitOfferDto>;

/** The chat's newest offers, newest first, each with its times by place (at most three offers). */
export const ThreadVisitOffersDto = z.object({ offers: z.array(ThreadVisitOfferDto) }).strict();
export type ThreadVisitOffersDto = z.infer<typeof ThreadVisitOffersDto>;

/** The project a visit is about to be booked or moved for. */
export const VisitBookedCheckInput = z
  .object({ entityId: EntityIdSchema, projectId: IdSchema })
  .strict();
export type VisitBookedCheckInput = z.input<typeof VisitBookedCheckInput>;

/**
 * Whether the customer would be told on WhatsApp of a visit of the project booked or moved now, as
 * the queue would answer (`app.visit_booked_check()`): `queued`, or why not, and nothing else of
 * them. What the form says before it is saved.
 */
export const VisitBookedAnswerSchema = WhatsAppMilestoneOutcomeSchema.extract([
  'queued',
  'not_mapped',
  'held',
  'no_chat',
  'opted_out',
  'no_consent',
]);
export type VisitBookedAnswer = z.infer<typeof VisitBookedAnswerSchema>;
export const VisitBookedCheckDto = z.object({ answer: VisitBookedAnswerSchema }).strict();
export type VisitBookedCheckDto = z.infer<typeof VisitBookedCheckDto>;

/**
 * What `projects.visit.people_changed` carries: whom a confirmed visit was taken from, each once,
 * and who joined it with their crew. Ids and the time only.
 */
export const VisitPeopleChangedPayload = z
  .object({
    projectId: IdSchema,
    startsAt: z.iso.datetime(),
    left: z.array(IdSchema).max(100),
    joined: z.array(IdSchema).max(100),
  })
  .strict();
export type VisitPeopleChangedPayload = z.infer<typeof VisitPeopleChangedPayload>;

/**
 * What `projects.visit.cancelled` carries: who cancelled the confirmed visit (null for the
 * platform, whose project ended with its order) and, on the last event of the act, every confirmed
 * visit it cancelled, by start, so the customer is told once of them all. The other events of the
 * act have none. The start is the visit's own; the time the customer was told can be another one,
 * so whether it has come is the visit worker's to say.
 */
export const VisitCancelledPayload = z
  .object({
    projectId: IdSchema,
    cancelledBy: IdSchema.nullable(),
    visits: z.array(z.object({ slotId: IdSchema, startsAt: z.iso.datetime() }).strict()),
  })
  .strict();
export type VisitCancelledPayload = z.infer<typeof VisitCancelledPayload>;

/** The project whose confirmed visit is about to be cancelled, or all of them with its end. */
export const VisitCancelCheckInput = z
  .object({
    entityId: EntityIdSchema,
    projectId: IdSchema,
    slotId: IdSchema.nullable().default(null),
  })
  .strict();
export type VisitCancelCheckInput = z.input<typeof VisitCancelCheckInput>;

/**
 * Whether the customer would be told on WhatsApp of a project's confirmed visit cancelled now, as
 * the queue would answer (`app.visit_cancel_check()`): `queued`, or why not, and nothing else of
 * them. What the question before a cancel says. `not_due`: the time they were told has passed.
 */
export const VisitCancelAnswerSchema = WhatsAppMilestoneOutcomeSchema.extract([
  'queued',
  'not_due',
  'not_mapped',
  'held',
  'no_chat',
  'opted_out',
  'no_consent',
]);
export type VisitCancelAnswer = z.infer<typeof VisitCancelAnswerSchema>;
export const VisitCancelCheckDto = z.object({ answer: VisitCancelAnswerSchema }).strict();
export type VisitCancelCheckDto = z.infer<typeof VisitCancelCheckDto>;
