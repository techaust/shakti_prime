import {
  HIDDEN_AMOUNT,
  // DP1 privacy rights
  PRIVACY_ERASED_RECORDS as CONTRACT_PRIVACY_ERASED_RECORDS,
  PRIVACY_EXPORT_SECTIONS as CONTRACT_PRIVACY_EXPORT_SECTIONS,
  PRIVACY_ITEM_KINDS as CONTRACT_PRIVACY_ITEM_KINDS,
  PRIVACY_KEPT_REASONS as CONTRACT_PRIVACY_KEPT_REASONS,
  PRIVACY_WAITING_RECORDS as CONTRACT_PRIVACY_WAITING_RECORDS,
  PRIVACY_KEPT_RECORDS as CONTRACT_PRIVACY_KEPT_RECORDS,
  PRIVACY_REQUEST_KINDS as CONTRACT_PRIVACY_REQUEST_KINDS,
  PRIVACY_REQUEST_STATES as CONTRACT_PRIVACY_REQUEST_STATES,
  PRIVACY_SUBJECT_KINDS as CONTRACT_PRIVACY_SUBJECT_KINDS,
  // RP1a the report library
  FUNNEL_GROUPS as CONTRACT_FUNNEL_GROUPS,
  QUOTE_ORDER_GROUPS as CONTRACT_QUOTE_ORDER_GROUPS,
  REPORT_KEYS as CONTRACT_REPORT_KEYS,
  REPORT_PERIOD_DAYS_MAX as CONTRACT_REPORT_PERIOD_DAYS_MAX,
  REPORT_PERIODS as CONTRACT_REPORT_PERIODS,
  TARGET_VALUE_MAX as CONTRACT_TARGET_VALUE_MAX,
  PROJECT_CYCLE_KINDS as CONTRACT_PROJECT_CYCLE_KINDS,
  REPORT_ROWS_MAX as CONTRACT_REPORT_ROWS_MAX,
  // H4 the Inventory home and stock reports
  INVENTORY_EXPORT_ROWS_MAX as CONTRACT_INVENTORY_EXPORT_ROWS_MAX,
  INVENTORY_HOME_FIGURES as CONTRACT_INVENTORY_HOME_FIGURES,
  INVENTORY_REPORTS as CONTRACT_INVENTORY_REPORTS,
  PURCHASE_ORDER_REPORT_VIEWS as CONTRACT_PURCHASE_ORDER_REPORT_VIEWS,
  // RP1b
  JOB_COST_VARIANCE_VIEWS as CONTRACT_JOB_COST_VARIANCE_VIEWS,
  DOCUMENT_FLOWS,
  // J7 document collection on WhatsApp
  DOCUMENT_INTAKE_STATES,
  DOCUMENT_REQUEST_SEND_OUTCOMES,
  DOCUMENT_REVIEW_REASONS,
  DOCUMENT_KINDS,
  DOCUMENT_REQUIREMENT_KEYS,
  PAPER_GIVERS,
  DOCUMENT_STEP_KEYS,
  DOCUMENT_STEPS,
  SENSITIVE_DOCUMENT_KINDS,
  // HP1 in-app help and feedback
  HELP_FEEDBACK_MAX_LENGTH as CONTRACT_HELP_FEEDBACK_MAX_LENGTH,
  NOTICES_SHOWN_MAX as CONTRACT_NOTICES_SHOWN_MAX,
  // FN4 stock valuation reconciliation
  STOCK_CHECK_NOTE_MAX as CONTRACT_STOCK_CHECK_NOTE_MAX,
  STOCK_CHECK_REASON_MAX as CONTRACT_STOCK_CHECK_REASON_MAX,
  // HR3 incentives
  INCENTIVE_MODES as CONTRACT_INCENTIVE_MODES,
  PIECE_UNITS as CONTRACT_PIECE_UNITS,
  STOCK_ITEMS_ONLY as CONTRACT_STOCK_ITEMS_ONLY,
  INCENTIVE_REASON_MAX as CONTRACT_INCENTIVE_REASON_MAX,
  REINSTATE_REASON_MAX as CONTRACT_REINSTATE_REASON_MAX,
  INCENTIVE_RELEASES as CONTRACT_INCENTIVE_RELEASES,
  INCENTIVE_SLAB_PCT_MAX as CONTRACT_INCENTIVE_SLAB_PCT_MAX,
  // HR4 the monthly sheet for the CA
  SALARY_SHEET_REASON_MAX as CONTRACT_SALARY_SHEET_REASON_MAX,
  SALARY_SHEET_REASON_MIN as CONTRACT_SALARY_SHEET_REASON_MIN,
  INCENTIVE_SLABS_MAX as CONTRACT_INCENTIVE_SLABS_MAX,
  ORDER_METRICS,
  STAFF_ROLE_KEYS,
  STOCK_CHECK_TALLY_SOURCES as CONTRACT_STOCK_CHECK_TALLY_SOURCES,
  // J5 scheduling board
  UnavailabilityKindSchema,
  // FN1 proformas and payment milestones
  CREDIT_DAYS_MAX,
  MILESTONE_DUE_DAYS_MAX,
  CMC_RENEW_YEARS_MAX,
  CMC_RENEW_YEARS_MIN,
  MILESTONE_LABEL_MAX,
  MILESTONE_LABEL_MIN,
  MILESTONE_STEPS_MAX,
  MILESTONE_WAIVE_REASON_MAX,
  MONEY_NOTE_MAX as CONTRACT_NOTE_MAX,
  MONEY_NOTE_MIN as CONTRACT_NOTE_MIN,
  MilestoneDueRuleSchema,
  MilestoneLoanGateSchema,
  OPEN_MILESTONE_STATES,
  PaymentMilestoneStateSchema,
  PROFORMA_CANCEL_REASON_MAX,
  // J2 customer loans
  ACTIVE_LOAN_STATES as CONTRACT_ACTIVE_LOAN_STATES,
  CUSTOMER_LOAN_STATES as CONTRACT_CUSTOMER_LOAN_STATES,
  LOAN_DISPATCH_GATES as CONTRACT_LOAN_DISPATCH_GATES,
  INGEST_ASSIGNEES as CONTRACT_INGEST_ASSIGNEES,
  INGEST_FIELD_TARGETS as CONTRACT_INGEST_FIELD_TARGETS,
  INGEST_CHANNELS as CONTRACT_INGEST_CHANNELS,
  INGEST_OUTCOMES as CONTRACT_INGEST_OUTCOMES,
  INGEST_SOURCE_PROVIDERS as CONTRACT_INGEST_SOURCE_PROVIDERS,
  LEAD_QUALIFICATION_FACTS as CONTRACT_LEAD_QUALIFICATION_FACTS,
  AGENT_ACTION_STATES,
  AGENT_AUTONOMY,
  AGENT_ROLE_KEYS,
  AGENT_DEMOTION_CAUSES,
  AGENT_FILTER_REASONS,
  AGENT_RUN_OUTCOMES,
  SHADOW_REPORT_MAX_DAYS,
  TRIAGE_PROPOSAL_KINDS,
  AGENT_SETTING_SOURCES,
  KNOWLEDGE_FILE_STATES,
  PLAYBOOK_AUDIENCES,
  PLAYBOOK_DIRECTIVE_STATES,
  PLAYBOOK_DIRECTIVE_TYPES,
  PLAYBOOK_RESOLUTIONS,
  KNOWLEDGE_SENSITIVITIES,
  KNOWLEDGE_SOURCE_TYPES,
  CommissionBasisSchema,
  DuplicateKindSchema,
  DuplicateReasonSchema,
  DuplicateSignalSchema,
  DuplicateStateSchema,
  ContrastSchema,
  FirstContactSlaSchema,
  LockHoursSchema,
  ScoreRuleInput,
  DispositionNextActionSchema,
  RECORDED_STAGE_EXIT_FIELDS as CONTRACT_RECORDED_STAGE_EXIT_FIELDS,
  PROTECTED_STAGE_KEYS as CONTRACT_PROTECTED_STAGE_KEYS,
  ScoreFactorSchema,
  StageExitFieldSchema,
  SystemSizeUnitSchema,
  AccountTypeSchema,
  ActivityTypeSchema,
  ConsentChannelSchema,
  ContactRoleSchema,
  EntityChannelKindSchema,
  MessagingRefusalSchema,
  WhatsAppHandoffReasonSchema,
  WhatsAppMessageDirectionSchema,
  WhatsAppMessageKindSchema,
  WhatsAppMessageStatusSchema,
  ChatViewSchema,
  WhatsAppTemplateButtonSchema,
  WhatsAppTemplateCategorySchema,
  WhatsAppTemplateHeaderSchema,
  WhatsAppTemplatePurposeSchema,
  WhatsAppMilestoneSchema,
  WHATSAPP_LIVE_MILESTONES,
  WHATSAPP_MILESTONE_VALUES,
  QuoteSendChannelSchema,
  WhatsAppTemplateStatusSchema,
  WhatsAppThreadHandlerSchema,
  CALL_PURPOSES,
  COPILOT_FACTS,
  COPILOT_NOTE_KINDS,
  COPILOT_OUTCOME_AGREEMENTS,
  COPILOT_TEMPLATE_OCCASIONS,
  CALL_TRANSCRIPT_FAILURES,
  PROVIDER_CALL_STATUSES,
  INBOUND_CALL_SERIES,
  VOICE_SESSION_MODES,
  VOICE_DATA_TOPIC,
  VOICE_FAULTS,
  VOICE_STATES,
  VOICE_END_REASONS,
  ASK_SOURCE_KINDS,
  ConsentPurposeSchema,
  ConsentSourceSchema,
  CustomerLanguageSchema,
  CUSTOMER_SEARCH_MIN_CHARS as CONTRACT_CUSTOMER_SEARCH_MIN_CHARS,
  TAB_COUNT_LIMIT as CONTRACT_TAB_COUNT_LIMIT,
  CUSTOMER_SORT_COLUMNS as CONTRACT_CUSTOMER_SORT_COLUMNS,
  ITEM_SORT_COLUMNS as CONTRACT_ITEM_SORT_COLUMNS,
  ITEM_SPEC_FIELDS as CONTRACT_ITEM_SPEC_FIELDS,
  NON_STOCK_CATEGORIES as CONTRACT_NON_STOCK_CATEGORIES,
  SERIAL_PATTERN_MAX as CONTRACT_SERIAL_PATTERN_MAX,
  WarrantyMonthsSchema,
  BarcodeSchema,
  ItemCategorySchema,
  ItemUnitSchema,
  KIT_PRICE_SORT_COLUMNS as CONTRACT_KIT_PRICE_SORT_COLUMNS,
  KIT_SORT_COLUMNS as CONTRACT_KIT_SORT_COLUMNS,
  PriceListStateSchema,
  PriceTierCodeSchema,
  FilePurposeSchema,
  FileRejectReasonSchema,
  FileSanitisingSchema,
  PdfDocumentTypeSchema,
  FileScanVerdictInputSchema,
  FileStatusSchema,
  UploadContentTypeSchema,
  IMPLEMENTED_IMPORT_KINDS as CONTRACT_IMPORT_KINDS,
  IMPORT_JOB_SORT_COLUMNS as CONTRACT_IMPORT_JOB_SORT_COLUMNS,
  ImportJobStateSchema,
  MORE_SITES_MAX as CONTRACT_MORE_SITES_MAX,
  LEAD_SORT_COLUMNS as CONTRACT_LEAD_SORT_COLUMNS,
  OpportunityLostReasonSchema,
  OpportunityNurtureReasonSchema,
  OpportunityStateSchema,
  PASSWORD_MIN_LENGTH as CONTRACT_PASSWORD_MIN_LENGTH,
  PipeMaterialSchema,
  PumpDriveSchema,
  PumpSizingInputs,
  PumpTypeSchema,
  RooftopSizingInputs,
  PRICE_SORT_COLUMNS as CONTRACT_PRICE_SORT_COLUMNS,
  PRICE_SHEET_VIEWS as CONTRACT_PRICE_SHEET_VIEWS,
  PRICES_BY_OTHERS_SHOWN as CONTRACT_PRICES_BY_OTHERS_SHOWN,
  PRICED_SORT_COLUMNS as CONTRACT_PRICED_SORT_COLUMNS,
  DEALER_STANDING_VIEWS as CONTRACT_DEALER_STANDING_VIEWS,
  SavedViewScreenSchema,
  QUOTE_MAX_QTY as CONTRACT_QUOTE_MAX_QTY,
  PRICED_SEARCH_LIMIT as CONTRACT_PRICED_SEARCH_LIMIT,
  SEARCH_MAX_CHARS as CONTRACT_SEARCH_MAX_CHARS,
  SEARCH_MIN_CHARS as CONTRACT_SEARCH_MIN_CHARS,
  SegmentSchema,
  SessionRevokeReasonSchema,
  SizingAdvisorySchema,
  SizingKindSchema,
  QuoteStateSchema,
  QuoteViewSchema,
  OrderViewSchema,
  QuoteAcceptedViaSchema,
  SalesOrderStateSchema,
  TargetMetricSchema,
  TargetPeriodSchema,
  TargetScopeSchema,
  WebhookProviderSchema,
  CommissionAccrualStateSchema,
  SubsidySchemeSchema,
  SizingReasonSchema,
  SiteTypeSchema,
  TaskKindSchema,
  TaskStateSchema,
  ThemeSchema,
  USER_SORT_COLUMNS as CONTRACT_USER_SORT_COLUMNS,
  UserStatusSchema,
  COST_PERMISSIONS,
  SCOPES,
  // H3 stock counts
  StockCountLineStateSchema,
  StockCountScopeSchema,
  StockCountStateSchema,
  // H1 stock ledger
  BinKindSchema,
  EditableBinKindSchema,
  SerialStateSchema,
  StockAdjustmentSchema,
  WarrantyClaimStateSchema,
  WarrantySettlementSchema,
  StockReasonSchema,
  TALLY_COMPANY_PROBLEMS,
  TALLY_CONNECTOR_ALERTS,
  TALLY_SNAPSHOT_STATES,
  // H2 reservations
  AvailabilityStatusSchema,
  ReservationStateSchema,
  VOICE_COMMAND_STATES,
  // D2 dispatch
  DispatchKindSchema,
  DispatchStateSchema,
  // R2 returns and the surplus pool
  ReturnAnswerSchema,
  ReturnDecisionSchema,
  ReturnKindSchema,
  ReturnStateSchema,
  SurplusStateSchema,
  // J8 DCR gates
  DCR_CERTIFICATE_NO_MAX,
  DCR_CERTIFICATE_PATTERN,
  DCR_PROJECT_REASONS,
  DCR_SERIALS_MAX,
  WarehouseKindSchema,
  // U2 purchase orders
  GoodsReceiptStateSchema,
  PurchaseOrderSentViaSchema,
  PurchaseOrderStateSchema,
  purchaseOrderPdfVersion,
  // HR1 people and leave
  IsoWeekdaySchema,
  LeaveMovementKindSchema,
  LeaveRequestStateSchema,
  // F4 attendance and expense capture
  AttendanceEventTypeSchema,
  AttendanceSiteKindSchema,
  EXPENSE_CLAIM_MAX_LINES,
  ExpenseCategorySchema,
  ExpenseClaimStateSchema,
  // HR2 attendance review and regularisation
  ATTENDANCE_NOTE_MAX,
  ATTENDANCE_NOTE_MIN,
  AttendanceDayMarkSchema,
  AttendanceDayStatusSchema,
  CHECK_IN_REVIEW_MAX,
  CheckInReviewDecisionSchema,
  RegularisationStateSchema,
  // FN5 expense approval and reimbursement
  ExpenseApprovalViewSchema,
  EXPENSE_REJECTION_REASON_MAX,
  EXPENSE_REJECTION_REASON_MIN,
  // J1 projects
  MilestoneStateSchema,
  ProjectFlowSchema,
  ProjectSegmentSchema,
  // J6 QC and cost lines
  CHECKLIST_ITEMS_MAX,
  ChecklistItemKindSchema,
  CostLineKindSchema,
  QcInspectionStateSchema,
  VendorKindSchema,
  ProjectStateSchema,
  // Q1 labels
  LABEL_REPRINT_MAX,
  LABEL_SHEET_MAX,
  LabelKindSchema,
  AgeingKindSchema,
  PaymentsDueSortSchema,
  PaymentsDueViewSchema,
  // F3 field jobs in the app
  SURVEY_FIELDS,
  SURVEY_STATES,
  BANK_PARTS,
  CLICK_TO_DIAL_FLAG as contractClickToDialFlag,
  HOME_LANE_MARKS_MAX as CONTRACT_LANE_MARKS_MAX,
  HOME_TEAM_NEXT_MAX as CONTRACT_TEAM_NEXT_MAX,
} from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  // RP1a the report library
  FUNNEL_GROUPS,
  QUOTE_ORDER_GROUPS,
  REPORT_GROUPS,
  // RP1b
  JOB_COST_VARIANCE_VIEWS,
  REPORT_KEYS,
  REPORT_PERIOD_DAYS_MAX,
  REPORT_PERIODS,
  PROJECT_CYCLE_KINDS,
  REPORT_ROWS_MAX,
  // H4
  INVENTORY_EXPORT_ROWS_MAX,
  INVENTORY_HOME_FIGURES,
  INVENTORY_REPORTS,
  PURCHASE_ORDER_REPORT_VIEWS,
  COMMISSION_BASES,
  CONTRASTS,
  FIRST_CONTACT_SLA_MAX,
  LOCK_HOURS_MAX,
  SCORE_POINTS_LIMIT,
  DISPOSITION_NEXT_ACTIONS,
  RECORDED_STAGE_EXIT_FIELDS,
  PROTECTED_STAGE_KEYS,
  SCORE_FACTORS,
  STAGE_EXIT_FIELDS,
  SYSTEM_SIZE_UNITS,
  ACCOUNT_TYPES,
  ACTIVITY_TYPES,
  CONSENT_CHANNELS,
  CONTACT_ROLES,
  BANK_PART_CODES,
  ENTITY_CHANNEL_KINDS,
  MESSAGING_REFUSALS,
  WHATSAPP_HANDOFF_REASONS,
  WHATSAPP_MESSAGE_DIRECTIONS,
  CLICK_TO_DIAL_FLAG,
  WHATSAPP_MESSAGE_KINDS,
  WHATSAPP_BUTTON_KINDS,
  HIDDEN_AMOUNT_MARK,
  WHATSAPP_MESSAGE_STATUSES,
  CHAT_VIEWS,
  WHATSAPP_TEMPLATE_CATEGORIES,
  WHATSAPP_TEMPLATE_HEADERS,
  WHATSAPP_TEMPLATE_PURPOSES,
  WHATSAPP_TEMPLATE_STATUSES,
  WHATSAPP_THREAD_HANDLERS,
  INGEST_ASSIGNEES,
  INGEST_CHANNELS,
  INGEST_FIELD_TARGETS,
  INGEST_OUTCOMES,
  INGEST_SOURCE_PROVIDERS,
  LEAD_QUALIFICATION_FACTS,
  CALL_PURPOSE_VALUES,
  CALL_TRANSCRIPT_FAILURE_VALUES,
  PROVIDER_CALL_STATUS_VALUES,
  COPILOT_FACT_VALUES,
  COPILOT_NOTE_KIND_VALUES,
  COPILOT_OUTCOME_AGREEMENT_VALUES,
  TEMPLATE_OCCASION_VALUES,
  INBOUND_CALL_SERIES_VALUES,
  VOICE_SESSION_MODE_VALUES,
  CONSENT_PURPOSES,
  CONSENT_SOURCES,
  CUSTOMER_LANGUAGES,
  CUSTOMER_SEARCH_MIN_CHARS,
  CUSTOMER_SORT_COLUMNS,
  TAB_COUNT_LIMIT,
  COST_PERMISSION_KEYS,
  ITEM_CATEGORIES,
  ITEM_SORT_COLUMNS,
  ITEM_UNITS,
  PIECE_UNITS,
  STOCK_ITEMS_ONLY,
  KIT_PRICE_SORT_COLUMNS,
  KIT_SORT_COLUMNS,
  PRICE_LIST_STATES,
  PRICE_SHEET_VIEWS,
  PRICES_BY_OTHERS_SHOWN,
  PRICE_TIER_CODES,
  PRICED_SORT_COLUMNS,
  DEALER_STANDING_VIEWS,
  FILE_PURPOSES,
  FILE_REJECT_REASONS,
  FILE_SANITISING,
  FILE_SCAN_VERDICTS,
  PDF_DOCUMENT_TYPES,
  FILE_STATUSES,
  UPLOAD_CONTENT_TYPES,
  IMPLEMENTED_IMPORT_KINDS,
  IMPORT_JOB_SORT_COLUMNS,
  IMPORT_JOB_STATES,
  LEAD_SORT_COLUMNS,
  MORE_SITES_MAX,
  OPPORTUNITY_LOST_REASONS,
  OPPORTUNITY_NURTURE_REASONS,
  OPPORTUNITY_STATES,
  PASSWORD_MIN_LENGTH,
  PIPE_MATERIALS,
  PRICE_SORT_COLUMNS,
  PUMP_DRIVES,
  PUMP_TYPES,
  SAVED_VIEW_SCREENS,
  SCOPE_VALUES,
  PRICED_SEARCH_LIMIT,
  QUOTE_MAX_QTY,
  SEARCH_MAX_CHARS,
  SEARCH_MIN_CHARS,
  SEGMENTS,
  SESSION_REVOKE_REASONS,
  SIZING_ADVISORIES,
  SIZING_INPUT_LIMITS,
  SIZING_KINDS,
  QUOTE_STATES,
  QUOTE_VIEWS,
  ORDER_VIEWS,
  SALES_ORDER_STATES,
  TARGET_METRICS,
  HOME_LANE_MARKS_MAX,
  HOME_TEAM_NEXT_MAX,
  TARGET_PERIODS,
  TARGET_VALUE_MAX,
  TARGET_SCOPES,
  WEBHOOK_PROVIDERS,
  QUOTE_ACCEPTED_VIA,
  QUOTE_SEND_CHANNELS,
  WHATSAPP_LIVE_MILESTONE_VALUES,
  WHATSAPP_MILESTONES,
  COMMISSION_ACCRUAL_STATES,
  SUBSIDY_SCHEMES,
  SIZING_REASONS,
  SITE_TYPES,
  DUPLICATE_KINDS,
  DUPLICATE_REASONS,
  DUPLICATE_SIGNALS,
  DUPLICATE_STATES,
  TASK_KINDS,
  TASK_STATES,
  AGENT_ROLES,
  AGENT_AUTONOMY_LEVELS,
  AGENT_FILTER_REASON_VALUES,
  SHADOW_REPORT_MAX_DAYS_VALUE,
  TRIAGE_PROPOSAL_KIND_VALUES,
  AGENT_ACTION_STATE_VALUES,
  AGENT_RUN_OUTCOME_VALUES,
  AGENT_DEMOTION_CAUSE_VALUES,
  AGENT_SETTING_SOURCE_VALUES,
  KNOWLEDGE_FILE_STATE_VALUES,
  PLAYBOOK_AUDIENCE_VALUES,
  PLAYBOOK_RESOLUTION_VALUES,
  PLAYBOOK_STATE_VALUES,
  PLAYBOOK_TYPE_VALUES,
  KNOWLEDGE_SENSITIVITY_VALUES,
  KNOWLEDGE_SOURCE_VALUES,
  THEMES,
  USER_SORT_COLUMNS,
  USER_STATUSES,
  // HP1 in-app help and feedback
  HELP_FEEDBACK_MAX_LENGTH,
  NOTICES_SHOWN_MAX,
  // H3 stock counts
  STOCK_COUNT_LINE_STATES,
  STOCK_COUNT_SCOPES,
  STOCK_COUNT_STATES,
  // FN1 proformas and payment milestones
  MILESTONE_DUE_DAYS_MAX as MILESTONE_DUE_DAYS_MAX_WEB,
  // J11 the CMC register
  CMC_RENEW_YEARS_MAX as CMC_RENEW_YEARS_MAX_WEB,
  CMC_RENEW_YEARS_MIN as CMC_RENEW_YEARS_MIN_WEB,
  MILESTONE_DUE_RULES as MILESTONE_DUE_RULES_WEB,
  MILESTONE_LABEL_MAX as MILESTONE_LABEL_MAX_WEB,
  MILESTONE_LABEL_MIN as MILESTONE_LABEL_MIN_WEB,
  MILESTONE_LOAN_GATES as MILESTONE_LOAN_GATES_WEB,
  MILESTONE_REASON_MAX,
  MONEY_NOTE_MAX,
  MONEY_NOTE_MIN,
  MILESTONE_STEPS_MAX as MILESTONE_STEPS_MAX_WEB,
  OPEN_MILESTONE_STATES as OPEN_MILESTONE_STATES_WEB,
  PAYMENT_MILESTONE_STATES as PAYMENT_MILESTONE_STATES_WEB,
  // H1 stock ledger
  BIN_KINDS as BIN_KINDS_WEB,
  EDITABLE_BIN_KINDS as EDITABLE_BIN_KINDS_WEB,
  SERIAL_STATES as SERIAL_STATES_WEB,
  STOCK_ADJUSTMENTS as STOCK_ADJUSTMENTS_WEB,
  STOCK_REASONS as STOCK_REASONS_WEB,
  WAREHOUSE_KINDS as WAREHOUSE_KINDS_WEB,
  // DP1 privacy rights
  PRIVACY_ERASED_RECORDS,
  PRIVACY_EXPORT_SECTIONS,
  PRIVACY_ITEM_KINDS,
  PRIVACY_KEPT_REASONS,
  PRIVACY_KEPT_RECORDS,
  PRIVACY_REQUEST_KINDS,
  PRIVACY_REQUEST_STATES,
  PRIVACY_SUBJECT_KINDS,
  PRIVACY_WAITING_RECORDS,
  // R3 warranty claims
  WARRANTY_CLAIM_STATES as WARRANTY_CLAIM_STATES_WEB,
  WARRANTY_SETTLEMENTS as WARRANTY_SETTLEMENTS_WEB,
  // TC2 Tally ingest
  TALLY_COMPANY_PROBLEMS as TALLY_COMPANY_PROBLEMS_WEB,
  TALLY_CONNECTOR_ALERTS as TALLY_CONNECTOR_ALERTS_WEB,
  TALLY_SNAPSHOT_STATES as TALLY_SNAPSHOT_STATES_WEB,
  // U2 purchase orders
  GOODS_RECEIPT_STATES as GOODS_RECEIPT_STATES_WEB,
  PURCHASE_ORDER_SENT_VIA as PURCHASE_ORDER_SENT_VIA_WEB,
  PURCHASE_ORDER_STATES as PURCHASE_ORDER_STATES_WEB,
  PURCHASE_ORDER_PRINTED_STATES,
  // HR1 people and leave
  ISO_WEEKDAYS,
  LEAVE_MOVEMENT_KINDS as LEAVE_MOVEMENT_KINDS_WEB,
  LEAVE_REQUEST_STATES as LEAVE_REQUEST_STATES_WEB,
  // F4 attendance and expense capture
  ATTENDANCE_EVENT_TYPES as ATTENDANCE_EVENT_TYPES_WEB,
  ATTENDANCE_SITE_KINDS as ATTENDANCE_SITE_KINDS_WEB,
  EXPENSE_CATEGORIES as EXPENSE_CATEGORIES_WEB,
  EXPENSE_CLAIM_MAX_LINES as EXPENSE_CLAIM_MAX_LINES_WEB,
  EXPENSE_CLAIM_STATES as EXPENSE_CLAIM_STATES_WEB,
  // HR2 attendance review and regularisation
  ATTENDANCE_DAY_MARKS as ATTENDANCE_DAY_MARKS_WEB,
  ATTENDANCE_DAY_STATUSES as ATTENDANCE_DAY_STATUSES_WEB,
  ATTENDANCE_NOTE_MAX as ATTENDANCE_NOTE_MAX_WEB,
  ATTENDANCE_NOTE_MIN as ATTENDANCE_NOTE_MIN_WEB,
  CHECK_IN_REVIEW_DECISIONS as CHECK_IN_REVIEW_DECISIONS_WEB,
  CHECK_IN_REVIEW_MAX as CHECK_IN_REVIEW_MAX_WEB,
  REGULARISATION_STATES as REGULARISATION_STATES_WEB,
  // FN5 expense approval and reimbursement
  EXPENSE_APPROVAL_VIEWS as EXPENSE_APPROVAL_VIEWS_WEB,
  EXPENSE_REJECTION_REASON_MAX as EXPENSE_REJECTION_REASON_MAX_WEB,
  EXPENSE_REJECTION_REASON_MIN as EXPENSE_REJECTION_REASON_MIN_WEB,
  // H2 reservations
  AVAILABILITY_STATUSES as AVAILABILITY_STATUSES_WEB,
  RESERVATION_STATES as RESERVATION_STATES_WEB,
  // VC1 Voice Command mode
  VOICE_COMMAND_STATE_VALUES,
  // D2 dispatch
  DISPATCH_KINDS as DISPATCH_KINDS_WEB,
  DISPATCH_STATES as DISPATCH_STATES_WEB,
  // R2 returns and the surplus pool
  RETURN_ANSWERS as RETURN_ANSWERS_WEB,
  RETURN_DECISIONS as RETURN_DECISIONS_WEB,
  RETURN_KINDS as RETURN_KINDS_WEB,
  RETURN_STATES as RETURN_STATES_WEB,
  SURPLUS_STATES as SURPLUS_STATES_WEB,
  // J8 DCR gates
  DCR_CERTIFICATE_NO_MAX as DCR_CERTIFICATE_NO_MAX_WEB,
  DCR_CERTIFICATE_PATTERN as DCR_CERTIFICATE_PATTERN_WEB,
  DCR_PROJECT_REASONS as DCR_PROJECT_REASONS_WEB,
  DCR_SERIALS_MAX as DCR_SERIALS_MAX_WEB,
  // J1 projects
  DEFAULT_PROJECT_STEPS,
  MILESTONE_STATES,
  PROJECT_FLOWS,
  PROJECT_SEGMENTS,
  PROJECT_STATES,
  // J2 customer loans
  ACTIVE_LOAN_STATE_VALUES,
  CUSTOMER_LOAN_STATES as CUSTOMER_LOAN_STATES_WEB,
  LOAN_DISPATCH_GATES as LOAN_DISPATCH_GATES_WEB,
  // J6 QC and cost lines
  CHECKLIST_ITEM_KINDS,
  CHECKLIST_ITEMS_MAX_WEB,
  COST_LINE_KINDS,
  QC_INSPECTION_STATES as QC_INSPECTION_STATES_WEB,
  VENDOR_KINDS,
  // Q1 labels
  LABEL_KINDS as LABEL_KINDS_WEB,
  AGEING_KINDS as AGEING_KINDS_WEB,
  PAYMENTS_DUE_SORTS as PAYMENTS_DUE_SORTS_WEB,
  PAYMENTS_DUE_VIEWS as PAYMENTS_DUE_VIEWS_WEB,
  LABEL_REPRINT_MAX as LABEL_REPRINT_MAX_WEB,
  LABEL_SHEET_MAX as LABEL_SHEET_MAX_WEB,
  // FN4 stock valuation reconciliation
  STOCK_CHECK_NOTE_MAX,
  STOCK_CHECK_REASON_MAX,
  STOCK_CHECK_TALLY_SOURCES,
  // J5 scheduling board
  UNAVAILABILITY_KINDS,
  // F3 field jobs in the app
  SURVEY_FIELDS_WEB,
  SURVEY_STATES_WEB,
  // HR3 incentives
  INCENTIVE_MODES,
  INCENTIVE_ORDER_METRICS,
  INCENTIVE_REASON_MAX,
  REINSTATE_REASON_MAX,
  INCENTIVE_RELEASES,
  SALARY_SHEET_REASON_MAX,
  SALARY_SHEET_REASON_MIN,
  INCENTIVE_ROLE_KEYS,
  INCENTIVE_SLAB_PCT_MAX,
  INCENTIVE_SLABS_MAX,
} from './contract-values';
// J3 customer documents and requirements
import {
  DOCUMENT_FLOWS as DOCUMENT_FLOWS_WEB,
  DOCUMENT_KINDS as DOCUMENT_KINDS_WEB,
  DOCUMENT_REQUIREMENT_KEYS as DOCUMENT_REQUIREMENT_KEYS_WEB,
  PAPER_GIVERS as PAPER_GIVERS_WEB,
  DOCUMENT_STEP_KEYS as DOCUMENT_STEP_KEYS_WEB,
  DOCUMENT_STEPS as DOCUMENT_STEPS_WEB,
  SENSITIVE_DOCUMENT_KINDS as SENSITIVE_DOCUMENT_KINDS_WEB,
} from './document-values';
// J7 document collection on WhatsApp
import {
  DOCUMENT_INTAKE_STATES as DOCUMENT_INTAKE_STATES_WEB,
  DOCUMENT_REQUEST_SEND_OUTCOMES as DOCUMENT_REQUEST_SEND_OUTCOMES_WEB,
  DOCUMENT_REVIEW_REASONS as DOCUMENT_REVIEW_REASONS_WEB,
} from './document-collection-values';
import {
  BARCODE_MAX_LENGTH,
  ITEM_SPEC_FIELDS,
  NON_STOCK_CATEGORIES,
  NUMERIC_SPEC_KEYS,
  SERIAL_PATTERN_MAX,
  SPEC_KEYS,
  WARRANTY_MONTHS_MAX,
} from './catalogue-values';
import {
  ASK_SOURCE_KIND_VALUES,
  VOICE_END_REASON_VALUES,
  VOICE_FAULT_VALUES,
  VOICE_STATE_VALUES,
  VOICE_TOPIC,
} from './voice-values';
// J1: the standard steps, as the workshop defaults hold them.
import { WORKSHOP_DEFAULTS } from '@shakti/domain';

describe('the contract values copied for the browser', () => {
  it('list every code of their schema, in the same order', () => {
    expect(THEMES).toEqual(ThemeSchema.options);
    expect(CONTRASTS).toEqual(ContrastSchema.options);
    expect(USER_STATUSES).toEqual(UserStatusSchema.options);
    expect(SESSION_REVOKE_REASONS).toEqual(SessionRevokeReasonSchema.options);
    expect(OPPORTUNITY_STATES).toEqual(OpportunityStateSchema.options);
    expect(OPPORTUNITY_LOST_REASONS).toEqual(OpportunityLostReasonSchema.options);
    expect(OPPORTUNITY_NURTURE_REASONS).toEqual(OpportunityNurtureReasonSchema.options);
    expect(SEGMENTS).toEqual(SegmentSchema.options);
    expect(IMPORT_JOB_STATES).toEqual(ImportJobStateSchema.options);
    expect(SAVED_VIEW_SCREENS).toEqual(SavedViewScreenSchema.options);
    expect(DISPOSITION_NEXT_ACTIONS).toEqual(DispositionNextActionSchema.options);
    expect(SCORE_FACTORS).toEqual(ScoreFactorSchema.options);
    expect(STAGE_EXIT_FIELDS).toEqual(StageExitFieldSchema.options);
    expect(SYSTEM_SIZE_UNITS).toEqual(SystemSizeUnitSchema.options);
    expect(COMMISSION_BASES).toEqual(CommissionBasisSchema.options);
    expect(SIZING_KINDS).toEqual(SizingKindSchema.options);
    expect(QUOTE_STATES).toEqual(QuoteStateSchema.options);
    expect(QUOTE_VIEWS).toEqual(QuoteViewSchema.options);
    expect(ORDER_VIEWS).toEqual(OrderViewSchema.options);
    expect(SALES_ORDER_STATES).toEqual(SalesOrderStateSchema.options);
    expect(TARGET_SCOPES).toEqual(TargetScopeSchema.options);
    expect(WEBHOOK_PROVIDERS).toEqual(WebhookProviderSchema.options);
    expect(TARGET_METRICS).toEqual(TargetMetricSchema.options);
    expect(HOME_LANE_MARKS_MAX).toBe(CONTRACT_LANE_MARKS_MAX);
    expect(HOME_TEAM_NEXT_MAX).toBe(CONTRACT_TEAM_NEXT_MAX);
    expect(TARGET_PERIODS).toEqual(TargetPeriodSchema.options);
    expect(TARGET_VALUE_MAX).toBe(CONTRACT_TARGET_VALUE_MAX);
    expect(QUOTE_ACCEPTED_VIA).toEqual(QuoteAcceptedViaSchema.options);
    expect(COMMISSION_ACCRUAL_STATES).toEqual(CommissionAccrualStateSchema.options);
    expect(SUBSIDY_SCHEMES).toEqual(SubsidySchemeSchema.options);
    expect(SIZING_REASONS).toEqual(SizingReasonSchema.options);
    expect(SIZING_ADVISORIES).toEqual(SizingAdvisorySchema.options);
    // The panel offers a submersible first, the catalogue lists a surface pump first.
    expect([...PUMP_TYPES].sort()).toEqual([...PumpTypeSchema.options].sort());
    expect(PUMP_DRIVES).toEqual(PumpDriveSchema.options);
    expect(PIPE_MATERIALS).toEqual(PipeMaterialSchema.options);
    expect(TASK_KINDS).toEqual(TaskKindSchema.options);
    expect(TASK_STATES).toEqual(TaskStateSchema.options);
    expect(AGENT_ROLES).toEqual(AGENT_ROLE_KEYS);
    expect(AGENT_AUTONOMY_LEVELS).toEqual(AGENT_AUTONOMY);
    expect(AGENT_ACTION_STATE_VALUES).toEqual(AGENT_ACTION_STATES);
    expect(AGENT_RUN_OUTCOME_VALUES).toEqual(AGENT_RUN_OUTCOMES);
    expect(AGENT_FILTER_REASON_VALUES).toEqual(AGENT_FILTER_REASONS);
    expect(AGENT_DEMOTION_CAUSE_VALUES).toEqual(AGENT_DEMOTION_CAUSES);
    expect(TRIAGE_PROPOSAL_KIND_VALUES).toEqual(TRIAGE_PROPOSAL_KINDS);
    expect(SHADOW_REPORT_MAX_DAYS_VALUE).toBe(SHADOW_REPORT_MAX_DAYS);
    expect(KNOWLEDGE_FILE_STATE_VALUES).toEqual(KNOWLEDGE_FILE_STATES);
    expect(KNOWLEDGE_SENSITIVITY_VALUES).toEqual(KNOWLEDGE_SENSITIVITIES);
    expect(KNOWLEDGE_SOURCE_VALUES).toEqual(KNOWLEDGE_SOURCE_TYPES);
    expect(PLAYBOOK_TYPE_VALUES).toEqual(PLAYBOOK_DIRECTIVE_TYPES);
    expect(PLAYBOOK_AUDIENCE_VALUES).toEqual(PLAYBOOK_AUDIENCES);
    expect(PLAYBOOK_STATE_VALUES).toEqual(PLAYBOOK_DIRECTIVE_STATES);
    expect(PLAYBOOK_RESOLUTION_VALUES).toEqual(PLAYBOOK_RESOLUTIONS);
    expect(AGENT_SETTING_SOURCE_VALUES).toEqual(AGENT_SETTING_SOURCES);
    expect(ACTIVITY_TYPES).toEqual(ActivityTypeSchema.options);
    expect(DUPLICATE_KINDS).toEqual(DuplicateKindSchema.options);
    expect(DUPLICATE_REASONS).toEqual(DuplicateReasonSchema.options);
    expect(DUPLICATE_SIGNALS).toEqual(DuplicateSignalSchema.options);
    expect(DUPLICATE_STATES).toEqual(DuplicateStateSchema.options);
    expect(ACCOUNT_TYPES).toEqual(AccountTypeSchema.options);
    expect(SITE_TYPES).toEqual(SiteTypeSchema.options);
    expect(CUSTOMER_LANGUAGES).toEqual(CustomerLanguageSchema.options);
    expect(CONSENT_CHANNELS).toEqual(ConsentChannelSchema.options);
    expect(CONTACT_ROLES).toEqual(ContactRoleSchema.options);
    expect(BANK_PART_CODES).toEqual(Object.values(BANK_PARTS));
    expect(ENTITY_CHANNEL_KINDS).toEqual(EntityChannelKindSchema.options);
    expect(MESSAGING_REFUSALS).toEqual(MessagingRefusalSchema.options);
    expect(WHATSAPP_THREAD_HANDLERS).toEqual(WhatsAppThreadHandlerSchema.options);
    expect(WHATSAPP_HANDOFF_REASONS).toEqual(WhatsAppHandoffReasonSchema.options);
    expect(WHATSAPP_MESSAGE_DIRECTIONS).toEqual(WhatsAppMessageDirectionSchema.options);
    expect(CLICK_TO_DIAL_FLAG).toBe(contractClickToDialFlag);
    expect(WHATSAPP_MESSAGE_KINDS).toEqual(WhatsAppMessageKindSchema.options);
    expect(WHATSAPP_MESSAGE_STATUSES).toEqual(WhatsAppMessageStatusSchema.options);
    expect(CHAT_VIEWS).toEqual(ChatViewSchema.options);
    expect(WHATSAPP_TEMPLATE_CATEGORIES).toEqual(WhatsAppTemplateCategorySchema.options);
    expect(WHATSAPP_TEMPLATE_STATUSES).toEqual(WhatsAppTemplateStatusSchema.options);
    expect(WHATSAPP_TEMPLATE_HEADERS).toEqual(WhatsAppTemplateHeaderSchema.options);
    expect(WHATSAPP_BUTTON_KINDS).toEqual(WhatsAppTemplateButtonSchema.shape.kind.options);
    expect(HIDDEN_AMOUNT_MARK).toBe(HIDDEN_AMOUNT);
    expect(WHATSAPP_TEMPLATE_PURPOSES).toEqual(WhatsAppTemplatePurposeSchema.options);
    expect(WHATSAPP_MILESTONES).toEqual(WhatsAppMilestoneSchema.options);
    expect(Object.keys(WHATSAPP_LIVE_MILESTONE_VALUES)).toEqual([...WHATSAPP_LIVE_MILESTONES]);
    for (const milestone of WHATSAPP_LIVE_MILESTONES) {
      expect(WHATSAPP_LIVE_MILESTONE_VALUES[milestone]).toBe(
        WHATSAPP_MILESTONE_VALUES[milestone].length,
      );
    }
    expect(QUOTE_SEND_CHANNELS).toEqual(QuoteSendChannelSchema.options);
    expect(INGEST_CHANNELS).toEqual(CONTRACT_INGEST_CHANNELS);
    expect(INGEST_OUTCOMES).toEqual(CONTRACT_INGEST_OUTCOMES);
    expect(INGEST_ASSIGNEES).toEqual(CONTRACT_INGEST_ASSIGNEES);
    expect(INGEST_FIELD_TARGETS).toEqual(CONTRACT_INGEST_FIELD_TARGETS);
    expect(INGEST_SOURCE_PROVIDERS).toEqual(CONTRACT_INGEST_SOURCE_PROVIDERS);
    expect(LEAD_QUALIFICATION_FACTS).toEqual(CONTRACT_LEAD_QUALIFICATION_FACTS);
    expect(CALL_PURPOSE_VALUES).toEqual(CALL_PURPOSES);
    expect(COPILOT_NOTE_KIND_VALUES).toEqual(COPILOT_NOTE_KINDS);
    expect(TEMPLATE_OCCASION_VALUES).toEqual(COPILOT_TEMPLATE_OCCASIONS);
    expect(COPILOT_FACT_VALUES).toEqual(COPILOT_FACTS);
    expect(COPILOT_OUTCOME_AGREEMENT_VALUES).toEqual(COPILOT_OUTCOME_AGREEMENTS);
    expect(PROVIDER_CALL_STATUS_VALUES).toEqual(PROVIDER_CALL_STATUSES);
    expect(CALL_TRANSCRIPT_FAILURE_VALUES).toEqual(CALL_TRANSCRIPT_FAILURES);
    expect(INBOUND_CALL_SERIES_VALUES).toEqual(INBOUND_CALL_SERIES);
    expect(VOICE_SESSION_MODE_VALUES).toEqual(VOICE_SESSION_MODES);
    expect(VOICE_TOPIC).toBe(VOICE_DATA_TOPIC);
    expect(VOICE_STATE_VALUES).toEqual(VOICE_STATES);
    expect(VOICE_FAULT_VALUES).toEqual(VOICE_FAULTS);
    expect(VOICE_END_REASON_VALUES).toEqual(VOICE_END_REASONS);
    expect(ASK_SOURCE_KIND_VALUES).toEqual(ASK_SOURCE_KINDS);
    expect(CONSENT_PURPOSES).toEqual(ConsentPurposeSchema.options);
    expect(CONSENT_SOURCES).toEqual(ConsentSourceSchema.options);
    expect(ITEM_CATEGORIES).toEqual(ItemCategorySchema.options);
    // H1 stock ledger
    expect(WAREHOUSE_KINDS_WEB).toEqual(WarehouseKindSchema.options);
    expect(BIN_KINDS_WEB).toEqual(BinKindSchema.options);
    expect(EDITABLE_BIN_KINDS_WEB).toEqual(EditableBinKindSchema.options);
    expect(SERIAL_STATES_WEB).toEqual(SerialStateSchema.options);
    expect(STOCK_REASONS_WEB).toEqual(StockReasonSchema.options);
    expect(STOCK_ADJUSTMENTS_WEB).toEqual(StockAdjustmentSchema.options);
    // H3 stock counts
    expect(STOCK_COUNT_STATES).toEqual(StockCountStateSchema.options);
    expect(STOCK_COUNT_SCOPES).toEqual(StockCountScopeSchema.options);
    expect(STOCK_COUNT_LINE_STATES).toEqual(StockCountLineStateSchema.options);
    // J3 customer documents and requirements
    expect(DOCUMENT_KINDS_WEB).toEqual(DOCUMENT_KINDS);
    expect(SENSITIVE_DOCUMENT_KINDS_WEB).toEqual(SENSITIVE_DOCUMENT_KINDS);
    // J7 document collection on WhatsApp
    expect(DOCUMENT_INTAKE_STATES_WEB).toEqual(DOCUMENT_INTAKE_STATES);
    expect(DOCUMENT_REVIEW_REASONS_WEB).toEqual(DOCUMENT_REVIEW_REASONS);
    expect(DOCUMENT_REQUEST_SEND_OUTCOMES_WEB).toEqual(DOCUMENT_REQUEST_SEND_OUTCOMES);
    expect(DOCUMENT_REQUIREMENT_KEYS_WEB).toEqual(DOCUMENT_REQUIREMENT_KEYS);
    expect(PAPER_GIVERS_WEB).toEqual(PAPER_GIVERS);
    expect(DOCUMENT_FLOWS_WEB).toEqual(DOCUMENT_FLOWS);
    expect(DOCUMENT_STEP_KEYS_WEB).toEqual(DOCUMENT_STEP_KEYS);
    expect(DOCUMENT_STEPS_WEB).toEqual(DOCUMENT_STEPS);
    // R3 warranty claims
    expect(WARRANTY_CLAIM_STATES_WEB).toEqual(WarrantyClaimStateSchema.options);
    // DP1 privacy rights
    expect(PRIVACY_REQUEST_KINDS).toEqual(CONTRACT_PRIVACY_REQUEST_KINDS);
    expect(PRIVACY_SUBJECT_KINDS).toEqual(CONTRACT_PRIVACY_SUBJECT_KINDS);
    expect(PRIVACY_REQUEST_STATES).toEqual(CONTRACT_PRIVACY_REQUEST_STATES);
    expect(PRIVACY_KEPT_RECORDS).toEqual(CONTRACT_PRIVACY_KEPT_RECORDS);
    expect(PRIVACY_KEPT_REASONS).toEqual(CONTRACT_PRIVACY_KEPT_REASONS);
    expect(PRIVACY_EXPORT_SECTIONS).toEqual(CONTRACT_PRIVACY_EXPORT_SECTIONS);
    expect(PRIVACY_ERASED_RECORDS).toEqual(CONTRACT_PRIVACY_ERASED_RECORDS);
    expect(PRIVACY_ITEM_KINDS).toEqual(CONTRACT_PRIVACY_ITEM_KINDS);
    expect(PRIVACY_WAITING_RECORDS).toEqual(CONTRACT_PRIVACY_WAITING_RECORDS);
    expect(WARRANTY_SETTLEMENTS_WEB).toEqual(WarrantySettlementSchema.options);
    // TC2 Tally ingest
    expect(TALLY_COMPANY_PROBLEMS_WEB).toEqual(TALLY_COMPANY_PROBLEMS);
    expect(TALLY_CONNECTOR_ALERTS_WEB).toEqual(TALLY_CONNECTOR_ALERTS);
    expect(TALLY_SNAPSHOT_STATES_WEB).toEqual(TALLY_SNAPSHOT_STATES);
    // U2 purchase orders
    expect(PURCHASE_ORDER_STATES_WEB).toEqual(PurchaseOrderStateSchema.options);
    // The states the PDF prints in: exactly those the contracts give a version once approved.
    expect(PURCHASE_ORDER_PRINTED_STATES).toEqual(
      PurchaseOrderStateSchema.options.filter(
        (state) => purchaseOrderPdfVersion(state, '2026-11-27T00:00:00.000Z') !== undefined,
      ),
    );
    expect(PURCHASE_ORDER_SENT_VIA_WEB).toEqual(PurchaseOrderSentViaSchema.options);
    expect(GOODS_RECEIPT_STATES_WEB).toEqual(GoodsReceiptStateSchema.options);
    // HR1 people and leave
    expect(LEAVE_REQUEST_STATES_WEB).toEqual(LeaveRequestStateSchema.options);
    expect(LEAVE_MOVEMENT_KINDS_WEB).toEqual(LeaveMovementKindSchema.options);
    // F4 attendance and expense capture
    expect(ATTENDANCE_EVENT_TYPES_WEB).toEqual(AttendanceEventTypeSchema.options);
    expect(ATTENDANCE_SITE_KINDS_WEB).toEqual(AttendanceSiteKindSchema.options);
    expect(EXPENSE_CATEGORIES_WEB).toEqual(ExpenseCategorySchema.options);
    expect(EXPENSE_CLAIM_STATES_WEB).toEqual(ExpenseClaimStateSchema.options);
    expect(EXPENSE_CLAIM_MAX_LINES_WEB).toBe(EXPENSE_CLAIM_MAX_LINES);
    // HR2 attendance review and regularisation
    expect(REGULARISATION_STATES_WEB).toEqual(RegularisationStateSchema.options);
    expect(CHECK_IN_REVIEW_DECISIONS_WEB).toEqual(CheckInReviewDecisionSchema.options);
    expect(ATTENDANCE_DAY_STATUSES_WEB).toEqual(AttendanceDayStatusSchema.options);
    expect(ATTENDANCE_DAY_MARKS_WEB).toEqual(AttendanceDayMarkSchema.options);
    expect(ATTENDANCE_NOTE_MIN_WEB).toBe(ATTENDANCE_NOTE_MIN);
    expect(ATTENDANCE_NOTE_MAX_WEB).toBe(ATTENDANCE_NOTE_MAX);
    expect(CHECK_IN_REVIEW_MAX_WEB).toBe(CHECK_IN_REVIEW_MAX);
    // FN5 expense approval and reimbursement
    expect(EXPENSE_APPROVAL_VIEWS_WEB).toEqual(ExpenseApprovalViewSchema.options);
    expect(EXPENSE_REJECTION_REASON_MIN_WEB).toBe(EXPENSE_REJECTION_REASON_MIN);
    expect(EXPENSE_REJECTION_REASON_MAX_WEB).toBe(EXPENSE_REJECTION_REASON_MAX);
    for (const day of ISO_WEEKDAYS) expect(IsoWeekdaySchema.safeParse(day).success).toBe(true);
    expect(IsoWeekdaySchema.safeParse(0).success || IsoWeekdaySchema.safeParse(8).success).toBe(
      false,
    );
    // H2 reservations
    expect(RESERVATION_STATES_WEB).toEqual(ReservationStateSchema.options);
    // VC1 Voice Command mode
    expect(VOICE_COMMAND_STATE_VALUES).toEqual(VOICE_COMMAND_STATES);
    expect(AVAILABILITY_STATUSES_WEB).toEqual(AvailabilityStatusSchema.options);
    // D2 dispatch
    expect(DISPATCH_KINDS_WEB).toEqual(DispatchKindSchema.options);
    expect(DISPATCH_STATES_WEB).toEqual(DispatchStateSchema.options);
    // R2 returns and the surplus pool
    expect(RETURN_KINDS_WEB).toEqual(ReturnKindSchema.options);
    expect(RETURN_STATES_WEB).toEqual(ReturnStateSchema.options);
    expect(RETURN_ANSWERS_WEB).toEqual(ReturnAnswerSchema.options);
    expect(RETURN_DECISIONS_WEB).toEqual(ReturnDecisionSchema.options);
    expect(SURPLUS_STATES_WEB).toEqual(SurplusStateSchema.options);
    // J8 DCR gates
    expect(DCR_PROJECT_REASONS_WEB).toEqual(DCR_PROJECT_REASONS);
    expect(DCR_CERTIFICATE_PATTERN_WEB).toBe(DCR_CERTIFICATE_PATTERN);
    expect(DCR_CERTIFICATE_NO_MAX_WEB).toBe(DCR_CERTIFICATE_NO_MAX);
    expect(DCR_SERIALS_MAX_WEB).toBe(DCR_SERIALS_MAX);
    // J1 projects
    expect(PROJECT_STATES).toEqual(ProjectStateSchema.options);
    expect(PROJECT_FLOWS).toEqual(ProjectFlowSchema.options);
    expect(PROJECT_SEGMENTS).toEqual(ProjectSegmentSchema.options);
    expect(MILESTONE_STATES).toEqual(MilestoneStateSchema.options);
    expect(DEFAULT_PROJECT_STEPS).toEqual(WORKSHOP_DEFAULTS.projects.standardSteps);
    // J2 customer loans
    expect(CUSTOMER_LOAN_STATES_WEB).toEqual(CONTRACT_CUSTOMER_LOAN_STATES);
    expect(ACTIVE_LOAN_STATE_VALUES).toEqual(CONTRACT_ACTIVE_LOAN_STATES);
    expect(LOAN_DISPATCH_GATES_WEB).toEqual(CONTRACT_LOAN_DISPATCH_GATES);
    // J6 QC and cost lines
    expect(CHECKLIST_ITEM_KINDS).toEqual(ChecklistItemKindSchema.options);
    expect(QC_INSPECTION_STATES_WEB).toEqual(QcInspectionStateSchema.options);
    expect(COST_LINE_KINDS).toEqual(CostLineKindSchema.options);
    expect(VENDOR_KINDS).toEqual(VendorKindSchema.options);
    expect(CHECKLIST_ITEMS_MAX_WEB).toBe(CHECKLIST_ITEMS_MAX);
    // Q1 labels
    expect(LABEL_KINDS_WEB).toEqual(LabelKindSchema.options);
    expect(AGEING_KINDS_WEB).toEqual(AgeingKindSchema.options);
    expect(PAYMENTS_DUE_VIEWS_WEB).toEqual(PaymentsDueViewSchema.options);
    expect(PAYMENTS_DUE_SORTS_WEB).toEqual(PaymentsDueSortSchema.options);
    expect(LABEL_SHEET_MAX_WEB).toBe(LABEL_SHEET_MAX);
    expect(LABEL_REPRINT_MAX_WEB).toBe(LABEL_REPRINT_MAX);
    // J5 scheduling board
    expect(UNAVAILABILITY_KINDS).toEqual(UnavailabilityKindSchema.options);
    // FN1 proformas and payment milestones
    expect(MILESTONE_DUE_RULES_WEB).toEqual(MilestoneDueRuleSchema.options);
    expect(MILESTONE_LOAN_GATES_WEB).toEqual(MilestoneLoanGateSchema.options);
    expect(PAYMENT_MILESTONE_STATES_WEB).toEqual(PaymentMilestoneStateSchema.options);
    expect(OPEN_MILESTONE_STATES_WEB).toEqual(OPEN_MILESTONE_STATES);
    expect(MILESTONE_STEPS_MAX_WEB).toBe(MILESTONE_STEPS_MAX);
    expect(MILESTONE_DUE_DAYS_MAX_WEB).toBe(MILESTONE_DUE_DAYS_MAX);
    // A dealer's days are such a wait (the release of a held order asks for them).
    expect(MILESTONE_DUE_DAYS_MAX_WEB).toBe(CREDIT_DAYS_MAX);
    // J11 the CMC register
    expect(CMC_RENEW_YEARS_MIN_WEB).toBe(CMC_RENEW_YEARS_MIN);
    expect(CMC_RENEW_YEARS_MAX_WEB).toBe(CMC_RENEW_YEARS_MAX);
    expect(MILESTONE_LABEL_MAX_WEB).toBe(MILESTONE_LABEL_MAX);
    expect(MILESTONE_LABEL_MIN_WEB).toBe(MILESTONE_LABEL_MIN);
    expect(MILESTONE_REASON_MAX).toBe(MILESTONE_WAIVE_REASON_MAX);
    expect(MONEY_NOTE_MIN).toBe(CONTRACT_NOTE_MIN);
    expect(MONEY_NOTE_MAX).toBe(CONTRACT_NOTE_MAX);
    expect(MILESTONE_REASON_MAX).toBe(PROFORMA_CANCEL_REASON_MAX);
    // FN4 stock valuation reconciliation
    expect(STOCK_CHECK_TALLY_SOURCES).toEqual(CONTRACT_STOCK_CHECK_TALLY_SOURCES);
    expect(STOCK_CHECK_NOTE_MAX).toBe(CONTRACT_STOCK_CHECK_NOTE_MAX);
    expect(STOCK_CHECK_REASON_MAX).toBe(CONTRACT_STOCK_CHECK_REASON_MAX);
    // F3 field jobs in the app
    expect(SURVEY_FIELDS_WEB).toEqual(SURVEY_FIELDS);
    expect(SURVEY_STATES_WEB).toEqual(SURVEY_STATES);
    // HR3 incentives
    expect(INCENTIVE_MODES).toEqual(CONTRACT_INCENTIVE_MODES);
    expect(INCENTIVE_RELEASES).toEqual(CONTRACT_INCENTIVE_RELEASES);
    expect(INCENTIVE_ORDER_METRICS).toEqual(ORDER_METRICS);
    expect(INCENTIVE_ROLE_KEYS).toEqual(STAFF_ROLE_KEYS);
    expect(INCENTIVE_SLABS_MAX).toBe(CONTRACT_INCENTIVE_SLABS_MAX);
    expect(INCENTIVE_SLAB_PCT_MAX).toBe(CONTRACT_INCENTIVE_SLAB_PCT_MAX);
    expect(INCENTIVE_REASON_MAX).toBe(CONTRACT_INCENTIVE_REASON_MAX);
    expect(REINSTATE_REASON_MAX).toBe(CONTRACT_REINSTATE_REASON_MAX);
    expect(SALARY_SHEET_REASON_MIN).toBe(CONTRACT_SALARY_SHEET_REASON_MIN);
    expect(SALARY_SHEET_REASON_MAX).toBe(CONTRACT_SALARY_SHEET_REASON_MAX);
    expect(ITEM_UNITS).toEqual(ItemUnitSchema.options);
    expect(PIECE_UNITS).toEqual(CONTRACT_PIECE_UNITS);
    expect(STOCK_ITEMS_ONLY).toEqual(CONTRACT_STOCK_ITEMS_ONLY);
    expect(PRICE_LIST_STATES).toEqual(PriceListStateSchema.options);
    expect(PRICE_TIER_CODES).toEqual(PriceTierCodeSchema.options);
    expect(PRICE_SHEET_VIEWS).toEqual(CONTRACT_PRICE_SHEET_VIEWS);
    expect(PRICES_BY_OTHERS_SHOWN).toBe(CONTRACT_PRICES_BY_OTHERS_SHOWN);
    expect(PRICED_SORT_COLUMNS).toEqual(CONTRACT_PRICED_SORT_COLUMNS);
    expect(DEALER_STANDING_VIEWS).toEqual(CONTRACT_DEALER_STANDING_VIEWS);
    expect(FILE_STATUSES).toEqual(FileStatusSchema.options);
    expect(FILE_PURPOSES).toEqual(FilePurposeSchema.options);
    expect(UPLOAD_CONTENT_TYPES).toEqual(UploadContentTypeSchema.options);
    expect(FILE_REJECT_REASONS).toEqual(FileRejectReasonSchema.options);
    expect(FILE_SCAN_VERDICTS).toEqual(FileScanVerdictInputSchema.options);
    expect(FILE_SANITISING).toEqual(FileSanitisingSchema.options);
    expect(PDF_DOCUMENT_TYPES).toEqual(PdfDocumentTypeSchema.options);
  });

  it('equal the contract’s own lists and limits', () => {
    expect(IMPLEMENTED_IMPORT_KINDS).toEqual(CONTRACT_IMPORT_KINDS);
    expect(MORE_SITES_MAX).toBe(CONTRACT_MORE_SITES_MAX);
    expect(LEAD_SORT_COLUMNS).toEqual(CONTRACT_LEAD_SORT_COLUMNS);
    expect(RECORDED_STAGE_EXIT_FIELDS).toEqual(CONTRACT_RECORDED_STAGE_EXIT_FIELDS);
    expect(PROTECTED_STAGE_KEYS).toEqual(CONTRACT_PROTECTED_STAGE_KEYS);
    expect(CUSTOMER_SORT_COLUMNS).toEqual(CONTRACT_CUSTOMER_SORT_COLUMNS);
    expect(USER_SORT_COLUMNS).toEqual(CONTRACT_USER_SORT_COLUMNS);
    expect(PRICE_SORT_COLUMNS).toEqual(CONTRACT_PRICE_SORT_COLUMNS);
    expect(IMPORT_JOB_SORT_COLUMNS).toEqual(CONTRACT_IMPORT_JOB_SORT_COLUMNS);
    expect(ITEM_SORT_COLUMNS).toEqual(CONTRACT_ITEM_SORT_COLUMNS);
    expect(KIT_SORT_COLUMNS).toEqual(CONTRACT_KIT_SORT_COLUMNS);
    expect(KIT_PRICE_SORT_COLUMNS).toEqual(CONTRACT_KIT_PRICE_SORT_COLUMNS);
    expect(ITEM_SPEC_FIELDS).toEqual(CONTRACT_ITEM_SPEC_FIELDS);
    expect(NON_STOCK_CATEGORIES).toEqual(CONTRACT_NON_STOCK_CATEGORIES);
    expect(SERIAL_PATTERN_MAX).toBe(CONTRACT_SERIAL_PATTERN_MAX);
    expect(WarrantyMonthsSchema.safeParse(WARRANTY_MONTHS_MAX).success).toBe(true);
    expect(WarrantyMonthsSchema.safeParse(WARRANTY_MONTHS_MAX + 1).success).toBe(false);
    expect(BarcodeSchema.safeParse('A'.repeat(BARCODE_MAX_LENGTH)).success).toBe(true);
    expect(BarcodeSchema.safeParse('A'.repeat(BARCODE_MAX_LENGTH + 1)).success).toBe(false);
    const fields = Object.values(CONTRACT_ITEM_SPEC_FIELDS).flat();
    expect([...SPEC_KEYS].sort()).toEqual([...new Set(fields.map((f) => f.key))].sort());
    expect([...NUMERIC_SPEC_KEYS].sort()).toEqual(
      [...new Set(fields.filter((f) => f.kind === 'number').map((f) => f.key))].sort(),
    );
    expect(PASSWORD_MIN_LENGTH).toBe(CONTRACT_PASSWORD_MIN_LENGTH);
    expect(SEARCH_MIN_CHARS).toBe(CONTRACT_SEARCH_MIN_CHARS);
    expect(SEARCH_MAX_CHARS).toBe(CONTRACT_SEARCH_MAX_CHARS);
    expect(QUOTE_MAX_QTY).toBe(CONTRACT_QUOTE_MAX_QTY);
    expect(PRICED_SEARCH_LIMIT).toBe(CONTRACT_PRICED_SEARCH_LIMIT);
    expect(CUSTOMER_SEARCH_MIN_CHARS).toBe(CONTRACT_CUSTOMER_SEARCH_MIN_CHARS);
    expect(TAB_COUNT_LIMIT).toBe(CONTRACT_TAB_COUNT_LIMIT);
    expect(SCOPE_VALUES).toEqual(SCOPES);
    expect(COST_PERMISSION_KEYS).toEqual(COST_PERMISSIONS);
    // HP1 in-app help and feedback.
    expect(HELP_FEEDBACK_MAX_LENGTH).toBe(CONTRACT_HELP_FEEDBACK_MAX_LENGTH);
    expect(NOTICES_SHOWN_MAX).toBe(CONTRACT_NOTICES_SHOWN_MAX);
  });

  it('hold the settings limits the contracts hold', () => {
    expect(LockHoursSchema.safeParse(LOCK_HOURS_MAX).success).toBe(true);
    expect(LockHoursSchema.safeParse(LOCK_HOURS_MAX + 1).success).toBe(false);
    expect(FirstContactSlaSchema.safeParse(FIRST_CONTACT_SLA_MAX).success).toBe(true);
    expect(FirstContactSlaSchema.safeParse(FIRST_CONTACT_SLA_MAX + 1).success).toBe(false);
    const rule = (points: number) =>
      ScoreRuleInput.safeParse({ factor: 'age_days', match: { maxDays: 1 }, points }).success;
    expect([rule(SCORE_POINTS_LIMIT), rule(-SCORE_POINTS_LIMIT)]).toEqual([true, true]);
    expect([rule(SCORE_POINTS_LIMIT + 1), rule(-SCORE_POINTS_LIMIT - 1)]).toEqual([false, false]);
  });

  it('match the report library’s keys, groupings and limits (RP1a)', () => {
    expect(REPORT_KEYS).toEqual(CONTRACT_REPORT_KEYS);
    expect(FUNNEL_GROUPS).toEqual(CONTRACT_FUNNEL_GROUPS);
    expect(QUOTE_ORDER_GROUPS).toEqual(CONTRACT_QUOTE_ORDER_GROUPS);
    // RP1b: the job-cost variance's views are groupings too.
    expect(JOB_COST_VARIANCE_VIEWS).toEqual(CONTRACT_JOB_COST_VARIANCE_VIEWS);
    expect([...REPORT_GROUPS].sort()).toEqual(
      [
        ...new Set([
          ...CONTRACT_FUNNEL_GROUPS,
          ...CONTRACT_QUOTE_ORDER_GROUPS,
          ...CONTRACT_JOB_COST_VARIANCE_VIEWS,
        ]),
      ].sort(),
    );
    expect(REPORT_PERIODS).toEqual(CONTRACT_REPORT_PERIODS);
    expect(PROJECT_CYCLE_KINDS).toEqual(CONTRACT_PROJECT_CYCLE_KINDS);
    expect(REPORT_PERIOD_DAYS_MAX).toBe(CONTRACT_REPORT_PERIOD_DAYS_MAX);
    expect(REPORT_ROWS_MAX).toEqual(CONTRACT_REPORT_ROWS_MAX);
    // H4 the Inventory home and stock reports
    expect(INVENTORY_HOME_FIGURES).toEqual(CONTRACT_INVENTORY_HOME_FIGURES);
    expect(INVENTORY_REPORTS).toEqual(CONTRACT_INVENTORY_REPORTS);
    expect(PURCHASE_ORDER_REPORT_VIEWS).toEqual(CONTRACT_PURCHASE_ORDER_REPORT_VIEWS);
    expect(INVENTORY_EXPORT_ROWS_MAX).toBe(CONTRACT_INVENTORY_EXPORT_ROWS_MAX);
  });

  it('give each sizing measurement the range the contract accepts', () => {
    const shape = { ...PumpSizingInputs.shape, ...RooftopSizingInputs.shape };
    for (const [field, limits] of Object.entries(SIZING_INPUT_LIMITS)) {
      // Each of these fields is a number schema, which reports its bounds.
      const bounds = shape[field as keyof typeof shape] as unknown as {
        minValue: number | null;
        maxValue: number | null;
      };
      expect({ field, min: bounds.minValue, max: bounds.maxValue }).toEqual({ field, ...limits });
    }
  });
});
