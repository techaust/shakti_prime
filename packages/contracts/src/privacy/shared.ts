import type { PrivacyItemKind } from './items';

/**
 * Whose a row is, on a customer several people share (docs/runs/phase7/fu-erase-own.md, point 1).
 *
 * `PRIVACY_COVERAGE` says what a person's erasure does to a table. This list says how a row of a
 * customer with other people on it shows whose it is, which `app.privacy_shared_records()` decides
 * by: what is shown to be the asker's goes with them, what is shown to be another person's is
 * never touched, and what shows neither is asked, one record at a time. One entry for each table
 * with a customer side in `PRIVACY_COVERAGE`.
 *
 * One rule stands over the list: from when somebody else asked on an enquiry, another person of the
 * customer or one nobody could name, the enquiry, its notes, tasks and sites and an order made from
 * it since are left out of a copy and asked about, whatever else shows whose they are. Who asked is
 * told by one function, `app.lead_asked()`. Of an enquiry that names somebody who stays, only what
 * stands on it since is asked about, never the enquiry; and a note written in the same step as the
 * person's own entry is in their copy.
 *
 * `packages/db/tests/security/privacy-shared.test.ts` holds it against the database's catalogue: a
 * table with no entry fails, and so do a key to a person's record that `links` does not name and a
 * text, list or JSON column that neither `holds` nor `codes` names.
 */

/** How a row shows whose it is. The order of a list is the order they are looked at. */
export const PRIVACY_WHOSE_EVIDENCE = [
  /** A key to the person's own record. */
  'person',
  /** The person's phone number, when no other person has the same one. */
  'phone',
  /** The chat it came by, which goes by its number. */
  'chat',
  /** It was on a customer that person alone was on, before the customers were joined. */
  'join',
  /** It was saved in one step with that person, by the form or the file that made the customer. */
  'step',
  /** The enquiry it belongs to, when that is shown to be theirs. */
  'lead',
  /** The order, project, quote, visit, paper or message it is a part of. */
  'record',
  /** The name or number written in it. */
  'words',
] as const;
export type PrivacyWhoseEvidence = (typeof PRIVACY_WHOSE_EVIDENCE)[number];

/** What becomes of a row of the shared customer that shows nobody's name. */
export type PrivacyUnclear =
  /** Asked, one line each: the person who handles the request chooses Erase or Keep. */
  | { readonly asked: PrivacyItemKind }
  /** Goes or stays with the row it is a part of, of this table. */
  | { readonly follows: string }
  /** Kept with the customer for the reason the answer gives (`PRIVACY_COVERAGE`), so not asked. */
  | { readonly kept: string }
  /** Every row shows whose it is, or the table's own rule removes it. */
  | { readonly none: string };

export interface PrivacySharedEntry {
  readonly table: string;
  /** In the order they are looked at; empty when nothing shows whose a row is. */
  readonly shownBy: readonly PrivacyWhoseEvidence[];
  readonly unclear: PrivacyUnclear;
  /**
   * The columns that lead to a person, a customer or one of their records: every foreign key to
   * one, and those that hold such an id with no key (`json: true` for an id inside a column).
   */
  readonly links: readonly string[];
  /** The text, list, JSON and place columns that can hold something of one person. */
  readonly holds: readonly string[];
  /** The other text, list and JSON columns: codes, ids, numbers of papers and the staff's words about their own work. */
  readonly codes?: readonly string[];
}

const PROJECT = { kept: 'kept with the project, for the reason the answer gives' } as const;
const ORDER = { kept: 'kept with the order, for the tax records' } as const;
const LEDGER = { kept: 'an entry of the accounts, with no words about a person' } as const;
const RULE = { none: 'removed by the rule of its own table' } as const;

export const PRIVACY_SHARED: readonly PrivacySharedEntry[] = [
  {
    table: 'account_contacts',
    shownBy: ['person'],
    unclear: { none: 'every row names its person' },
    links: ['account_id', 'contact_id'],
    holds: [],
  },
  {
    table: 'account_entities',
    shownBy: [],
    unclear: { kept: 'which companies deal with the customer, for its other people too' },
    links: ['account_id'],
    holds: [],
  },
  {
    // The customer is often called by the name of the person who first asked. A joined customer that
    // was the asker's alone loses its name; one that others share is asked about when it bears it.
    table: 'accounts',
    shownBy: ['join'],
    unclear: { asked: 'customer' },
    links: [],
    holds: ['name', 'gstin'],
    codes: ['billing_state_code'],
  },
  {
    table: 'activities',
    shownBy: ['join', 'lead'],
    unclear: { asked: 'note' },
    links: ['account_id', 'opportunity_id'],
    holds: ['body'],
    codes: ['payload_json'],
  },
  {
    table: 'agent_actions',
    shownBy: ['lead', 'chat'],
    unclear: { follows: 'opportunities' },
    links: [],
    holds: ['input_json', 'decided_input_json'],
    codes: ['agent', 'action_type', 'refusal_reason'],
  },
  {
    table: 'agent_run_traces',
    shownBy: ['lead', 'chat'],
    unclear: RULE,
    links: ['thread_id'],
    holds: ['calls_json'],
    codes: ['agent'],
  },
  {
    table: 'audit_logs',
    shownBy: ['record', 'words'],
    unclear: { kept: 'the trail of who did what, with the details of what was erased blanked' },
    links: [],
    holds: ['input_json', 'before_json', 'after_json'],
    codes: ['command', 'aggregate_type', 'aggregate_id', 'error_code', 'device', 'request_id'],
  },
  {
    // Times and outcomes; the words of a call are its recording, transcript and Co-pilot notes.
    table: 'calls',
    shownBy: ['phone', 'lead'],
    unclear: { follows: 'provider_calls' },
    links: ['opportunity_id'],
    holds: [],
  },
  {
    table: 'cmc_register',
    shownBy: ['record'],
    unclear: PROJECT,
    links: ['project_id'],
    holds: [],
  },
  {
    table: 'commission_accruals',
    shownBy: ['record'],
    unclear: LEDGER,
    links: ['partner_id', 'opportunity_id', 'sales_order_id'],
    holds: [],
  },
  {
    table: 'commission_rules',
    shownBy: [],
    unclear: LEDGER,
    links: ['partner_id'],
    holds: [],
    codes: ['trigger'],
  },
  {
    table: 'consents',
    shownBy: ['person'],
    unclear: { none: 'every row names its person' },
    links: ['contact_id', 'evidence_file_id'],
    holds: [],
    codes: ['text_version'],
  },
  {
    table: 'contact_phones',
    shownBy: ['person'],
    unclear: { none: 'every row names its person' },
    links: ['contact_id'],
    holds: ['e164', 'e164_reversed'],
  },
  {
    table: 'contacts',
    shownBy: ['person'],
    unclear: { none: 'the person themselves' },
    links: [],
    holds: ['name', 'name_key', 'email'],
  },
  {
    table: 'copilot_notes',
    shownBy: ['phone', 'lead'],
    unclear: { follows: 'provider_calls' },
    links: ['opportunity_id', 'provider_call_id', 'agent_action_id'],
    holds: ['body', 'fields_json'],
  },
  {
    table: 'customer_loans',
    shownBy: ['join', 'record'],
    unclear: ORDER,
    links: ['account_id', 'sales_order_id'],
    holds: [],
    codes: ['lender_name', 'reference', 'rejected_reason', 'gates_json', 'gates_waived_reason'],
  },
  {
    table: 'customer_sites',
    shownBy: ['join', 'step'],
    unclear: { asked: 'site' },
    links: ['account_id'],
    holds: ['address', 'village', 'village_key', 'tehsil', 'pin', 'lat', 'lng', 'technical_json'],
    codes: ['district', 'state_code', 'field_changed_at'],
  },
  {
    table: 'dealer_outstanding',
    shownBy: [],
    unclear: LEDGER,
    links: ['account_id'],
    holds: [],
    codes: ['oldest_unpaid_invoice_no'],
  },
  { table: 'dealer_terms', shownBy: [], unclear: LEDGER, links: ['account_id'], holds: [] },
  {
    table: 'delivery_challans',
    shownBy: ['record'],
    unclear: ORDER,
    links: ['dispatch_id', 'pdf_file_id', 'cancelled_pdf_file_id'],
    holds: [],
    codes: ['challan_no', 'fy'],
  },
  {
    table: 'discom_packs',
    shownBy: ['record'],
    unclear: PROJECT,
    links: ['project_id', 'file_id'],
    holds: [],
  },
  {
    table: 'dispatches',
    shownBy: ['record'],
    unclear: ORDER,
    links: ['sales_order_id', 'arrival_photo_file_id'],
    // The driver's, who is no person of the customer (PRIVACY_COVERAGE, third parties).
    holds: ['driver_name', 'driver_phone'],
    codes: ['dispatch_no', 'vehicle_no', 'cancel_reason', 'eway_alert_stage'],
  },
  {
    table: 'document_intakes',
    shownBy: ['chat'],
    unclear: { follows: 'whatsapp_threads' },
    links: [
      'account_id',
      'project_id',
      'thread_id',
      'message_id',
      'request_id',
      'document_id',
      'masked_file_id',
      'source_file_id',
    ],
    holds: [],
    codes: ['reject_reason'],
  },
  {
    table: 'document_requests',
    shownBy: ['record'],
    unclear: PROJECT,
    links: ['account_id', 'project_id', 'thread_id', 'message_id'],
    holds: [],
    codes: ['step_key', 'requirement_keys'],
  },
  {
    // A paper of a project stays with it, whoever's it is; one of the customer's is asked about.
    table: 'documents',
    shownBy: ['chat', 'join'],
    unclear: { asked: 'document' },
    links: ['account_id', 'project_id', 'file_id'],
    holds: ['unfiled_reason'],
  },
  {
    table: 'eway_bills',
    shownBy: ['record'],
    unclear: ORDER,
    links: ['dispatch_id'],
    holds: [],
    codes: ['ewb_no', 'vehicle_no', 'linked_ref'],
  },
  {
    // By its purpose (PRIVACY_SHARED_FILES); an upload never filed is asked about.
    table: 'files',
    shownBy: ['chat', 'join'],
    unclear: { asked: 'upload' },
    links: ['account_id'],
    holds: ['name', 'captured_at', 'captured_lat', 'captured_lng', 'captured_accuracy_m'],
    codes: ['bucket', 'key', 'content_type', 'sha256', 'scan_result'],
  },
  {
    table: 'idempotency_keys',
    shownBy: [],
    unclear: RULE,
    links: [],
    holds: ['response_json'],
    codes: ['key', 'command', 'input_hash'],
  },
  {
    table: 'identity_documents',
    shownBy: ['record'],
    unclear: { follows: 'documents' },
    links: ['account_id', 'document_id', 'masked_file_id'],
    holds: ['last4'],
  },
  {
    table: 'import_rows',
    shownBy: ['lead', 'join', 'words'],
    unclear: RULE,
    links: ['created_id'],
    holds: ['raw_json', 'normalised_json', 'dedupe_json'],
    codes: ['errors_json', 'undo_json'],
  },
  {
    table: 'inbox_items',
    shownBy: ['join', 'lead'],
    unclear: { asked: 'enquiry_note' },
    links: ['subject_id', 'agent_action_id'],
    holds: ['note'],
  },
  {
    table: 'incentive_accruals',
    shownBy: ['record'],
    unclear: LEDGER,
    links: ['partner_id', 'sales_order_id'],
    holds: [],
    codes: ['reason'],
  },
  {
    table: 'job_budgets',
    shownBy: ['record'],
    unclear: ORDER,
    links: ['sales_order_id'],
    holds: [],
  },
  {
    table: 'job_cost_entries',
    shownBy: ['record'],
    unclear: ORDER,
    links: ['so_id', 'project_id'],
    holds: [],
    codes: ['ref_type'],
  },
  {
    table: 'lead_qualifications',
    // With its enquiry; on one of somebody who stays, what was answered since is asked about alone.
    shownBy: ['lead'],
    unclear: { asked: 'answers' },
    links: ['opportunity_id'],
    holds: ['discom_consumer_no', 'monthly_bill_rupees'],
  },
  {
    table: 'notifications',
    shownBy: ['lead', 'chat', 'record'],
    unclear: { follows: 'opportunities' },
    links: ['subject_id'],
    holds: [],
    codes: ['payload_json', 'dedupe_key', 'channel_sent_json'],
  },
  {
    // By the person it names. One that names nobody goes by the join or the step that brought it,
    // unless a chat or a call of someone else is on it; and either is asked about when somebody
    // else asked again on it.
    table: 'opportunities',
    shownBy: ['person', 'join', 'step'],
    unclear: { asked: 'lead' },
    links: ['account_id', 'site_id', 'contact_id', 'referral_partner_id'],
    holds: ['campaign_json'],
    codes: ['score_reasons_json'],
  },
  {
    table: 'outbox_events',
    shownBy: [],
    unclear: RULE,
    links: [],
    holds: [],
    codes: ['type', 'aggregate_type', 'aggregate_id', 'payload_json', 'last_error'],
  },
  {
    table: 'payment_milestones',
    shownBy: ['record'],
    unclear: ORDER,
    links: ['sales_order_id'],
    holds: [],
    codes: ['key', 'label', 'waive_reason'],
  },
  {
    table: 'payment_reminders',
    shownBy: ['record'],
    unclear: ORDER,
    links: ['account_id', 'sales_order_id', 'thread_id', 'message_id'],
    holds: [],
  },
  {
    table: 'payments',
    shownBy: ['record'],
    unclear: ORDER,
    links: ['account_id', 'sales_order_id'],
    holds: [],
  },
  {
    table: 'privacy_requests',
    shownBy: ['person', 'lead'],
    unclear: { kept: 'the record of what a person asked and was told' },
    links: ['contact_id', 'opportunity_id', 'export_file_id', 'export_requested_file_id'],
    holds: ['details', 'answer', 'refused_reason'],
    codes: ['export_counts', 'erasure_json'],
  },
  {
    table: 'proformas',
    shownBy: ['record'],
    unclear: ORDER,
    links: ['sales_order_id', 'pdf_file_id'],
    holds: [],
    codes: ['proforma_no', 'fy', 'place_of_supply_state', 'cancel_reason'],
  },
  {
    table: 'project_cost_lines',
    shownBy: ['record'],
    unclear: PROJECT,
    links: ['project_id'],
    holds: [],
    codes: ['note'],
  },
  {
    table: 'project_handovers',
    shownBy: ['record'],
    unclear: PROJECT,
    links: ['project_id', 'kit_file_id'],
    holds: [],
  },
  {
    table: 'project_signatures',
    shownBy: ['record', 'words'],
    unclear: PROJECT,
    links: ['project_id', 'file_id'],
    holds: ['signer_name'],
  },
  {
    table: 'projects',
    shownBy: ['join', 'record'],
    unclear: PROJECT,
    links: ['account_id', 'site_id', 'sales_order_id'],
    holds: [],
    codes: ['project_no', 'fy', 'hold_reason', 'cancel_reason'],
  },
  {
    // The recording, the transcript and the provider's number of the call.
    table: 'provider_calls',
    shownBy: ['phone', 'lead'],
    unclear: { asked: 'call' },
    links: [
      'opportunity_id',
      'contact_phone_id',
      'call_id',
      'recording_file_id',
      'transcript_file_id',
    ],
    holds: ['provider_call_sid'],
    codes: ['transcript_requested_at', 'transcript_failed_at', 'transcript_failure'],
  },
  {
    table: 'qc_inspections',
    shownBy: ['record'],
    unclear: PROJECT,
    links: ['project_id'],
    holds: [],
    codes: ['answers_json', 'reject_reason'],
  },
  {
    table: 'quote_versions',
    shownBy: ['record'],
    unclear: { follows: 'quotes' },
    links: ['quote_id'],
    holds: [],
    codes: ['snapshot_json'],
  },
  {
    // The printed and signed copies carry the customer's name: they go with the enquiry.
    table: 'quotes',
    shownBy: ['lead'],
    unclear: { follows: 'opportunities' },
    links: [
      'account_id',
      'opportunity_id',
      'site_id',
      'sizing_id',
      'pdf_file_id',
      'signed_file_id',
      'supersedes_id',
      'withdrawn_for_id',
    ],
    holds: [],
    codes: ['quote_no', 'fy', 'place_of_supply_state', 'withdrawn_reason', 'message_stopped_for'],
  },
  {
    table: 'reconciliation_links',
    shownBy: ['record'],
    unclear: ORDER,
    links: ['sales_order_id'],
    holds: [],
  },
  {
    table: 'referral_partners',
    shownBy: [],
    unclear: { kept: 'the customer is the partner, for its other people too' },
    links: ['account_id'],
    holds: [],
    codes: ['code'],
  },
  {
    table: 'sales_orders',
    shownBy: ['join', 'lead'],
    unclear: ORDER,
    links: ['account_id', 'opportunity_id', 'quote_id', 'site_id'],
    holds: [],
    codes: [
      'so_no',
      'fy',
      'place_of_supply_state',
      'credit_hold_reason',
      'credit_hold_json',
      'credit_release_reason',
      'cancel_reason',
      'payment_plan_failure',
    ],
  },
  {
    table: 'schedule_slots',
    shownBy: ['record'],
    unclear: PROJECT,
    links: ['project_id'],
    holds: [],
    codes: ['done_note', 'cancel_reason', 'override_reason'],
  },
  {
    table: 'serials',
    shownBy: ['join'],
    unclear: { kept: 'a product the customer holds, kept with the stock records' },
    links: ['account_id', 'site_id'],
    holds: [],
    codes: ['serial_no', 'dcr_certificate_no'],
  },
  {
    table: 'sizings',
    shownBy: ['lead'],
    unclear: { follows: 'lead_qualifications' },
    links: ['opportunity_id', 'site_id'],
    holds: ['inputs_json'],
    codes: ['result_json', 'reasons_json', 'engine_version'],
  },
  {
    table: 'subsidy_applications',
    shownBy: ['record'],
    unclear: PROJECT,
    links: ['project_id'],
    holds: ['consumer_no', 'portal_application_no'],
    codes: ['discom', 'cancel_reason'],
  },
  {
    table: 'subsidy_gate_events',
    shownBy: ['record'],
    unclear: PROJECT,
    links: ['project_id'],
    holds: [],
    codes: ['reason'],
  },
  {
    table: 'subsidy_gates',
    shownBy: ['record'],
    unclear: PROJECT,
    links: ['project_id'],
    holds: [],
    codes: ['rejection_reason'],
  },
  {
    table: 'survey_photos',
    shownBy: ['record'],
    unclear: PROJECT,
    links: ['project_id', 'file_id'],
    holds: [],
    codes: ['requirement_code'],
  },
  {
    table: 'surveys',
    shownBy: ['record'],
    unclear: PROJECT,
    links: ['project_id'],
    holds: ['answers_json'],
    codes: ['field_changed_at'],
  },
  {
    // By the customer's GSTIN; the accountant's books in Tally, read only here.
    table: 'tally_ledgers',
    shownBy: ['words'],
    unclear: { kept: 'the accountant’s books in Tally' },
    links: [],
    holds: ['name', 'gstin'],
    codes: ['tally_company', 'guid', 'parent'],
  },
  {
    table: 'tally_vouchers',
    shownBy: ['record'],
    unclear: { kept: 'the accountant’s books in Tally' },
    links: [],
    holds: ['party_name', 'party_gstin', 'payload_json'],
    codes: ['tally_company', 'guid', 'type_name', 'voucher_no', 'buyer_order_no'],
  },
  {
    table: 'tasks',
    shownBy: ['join', 'lead'],
    unclear: { asked: 'task' },
    links: ['account_id', 'opportunity_id'],
    holds: ['title'],
    codes: ['routed_reason'],
  },
  {
    table: 'visit_offers',
    shownBy: ['chat'],
    unclear: { follows: 'whatsapp_threads' },
    links: ['thread_id', 'project_id', 'slot_id', 'action_id', 'thanks_action_id'],
    holds: [],
  },
  {
    table: 'voice_commands',
    shownBy: ['lead'],
    unclear: RULE,
    links: [],
    holds: ['input_json'],
  },
  {
    table: 'warranty_claims',
    shownBy: ['join'],
    unclear: { kept: 'kept for the warranty' },
    links: ['account_id', 'site_id', 'serial_id', 'replacement_serial_id', 'supplier_serial_id'],
    holds: ['reported_fault'],
    codes: ['claim_no', 'supplier_rma_ref', 'rejected_reason'],
  },
  {
    table: 'webhook_inbox',
    shownBy: [],
    unclear: RULE,
    links: [],
    holds: ['payload_json'],
    codes: ['provider_event_id', 'payload_sha256', 'error_code'],
  },
  {
    table: 'whatsapp_messages',
    shownBy: ['chat'],
    unclear: { follows: 'whatsapp_threads' },
    links: ['thread_id', 'file_id', 'drafted_by_agent_action_id'],
    holds: ['body_masked', 'button_payload', 'template_params', 'media_summary'],
    codes: ['provider_message_id', 'template_name'],
  },
  {
    // A family's one phone has one chat, which may hold the words of either: asked about.
    table: 'whatsapp_threads',
    shownBy: ['phone', 'join'],
    unclear: { asked: 'chat' },
    links: ['account_id', 'contact_phone_id', 'opportunity_id'],
    holds: ['wa_id'],
  },
];

/** The table whose rows a file of each customer-side purpose goes with. */
export const PRIVACY_SHARED_FILES: Readonly<Record<string, string>> = {
  survey_photo: 'survey_photos',
  qc_photo: 'qc_inspections',
  signature: 'project_signatures',
  // Filed with its paper; one never filed is a row of `files` itself.
  customer_document: 'documents',
  import: 'import_rows',
  quote_pdf: 'quotes',
  signed_quote: 'quotes',
  consent_evidence: 'consents',
  call_recording: 'provider_calls',
  call_transcript: 'provider_calls',
  whatsapp_media: 'whatsapp_messages',
  proforma_pdf: 'proformas',
  privacy_export: 'privacy_requests',
  arrival_photo: 'dispatches',
  package_label_sheet: 'dispatches',
  challan_pdf: 'delivery_challans',
  handover_kit_pdf: 'project_handovers',
  discom_pack_pdf: 'discom_packs',
};
