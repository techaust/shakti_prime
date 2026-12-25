import {
  PAPER_GIVERS,
  SUBSIDY_STAGES,
  PRIVACY_COPY_CHOICES,
  PRIVACY_ITEM_CHOICES,
  PRIVACY_ITEM_KINDS,
  PRIVACY_REQUEST_KINDS,
  PRIVACY_REQUEST_STATES,
  PRIVACY_SUBJECT_KINDS,
  // HR3 incentives
  INCENTIVE_ACCRUAL_STATES,
  INCENTIVE_ENTRY_KINDS,
  INCENTIVE_MODES,
  INCENTIVE_OUTCOMES,
  INCENTIVE_RELEASES,
  ORDER_METRICS,
  STAFF_ROLE_KEYS,
  PAYMENT_SOURCES,
  RECONCILIATION_METHODS,
  RECONCILIATION_REF_TYPES,
  RECONCILIATION_UNDO_REASONS,
  MilestoneDueRuleSchema,
  MilestoneLoanGateSchema,
  PaymentMilestoneStateSchema,
  PaymentPlanFailureSchema,
  ProformaStateSchema,
  VOICE_SESSION_MODES,
  VOICE_COMMAND_ACTION_TYPES,
  VOICE_COMMAND_STATES,
  SLA_DISMISS_REASONS,
  AGENT_ACTION_OVERTAKEN,
  AGENT_ACTION_STATES,
  AGENT_AUTONOMY,
  AGENT_FILTER_REASONS,
  AGENT_RUN_OUTCOMES,
  AGENT_DEMOTION_CAUSES,
  COPILOT_NOTE_KINDS,
  INBOX_ITEM_KINDS,
  INBOX_ITEM_STATES,
  INBOX_SUBJECT_TYPES,
  NOTICE_SUBJECT_TYPES,
  NOTICE_TYPES,
  AccountTypeSchema,
  CallerPresenceSchema,
  CALL_TRANSCRIPT_FAILURES,
  CallDirectionSchema,
  TargetMetricSchema,
  TargetPeriodSchema,
  TargetScopeSchema,
  CallNumberSeriesSchema,
  CommissionAccrualStateSchema,
  CommissionBasisSchema,
  CreditHoldReasonSchema,
  CommissionTriggerSchema,
  DispositionNextActionSchema,
  ScoreFactorSchema,
  ActivityTypeSchema,
  AUDIT_OUTCOMES,
  ConsentChannelSchema,
  EntityChannelKindSchema,
  MEDIA_SUMMARY_VERDICTS,
  MESSAGING_REFUSALS,
  WHATSAPP_HANDOFF_REASONS,
  WHATSAPP_MESSAGE_DIRECTIONS,
  WHATSAPP_MESSAGE_KINDS,
  WHATSAPP_MESSAGE_STATUSES,
  WHATSAPP_TEMPLATE_CATEGORIES,
  WHATSAPP_TEMPLATE_LANGUAGES,
  WHATSAPP_TEMPLATE_PURPOSES,
  WHATSAPP_TEMPLATE_HEADERS,
  WHATSAPP_MILESTONES,
  WHATSAPP_MILESTONE_RECORDS,
  WHATSAPP_MILESTONE_SUBJECTS,
  WHATSAPP_TEMPLATE_STATUSES,
  WHATSAPP_THREAD_HANDLERS,
  CALL_PURPOSES,
  DIALLED_SERIES,
  INBOUND_CALL_SERIES,
  PROVIDER_CALL_SERIES,
  PROVIDER_CALL_STATUSES,
  ConsentPurposeSchema,
  ConsentSourceSchema,
  ContactRoleSchema,
  CustomerLanguageSchema,
  DocTypeSchema,
  FilePurposeSchema,
  FileStatusSchema,
  ImportCreatedTypeSchema,
  ImportFormatSchema,
  ImportJobStateSchema,
  ImportKindSchema,
  ImportRowStateSchema,
  ItemCategorySchema,
  ItemUnitSchema,
  NON_STOCK_CATEGORIES,
  LeadChannelSchema,
  OpportunityStateSchema,
  PrincipalKindSchema,
  QuoteAcceptedViaSchema,
  QuoteStateSchema,
  SalesOrderStateSchema,
  ROLE_KEYS,
  SavedViewScreenSchema,
  SCOPES,
  SegmentSchema,
  SESSION_REVOKE_REASONS,
  SiteTypeSchema,
  SizingKindSchema,
  StageKindSchema,
  SubsidySchemeSchema,
  // J1 projects
  MilestoneStateSchema,
  // J6 QC and cost lines
  CostLineKindSchema,
  QcInspectionStateSchema,
  VendorKindSchema,
  ProjectFlowSchema,
  ProjectSegmentSchema,
  ProjectStateSchema,
  // J5 scheduling board
  ScheduleSlotStateSchema,
  SubsidyGateEventKindSchema,
  SubsidyGateKeySchema,
  SubsidyGateStateSchema,
  SubsidyStageSchema,
  SubsidyVisitStageSchema,
  // J11 handover and the CMC register
  CmcStateSchema,
  HandoverWarrantyBasisSchema,
  UnavailabilityKindSchema,
  SupplyKindSchema,
  TaskKindSchema,
  TaskRoutedReasonSchema,
  TaskStateSchema,
  ThemeSchema,
  ContrastSchema,
  WEBHOOK_PROVIDERS,
  INGEST_SOURCE_PROVIDERS,
  DuplicateKindSchema,
  DuplicateReasonSchema,
  DuplicateStateSchema,
  KNOWLEDGE_ERROR_REASONS,
  KNOWLEDGE_FILE_STATES,
  KNOWLEDGE_SENSITIVITIES,
  KNOWLEDGE_SOURCE_TYPES,
  KnowledgeSourceTypeSchema,
  PLAYBOOK_AUDIENCES,
  PLAYBOOK_CONFLICT_LABELS,
  PLAYBOOK_DIRECTIVE_STATES,
  PLAYBOOK_DIRECTIVE_TYPES,
  PLAYBOOK_RESOLUTIONS,
  ASK_OUTCOMES,
  LEAD_RETENTION_KEPT_REASONS,
  USER_STATUSES,
  newId,
  // H1 stock ledger
  BIN_KINDS,
  SERIAL_STATES,
  WARRANTY_CLAIM_STATES,
  WARRANTY_SETTLEMENTS,
  SERIAL_STATES_IN_BIN,
  SERIAL_STATES_OUT,
  STOCK_REASONS,
  RESERVATION_RELEASE_KINDS,
  RESERVATION_STATES,
  WAREHOUSE_KINDS,
  // D2 dispatch
  DISPATCH_KINDS,
  DISPATCH_STATES,
  EWAY_ALERT_STAGES,
  EWAY_LINKED_REF_TYPES,
  // R2 returns and the surplus pool
  RETURN_DECISIONS,
  RETURN_KINDS,
  RETURN_STATES,
  SURPLUS_SOURCE_KINDS,
  SURPLUS_STATES,
  // H3 stock counts
  STOCK_COUNT_SCOPES,
  STOCK_COUNT_STATES,
  // J3 customer documents and requirements
  DOCUMENT_FILED_BY_KINDS,
  DOCUMENT_FLOWS,
  DOCUMENT_KINDS,
  DOCUMENT_REQUIREMENT_KEYS,
  IDENTITY_DOCUMENT_KINDS,
  SENSITIVE_DOCUMENT_KINDS,
  // J7 document collection on WhatsApp
  DOCUMENT_INTAKE_STATES,
  DOCUMENT_REQUEST_CLOSE_REASONS,
  DOCUMENT_REQUEST_SEND_OUTCOMES,
  DOCUMENT_REVIEW_REASONS,
  // TC2 Tally ingest
  TALLY_COMPANY_PROBLEMS,
  TALLY_PURCHASE_VOUCHER_TYPES,
  TALLY_REVIEW_REASONS,
  TALLY_SALES_VOUCHER_TYPES,
  TALLY_SNAPSHOT_STATES,
  TALLY_VOUCHER_STATES,
  TALLY_VOUCHER_TYPES,
  // TC4 the connector's update reports
  TALLY_UPDATE_PROBLEMS,
  // U2 purchase orders
  GOODS_RECEIPT_STATES,
  PURCHASE_ORDER_SENT_VIA,
  PURCHASE_ORDER_SOURCES,
  PURCHASE_ORDER_STATES,
  // HR1 people and leave
  LEAVE_MOVEMENT_KINDS,
  LEAVE_REQUEST_STATES,
  // F1 field app foundation
  MOBILE_DEVICE_REVOKE_REASONS,
  // FN4 stock valuation reconciliation
  STOCK_CHECK_TALLY_SOURCES,
  // J2 customer loans
  ACTIVE_LOAN_STATES,
  CUSTOMER_LOAN_STATES,
  LOAN_DISPATCH_GATES,
  // F4 attendance and expense capture
  ATTENDANCE_EVENT_TYPES,
  ATTENDANCE_SITE_KINDS,
  EXPENSE_CATEGORIES,
  EXPENSE_CLAIM_STATES,
  // FN5 expense approval and reimbursement
  JOB_COST_TYPES,
  FIELD_PHOTO_PURPOSES,
  SURVEY_KINDS,
  SURVEY_PHOTO_REQUIREMENTS,
  SURVEY_STATES,
  // J10 DISCOM packs
  DiscomPackReasonSchema,
  DiscomPackStateSchema,
  // HR2 attendance review and regularisation
  CHECK_IN_REVIEW_DECISIONS,
  REGULARISATION_STATES,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { asMigrator, closeDb, createTestPrincipal, withoutContext } from '../../src/testing/index';

afterAll(closeDb);

/**
 * Every list-valued check constraint and the contract enum it must equal (AUDIT M43). A value
 * added on one side only would pass validation and then fail in the database, or the reverse.
 */
const PAIRS: Record<string, readonly string[]> = {
  agent_actions_autonomy_check: AGENT_AUTONOMY,
  agent_actions_state_check: AGENT_ACTION_STATES,
  agent_actions_overtaken_by_check: AGENT_ACTION_OVERTAKEN,
  agent_configs_autonomy_check: AGENT_AUTONOMY,
  agent_runs_outcome_check: AGENT_RUN_OUTCOMES,
  // AU1
  agent_configs_demotion_cause_check: AGENT_DEMOTION_CAUSES,
  agent_runs_filter_reason_check: AGENT_FILTER_REASONS,
  inbox_items_kind_check: INBOX_ITEM_KINDS,
  inbox_items_state_check: INBOX_ITEM_STATES,
  inbox_items_subject_type_check: INBOX_SUBJECT_TYPES,
  // AU1: what a run's trace is about.
  agent_run_traces_subject_type_check: INBOX_SUBJECT_TYPES,
  inbox_items_segment_check: SegmentSchema.options,
  inbox_items_consent_channel_check: ConsentChannelSchema.options,
  // Only routed work carries the channel of a consent that came with the enquiry.
  inbox_items_consent_routed_check: INBOX_ITEM_KINDS.filter((k) => k === 'routed_work'),
  notifications_type_check: NOTICE_TYPES,
  notifications_subject_type_check: NOTICE_SUBJECT_TYPES,
  notification_preferences_type_check: NOTICE_TYPES,
  account_contacts_role_check: ContactRoleSchema.options,
  accounts_type_check: AccountTypeSchema.options,
  activities_type_check: ActivityTypeSchema.options,
  audit_logs_actor_kind_check: PrincipalKindSchema.options,
  audit_logs_outcome_check: AUDIT_OUTCOMES,
  call_dispositions_next_action_check: DispositionNextActionSchema.options,
  call_dispositions_segment_check: SegmentSchema.options,
  commission_rules_basis_check: CommissionBasisSchema.options,
  commission_rules_trigger_check: CommissionTriggerSchema.options,
  composite_supply_rules_segment_check: SegmentSchema.options,
  consents_channel_check: ConsentChannelSchema.options,
  entity_channels_channel_check: EntityChannelKindSchema.options,
  consents_purpose_check: ConsentPurposeSchema.options,
  consents_source_check: ConsentSourceSchema.options,
  contacts_preferred_language_check: CustomerLanguageSchema.options,
  customer_sites_type_check: SiteTypeSchema.options,
  document_sequences_doc_type_check: DocTypeSchema.options,
  duplicate_candidates_kind_check: DuplicateKindSchema.options,
  duplicate_candidates_reason_check: DuplicateReasonSchema.options,
  duplicate_candidates_state_check: DuplicateStateSchema.options,
  // Which pair columns a candidate fills is named by its kind; only an open one is undecided.
  duplicate_candidates_pair_check: DuplicateKindSchema.options,
  duplicate_candidates_decided_check: DuplicateStateSchema.extract(['open']).options,
  files_purpose_check: FilePurposeSchema.options,
  files_status_check: FileStatusSchema.options,
  import_jobs_format_check: ImportFormatSchema.options,
  import_jobs_kind_check: ImportKindSchema.options,
  import_jobs_state_check: ImportJobStateSchema.options,
  import_mapping_templates_kind_check: ImportKindSchema.options,
  import_rows_created_type_check: ImportCreatedTypeSchema.options,
  // Only a ready row is held back while the others go in.
  import_rows_held_back_check: ['valid'],
  // Only a row the job's undo went through says its record was kept.
  import_rows_kept_in_use_check: ['rolled_back'],
  import_rows_state_check: ImportRowStateSchema.options,
  items_unit_check: ItemUnitSchema.options,
  lead_score_rules_factor_check: ScoreFactorSchema.options,
  lead_score_rules_segment_check: SegmentSchema.options,
  items_category_check: ItemCategorySchema.options,
  // C5: a purchase unit is one of the units; only a category that may be a service leaves stock.
  items_purchase_unit_check: ItemUnitSchema.options,
  items_stocked_check: NON_STOCK_CATEGORIES,
  lead_sources_channel_check: LeadChannelSchema.options,
  opportunities_state_check: OpportunityStateSchema.options,
  opportunities_retention_kept_reason_check: LEAD_RETENTION_KEPT_REASONS,
  pipeline_stages_kind_check: StageKindSchema.options,
  pipelines_segment_check: SegmentSchema.options,
  principals_kind_check: PrincipalKindSchema.options,
  roles_key_check: ROLE_KEYS,
  role_permissions_scope_check: SCOPES,
  saved_views_screen_check: SavedViewScreenSchema.options,
  sizings_kind_check: SizingKindSchema.options,
  quotes_state_check: QuoteStateSchema.options,
  quotes_scheme_check: SubsidySchemeSchema.options,
  quotes_supply_kind_check: SupplyKindSchema.options,
  // The GST split names each kind of supply once (audit 2026-10, DATA-7).
  quotes_gst_split_check: SupplyKindSchema.options,
  // Only a withdrawn quote carries the reason it was withdrawn.
  quotes_withdrawn_reason_check: QuoteStateSchema.extract(['withdrawn']).options,
  quote_lines_unit_check: ItemUnitSchema.options,
  quotes_accepted_via_check: QuoteAcceptedViaSchema.options,
  // An accepted quote says how, and keeps it when its draft order is cancelled and it is withdrawn;
  // the signed copy is named exactly for a signed upload.
  // ('accepted' is named twice: an accepted quote says how, and only it or a withdrawn one may.)
  quotes_acceptance_check: ['accepted', 'accepted', 'signed_upload', 'withdrawn'],
  sales_orders_account_type_check: AccountTypeSchema.options,
  sales_orders_state_check: SalesOrderStateSchema.options,
  sales_orders_supply_kind_check: SupplyKindSchema.options,
  sales_orders_gst_split_check: SupplyKindSchema.options,
  // A draft is not confirmed; every state past it but a cancel keeps when it was.
  sales_orders_confirmed_check: SalesOrderStateSchema.exclude(['cancelled']).options,
  sales_orders_credit_hold_check: CreditHoldReasonSchema.options,
  // Only a cancelled order carries the reason it was cancelled.
  sales_orders_cancel_reason_check: SalesOrderStateSchema.extract(['cancelled']).options,
  sales_order_lines_unit_check: ItemUnitSchema.options,
  commission_accruals_basis_check: CommissionBasisSchema.options,
  commission_accruals_state_check: CommissionAccrualStateSchema.options,
  commission_accruals_cancel_check: CommissionAccrualStateSchema.extract(['cancelled']).options,
  // FN1 proformas and payment milestones.
  proformas_state_check: ProformaStateSchema.options,
  proformas_supply_kind_check: SupplyKindSchema.options,
  proformas_gst_split_check: SupplyKindSchema.options,
  // Only a cancelled proforma says why.
  proformas_cancel_check: ProformaStateSchema.extract(['cancelled']).options,
  payment_milestone_templates_segment_check: SegmentSchema.options,
  payment_milestones_due_rule_check: MilestoneDueRuleSchema.options,
  // Only a payment due days after the invoice names its days.
  payment_milestones_due_days_check: MilestoneDueRuleSchema.extract(['days_after_invoice']).options,
  payment_milestones_loan_gate_check: MilestoneLoanGateSchema.options,
  payment_milestones_state_check: PaymentMilestoneStateSchema.options,
  // What is paid matches the state: nothing while pending or due, part, or all.
  payment_milestones_paid_check: PaymentMilestoneStateSchema.extract([
    'pending',
    'due',
    'part_paid',
    'paid',
  ]).options,
  // FN1 fix round: why the platform could not plan an order's payments.
  sales_orders_payment_plan_failure_check: PaymentPlanFailureSchema.options,
  // Only a waived milestone carries its waiver.
  payment_milestones_waive_check: PaymentMilestoneStateSchema.extract(['waived']).options,
  // Only a pump sizing names a catalogue pump.
  sizings_item_kind_check: SizingKindSchema.extract(['pump']).options,
  tasks_kind_check: TaskKindSchema.options,
  // Why a sizing review came to a manager rather than a team lead.
  tasks_routed_reason_check: TaskRoutedReasonSchema.options,
  targets_scope_check: TargetScopeSchema.options,
  targets_metric_check: TargetMetricSchema.options,
  targets_period_check: TargetPeriodSchema.options,
  // A period starts on its first day: the check names each length of period.
  targets_starts_on_check: TargetPeriodSchema.options,
  calls_direction_check: CallDirectionSchema.options,
  calls_number_series_check: CallNumberSeriesSchema.options,
  tasks_state_check: TaskStateSchema.options,
  sessions_revoked_reason_check: SESSION_REVOKE_REASONS,
  users_status_check: USER_STATUSES,
  users_theme_check: ThemeSchema.options,
  users_contrast_check: ContrastSchema.options,
  knowledge_files_sensitivity_check: KNOWLEDGE_SENSITIVITIES,
  knowledge_files_source_type_check: KNOWLEDGE_SOURCE_TYPES,
  // Only a recording has a transcript (K3).
  knowledge_files_transcript_source_check: KnowledgeSourceTypeSchema.extract(['audio']).options,
  knowledge_files_state_check: KNOWLEDGE_FILE_STATES,
  knowledge_files_error_reason_check: KNOWLEDGE_ERROR_REASONS,
  knowledge_chunks_sensitivity_check: KNOWLEDGE_SENSITIVITIES,
  playbook_directives_type_check: PLAYBOOK_DIRECTIVE_TYPES,
  playbook_directives_audience_check: PLAYBOOK_AUDIENCES,
  playbook_directives_state_check: PLAYBOOK_DIRECTIVE_STATES,
  playbook_conflict_checks_label_check: PLAYBOOK_CONFLICT_LABELS,
  playbook_conflict_checks_resolution_check: PLAYBOOK_RESOLUTIONS,
  ask_messages_outcome_check: ASK_OUTCOMES,
  caller_profiles_presence_check: CallerPresenceSchema.options,
  caller_profiles_languages_check: CustomerLanguageSchema.options,
  caller_profiles_segments_check: SegmentSchema.options,
  webhook_inbox_provider_check: WEBHOOK_PROVIDERS,
  whatsapp_threads_handled_by_check: WHATSAPP_THREAD_HANDLERS,
  whatsapp_threads_handoff_reason_check: WHATSAPP_HANDOFF_REASONS,
  // Handed to people with a reason and a time: the check names the people's handler twice.
  whatsapp_threads_handoff_check: ['people', 'people'],
  whatsapp_messages_direction_check: WHATSAPP_MESSAGE_DIRECTIONS,
  whatsapp_messages_kind_check: WHATSAPP_MESSAGE_KINDS,
  whatsapp_messages_status_check: WHATSAPP_MESSAGE_STATUSES,
  whatsapp_messages_refusal_check: MESSAGING_REFUSALS,
  // An inbound message's shape differs from an outbound one's; a refused one has its refusal.
  whatsapp_messages_direction_shape_check: ['inbound'],
  whatsapp_messages_refused_check: ['refused'],
  // A template, or the platform's confirmation of a STOP, names its template.
  whatsapp_messages_template_check: WHATSAPP_MESSAGE_KINDS.filter(
    (k) => k === 'template' || k === 'system',
  ),
  // W2: a summary is a JSON object, and only a media message has one; without a file, only `not_kept`.
  whatsapp_messages_media_summary_check: [
    'object',
    ...WHATSAPP_MESSAGE_KINDS.filter((k) => k === 'media'),
    ...MEDIA_SUMMARY_VERDICTS.filter((v) => v === 'not_kept'),
    // The summary's field the check reads.
    'verdict',
  ],
  whatsapp_templates_language_check: WHATSAPP_TEMPLATE_LANGUAGES,
  whatsapp_templates_category_check: WHATSAPP_TEMPLATE_CATEGORIES,
  whatsapp_templates_status_check: WHATSAPP_TEMPLATE_STATUSES,
  whatsapp_templates_purpose_check: WHATSAPP_TEMPLATE_PURPOSES,
  whatsapp_templates_header_check: WHATSAPP_TEMPLATE_HEADERS,
  whatsapp_milestones_milestone_check: WHATSAPP_MILESTONES,
  whatsapp_milestone_sends_milestone_check: WHATSAPP_MILESTONES,
  whatsapp_milestone_sends_subject_kind_check: WHATSAPP_MILESTONE_SUBJECTS,
  whatsapp_milestone_sends_outcome_check: WHATSAPP_MILESTONE_RECORDS,
  // A queued milestone names its chat and message.
  whatsapp_milestone_sends_shape_check: ['queued'],
  ingest_sources_provider_check: INGEST_SOURCE_PROVIDERS,
  // Only a Lead Ads form is fetched with a Page token.
  ingest_sources_page_token_check: ['meta_leadgen'],
  ingest_sources_consent_channels_check: ConsentChannelSchema.options,
  ingest_sources_consent_purpose_check: ConsentPurposeSchema.options,
  copilot_notes_kind_check: COPILOT_NOTE_KINDS,
  provider_calls_direction_check: CallDirectionSchema.options,
  provider_calls_series_check: PROVIDER_CALL_SERIES,
  provider_calls_purpose_check: CALL_PURPOSES,
  provider_calls_status_check: PROVIDER_CALL_STATUSES,
  // Only a completed call is held for its summary.
  provider_calls_summary_claim_check: ['completed'],
  // Only a completed call has a failed or repeated transcription.
  provider_calls_transcript_failed_check: ['completed', 'completed'],
  provider_calls_transcript_failure_check: CALL_TRANSCRIPT_FAILURES,
  // An outbound call is a person's dial, on one of the lines a person dials out on.
  provider_calls_outbound_check: ['outbound', ...DIALLED_SERIES],
  // An inbound call came in on a line a customer calls (T4); a missed call names its lead.
  provider_calls_inbound_check: ['inbound', ...INBOUND_CALL_SERIES, 'missed_call'],
  voice_sessions_mode_check: VOICE_SESSION_MODES,
  // VC1 Voice Command mode
  voice_commands_action_type_check: VOICE_COMMAND_ACTION_TYPES,
  voice_commands_state_check: VOICE_COMMAND_STATES,
  // A decision has its time, and only a confirmed one names what it made.
  voice_commands_decided_check: ['proposed', 'confirmed'],
  // H1: a hub, its bins, the serials and the ledger. A godown or factory has its site; a transit
  // bin, and only one, names its pair; a reversal, and only one, names what it reverses; a serial
  // sits in a bin while the company holds it, in none once it has left, either way in transit.
  warehouses_kind_check: WAREHOUSE_KINDS,
  warehouses_site_check: ['transit'],
  bins_kind_check: BIN_KINDS,
  bins_pair_check: ['transit'],
  serials_state_check: SERIAL_STATES,
  serials_bin_check: [...SERIAL_STATES_IN_BIN, ...SERIAL_STATES_OUT, 'in_transit'],
  stock_movements_reason_check: STOCK_REASONS,
  stock_movements_reversal_check: ['reversal'],
  // H3: a count's state and scope; the bins or items a scope names; a posted or cancelled count
  // has its stamps and note.
  stock_counts_state_check: STOCK_COUNT_STATES,
  stock_counts_scope_check: STOCK_COUNT_SCOPES,
  stock_counts_scope_lists_check: STOCK_COUNT_SCOPES,
  stock_counts_posted_check: ['posted'],
  stock_counts_cancelled_check: ['cancelled'],
  // J3: a requirement's flow, key and kinds; a document's key, kind and filer; identity and bank
  // papers always sensitive; a classifier's filing, and only one, carries its confidence; an
  // identity number's kind; only a customer document names its customer.
  document_requirements_flow_check: DOCUMENT_FLOWS,
  document_requirements_requirement_key_check: DOCUMENT_REQUIREMENT_KEYS,
  document_requirements_accepted_kinds_check: DOCUMENT_KINDS,
  documents_requirement_key_check: DOCUMENT_REQUIREMENT_KEYS,
  documents_kind_check: DOCUMENT_KINDS,
  documents_sensitive_check: SENSITIVE_DOCUMENT_KINDS,
  documents_filed_by_kind_check: DOCUMENT_FILED_BY_KINDS,
  documents_confidence_check: DOCUMENT_FILED_BY_KINDS,
  identity_documents_kind_check: IDENTITY_DOCUMENT_KINDS,
  files_account_check: ['customer_document'],
  // J7: an ask's keys, how its sending went (a queued one names its chat and message) and why it
  // closed; a document taken in's state (the masked copy from masked on, the document once
  // filed, the reason once rejected), its suggested kind and why it waits for a person.
  document_requests_requirement_keys_check: DOCUMENT_REQUIREMENT_KEYS,
  document_requests_send_outcome_check: DOCUMENT_REQUEST_SEND_OUTCOMES,
  document_requests_sent_check: ['queued', 'queued'],
  document_requests_close_reason_check: DOCUMENT_REQUEST_CLOSE_REASONS,
  // AG2: why a late step's alert was marked Not needed.
  project_sla_alerts_dismiss_reason_check: SLA_DISMISS_REASONS,
  document_intakes_state_check: DOCUMENT_INTAKE_STATES,
  document_intakes_suggested_kind_check: DOCUMENT_KINDS,
  document_intakes_review_reason_check: DOCUMENT_REVIEW_REASONS,
  document_intakes_masked_check: ['masked', 'ready'],
  document_intakes_filed_check: ['ready'],
  document_intakes_rejected_check: ['rejected'],
  // R3: a claim's state and settlement; each step keeps what its guard asked for (a serial from
  // identification, the replacement from the replacement, the vendor and RMA from the RMA, the
  // settlement only when closed, the reason only when rejected, the supplier's serial only with
  // a replacement).
  warranty_claims_state_check: WARRANTY_CLAIM_STATES,
  warranty_claims_settlement_check: WARRANTY_SETTLEMENTS,
  warranty_claims_steps_check: [
    'raised',
    'rejected',
    'replacement_issued',
    'rma_raised',
    'closed',
    'rma_raised',
    'closed',
    'closed',
    'rejected',
    'replacement',
  ],
  // TC2: a voucher's type names its table; a tombstoned or reversed voucher, and only one, is
  // deleted; a snapshot holds GUIDs only while it is held.
  tally_vouchers_type_check: TALLY_SALES_VOUCHER_TYPES,
  tally_vouchers_state_check: TALLY_VOUCHER_STATES,
  tally_vouchers_deleted_check: ['tombstoned', 'reversed'],
  tally_purchase_vouchers_type_check: TALLY_PURCHASE_VOUCHER_TYPES,
  tally_purchase_vouchers_state_check: TALLY_VOUCHER_STATES,
  tally_purchase_vouchers_deleted_check: ['tombstoned', 'reversed'],
  tally_snapshots_state_check: TALLY_SNAPSHOT_STATES,
  tally_snapshots_held_check: ['held'],
  tally_voucher_tombstones_type_check: TALLY_VOUCHER_TYPES,
  tally_snapshots_receiving_check: ['receiving'],
  tally_connector_companies_problem_check: TALLY_COMPANY_PROBLEMS,
  tally_refused_rows_kind_check: ['voucher', 'ledger'],
  tally_refused_rows_reason_check: TALLY_REVIEW_REASONS,
  tally_snapshots_compared_check: ['receiving'],
  // TC4: why a connector kept the version it runs.
  tally_connector_update_reports_problem_check: TALLY_UPDATE_PROBLEMS,
  // U2: an order's state, source and way of sending; an order is approved past its draft (or
  // cancelled before), carries its sending once sent, its reason once cancelled or closed; a
  // receipt's state and its reversal.
  purchase_orders_state_check: PURCHASE_ORDER_STATES,
  purchase_orders_source_check: PURCHASE_ORDER_SOURCES,
  purchase_orders_sent_via_check: PURCHASE_ORDER_SENT_VIA,
  purchase_orders_approved_check: ['draft', 'cancelled'],
  purchase_orders_sent_check: ['sent', 'partially_received', 'received'],
  purchase_orders_cancel_check: ['cancelled'],
  purchase_orders_close_check: ['closed'],
  goods_receipts_state_check: GOODS_RECEIPT_STATES,
  goods_receipts_reversed_check: ['reversed'],
  // HR1: a request's state, decided outside `requested`, and cancelled or shortened by HR only
  // after its approval; a balance's movements, a grant and a return above zero, `use` and `return`
  // naming the request, every one but `use` with its reason.
  leave_requests_state_check: LEAVE_REQUEST_STATES,
  leave_requests_decided_check: ['requested'],
  leave_requests_withdrawn_check: ['cancelled', 'approved'],
  leave_balances_kind_check: LEAVE_MOVEMENT_KINDS,
  leave_balances_days_check: ['grant', 'return', 'use'],
  leave_balances_source_check: ['use', 'return', 'use'],
  // F4: an office or hub; a check-in's type, a site check-in naming its visit; a claim's state,
  // submitted outside `draft`; a line's category.
  attendance_sites_kind_check: ATTENDANCE_SITE_KINDS,
  attendance_events_type_check: ATTENDANCE_EVENT_TYPES,
  attendance_events_place_check: ['site_in', 'site_out'],
  expense_claims_state_check: EXPENSE_CLAIM_STATES,
  expense_claims_submitted_check: ['draft'],
  expense_lines_category_check: EXPENSE_CATEGORIES,
  // HR2: a request's state, decided outside `requested`, with a note when rejected; a decision
  // on a check-in.
  regularisations_state_check: REGULARISATION_STATES,
  regularisations_decided_check: ['requested'],
  regularisations_rejected_check: ['rejected'],
  attendance_event_reviews_decision_check: CHECK_IN_REVIEW_DECISIONS,
  // FN5: each step's stamp with the states that carry it; a cost entry's kind.
  expense_claims_manager_step_check: [
    'manager_approved',
    'approved',
    'reimbursed',
    'draft',
    'submitted',
  ],
  expense_claims_approved_check: ['approved', 'reimbursed'],
  expense_claims_rejected_check: ['rejected'],
  expense_claims_reimbursed_check: ['reimbursed'],
  job_cost_entries_type_check: JOB_COST_TYPES,
  // H2: a reservation's state and how a released one ended; a released one, and only one, says
  // how, and only a person's release or a cancellation says why.
  reservations_state_check: RESERVATION_STATES,
  reservations_release_kind_check: RESERVATION_RELEASE_KINDS,
  reservations_released_check: ['released', 'by_hand', 'order_cancelled'],
  // DP1: a privacy request's kind, person and state; the person's reference its kind names; each
  // state keeps its step's columns; an export only on an access request and an erasure only on an
  // erasure request.
  privacy_requests_kind_check: PRIVACY_REQUEST_KINDS,
  privacy_requests_subject_kind_check: PRIVACY_SUBJECT_KINDS,
  privacy_requests_subject_check: PRIVACY_SUBJECT_KINDS,
  privacy_requests_state_check: PRIVACY_REQUEST_STATES,
  privacy_requests_steps_check: ['received', 'answered', 'refused', 'answered', 'refused'],
  privacy_requests_export_check: ['access'],
  privacy_requests_erasure_check: ['erasure'],
  // fu-erase-own: what is asked about, with a quote that waits for its order; the two choices, and a
  // copy's two.
  privacy_request_items_kind_check: [...PRIVACY_ITEM_KINDS, 'quote'],
  privacy_request_items_choice_check: [...PRIVACY_ITEM_CHOICES, ...PRIVACY_COPY_CHOICES],
  // D2: a dispatch's kind and state; a transfer and only a transfer has no order and a hub to go
  // to; what each state carries (a value from ready on, kept when cancelled; the departure; the
  // arrival and its photo; a reason); the watch's alert stages; what an e-way bill names.
  dispatches_kind_check: DISPATCH_KINDS,
  dispatches_state_check: DISPATCH_STATES,
  dispatches_transfer_check: ['transfer', 'transfer'],
  // A transfer's value is never on the dispatch (a cost, in dispatch_costs).
  dispatches_value_check: ['transfer', 'transfer', 'cancelled', 'ready', 'in_transit', 'delivered'],
  dispatches_departed_check: ['in_transit', 'delivered'],
  dispatches_delivered_check: ['delivered', 'delivered'],
  dispatches_cancel_check: ['cancelled'],
  dispatches_eway_alert_check: EWAY_ALERT_STAGES,
  eway_bills_ref_type_check: EWAY_LINKED_REF_TYPES,
  // R2: a return's kind and state; a customer return comes from a dispatch and is received and
  // closed, a supplier return from a receipt and is sent; the stamp of each state; only a supplier
  // return carries a vehicle and an e-way bill; a serial's decision; a lot's source and state
  // (held and reused name the dispatch line; reused and scrapped the movement that took it out).
  stock_returns_kind_check: RETURN_KINDS,
  stock_returns_state_check: RETURN_STATES,
  stock_returns_source_check: [
    'customer',
    'supplier',
    'customer',
    'draft',
    'sent',
    'cancelled',
    'supplier',
    'draft',
    'received',
    'closed',
    'cancelled',
  ],
  stock_returns_stamps_check: ['received', 'closed', 'closed', 'sent', 'cancelled', 'cancelled'],
  stock_returns_eway_kind_check: ['supplier'],
  stock_return_serials_decision_check: RETURN_DECISIONS,
  surplus_pool_source_check: [...SURPLUS_SOURCE_KINDS, 'count', 'adjustment'],
  surplus_pool_state_check: [...SURPLUS_STATES, 'held', 'reused', 'reused', 'scrapped'],
  // J1: a project, its steps and its checklists. A PM Surya Ghar project follows the subsidy flow;
  // one on hold or cancelled says why; a step done says when, one skipped why.
  project_flow_templates_segment_check: ProjectSegmentSchema.options,
  projects_segment_check: ProjectSegmentSchema.options,
  projects_scheme_check: SubsidySchemeSchema.options,
  projects_flow_check: ProjectFlowSchema.options,
  projects_flow_scheme_check: ['surya_ghar', 'pm_surya_ghar'],
  projects_state_check: ProjectStateSchema.options,
  projects_hold_reason_check: ['on_hold'],
  projects_cancel_reason_check: ['cancelled'],
  project_milestones_state_check: MilestoneStateSchema.options,
  project_milestones_done_check: ['done'],
  project_milestones_skip_check: ['skipped'],
  // F1: the field app's phones run Android only (`MobileDevice.platform`), and are signed out by
  // the app, from the web or for a refresh token presented twice.
  mobile_devices_platform_check: ['android'],
  mobile_devices_revoked_reason_check: MOBILE_DEVICE_REVOKE_REASONS,
  // J2: a loan's states; which states carry a sanction, a disbursal, a rejection; what the dispatch
  // waits for (the key it is read by, then its values).
  customer_loans_state_check: CUSTOMER_LOAN_STATES,
  customer_loans_sanction_check: ACTIVE_LOAN_STATES,
  customer_loans_disbursed_check: ['disbursed'],
  customer_loans_rejected_check: ['rejected'],
  customer_loans_gates_dispatch_check: ['dispatch', ...LOAN_DISPATCH_GATES],
  // Only a rejected loan's gates are waived.
  customer_loans_waiver_check: ['rejected'],
  // J6: a checklist's segment; an inspection's states, a decided one saying when and by whom and
  // a turned-down one why; a cost line's kinds, a contractor's naming the vendor; a vendor's kind.
  checklists_segment_check: ProjectSegmentSchema.options,
  qc_inspections_state_check: QcInspectionStateSchema.options,
  qc_inspections_decided_check: ['submitted'],
  qc_inspections_reject_reason_check: ['rejected'],
  project_cost_lines_kind_check: CostLineKindSchema.options,
  project_cost_lines_vendor_check: ['contractor'],
  vendors_kind_check: VendorKindSchema.options,
  // TC3: what a link names, how it was made and why it was undone; where a payment comes from.
  reconciliation_links_ref_type_check: RECONCILIATION_REF_TYPES,
  reconciliation_links_method_check: RECONCILIATION_METHODS,
  reconciliation_links_undo_reason_check: RECONCILIATION_UNDO_REASONS,
  payments_source_check: PAYMENT_SOURCES,
  // FN4: where Tally's figure in a stock valuation check came from.
  stock_valuation_checks_tally_source_check: STOCK_CHECK_TALLY_SOURCES,
  // J5: the subsidy stages a visit may be for; a visit's states; a confirmed or done one says who confirmed it, a done one who did it, a
  // cancelled one why; the kinds of time away.
  schedule_slots_subsidy_stage_check: SubsidyVisitStageSchema.options,
  schedule_slots_state_check: ScheduleSlotStateSchema.options,
  schedule_slots_confirmed_check: ['confirmed', 'done'],
  schedule_slots_done_check: ['done'],
  schedule_slots_cancel_reason_check: ['cancelled'],
  unavailability_kind_check: UnavailabilityKindSchema.options,
  // Time away that names an approved leave is of kind leave.
  unavailability_leave_check: ['leave'],
  // HR3: a rule's role, metric, mode and release, released on payment only for orders and kW; the
  // ledger's kinds, states, outcomes and metrics, and the kinds that carry an event, a reason and a
  // sequence, and an earned accrual's order (the kind and outcome it is read by, then the metrics).
  incentive_rules_role_check: STAFF_ROLE_KEYS,
  incentive_rules_metric_check: TargetMetricSchema.options,
  incentive_rules_mode_check: INCENTIVE_MODES,
  incentive_rules_release_check: INCENTIVE_RELEASES,
  incentive_rules_release_metric_check: ['order_paid', ...ORDER_METRICS],
  incentive_accruals_kind_check: INCENTIVE_ENTRY_KINDS,
  incentive_accruals_state_check: INCENTIVE_ACCRUAL_STATES,
  incentive_accruals_outcome_check: INCENTIVE_OUTCOMES,
  incentive_accruals_metric_check: TargetMetricSchema.options,
  incentive_accruals_event_check: ['release', 'withdraw'],
  incentive_accruals_reason_check: ['cancel'],
  incentive_accruals_sequence_check: ['accrue', 'accrue'],
  incentive_accruals_order_check: ['accrue', 'earned', ...ORDER_METRICS],
  // J4: a subsidy flow's stages, a cancelled one says why; a gate's keys and states, a gate past
  // pending says who submitted it, a decided one who decided, a rejected one why; the history's
  // moves, the states they leave and reach, and a rejection's reason.
  subsidy_applications_state_check: SubsidyStageSchema.options,
  subsidy_applications_cancel_reason_check: ['cancelled'],
  subsidy_gates_gate_check: SubsidyGateKeySchema.options,
  subsidy_gates_state_check: SubsidyGateStateSchema.options,
  subsidy_gates_submitted_check: ['pending'],
  subsidy_gates_decided_check: ['approved', 'rejected'],
  subsidy_gates_rejection_check: ['rejected'],
  subsidy_gate_events_event_check: SubsidyGateEventKindSchema.options,
  subsidy_gate_events_from_check: ['pending', 'submitted', 'rejected'],
  subsidy_gate_events_to_check: ['submitted', 'approved', 'rejected'],
  subsidy_gate_events_reason_check: ['reject'],
  project_handovers_warranty_basis_check: HandoverWarrantyBasisSchema.options,
  cmc_register_state_check: CmcStateSchema.options,
  // F3 field jobs in the app: surveys, their photos and a field photo's place and time.
  surveys_kind_check: SURVEY_KINDS,
  surveys_state_check: SURVEY_STATES,
  surveys_submitted_check: ['submitted'],
  survey_photos_requirement_check: SURVEY_PHOTO_REQUIREMENTS,
  files_captured_check: FIELD_PHOTO_PURPOSES,
  // J10: a pack's gate, why it was asked for and its states; a ready one names its file.
  discom_packs_gate_check: SubsidyGateKeySchema.options,
  discom_packs_reason_check: DiscomPackReasonSchema.options,
  discom_packs_state_check: DiscomPackStateSchema.options,
  discom_packs_ready_check: ['ready'],
};

describe('database value lists and contract enums agree (AUDIT M43)', () => {
  it('every list-valued check is paired, and each pair holds the same values', async () => {
    // Postgres renders `in ('a', 'b')` as `= ANY (ARRAY[...])`, but a one-value `in ('a')` as a
    // plain `col = 'a'::text`, so both forms count as a value list.
    const rows = await withoutContext<{ name: string; def: string }>(sql`
      select c.conname as name, pg_get_constraintdef(c.oid) as def
        from pg_constraint c join pg_namespace n on n.oid = c.connamespace
       where n.nspname = 'public' and c.contype = 'c'
         and (pg_get_constraintdef(c.oid) like '%ARRAY[%'
              or pg_get_constraintdef(c.oid) ~ '[a-z_]+ = ''[^'']*''::text')
       order by 1
    `);
    expect(rows.map((r) => r.name)).toEqual(Object.keys(PAIRS).sort());
    for (const { name, def } of rows) {
      const inDatabase = [...def.matchAll(/'([^']+)'::text/g)].map((m) => m[1]).sort();
      expect({ name, values: inDatabase }).toEqual({
        name,
        values: [...(PAIRS[name] ?? [])].sort(),
      });
    }
  });
});

describe('the set of roles is fixed (AUDIT L17)', () => {
  it('refuses a role key outside the catalogue, even for the table owner', async () => {
    await expect(
      asMigrator(
        (m) => m`insert into roles (id, key, name, is_system)
          values ('01990000-0000-7000-8000-0000000e1701', 'regional_head', 'Regional head', false)`,
      ),
    ).rejects.toMatchObject({ constraint_name: 'roles_key_check' });
  });
});

describe('value ranges the database holds (AUDIT L3)', () => {
  it('a composite-supply split stays within 0 to 100 on every share and rate', async () => {
    await expect(
      asMigrator(
        (m) => m`insert into composite_supply_rules
          (id, segment, goods_share_pct, services_share_pct, goods_rate_pct, services_rate_pct, effective_from)
          values ('01990000-0000-7000-8000-0000000e1702', 'commercial_epc', 150.00, -50.00, 5.00, 18.00, '2031-04-01')`,
      ),
    ).rejects.toMatchObject({ constraint_name: 'composite_supply_rules_range_check' });
  });

  it('a site point is on the globe', async () => {
    // A customer of this test's own, so the check is reached on a database no other file has used.
    const owner = await createTestPrincipal('tele_caller_cc', [1]);
    const account = newId();
    await asMigrator(
      (m) => m`insert into accounts (id, type, name, created_by)
        values (${account}, 'farm', 'globe check', ${owner.id})`,
    );
    await expect(
      asMigrator(
        (m) => m`insert into customer_sites (id, account_id, type, lat, lng, created_by)
          values ('01990000-0000-7000-8000-0000000e1703', ${account}, 'borewell', 95.0, 75.0, ${owner.id})`,
      ),
    ).rejects.toMatchObject({ constraint_name: 'customer_sites_point_check' });
  });
});

describe('the lists a definer reads by name are the contracts’ own', () => {
  it('the papers a customer gives and the rooftop stages, in their order', async () => {
    const [row] = await asMigrator(
      (m) => m<{ papers: string[]; stages: string[] }[]>`
        select app.papers_from_customer() as papers, app.rooftop_stages() as stages`,
    );
    expect([...(row?.papers ?? [])].sort()).toEqual(
      DOCUMENT_REQUIREMENT_KEYS.filter((key) => PAPER_GIVERS[key] === 'customer').sort(),
    );
    // The stages a rooftop passes, without its two ends.
    expect(row?.stages).toEqual(
      SUBSIDY_STAGES.filter((s) => s !== 'completed' && s !== 'cancelled'),
    );
  });
});
