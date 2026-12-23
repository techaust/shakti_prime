import type {
  AccountType,
  ActivityType,
  ConsentChannel,
  ConsentPurpose,
  ConsentSource,
  ContactRole,
  CustomerLanguage,
  DuplicateKind,
  DuplicateReason,
  DuplicateSignal,
  DuplicateState,
  OpportunityLostReason,
  OpportunityNurtureReason,
  OpportunityState,
  Segment,
  SiteType,
  TaskKind,
  TaskState,
} from '@shakti/contracts';

// Leads, customers, consents, tasks and duplicates: the contract values browser code reads (see `contract-values.ts`).

export const OPPORTUNITY_STATES = [
  'open',
  'nurture',
  'won',
  'lost',
] as const satisfies readonly OpportunityState[];

/** Why a lead is lost, in the order the Mark as lost dialog offers them. */
export const OPPORTUNITY_LOST_REASONS = [
  'price_too_high',
  'bought_elsewhere',
  'not_interested',
  'not_reachable',
  'no_budget',
  'not_eligible',
  'duplicate',
  'other',
] as const satisfies readonly OpportunityLostReason[];

/** Why a lead is parked on the nurture cadence, in the order the dialog offers them. */
export const OPPORTUNITY_NURTURE_REASONS = [
  'not_ready_yet',
  'waiting_for_funds',
  'waiting_for_subsidy',
  'waiting_for_season',
  'not_reachable',
  'other',
] as const satisfies readonly OpportunityNurtureReason[];

export const ACCOUNT_TYPES = [
  'household',
  'farm',
  'business',
  'dealer',
  'referral_partner',
] as const satisfies readonly AccountType[];

export const SITE_TYPES = ['borewell', 'rooftop', 'factory'] as const satisfies readonly SiteType[];

export const CUSTOMER_LANGUAGES = ['hinglish', 'en'] as const satisfies readonly CustomerLanguage[];

/** A person's part in the customer, in the order Add a person offers them. */
export const CONTACT_ROLES = [
  'owner',
  'family',
  'manager',
  'accountant',
  'other',
] as const satisfies readonly ContactRole[];

export const CONSENT_CHANNELS = [
  'whatsapp',
  'call',
  'sms',
  'email',
] as const satisfies readonly ConsentChannel[];

export const CONSENT_PURPOSES = [
  'service',
  'promotional',
] as const satisfies readonly ConsentPurpose[];

export const CONSENT_SOURCES = [
  'web_form',
  'whatsapp_opt_in',
  'walk_in_form',
  'verbal',
  'import',
] as const satisfies readonly ConsentSource[];

/** What a task asks for, in the order the Add task dialog offers them. */
export const TASK_KINDS = [
  'callback',
  'follow_up',
  'nurture',
  'review',
] as const satisfies readonly TaskKind[];

export const TASK_STATES = ['open', 'done', 'cancelled'] as const satisfies readonly TaskState[];

/** What a customer timeline row records. */
export const ACTIVITY_TYPES = [
  'lead_created',
  'stage_moved',
  'assigned',
  'nurtured',
  'reopened',
  'won',
  'lost',
  'task_created',
  'task_done',
  'task_rescheduled',
  'task_cancelled',
  'note',
  'customer_updated',
  'site_updated',
  'consent_recorded',
  'consent_withdrawn',
  'tagged',
  'untagged',
  'sizing_recorded',
  'enquiry_repeated',
  'customers_merged',
  'customer_unmerged',
  'leads_merged',
  'call_logged',
] as const satisfies readonly ActivityType[];

/** Duplicate cards (CRM-03): what a pair is, the facts behind it and where it stands. */
export const DUPLICATE_KINDS = ['customer', 'lead'] as const satisfies readonly DuplicateKind[];

export const DUPLICATE_REASONS = [
  'phone',
  'name_village',
] as const satisfies readonly DuplicateReason[];

export const DUPLICATE_SIGNALS = [
  'same_phone',
  'same_name',
  'same_village',
  'same_customer',
] as const satisfies readonly DuplicateSignal[];

export const DUPLICATE_STATES = [
  'open',
  'merged',
  'dismissed',
] as const satisfies readonly DuplicateState[];

export const SEGMENTS = [
  'farmer_pumps',
  'residential_rooftop',
  'commercial_epc',
  'dealer_wholesale',
] as const satisfies readonly Segment[];
