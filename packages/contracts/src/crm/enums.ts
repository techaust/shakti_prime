import { z } from 'zod';

/** CRM enumerations (docs/05-database.md §6.2, docs/01-blueprint.md §6.2, §8.1). Values are the DB check lists. */
export const AccountTypeSchema = z.enum([
  'household',
  'farm',
  'business',
  'dealer',
  'referral_partner',
]);
export type AccountType = z.infer<typeof AccountTypeSchema>;

export const SiteTypeSchema = z.enum(['borewell', 'rooftop', 'factory']);
export type SiteType = z.infer<typeof SiteTypeSchema>;

export const SegmentSchema = z.enum([
  'farmer_pumps',
  'residential_rooftop',
  'commercial_epc',
  'dealer_wholesale',
]);
export type Segment = z.infer<typeof SegmentSchema>;

export const StageKindSchema = z.enum(['open', 'won', 'lost']);
export type StageKind = z.infer<typeof StageKindSchema>;

export const OpportunityStateSchema = z.enum(['open', 'nurture', 'won', 'lost']);
export type OpportunityState = z.infer<typeof OpportunityStateSchema>;

/** Why a lead is lost (design §7.2 `lose`); a code, so reports can count them. */
export const OpportunityLostReasonSchema = z.enum([
  'price_too_high',
  'bought_elsewhere',
  'not_interested',
  'not_reachable',
  'no_budget',
  'not_eligible',
  'duplicate',
  'other',
]);
export type OpportunityLostReason = z.infer<typeof OpportunityLostReasonSchema>;

/** Why a lead is parked on the nurture cadence (design §7.2 `nurture`). */
export const OpportunityNurtureReasonSchema = z.enum([
  'not_ready_yet',
  'waiting_for_funds',
  'waiting_for_subsidy',
  'waiting_for_season',
  'not_reachable',
  'other',
]);
export type OpportunityNurtureReason = z.infer<typeof OpportunityNurtureReasonSchema>;

/**
 * The lead details a stage's exit rules may require (`stage_exit_rules_json`:
 * `{ "requiredFields": [...] }`, CRM-05, workshop CRM-2): a site, its village, PIN and GST state
 * code, and the lead's source; and the sizing details, named with their units, that the sizing
 * panel records (docs/03-roadmap-appendix/phase1.md §6.7).
 */
export const StageExitFieldSchema = z.enum([
  'site',
  'village',
  'pin',
  'stateCode',
  'source',
  'pumpDepthFt',
  'requiredHp',
  'monthlyBillRupees',
  'roofAreaSqFt',
  'sanctionedLoadKw',
]);
export type StageExitField = z.infer<typeof StageExitFieldSchema>;

/**
 * The exit fields a stage may require today: the lead's source, and its site with the village and
 * PIN, which the lead form records and `crm.site.upsert` (slice C2) lets a caller fill in later,
 * and the qualification facts the qualification card records (`crm.lead.qualification.set`,
 * docs/03-roadmap-appendix/phase2.md §6.2). The GST state code joins this list when a screen
 * records it; until then a stage cannot require it, so no lead is held by a detail nobody can fill
 * in.
 */
export const RECORDED_STAGE_EXIT_FIELDS = [
  'site',
  'village',
  'pin',
  'source',
  'pumpDepthFt',
  'requiredHp',
  'monthlyBillRupees',
  'roofAreaSqFt',
  'sanctionedLoadKw',
] as const satisfies readonly StageExitField[];

/**
 * Stages every pipeline keeps (`pipeline_stages.key` from the seed): New, where leads enter, and
 * Qualified and Quoted, which the queue, handover and quotes move leads to. They may be renamed
 * and reordered, never archived.
 */
export const PROTECTED_STAGE_KEYS = ['new', 'qualified', 'quoted'] as const;

/**
 * The language of a customer's calls: the voice agent and the caller-script variant. Screens,
 * messages and documents are always English (ADR 0014).
 */
export const CustomerLanguageSchema = z.enum(['hinglish', 'en']);
export type CustomerLanguage = z.infer<typeof CustomerLanguageSchema>;

export const ConsentChannelSchema = z.enum(['whatsapp', 'call', 'sms', 'email']);
export type ConsentChannel = z.infer<typeof ConsentChannelSchema>;

export const ConsentPurposeSchema = z.enum(['service', 'promotional']);
export type ConsentPurpose = z.infer<typeof ConsentPurposeSchema>;

export const ConsentSourceSchema = z.enum([
  'web_form',
  'whatsapp_opt_in',
  'walk_in_form',
  'verbal',
  'import',
]);
export type ConsentSource = z.infer<typeof ConsentSourceSchema>;

export const LeadChannelSchema = z.enum([
  'meta_ads',
  'google_ads',
  'website',
  'whatsapp',
  'ivr',
  'missed_call',
  'walk_in',
  'referral',
  'import',
  'manual',
]);
export type LeadChannel = z.infer<typeof LeadChannelSchema>;

export const ContactRoleSchema = z.enum(['owner', 'family', 'manager', 'accountant', 'other']);
export type ContactRole = z.infer<typeof ContactRoleSchema>;

/**
 * What a customer timeline row records (`activities.type`, CRM-04). Each is written by the
 * command that made the change, through `ctx.activity()`.
 */
export const ActivityTypeSchema = z.enum([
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
  // Who asked on a lead, said by the person who works it.
  'person_set',
]);
export type ActivityType = z.infer<typeof ActivityTypeSchema>;

/** The longest note a timeline row keeps (`activities.body`). */
export const ACTIVITY_NOTE_MAX = 2000;

/** What a task asks for (`tasks.kind`). */
export const TaskKindSchema = z.enum(['callback', 'follow_up', 'nurture', 'review']);
export type TaskKind = z.infer<typeof TaskKindSchema>;

/**
 * Why a task went to somebody other than the person it is meant for: a sizing review whose lead has
 * no team, or whose team has no other team lead, goes to a General Manager or an Executive.
 */
export const TaskRoutedReasonSchema = z.enum(['no_team_lead']);
export type TaskRoutedReason = z.infer<typeof TaskRoutedReasonSchema>;

/** Where a task stands (`tasks.state`), written only by the task machine. */
export const TaskStateSchema = z.enum(['open', 'done', 'cancelled']);
export type TaskState = z.infer<typeof TaskStateSchema>;
