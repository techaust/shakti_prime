import type {
  ChatView,
  EntityChannelKind,
  MessagingRefusal,
  WhatsAppHandoffReason,
  WhatsAppMessageDirection,
  WhatsAppMessageKind,
  WhatsAppMessageStatus,
  WhatsAppMilestone,
  WhatsAppTemplateButton,
  WhatsAppTemplateCategory,
  WhatsAppTemplateHeader,
  WhatsAppTemplatePurpose,
  WhatsAppTemplateStatus,
  WhatsAppThreadHandler,
} from '@shakti/contracts';

// WhatsApp and a company's channels: the contract values browser code reads (see `contract-values.ts`).

/** The parts of a company's bank account, as the activity log names them (`BANK_PARTS`). */
export const BANK_PART_CODES = ['bank_name', 'account_number', 'ifsc', 'branch'] as const;

/** A company's channels (`ENTITY_CHANNEL_KINDS`), in the order Settings › Companies lists them. */
export const ENTITY_CHANNEL_KINDS = [
  'whatsapp',
  'call_promo_140',
  'call_service_160',
  'ivr',
  'missed_call',
] as const satisfies readonly EntityChannelKind[];

/** Why the messaging worker did not send a WhatsApp message (`MESSAGING_REFUSALS`). */
export const MESSAGING_REFUSALS = [
  'opted_out',
  'window_closed',
  'template_not_approved',
  'tier_budget_reached',
  'output_filter',
  'visit_changed',
  'visit_time_passed',
  'number_out_of_use',
] as const satisfies readonly MessagingRefusal[];

/** WhatsApp (docs/03-roadmap-appendix/phase2.md §6.1): who answers a thread. */
export const WHATSAPP_THREAD_HANDLERS = [
  'assistant',
  'people',
] as const satisfies readonly WhatsAppThreadHandler[];

/** Why a WhatsApp thread went to people. */
export const WHATSAPP_HANDOFF_REASONS = [
  'keyword',
  'request',
  'filter_refusals',
  'complaint',
  'no_assistant',
  'question',
] as const satisfies readonly WhatsAppHandoffReason[];

export const WHATSAPP_MESSAGE_DIRECTIONS = [
  'inbound',
  'outbound',
] as const satisfies readonly WhatsAppMessageDirection[];

export const WHATSAPP_MESSAGE_KINDS = [
  'text',
  'template',
  'media',
  'button',
  'system',
] as const satisfies readonly WhatsAppMessageKind[];

export const CHAT_VIEWS = ['waiting', 'answered', 'all'] as const satisfies readonly ChatView[];

export const WHATSAPP_MESSAGE_STATUSES = [
  'queued',
  'sent',
  'delivered',
  'read',
  'failed',
  'refused',
] as const satisfies readonly WhatsAppMessageStatus[];

export const WHATSAPP_TEMPLATE_CATEGORIES = [
  'utility',
  'marketing',
  'authentication',
] as const satisfies readonly WhatsAppTemplateCategory[];

export const WHATSAPP_TEMPLATE_STATUSES = [
  'pending',
  'approved',
  'rejected',
  'paused',
  'disabled',
] as const satisfies readonly WhatsAppTemplateStatus[];

export const WHATSAPP_TEMPLATE_PURPOSES = [
  'welcome',
  'opt_out_confirmation',
  'acceptance_code',
  'quote_expired',
  // J7 document collection on WhatsApp
  'documents_requested',
] as const satisfies readonly WhatsAppTemplatePurpose[];

/** The customer milestones a company's WhatsApp number tells (`WHATSAPP_MILESTONES`). */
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
] as const satisfies readonly WhatsAppMilestone[];

/**
 * The milestones Settings maps in this phase, with the count of values each template takes
 * (`WHATSAPP_LIVE_MILESTONES`, `WHATSAPP_MILESTONE_VALUES`).
 */
export const WHATSAPP_LIVE_MILESTONE_VALUES = {
  quote_sent: 3,
  order_confirmed: 2,
  // D2: the order's number and the challan's.
  dispatched: 2,
  // J9 visit booking
  visit_booked: 2,
  visit_reminder: 2,
  visit_cancelled: 1,
  // FN3: with the QR code; a plain template takes the first four.
  payment_due: 5,
  // J11 handover: the order's number and the installation's date; the order's number.
  installed: 2,
  handover_kit: 1,
} as const satisfies Partial<Record<WhatsAppMilestone, number>>;

export const WHATSAPP_TEMPLATE_HEADERS = [
  'none',
  'document',
  'image',
] as const satisfies readonly WhatsAppTemplateHeader[];

export const WHATSAPP_BUTTON_KINDS = [
  'quick_reply',
  'url',
] as const satisfies readonly WhatsAppTemplateButton['kind'][];

/** What the server answers for an amount the reader is not told (`HIDDEN_AMOUNT`). */
export const HIDDEN_AMOUNT_MARK = '\uE000';
