import type {
  // R2 returns and the surplus pool
  ReturnDecision,
  ReturnKind,
  ReturnState,
  SurplusState,
  // F3 field jobs in the app
  SurveyKind,
  SurveyState,
  // HR2 attendance review and regularisation
  AttendanceDayMark,
  AttendanceDayStatus,
  CheckInReviewDecision,
  RegularisationState,
  // RP1a the report library
  FunnelGroup,
  QuoteOrderGroup,
  ReportKey,
  // RP1b margins and incentive statements
  JobCostVarianceView,
  // J6 QC and cost lines
  ChecklistItemKind,
  CostLineKind,
  QcInspectionState,
  VendorKind,
  // F4 attendance and expense capture
  AttendanceEventType,
  AttendanceSiteKind,
  ExpenseCategory,
  ExpenseClaimState,
  // FN5 expense approval and reimbursement
  ExpenseApprovalView,
  // D2 dispatch
  DispatchKind,
  // J8 DCR/ALMM and loan gates
  DcrProjectReason,
  DispatchState,
  // H3 stock counts
  StockCountLineState,
  StockCountScope,
  StockCountState,
  // FN4 stock valuation reconciliation
  StockCheckTallySource,
  // FN6 job costing
  JobCostGrouping,
  JobCostSource,
  JobCostType,
  // HR3 incentives
  IncentiveMode,
  IncentiveRelease,
  StaffRoleKey,
  // J5 scheduling board
  UnavailabilityKind,
  // TC2 Tally ingest
  TallyCompanyProblem,
  TallyConnectorAlert,
  // HR1 people and leave
  LeaveMovementKind,
  LeaveRequestState,
  // FN1 proformas and payment milestones
  MilestoneDueRule,
  MilestoneLoanGate,
  PaymentMilestoneState,
  // J1 projects
  MilestoneState,
  ProjectFlow,
  ProjectSegment,
  ProjectState,
  // H1 stock ledger
  BinKind,
  EditableBinKind,
  SerialState,
  StockAdjustment,
  StockReason,
  WarrantyClaimState,
  WarrantySettlement,
  WarehouseKind,
  AccountType,
  ActivityType,
  AgentActionState,
  AgentAutonomy,
  AgentFilterReason,
  AgentRoleKey,
  AgentRunOutcome,
  AgentDemotionCause,
  AgentSettingSource,
  CommissionAccrualState,
  CopilotFact,
  CopilotNoteKind,
  CopilotOutcomeAgreement,
  CopilotTemplateOccasion,
  CommissionBasis,
  ConsentChannel,
  DialPurpose,
  ProviderCallStatus,
  InboundCallSeries,
  ConsentPurpose,
  ConsentSource,
  CustomerLanguage,
  CustomerSort,
  EntityChannelKind,
  MessagingRefusal,
  QuoteSendChannel,
  WhatsAppHandoffReason,
  WhatsAppMessageDirection,
  WhatsAppMessageKind,
  WhatsAppMessageStatus,
  WhatsAppTemplateButton,
  WhatsAppTemplateCategory,
  WhatsAppTemplateHeader,
  WhatsAppMilestone,
  WhatsAppTemplatePurpose,
  WhatsAppTemplateStatus,
  WhatsAppThreadHandler,
  IngestAssignee,
  IngestFieldTarget,
  IngestChannel,
  IngestSourceProvider,
  LeadQualificationFact,
  DispositionNextAction,
  DuplicateKind,
  DuplicateReason,
  DuplicateSignal,
  DuplicateState,
  FilePurpose,
  FileRejectReason,
  FileSanitising,
  KnowledgeFileState,
  KnowledgeSensitivity,
  KnowledgeSourceType,
  FileScanVerdictInput,
  FileStatus,
  ImportJobSort,
  ImportJobState,
  ImportKind,
  ItemCategory,
  ItemSort,
  ItemUnit,
  KitPriceSort,
  KitSort,
  LeadSort,
  TriageProposalKind,
  OpportunityLostReason,
  OpportunityNurtureReason,
  OpportunityState,
  PdfDocumentType,
  PermissionKey,
  PipeMaterial,
  PriceListState,
  PriceSort,
  PumpDrive,
  PumpType,
  QuoteAcceptedVia,
  QuoteState,
  SalesOrderState,
  TargetMetric,
  TargetPeriod,
  TargetScope,
  WebhookProvider,
  SavedViewScreen,
  Scope,
  ScoreFactor,
  Segment,
  SessionRevokeReason,
  SiteType,
  SizingAdvisory,
  SizingKind,
  SizingReason,
  StageExitField,
  SubsidyScheme,
  SystemSizeUnit,
  TaskKind,
  TaskState,
  UploadContentType,
  UserSort,
  UserStatus,
  VoiceSessionMode,
  // U2 purchase orders
  GoodsReceiptState,
  PurchaseOrderSentVia,
  PurchaseOrderState,
  // H2 reservations
  AvailabilityStatus,
  ReservationState,
  VoiceCommandState,
  // J2 customer loans
  CustomerLoanState,
  LoanDispatchGate,
  // Q1 labels
  LabelKind,
  // DP1 privacy rights
  PrivacyErasedRecord,
  PrivacyExportSection,
  PrivacyKeptReason,
  PrivacyKeptRecord,
  PrivacyRequestKind,
  PrivacyRequestState,
  PrivacySubjectKind,
  AgeingKind,
  // H4 the Inventory home and stock reports
  InventoryHomeFigure,
  InventoryReport,
  PurchaseOrderReportView,
} from '@shakti/contracts';

// The contract values that code running in the browser reads, copied here because every module
// of @shakti/contracts loads Zod, about 90 kB (gzip) that a phone would download on every screen
// (BLUEPRINT §11.4). Only types come from the contracts; `contract-values.test.ts` keeps each
// value equal to the contract's own, in the same order. The server keeps using the contracts.

// The theme, contrast and password values live in a module of their own, which the app shell and
// the profile page load on every staff screen without the rest of this list (BLUEPRINT §11.4).
export { CONTRASTS, isTheme, PASSWORD_MIN_LENGTH, THEMES } from './theme-values';

/** Lifecycle of a staff user. */
export const USER_STATUSES = [
  'invited',
  'active',
  'suspended',
  'offboarded',
] as const satisfies readonly UserStatus[];

/** Why a session stopped being valid. */
export const SESSION_REVOKE_REASONS = [
  'admin',
  'role_changed',
  'suspended',
  'password_changed',
  'totp_enrolled',
  'totp_reset',
  'absolute_expiry',
  'signed_out_by_user',
] as const satisfies readonly SessionRevokeReason[];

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

/** Why a call is made (`CALL_PURPOSES`): selling, or about something the customer asked for. */
export const CALL_PURPOSE_VALUES = [
  'promotional',
  'service',
] as const satisfies readonly DialPurpose[];

/** What a Caller Co-pilot note is (`COPILOT_NOTE_KINDS`): a brief, or a call's summary. */
export const COPILOT_NOTE_KIND_VALUES = [
  'brief',
  'call_summary',
] as const satisfies readonly CopilotNoteKind[];

/** The qualification facts the Caller Co-pilot hears in a call (`COPILOT_FACTS`), in order. */
export const COPILOT_FACT_VALUES = [
  'pumpDepthFt',
  'requiredHp',
  'monthlyBillRupees',
  'roofAreaSqFt',
  'sanctionedLoadKw',
] as const satisfies readonly CopilotFact[];

/** How a call summary's outcome compares with the logged call (`COPILOT_OUTCOME_AGREEMENTS`). */
export const COPILOT_OUTCOME_AGREEMENT_VALUES = [
  'agree',
  'disagree',
  'pending',
  'none',
] as const satisfies readonly CopilotOutcomeAgreement[];

/** Why the Caller Co-pilot proposes a WhatsApp template (`COPILOT_TEMPLATE_OCCASIONS`). */
export const TEMPLATE_OCCASION_VALUES = [
  'nurture',
  'quote_expiry',
] as const satisfies readonly CopilotTemplateOccasion[];

/** Where a click-to-dial call stands (`PROVIDER_CALL_STATUSES`), first to last. */
export const PROVIDER_CALL_STATUS_VALUES = [
  'dialling',
  'ringing',
  'in_progress',
  'completed',
  'no_answer',
  'busy',
  'failed',
  'canceled',
] as const satisfies readonly ProviderCallStatus[];

/** The lines a customer calls a company on (`INBOUND_CALL_SERIES`): the IVR and the missed-call number. */
export const INBOUND_CALL_SERIES_VALUES = [
  'ivr',
  'missed_call',
] as const satisfies readonly InboundCallSeries[];

/** The modes of a Talk to Shakti session (`VOICE_SESSION_MODES`). */
export const VOICE_SESSION_MODE_VALUES = [
  'teach',
  'ask',
  // VC1 Voice Command mode
  'command',
] as const satisfies readonly VoiceSessionMode[];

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

/** The flag that turns calling from the screen on or off (`admin.flag.set`). */
export const CLICK_TO_DIAL_FLAG = 'calls.click_to_dial';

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

export const WHATSAPP_TEMPLATE_HEADERS = [
  'none',
  'document',
  'image',
] as const satisfies readonly WhatsAppTemplateHeader[];

export const WHATSAPP_BUTTON_KINDS = [
  'quick_reply',
  'url',
] as const satisfies readonly WhatsAppTemplateButton['kind'][];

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
  // FN3: with the QR code; a plain template takes the first four.
  payment_due: 5,
  // J11 handover: the order's number and the installation's date; the order's number.
  installed: 2,
  handover_kit: 1,
} as const satisfies Partial<Record<WhatsAppMilestone, number>>;

/** J11: the years a CMC is renewed for (`CMC_RENEW_YEARS_MIN`, `CMC_RENEW_YEARS_MAX`). */
export const CMC_RENEW_YEARS_MIN = 1;
export const CMC_RENEW_YEARS_MAX = 5;

/** How a quote is sent (`QUOTE_SEND_CHANNELS`). */
export const QUOTE_SEND_CHANNELS = [
  'recorded',
  'whatsapp',
] as const satisfies readonly QuoteSendChannel[];
/** The channels a lead may arrive by from an integration (`INGEST_CHANNELS`). */
export const INGEST_CHANNELS = [
  'meta_ads',
  'google_ads',
  'website',
  'whatsapp',
  'ivr',
  'missed_call',
] as const satisfies readonly IngestChannel[];

/** What a lead from an integration did (`INGEST_OUTCOMES`). */
export const INGEST_OUTCOMES = ['created', 'attached'] as const;

/** Who a lead from an integration went to (`INGEST_ASSIGNEES`). */
export const INGEST_ASSIGNEES = [
  'caller',
  'team_lead',
  'customer_owner',
  'lead_owner',
  'unassigned',
] as const satisfies readonly IngestAssignee[];

/** The kinds of connected lead source (`INGEST_SOURCE_PROVIDERS`). */
export const INGEST_SOURCE_PROVIDERS = [
  'meta_leadgen',
  'google_leadform',
  'website',
] as const satisfies readonly IngestSourceProvider[];

/** What a form's question may fill on a lead (`INGEST_FIELD_TARGETS`). */
export const INGEST_FIELD_TARGETS = [
  'fullName',
  'firstName',
  'lastName',
  'phone',
  'pin',
  'village',
  'message',
  'pumpDepthFt',
  'requiredHp',
  'monthlyBillRupees',
  'roofAreaSqFt',
  'sanctionedLoadKw',
  'discomConsumerNo',
] as const satisfies readonly IngestFieldTarget[];

/** The qualification facts, in the order the card shows them (`LEAD_QUALIFICATION_FACTS`). */
export const LEAD_QUALIFICATION_FACTS = [
  'pumpDepthFt',
  'requiredHp',
  'monthlyBillRupees',
  'roofAreaSqFt',
  'sanctionedLoadKw',
  'discomConsumerNo',
] as const satisfies readonly LeadQualificationFact[];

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

/** The agents (docs/07-security.md §3.3), in the order the agents screen lists them. */
export const AGENT_ROLES = [
  'agent:triage',
  'agent:concierge',
  'agent:copilot',
  'agent:sizing',
  'agent:orchestrator',
  'agent:chief',
] as const satisfies readonly AgentRoleKey[];

/** How far an agent may go with one action type (BLUEPRINT §9.3). */
export const AGENT_AUTONOMY_LEVELS = [
  'shadow',
  'suggest',
  'needs_approval',
  'automatic',
] as const satisfies readonly AgentAutonomy[];

/** What became of an action an agent proposed or took. */
export const AGENT_ACTION_STATE_VALUES = [
  'proposed',
  'shadowed',
  'executed',
  'approved',
  'rejected',
  'dismissed',
] as const satisfies readonly AgentActionState[];

/** Where a setting that applies comes from, as the agents screen names it. */
export const AGENT_SETTING_SOURCE_VALUES = [
  'action_company',
  'action_group',
  'agent_company',
  'agent_group',
  'default',
] as const satisfies readonly AgentSettingSource[];

/** How an agent run ended. */
export const AGENT_RUN_OUTCOME_VALUES = [
  'proposed',
  'shadowed',
  'acted',
  'nothing_to_do',
  'filtered',
  'switched_off',
  'cap_reached',
  'unavailable',
  'failed',
] as const satisfies readonly AgentRunOutcome[];

/** Why the Triage agent's output filter refused a proposal, each named under `agents.filterReason`. */
export const AGENT_FILTER_REASON_VALUES = [
  'unreadable_answer',
  'unknown_pipeline',
  'score_out_of_bounds',
  'unknown_candidate',
  'unknown_person',
  'text_has_phone',
  'text_has_identity_number',
  'text_has_instruction',
  'text_too_long',
  'fact_out_of_bounds',
  'task_outside_hours',
  'template_not_allowed',
  'unknown_outcome',
  'reply_too_long',
  'link_not_allowed',
  'fact_not_grounded',
  'text_has_promise',
  'unknown_directive',
  'reply_not_fixed_form',
  'callback_outside_hours',
  // AG1: the Sizing & Quote agent's filter (AG3's Chief of Staff uses the amount and cost ones too).
  'choice_not_offered',
  'quantity_out_of_bounds',
  'line_out_of_sizing_bounds',
  'amount_in_answer',
  'cost_in_answer',
  'quote_not_possible',
  // AG3: the Chief of Staff's narrative.
  'text_has_other_script',
  // AG2: the Orchestrator chose a visit time it was not offered.
  'unknown_slot',
] as const satisfies readonly AgentFilterReason[];

/** AU1: why an action type left Automatic by itself, each named under `agents.demotionCause`. */
export const AGENT_DEMOTION_CAUSE_VALUES = [
  'unedited_share_low',
  'reversed',
] as const satisfies readonly AgentDemotionCause[];

/** The kinds of proposal the Triage agent makes, each named under `agents.shadow.kinds`. */
export const TRIAGE_PROPOSAL_KIND_VALUES = [
  'pipeline',
  'score',
  'duplicate',
  'assignee',
] as const satisfies readonly TriageProposalKind[];

/** The longest period the shadow report covers, in days (`SHADOW_REPORT_MAX_DAYS`). */
export const SHADOW_REPORT_MAX_DAYS_VALUE = 92;

/** A Knowledge Vault file's status, each named under `knowledge.state`. */
export const KNOWLEDGE_FILE_STATE_VALUES = [
  'waiting',
  'indexed',
  'failed',
  'unavailable',
  'archived',
] as const satisfies readonly KnowledgeFileState[];

/** Who may find a vault file, each named under `knowledge.sensitivity`. */
export const KNOWLEDGE_SENSITIVITY_VALUES = [
  'staff_ai_ok',
  'management',
  'exec_only',
] as const satisfies readonly KnowledgeSensitivity[];

/** What a vault file is, each named under `knowledge.source`. */
export const KNOWLEDGE_SOURCE_VALUES = [
  'pdf',
  'photo',
  'word',
  'excel',
  'audio',
] as const satisfies readonly KnowledgeSourceType[];

/** An agent's role key without its `agent:` prefix: the key of its name under `agents.names`. */
export function agentNameKey(agent: (typeof AGENT_ROLES)[number]): AgentNameKey {
  return agent.slice('agent:'.length) as AgentNameKey;
}

export type AgentNameKey = 'triage' | 'concierge' | 'copilot' | 'sizing' | 'orchestrator' | 'chief';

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

/** What a sizing is for (docs/03-roadmap-appendix/phase1.md §6.7), in the order the sizing panel's tabs show. */
export const SIZING_KINDS = ['pump', 'rooftop'] as const satisfies readonly SizingKind[];

/** Where a quote stands, as the quote screens show it (docs/03-roadmap-appendix/phase1.md §7.3). */
export const QUOTE_STATES = [
  'draft',
  'sent',
  'accepted',
  'expired',
  'superseded',
  'withdrawn',
] as const satisfies readonly QuoteState[];

/** Where a sales order stands (docs/03-roadmap-appendix/phase1.md §8.3). */
export const SALES_ORDER_STATES = [
  'draft',
  'confirmed',
  'partially_dispatched',
  'dispatched',
  'invoiced',
  'closed',
  'cancelled',
] as const satisfies readonly SalesOrderState[];

/** Whose a target is, what it counts and how long its period is (design §9, TEL-06). */
export const TARGET_SCOPES = ['caller', 'team'] as const satisfies readonly TargetScope[];
export const TARGET_METRICS = [
  'calls',
  'qualified',
  'orders',
  'kw',
] as const satisfies readonly TargetMetric[];
export const TARGET_PERIODS = ['day', 'week', 'month'] as const satisfies readonly TargetPeriod[];

/** How a customer accepted a quote (SAL-05). */
export const QUOTE_ACCEPTED_VIA = [
  'whatsapp_reply',
  'whatsapp_otp',
  'signed_upload',
] as const satisfies readonly QuoteAcceptedVia[];

/** Where a referral partner's commission on an order stands (CRM-09). */
export const COMMISSION_ACCRUAL_STATES = [
  'accrued',
  'cancelled',
] as const satisfies readonly CommissionAccrualState[];

/** The subsidy schemes a quote may be sold under, as the builder offers them. */
export const SUBSIDY_SCHEMES = [
  'none',
  'pm_surya_ghar',
  'pm_kusum',
] as const satisfies readonly SubsidyScheme[];

/** Where the pump sits, what drives it and what the pipe is made of, as the panel offers them. */
export const PUMP_TYPES = ['submersible', 'surface'] as const satisfies readonly PumpType[];
export const PUMP_DRIVES = ['grid', 'solar'] as const satisfies readonly PumpDrive[];
export const PIPE_MATERIALS = ['hdpe', 'gi'] as const satisfies readonly PipeMaterial[];

/** Why a sizing is outside its limits; the panel and the Activity log name each one. */
export const SIZING_REASONS = [
  'curve_too_short',
  'curve_not_monotonic',
  'head_above_curve',
  'head_below_curve',
  'suction_lift_exceeded',
  'duty_flow_short',
  'duty_flow_excess',
  'pump_power_short',
  'above_largest_standard_hp',
  'no_consumption',
  'roof_too_small',
  'sanctioned_load_too_small',
  'sanctioned_load_exceeded',
  'dcr_modules_required',
  'no_modules',
] as const satisfies readonly SizingReason[];

/** Advice on a sizing that never sets its bounds; the panel names each one. */
export const SIZING_ADVISORIES = [
  'pipe_velocity_high',
] as const satisfies readonly SizingAdvisory[];

/**
 * The range each sizing measurement accepts (`PumpSizingInputs`, `RooftopSizingInputs`), so the
 * panel's fields refuse a typing slip before the server does.
 */
export const SIZING_INPUT_LIMITS = {
  staticLevelM: { min: 0, max: 500 },
  drawdownM: { min: 0, max: 200 },
  deliveryHeightM: { min: 0, max: 100 },
  pipeLengthM: { min: 0, max: 3000 },
  pipeInnerDiameterMm: { min: 10, max: 300 },
  flowLph: { min: 0, max: 1_000_000 },
  monthlyUnitsKwh: { min: 0, max: 1_000_000 },
  roofAreaSqm: { min: 0, max: 100_000 },
  sanctionedLoadKw: { min: 0, max: 10_000 },
} as const;

/** The import kinds a job may be created for today. */
export const IMPLEMENTED_IMPORT_KINDS = [
  'leads',
  'accounts',
  'pin_codes',
  // U1 vendors.
  'vendors',
  // H1 stock ledger
  'opening_stock',
  // C5: the catalogue's items.
  'items',
  // R3 warranty claims: the installed base.
  'installed_base',
] as const satisfies readonly ImportKind[];

/** The most sites later rows of one customer add to it from one file (`MORE_SITES_MAX`). */
export const MORE_SITES_MAX = 100;

export const IMPORT_JOB_STATES = [
  'uploaded',
  'mapped',
  'previewed',
  'committing',
  'committed',
  'rolled_back',
  'failed',
] as const satisfies readonly ImportJobState[];

/** The grids whose views a person may save. */
export const SAVED_VIEW_SCREENS = [
  'leads',
  'team_members',
  'price_lists',
  'imports',
  'catalogue_items',
  'catalogue_kits',
  'customers',
] as const satisfies readonly SavedViewScreen[];

/** The columns each list sorts on the server (the contracts' `*_SORT_COLUMNS`). */
export const LEAD_SORT_COLUMNS = [
  'updated',
  'score',
] as const satisfies readonly LeadSort['column'][];
export const CUSTOMER_SORT_COLUMNS = ['name'] as const satisfies readonly CustomerSort['column'][];
export const USER_SORT_COLUMNS = [
  'name',
  'email',
  'authenticator',
  'lastSignIn',
] as const satisfies readonly UserSort['column'][];
export const PRICE_SORT_COLUMNS = [
  'item',
  'code',
  'category',
  'price',
  'updated',
] as const satisfies readonly PriceSort['column'][];
export const IMPORT_JOB_SORT_COLUMNS = [
  'file',
  'total',
  'valid',
  'committed',
  'startedBy',
  'started',
] as const satisfies readonly ImportJobSort['column'][];

export const ITEM_SORT_COLUMNS = [
  'name',
  'sku',
  'category',
  'hsn',
  'updated',
] as const satisfies readonly ItemSort['column'][];
export const KIT_SORT_COLUMNS = [
  'name',
  'sku',
  'updated',
] as const satisfies readonly KitSort['column'][];
export const KIT_PRICE_SORT_COLUMNS = [
  'kit',
  'code',
  'price',
  'updated',
] as const satisfies readonly KitPriceSort['column'][];

/** Item categories, in the order the item form offers them. */
export const ITEM_CATEGORIES = [
  'pump',
  'motor',
  'solar_module',
  'controller',
  'structure',
  'cable',
  'pipe',
  'inverter',
  'battery',
  'other',
] as const satisfies readonly ItemCategory[];

/** Units an item is counted in. */
export const ITEM_UNITS = [
  'nos',
  'set',
  'metre',
  'kg',
  'litre',
  'kw',
  'hour',
] as const satisfies readonly ItemUnit[];

/** Where a price list stands today. */
export const PRICE_LIST_STATES = [
  'draft',
  'scheduled',
  'live',
  'ended',
] as const satisfies readonly PriceListState[];

/** The price tiers the group sells at (docs/01-blueprint.md §8.3), in the order lists are offered. */
export const PRICE_TIER_CODES = ['retail', 'dealer', 'commercial'] as const;

/** The fewest characters the palette searches for. */
export const SEARCH_MIN_CHARS = 2;

/** The largest quantity one quote line takes (`QUOTE_MAX_QTY`). */
export const QUOTE_MAX_QTY = 100_000;

/** What the queue does after a call outcome, in the order the settings page offers them. */
export const DISPOSITION_NEXT_ACTIONS = [
  'callback',
  'retry',
  'qualified',
  'not_interested',
  'wrong_number',
  'nurture',
] as const satisfies readonly DispositionNextAction[];

/** What a lead score rule looks at. */
export const SCORE_FACTORS = [
  'source',
  'segment',
  'district',
  'system_size',
  'age_days',
] as const satisfies readonly ScoreFactor[];

/** The units a system-size rule reads a lead's size in. */
export const SYSTEM_SIZE_UNITS = ['kw', 'hp'] as const satisfies readonly SystemSizeUnit[];

/** Every lead detail a stage's exit rules may name, recorded today or by the sizing panel. */
export const STAGE_EXIT_FIELDS = [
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
] as const satisfies readonly StageExitField[];

/** The lead details a stage may require today (`RECORDED_STAGE_EXIT_FIELDS`). */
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

/** The stages every pipeline keeps, which cannot be archived (`PROTECTED_STAGE_KEYS`). */
export const PROTECTED_STAGE_KEYS = ['new', 'qualified', 'quoted'] as const;

/** How a referral commission is worked out. */
export const COMMISSION_BASES = [
  'fixed',
  'percent',
  'per_kw',
  'per_hp',
] as const satisfies readonly CommissionBasis[];

/** The limits the settings forms hold to, as the contracts do. */
export const LOCK_HOURS_MAX = 720;
export const FIRST_CONTACT_SLA_MAX = 10_080;
export const SCORE_POINTS_LIMIT = 50;
/** A customers search looks for a name, contact or village from three characters. */
export const CUSTOMER_SEARCH_MIN_CHARS = 3;
/** Scopes from narrowest to widest (`SCOPES`). */
export const SCOPE_VALUES = ['own', 'team', 'entity', 'all'] as const satisfies readonly Scope[];

/** The two cost permissions (`COST_PERMISSIONS`): the role editor warns on each. */
export const COST_PERMISSION_KEYS = [
  'finance.cost.read',
  'procurement.rate.read',
] as const satisfies readonly PermissionKey[];
/** `files.status`. */
export const FILE_STATUSES = [
  'pending',
  'scanning',
  'scanned',
  'not_scanned',
  'masked',
  'ready',
  'rejected',
] as const satisfies readonly FileStatus[];

/** What a stored file is for. */
export const FILE_PURPOSES = [
  'job_photo',
  'survey_photo',
  'qc_photo',
  'receipt',
  'signature',
  'selfie',
  'customer_document',
  'import',
  'quote_pdf',
  'signed_quote',
  'entity_logo',
  'letterhead',
  'print_proof',
  'knowledge',
  'consent_evidence',
  'call_recording',
  'whatsapp_media',
  'call_transcript',
  // U1 vendors and supplier quotes.
  'vendor_quote',
  // Q1 labels.
  'label_sheet',
  // U2 purchase orders.
  'purchase_order_pdf',
  // FN1: a proforma's PDF.
  'proforma_pdf',
  // HP1: a role's one-page guide.
  'role_guide',
  // DP1: a person's export.
  'privacy_export',
  // F4: a check-in's selfie and an expense line's receipt.
  'attendance_selfie',
  'expense_receipt',
  // D2: a dispatch's arrival photo and its challan's PDF.
  'arrival_photo',
  'challan_pdf',
  // J11: a project's handover kit.
  'handover_kit_pdf',
  // J10: a gate's DISCOM pack.
  'discom_pack_pdf',
  // HR4: a month's salary sheet for the CA.
  'salary_sheet',
] as const satisfies readonly FilePurpose[];

/** The types an upload may be, each with its short name under `files.types`. */
export const UPLOAD_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'audio/wav',
] as const satisfies readonly UploadContentType[];

/** Why the checks refused a file; each has a sentence under `errors`. */
export const FILE_REJECT_REASONS = [
  'file_infected',
  'file_scan_failed',
  'file_not_scanned',
  'file_unreadable',
  'file_image_too_large',
  'file_pdf_active_content',
  'file_pdf_too_many_pages',
  'file_mask_failed',
  'file_pdf_page_too_dense',
  'file_masking_unavailable',
  'file_upload_abandoned',
  'file_replaced',
  'file_audio_too_long',
] as const satisfies readonly FileRejectReason[];

/** What the malware scan said, and what the checks did to the bytes. */
export const FILE_SCAN_VERDICTS = [
  'no_threats_found',
  'not_scanned',
] as const satisfies readonly FileScanVerdictInput[];
/** The documents the render worker prints, each with its name under `activity.values`. */
export const PDF_DOCUMENT_TYPES = [
  'quote',
  'proforma',
  'delivery_challan',
  'handover_kit',
  'company_letterhead_proof',
  // U2 purchase orders.
  'purchase_order',
  // HP1: a role's one-page guide.
  'role_guide',
  // J10: a gate's DISCOM pack.
  'discom_pack',
] as const satisfies readonly PdfDocumentType[];

export const FILE_SANITISING = [
  're_encoded',
  'pdf_checked',
  'masked',
  'sheet_checked',
  'document_checked',
  'audio_checked',
  'recording_checked',
] as const satisfies readonly FileSanitising[];

/** `PLAYBOOK_DIRECTIVE_TYPES` (`@shakti/contracts`). */
export const PLAYBOOK_TYPE_VALUES = ['policy', 'priority', 'target', 'sop', 'faq', 'tone'] as const;

/** `PLAYBOOK_AUDIENCES` (`@shakti/contracts`). */
export const PLAYBOOK_AUDIENCE_VALUES = ['customer', 'staff', 'management'] as const;

/** `PLAYBOOK_DIRECTIVE_STATES` (`@shakti/contracts`). */
export const PLAYBOOK_STATE_VALUES = ['draft', 'approved', 'retired'] as const;

/** `PLAYBOOK_RESOLUTIONS` (`@shakti/contracts`). */
export const PLAYBOOK_RESOLUTION_VALUES = ['not_a_conflict', 'other_retired'] as const;
/** The systems whose messages land in `webhook_inbox` (phase 2 design §5.1). */
export const WEBHOOK_PROVIDERS = [
  'meta_whatsapp',
  'meta_leadgen',
  'google_leadform',
  'exotel_status',
  'exotel_incoming',
  'livekit',
] as const satisfies readonly WebhookProvider[];

// H1 stock ledger
/** A hub's kinds, in the order the hub form offers them. */
export const WAREHOUSE_KINDS = [
  'godown',
  'factory',
  'transit',
] as const satisfies readonly WarehouseKind[];

/** A bin's kinds. */
export const BIN_KINDS = [
  'storage',
  'receiving',
  'dispatch',
  'quarantine',
  'surplus',
  'transit',
] as const satisfies readonly BinKind[];

/** The kinds a person gives a bin. */
export const EDITABLE_BIN_KINDS = [
  'storage',
  'quarantine',
  'surplus',
] as const satisfies readonly EditableBinKind[];

/** The states of a serial. */
export const SERIAL_STATES = [
  'in_stock',
  'reserved',
  'picked',
  'in_transit',
  'with_customer',
  'faulty',
  'with_supplier',
  'scrapped',
] as const satisfies readonly SerialState[];

/** Why stock moved. */
export const STOCK_REASONS = [
  'opening',
  'receipt',
  'transfer',
  'pick',
  'issue',
  'return_customer',
  'return_supplier',
  'adjust_gain',
  'adjust_loss',
  'damage',
  'count',
  'warranty_replacement',
  'surplus_in',
  'surplus_out',
  'reversal',
] as const satisfies readonly StockReason[];

/** The adjustments the Adjust dialog offers. */
export const STOCK_ADJUSTMENTS = [
  'gain',
  'loss',
  'damage',
] as const satisfies readonly StockAdjustment[];

// H3 stock counts
/** A stock count's states (the `stock-count` machine), in the order a count moves. */
export const STOCK_COUNT_STATES = [
  'open',
  'counting',
  'review',
  'posted',
  'cancelled',
] as const satisfies readonly StockCountState[];

/** What a count covers. */
export const STOCK_COUNT_SCOPES = [
  'hub',
  'bins',
  'items',
] as const satisfies readonly StockCountScope[];

/** Where an item in a bin stands for its counter. */
export const STOCK_COUNT_LINE_STATES = [
  'to_count',
  'counted',
  'recount',
] as const satisfies readonly StockCountLineState[];

// R3 warranty claims
/** The states of a warranty claim, in the order its steps run. */
export const WARRANTY_CLAIM_STATES = [
  'raised',
  'serial_identified',
  'replacement_issued',
  'rma_raised',
  'closed',
  'rejected',
] as const satisfies readonly WarrantyClaimState[];

/** How a supplier settles a claim. */
export const WARRANTY_SETTLEMENTS = [
  'credit',
  'replacement',
] as const satisfies readonly WarrantySettlement[];

// TC2 Tally ingest.
/** Why a connector is not reading a Tally company, from its heartbeat. */
export const TALLY_COMPANY_PROBLEMS = [
  'no_books_from',
  'tally_behind_bos',
  'waiting_on_bos',
  'snapshot_too_large',
] as const satisfies readonly TallyCompanyProblem[];

/** The alerts the jobs check raises about a connector. */
export const TALLY_CONNECTOR_ALERTS = [
  'silent',
  'rows_held',
] as const satisfies readonly TallyConnectorAlert[];

/** A daily Tally snapshot's states. */
export const TALLY_SNAPSHOT_STATES = [
  'receiving',
  'applied',
  'held',
  'confirmed',
  'superseded',
] as const;

// U2 purchase orders
/** A purchase order's states, in the order the machine moves through them. */
export const PURCHASE_ORDER_STATES = [
  'draft',
  'approved',
  'sent',
  'partially_received',
  'received',
  'closed',
  'cancelled',
] as const satisfies readonly PurchaseOrderState[];

/** How a purchase order reached its vendor. */
export const PURCHASE_ORDER_SENT_VIA = [
  'email',
  'by_hand',
] as const satisfies readonly PurchaseOrderSentVia[];

/**
 * The states a purchase order's PDF prints in once the order was approved
 * (`purchaseOrderPdfVersion` in the contracts): never a draft.
 */
export const PURCHASE_ORDER_PRINTED_STATES = [
  'approved',
  'sent',
  'partially_received',
  'received',
  'closed',
  'cancelled',
] as const satisfies readonly PurchaseOrderState[];

/** A goods receipt's states. */
export const GOODS_RECEIPT_STATES = [
  'posted',
  'reversed',
] as const satisfies readonly GoodsReceiptState[];

// HR1 people and leave
/** The states of a leave request, in the order the machine moves through them. */
export const LEAVE_REQUEST_STATES = [
  'requested',
  'approved',
  'rejected',
  'cancelled',
] as const satisfies readonly LeaveRequestState[];

/** The movements of a leave balance. */
export const LEAVE_MOVEMENT_KINDS = [
  'grant',
  'use',
  'adjust',
] as const satisfies readonly LeaveMovementKind[];

/** The ISO days of the week, Monday (1) to Sunday (7). */
export const ISO_WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

// F4 attendance and expense capture
/** A check-in's types: at the office or hub, or at a visit's site. */
export const ATTENDANCE_EVENT_TYPES = [
  'office_in',
  'office_out',
  'site_in',
  'site_out',
] as const satisfies readonly AttendanceEventType[];

/** The kinds of place people check in at. */
export const ATTENDANCE_SITE_KINDS = [
  'office',
  'hub',
] as const satisfies readonly AttendanceSiteKind[];

/** What an expense line is for. */
export const EXPENSE_CATEGORIES = [
  'travel',
  'fuel',
  'food',
  'site_purchase',
] as const satisfies readonly ExpenseCategory[];

/** The states of an expense claim, in the order the machine moves through them. */
export const EXPENSE_CLAIM_STATES = [
  'draft',
  'submitted',
  'manager_approved',
  'approved',
  'rejected',
  'reimbursed',
] as const satisfies readonly ExpenseClaimState[];

/** The most lines a claim carries (`EXPENSE_CLAIM_MAX_LINES`). */
export const EXPENSE_CLAIM_MAX_LINES = 30;

// HR2 attendance review and regularisation
/** The states of a request to correct a day, in the order the machine moves through them. */
export const REGULARISATION_STATES = [
  'requested',
  'approved',
  'rejected',
  'cancelled',
] as const satisfies readonly RegularisationState[];

/** A decision on a check-in under review. */
export const CHECK_IN_REVIEW_DECISIONS = [
  'accepted',
  'rejected',
] as const satisfies readonly CheckInReviewDecision[];

/** A day's status, the first that applies. */
export const ATTENDANCE_DAY_STATUSES = [
  'not_due',
  'on_leave',
  'holiday',
  'weekly_off',
  'waiting_review',
  'absent',
  'half_day',
  'late',
  'present',
] as const satisfies readonly AttendanceDayStatus[];

/** What is marked beside a day's status. */
export const ATTENDANCE_DAY_MARKS = [
  'late',
  'no_check_out',
  'regularised',
  'outside_geofence',
  'worked_on_day_off',
  'no_place',
] as const satisfies readonly AttendanceDayMark[];

/** The shortest and longest reason or note (`ATTENDANCE_NOTE_MIN`, `ATTENDANCE_NOTE_MAX`). */
export const ATTENDANCE_NOTE_MIN = 3;
export const ATTENDANCE_NOTE_MAX = 300;

/** The most check-ins one review decides (`CHECK_IN_REVIEW_MAX`). */
export const CHECK_IN_REVIEW_MAX = 100;

// FN5 expense approval and reimbursement
/** The approvers' views of a company's claims (`EXPENSE_APPROVAL_VIEWS`). */
export const EXPENSE_APPROVAL_VIEWS = [
  'waiting',
  'submitted',
  'manager_approved',
  'approved',
  'rejected',
  'reimbursed',
] as const satisfies readonly ExpenseApprovalView[];

/** A rejection's reason, 3 to 300 characters (`EXPENSE_REJECTION_REASON_MIN` and `_MAX`). */
export const EXPENSE_REJECTION_REASON_MIN = 3;
export const EXPENSE_REJECTION_REASON_MAX = 300;

// H2 reservations and availability
/** The states of a reservation. */
export const RESERVATION_STATES = [
  'active',
  'picked',
  'released',
  'lapsed',
] as const satisfies readonly ReservationState[];

// VC1 Voice Command mode
/** The states of a spoken task's proposal (`voice_command` machine). */
export const VOICE_COMMAND_STATE_VALUES = [
  'proposed',
  'confirmed',
  'discarded',
] as const satisfies readonly VoiceCommandState[];

// D2 dispatch, challans and the e-way bill gate
/** A dispatch's kinds: a delivery, a collection at the hub, a transfer between hubs. */
export const DISPATCH_KINDS = [
  'delivery',
  'collect',
  'transfer',
] as const satisfies readonly DispatchKind[];

/** A dispatch's states, in the order it moves through them. */
export const DISPATCH_STATES = [
  'draft',
  'ready',
  'in_transit',
  'delivered',
  'cancelled',
] as const satisfies readonly DispatchState[];

// R2 returns and the surplus pool
/** A return's kinds: from a customer after a delivery, or to a supplier after a receipt. */
export const RETURN_KINDS = ['customer', 'supplier'] as const satisfies readonly ReturnKind[];

/** A return's states. */
export const RETURN_STATES = [
  'draft',
  'received',
  'closed',
  'sent',
  'cancelled',
] as const satisfies readonly ReturnState[];

/** What is decided of a customer return's goods. */
export const RETURN_DECISIONS = [
  'storage',
  'surplus',
  'scrapped',
] as const satisfies readonly ReturnDecision[];

/** A lot of leftover stock's states. */
export const SURPLUS_STATES = [
  'available',
  'held',
  'reused',
  'scrapped',
] as const satisfies readonly SurplusState[];

/** A line's availability: in stock, partly in stock, or on order. */
export const AVAILABILITY_STATUSES = [
  'covered',
  'partly_covered',
  'short',
] as const satisfies readonly AvailabilityStatus[];
// J1 projects
/** A project's states, in the order the list's filter offers them. */
export const PROJECT_STATES = [
  'active',
  'on_hold',
  'completed',
  'cancelled',
] as const satisfies readonly ProjectState[];

/** The flows a project follows. */
export const PROJECT_FLOWS = ['standard', 'surya_ghar'] as const satisfies readonly ProjectFlow[];

/** The segments a project is made for. */
export const PROJECT_SEGMENTS = [
  'farmer_pumps',
  'residential_rooftop',
  'commercial_epc',
] as const satisfies readonly ProjectSegment[];

/** A step's states. */
export const MILESTONE_STATES = [
  'open',
  'done',
  'skipped',
] as const satisfies readonly MilestoneState[];

/** The standard steps a project copies when its company published none (`WORKSHOP_DEFAULTS`). */
export const DEFAULT_PROJECT_STEPS = [
  'survey',
  'dispatch',
  'install',
  'commission',
  'handover',
] as const;
// J2 customer loans
/** A customer loan's states (the `customer-loan` machine). */
export const CUSTOMER_LOAN_STATES = [
  'applied',
  'sanctioned',
  'disbursed',
  'rejected',
] as const satisfies readonly CustomerLoanState[];

/** The states in which a loan is its order's one active loan. */
export const ACTIVE_LOAN_STATE_VALUES = [
  'applied',
  'sanctioned',
  'disbursed',
] as const satisfies readonly CustomerLoanState[];

/** What an order's dispatch waits for on its loan. */
export const LOAN_DISPATCH_GATES = [
  'disbursed',
  'sanctioned',
  'none',
] as const satisfies readonly LoanDispatchGate[];
// J6 QC checklists, inspections and cost lines
/** What a checklist item asks for, in the order the editor offers them. */
export const CHECKLIST_ITEM_KINDS = [
  'yes_no',
  'number',
  'text',
  'photo_required',
] as const satisfies readonly ChecklistItemKind[];

/** A quality check's states. */
export const QC_INSPECTION_STATES = [
  'submitted',
  'signed_off',
  'rejected',
] as const satisfies readonly QcInspectionState[];

/** The kinds of a project's charge, in the order the form offers them. */
export const COST_LINE_KINDS = [
  'labour',
  'contractor',
  'other_direct',
] as const satisfies readonly CostLineKind[];

/** A vendor's kinds. */
export const VENDOR_KINDS = ['supplier', 'contractor'] as const satisfies readonly VendorKind[];

/** The most items a checklist holds (`CHECKLIST_ITEMS_MAX`). */
export const CHECKLIST_ITEMS_MAX_WEB = 40;
// Q1 labels
/** What a QR label is for. */
export const LABEL_KINDS = ['serial', 'bin', 'package'] as const satisfies readonly LabelKind[];

/** FN3: whose outstanding the ageing view shows (`AGEING_KINDS`). */
export const AGEING_KINDS = ['all', 'customer', 'dealer'] as const satisfies readonly AgeingKind[];

/** At most this many labels in one sheet, and in one reprint. */
export const LABEL_SHEET_MAX = 500;
export const LABEL_REPRINT_MAX = 100;
// J5 scheduling board
/** The kinds of a person's time away. */
export const UNAVAILABILITY_KINDS = [
  'leave',
  'training',
  'other',
] as const satisfies readonly UnavailabilityKind[];

// FN1 proformas and payment milestones (docs/03-roadmap-appendix/phase5.md §6.1).
/** When a payment falls due, in the order Settings › Payment terms offers them. */
export const MILESTONE_DUE_RULES = [
  'on_confirmation',
  'before_dispatch',
  'on_installation',
  'days_after_invoice',
] as const satisfies readonly MilestoneDueRule[];
/** What a customer loan must reach before a payment falls due. */
export const MILESTONE_LOAN_GATES = [
  'none',
  'sanctioned',
  'disbursed',
] as const satisfies readonly MilestoneLoanGate[];
/** Where a payment stands. */
export const PAYMENT_MILESTONE_STATES = [
  'pending',
  'due',
  'part_paid',
  'paid',
  'waived',
  'cancelled',
] as const satisfies readonly PaymentMilestoneState[];
/** The states of a payment still waiting for money, which the Executive may waive. */
export const OPEN_MILESTONE_STATES = [
  'pending',
  'due',
  'part_paid',
] as const satisfies readonly PaymentMilestoneState[];
/** The most payments one version of the terms holds, and the longest wait after the invoice. */
export const MILESTONE_STEPS_MAX = 10;
export const MILESTONE_DUE_DAYS_MAX = 365;
export const MILESTONE_LABEL_MAX = 60;
export const MILESTONE_REASON_MAX = 300;
// HP1 in-app help and feedback.
/** The longest feedback a person may send from the help panel, in characters. */
export const HELP_FEEDBACK_MAX_LENGTH = 1000;

// DP1 privacy rights (docs/runs/phase7/dp1-privacy-rights.md).
/** What a person asks for, in the order the case form offers them. */
export const PRIVACY_REQUEST_KINDS = [
  'access',
  'correction',
  'erasure',
  'grievance',
  'consent_withdrawal',
] as const satisfies readonly PrivacyRequestKind[];
/** Who a case is about. */
export const PRIVACY_SUBJECT_KINDS = [
  'lead',
  'contact',
  'employee',
] as const satisfies readonly PrivacySubjectKind[];
/** Where a case stands. */
export const PRIVACY_REQUEST_STATES = [
  'received',
  'in_progress',
  'answered',
  'refused',
] as const satisfies readonly PrivacyRequestState[];
/** What an erasure keeps because a law requires it, and why. */
export const PRIVACY_KEPT_RECORDS = [
  'customer',
  'sites',
  'quotes',
  'orders',
  'proformas',
  'payments',
  'loans',
  'projects',
  'warranty_claims',
  'serials',
  'consents',
  'audit_trail',
  'staff_record',
  'leave',
  // DP1b: the records of the modules merged after DP1.
  'surveys',
  'site_photos',
  'signatures',
  'handover',
  'documents',
  'visits',
  'subsidy',
  'inspections',
  'job_costs',
  'dispatches',
  'payment_reminders',
  'reconciliation',
  'accounts',
  'credit',
  'commissions',
  'privacy_requests',
  'attendance',
  'expenses',
  'incentives',
] as const satisfies readonly PrivacyKeptRecord[];
export const PRIVACY_KEPT_REASONS = [
  'tax_records',
  'payments',
  'warranty',
  'stock_ledger',
  'consent_proof',
  'audit_trail',
  'staff_records',
  'government_records',
  'pay_records',
  'job_costs',
  'reconciliation',
  'handover_proof',
] as const satisfies readonly PrivacyKeptReason[];
/** The parts of an access case's copy. */
export const PRIVACY_EXPORT_SECTIONS = [
  'people',
  'phones',
  'customers',
  'sites',
  'consents',
  'leads',
  'qualifications',
  'sizings',
  'timeline',
  'calls',
  'tasks',
  'quotes',
  'orders',
  'payments',
  'loans',
  'messages',
  'media',
  'warranty_claims',
  'serials',
  'projects',
  'surveys',
  'site_photos',
  'signatures',
  'documents',
  'visits',
  'subsidy',
  'dispatches',
  'handover',
  'employee',
  'leave',
  'attendance',
  'expenses',
  'incentives',
  'feedback',
] as const satisfies readonly PrivacyExportSection[];
/** What an erasure removed, by kind. */
export const PRIVACY_ERASED_RECORDS = [
  'notes',
  'phones',
  'messages',
  'files',
  'people',
  'sites',
  'customers',
  'leads',
  'qualifications',
  'sizings',
  'documents',
  'intakes',
  'visit_offers',
  'notices',
] as const satisfies readonly PrivacyErasedRecord[];
// FN4 stock valuation reconciliation: where Tally's figure came from, and the note and reason
// limits.
export const STOCK_CHECK_TALLY_SOURCES = [
  'entered',
  'connector',
] as const satisfies readonly StockCheckTallySource[];
export const STOCK_CHECK_NOTE_MAX = 500;
export const STOCK_CHECK_REASON_MAX = 300;
// FN6 job costing: the kinds of cost, the summary's groupings, what wrote an entry, the longest
// period a list or summary covers, and the most costs a job sheet lists.
export const JOB_COST_TYPES = [
  'material',
  'labour',
  'expense',
  'warranty',
  'other',
] as const satisfies readonly JobCostType[];
export const JOB_COST_GROUPINGS = [
  'company',
  'segment',
  'engineer',
] as const satisfies readonly JobCostGrouping[];
export const JOB_COST_SOURCES = [
  'stock_movement',
  'project_cost_line',
  'expense_line',
  'warranty_replacement',
  'warranty_credit',
] as const satisfies readonly JobCostSource[];
export const JOB_COST_PERIOD_MAX_DAYS = 366;
export const JOB_COST_SHEET_ENTRIES_MAX = 2000;
// J8 DCR/ALMM and loan gates on dispatch: the certificate number's shape and length, how many
// serials one change takes, and why a panel is not DCR-valid.
export const DCR_CERTIFICATE_PATTERN = '[A-Za-z0-9][A-Za-z0-9/_.-]*';
export const DCR_CERTIFICATE_NO_MAX = 80;
export const DCR_SERIALS_MAX = 200;
export const DCR_PROJECT_REASONS = [
  'dcr_module_not_dcr',
  'dcr_almm_missing',
  'dcr_module_untracked',
  'dcr_certificate_missing',
  'dcr_serials_none',
] as const satisfies readonly DcrProjectReason[];
// HR3 incentives: how slabs pay, what releases an accrual, the metrics a payment releases, the
// roles a rule is for, and the limits of a rule's slabs and of a cancel's reason.
export const INCENTIVE_MODES = ['flat', 'stepped'] as const satisfies readonly IncentiveMode[];
export const INCENTIVE_RELEASES = [
  'order_paid',
  'month_confirmed',
] as const satisfies readonly IncentiveRelease[];
export const INCENTIVE_ORDER_METRICS = ['orders', 'kw'] as const satisfies readonly TargetMetric[];
export const INCENTIVE_ROLE_KEYS = [
  'executive',
  'general_manager',
  'sales_team_lead',
  'tele_caller_cc',
  'tele_caller_lc',
  'store_manager',
  'inventory_manager',
  'project_manager',
  'field_engineer',
  'accounts',
  'hr_admin',
] as const satisfies readonly StaffRoleKey[];
export const INCENTIVE_SLABS_MAX = 12;
export const INCENTIVE_SLAB_PCT_MAX = 1000;
export const INCENTIVE_REASON_MAX = 500;

// HR4 the monthly sheet for the CA (docs/03-roadmap-appendix/phase5.md §9.1).
/** Why a version after the first replaces the one before it (`SALARY_SHEET_REASON_MIN`, `_MAX`). */
export const SALARY_SHEET_REASON_MIN = 3;
export const SALARY_SHEET_REASON_MAX = 300;

// F3 field jobs in the app: the fields a survey of each kind answers, in the order the Survey tab
// shows them, and a survey's states.
export const SURVEY_FIELDS_WEB = {
  pump: [
    'pumpType',
    'drive',
    'pipeMaterial',
    'staticLevelM',
    'drawdownM',
    'deliveryHeightM',
    'pipeLengthM',
    'pipeInnerDiameterMm',
    'flowLph',
  ],
  rooftop: ['monthlyUnitsKwh', 'roofAreaSqm', 'sanctionedLoadKw'],
} as const satisfies Record<SurveyKind, readonly string[]>;
export const SURVEY_STATES_WEB = ['open', 'submitted'] as const satisfies readonly SurveyState[];

// RP1a the report library (docs/03-roadmap-appendix/phase6.md §5).
/** The library's reports, in the order the library lists them (`REPORT_KEYS`). */
export const REPORT_KEYS = [
  'funnel',
  'ad_roi',
  'quote_to_order',
  'fulfilment',
  'project_cycle',
  'loan_status',
  'subsidy_status',
  'stock_valuation',
  // RP1b: job-cost variance and incentive statements.
  'job_cost_variance',
  'incentive_statements',
] as const satisfies readonly ReportKey[];
/** How the funnel groups its leads (`FUNNEL_GROUPS`). */
export const FUNNEL_GROUPS = [
  'source',
  'campaign',
  'caller',
] as const satisfies readonly FunnelGroup[];
/** How quote to order groups its quotes (`QUOTE_ORDER_GROUPS`). */
export const QUOTE_ORDER_GROUPS = [
  'segment',
  'caller',
] as const satisfies readonly QuoteOrderGroup[];
/** How the job-cost variance shows its jobs (`JOB_COST_VARIANCE_VIEWS`, RP1b). */
export const JOB_COST_VARIANCE_VIEWS = [
  'job',
  'segment',
  'engineer',
] as const satisfies readonly JobCostVarianceView[];
/**
 * Every grouping a report offers, as the Activity log names them; RP1b's variance records its
 * view as its grouping (`job`, `engineer`).
 */
export const REPORT_GROUPS = [
  'source',
  'campaign',
  'caller',
  'segment',
  'job',
  'engineer',
] as const;
/** The longest period a report reads, in days (`REPORT_PERIOD_DAYS_MAX`). */
export const REPORT_PERIOD_DAYS_MAX = 366;
/** The most rows each report keeps (`REPORT_ROWS_MAX`). */
export const REPORT_ROWS_MAX = {
  funnel: 500,
  ad_roi: 500,
  quote_to_order: 500,
  fulfilment: 10,
  project_cycle: 200,
  loan_status: 20,
  subsidy_status: 20,
  stock_valuation: 2000,
  // RP1b
  job_cost_variance: 500,
  incentive_statements: 500,
} as const satisfies Record<ReportKey, number>;
// H4 the Inventory home and stock reports
/** The home's figures, in the home's order (`INVENTORY_HOME_FIGURES`). */
export const INVENTORY_HOME_FIGURES = [
  'toPick',
  'ready',
  'ewayLapsing',
  'reorderAlerts',
  'awaitingApproval',
  'overdueOrders',
  'receiptsToday',
  'countsOpen',
  'countsCounting',
  'countsInReview',
  'claimsRaised',
  'claimsSerialIdentified',
  'claimsReplacementIssued',
  'supplierClaims',
  'belowReorder',
  'noMovement',
  'inQuarantine',
] as const satisfies readonly InventoryHomeFigure[];
/** The stock reports (`INVENTORY_REPORTS`). */
export const INVENTORY_REPORTS = [
  'stock_on_hand',
  'movements',
  'ageing',
  'backorders',
  'purchase_orders',
] as const satisfies readonly InventoryReport[];
/** The purchase order report's views (`PURCHASE_ORDER_REPORT_VIEWS`). */
export const PURCHASE_ORDER_REPORT_VIEWS = [
  'vendors',
  'overdue',
  'reorder_alerts',
  'awaiting_approval',
  'received_today',
] as const satisfies readonly PurchaseOrderReportView[];
/** The most rows one download carries (`INVENTORY_EXPORT_ROWS_MAX`). */
export const INVENTORY_EXPORT_ROWS_MAX = 10_000;
