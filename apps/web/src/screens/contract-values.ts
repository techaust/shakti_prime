// The contract values that code running in the browser reads, copied here because every module
// of @shakti/contracts loads Zod, about 90 kB (gzip) that a phone would download on every screen
// (BLUEPRINT §11.4). Only types come from the contracts; `contract-values.test.ts` keeps each
// value equal to the contract's own, in the same order. The server keeps using the contracts.
//
// Screens import from here. The values themselves are in one file per area, in
// `contract-values-by-area/`, so a page downloads its own areas only. This file must do nothing
// but pass them on (`first-load.test.ts`): a value written here would send every area to every
// page. Add a new value at the end of its area's file and its name to that area's list below.

// The app shell's own: the theme, contrast and password values.
export { CONTRASTS, isTheme, PASSWORD_MIN_LENGTH, THEMES } from './theme-values';

// People, sessions and what a role may see.
export {
  USER_STATUSES,
  SESSION_REVOKE_REASONS,
  SCOPE_VALUES,
  COST_PERMISSION_KEYS,
} from './contract-values-by-area/people';

// Leads, customers, consents, tasks and duplicates.
export {
  OPPORTUNITY_STATES,
  OPPORTUNITY_LOST_REASONS,
  OPPORTUNITY_NURTURE_REASONS,
  ACCOUNT_TYPES,
  SITE_TYPES,
  CUSTOMER_LANGUAGES,
  CONSENT_CHANNELS,
  CONTACT_ROLES,
  CONSENT_PURPOSES,
  CONSENT_SOURCES,
  TASK_KINDS,
  TASK_STATES,
  ACTIVITY_TYPES,
  DUPLICATE_KINDS,
  DUPLICATE_REASONS,
  DUPLICATE_SIGNALS,
  DUPLICATE_STATES,
  SEGMENTS,
} from './contract-values-by-area/customers';

// Calls, the Caller Co-pilot and voice.
export {
  CALL_PURPOSE_VALUES,
  COPILOT_NOTE_KIND_VALUES,
  COPILOT_FACT_VALUES,
  COPILOT_OUTCOME_AGREEMENT_VALUES,
  TEMPLATE_OCCASION_VALUES,
  PROVIDER_CALL_STATUS_VALUES,
  INBOUND_CALL_SERIES_VALUES,
  VOICE_SESSION_MODE_VALUES,
  VOICE_COMMAND_STATE_VALUES,
  CALL_TRANSCRIPT_FAILURE_VALUES,
  CLICK_TO_DIAL_FLAG,
} from './contract-values-by-area/calls';

// WhatsApp and a company's channels.
export {
  BANK_PART_CODES,
  ENTITY_CHANNEL_KINDS,
  MESSAGING_REFUSALS,
  WHATSAPP_THREAD_HANDLERS,
  WHATSAPP_HANDOFF_REASONS,
  WHATSAPP_MESSAGE_DIRECTIONS,
  WHATSAPP_MESSAGE_KINDS,
  WHATSAPP_MESSAGE_STATUSES,
  CHAT_VIEWS,
  WHATSAPP_TEMPLATE_CATEGORIES,
  WHATSAPP_TEMPLATE_STATUSES,
  WHATSAPP_TEMPLATE_PURPOSES,
  WHATSAPP_MILESTONES,
  WHATSAPP_LIVE_MILESTONE_VALUES,
  WHATSAPP_TEMPLATE_HEADERS,
  WHATSAPP_BUTTON_KINDS,
  HIDDEN_AMOUNT_MARK,
} from './contract-values-by-area/messaging';

// Quotes, orders, targets and commission.
export {
  CMC_RENEW_YEARS_MIN,
  CMC_RENEW_YEARS_MAX,
  QUOTE_SEND_CHANNELS,
  QUOTE_STATES,
  QUOTE_VIEWS,
  ORDER_VIEWS,
  SALES_ORDER_STATES,
  DEALER_STANDING_VIEWS,
  TARGET_SCOPES,
  TARGET_METRICS,
  TARGET_PERIODS,
  TARGET_VALUE_MAX,
  QUOTE_ACCEPTED_VIA,
  COMMISSION_ACCRUAL_STATES,
  SUBSIDY_SCHEMES,
  QUOTE_MAX_QTY,
  PRICED_SEARCH_LIMIT,
} from './contract-values-by-area/sales';

// Lead sources and incoming messages.
export {
  INGEST_CHANNELS,
  INGEST_OUTCOMES,
  INGEST_ASSIGNEES,
  INGEST_SOURCE_PROVIDERS,
  INGEST_FIELD_TARGETS,
  LEAD_QUALIFICATION_FACTS,
  WEBHOOK_PROVIDERS,
} from './contract-values-by-area/lead-sources';

// The agents.
export {
  AGENT_ROLES,
  AGENT_AUTONOMY_LEVELS,
  AGENT_ACTION_STATE_VALUES,
  AGENT_SETTING_SOURCE_VALUES,
  AGENT_RUN_OUTCOME_VALUES,
  AGENT_FILTER_REASON_VALUES,
  AGENT_DEMOTION_CAUSE_VALUES,
  TRIAGE_PROPOSAL_KIND_VALUES,
  SHADOW_REPORT_MAX_DAYS_VALUE,
  agentNameKey,
} from './contract-values-by-area/agents';
export type { AgentNameKey } from './contract-values-by-area/agents';

// The Knowledge Vault and the Playbook.
export {
  KNOWLEDGE_FILE_STATE_VALUES,
  KNOWLEDGE_SENSITIVITY_VALUES,
  KNOWLEDGE_SOURCE_VALUES,
  PLAYBOOK_TYPE_VALUES,
  PLAYBOOK_AUDIENCE_VALUES,
  PLAYBOOK_STATE_VALUES,
  PLAYBOOK_RESOLUTION_VALUES,
} from './contract-values-by-area/knowledge';

// Sizing.
export {
  SIZING_KINDS,
  PUMP_TYPES,
  PUMP_DRIVES,
  PIPE_MATERIALS,
  SIZING_REASONS,
  SIZING_ADVISORIES,
  SIZING_INPUT_LIMITS,
} from './contract-values-by-area/sizing';

// Imports.
export {
  IMPLEMENTED_IMPORT_KINDS,
  MORE_SITES_MAX,
  IMPORT_JOB_STATES,
} from './contract-values-by-area/imports';

// Saved views, sorting and searching lists.
export {
  SAVED_VIEW_SCREENS,
  LEAD_SORT_COLUMNS,
  CUSTOMER_SORT_COLUMNS,
  USER_SORT_COLUMNS,
  PRICE_SORT_COLUMNS,
  IMPORT_JOB_SORT_COLUMNS,
  ITEM_SORT_COLUMNS,
  KIT_SORT_COLUMNS,
  KIT_PRICE_SORT_COLUMNS,
  SEARCH_MAX_CHARS,
  SEARCH_MIN_CHARS,
  CUSTOMER_SEARCH_MIN_CHARS,
  TAB_COUNT_LIMIT,
} from './contract-values-by-area/lists';

// Items, kits and price lists.
export {
  ITEM_CATEGORIES,
  ITEM_UNITS,
  PIECE_UNITS,
  PRICE_LIST_STATES,
  PRICE_TIER_CODES,
  PRICE_SHEET_VIEWS,
  PRICES_BY_OTHERS_SHOWN,
  PRICED_SORT_COLUMNS,
} from './contract-values-by-area/catalogue';

// Settings for calling, scoring, stages and commission.
export {
  DISPOSITION_NEXT_ACTIONS,
  SCORE_FACTORS,
  SYSTEM_SIZE_UNITS,
  STAGE_EXIT_FIELDS,
  RECORDED_STAGE_EXIT_FIELDS,
  PROTECTED_STAGE_KEYS,
  COMMISSION_BASES,
  LOCK_HOURS_MAX,
  FIRST_CONTACT_SLA_MAX,
  SCORE_POINTS_LIMIT,
} from './contract-values-by-area/lead-settings';

// Files and printed documents.
export {
  FILE_STATUSES,
  FILE_PURPOSES,
  UPLOAD_CONTENT_TYPES,
  FILE_REJECT_REASONS,
  FILE_SCAN_VERDICTS,
  PDF_DOCUMENT_TYPES,
  FILE_SANITISING,
} from './contract-values-by-area/files';

// Hubs, bins, serials and stock counts.
export {
  WAREHOUSE_KINDS,
  BIN_KINDS,
  EDITABLE_BIN_KINDS,
  SERIAL_STATES,
  STOCK_REASONS,
  STOCK_ADJUSTMENTS,
  STOCK_COUNT_STATES,
  STOCK_COUNT_SCOPES,
  STOCK_COUNT_LINE_STATES,
  STOCK_ITEMS_ONLY,
} from './contract-values-by-area/stock';

// Warranty claims.
export { WARRANTY_CLAIM_STATES, WARRANTY_SETTLEMENTS } from './contract-values-by-area/warranty';

// The Tally connector.
export {
  TALLY_COMPANY_PROBLEMS,
  TALLY_CONNECTOR_ALERTS,
  TALLY_SNAPSHOT_STATES,
} from './contract-values-by-area/tally';

// Purchase orders and receipts.
export {
  PURCHASE_ORDER_STATES,
  PURCHASE_ORDER_SENT_VIA,
  PURCHASE_ORDER_PRINTED_STATES,
  GOODS_RECEIPT_STATES,
} from './contract-values-by-area/purchasing';

// Leave and time away.
export {
  REINSTATE_REASON_MAX,
  LEAVE_REQUEST_STATES,
  LEAVE_MOVEMENT_KINDS,
  ISO_WEEKDAYS,
  UNAVAILABILITY_KINDS,
} from './contract-values-by-area/leave';

// Attendance.
export {
  ATTENDANCE_EVENT_TYPES,
  ATTENDANCE_SITE_KINDS,
  REGULARISATION_STATES,
  CHECK_IN_REVIEW_DECISIONS,
  ATTENDANCE_DAY_STATUSES,
  ATTENDANCE_DAY_MARKS,
  ATTENDANCE_NOTE_MIN,
  ATTENDANCE_NOTE_MAX,
  CHECK_IN_REVIEW_MAX,
} from './contract-values-by-area/attendance';

// Expense claims.
export {
  EXPENSE_CATEGORIES,
  EXPENSE_CLAIM_STATES,
  EXPENSE_CLAIM_MAX_LINES,
  EXPENSE_APPROVAL_VIEWS,
  EXPENSE_REJECTION_REASON_MIN,
  EXPENSE_REJECTION_REASON_MAX,
} from './contract-values-by-area/expenses';

// Reservations, dispatches and returns.
export {
  RESERVATION_STATES,
  DISPATCH_KINDS,
  DISPATCH_STATES,
  RETURN_KINDS,
  RETURN_STATES,
  RETURN_ANSWERS,
  RETURN_DECISIONS,
  SURPLUS_STATES,
  AVAILABILITY_STATUSES,
} from './contract-values-by-area/dispatch';

// Projects and their steps.
export {
  PROJECT_STATES,
  PROJECT_FLOWS,
  PROJECT_SEGMENTS,
  MILESTONE_STATES,
  DEFAULT_PROJECT_STEPS,
  PROJECT_ORDER_CANCELLED_REASON,
} from './contract-values-by-area/projects';

// Customer loans.
export {
  CUSTOMER_LOAN_STATES,
  ACTIVE_LOAN_STATE_VALUES,
  LOAN_DISPATCH_GATES,
} from './contract-values-by-area/loans';

// Checklists, quality checks and cost lines.
export {
  CHECKLIST_ITEM_KINDS,
  QC_INSPECTION_STATES,
  COST_LINE_KINDS,
  VENDOR_KINDS,
  CHECKLIST_ITEMS_MAX_WEB,
} from './contract-values-by-area/quality-checks';

// QR labels.
export { LABEL_KINDS, LABEL_SHEET_MAX, LABEL_REPRINT_MAX } from './contract-values-by-area/labels';

// Payment terms and outstanding.
export {
  AGEING_KINDS,
  PAYMENTS_DUE_VIEWS,
  PAYMENTS_DUE_SORTS,
  MILESTONE_DUE_RULES,
  MILESTONE_LOAN_GATES,
  PAYMENT_MILESTONE_STATES,
  OPEN_MILESTONE_STATES,
  MILESTONE_STEPS_MAX,
  MILESTONE_DUE_DAYS_MAX,
  MILESTONE_LABEL_MAX,
  MILESTONE_LABEL_MIN,
  MILESTONE_REASON_MAX,
  MONEY_NOTE_MIN,
  MONEY_NOTE_MAX,
} from './contract-values-by-area/payments';

// The help panel.
export { HELP_FEEDBACK_MAX_LENGTH } from './contract-values-by-area/help';

// The notification centre.
export { NOTICES_SHOWN_MAX } from './contract-values-by-area/notices';

// Privacy rights.
export {
  PRIVACY_REQUEST_KINDS,
  PRIVACY_SUBJECT_KINDS,
  PRIVACY_REQUEST_STATES,
  PRIVACY_KEPT_RECORDS,
  PRIVACY_KEPT_REASONS,
  PRIVACY_EXPORT_SECTIONS,
  PRIVACY_ERASED_RECORDS,
  PRIVACY_ITEM_KINDS,
  PRIVACY_WAITING_RECORDS,
} from './contract-values-by-area/privacy';

// Tally's stock figure against ours.
export {
  STOCK_CHECK_TALLY_SOURCES,
  STOCK_CHECK_NOTE_MAX,
  STOCK_CHECK_REASON_MAX,
} from './contract-values-by-area/stock-check';

// Job costs.
export {
  JOB_COST_TYPES,
  JOB_COST_GROUPINGS,
  JOB_COST_SOURCES,
  JOB_COST_PERIOD_MAX_DAYS,
  JOB_COST_SHEET_ENTRIES_MAX,
} from './contract-values-by-area/job-costs';

// DCR certificates.
export {
  DCR_CERTIFICATE_PATTERN,
  DCR_CERTIFICATE_NO_MAX,
  DCR_SERIALS_MAX,
  DCR_PROJECT_REASONS,
} from './contract-values-by-area/dcr';

// Incentives and the monthly salary sheet.
export {
  INCENTIVE_MODES,
  INCENTIVE_RELEASES,
  INCENTIVE_ORDER_METRICS,
  INCENTIVE_ROLE_KEYS,
  INCENTIVE_SLABS_MAX,
  INCENTIVE_SLAB_PCT_MAX,
  INCENTIVE_REASON_MAX,
  SALARY_SHEET_REASON_MIN,
  SALARY_SHEET_REASON_MAX,
} from './contract-values-by-area/incentives';

// Site surveys.
export { SURVEY_FIELDS_WEB, SURVEY_STATES_WEB } from './contract-values-by-area/surveys';

// The report library.
export {
  REPORT_KEYS,
  FUNNEL_GROUPS,
  QUOTE_ORDER_GROUPS,
  JOB_COST_VARIANCE_VIEWS,
  REPORT_GROUPS,
  REPORT_PERIODS,
  PROJECT_CYCLE_KINDS,
  REPORT_PERIOD_DAYS_MAX,
  REPORT_ROWS_MAX,
} from './contract-values-by-area/reports';

// The Inventory home and stock reports.
export {
  INVENTORY_HOME_FIGURES,
  INVENTORY_REPORTS,
  PURCHASE_ORDER_REPORT_VIEWS,
  INVENTORY_EXPORT_ROWS_MAX,
} from './contract-values-by-area/stock-reports';

// Home's day.
export { HOME_LANE_MARKS_MAX, HOME_TEAM_NEXT_MAX } from './contract-values-by-area/home';
