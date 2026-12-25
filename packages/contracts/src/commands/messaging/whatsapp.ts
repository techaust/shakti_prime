import { z } from 'zod';
import { MessagingRefusalSchema, WhatsAppTemplateNameSchema } from '../../api/messaging';
import { WHATSAPP_RECORDING_TYPES } from '../../api/files';
import { ChannelProviderRefSchema } from '../org/channels';
import { EntityIdSchema, IdSchema } from '../../ids';
import {
  WHATSAPP_PERSON_HANDOFF_REASONS,
  WhatsAppBodySchema,
  WhatsAppButtonPayloadSchema,
  WhatsAppDeliveryStatusSchema,
  WhatsAppHandoffReasonSchema,
  WhatsAppInboundKindSchema,
  WhatsAppMessageStatusSchema,
  WhatsAppProviderMessageIdSchema,
  WhatsAppTemplateButtonSchema,
  WhatsAppTemplateCategorySchema,
  WhatsAppTemplateHeaderSchema,
  WhatsAppTemplateLabelSchema,
  WhatsAppTemplateLanguageSchema,
  WhatsAppTemplateParamSchema,
  WhatsAppTemplatePurposeSchema,
  WhatsAppTemplateStatusSchema,
  WhatsAppTemplateValueSchema,
  WhatsAppThreadHandlerSchema,
  WhatsAppWaIdSchema,
  WhatsAppMilestoneOutcomeSchema,
  WhatsAppMilestoneSubjectSchema,
  WHATSAPP_LIVE_MILESTONES,
  WHATSAPP_VISIT_MILESTONES,
  WHATSAPP_SUBJECT_MILESTONES,
} from '../../whatsapp';

/**
 * The WhatsApp commands (docs/03-roadmap-appendix/phase2.md §6.1). A person's: send a message on a
 * thread, take a thread over or give it back to the assistant (`messaging.send`), register a
 * template (`messaging.templates.write`). The platform's (`system:workers`, the platform-only
 * `messaging.process`), each through one definer: record an inbound message, match a thread to its
 * customer, record a delivery status or a template's status, record a STOP or a hand-off, queue the
 * welcome or a STOP's confirmation, take a queued message to send it and record what came of it.
 */

// --- People -------------------------------------------------------------------------------------

/**
 * The chat as its composer showed it: the message that arrived last of all it had read, whoever
 * wrote it, null in one without any. That is the one with the greatest id (as text), and not the
 * last on the list: the list goes by `createdAt`, which for a customer's message is the time
 * WhatsApp gives it, so one that arrives late stands above a reply written before it came.
 * Only the command that a person sends from a chat is held to it.
 */
export const ChatAsRead = z.object({ newestMessageId: IdSchema.nullable() });
export type ChatAsRead = z.infer<typeof ChatAsRead>;

/** With a template, how the composer named it and what it asked for each of its values. */
export const TemplateChatAsRead = ChatAsRead.extend({
  templateLabel: z.string(),
  templateValues: z.array(z.string()),
});
export type TemplateChatAsRead = z.infer<typeof TemplateChatAsRead>;

/**
 * `messaging.message.send`: a person queues a message on a thread they may message: free text
 * inside the customer's 24-hour window (masked before it is stored), or a registered template
 * with its body values. The messaging worker sends it after its checks.
 */
export const SendWhatsAppMessageInput = z.discriminatedUnion('kind', [
  z
    .object({
      entityId: EntityIdSchema,
      threadId: IdSchema,
      kind: z.literal('text'),
      body: WhatsAppBodySchema,
      seen: ChatAsRead.strict().optional(),
    })
    .strict(),
  z
    .object({
      entityId: EntityIdSchema,
      threadId: IdSchema,
      kind: z.literal('template'),
      templateName: WhatsAppTemplateNameSchema,
      params: z.array(WhatsAppTemplateValueSchema).max(20).default([]),
      seen: TemplateChatAsRead.strict().optional(),
    })
    .strict(),
]);
export type SendWhatsAppMessageInput = z.input<typeof SendWhatsAppMessageInput>;

/** `messaging.thread.hand_off`: a person takes a thread over from the assistant, with the reason. */
export const HandOffWhatsAppThreadInput = z
  .object({
    entityId: EntityIdSchema,
    threadId: IdSchema,
    reason: z.enum(WHATSAPP_PERSON_HANDOFF_REASONS),
  })
  .strict();
export type HandOffWhatsAppThreadInput = z.input<typeof HandOffWhatsAppThreadInput>;

/** `messaging.thread.return_to_assistant`: a person gives a thread back to the assistant. */
export const ReturnWhatsAppThreadInput = z
  .object({ entityId: EntityIdSchema, threadId: IdSchema })
  .strict();
export type ReturnWhatsAppThreadInput = z.input<typeof ReturnWhatsAppThreadInput>;

/**
 * A registered template as its form showed it, or the question to change it. What Meta says of it is
 * not the form's, so its status is no part of it.
 */
export const WhatsAppTemplateAsRead = z.object({
  label: z.string(),
  category: WhatsAppTemplateCategorySchema,
  params: z.array(WhatsAppTemplateParamSchema),
  buttons: z.array(WhatsAppTemplateButtonSchema),
  header: WhatsAppTemplateHeaderSchema,
  purpose: WhatsAppTemplatePurposeSchema.nullable(),
});
export type WhatsAppTemplateAsRead = z.infer<typeof WhatsAppTemplateAsRead>;

/**
 * `messaging.template.register`: an Executive records a template as it was submitted to Meta for
 * the company: its name and language, category, what each body value stands for and its buttons.
 * Registering the same name and language again updates it; its status stays as Meta last
 * reported it, and a new template waits as `pending` until Meta's event. A template the platform
 * sends (`purpose`) takes the body values its purpose gives (`WHATSAPP_PURPOSE_VALUES`).
 */
export const RegisterWhatsAppTemplateInput = z
  .object({
    entityId: EntityIdSchema,
    name: WhatsAppTemplateNameSchema,
    label: WhatsAppTemplateLabelSchema,
    language: WhatsAppTemplateLanguageSchema.default('en'),
    category: WhatsAppTemplateCategorySchema,
    params: z.array(WhatsAppTemplateParamSchema).max(20).default([]),
    buttons: z.array(WhatsAppTemplateButtonSchema).max(10).default([]),
    header: WhatsAppTemplateHeaderSchema.default('none'),
    purpose: WhatsAppTemplatePurposeSchema.nullable().default(null),
    /**
     * Whether the person agreed to change the template already registered under this name; the
     * screen says false until then, and one it did not know of is refused, never changed.
     */
    change: z.boolean().default(true),
    /** The template registered under this name, as the form or its question showed it. */
    seen: WhatsAppTemplateAsRead.strict().optional(),
  })
  .strict();
export type RegisterWhatsAppTemplateInput = z.input<typeof RegisterWhatsAppTemplateInput>;

// --- The platform -------------------------------------------------------------------------------

/**
 * `messaging.inbound.record`: one inbound message from Meta's webhook. The company is the one whose
 * active WhatsApp number Meta names (`phoneNumberId`); `body` is the customer's text or a file's
 * caption, untrusted, masked before it is stored; `buttonPayload` a button reply's own id.
 */
export const RecordInboundWhatsAppInput = z
  .object({
    phoneNumberId: ChannelProviderRefSchema,
    waId: WhatsAppWaIdSchema,
    providerMessageId: WhatsAppProviderMessageIdSchema,
    kind: WhatsAppInboundKindSchema,
    body: WhatsAppBodySchema.nullable(),
    buttonPayload: WhatsAppButtonPayloadSchema.nullable(),
    sentAt: z.iso.datetime(),
    /** Who answers a thread this message opens: people while no assistant answers chats. */
    handledBy: WhatsAppThreadHandlerSchema,
    /**
     * The platform answers this message itself (STATUS, or a one-time code while one is waiting
     * on the chat), so `messaging.message.received` marks it and no agent drafts a reply.
     */
    platform: z.boolean().default(false),
  })
  .strict();
export type RecordInboundWhatsAppInput = z.input<typeof RecordInboundWhatsAppInput>;

/**
 * What the inbound record did: the thread and message, whether the message was a repeat (nothing
 * changed; the rest answers what the first delivery did, so a step it did not finish can run
 * again), whether it opened the thread (the welcome is due), the customer when one was matched
 * and how many of the company's customers hold the number, whether the number has opted out, who
 * answers the thread, and the file already kept for the message.
 */
export const InboundWhatsAppRecorded = z
  .object({
    entityId: EntityIdSchema,
    threadId: IdSchema,
    messageId: IdSchema,
    duplicate: z.boolean(),
    firstMessage: z.boolean(),
    accountId: IdSchema.nullable(),
    opportunityId: IdSchema.nullable(),
    holders: z.number().int().min(0),
    optedOut: z.boolean(),
    handledBy: WhatsAppThreadHandlerSchema,
    fileId: IdSchema.nullable(),
    /** A repeat of a message whose person was erased since: nothing more is done with it. */
    erased: z.boolean(),
  })
  .strict();
export type InboundWhatsAppRecorded = z.infer<typeof InboundWhatsAppRecorded>;

/**
 * `messaging.thread.match`: a thread matched to no customer is matched to the customer the lead
 * intake recorded for its number.
 */
export const MatchWhatsAppThreadInput = z
  .object({ entityId: EntityIdSchema, threadId: IdSchema, accountId: IdSchema })
  .strict();
export type MatchWhatsAppThreadInput = z.input<typeof MatchWhatsAppThreadInput>;

export const WhatsAppThreadMatched = z
  .object({
    threadId: IdSchema,
    accountId: IdSchema,
    opportunityId: IdSchema.nullable(),
    matched: z.boolean(),
  })
  .strict();
export type WhatsAppThreadMatched = z.infer<typeof WhatsAppThreadMatched>;

/** `messaging.status.record`: a delivery status Meta reported for a message the BOS sent. */
export const RecordWhatsAppStatusInput = z
  .object({
    providerMessageId: WhatsAppProviderMessageIdSchema,
    status: WhatsAppDeliveryStatusSchema,
    at: z.iso.datetime(),
    errorCode: z.number().int().min(0).max(2_147_483_647).nullable(),
  })
  .strict();
export type RecordWhatsAppStatusInput = z.input<typeof RecordWhatsAppStatusInput>;

/**
 * The message's status as it now stands; `changed` false for a repeated or late status, and
 * `known` false when Meta's id names no message of the companies.
 */
export const WhatsAppStatusRecorded = z
  .object({
    known: z.boolean(),
    messageId: IdSchema.nullable(),
    threadId: IdSchema.nullable(),
    entityId: EntityIdSchema.nullable(),
    status: WhatsAppMessageStatusSchema.nullable(),
    changed: z.boolean(),
  })
  .strict();
export type WhatsAppStatusRecorded = z.infer<typeof WhatsAppStatusRecorded>;

/** `messaging.template.record_status`: a template's status from Meta's template event. */
export const RecordWhatsAppTemplateStatusInput = z
  .object({
    name: WhatsAppTemplateNameSchema,
    language: WhatsAppTemplateLanguageSchema,
    status: WhatsAppTemplateStatusSchema,
  })
  .strict();
export type RecordWhatsAppTemplateStatusInput = z.input<typeof RecordWhatsAppTemplateStatusInput>;

export const WhatsAppTemplateStatusRecorded = z
  .object({ changed: z.number().int().min(0) })
  .strict();
export type WhatsAppTemplateStatusRecorded = z.infer<typeof WhatsAppTemplateStatusRecorded>;

/**
 * `messaging.opt_out.record`: the customer sent STOP on a thread, at `at`. `waId` is the number the
 * word came from, needed only when the chat was erased before the word was handled.
 */
export const RecordWhatsAppOptOutInput = z
  .object({
    entityId: EntityIdSchema,
    threadId: IdSchema,
    at: z.iso.datetime(),
    waId: WhatsAppWaIdSchema.optional(),
  })
  .strict();
export type RecordWhatsAppOptOutInput = z.input<typeof RecordWhatsAppOptOutInput>;

export const WhatsAppOptOutRecorded = z
  .object({
    threadId: IdSchema,
    optedOutAt: z.iso.datetime(),
    newly: z.boolean(),
    consentsWithdrawn: z.number().int().min(0),
  })
  .strict();
export type WhatsAppOptOutRecorded = z.infer<typeof WhatsAppOptOutRecorded>;

/** `messaging.opt_in.record`: the customer sent START on a thread, at `at`, as a STOP is recorded. */
export const RecordWhatsAppOptInInput = RecordWhatsAppOptOutInput;
export type RecordWhatsAppOptInInput = z.input<typeof RecordWhatsAppOptInInput>;

/** Whether the START took a STOP off, and how many withdrawn consents it gave again. */
export const WhatsAppOptInRecorded = z
  .object({
    threadId: IdSchema,
    newly: z.boolean(),
    consentsGiven: z.number().int().min(0),
  })
  .strict();
export type WhatsAppOptInRecorded = z.infer<typeof WhatsAppOptInRecorded>;

/**
 * `messaging.thread.record_hand_off`: the platform hands a thread to people: the customer's HUMAN,
 * the output filter's refusals, complaint words.
 */
export const RecordWhatsAppHandOffInput = z
  .object({ entityId: EntityIdSchema, threadId: IdSchema, reason: WhatsAppHandoffReasonSchema })
  .strict();
export type RecordWhatsAppHandOffInput = z.input<typeof RecordWhatsAppHandOffInput>;

export const WhatsAppHandOffRecorded = z
  .object({
    threadId: IdSchema,
    handledBy: WhatsAppThreadHandlerSchema,
    handoffReason: WhatsAppHandoffReasonSchema.nullable(),
    changed: z.boolean(),
  })
  .strict();
export type WhatsAppHandOffRecorded = z.infer<typeof WhatsAppHandOffRecorded>;

/**
 * `messaging.message.queue`: the platform queues the company's template of a purpose on a thread:
 * the welcome on a customer's first message, or the confirmation of a STOP. Nothing is queued
 * when the company registered no template for the purpose.
 */
export const QueueWhatsAppMessageInput = z
  .object({
    entityId: EntityIdSchema,
    threadId: IdSchema,
    purpose: z.enum(['welcome', 'opt_out_confirmation']),
  })
  .strict();
export type QueueWhatsAppMessageInput = z.input<typeof QueueWhatsAppMessageInput>;

export const WhatsAppMessageQueued = z
  .object({ threadId: IdSchema, messageId: IdSchema.nullable(), queued: z.boolean() })
  .strict();
export type WhatsAppMessageQueued = z.infer<typeof WhatsAppMessageQueued>;

/** `messaging.message.claim`: the messaging worker takes a queued message to send it, once. */
export const ClaimWhatsAppMessageInput = z
  .object({ entityId: EntityIdSchema, messageId: IdSchema })
  .strict();
export type ClaimWhatsAppMessageInput = z.input<typeof ClaimWhatsAppMessageInput>;

export const WhatsAppMessageClaimed = z
  .object({ messageId: IdSchema, claimed: z.boolean() })
  .strict();
export type WhatsAppMessageClaimed = z.infer<typeof WhatsAppMessageClaimed>;

/**
 * `messaging.message.record_send`: what came of a queued message: sent with Meta's id or failed
 * (a message the worker took), or refused with the check that refused it (one it did not take).
 */
export const RecordWhatsAppSendInput = z.discriminatedUnion('status', [
  z
    .object({
      entityId: EntityIdSchema,
      messageId: IdSchema,
      status: z.literal('sent'),
      providerMessageId: WhatsAppProviderMessageIdSchema,
    })
    .strict(),
  z
    .object({
      entityId: EntityIdSchema,
      messageId: IdSchema,
      status: z.literal('failed'),
      errorCode: z.number().int().min(0).max(2_147_483_647).nullable(),
    })
    .strict(),
  z
    .object({
      entityId: EntityIdSchema,
      messageId: IdSchema,
      status: z.literal('refused'),
      refusal: MessagingRefusalSchema,
    })
    .strict(),
]);
export type RecordWhatsAppSendInput = z.input<typeof RecordWhatsAppSendInput>;

export const WhatsAppSendRecorded = z
  .object({
    messageId: IdSchema,
    threadId: IdSchema,
    status: WhatsAppMessageStatusSchema,
    changed: z.boolean(),
  })
  .strict();
export type WhatsAppSendRecorded = z.infer<typeof WhatsAppSendRecorded>;

/**
 * `messaging.media.attach`: the platform stored a file a customer sent (downloaded from Meta with
 * the system key) and attaches it to the inbound message it came on, as a `whatsapp_media` file
 * waiting for its checks (malware scan, re-encoding, masking) before anyone can open it.
 */
export const AttachWhatsAppMediaInput = z
  .object({
    entityId: EntityIdSchema,
    messageId: IdSchema,
    fileId: IdSchema,
    bucket: z.string().min(1).max(63),
    key: z.string().min(1).max(300),
    contentType: z.enum([
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/pdf',
      ...WHATSAPP_RECORDING_TYPES,
    ]),
    /** The file came as a sticker, which is shown in the chat and is never taken in as a document. */
    sticker: z.boolean().default(false),
    size: z.number().int().min(1),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict();
export type AttachWhatsAppMediaInput = z.input<typeof AttachWhatsAppMediaInput>;

export const WhatsAppMediaAttached = z
  .object({ messageId: IdSchema, fileId: IdSchema, attached: z.boolean() })
  .strict();
export type WhatsAppMediaAttached = z.infer<typeof WhatsAppMediaAttached>;

// --- Milestones (docs/03-roadmap-appendix/phase2.md §7.1, PRD WA-01) --------------------------------

/**
 * What the platform sends at a milestone as its form showed it; no template, and stopped, where none
 * was chosen yet.
 */
export const WhatsAppMilestoneAsRead = z.object({
  templateId: IdSchema.nullable(),
  isActive: z.boolean(),
});
export type WhatsAppMilestoneAsRead = z.infer<typeof WhatsAppMilestoneAsRead>;

/**
 * `messaging.milestone.set`: an Executive maps a milestone of the company to one of its registered
 * templates (`templateId`), or stops it (`isActive` false), in Settings › Message templates. A
 * milestone can be stopped with no template, as in a new company; one that goes out has one.
 */
export const SetWhatsAppMilestoneInput = z
  .object({
    entityId: EntityIdSchema,
    milestone: z.enum(WHATSAPP_LIVE_MILESTONES),
    templateId: IdSchema.nullable(),
    isActive: z.boolean().default(true),
    seen: WhatsAppMilestoneAsRead.strict().optional(),
  })
  .strict()
  .refine((v) => v.templateId !== null || !v.isActive, {
    error: 'whatsapp_milestone_needs_template',
    path: ['templateId'],
  });
export type SetWhatsAppMilestoneInput = z.input<typeof SetWhatsAppMilestoneInput>;

/**
 * `messaging.milestone.send`: the platform sends a milestone of a quote, an order or a project
 * once, on the customer's chat in the company (`threadId` when one is named, as a quote sent on
 * WhatsApp names it), with the template's body values in order, made from the subject by the
 * worker. A project's visit milestone (J9) names its visit (`slotId`), and goes once per visit and
 * confirmed time (`visit_booked`), per visit and day (`visit_reminder`) or, for the visits one act
 * cancelled (`visit_cancelled`), once with the last of them; no other milestone names one. A
 * project's `installed` and `handover_kit` (J11) go once per project, with no visit.
 */
export const SendWhatsAppMilestoneInput = z
  .object({
    entityId: EntityIdSchema,
    milestone: z.enum(WHATSAPP_SUBJECT_MILESTONES),
    subjectKind: WhatsAppMilestoneSubjectSchema,
    subjectId: IdSchema,
    threadId: IdSchema.nullable().default(null),
    values: z.array(WhatsAppTemplateValueSchema).max(20),
    /**
     * The person whose action brought the milestone (a quote's sender, whoever cancelled a visit),
     * told if it is refused.
     */
    requestedBy: IdSchema.nullable().default(null),
    /** J9: the visit a project's visit milestone is about; null for every other milestone. */
    slotId: IdSchema.nullable().default(null),
    /**
     * J9: the start a booking's or a reminder's values were made from; a visit moved since is not
     * due, and its own move tells the customer. Null for every other milestone.
     */
    visitAt: z.iso.datetime().nullable().default(null),
    /**
     * J9: who comes, as a booking's or a reminder's values were made for them: `e:<engineer id>` or
     * `c:<crew id>`; a visit given to another since is not due here. Null for every other milestone.
     */
    visitWho: z
      .string()
      .regex(/^[ec]:[0-9a-f-]{36}$/)
      .nullable()
      .default(null),
    /**
     * Every start a cancellation (`visit_cancelled`) speaks of, each as the customer was told it;
     * the message is not sent once one has come. Empty for every other milestone.
     */
    visitTimes: z.array(z.iso.datetime()).max(200).default([]),
  })
  .strict()
  .superRefine((v, ctx) => {
    const visit = (WHATSAPP_VISIT_MILESTONES as readonly string[]).includes(v.milestone);
    const cancelled = v.milestone === 'visit_cancelled';
    if (
      visit !== (v.slotId !== null) ||
      (visit && !cancelled) !== (v.visitAt !== null) ||
      (visit && !cancelled) !== (v.visitWho !== null) ||
      cancelled !== v.visitTimes.length > 0
    ) {
      ctx.addIssue({ code: 'custom', path: ['slotId'], message: 'milestone_slot_mismatch' });
    }
  });
export type SendWhatsAppMilestoneInput = z.input<typeof SendWhatsAppMilestoneInput>;

export const WhatsAppMilestoneSent = z
  .object({
    outcome: WhatsAppMilestoneOutcomeSchema,
    messageId: IdSchema.nullable(),
    threadId: IdSchema.nullable(),
  })
  .strict();
export type WhatsAppMilestoneSent = z.infer<typeof WhatsAppMilestoneSent>;

/**
 * `messaging.answer.queue` (docs/03-roadmap-appendix/phase2.md §7.1): the platform's own answer
 * on a customer's chat: a text in the customer's window (STATUS, an acceptance, a code that does
 * not match), or the company's template of an answering purpose: the one-time code
 * (`acceptance_code`, with no value: the code is made from `messageId` as the message is sent and
 * never stored) or the answer on a quote no longer open (`quote_expired`, with the quote's
 * number). `messageId` is the caller's new id.
 */
export const QueueWhatsAppAnswerInput = z
  .object({
    entityId: EntityIdSchema,
    threadId: IdSchema,
    messageId: IdSchema,
    answer: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('text'), body: WhatsAppBodySchema }).strict(),
      z.object({ kind: z.literal('acceptance_code') }).strict(),
      z.object({ kind: z.literal('quote_expired'), quoteNo: WhatsAppTemplateValueSchema }).strict(),
    ]),
  })
  .strict();
export type QueueWhatsAppAnswerInput = z.input<typeof QueueWhatsAppAnswerInput>;

/**
 * What came of an answer: queued, or not: the company registered no template of the purpose, the
 * chat's number was removed, or it opted out.
 */
export const WHATSAPP_ANSWER_OUTCOMES = [
  'queued',
  'no_template',
  'no_number',
  'opted_out',
] as const;

export const WhatsAppAnswerQueued = z
  .object({
    outcome: z.enum(WHATSAPP_ANSWER_OUTCOMES),
    messageId: IdSchema.nullable(),
  })
  .strict();
export type WhatsAppAnswerQueued = z.infer<typeof WhatsAppAnswerQueued>;
