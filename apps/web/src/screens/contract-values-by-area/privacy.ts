import type {
  PrivacyErasedRecord,
  PrivacyExportSection,
  PrivacyItemKind,
  PrivacyKeptReason,
  PrivacyKeptRecord,
  PrivacyRequestKind,
  PrivacyRequestState,
  PrivacySubjectKind,
  PrivacyWaitingRecord,
} from '@shakti/contracts';

// Privacy rights: the contract values browser code reads (see `contract-values.ts`).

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
  'shared_customer',
  'leads',
  'notes',
  'tasks',
  'uploads',
  'chats',
  'calls',
  'enquiry_notes',
  'answers',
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
  'other_people',
  'may_be_others',
  'others_asked',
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

/** What an erasure asks about, record by record, in the order the page shows them. */
export const PRIVACY_ITEM_KINDS = [
  'customer',
  'lead',
  'answers',
  'site',
  'note',
  'task',
  'document',
  'upload',
  'chat',
  'call',
  'enquiry_note',
] as const satisfies readonly PrivacyItemKind[];

/** What an erasure leaves waiting for an order under way. */
export const PRIVACY_WAITING_RECORDS = [
  'customer',
  'sites',
  'quotes',
  'documents',
] as const satisfies readonly PrivacyWaitingRecord[];

/** What an erasure removed, by kind. */
export const PRIVACY_ERASED_RECORDS = [
  'notes',
  'phones',
  'messages',
  'files',
  'people',
  'sites',
  'customers',
  'customer_names',
  'leads',
  'tasks',
  'chats',
  'calls',
  'enquiry_notes',
  'qualifications',
  'sizings',
  'documents',
  'intakes',
  'visit_offers',
  'notices',
] as const satisfies readonly PrivacyErasedRecord[];
