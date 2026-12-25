import type { FilePurpose } from '../api/files';
import type {
  PrivacyErasedRecord,
  PrivacyExportSection,
  PrivacyKeptReason,
  PrivacyKeptRecord,
} from './index';

/**
 * DP1b: the register of every table that may hold a person's data, and of every file purpose
 * (docs/runs/phase7/dp1b-privacy-coverage.md, points 1 to 5). For each table it records whom the
 * rows are about, what a person's erasure does to them and which part of the person's copy lists
 * them. The guard (`packages/db/tests/security/privacy-coverage.test.ts`) fails on any table or
 * file purpose of the database that has no entry here, and on a column that refers to a person or
 * holds a person's data in a table whose entry does not account for it. The coverage test
 * (`packages/domain/tests/commands/privacy-coverage.test.ts`) proves each entry on a fixture row.
 *
 * The sides a table holds data about:
 * - `customer`: a lead, a customer or a customer's person (the `lead` and `contact` subjects);
 * - `staff`: someone on the staff (the `employee` subject);
 * - `thirdParty`: a person no subject kind names (a supplier's people, a driver); kept with the
 *   record they belong to, with no erasure or copy path (a request from one is answered by hand).
 * A table with no side holds no person's data, and says what it holds.
 */

/** Why a part of the copy leaves a table's rows out. */
export const PRIVACY_LEFT_OUT_REASONS = [
  // Costs, margins and supplier rates never reach a copy.
  'cost_data',
  // A note the staff or an assistant wrote for the work, not the person's own words.
  'internal_note',
  // A mirror of the accountant's books in Tally, rewritten from Tally's snapshot.
  'tally_mirror',
  // Ids, codes and states with no personal value of their own.
  'no_personal_value',
  // The person's own words, which an erasure takes and the copy does not hold: whether it must is
  // with the owner (docs/runs/phase7/fu-erase-assistants.md, the lead's answer of 25-12-2026).
  'own_words_undecided',
  // A second writing of what other tables hold, words and all, gone within days.
  'short_lived_repeat',
  // Sign-in secrets, devices and settings, never written to a file.
  'sign_in',
  // A record of the company's work the person took part in, not a record about them.
  'work_record',
] as const;
export type PrivacyLeftOutReason = (typeof PRIVACY_LEFT_OUT_REASONS)[number];

/**
 * The rules that remove a table's rows on their own, each named by the trigger on
 * `app.lead_anonymise_scope` or the function that runs it. The guard checks each exists. A rule
 * with `empties` blanks only those columns at its period and leaves the row longer (or for
 * good), so a person's column beside them is not covered by the rule (review 9).
 */
export const PRIVACY_OWN_RULES = {
  // AU1: the agent traces of a subject named in the anonymisation scope are dropped.
  agent_traces_scope: { trigger: 'lead_anonymise_scope_drop_traces' },
  // VC1: the spoken requests naming an erased lead are dropped.
  voice_commands_scope: { trigger: 'lead_anonymise_scope_drop_voice_commands' },
  // F4: an attendance selfie is removed after `attendance.selfieDays`.
  attendance_selfie_sweep: { function: 'drop_attendance_selfie' },
  // A dispatch's package labels are removed `retention.packageLabelDays` after they were printed.
  package_label_sweep: { function: 'package_labels_gone' },
  // Ask Shakti's conversations are removed after their period.
  ask_purge: { function: 'purge_ask_conversations' },
  // The webhook payloads are blanked once processed and past their period
  // (`webhookPayloadDays`); the row, its ids and times, goes later (`webhookRowDays`).
  webhook_purge: { function: 'webhook_purge', empties: ['payload_json'] },
  // The outbox's delivered events are removed after their period.
  outbox_purge: { function: 'purge_outbox_events' },
  // The stored answers of repeated requests are removed once they expire.
  idempotency_purge: { function: 'purge_idempotency_keys' },
  // An import's rows are blanked and its file removed after their period.
  import_purge: { function: 'purge_import_rows', empties: ['raw_json', 'normalised_json'] },
  // A person's copy can be opened for a while, then is removed.
  privacy_export_expiry: { function: 'expire_privacy_exports' },
} as const;
export type PrivacyOwnRule = keyof typeof PRIVACY_OWN_RULES;

/** Which part of the copy lists the rows, or why the copy leaves them out. */
export type PrivacyCopy =
  { readonly part: PrivacyExportSection } | { readonly leftOut: PrivacyLeftOutReason };

/** Emptied columns: a column name, or `column.key` for a key removed from a JSON column. */
export type PrivacyErase = 'rows' | readonly string[];

/** What a person's erasure does to the rows about them. */
export type PrivacyFate =
  | {
      /** Deleted (`rows`), or the named columns emptied; counted under `record` when it names one. */
      readonly fate: 'erased';
      readonly erase: PrivacyErase;
      readonly record: PrivacyErasedRecord | null;
      /**
       * With `erase: 'rows'`: the erasure's SQL deletes every row about the person, not only some
       * (its notes, the offers not chosen), so every column goes with them. Set only where the SQL
       * was read and does so; otherwise a person's column is named under `keeps` or `checked`
       * (review 9).
       */
      readonly allRows?: true;
    }
  | {
      /** Kept with its personal values blanked (none left, for a row of ids and codes). */
      readonly fate: 'anonymised';
      readonly columns: readonly string[];
    }
  | {
      /**
       * Kept and named in the answer under `record`, with `reason`. `erasedWhole`: what the
       * erasure does to the rows of a customer it erases whole (nothing, if absent).
       */
      readonly fate: 'kept';
      readonly record: PrivacyKeptRecord;
      readonly reason: PrivacyKeptReason;
      /**
       * The reason for the rows of a project under no subsidy scheme, when `reason` holds only
       * under one (`government_records`; review 6).
       */
      readonly withoutScheme?: PrivacyKeptReason;
      readonly erasedWhole?: PrivacyErase;
    }
  | {
      /** Removed by a rule the table already has. */
      readonly fate: 'ownRule';
      readonly rule: PrivacyOwnRule;
    }
  | {
      /** `files`: each file follows its purpose's entry in `PRIVACY_FILE_COVERAGE`. */
      readonly fate: 'byPurpose';
    };

export type PrivacySideCoverage = PrivacyFate & {
  readonly copy: PrivacyCopy;
  /** Which rows, or why, where the fate alone does not say. */
  readonly note?: string;
};

export interface PrivacyCoverageEntry {
  /** A `public` table by its name; a table of another schema as `schema.table`. */
  readonly table: string;
  readonly customer?: PrivacySideCoverage;
  readonly staff?: PrivacySideCoverage;
  readonly thirdParty?: { readonly reason: PrivacyKeptReason; readonly note: string };
  /** Columns that look like a person's data or refer to a person but hold none, each with why. */
  readonly checked?: Readonly<Record<string, string>>;
  /**
   * Columns of a person's data that stay with the row, each with why: no side's fate empties
   * them, or the fate deletes only some rows about the person, or a file's purpose decides
   * (reviews 2 and 9: a person's column on a table with a side is named, in a fate or here).
   */
  readonly keeps?: Readonly<Record<string, string>>;
  /** For a table with no side: what it holds. */
  readonly holds?: string;
}

export interface PrivacyFileCoverageEntry {
  readonly purpose: FilePurpose;
  readonly customer?: PrivacySideCoverage;
  readonly staff?: PrivacySideCoverage;
  readonly holds?: string;
}

const part = (p: PrivacyExportSection): PrivacyCopy => ({ part: p });
const out = (reason: PrivacyLeftOutReason): PrivacyCopy => ({ leftOut: reason });

function kept(
  record: PrivacyKeptRecord,
  reason: PrivacyKeptReason,
  copy: PrivacyCopy,
  extra: { erasedWhole?: PrivacyErase; withoutScheme?: PrivacyKeptReason; note?: string } = {},
): PrivacySideCoverage {
  return { fate: 'kept', record, reason, copy, ...extra };
}

/** Kept for the subsidy scheme when the project has one, otherwise with the project. */
const BY_SCHEME = { withoutScheme: 'tax_records' } as const;

/** A person no subject kind names, kept with the record that names them. */
function thirdParty(
  reason: PrivacyKeptReason,
  note: string,
): NonNullable<PrivacyCoverageEntry['thirdParty']> {
  return { reason, note };
}

function erased(
  record: PrivacyErasedRecord | null,
  erase: PrivacyErase,
  copy: PrivacyCopy,
  note?: string,
): PrivacySideCoverage {
  return { fate: 'erased', erase, record, copy, ...(note === undefined ? {} : { note }) };
}

function anonymised(
  columns: readonly string[],
  copy: PrivacyCopy,
  note?: string,
): PrivacySideCoverage {
  return { fate: 'anonymised', columns, copy, ...(note === undefined ? {} : { note }) };
}

/** Every row about the person is deleted (`allRows`); the SQL was read for it. */
function erasedAll(
  record: PrivacyErasedRecord | null,
  copy: PrivacyCopy,
  note?: string,
): PrivacySideCoverage {
  const side = { fate: 'erased', erase: 'rows', record, copy, allRows: true } as const;
  return note === undefined ? side : { ...side, note };
}

function ownRule(rule: PrivacyOwnRule, copy: PrivacyCopy, note?: string): PrivacySideCoverage {
  return { fate: 'ownRule', rule, copy, ...(note === undefined ? {} : { note }) };
}

/** Someone on the staff keeps their staff record (DP1's assumption 8). */
const staffRecord = (copy: PrivacyCopy = out('sign_in'), note?: string): PrivacySideCoverage =>
  kept('staff_record', 'staff_records', copy, note === undefined ? {} : { note });

/**
 * Where and when a field photo was taken: only a site, inspection, arrival or signature photo has
 * one (`files_captured_check`), and each of those purposes is kept with its record.
 */
const FIELD_PHOTO =
  'where and when a site, inspection, arrival or signature photo was taken, kept with its record';

/** WhatsApp's id of a message is base64 that anyone can read a customer's number from. */
const WHATSAPP_ID =
  'WhatsApp’s id of a message, which holds the number: a digest of itself once its chat is erased';

/** A company's own setting or reference list. */
const SETTING = 'a company setting or reference list, about no person';
/** A product, stock or supplier record. */
const STOCK = 'products, stock and suppliers, about no person';

/**
 * The register, one entry per table in name order: every table of `public` (partitions follow
 * their parent) and the scratch tables of `app`.
 */
export const PRIVACY_COVERAGE: readonly PrivacyCoverageEntry[] = [
  {
    table: 'account_contacts',
    customer: kept('customer', 'tax_records', out('no_personal_value'), {
      note: 'the link of a person to a kept customer; a person who leaves the customer loses it',
    }),
  },
  {
    table: 'account_entities',
    customer: kept('customer', 'tax_records', out('no_personal_value')),
  },
  {
    table: 'accounts',
    customer: kept('customer', 'tax_records', part('customers'), {
      erasedWhole: ['name', 'gstin'],
    }),
  },
  {
    table: 'activities',
    customer: erased('notes', 'rows', part('timeline'), 'the notes about the customer'),
    keeps: {
      body: 'a note on a customer the person shares with others, kept with that customer; only a note has text, and every note of a customer erased for the person is erased',
    },
    checked: {
      payload_json:
        'ids, codes and counts only; the timeline refuses a name, a number or free text',
    },
  },
  {
    table: 'agent_actions',
    customer: erased(
      'assistant_drafts',
      [
        'input_json.body',
        'input_json.facts',
        'input_json.note',
        'input_json.title',
        'decided_input_json.body',
        'decided_input_json.facts',
        'decided_input_json.note',
        'decided_input_json.title',
      ],
      out('internal_note'),
      'what an assistant wrote about their leads and in their chats (`ASSISTANT_WORDS`)',
    ),
  },
  { table: 'agent_configs', holds: SETTING },
  { table: 'agent_evals', holds: 'the scores of the assistants on their test sets' },
  {
    table: 'agent_run_traces',
    customer: ownRule('agent_traces_scope', out('internal_note')),
  },
  {
    table: 'agent_runs',
    holds: 'what each assistant run cost and how it ended, by id',
    checked: { thread_id: 'a chat’s id, with no personal value of its own' },
  },
  {
    table: 'ask_conversations',
    staff: ownRule(
      'ask_purge',
      out('work_record'),
      'a question naming a customer goes with the conversation',
    ),
  },
  { table: 'ask_messages', staff: ownRule('ask_purge', out('work_record')) },
  {
    table: 'attendance_event_reviews',
    staff: kept('attendance', 'staff_records', part('attendance'), {
      note: "the reviewer's note is left out of the copy",
    }),
  },
  {
    table: 'attendance_events',
    keeps: {
      lat: 'where the check-in was made, kept with the attendance record',
      lng: 'where the check-in was made, kept with the attendance record',
    },
    staff: kept('attendance', 'staff_records', part('attendance')),
    checked: {
      customer_site_id:
        "the customer's site where the check-in was made; the site's record is the customer's",
    },
  },
  {
    table: 'attendance_sites',
    holds: "a company's own work sites",
    checked: {
      name: 'the work site’s name',
      lat: 'the work site’s place',
      lng: 'the work site’s place',
    },
  },
  {
    table: 'audit_logs',
    customer: anonymised(['input_json', 'before_json', 'after_json'], out('no_personal_value')),
  },
  {
    table: 'auth_accounts',
    staff: staffRecord(),
    checked: { account_id: 'the sign-in provider’s own id for the person, not a customer' },
  },
  {
    table: 'auth_verifications',
    staff: staffRecord(out('sign_in'), 'a sign-in link’s address and secret, short-lived'),
  },
  { table: 'bins', holds: STOCK },
  { table: 'call_dispositions', holds: SETTING },
  {
    table: 'caller_profiles',
    staff: staffRecord(out('work_record')),
  },
  {
    table: 'calls',
    customer: anonymised(
      [],
      part('calls'),
      'ids, times and outcomes, kept with the anonymised lead',
    ),
  },
  { table: 'checklists', holds: SETTING },
  {
    // AG3: a company's morning briefing, by no person's id; removed by its own purge after
    // `retention.chiefBriefingDays`.
    table: 'chief_briefings',
    holds: 'a company’s morning briefing to its Executives and General Managers: counts by check',
    keeps: {
      narrative:
        'may name staff whose work it counts, never a customer; about no subject by reference, and removed after its period',
    },
  },
  {
    // J11: a kept project's maintenance contract terms, named in the answer with its handover.
    table: 'cmc_register',
    customer: kept('handover', 'handover_proof', part('handover'), {
      note: 'the maintenance contract terms of the project handed over',
    }),
  },
  {
    table: 'commission_accruals',
    customer: kept('commissions', 'pay_records', out('cost_data'), {
      note: 'a referral partner’s commission',
    }),
  },
  {
    table: 'commission_rules',
    customer: kept('commissions', 'pay_records', out('cost_data'), {
      note: 'a referral partner’s commission terms',
    }),
  },
  { table: 'composite_supply_rules', holds: SETTING },
  { table: 'consents', customer: kept('consents', 'consent_proof', part('consents')) },
  {
    table: 'contact_phones',
    customer: erasedAll('phones', part('phones'), 'every phone of every person erased'),
  },
  { table: 'contacts', customer: erased('people', ['name', 'email'], part('people')) },
  {
    table: 'copilot_notes',
    customer: erased(
      null,
      'rows',
      out('internal_note'),
      'the Caller Co-pilot’s notes on an erased lead',
    ),
    keeps: {
      body: 'the Co-pilot’s note on a lead the erasure keeps (a customer the person shares with others), kept with that lead',
    },
  },
  {
    table: 'crew_members',
    staff: staffRecord(out('work_record')),
  },
  {
    table: 'crews',
    staff: staffRecord(out('work_record'), 'a crew the person leads'),
    checked: { name: 'the crew’s name' },
  },
  {
    table: 'customer_loans',
    checked: { lender_name: 'the lending bank’s or company’s name, not a person' },
    customer: kept('loans', 'payments', part('loans')),
  },
  { table: 'customer_merges', holds: 'the ids of two customer records merged into one' },
  {
    table: 'customer_sites',
    customer: kept('sites', 'tax_records', part('sites'), {
      erasedWhole: ['address', 'village', 'pin', 'lat', 'lng', 'technical_json'],
      note: 'a site no kept order, project or warranty claim names is erased',
    }),
  },
  { table: 'dealer_outstanding', customer: kept('credit', 'payments', out('cost_data')) },
  { table: 'dealer_terms', customer: kept('credit', 'payments', out('cost_data')) },
  { table: 'delivery_challans', customer: kept('dispatches', 'tax_records', part('dispatches')) },
  { table: 'discom_packs', customer: kept('subsidy', 'government_records', part('subsidy')) },
  { table: 'dispatch_costs', holds: 'the value of a dispatch’s goods (cost data)' },
  { table: 'dispatch_lines', holds: 'the items and quantities of a dispatch' },
  { table: 'dispatch_packages', holds: 'the packages of a dispatch' },
  { table: 'dispatch_picks', holds: 'the stock picked for a dispatch' },
  { table: 'dispatch_serials', holds: 'the serial numbers of a dispatch' },
  {
    table: 'dispatches',
    keeps: {
      driver_name: 'the driver’s, a third party kept with the dispatch (point 8)',
      driver_phone: 'the driver’s, a third party kept with the dispatch (point 8)',
    },
    customer: kept('dispatches', 'tax_records', part('dispatches')),
    thirdParty: thirdParty(
      'tax_records',
      'the driver’s name and phone, kept with the dispatch and never in a copy',
    ),
  },
  {
    table: 'document_intakes',
    customer: erased(
      'intakes',
      'rows',
      part('documents'),
      'a paper sent that was never filed; a filed one follows its document',
    ),
  },
  {
    table: 'document_requests',
    customer: kept('documents', 'government_records', part('documents'), BY_SCHEME),
  },
  { table: 'document_requirements', holds: SETTING },
  { table: 'document_sequences', holds: SETTING },
  { table: 'document_settings', holds: SETTING },
  {
    table: 'documents',
    customer: kept('documents', 'government_records', part('documents'), {
      ...BY_SCHEME,
      erasedWhole: 'rows',
    }),
  },
  {
    table: 'duplicate_candidates',
    holds: 'two records that may be the same, by id, with the codes of what matched',
    checked: {
      account_id: 'a customer’s id, with no personal value of its own',
      opportunity_id: 'a lead’s id, with no personal value of its own',
    },
  },
  {
    table: 'employees',
    keeps: {
      name: 'the staff record, kept (DP1’s assumption 8)',
      phone: 'the staff record, kept (DP1’s assumption 8)',
    },
    staff: staffRecord(part('employee')),
  },
  {
    table: 'entities',
    holds: 'the companies of the group',
    checked: {
      legal_name: 'a company’s name',
      brand_name: 'a company’s name',
      gstin: 'a company’s GSTIN',
      pin: 'a company’s address',
      phone: 'a company’s own phone number',
      email: 'a company’s own email address',
    },
  },
  { table: 'entity_channels', holds: 'a company’s own phone numbers and channels' },
  { table: 'eway_bills', customer: kept('dispatches', 'tax_records', part('dispatches')) },
  { table: 'expense_claims', staff: kept('expenses', 'pay_records', part('expenses')) },
  { table: 'expense_lines', staff: kept('expenses', 'pay_records', part('expenses')) },
  {
    table: 'expense_reimbursements',
    staff: kept('expenses', 'pay_records', out('work_record'), {
      note: 'a company’s monthly run that paid the claims',
    }),
  },
  { table: 'feature_flags', holds: SETTING },
  {
    table: 'files',
    customer: { fate: 'byPurpose', copy: part('media') },
    staff: { fate: 'byPurpose', copy: out('sign_in') },
    keeps: {
      captured_at: FIELD_PHOTO,
      captured_lat: FIELD_PHOTO,
      captured_lng: FIELD_PHOTO,
      captured_accuracy_m: FIELD_PHOTO,
    },
    checked: {
      name: 'the file’s name as uploaded; it follows its purpose, and an erased file loses it',
    },
  },
  { table: 'goods_receipt_line_rates', holds: STOCK },
  { table: 'goods_receipt_lines', holds: STOCK },
  { table: 'goods_receipts', holds: STOCK },
  {
    // HP1: a staff member's words about a help page, kept with their staff record.
    table: 'help_feedback',
    keeps: { body: 'a staff member’s own words about a help page, kept with their staff record' },
    staff: staffRecord(part('feedback'), 'their own words about a help page'),
  },
  { table: 'holidays', holds: SETTING, checked: { name: 'the holiday’s name' } },
  {
    // The answer a repeated press gets: of a message typed, its words.
    table: 'idempotency_keys',
    customer: ownRule('idempotency_purge', out('short_lived_repeat')),
  },
  {
    table: 'identity_documents',
    customer: kept('documents', 'government_records', part('documents'), {
      ...BY_SCHEME,
      erasedWhole: 'rows',
    }),
    keeps: {
      last4:
        'the last four digits of a kept customer’s identity paper (never the whole number), kept with the paper',
    },
  },
  {
    table: 'import_jobs',
    holds: 'an import’s settings and counts; its rows and file go by the import purge',
  },
  {
    table: 'import_mapping_templates',
    holds: SETTING,
    checked: { name: 'the template’s name' },
  },
  {
    table: 'import_rows',
    customer: erased(null, ['raw_json', 'normalised_json', 'dedupe_json'], out('internal_note')),
  },
  { table: 'inbox_items', customer: erased(null, ['note'], out('internal_note')) },
  {
    table: 'incentive_accruals',
    customer: kept('commissions', 'pay_records', out('cost_data'), {
      note: 'a referral partner’s commission through the incentives ledger',
    }),
    staff: kept('incentives', 'pay_records', part('incentives')),
  },
  { table: 'incentive_closes', holds: 'a company’s closed months' },
  { table: 'incentive_rule_slabs', holds: 'a role’s incentive rules' },
  { table: 'incentive_rules', holds: 'a role’s incentive rules' },
  { table: 'ingest_keys', holds: SETTING },
  { table: 'ingest_sources', holds: SETTING, checked: { name: 'the source’s name' } },
  { table: 'item_costs', holds: STOCK },
  { table: 'item_vendors', holds: STOCK },
  { table: 'items', holds: STOCK, checked: { name: 'a product’s name' } },
  {
    table: 'job_budgets',
    customer: kept('job_costs', 'job_costs', out('cost_data')),
  },
  { table: 'job_cost_entries', customer: kept('job_costs', 'job_costs', out('cost_data')) },
  { table: 'kit_components', holds: STOCK },
  { table: 'kits', holds: STOCK, checked: { name: 'a kit’s name' } },
  {
    table: 'knowledge_chunks',
    holds: 'the Knowledge Vault’s indexed text, filed by staff and about no subject by reference',
  },
  {
    table: 'knowledge_files',
    holds: 'the Knowledge Vault’s documents, filed by staff and about no subject by reference',
    checked: {
      transcript: 'a vault recording’s text, about no subject by reference',
      transcript_corrected_at: 'when the vault text was corrected',
    },
  },
  {
    table: 'lead_qualifications',
    customer: erased(
      'qualifications',
      ['discom_consumer_no', 'monthly_bill_rupees'],
      part('qualifications'),
    ),
  },
  { table: 'lead_score_rules', holds: SETTING },
  { table: 'lead_sources', holds: SETTING, checked: { name: 'a lead source’s name' } },
  { table: 'leave_balances', staff: kept('leave', 'staff_records', out('work_record')) },
  {
    table: 'leave_requests',
    staff: kept('leave', 'staff_records', part('leave'), {
      note: 'with the day and reason HR cancelled approved leave, and the last day it was approved to',
    }),
  },
  { table: 'leave_types', holds: SETTING, checked: { name: 'a kind of leave' } },
  {
    table: 'lenders',
    holds: 'the banks and lenders of loans',
    checked: { name: 'a lender’s name' },
  },
  {
    table: 'mobile_devices',
    keeps: {
      name: 'the name of a staff member’s phone, kept with their sign-in record',
      // F5: every sign-out clears the token (the trigger clear_push_token).
      push_token:
        'the address that sends notices to a staff member’s phone, cleared when the phone signs out',
    },
    staff: staffRecord(),
  },
  { table: 'notification_preferences', staff: staffRecord() },
  {
    table: 'notifications',
    customer: erased(
      'notices',
      'rows',
      out('no_personal_value'),
      'the notices about an erased lead, chat, task or customer',
    ),
    staff: staffRecord(out('no_personal_value'), 'the notices a staff member received'),
    checked: {
      payload_json: 'the ids a notice’s link is made from, never a name, a number or free text',
    },
  },
  {
    table: 'opportunities',
    customer: anonymised(['campaign_json'], part('leads')),
  },
  {
    table: 'opportunity_tags',
    holds: 'the tags of a lead, by id',
    checked: {
      account_id: 'a customer’s id, with no personal value of its own',
      opportunity_id: 'a lead’s id, with no personal value of its own',
    },
  },
  {
    // Why goods that came back get no credit note, in Accounts' words: kept with its payments.
    table: 'order_goods_credited',
    keeps: { note: 'why no credit note is written, kept as proof with the payments' },
    customer: kept('payments', 'payments', out('no_personal_value')),
  },
  {
    // What Accounts did with money an order had no use for, in their words: kept with its payments.
    table: 'order_money_settlements',
    keeps: { note: 'how the money was settled, kept as proof with the payments' },
    customer: kept('payments', 'payments', out('no_personal_value')),
  },
  { table: 'outbox_events', customer: ownRule('outbox_purge', out('no_personal_value')) },
  { table: 'payment_milestone_templates', holds: SETTING },
  { table: 'payment_milestones', customer: kept('payments', 'payments', part('payments')) },
  {
    table: 'payment_reminders',
    customer: kept('payment_reminders', 'payments', part('payments')),
  },
  { table: 'payments', customer: kept('payments', 'payments', part('payments')) },
  { table: 'permissions', holds: SETTING },
  {
    table: 'pin_codes',
    holds: 'India Post’s list of PIN codes',
    checked: { pin: 'a PIN code of the list', office_name: 'a post office’s name' },
  },
  { table: 'pipeline_stages', holds: SETTING, checked: { name: 'a stage’s name' } },
  { table: 'pipelines', holds: SETTING, checked: { name: 'a pipeline’s name' } },
  { table: 'playbook_conflict_checks', holds: 'the checks between two sales directives' },
  { table: 'playbook_directives', holds: 'the sales directives staff approved' },
  { table: 'po_line_rates', holds: STOCK },
  { table: 'po_lines', holds: STOCK },
  { table: 'price_change_log', holds: STOCK },
  { table: 'price_list_items', holds: STOCK },
  { table: 'price_lists', holds: STOCK },
  { table: 'price_tiers', holds: STOCK, checked: { name: 'a price tier’s name' } },
  {
    table: 'principals',
    staff: staffRecord(),
    checked: { display_name: 'a person’s, an assistant’s or a service’s name in the trail' },
  },
  {
    table: 'privacy_contacts',
    keeps: {
      name: 'the grievance officer the company publishes (point 8)',
      email: 'the grievance officer the company publishes (point 8)',
      phone: 'the grievance officer the company publishes (point 8)',
    },
    thirdParty: thirdParty(
      'audit_trail',
      'the grievance officer the company publishes, as the client names them',
    ),
  },
  { table: 'privacy_incidents', holds: 'the privacy incident register, in the staff’s words' },
  {
    // fu-erase-own: what an erasure request asked about or waits for, by id.
    table: 'privacy_request_items',
    holds:
      'the choices made on an erasure request and what waits for an order: ids, codes and, until the erasure, a digest of what was chosen about',
  },
  {
    table: 'privacy_requests',
    keeps: { answer: 'what the person was told of their request, kept with the request' },
    customer: kept('privacy_requests', 'audit_trail', out('work_record'), {
      note: 'the person’s earlier requests and the answers given',
    }),
    staff: kept('privacy_requests', 'audit_trail', out('work_record')),
  },
  { table: 'proforma_lines', holds: 'the items and prices of a proforma' },
  { table: 'proformas', customer: kept('proformas', 'tax_records', out('no_personal_value')) },
  { table: 'project_assignments', staff: staffRecord(out('work_record')) },
  { table: 'project_cost_lines', customer: kept('job_costs', 'job_costs', out('cost_data')) },
  { table: 'project_flow_templates', holds: SETTING },
  // J11: a kept project's handover, named in the answer with its maintenance contract terms.
  { table: 'project_handovers', customer: kept('handover', 'handover_proof', part('handover')) },
  { table: 'project_milestones', holds: 'the steps of a project and their states' },
  {
    table: 'project_signatures',
    keeps: { signer_name: 'the signer’s name, kept as proof of the handover' },
    customer: kept('signatures', 'handover_proof', part('signatures')),
  },
  {
    // AG2: an alert to staff that a project's step is late.
    table: 'project_sla_alerts',
    holds: 'a project step’s lateness alert to staff: ids, days late and a dismissal code',
    checked: { project_id: 'a project’s id; an alert names no customer and holds no free text' },
  },
  { table: 'projects', customer: kept('projects', 'tax_records', part('projects')) },
  {
    table: 'provider_calls',
    customer: erased(
      null,
      ['provider_call_sid'],
      out('no_personal_value'),
      'its recording and transcript files are erased',
    ),
    checked: {
      transcript_file_id: 'the transcript file, which follows its purpose',
      transcript_failure: 'a code: why the recording has no transcript, never its words',
      transcript_failed_at: 'when the transcription failed',
      transcript_requested_at: 'when a transcript was asked for again, never by whom',
      summary_claim_id: 'the summary run holding the call for a moment, no person',
      summary_claimed_until: 'when that hold ends by itself',
    },
  },
  { table: 'pump_curves', holds: STOCK },
  { table: 'purchase_orders', holds: STOCK },
  { table: 'push_subscriptions', staff: staffRecord() },
  { table: 'qc_inspections', customer: kept('inspections', 'warranty', out('no_personal_value')) },
  { table: 'quote_lines', holds: 'the items and prices of a quote' },
  { table: 'quote_versions', customer: kept('quotes', 'tax_records', part('quotes')) },
  {
    table: 'quotes',
    customer: kept('quotes', 'tax_records', part('quotes'), {
      note: 'a quote that never became a kept order keeps nothing; its copies are erased',
    }),
  },
  {
    table: 'reconciliation_links',
    customer: kept('reconciliation', 'reconciliation', out('tally_mirror')),
  },
  { table: 'referral_partners', customer: kept('commissions', 'pay_records', out('cost_data')) },
  { table: 'regularisations', staff: kept('attendance', 'staff_records', part('attendance')) },
  { table: 'reorder_rules', holds: STOCK },
  { table: 'reservation_needs', holds: STOCK },
  { table: 'reservations', holds: STOCK },
  { table: 'retention_runs', holds: 'the runs of the retention jobs, with counts' },
  { table: 'role_permissions', holds: SETTING },
  { table: 'roles', holds: SETTING, checked: { name: 'a role’s name' } },
  // HR4: a month's salary sheet for the CA. Each person's line holds their pay inputs (days,
  // incentives and reimbursed claims), kept with their staff record; the copy lists the
  // attendance, claims and incentives the line is drawn from, never the line or the workbook.
  {
    table: 'salary_sheet_lines',
    keeps: { name: 'the person’s name as the month’s sheet froze it, kept with the pay record' },
    staff: staffRecord(out('work_record'), 'a month’s pay inputs, as sent to the CA'),
  },
  { table: 'salary_sheet_runs', holds: 'the reimbursement runs each salary sheet took' },
  {
    table: 'salary_sheets',
    holds: 'a company’s salary sheet for a month: its version, people count and workbook',
  },
  { table: 'sales_order_lines', holds: 'the items and prices of an order' },
  { table: 'sales_orders', customer: kept('orders', 'tax_records', part('orders')) },
  {
    table: 'saved_views',
    staff: staffRecord(),
    checked: { name: 'the name a person gave a saved view' },
  },
  {
    table: 'schedule_slots',
    customer: kept('visits', 'tax_records', part('visits')),
    staff: staffRecord(out('work_record'), 'the engineer’s work schedule'),
  },
  { table: 'serials', customer: kept('serials', 'stock_ledger', part('serials')) },
  {
    table: 'sessions',
    keeps: {
      ip_address: 'the network address of a staff member’s sign-in, kept with it until it ends',
    },
    staff: staffRecord(),
  },
  { table: 'shifts', holds: SETTING, checked: { name: 'a shift’s name' } },
  {
    table: 'sizings',
    customer: erased('sizings', ['inputs_json'], part('sizings')),
  },
  { table: 'stock_balances', holds: STOCK },
  { table: 'stock_count_lines', holds: STOCK },
  { table: 'stock_counts', holds: STOCK },
  { table: 'stock_movement_costs', holds: STOCK },
  { table: 'stock_movements', holds: STOCK },
  // R2: a return's lines and serials, and the returns themselves, about no person: the customer a
  // return comes from is reached only through its dispatch (kept with the `dispatches` entry), and
  // its reasons are the staff's words about the goods.
  {
    table: 'stock_return_lines',
    holds: 'the items, quantities and decisions of a return',
    checked: { answer: 'sent again or credited, one of two fixed words, with no personal value' },
  },
  { table: 'stock_return_serials', holds: 'the serial numbers of a return and their decisions' },
  {
    table: 'stock_returns',
    holds: 'goods coming back from a customer’s dispatch or going back to a supplier',
  },
  { table: 'stock_valuation_checks', holds: STOCK },
  {
    table: 'subsidy_applications',
    keeps: { consumer_no: 'the electricity connection’s number, kept for the subsidy scheme' },
    customer: kept('subsidy', 'government_records', part('subsidy')),
  },
  {
    table: 'subsidy_gate_events',
    customer: kept('subsidy', 'government_records', out('internal_note')),
  },
  { table: 'subsidy_gates', customer: kept('subsidy', 'government_records', part('subsidy')) },
  // R2: leftover stock at zero value, by item, bin and source; its note is the staff's own.
  { table: 'surplus_pool', holds: STOCK },
  {
    table: 'survey_photos',
    customer: kept('site_photos', 'government_records', part('site_photos'), BY_SCHEME),
  },
  {
    table: 'surveys',
    customer: kept('surveys', 'government_records', part('surveys'), BY_SCHEME),
  },
  { table: 'tags', holds: SETTING, checked: { name: 'a tag’s name' } },
  { table: 'tally_connector_companies', holds: 'the Tally companies a connector reads' },
  {
    table: 'tally_connector_releases',
    holds: 'the Tally connector’s releases: version, download address, hash and signature',
  },
  {
    table: 'tally_connector_update_reports',
    holds: 'a connector’s last failed self-update, by version and code',
  },
  {
    table: 'tally_connectors',
    holds: 'the Tally connectors and their state',
    checked: { name: 'a connector’s name' },
  },
  { table: 'tally_cursors', holds: 'how far each Tally company was read' },
  {
    table: 'tally_ledgers',
    keeps: {
      name: 'the ledger as the accountant’s books in Tally hold it, read-only here',
      gstin: 'the ledger as the accountant’s books in Tally hold it, read-only here',
    },
    customer: kept('accounts', 'tax_records', out('tally_mirror'), {
      note: 'the customer’s ledger in Tally, by its GSTIN',
    }),
  },
  {
    table: 'tally_purchase_vouchers',
    holds: 'the suppliers’ bills in Tally (cost data)',
    checked: {
      party_name: 'a supplier’s name',
      type_name: 'a kind of voucher',
      payload_json: 'the supplier’s bill as Tally holds it',
    },
  },
  { table: 'tally_refused_rows', holds: 'the Tally rows the connector refused, by code' },
  { table: 'tally_snapshots', holds: 'the daily lists of Tally voucher ids' },
  { table: 'tally_voucher_tombstones', holds: 'the Tally vouchers deleted in Tally, by id' },
  {
    table: 'tally_vouchers',
    keeps: {
      party_name: 'the voucher as the accountant’s books in Tally hold it, read-only here',
      payload_json: 'the voucher as the accountant’s books in Tally hold it, read-only here',
    },
    customer: kept('accounts', 'tax_records', out('tally_mirror'), {
      note: 'the vouchers linked to the customer’s orders',
    }),
    checked: { type_name: 'a kind of voucher' },
  },
  { table: 'targets', staff: staffRecord(out('work_record')) },
  { table: 'tasks', customer: erased(null, ['title'], part('tasks')) },
  { table: 'tax_rates', holds: SETTING },
  { table: 'team_membership_changes', staff: staffRecord(out('work_record')) },
  { table: 'teams', holds: SETTING, checked: { name: 'a team’s name' } },
  {
    table: 'unavailability',
    staff: kept('attendance', 'staff_records', part('attendance'), {
      note: 'the person’s time away',
    }),
  },
  { table: 'user_entity_roles', staff: staffRecord() },
  { table: 'user_two_factor', staff: staffRecord() },
  {
    table: 'users',
    keeps: {
      name: 'the staff member’s sign-in record, kept (DP1’s assumption 8)',
      email: 'the staff member’s sign-in record, kept (DP1’s assumption 8)',
      phone: 'the staff member’s sign-in record, kept (DP1’s assumption 8)',
    },
    staff: staffRecord(),
  },
  {
    table: 'vendor_contacts',
    keeps: {
      name: 'a supplier’s people, a third party kept with the supplier (point 8)',
      email: 'a supplier’s people, a third party kept with the supplier (point 8)',
    },
    thirdParty: thirdParty('tax_records', 'a supplier’s people, kept with the supplier'),
  },
  { table: 'vendor_quotes', holds: STOCK },
  {
    table: 'vendors',
    holds: STOCK,
    checked: { name: 'a supplier’s name', gstin: 'a supplier’s GSTIN' },
  },
  {
    table: 'visit_offers',
    customer: erased(
      'visit_offers',
      'rows',
      part('visits'),
      'the times offered on an erased chat that were not chosen; a chosen one is kept with its visit',
    ),
  },
  {
    table: 'voice_commands',
    customer: ownRule('voice_commands_scope', out('work_record')),
    staff: staffRecord(out('work_record'), 'the person’s spoken requests (no period yet)'),
  },
  {
    table: 'voice_sessions',
    staff: staffRecord(out('work_record'), 'no period yet'),
    checked: { transcript_file_id: 'the session’s transcript file' },
  },
  {
    table: 'warehouses',
    holds: STOCK,
    checked: { name: 'a warehouse’s name', address: 'a warehouse’s address' },
  },
  { table: 'warranty_claim_costs', holds: 'the costs of a warranty claim (cost data)' },
  {
    table: 'warranty_claims',
    customer: kept('warranty_claims', 'warranty', part('warranty_claims')),
  },
  { table: 'webhook_inbox', customer: ownRule('webhook_purge', out('no_personal_value')) },
  {
    table: 'whatsapp_message_keys',
    holds: 'WhatsApp’s ids of a message, in which it writes the customer’s number',
    checked: {
      provider_message_id: WHATSAPP_ID,
      thread_id: 'a chat’s id, with no personal value of its own',
    },
  },
  {
    table: 'whatsapp_messages',
    customer: erased(
      'messages',
      ['body_masked', 'button_payload', 'template_params', 'media_summary.name'],
      part('messages'),
      'what the person sent and what we sent',
    ),
    checked: {
      provider_message_id: WHATSAPP_ID,
      template_name: 'the name of a message template',
    },
  },
  {
    table: 'whatsapp_milestone_sends',
    holds: 'which update was sent on a chat, by id',
    checked: { thread_id: 'a chat’s id, with no personal value of its own' },
  },
  { table: 'whatsapp_milestones', holds: SETTING },
  { table: 'whatsapp_templates', holds: SETTING, checked: { name: 'a template’s name' } },
  {
    table: 'whatsapp_threads',
    customer: erased(null, ['wa_id'], part('messages')),
  },
  {
    table: 'app.dispatch_posting_scope',
    holds: 'the dispatches a posting may move stock for, within one transaction',
  },
  {
    table: 'app.lead_anonymise_scope',
    holds: 'the subjects an erasure or the retention job names, within one transaction',
  },
  { table: 'app.stock_reason_grants', holds: SETTING },
  { table: 'app.stock_reason_moves', holds: SETTING },
  {
    table: 'app.surplus_posting_scope',
    holds: 'the transactions that may post leftover stock, within one transaction (R2)',
  },
];

/** A file's fate follows its purpose: one entry per value of `FILE_PURPOSES`. */
export const PRIVACY_FILE_COVERAGE: readonly PrivacyFileCoverageEntry[] = [
  { purpose: 'job_photo', holds: 'no screen or worker stores a file of this purpose yet' },
  {
    purpose: 'survey_photo',
    customer: kept('site_photos', 'government_records', part('site_photos'), {
      ...BY_SCHEME,
      note: 'listed with its place, never the image',
    }),
  },
  { purpose: 'qc_photo', customer: kept('inspections', 'warranty', out('no_personal_value')) },
  { purpose: 'receipt', holds: 'no screen or worker stores a file of this purpose yet' },
  {
    purpose: 'signature',
    customer: kept('signatures', 'handover_proof', part('signatures'), { note: 'never the image' }),
  },
  { purpose: 'selfie', holds: 'no screen or worker stores a file of this purpose yet' },
  {
    purpose: 'customer_document',
    customer: kept('documents', 'government_records', part('documents'), {
      ...BY_SCHEME,
      erasedWhole: 'rows',
      note: 'an upload never filed is erased, a kept customer’s too, and an intake’s masked copy never filed; never the file in a copy',
    }),
  },
  { purpose: 'import', customer: ownRule('import_purge', out('internal_note')) },
  {
    purpose: 'quote_pdf',
    customer: kept('quotes', 'tax_records', out('no_personal_value'), { erasedWhole: 'rows' }),
  },
  {
    purpose: 'signed_quote',
    customer: kept('quotes', 'tax_records', out('no_personal_value'), { erasedWhole: 'rows' }),
  },
  { purpose: 'entity_logo', holds: 'a company’s logo' },
  { purpose: 'letterhead', holds: 'a company’s letterhead' },
  { purpose: 'print_proof', holds: 'a company’s print proof' },
  { purpose: 'knowledge', holds: 'a Knowledge Vault document, filed by staff' },
  {
    purpose: 'consent_evidence',
    customer: kept('consents', 'consent_proof', out('no_personal_value')),
  },
  { purpose: 'call_recording', customer: erased('files', 'rows', out('own_words_undecided')) },
  // Read with the chat, a voice note among them, which the person's copy holds as they sent it. A
  // voice note goes sooner than the rest, when a call recording would (docs/05-database.md §7); a
  // video is not kept while `WORKSHOP_DEFAULTS.whatsapp.keepVideos` is off.
  { purpose: 'whatsapp_media', customer: erased('files', 'rows', part('media')) },
  { purpose: 'call_transcript', customer: erased('files', 'rows', out('own_words_undecided')) },
  { purpose: 'vendor_quote', holds: 'a supplier’s quote (cost data)' },
  { purpose: 'label_sheet', holds: 'the QR labels of serials and bins' },
  {
    // The labels of a dispatch's packages, which name the customer and the place.
    purpose: 'package_label_sheet',
    customer: ownRule('package_label_sweep', out('no_personal_value'), 'never the sheet'),
  },
  { purpose: 'purchase_order_pdf', holds: 'a purchase order to a supplier (cost data)' },
  {
    purpose: 'proforma_pdf',
    customer: kept('proformas', 'tax_records', out('no_personal_value')),
  },
  { purpose: 'role_guide', holds: 'a role’s one-page guide to the system, about no person' },
  {
    purpose: 'privacy_export',
    customer: ownRule('privacy_export_expiry', out('no_personal_value')),
    staff: ownRule('privacy_export_expiry', out('no_personal_value')),
  },
  {
    purpose: 'attendance_selfie',
    staff: ownRule('attendance_selfie_sweep', out('sign_in'), 'never in a copy'),
  },
  { purpose: 'expense_receipt', staff: kept('expenses', 'pay_records', out('no_personal_value')) },
  {
    purpose: 'arrival_photo',
    customer: kept('dispatches', 'tax_records', out('no_personal_value')),
  },
  { purpose: 'challan_pdf', customer: kept('dispatches', 'tax_records', out('no_personal_value')) },
  {
    // J11: the handover kit's PDF, kept with its handover; the handover part lists its day.
    purpose: 'handover_kit_pdf',
    customer: kept('handover', 'handover_proof', out('no_personal_value'), {
      note: 'never the PDF',
    }),
  },
  {
    purpose: 'discom_pack_pdf',
    customer: kept('subsidy', 'government_records', out('no_personal_value')),
  },
  {
    // HR4: the month's workbook for the CA, every person's pay inputs in one file; kept with the
    // staff records and never in a copy.
    purpose: 'salary_sheet',
    staff: staffRecord(out('work_record'), 'every person’s month in one workbook, never in a copy'),
  },
];

/**
 * The columns that refer to a person: on the customer side (a customer, its person, phone, lead,
 * site, chat or a referral partner) or the staff side (an employee).
 */
export const PERSON_REFERENCE_COLUMNS: Readonly<Record<string, 'customer' | 'staff'>> = {
  account_id: 'customer',
  contact_id: 'customer',
  contact_phone_id: 'customer',
  opportunity_id: 'customer',
  site_id: 'customer',
  customer_site_id: 'customer',
  thread_id: 'customer',
  partner_id: 'customer',
  employee_id: 'staff',
};

const PERSON_DATA_NAMES = new Set([
  'name',
  'phone',
  'email',
  'address',
  'dob',
  'last4',
  'village',
  'pin',
  'lat',
  'lng',
  'gstin',
  'consumer_no',
  'wa_id',
  'e164',
  'narrative',
  'payload_json',
  // The JSON columns that hold what an assistant read or wrote, and what was said on WhatsApp.
  'input_json',
  'decided_input_json',
  'calls_json',
  'template_params',
  'media_summary',
  'question',
  'answer',
]);

/**
 * True when a column's name says it holds a person's data (a name, a phone, an address, a place,
 * a message or a payload). Actor stamps (`created_by`, `*_by`) are staff ids on nearly every table
 * and are not counted.
 */
export function isPersonDataColumn(column: string): boolean {
  return (
    PERSON_DATA_NAMES.has(column) ||
    column.endsWith('_name') ||
    column.endsWith('_phone') ||
    column.endsWith('_email') ||
    column.endsWith('_address') ||
    column.startsWith('mobile') ||
    column.startsWith('aadhaar') ||
    column.startsWith('captured_') ||
    column.startsWith('body') ||
    column.startsWith('transcript')
  );
}

/**
 * True when a side's fate says what happens to the column: every row about the person goes, or
 * the column is named. Rows deleted only in part (`erase: 'rows'` without `allRows`, or
 * `erasedWhole: 'rows'`, which a kept customer keeps) and a file's purpose cover no column
 * (review 9); a rule covers its rows, or only the columns it `empties`.
 */
function fateCovers(side: PrivacySideCoverage | undefined, column: string): boolean {
  if (side === undefined) return false;
  const names = (erase: PrivacyErase | undefined): boolean =>
    erase !== undefined &&
    erase !== 'rows' &&
    erase.some((c) => c === column || c.startsWith(`${column}.`));
  switch (side.fate) {
    case 'erased':
      return side.erase === 'rows' ? side.allRows === true : names(side.erase);
    case 'anonymised':
      return side.columns.includes(column);
    case 'kept':
      return names(side.erasedWhole);
    case 'ownRule': {
      const rule = PRIVACY_OWN_RULES[side.rule];
      return 'empties' in rule ? names(rule.empties) : true;
    }
    case 'byPurpose':
      return false;
  }
}

/**
 * The person-shaped columns of a table its entry does not account for: a reference to a side the
 * entry does not declare, or a person's data that no side's fate covers (every row about the
 * person deleted, the column emptied, or the rows taken by a rule), unless the entry names the
 * column under `checked` (no person's data) or `keeps` (a person's data kept with the row, with
 * why).
 */
export function unaccountedPersonColumns(
  entry: PrivacyCoverageEntry,
  columns: readonly string[],
): string[] {
  const declared = {
    customer: entry.customer !== undefined,
    staff: entry.staff !== undefined,
  };
  return columns.filter((column) => {
    if (entry.checked?.[column] !== undefined || entry.keeps?.[column] !== undefined) return false;
    const side = PERSON_REFERENCE_COLUMNS[column];
    if (side !== undefined) return !declared[side];
    return (
      isPersonDataColumn(column) &&
      !fateCovers(entry.customer, column) &&
      !fateCovers(entry.staff, column)
    );
  });
}
