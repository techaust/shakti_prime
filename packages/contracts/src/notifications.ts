import { z } from 'zod';
import { PhoneInputSchema } from './crm/phone';
import {
  ConsentChannelSchema,
  ConsentPurposeSchema,
  ConsentSourceSchema,
  SegmentSchema,
} from './crm/enums';
import { AgentActionTypeSchema } from './agents';
import { EntityIdSchema, IdSchema } from './ids';
import { hasGrant, type PermissionGrant, type PermissionKey, type Scope } from './permissions';
import { AgentRoleKeySchema, type RoleKey, type StaffRoleKey } from './roles';
import { CalendarDateSchema } from './tax/engine';

/*
 * Notifications (PRD RPT-04, BLUEPRINT §8.11, docs/03-roadmap-appendix/phase1.md §8.1): the notices a person
 * reads in the notification centre, their choices per kind of notice and quiet hours, and the
 * browsers they receive pushes on. A notice names its record by ids; its words come from the
 * message catalogue by `type`, never from the database.
 */

const Count = z.number().int().min(0);

/**
 * The kinds of notice, one per thing a person acts on (PRD RPT-04 criterion 1):
 * - `lead_assigned`: a lead was given to you (not when you took it yourself);
 * - `duplicate_found`: a lead or customer of yours may be a duplicate;
 * - `call_due`: a callback or nurture call of yours is due;
 * - `quote_expiring`: a quote on your lead lapses within a day;
 * - `first_call_late`: a new lead of your company was not called within its first-contact limit
 *   (to the company's General Manager, criterion 2);
 * - `enquiry_routed`: an enquiry was passed to you: one of a customer you look after, or a new one
 *   with no caller present, so its sentence claims no customer of yours;
 * - `order_credit_held`: a dealer's order was held by the credit check, for the Executive who may
 *   release it and the person who made the order (SAL-07);
 * - `whatsapp_reply_waiting`: a WhatsApp chat handed to people has waited 10 minutes in calling
 *   hours for a reply, for the person who looks after the customer (docs/03-roadmap-appendix/phase2.md §6.1);
 * - `quote_accepted`: a quote on your lead was accepted (on WhatsApp, or by a signed copy someone
 *   else recorded) and became an order (docs/03-roadmap-appendix/phase2.md §7.1);
 * - `whatsapp_quote_expired`: a customer pressed Accept on WhatsApp on a quote of your lead that is
 *   no longer open, and was told a new quote will follow (§7.1);
 * - `whatsapp_quote_not_sent`: a quote you marked sent on WhatsApp did not go to the customer (no
 *   chat, no consent, the number stopped messages, or the company's template not approved), so
 *   it is for you to share another way (§7.1).
 * - `visit_cancel_not_told`: a confirmed visit was cancelled and its customer was not told on
 *   WhatsApp (no chat, no consent, a STOP, the company's template not approved, the message not
 *   taken or not delivered by WhatsApp, or too late), so whoever cancelled it calls them; the
 *   project's people when the platform did, or whoever did may get no notice.
 * - `visit_time_not_told`: a visit was booked or moved and its customer was not told on WhatsApp, so
 *   whoever booked or moved it calls them; the project's people when that person may get no notice.
 * - `visit_person_away`: leave was approved for somebody who is on a visit of your project then.
 * - `missed_call`: a customer gave your lead a missed call, and a callback is due for you
 *   (docs/03-roadmap-appendix/phase2.md §7.4).
 * - `enquiry_attached`: a customer of your lead in nurture asked again, and the enquiry joined
 *   that lead instead of making a new one (CRM-03; not when you added it yourself).
 * - `reorder_drafted`: stock fell below its reorder level and the reorder check drafted a purchase
 *   order of your company, for the people who write its purchase orders to add the rates (U2).
 * - `po_mail_not_sent`: a purchase order you sent by email did not go to the vendor, so you send its
 *   PDF yourself; the order stays sent (U2).
 * - `reservation_expiring`: stock held for your order, or for an order of your company when you
 *   manage its stock, is released within the reminder days unless someone extends it (H2,
 *   docs/03-roadmap-appendix/phase3.md §7.1).
 * - `project_order_cancelled`: the order of a project you run was cancelled after work on it was
 *   recorded, so the project was left for you to close (J1; its Project Managers when nobody runs
 *   it).
 * - `project_site_missing`: someone checked in at a project you run whose site is not entered, so
 *   the office cannot tell how far they were; once a project (its Project Managers when nobody runs
 *   it).
 * - `payments_not_planned`: the platform could not plan a confirmed order's payments, for the
 *   people who plan them by hand in its company (FN1).
 * - `feedback_received`: a person sent feedback about a screen from its help panel, for the people
 *   of its company who read feedback (`help.feedback.read`, the Executives) (HP1).
 * - `agent_acted`: an agent did something on its own for you, under Automatic (AU1): the person
 *   the work was for, else the lead's owner.
 * - `agent_demoted`: an agent's kind of action went back from acting on its own to asking for
 *   approval in a company, for every Executive there (AU1).
 * - `eway_bill_lapsing`, `eway_bill_lapsed`: the e-way bill of a dispatch on the road lapses within
 *   the warning hours, or has lapsed, for the person who made the dispatch and the company's
 *   Inventory Managers, once a stage of each bill (D2, INV-05).
 * - `chief_briefing`: the morning briefing of a company is ready on the home page, for each of its
 *   Executives and General Managers, once a briefing (AG3).
 * - `project_step_late`: a step of a project you run has run past its days (AG2), raised by the
 *   Project Orchestrator or a person; the company's General Managers when the project has no owner.
 * - `cmc_year_due`, `cmc_ending`: a year of a PM Surya Ghar installation's maintenance contract
 *   starts within the reminder days, so its visit is planned, or the contract ends then, so it is
 *   renewed or let end; for the company's General Managers, else its Executives, once a year of
 *   each contract (J11, PRJ-07).
 * - `visit_assigned`, `visit_cancelled`: a visit you are on (its engineer, or a member of its crew)
 *   was confirmed or moved to you or to another time, or a confirmed one was cancelled (F5);
 * - `qc_rejected`: a quality check you submitted was turned down, while you are on its project (F5);
 * - `material_dispatched`: the material of a project you are on left its hub (F5).
 * - `phone_being_emptied`: somebody else asked Shakti Field to empty a lost phone of a person of
 *   your company, for the Executives who keep its register of privacy incidents (fu-phone-empty).
 * - `erasure_ready`: an order that some of a person's records waited for has closed, so the rest of
 *   an erasure can be done, for whoever may do it in the company (`privacy.write`), once each time
 *   there is something to finish (fu-erase-own).
 * - `left_can_sign_in`: a person HR marked as left can still sign in after the night that closes such
 *   sign-ins, an Executive or somebody another company still has at work, for every Executive of a
 *   company where they still hold a role but the person themselves, once a last day.
 */
export const NOTICE_TYPES = [
  'lead_assigned',
  'duplicate_found',
  'call_due',
  'quote_expiring',
  'first_call_late',
  'enquiry_routed',
  'order_credit_held',
  'whatsapp_reply_waiting',
  'quote_accepted',
  'whatsapp_quote_expired',
  'whatsapp_quote_not_sent',
  'missed_call',
  // p2-fixes (I1 re-check N2).
  'enquiry_attached',
  // U2 reorder drafts.
  'reorder_drafted',
  // U2 the purchase order mailer.
  'po_mail_not_sent',
  // H2 reservations.
  'reservation_expiring',
  // J1: a project kept for a cancelled order.
  'project_order_cancelled',
  // A check-in at a project whose site is not entered.
  'project_site_missing',
  // FN1: the platform could not plan a confirmed order's payments.
  'payments_not_planned',
  // J2: a lender turned down a customer's loan.
  'loan_rejected',
  // HP1: feedback sent from the help panel.
  'feedback_received',
  // AU1: an agent acted on its own for you; an agent went back to asking for approval.
  'agent_acted',
  'agent_demoted',
  // D2: a dispatch's e-way bill about to lapse, and lapsed, on the road.
  'eway_bill_lapsing',
  'eway_bill_lapsed',
  // AG3: the morning briefing is ready.
  'chief_briefing',
  // AG2: a project's step past its days.
  'project_step_late',
  // J11: a year of a CMC starts soon; a CMC ends soon.
  'cmc_year_due',
  'cmc_ending',
  // F5: the field app's kinds, which also reach the person's phones.
  'visit_assigned',
  'visit_cancelled',
  'qc_rejected',
  'material_dispatched',
  // A visit cancelled whose customer WhatsApp could not tell.
  'visit_cancel_not_told',
  // fu-phone-empty: a lost phone is being emptied, for the register of privacy incidents.
  'phone_being_emptied',
  // fu-erase-own: an erasure that waited for an order can be finished.
  'erasure_ready',
  // A person who left and can still sign in.
  'left_can_sign_in',
  // A visit booked or moved whose customer WhatsApp could not tell.
  'visit_time_not_told',
  // Leave approved for a person who is on a visit in those days.
  'visit_person_away',
] as const;
export const NoticeTypeSchema = z.enum(NOTICE_TYPES);
export type NoticeType = z.infer<typeof NoticeTypeSchema>;

/** One way to be told of a kind: the role the notify worker asks for, the grants, or both. */
export interface NoticeReach {
  role?: StaffRoleKey;
  grants?: readonly (readonly [PermissionKey, Scope])[];
}

const holds = (key: PermissionKey, scope: Scope = 'own'): NoticeReach => ({
  grants: [[key, scope]],
});
/** The owner of a lead, a task on it or its customer's chat. */
const LEADS = holds('crm.lead.write');
/** Whoever works on projects: their owner, an engineer, a member of a crew. */
const PROJECT_WORK = holds('projects.write');
/** What the morning briefing is made of; its definer asks for all five (AG3). */
const BRIEFING: NoticeReach['grants'] = [
  ['reports.read', 'entity'],
  ['crm.lead.read', 'entity'],
  ['crm.account.read', 'entity'],
  ['projects.read', 'entity'],
  ['inventory.stock.read', 'entity'],
];

/**
 * Who is told of each kind, one of the ways being enough: what the notify worker's definers ask
 * for (`app.notice_…_people()`), or what the command asks for that puts a person in the place
 * they are told by (the owner of a lead writes leads). A few definers choose by the role's key,
 * and so does this table for their kinds. It decides which kinds the notification settings show,
 * never who is told, and a suite on real Postgres holds it against the definers. Anyone of a
 * company may be put on a project or a crew, whatever their role: the settings show such a person
 * those kinds because they reached them (`loadNoticeTypesReached()`), not because of this table.
 */
export const NOTICE_REACH: Readonly<Record<NoticeType, readonly NoticeReach[]>> = {
  lead_assigned: [LEADS],
  duplicate_found: [LEADS],
  call_due: [LEADS],
  quote_expiring: [LEADS],
  first_call_late: [{ role: 'general_manager' }],
  enquiry_routed: [LEADS],
  order_credit_held: [holds('sales.credit.release'), holds('sales.order.create')],
  whatsapp_reply_waiting: [LEADS],
  quote_accepted: [LEADS],
  whatsapp_quote_expired: [LEADS],
  whatsapp_quote_not_sent: [holds('sales.quote.send')],
  missed_call: [LEADS],
  enquiry_attached: [LEADS],
  reorder_drafted: [holds('procurement.po.write')],
  po_mail_not_sent: [holds('procurement.po.write')],
  reservation_expiring: [{ role: 'inventory_manager' }, holds('sales.order.create'), LEADS],
  project_order_cancelled: [PROJECT_WORK],
  project_site_missing: [PROJECT_WORK],
  payments_not_planned: [holds('finance.payment.write', 'entity')],
  loan_rejected: [LEADS],
  feedback_received: [holds('help.feedback.read')],
  agent_acted: [LEADS, PROJECT_WORK],
  agent_demoted: [{ role: 'executive' }],
  eway_bill_lapsing: [{ role: 'inventory_manager' }, holds('inventory.dispatch.write')],
  eway_bill_lapsed: [{ role: 'inventory_manager' }, holds('inventory.dispatch.write')],
  chief_briefing: [
    { role: 'executive', grants: BRIEFING },
    { role: 'general_manager', grants: BRIEFING },
  ],
  project_step_late: [{ role: 'general_manager' }, PROJECT_WORK],
  cmc_year_due: [{ role: 'general_manager' }, { role: 'executive' }],
  cmc_ending: [{ role: 'general_manager' }, { role: 'executive' }],
  visit_assigned: [PROJECT_WORK],
  visit_cancelled: [PROJECT_WORK],
  // Whoever cancelled the visit, else the project's people.
  visit_cancel_not_told: [holds('projects.schedule.write'), PROJECT_WORK],
  // Whoever booked or moved it, else the project's people.
  visit_time_not_told: [holds('projects.schedule.write'), PROJECT_WORK],
  visit_person_away: [PROJECT_WORK],
  qc_rejected: [PROJECT_WORK],
  material_dispatched: [PROJECT_WORK],
  erasure_ready: [holds('privacy.write')],
  left_can_sign_in: [{ role: 'executive' }],
  // Whoever keeps the register, but not the one who asked for it.
  phone_being_emptied: [holds('privacy.write')],
};

/** A person's role and grants in one company. */
export interface NoticeRole {
  roleKey: RoleKey;
  grants: readonly PermissionGrant[];
}

/**
 * The kinds a person can be told of, from their role in each company given, in the order of
 * `NOTICE_TYPES`. The settings belong to the person and not to a company, so they ask for every
 * company the person has a role in, each with its own grants, never the grants held in all.
 */
export function noticeTypesFor(roles: readonly NoticeRole[]): NoticeType[] {
  return NOTICE_TYPES.filter((type) =>
    NOTICE_REACH[type].some((way) =>
      roles.some(
        (held) =>
          (way.role === undefined || way.role === held.roleKey) &&
          (way.grants ?? []).every(([key, scope]) => hasGrant(held.grants, key, scope)),
      ),
    ),
  );
}

/**
 * F5: the kinds that also reach a person's phones, each about a project the field app can open;
 * every other kind reaches their browsers alone.
 */
export const PHONE_NOTICE_TYPES = [
  'visit_assigned',
  'visit_cancelled',
  'qc_rejected',
  'material_dispatched',
] as const satisfies readonly NoticeType[];
export type PhoneNoticeType = (typeof PHONE_NOTICE_TYPES)[number];

export function isPhoneNotice(type: string): type is PhoneNoticeType {
  return (PHONE_NOTICE_TYPES as readonly string[]).includes(type);
}

/** `notifications.subject_type`: the record a notice is about. */
export const NOTICE_SUBJECT_TYPES = [
  'opportunity',
  'duplicate_candidate',
  'task',
  'quote',
  'inbox_item',
  'sales_order',
  'whatsapp_thread',
  // U2 reorder drafts.
  'purchase_order',
  // J1.
  'project',
  // HP1.
  'feedback',
  // AU1: an agent's setting, on Admin › Agents.
  'agent_config',
  // D2.
  'dispatch',
  // AG3: a company's morning briefing.
  'chief_briefing',
  // AG2: the alert of a late step, which Not needed dismisses.
  'project_sla_alert',
  // fu-phone-empty: a phone of the field app.
  'mobile_device',
  // fu-erase-own: a privacy case.
  'privacy_request',
  // A person who left.
  'user',
] as const;
export const NoticeSubjectTypeSchema = z.enum(NOTICE_SUBJECT_TYPES);
export type NoticeSubjectType = z.infer<typeof NoticeSubjectTypeSchema>;

/**
 * `notifications.payload_json`: the ids the notice's link and names are read by, nothing else (never
 * a name, a phone number or text a person or a model wrote).
 */
export const NoticePayloadSchema = z
  .object({
    accountId: IdSchema.optional(),
    opportunityId: IdSchema.optional(),
    quoteId: IdSchema.optional(),
    /** AU1 `agent_demoted`: the agent and its kind of action, as codes the screen names. */
    agent: AgentRoleKeySchema.optional(),
    actionType: AgentActionTypeSchema.optional(),
    /** AG2 `project_step_late`: the project the late step belongs to. */
    projectId: IdSchema.optional(),
    /** `phone_being_emptied`: whose phone it is, and who asked for it to be emptied. */
    personId: IdSchema.optional(),
    askedById: IdSchema.optional(),
  })
  .strict();
export type NoticePayload = z.infer<typeof NoticePayloadSchema>;

/**
 * What became of a notice's push (`notifications.channel_sent_json.push`): sent, held in the
 * person's quiet hours (never sent later: the notice waits in the centre), off for this kind of
 * notice, no browser or phone to send to (or no sender for any of them), refused by every push
 * service, or not yet tried.
 */
export const PUSH_OUTCOMES = ['sent', 'held', 'off', 'none', 'failed', 'pending'] as const;
export const PushOutcomeSchema = z.enum(PUSH_OUTCOMES);
export type PushOutcome = z.infer<typeof PushOutcomeSchema>;

/** One notice in the centre, newest first. */
export const NoticeDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    type: NoticeTypeSchema,
    subjectType: NoticeSubjectTypeSchema,
    subjectId: IdSchema,
    accountId: IdSchema.nullable(),
    opportunityId: IdSchema.nullable(),
    quoteId: IdSchema.nullable(),
    /** The order's number when the reader may read the order; null otherwise. */
    orderNo: z.string().nullable(),
    /** The customer's name when the reader may read the customer; null otherwise. */
    customerName: z.string().nullable(),
    /** The quote's number when the reader may read the quote; null otherwise. */
    quoteNo: z.string().nullable(),
    /** The number of the dispatch the notice is about, when the reader may read it (D2). */
    dispatchNo: z.number().int().nullable(),
    /** The purchase order it is about and its vendor, each when the reader may read it (U2). */
    poNo: z.string().nullable(),
    vendorName: z.string().nullable(),
    /**
     * HP1: for feedback, the screen it is about (a menu item's id, or `general`), what the person
     * wrote and their name, when the reader may read feedback; null otherwise.
     */
    feedback: z
      .object({ screen: z.string(), text: z.string(), from: z.string().nullable() })
      .strict()
      .nullable(),
    /**
     * AU1 `agent_demoted`: the agent, its kind of action and the company's name, so the notice
     * says which went back to asking for approval, and where; null on every other notice.
     */
    agent: AgentRoleKeySchema.nullable(),
    actionType: AgentActionTypeSchema.nullable(),
    companyName: z.string().nullable(),
    /**
     * AG2 `project_step_late`: the project, and whether the alert still stands (null on every
     * other notice), so the centre asks about it. `projectNo` is the number of the project any
     * notice is about, when the reader may read the project.
     */
    projectId: IdSchema.nullable(),
    projectNo: z.string().nullable(),
    alertOpen: z.boolean().nullable(),
    /** `phone_being_emptied`: whose phone it is and who asked, by name; null on every other notice. */
    phone: z.object({ person: z.string(), askedBy: z.string() }).strict().nullable(),
    /**
     * `left_can_sign_in`: the person, their last day where a company of the reader has one on its
     * staff list, whether they are only somebody whose sign-in was taken off a record that ended
     * (`takenOff`), and whether they can still sign in now, read as the notice is, so it never says
     * so once the sign-in is closed. Null on every other notice, for a reader who may not read the
     * person, and once they are back on the staff list.
     */
    left: z
      .object({
        userId: IdSchema,
        name: z.string(),
        leftOn: CalendarDateSchema.nullable(),
        takenOff: z.boolean(),
        canSignIn: z.boolean(),
      })
      .strict()
      .nullable(),
    createdAt: z.iso.datetime(),
    readAt: z.iso.datetime().nullable(),
  })
  .strict();
export type NoticeDto = z.infer<typeof NoticeDto>;

/** `listNotices`: the caller's notices in the request's companies, newest first, keyset. */
export const ListNoticesInput = z
  .object({ cursor: z.string().max(200).optional(), limit: z.number().int().min(1).max(50) })
  .strict();
export type ListNoticesInput = z.infer<typeof ListNoticesInput>;

export const NoticePageDto = z
  .object({ items: z.array(NoticeDto), nextCursor: z.string().nullable() })
  .strict();
export type NoticePageDto = z.infer<typeof NoticePageDto>;

/** The bell counts unread notices up to this many and shows 99+ beyond 99. */
export const NOTICE_COUNT_LIMIT = 100;
export const NoticeCountDto = z.object({ unread: Count }).strict();
export type NoticeCountDto = z.infer<typeof NoticeCountDto>;

/** `notifications.notice.read`: the caller's notices, by id, marked read. */
export const MarkNoticesReadInput = z.object({ ids: z.array(IdSchema).min(1).max(50) }).strict();
export type MarkNoticesReadInput = z.infer<typeof MarkNoticesReadInput>;

/** The most notices a panel names as shown: of a longer list the newest, with `more`. */
export const NOTICES_SHOWN_MAX = 500;

/**
 * `notifications.notice.read_all`: the unread notices of the caller in the request's companies that
 * the panel showed (`seenNotices`): those it drew, by id, and with `more`, when it says that older
 * ones follow, those older than all of them. One that came since stays unread, also when it is dated
 * before one on the panel, as a notice is by the moment its work began.
 */
export const MarkAllNoticesReadInput = z
  .object({
    seenNotices: z
      .object({ ids: z.array(IdSchema).min(1).max(NOTICES_SHOWN_MAX), more: z.boolean() })
      .strict(),
  })
  .strict();
export type MarkAllNoticesReadInput = z.infer<typeof MarkAllNoticesReadInput>;

export const NoticesReadDto = z.object({ read: Count }).strict();
export type NoticesReadDto = z.infer<typeof NoticesReadDto>;

/** A time of day in IST, `HH:MM` on the 24-hour clock. */
export const QuietTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

/** One kind of notice: shown in the centre, and pushed to the person's browsers. */
export const NoticePreferenceDto = z
  .object({ type: NoticeTypeSchema, inApp: z.boolean(), push: z.boolean() })
  .strict();
export type NoticePreferenceDto = z.infer<typeof NoticePreferenceDto>;

/**
 * A person's notification settings: every kind of notice with its two switches (on when they have
 * set nothing), and the quiet hours in IST when no push is sent (none when they have set none).
 */
export const NotificationSettingsDto = z
  .object({
    types: z.array(NoticePreferenceDto),
    quietFrom: QuietTimeSchema.nullable(),
    quietTo: QuietTimeSchema.nullable(),
  })
  .strict();
export type NotificationSettingsDto = z.infer<typeof NotificationSettingsDto>;

/**
 * `notifications.preferences.set`: the caller's switches for the kinds they send (each kind at most
 * once; a kind left out keeps its switches) and their quiet hours, both or neither, never equal.
 */
export const SetNotificationSettingsInput = z
  .object({
    types: z
      .array(NoticePreferenceDto)
      .max(NOTICE_TYPES.length)
      .refine((list) => new Set(list.map((t) => t.type)).size === list.length, {
        error: 'each kind of notice once',
      }),
    quietFrom: QuietTimeSchema.nullable(),
    quietTo: QuietTimeSchema.nullable(),
  })
  .strict()
  .refine((v) => (v.quietFrom === null) === (v.quietTo === null), {
    error: 'quiet_hours_incomplete',
    path: ['quietTo'],
  })
  .refine((v) => v.quietFrom === null || v.quietFrom !== v.quietTo, {
    error: 'quiet_hours_empty',
    path: ['quietTo'],
  });
export type SetNotificationSettingsInput = z.infer<typeof SetNotificationSettingsInput>;

/**
 * The push services a browser's subscription may name: Google's (Chrome, Edge on Android),
 * Mozilla's, Apple's and Microsoft's. The worker sends to the address a browser gave it, so any
 * other host is refused, and a subscription can never make the server call somewhere else.
 */
export const PUSH_SERVICE_HOSTS = [
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'web.push.apple.com',
] as const;
/** Microsoft's push service answers on regional hosts under this name. */
export const PUSH_SERVICE_HOST_SUFFIXES = ['.notify.windows.com'] as const;

/** True for an https address on a push service this app sends to. */
export function isPushServiceEndpoint(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.port !== '' || url.username !== '' || url.password !== '') {
    return false;
  }
  // One spelling per browser: the address must be written as the URL parser writes it, with no
  // fragment, so another spelling of a held address (an upper-case host, a `#…`) cannot be claimed
  // as a new browser. Windows' addresses keep their query.
  if (url.href !== value || value.includes('#')) return false;
  const host = url.hostname.toLowerCase();
  return (
    (PUSH_SERVICE_HOSTS as readonly string[]).includes(host) ||
    PUSH_SERVICE_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))
  );
}

const PushEndpointSchema = z
  .string()
  .max(1000)
  .refine(isPushServiceEndpoint, { error: 'push_service_unknown' });
const Base64Url = (min: number, max: number) =>
  z
    .string()
    .min(min)
    .max(max)
    .regex(/^[A-Za-z0-9_-]+=*$/);

/** `notifications.push.subscribe`: this browser, as its push subscription describes it. */
export const PushSubscribeInput = z
  .object({
    endpoint: PushEndpointSchema,
    keys: z.object({ p256dh: Base64Url(80, 100), auth: Base64Url(16, 32) }).strict(),
    /** The browser's own description of itself, shown nowhere; kept to tell browsers apart. */
    userAgent: z.string().trim().max(300).optional(),
  })
  .strict();
export type PushSubscribeInput = z.infer<typeof PushSubscribeInput>;

/** `notifications.push.unsubscribe`: this browser no longer receives pushes. */
export const PushUnsubscribeInput = z.object({ endpoint: PushEndpointSchema }).strict();
export type PushUnsubscribeInput = z.infer<typeof PushUnsubscribeInput>;

/** Whether this browser receives the caller's pushes: its push subscription's address. */
export const PushBrowserInput = z.object({ endpoint: PushEndpointSchema }).strict();
export type PushBrowserInput = z.infer<typeof PushBrowserInput>;

export const PushSubscriptionDto = z.object({ subscribed: z.boolean() }).strict();
export type PushSubscriptionDto = z.infer<typeof PushSubscriptionDto>;

// --- The notify worker's commands (system:workers) --------------------------------------------

/** The events that become notices, each with its worker in `EVENT_WORKERS`. */
export const NOTICE_EVENT_TYPES = [
  'crm.opportunity.assigned',
  'crm.duplicate.found',
  'crm.enquiry.routed',
  'sales.order.credit_held',
  'sales.quote.accepted',
  'calls.missed.recorded',
  // p2-fixes (I1 re-check N2): an enquiry that joined a nurtured lead.
  'crm.lead.attached',
  // U2: a purchase order the reorder check drafted.
  'procurement.po.drafted',
  // H2: an order's held stock about to be released.
  'inventory.reservation.expiring',
  // J1: a project kept for a cancelled order.
  'projects.project.order_cancelled',
  // A check-in at a project whose site is not entered.
  'projects.project.site_missing',
  // FN1: an order's payments the platform could not plan.
  'finance.milestones.plan_failed',
  // J2: a customer's loan turned down, told to the lead's owner (the machine's `notify_owner`).
  'crm.loan.rejected',
  // HP1: feedback from the help panel, told to the people who read it.
  'help.feedback.submitted',
  // AU1: an agent acted on its own; an agent went back to asking for approval.
  'agents.action.executed',
  'agents.autonomy.demoted',
  // D2: a dispatch's e-way bill about to lapse, or lapsed, on the road.
  'inventory.eway.alert',
  // AG3: a company's morning briefing was recorded.
  'agents.briefing.recorded',
  // AG2: a project's step past its days.
  'projects.sla.alerted',
  // J11: a year of a CMC starts soon, or the CMC ends.
  'projects.cmc.reminder_due',
  // F5: a visit confirmed, moved or cancelled; a quality check turned down; material dispatched.
  'projects.visit.booked',
  'projects.visit.cancelled',
  'projects.visit.people_changed',
  'projects.visit.person_away',
  'projects.qc.rejected',
  'inventory.dispatch.departed',
  // fu-phone-empty: a lost phone is being emptied, asked by somebody who keeps no register.
  'field.device.empty_asked',
  // HR marked a person as left: the Executives are told while the person can still sign in.
  'hr.employee.left',
] as const;
export type NoticeEventType = (typeof NOTICE_EVENT_TYPES)[number];

export function isNoticeEvent(type: string): type is NoticeEventType {
  return (NOTICE_EVENT_TYPES as readonly string[]).includes(type);
}

/**
 * `notifications.event.notify`: the notice one event stands for, its people found from the
 * records when the worker runs (the owner may have changed since): the lead's new owner unless
 * they took it themselves, the owners of a duplicate card's leads in its company, or the colleague
 * an enquiry was passed to, the Executives who may release a held order and its maker, or the
 * owner of a quote's lead when it was accepted or when Accept was pressed on WhatsApp after it
 * lapsed (the WhatsApp handler asks for that one itself, naming the press's event).
 * `eventId` makes a repeated delivery one notice per person.
 */
export const NotifyEventInput = z.discriminatedUnion('event', [
  z
    .object({
      event: z.literal('crm.opportunity.assigned'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      opportunityId: IdSchema,
      ownerId: IdSchema,
      assignedById: IdSchema.nullable(),
    })
    .strict(),
  z
    .object({
      event: z.literal('crm.duplicate.found'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      candidateId: IdSchema,
    })
    .strict(),
  z
    .object({
      event: z.literal('crm.enquiry.routed'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      itemId: IdSchema,
      assigneeId: IdSchema,
      accountId: IdSchema,
    })
    .strict(),
  z
    .object({
      event: z.literal('sales.order.credit_held'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      orderId: IdSchema,
    })
    .strict(),
  // A quote accepted: its lead's owner is told, unless they recorded the acceptance themselves.
  z
    .object({
      event: z.literal('sales.quote.accepted'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      quoteId: IdSchema,
      acceptedBy: IdSchema,
    })
    .strict(),
  // A quote marked sent on WhatsApp whose message was not queued, or was refused by the messaging
  // worker: the person who sent it is told, once a quote (the milestone and messaging workers ask
  // for it themselves, naming their event).
  z
    .object({
      event: z.literal('sales.quote.sent'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      quoteId: IdSchema,
      sentBy: IdSchema,
    })
    .strict(),
  // Accept pressed on WhatsApp on a quote no longer open: its lead's owner is told, once a quote.
  z
    .object({
      event: z.literal('messaging.button.pressed'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      quoteId: IdSchema,
    })
    .strict(),
  // An enquiry joined a lead: its owner is told when the lead was in nurture, unless they added it.
  z
    .object({
      event: z.literal('crm.lead.attached'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      opportunityId: IdSchema,
      nurtured: z.boolean(),
      attachedBy: IdSchema.nullable(),
    })
    .strict(),
  // U2: a purchase order sent by email that the mailer could not send: its sender is told (the
  // mailer asks for it itself, naming the send's event).
  z
    .object({
      event: z.literal('procurement.po.sent'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      purchaseOrderId: IdSchema,
      sentBy: IdSchema,
    })
    .strict(),
  // U2: a purchase order the reorder check drafted: the company's order writers are told.
  z
    .object({
      event: z.literal('procurement.po.drafted'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      purchaseOrderId: IdSchema,
      fromReorder: z.boolean(),
    })
    .strict(),
  // FN1: a confirmed order's payments the platform could not plan, for Accounts of its company.
  z
    .object({
      event: z.literal('finance.milestones.plan_failed'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      orderId: IdSchema,
    })
    .strict(),
  // An order's held stock is released soon: its owner and the company's Inventory Managers are
  // told, once a reminder.
  // D2: the e-way bill watch found a dispatch's bill lapsing or lapsed: its maker and the
  // company's Inventory Managers are told, once a stage of each bill.
  z
    .object({
      event: z.literal('inventory.eway.alert'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      dispatchId: IdSchema,
      ewayBillId: IdSchema,
      createdBy: IdSchema,
      stage: z.enum(['lapsing', 'lapsed']),
    })
    .strict(),
  z
    .object({
      event: z.literal('inventory.reservation.expiring'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      orderId: IdSchema,
      ownerId: IdSchema,
    })
    .strict(),
  z
    .object({
      event: z.literal('calls.missed.recorded'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      providerCallId: IdSchema,
      opportunityId: IdSchema,
      ownerId: IdSchema.nullable(),
    })
    .strict(),
  // J1: a project kept for its cancelled order: its owner is told, else its Project Managers.
  z
    .object({
      event: z.literal('projects.project.order_cancelled'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      projectId: IdSchema,
    })
    .strict(),
  // A check-in at a project with no site: whoever runs the project is told, once a project.
  z
    .object({
      event: z.literal('projects.project.site_missing'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      projectId: IdSchema,
    })
    .strict(),
  // J2: a loan turned down: the owner of the order's lead, or of the customer where the order has
  // no lead, is told so another route can be offered, unless they recorded it themselves.
  z
    .object({
      event: z.literal('crm.loan.rejected'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      loanId: IdSchema,
      rejectedBy: IdSchema,
    })
    .strict(),
  // HP1: feedback sent from the help panel: the people of its company who read feedback are told,
  // except the person who sent it.
  z
    .object({
      event: z.literal('help.feedback.submitted'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      feedbackId: IdSchema,
    })
    .strict(),
  // A person was marked as left: the company's Executives are told if they can still sign in.
  z
    .object({
      event: z.literal('hr.employee.left'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      employeeId: IdSchema,
    })
    .strict(),
  // AU1: an agent ran a proposal on its own: the person it was for is told, else the lead's owner.
  z
    .object({
      event: z.literal('agents.action.executed'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      actionId: IdSchema,
      subjectType: z.enum(['opportunity', 'account', 'project']),
      subjectId: IdSchema,
      assigneeId: IdSchema.nullable(),
    })
    .strict(),
  // AG2: a step past its days: the person the alert was raised to, else the General Managers.
  z
    .object({
      event: z.literal('projects.sla.alerted'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      alertId: IdSchema,
    })
    .strict(),
  // J11: a year of a CMC starts soon, or it ends (`last`): the company's General Managers, else
  // its Executives, are told, once a year of each CMC.
  z
    .object({
      event: z.literal('projects.cmc.reminder_due'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      cmcId: IdSchema,
      year: z.number().int().min(1).max(10),
      last: z.boolean(),
    })
    .strict(),
  // F5: a visit confirmed or moved: its engineer or each member of its crew, once per visit and
  // start (`startsAt` as the event named it; a visit moved since tells nothing for this event).
  z
    .object({
      event: z.literal('projects.visit.booked'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      slotId: IdSchema,
      projectId: IdSchema,
      startsAt: z.iso.datetime(),
    })
    .strict(),
  // fu-phone-empty: somebody asked for a lost phone to be emptied: the people who keep the
  // company's register of incidents are told, once an order, while it stands.
  z
    .object({
      event: z.literal('field.device.empty_asked'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      phoneId: IdSchema,
    })
    .strict(),
  // F5: a confirmed visit cancelled: the same people, once per visit.
  z
    .object({
      event: z.literal('projects.visit.cancelled'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      slotId: IdSchema,
      projectId: IdSchema,
    })
    .strict(),
  // A visit cancelled whose customer was not told on WhatsApp: whoever cancelled it is told, or
  // the project's people when the platform did or that person may get no notice, once for the act's
  // visits (`slotId` is the last of them); nobody once the customer was erased. The milestone,
  // messaging and webhook workers ask for it themselves, naming their event or the message.
  z
    .object({
      event: z.literal('projects.visit.cancel_not_told'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      projectId: IdSchema,
      slotId: IdSchema,
      cancelledBy: IdSchema.nullable(),
    })
    .strict(),
  // A visit booked or moved whose customer was not told on WhatsApp: whoever changed it last is
  // told, or the project's people when that person may get no notice, once for each time of the
  // visit; nobody once the customer was erased. The milestone worker asks for it itself.
  z
    .object({
      event: z.literal('projects.visit.time_not_told'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      projectId: IdSchema,
      slotId: IdSchema,
      startsAt: z.iso.datetime(),
      changedBy: IdSchema.nullable(),
    })
    .strict(),
  // A confirmed visit taken from people, or joined by them with their crew: each of them, once.
  z
    .object({
      event: z.literal('projects.visit.people_changed'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      slotId: IdSchema,
      projectId: IdSchema,
      startsAt: z.iso.datetime(),
      left: z.array(IdSchema).max(100),
      joined: z.array(IdSchema).max(100),
    })
    .strict(),
  // Leave approved over a visit to come: the project's owner, or its managers.
  z
    .object({
      event: z.literal('projects.visit.person_away'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      slotId: IdSchema,
      projectId: IdSchema,
      awayId: IdSchema,
    })
    .strict(),
  // F5: a quality check turned down: the person who submitted it, while on its project.
  z
    .object({
      event: z.literal('projects.qc.rejected'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      inspectionId: IdSchema,
    })
    .strict(),
  // F5: a delivery for an order with a project left its hub: the people on the project.
  z
    .object({
      event: z.literal('inventory.dispatch.departed'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      dispatchId: IdSchema,
    })
    .strict(),
  // AU1: an action type went back from Automatic to Needs approval: every Executive is told.
  z
    .object({
      event: z.literal('agents.autonomy.demoted'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      configId: IdSchema,
      agent: AgentRoleKeySchema,
      actionType: AgentActionTypeSchema,
    })
    .strict(),
  // AG3: every Executive and General Manager of the company, once a briefing.
  z
    .object({
      event: z.literal('agents.briefing.recorded'),
      entityId: EntityIdSchema,
      eventId: IdSchema,
      briefingId: IdSchema,
    })
    .strict(),
]);
export type NotifyEventInput = z.infer<typeof NotifyEventInput>;

/**
 * `notifications.due.scan`: one company's due calls, lapsing quotes, late first calls, waiting chats
 * and people who left and can still sign in.
 */
export const ScanNoticesInput = z.object({ entityId: EntityIdSchema }).strict();
export type ScanNoticesInput = z.infer<typeof ScanNoticesInput>;

/** A browser a push goes to; the keys are the browser's own, sent back to it encrypted. */
export const BrowserPushTargetDto = z
  .object({ endpoint: z.string().max(1000), p256dh: z.string().max(100), auth: z.string().max(32) })
  .strict();
export type BrowserPushTargetDto = z.infer<typeof BrowserPushTargetDto>;

/**
 * F5: a phone a push goes to, by its FCM token; only for `PHONE_NOTICE_TYPES`, and only inside
 * the notify worker (the token is in no log, audit row or person's answer).
 */
export const PhonePushTargetDto = z.object({ phoneToken: z.string().min(1).max(4096) }).strict();
export type PhonePushTargetDto = z.infer<typeof PhonePushTargetDto>;

/** Where a notice's push goes: a browser as before F5, or a phone. */
export const PushTargetDto = z.union([BrowserPushTargetDto, PhonePushTargetDto]);
export type PushTargetDto = z.infer<typeof PushTargetDto>;

export function isPhoneTarget(target: PushTargetDto): target is PhonePushTargetDto {
  return 'phoneToken' in target;
}

/**
 * What to do with a new notice's push: `send` it to `targets`, or nothing because it is `held` in
 * quiet hours, `off` for its kind, or there is no browser or phone (`none`).
 */
export const PushPlanSchema = z.enum(['send', 'held', 'off', 'none']);
export type PushPlan = z.infer<typeof PushPlanSchema>;

/** One notice a command wrote; a notice a person already had for the same reason is not one. */
export const WrittenNoticeDto = z
  .object({
    id: IdSchema,
    userId: IdSchema,
    type: NoticeTypeSchema,
    entityId: EntityIdSchema,
    payload: NoticePayloadSchema,
    subjectId: IdSchema,
    push: PushPlanSchema,
    targets: z.array(PushTargetDto),
  })
  .strict();
export type WrittenNoticeDto = z.infer<typeof WrittenNoticeDto>;

/**
 * What a notify or scan command wrote; `more` when a scan left work for another batch; `resend`
 * the older notices whose push a cut-off run never settled, for the scan to push again.
 */
export const NoticeBatchDto = z
  .object({
    entityId: EntityIdSchema,
    notices: z.array(WrittenNoticeDto),
    resend: z.array(WrittenNoticeDto),
    more: z.boolean(),
  })
  .strict();
export type NoticeBatchDto = z.infer<typeof NoticeBatchDto>;

/**
 * `notifications.push.record`: what became of each notice's push, the browsers the push service
 * says are gone (answered 404 or 410), removed, and the ones that took a push; F5: the phones' FCM
 * tokens FCM says are gone, forgotten.
 */
export const RecordPushInput = z
  .object({
    entityId: EntityIdSchema,
    outcomes: z.array(z.object({ noticeId: IdSchema, push: PushOutcomeSchema }).strict()).max(500),
    gone: z.array(z.string().max(1000)).max(500),
    delivered: z.array(z.string().max(1000)).max(500),
    goneTokens: z.array(z.string().min(1).max(4096)).max(500).optional(),
  })
  .strict();
export type RecordPushInput = z.infer<typeof RecordPushInput>;

export const PushRecordDto = z.object({ recorded: Count, removed: Count }).strict();
export type PushRecordDto = z.infer<typeof PushRecordDto>;

// --- Routed enquiries (PRD RPT-04 criterion 2) ---------------------------------------------------

/**
 * `crm.enquiry.route`: an enquiry refused as `customer_held_by_colleague` goes to the colleague who
 * looks after the customer in the company, as routed work in their Agent Inbox with the
 * enquiry's interest (the pipeline's segment) and an optional note. The customer is named by
 * `existingAccountId` (the known-customer path) or by the number typed for a new one (`phone`).
 */
/**
 * A consent the customer gives on the lead or walk-in form, recorded as given now (CRM-10): on
 * the lead's customer, or, for an enquiry passed to a colleague, on the colleague's customer.
 */
export const FormConsentSchema = z
  .object({
    channel: ConsentChannelSchema,
    purpose: ConsentPurposeSchema,
    source: ConsentSourceSchema,
    textVersion: z.string().trim().min(1).max(40),
  })
  .strict();
export type FormConsent = z.infer<typeof FormConsentSchema>;

export const RouteEnquiryInput = z
  .object({
    entityId: EntityIdSchema,
    pipelineKey: z.string().trim().min(1).max(40),
    existingAccountId: IdSchema.optional(),
    phone: PhoneInputSchema.optional(),
    note: z.string().trim().min(1).max(500).optional(),
    /** The consent the form captured, recorded on the customer's contact (N1 review L2). */
    consent: FormConsentSchema.optional(),
  })
  .strict()
  .refine((v) => (v.existingAccountId === undefined) !== (v.phone === undefined), {
    error: 'the customer or the number, one of them',
    path: ['existingAccountId'],
  });
export type RouteEnquiryInput = z.infer<typeof RouteEnquiryInput>;

/** The enquiry went to `colleagueName`, as routed work `itemId`. */
export const RoutedEnquiryDto = z
  .object({
    outcome: z.literal('routed'),
    itemId: IdSchema,
    colleagueName: z.string(),
    segment: SegmentSchema,
  })
  .strict();
export type RoutedEnquiryDto = z.infer<typeof RoutedEnquiryDto>;
