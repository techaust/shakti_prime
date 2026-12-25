import { z } from 'zod';
import {
  MessagingRefusalSchema,
  WHATSAPP_BODY_MAX,
  WhatsAppTemplateNameSchema,
} from './api/messaging';
import { E164Schema } from './crm/phone';
import { EntityIdSchema, IdSchema } from './ids';
// W2 media retention.
import { WhatsAppMediaSummaryDto } from './commands/messaging/media-retention';

// WhatsApp threads and messages (docs/03-roadmap-appendix/phase2.md §6.1, BLUEPRINT §7.8 and §10,
// PRD WA-04 and CRM-10): one thread per company number and customer number, its messages both
// ways, and the company's registered templates. The lists below equal the tables' checks
// (`enum-sync.test.ts`).

/** Who answers a thread: the assistant, or people once it was handed to them. */
export const WHATSAPP_THREAD_HANDLERS = ['assistant', 'people'] as const;
export const WhatsAppThreadHandlerSchema = z.enum(WHATSAPP_THREAD_HANDLERS);
export type WhatsAppThreadHandler = z.infer<typeof WhatsAppThreadHandlerSchema>;

/**
 * Why a thread went to people: the customer's HUMAN (`keyword`), a person's or the customer's
 * request, the output filter refusing the assistant's replies, complaint words, no assistant
 * answering chats (`no_assistant`: a new chat starts with people while
 * `AGENT_DEFAULTS.concierge.handlesNewThreads` is off), or a question only a person answers, which
 * the Concierge passes on (`question`: a price, a subsidy, anything outside its rules).
 */
export const WHATSAPP_HANDOFF_REASONS = [
  'keyword',
  'request',
  'filter_refusals',
  'complaint',
  'no_assistant',
  'question',
] as const;
export const WhatsAppHandoffReasonSchema = z.enum(WHATSAPP_HANDOFF_REASONS);
export type WhatsAppHandoffReason = z.infer<typeof WhatsAppHandoffReasonSchema>;

/** The reasons a person gives when they take a thread over. */
export const WHATSAPP_PERSON_HANDOFF_REASONS = ['request', 'complaint'] as const;

export const WHATSAPP_MESSAGE_DIRECTIONS = ['inbound', 'outbound'] as const;
export const WhatsAppMessageDirectionSchema = z.enum(WHATSAPP_MESSAGE_DIRECTIONS);
export type WhatsAppMessageDirection = z.infer<typeof WhatsAppMessageDirectionSchema>;

/**
 * A message's kind: free text, a template, a file, a button reply, and `system`, the platform's
 * confirmation of a STOP (a template, and the one message an opted-out number may still get).
 */
export const WHATSAPP_MESSAGE_KINDS = ['text', 'template', 'media', 'button', 'system'] as const;
export const WhatsAppMessageKindSchema = z.enum(WHATSAPP_MESSAGE_KINDS);
export type WhatsAppMessageKind = z.infer<typeof WhatsAppMessageKindSchema>;

/** An inbound message's kinds. */
export const WHATSAPP_INBOUND_KINDS = ['text', 'media', 'button'] as const;
export const WhatsAppInboundKindSchema = z.enum(WHATSAPP_INBOUND_KINDS);

/**
 * An outbound message's status, which only moves forward: `queued`, then `sent`, `delivered` and
 * `read`; `failed` from queued or sent; `refused` from queued, with its refusal.
 */
export const WHATSAPP_MESSAGE_STATUSES = [
  'queued',
  'sent',
  'delivered',
  'read',
  'failed',
  'refused',
] as const;
export const WhatsAppMessageStatusSchema = z.enum(WHATSAPP_MESSAGE_STATUSES);
export type WhatsAppMessageStatus = z.infer<typeof WhatsAppMessageStatusSchema>;

/** The statuses Meta reports for a message it was given. */
export const WHATSAPP_DELIVERY_STATUSES = ['sent', 'delivered', 'read', 'failed'] as const;
export const WhatsAppDeliveryStatusSchema = z.enum(WHATSAPP_DELIVERY_STATUSES);
export type WhatsAppDeliveryStatus = z.infer<typeof WhatsAppDeliveryStatusSchema>;

export const WHATSAPP_TEMPLATE_CATEGORIES = ['utility', 'marketing', 'authentication'] as const;
export const WhatsAppTemplateCategorySchema = z.enum(WHATSAPP_TEMPLATE_CATEGORIES);
export type WhatsAppTemplateCategory = z.infer<typeof WhatsAppTemplateCategorySchema>;

/** A template's state in Meta, recorded only by the platform from Meta's template events. */
export const WHATSAPP_TEMPLATE_STATUSES = [
  'pending',
  'approved',
  'rejected',
  'paused',
  'disabled',
] as const;
export const WhatsAppTemplateStatusSchema = z.enum(WHATSAPP_TEMPLATE_STATUSES);
export type WhatsAppTemplateStatus = z.infer<typeof WhatsAppTemplateStatusSchema>;

/**
 * What a template's header takes when it is sent (`whatsapp_templates.header`): nothing (no header,
 * or a fixed text), a document the platform attaches (a quote's PDF), or a picture it attaches
 * (FN3: the QR code of a payment reminder's UPI link).
 */
export const WHATSAPP_TEMPLATE_HEADERS = ['none', 'document', 'image'] as const;
export const WhatsAppTemplateHeaderSchema = z.enum(WHATSAPP_TEMPLATE_HEADERS);
export type WhatsAppTemplateHeader = z.infer<typeof WhatsAppTemplateHeaderSchema>;

/** Templates are written in English (ADR 0014). */
export const WHATSAPP_TEMPLATE_LANGUAGES = ['en'] as const;
export const WhatsAppTemplateLanguageSchema = z.enum(WHATSAPP_TEMPLATE_LANGUAGES);

/**
 * A template the platform itself sends: the welcome on a customer's first message (the owner's
 * decision of 13-11-2026, question 2 (a)), the confirmation of a STOP, the one-time code that
 * confirms a WhatsApp acceptance of a large quote (an authentication template, question 5 (a)),
 * and the answer to a press on a quote whose validity has passed (docs/03-roadmap-appendix/
 * phase2.md §7.1). One per company each.
 */
export const WHATSAPP_TEMPLATE_PURPOSES = [
  'welcome',
  'opt_out_confirmation',
  'acceptance_code',
  'quote_expired',
  // J7: the list of documents a project's step still needs (docs/03-roadmap-appendix/phase4.md §7.5).
  'documents_requested',
] as const;
export const WhatsAppTemplatePurposeSchema = z.enum(WHATSAPP_TEMPLATE_PURPOSES);
export type WhatsAppTemplatePurpose = z.infer<typeof WhatsAppTemplatePurposeSchema>;

/**
 * The body values the platform gives a template of each purpose, in order: none to the welcome
 * and the STOP's confirmation, the six-digit code to the acceptance code (Meta's authentication
 * templates take the code alone), and the quote's number to the answer on an expired quote.
 */
export const WHATSAPP_PURPOSE_VALUES: Record<WhatsAppTemplatePurpose, readonly string[]> = {
  welcome: [],
  opt_out_confirmation: [],
  acceptance_code: ['code'],
  quote_expired: ['quote_no'],
  // J7: the documents still needed, in plain words, as one value.
  documents_requested: ['documents'],
};

/**
 * What the platform sends with a template beyond its body values, which the template must have
 * been submitted to Meta with, or Meta refuses the message: its category, its header and its
 * buttons by kind, in order. The one-time code is an authentication template with Meta's
 * copy-code button (a `url` button taking the code); `null` leaves that part as the Executive
 * registers it (W1's welcome and STOP confirmation, and the answer on a lapsed quote, are sent
 * with their body values alone).
 */
export interface WhatsAppTemplateShape {
  category: WhatsAppTemplateCategory | null;
  header: WhatsAppTemplateHeader | null;
  buttons: readonly (typeof WHATSAPP_BUTTON_KINDS)[number][] | null;
}

export const WHATSAPP_PURPOSE_SHAPES: Record<WhatsAppTemplatePurpose, WhatsAppTemplateShape> = {
  welcome: { category: null, header: null, buttons: null },
  opt_out_confirmation: { category: null, header: null, buttons: null },
  acceptance_code: { category: 'authentication', header: 'none', buttons: ['url'] },
  quote_expired: { category: null, header: null, buttons: null },
  // J7: a utility message with its words alone.
  documents_requested: { category: 'utility', header: 'none', buttons: [] },
};

/**
 * The customer milestones a company's WhatsApp number tells (PRD WA-01, docs/03-roadmap-appendix/
 * phase2.md §7.1), each through the approved template the company maps to it: a quote sent and an
 * order confirmed in Phase 2; the dispatch, the visit booked and its reminder, the installation,
 * a payment due and the handover kit (J11) join with the phases that make their events.
 */
export const WHATSAPP_MILESTONES = [
  'quote_sent',
  'order_confirmed',
  'dispatched',
  'visit_booked',
  'visit_reminder',
  'visit_cancelled',
  'installed',
  'payment_due',
  'handover_kit',
] as const;
export const WhatsAppMilestoneSchema = z.enum(WHATSAPP_MILESTONES);
export type WhatsAppMilestone = z.infer<typeof WhatsAppMilestoneSchema>;

/**
 * What a milestone is about: a quote, an order, (D2) a dispatch, so a split order's customer hears
 * of each consignment once, or (J9) a project, whose visit milestones name the visit too
 * (`whatsapp_milestone_sends.occasion`).
 */
export const WHATSAPP_MILESTONE_SUBJECTS = ['quote', 'sales_order', 'dispatch', 'project'] as const;
export const WhatsAppMilestoneSubjectSchema = z.enum(WHATSAPP_MILESTONE_SUBJECTS);
export type WhatsAppMilestoneSubject = z.infer<typeof WhatsAppMilestoneSubjectSchema>;

/**
 * The body values each milestone gives its template, in order; a template mapped to a milestone
 * takes exactly these. A milestone with no event yet has none listed and cannot be mapped.
 */
export const WHATSAPP_MILESTONE_VALUES: Record<WhatsAppMilestone, readonly string[]> = {
  quote_sent: ['quote_no', 'grand_total', 'valid_until'],
  order_confirmed: ['order_no', 'grand_total'],
  // D2: the order's number and the dispatch's delivery challan number.
  dispatched: ['order_no', 'dispatch_no'],
  // J9: who comes and when, in India (docs/03-roadmap-appendix/phase4.md §8.2).
  visit_booked: ['engineer_name', 'visit_date'],
  visit_reminder: ['engineer_name', 'visit_date'],
  // The day of the cancelled visit, or of each one cancelled in the same act, in one line.
  visit_cancelled: ['visit_dates'],
  // J11: the order's number and the day of the installation, in India.
  installed: ['order_no', 'installed_on'],
  // FN3: a template with a QR code takes the UPI link last; one without takes the first four
  // (`WHATSAPP_MILESTONE_PLAIN_SHAPES`).
  payment_due: ['order_no', 'payment', 'amount_due', 'due_on', 'upi_link'],
  // J11: the order's number; the kit's PDF goes as the header document.
  handover_kit: ['order_no'],
};

/** The milestones that have an event to send them in this phase, so Settings maps only these. */
export const WHATSAPP_LIVE_MILESTONES = [
  'quote_sent',
  'order_confirmed',
  // D2: a delivery that left its hub.
  'dispatched',
  // J9 visit booking
  'visit_booked',
  'visit_reminder',
  // A confirmed visit still to come cancelled, by hand or with its project.
  'visit_cancelled',
  // FN3 collections: a payment milestone due, then 3 and 7 days after (phase5.md §7.2).
  'payment_due',
  // J11 handover: the system installed, then the handover kit with its PDF.
  'installed',
  'handover_kit',
] as const satisfies readonly WhatsAppMilestone[];

/**
 * The live milestones sent once per quote, order, dispatch, visit or (J11) project (`messaging.milestone.send`); a
 * payment's reminders go through `finance.reminder.send`.
 */
export const WHATSAPP_SUBJECT_MILESTONES = [
  'quote_sent',
  'order_confirmed',
  // D2: once per delivery that left its hub.
  'dispatched',
  // J9: once per visit and confirmed time, and once per visit and day.
  'visit_booked',
  'visit_reminder',
  // Once per act: a project's end cancels several visits in one.
  'visit_cancelled',
  // J11: once per project.
  'installed',
  'handover_kit',
] as const satisfies readonly (typeof WHATSAPP_LIVE_MILESTONES)[number][];

/**
 * What each live milestone sends with its template beyond the body values: a quote goes with its
 * PDF as the header document and its Accept and Talk to us buttons (two quick replies, in that
 * order); an order's confirmation with its words alone; a payment reminder with the QR code of the
 * company's UPI link as its header picture. A template mapped to the milestone has exactly this
 * header and these buttons, or a plain shape of `WHATSAPP_MILESTONE_PLAIN_SHAPES`, and is not an
 * authentication template.
 */
export const WHATSAPP_MILESTONE_SHAPES: Record<
  (typeof WHATSAPP_LIVE_MILESTONES)[number],
  { header: WhatsAppTemplateHeader; buttons: readonly (typeof WHATSAPP_BUTTON_KINDS)[number][] }
> = {
  quote_sent: { header: 'document', buttons: ['quick_reply', 'quick_reply'] },
  order_confirmed: { header: 'none', buttons: [] },
  dispatched: { header: 'none', buttons: [] },
  // J9: a visit's confirmation and its reminder, words alone.
  visit_booked: { header: 'none', buttons: [] },
  visit_reminder: { header: 'none', buttons: [] },
  visit_cancelled: { header: 'none', buttons: [] },
  payment_due: { header: 'image', buttons: [] },
  // J11: the installation in words alone; the handover kit with its PDF as the header document.
  installed: { header: 'none', buttons: [] },
  handover_kit: { header: 'document', buttons: [] },
};

/**
 * FN3: a payment reminder may also go plain, without the UPI link and its QR code, for a company
 * that takes no UPI payments: a template with no header and no buttons taking the values before
 * the link.
 */
export const WHATSAPP_MILESTONE_PLAIN_SHAPES: Partial<
  Record<
    (typeof WHATSAPP_LIVE_MILESTONES)[number],
    { values: number; header: WhatsAppTemplateHeader; buttons: readonly [] }
  >
> = { payment_due: { values: 4, header: 'none', buttons: [] } };

/** What one milestone of one subject is about (`whatsapp_milestone_sends.subject_kind`). */
export const WHATSAPP_MILESTONE_SUBJECT_OF: Record<
  (typeof WHATSAPP_SUBJECT_MILESTONES)[number],
  WhatsAppMilestoneSubject
> = {
  quote_sent: 'quote',
  order_confirmed: 'sales_order',
  dispatched: 'dispatch',
  visit_booked: 'project',
  visit_reminder: 'project',
  visit_cancelled: 'project',
  installed: 'project',
  handover_kit: 'project',
};

/** The milestones of one visit of a project, which name the visit as well as its project (J9). */
export const WHATSAPP_VISIT_MILESTONES = [
  'visit_booked',
  'visit_reminder',
  'visit_cancelled',
] as const satisfies readonly WhatsAppMilestone[];
export type WhatsAppVisitMilestone = (typeof WHATSAPP_VISIT_MILESTONES)[number];

/** A milestone recorded for a subject: queued on the chat, or held while its template waits. */
export const WHATSAPP_MILESTONE_RECORDS = ['queued', 'held'] as const;

/**
 * What came of asking for a milestone: queued, held (its template not approved, WA-01), already
 * sent or held for the subject, not mapped by the company, not due (the subject is not at the
 * milestone), or not sendable to the customer: no chat with a number, the number opted out, or no
 * WhatsApp consent.
 */
export const WHATSAPP_MILESTONE_OUTCOMES = [
  ...WHATSAPP_MILESTONE_RECORDS,
  'already',
  'not_mapped',
  'not_due',
  'no_chat',
  'opted_out',
  'no_consent',
] as const;
export const WhatsAppMilestoneOutcomeSchema = z.enum(WHATSAPP_MILESTONE_OUTCOMES);
export type WhatsAppMilestoneOutcome = z.infer<typeof WhatsAppMilestoneOutcomeSchema>;

export const WHATSAPP_BUTTON_KINDS = ['quick_reply', 'url'] as const;

/** A button a template carries, as Meta limits its text. */
export const WhatsAppTemplateButtonSchema = z
  .object({
    kind: z.enum(WHATSAPP_BUTTON_KINDS),
    text: z.string().trim().min(1).max(25),
  })
  .strict();
export type WhatsAppTemplateButton = z.infer<typeof WhatsAppTemplateButtonSchema>;

/** What staff read for a template in the composer and the chat (`whatsapp_templates_label_check`). */
export const WhatsAppTemplateLabelSchema = z.string().trim().min(1).max(60);

/** What one body value of a template stands for, for the people choosing it. */
export const WhatsAppTemplateParamSchema = z.string().trim().min(1).max(60);

/** One body value given to a template when it is sent. */
export const WhatsAppTemplateValueSchema = z.string().trim().min(1).max(1024);

/**
 * WhatsApp's own name for a customer number: E.164 digits without the plus, as
 * `whatsapp_threads_wa_id_check` allows.
 */
export const WhatsAppWaIdSchema = z.string().regex(/^[1-9][0-9]{6,14}$/);

/** Meta's message id (`wamid.…`). */
export const WhatsAppProviderMessageIdSchema = z.string().regex(/^[A-Za-z0-9._:=+/-]{1,256}$/);

/** A button reply's own id, as the button was sent with it. */
export const WhatsAppButtonPayloadSchema = z.string().min(1).max(256);

/** The customer's text, before it is masked; Meta's limit. */
export const WhatsAppBodySchema = z.string().trim().min(1).max(WHATSAPP_BODY_MAX);

// --- DTOs ---------------------------------------------------------------------------------------

/**
 * A thread as the screens show it. `number` is the customer's number, read by whoever reads the
 * thread (the customer's read rule). `optedOut` is whether the number has opted out now, by its
 * STOP or a withdrawn consent; `windowOpenUntil` when the customer's last message's 24-hour window
 * closes.
 */
export const WhatsAppThreadDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    /** Null once the stale-lead anonymisation removed the customer's number. */
    number: E164Schema.nullable(),
    accountId: IdSchema.nullable(),
    opportunityId: IdSchema.nullable(),
    assigneeId: IdSchema.nullable(),
    windowOpenUntil: z.iso.datetime().nullable(),
    optedOut: z.boolean(),
    handledBy: WhatsAppThreadHandlerSchema,
    handoffReason: WhatsAppHandoffReasonSchema.nullable(),
    handedOffAt: z.iso.datetime().nullable(),
    lastInboundAt: z.iso.datetime().nullable(),
    needsReply: z.boolean(),
  })
  .strict();
export type WhatsAppThreadDto = z.infer<typeof WhatsAppThreadDto>;

/**
 * What a customer's file is, as the chat names it and plays or opens it. A sticker is kept as a
 * picture, so it is known by how it came, never by its type.
 */
export const WHATSAPP_FILE_KINDS = ['photo', 'pdf', 'sound', 'video', 'sticker'] as const;
export const WhatsAppFileKindSchema = z.enum(WHATSAPP_FILE_KINDS);
export type WhatsAppFileKind = z.infer<typeof WhatsAppFileKindSchema>;

/** Where a customer's file stands: only a `ready` one opens or plays. */
export const WHATSAPP_FILE_STATES = ['checking', 'ready', 'refused'] as const;
export const WhatsAppFileStateSchema = z.enum(WHATSAPP_FILE_STATES);
export type WhatsAppFileState = z.infer<typeof WhatsAppFileStateSchema>;

/**
 * What stands for an amount of money in a message the platform sent, for a reader who reads no
 * order's amounts: a private character no message holds, which the web app's server says in words.
 */
export const HIDDEN_AMOUNT = '\uE000';

/**
 * A message as the thread shows it: its text masked, a template's name and values, a file
 * (opened only through the file checks), and an outbound one's status and refusal.
 */
export const WhatsAppMessageDto = z
  .object({
    id: IdSchema,
    threadId: IdSchema,
    direction: WhatsAppMessageDirectionSchema,
    kind: WhatsAppMessageKindSchema,
    templateName: WhatsAppTemplateNameSchema.nullable(),
    /** The template's name for staff, as the Executive registered it. */
    templateLabel: WhatsAppTemplateLabelSchema.nullable(),
    templateParams: z.array(z.string()).max(20).nullable(),
    /** Whether the template is an offer (Meta's marketing category), which a Low rating holds. */
    isOffer: z.boolean(),
    /**
     * Whether the messaging worker held it: it waits, and nothing sends it later. Noted in the
     * key-value store, so the web app adds it; false from the query.
     */
    isHeld: z.boolean(),
    body: z.string().max(WHATSAPP_BODY_MAX).nullable(),
    fileId: IdSchema.nullable(),
    /** What the file is; null with no file, or one the reader may not open. */
    fileKind: WhatsAppFileKindSchema.nullable(),
    /** Whether the file's checks are still running, passed it or refused it; null as the kind is. */
    fileState: WhatsAppFileStateSchema.nullable(),
    /** W2: what the file was, once the media retention job removed it; null while it is kept. */
    mediaSummary: WhatsAppMediaSummaryDto.nullable(),
    status: WhatsAppMessageStatusSchema.nullable(),
    refusal: MessagingRefusalSchema.nullable(),
    sentBy: IdSchema.nullable(),
    /** Who queued an outbound message, as the screens name them; null for the customer's own. */
    sentByName: z.string().max(200).nullable(),
    createdAt: z.iso.datetime(),
    statusAt: z.iso.datetime().nullable(),
  })
  .strict();
export type WhatsAppMessageDto = z.infer<typeof WhatsAppMessageDto>;

/** A registered template; the composer offers the approved ones of the thread's company. */
export const WhatsAppTemplateDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    name: WhatsAppTemplateNameSchema,
    label: WhatsAppTemplateLabelSchema,
    language: WhatsAppTemplateLanguageSchema,
    category: WhatsAppTemplateCategorySchema,
    status: WhatsAppTemplateStatusSchema,
    params: z.array(WhatsAppTemplateParamSchema).max(20),
    buttons: z.array(WhatsAppTemplateButtonSchema).max(10),
    header: WhatsAppTemplateHeaderSchema,
    purpose: WhatsAppTemplatePurposeSchema.nullable(),
  })
  .strict();
export type WhatsAppTemplateDto = z.infer<typeof WhatsAppTemplateDto>;

/** A company's map of one milestone to its template, as Settings › Message templates shows it. */
export const WhatsAppMilestoneDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    milestone: WhatsAppMilestoneSchema,
    /** Null only for a milestone that was switched off before it had a template. */
    templateId: IdSchema.nullable(),
    isActive: z.boolean(),
  })
  .strict();
export type WhatsAppMilestoneDto = z.infer<typeof WhatsAppMilestoneDto>;

/** A template as Settings › Message templates lists it, with the day its review last changed. */
export const RegisteredTemplateDto = WhatsAppTemplateDto.extend({
  statusAt: z.iso.datetime().nullable(),
}).strict();
export type RegisteredTemplateDto = z.infer<typeof RegisteredTemplateDto>;

/** The most templates Settings › Message templates lists for the companies it shows. */
export const WHATSAPP_TEMPLATE_LIST_MAX = 500;

/**
 * Settings › Message templates (docs/03-roadmap-appendix/phase2.md §7.1): the templates each
 * company of the request registered, by company and name, and each company's milestone map.
 */
export const WhatsAppTemplateSettingsDto = z
  .object({
    templates: z.array(RegisteredTemplateDto).max(WHATSAPP_TEMPLATE_LIST_MAX),
    milestones: z.array(WhatsAppMilestoneDto),
    /** The templates each live milestone may be mapped to (`messaging.milestone.set`'s rule). */
    fits: z.array(z.object({ templateId: IdSchema, milestone: WhatsAppMilestoneSchema }).strict()),
  })
  .strict();
export type WhatsAppTemplateSettingsDto = z.infer<typeof WhatsAppTemplateSettingsDto>;

// --- Reads ----------------------------------------------------------------------------------------

const ListLimit = z.number().int().min(1).max(50);

/** A chat on `/messages`: the thread, its customer's name when one is matched and readable. */
export const WaitingThreadDto = WhatsAppThreadDto.extend({
  customerName: z.string().max(200).nullable(),
  /** Whether the customer's 24-hour window is open now, by the database's clock. */
  windowOpen: z.boolean(),
}).strict();
export type WaitingThreadDto = z.infer<typeof WaitingThreadDto>;

/**
 * The three views of `/messages`: chats waiting for an answer from us, the longest wait first;
 * chats the customer wrote in today that wait for nothing; and every chat. The last two are read
 * latest first, a chat the customer has not written in by when it began.
 */
export const CHAT_VIEWS = ['waiting', 'answered', 'all'] as const;
export const ChatViewSchema = z.enum(CHAT_VIEWS);
export type ChatView = z.infer<typeof ChatViewSchema>;

/** One view of the chats the caller may answer, in the request's companies (or one), keyset. */
export const ListChatsInput = z
  .object({
    view: ChatViewSchema.default('waiting'),
    entityId: EntityIdSchema.optional(),
    cursor: z.string().max(300).optional(),
    limit: ListLimit.default(25),
  })
  .strict();
export type ListChatsInput = z.input<typeof ListChatsInput>;

/** How much of the customer's last message a row of the list carries, in characters. */
export const CHAT_WORDS_MAX = 200;

/** The customer's last message as a row shows it: its first words, masked, and what came with it. */
export const ChatLastWordsDto = z
  .object({
    text: z.string().max(CHAT_WORDS_MAX).nullable(),
    /** Whether a file came with it; `fileKind` is null for one that did not arrive. */
    hasFile: z.boolean(),
    fileKind: WhatsAppFileKindSchema.nullable(),
  })
  .strict();
export type ChatLastWordsDto = z.infer<typeof ChatLastWordsDto>;

/** A chat of the list. `lastWords` is null in a chat where the customer has not written. */
export const ChatDto = WaitingThreadDto.extend({ lastWords: ChatLastWordsDto.nullable() }).strict();
export type ChatDto = z.infer<typeof ChatDto>;

export const ChatPageDto = z
  .object({
    items: z.array(ChatDto),
    nextCursor: z.string().nullable(),
    /** Chats waiting for an answer, whichever view is open; null on the pages after the first. */
    waiting: z.number().int().min(0).nullable(),
  })
  .strict();
export type ChatPageDto = z.infer<typeof ChatPageDto>;

/** A customer's chats in one company (Account 360's WhatsApp tab, the Converting workspace). */
export const ListAccountThreadsInput = z
  .object({ entityId: EntityIdSchema, accountId: IdSchema })
  .strict();
export type ListAccountThreadsInput = z.infer<typeof ListAccountThreadsInput>;

/** One chat with a page of its messages, newest first, keyset on `(created_at, id)`. */
export const ReadThreadInput = z
  .object({
    entityId: EntityIdSchema,
    threadId: IdSchema,
    cursor: z.string().max(300).optional(),
    limit: ListLimit.default(30),
  })
  .strict();
export type ReadThreadInput = z.input<typeof ReadThreadInput>;

/** A customer of the company holding an unmatched chat's number, for staff to match it. */
export const ThreadHolderDto = z
  .object({ accountId: IdSchema, name: z.string().max(200) })
  .strict();
export type ThreadHolderDto = z.infer<typeof ThreadHolderDto>;

export const ThreadViewDto = z
  .object({
    thread: WaitingThreadDto,
    messages: z.array(WhatsAppMessageDto),
    nextCursor: z.string().nullable(),
    /** For a chat matched to no customer: the company's customers holding the number. */
    holders: z.array(ThreadHolderDto),
    /** The approved templates of the company that people may send. */
    templates: z.array(WhatsAppTemplateDto),
    /** Whether the caller may send on this chat (`messaging.send` over it). */
    canSend: z.boolean(),
    /**
     * Whether the assistant answers the company's chats now (`handlesNewThreads`, and the
     * Concierge switched on with a spending limit there).
     */
    assistantOn: z.boolean(),
    /**
     * Whether the company's offers wait because WhatsApp rates its number Low (`quality_held`).
     * The rating is kept in the key-value store, so the web app adds it; false from the query.
     */
    offersHeld: z.boolean(),
  })
  .strict();
export type ThreadViewDto = z.infer<typeof ThreadViewDto>;
