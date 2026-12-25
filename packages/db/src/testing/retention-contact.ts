/**
 * What counts as contact for the clean-up of old customers (`app.retention_contact()`, asked by
 * `app.customer_idle()` and `app.lead_idle()` for a customer and everyone joined into it): every
 * table that holds a customer and a date, with the dates of it that count and the ones that do not,
 * and why. A date counts when it says that the customer, or somebody of ours about them, did
 * something. One a job writes on its own does not, or nobody would ever become idle.
 *
 * `retention-contact.test.ts` reads the schema and fails until a new table, or a new date of one
 * here, is on the list; it holds the function to the list too.
 */
export interface ContactEntry {
  /** The date columns that count as contact, each asked by `app.retention_contact()`. */
  counts: readonly string[];
  /** The table's other date columns. */
  ignores: readonly string[];
  why: string;
}

const ENTRIES = {
  // What the customer did, and what somebody of ours did about them.
  accounts: {
    counts: ['updated_at'],
    ignores: ['anonymised_at', 'archived_at', 'created_at', 'erasure_reached_at'],
    why: 'A change of the customer; made, archived and reached by an erasure are changes too.',
  },
  account_contacts: {
    counts: ['updated_at'],
    ignores: ['created_at'],
    why: 'A person added to the customer, or their part in it changed.',
  },
  account_entities: {
    counts: ['updated_at'],
    ignores: ['created_at', 'first_seen_at'],
    why: 'A company that got to know the customer, or a change of who looks after them there.',
  },
  activities: {
    counts: ['created_at'],
    ignores: [],
    why: 'A line on the timeline.',
  },
  agent_actions: {
    counts: ['created_at', 'decided_at'],
    ignores: ['reversed_at'],
    why: 'An assistant’s action that names the customer, one of their leads or chats, and what a person decided on it. An undo changes what the action made, which counts itself.',
  },
  attendance_events: {
    counts: ['created_at', 'occurred_at'],
    ignores: [],
    why: 'Somebody of ours checked in at the customer’s site.',
  },
  calls: {
    counts: ['created_at', 'started_at'],
    ignores: [],
    why: 'A call with a result.',
  },
  consents: {
    counts: ['updated_at'],
    ignores: ['created_at', 'given_at', 'withdrawn_at'],
    why: 'A consent given or withdrawn is a change of its row; the day on paper may be older.',
  },
  contact_phones: {
    counts: ['updated_at'],
    ignores: ['created_at', 'dnd_checked_at'],
    why: 'A number added or changed, or rung from when several people have it (`app.number_rang()`): the call then names none of them.',
  },
  contacts: {
    counts: ['updated_at'],
    ignores: ['archived_at', 'created_at'],
    why: 'A change of a person of the customer.',
  },
  copilot_notes: {
    counts: ['created_at'],
    ignores: [],
    why: 'A brief somebody asked for before a call, or the summary of a call.',
  },
  customer_sites: {
    counts: ['updated_at'],
    ignores: ['archived_at', 'created_at'],
    why: 'A change of a site.',
  },
  document_intakes: {
    counts: ['created_at', 'state_changed_at'],
    ignores: ['classified_at', 'updated_at'],
    why: 'A paper the person sent on WhatsApp; its last state counts when a person passed it on or turned it down, not when a job checked it.',
  },
  document_requests: {
    counts: ['requested_at'],
    ignores: ['closed_at', 'requested_on', 'sent_at', 'updated_at'],
    why: 'The customer was asked for papers. The message sent and the paper that closes it count themselves.',
  },
  documents: {
    counts: ['filed_at', 'unfiled_at'],
    ignores: ['updated_at'],
    why: 'A paper filed for the customer, or taken off again.',
  },
  duplicate_candidates: {
    counts: ['decided_at'],
    ignores: ['created_at', 'updated_at'],
    why: 'A person decided on a duplicate card. The nightly search makes the cards; an open one holds the customer by itself.',
  },
  files: {
    counts: ['created_at'],
    ignores: ['captured_at', 'deleted_at', 'updated_at'],
    why: 'A paper uploaded for the customer, filed or not. The checks and the hourly sweep change the row later. A field photo names no customer.',
  },
  inbox_items: {
    counts: ['updated_at'],
    ignores: ['created_at', 'done_at'],
    why: 'Work about the customer or a lead, given or done.',
  },
  lead_qualifications: {
    counts: ['updated_at'],
    ignores: ['created_at'],
    why: 'The consumer number, the bill or another fact typed in.',
  },
  opportunities: {
    counts: ['created_at', 'state_changed_at', 'updated_at'],
    ignores: [
      'anonymised_at',
      'archived_at',
      'locked_until',
      'qualified_at',
      'retention_kept_at',
      'score_changed_at',
    ],
    why: 'A lead made or changed. The nightly score and the clean-up’s own mark leave `updated_at` as it was.',
  },
  opportunity_tags: {
    counts: ['created_at'],
    ignores: [],
    why: 'A tag put on a lead.',
  },
  privacy_requests: {
    counts: ['created_at'],
    ignores: [
      'closed_at',
      'due_on',
      'erased_at',
      'export_expires_at',
      'export_requested_at',
      'ready_at',
      'received_on',
      'state_changed_at',
      'updated_at',
    ],
    why: 'A person’s request about their data, logged in the period; one in hand holds the customer by itself (`app.customer_idle()`).',
  },
  provider_calls: {
    counts: ['created_at', 'started_at'],
    ignores: [
      'answered_at',
      'ended_at',
      'erased_at',
      'summary_claimed_until',
      'transcript_failed_at',
      'transcript_requested_at',
      'updated_at',
    ],
    why: 'A call placed, missed or to the menu, with or without a result, by the lead or by the person’s number, which the call names when one person has it. The recording and its text arrive later by themselves.',
  },
  sizings: {
    counts: ['created_at'],
    ignores: [],
    why: 'A sizing worked out for a lead.',
  },
  tasks: {
    counts: ['due_at', 'updated_at'],
    ignores: ['created_at', 'done_at'],
    why: 'Work for a lead, planned, changed or done.',
  },
  voice_commands: {
    counts: ['created_at'],
    ignores: ['decided_at', 'expires_at', 'updated_at'],
    why: 'Something said to the voice assistant about a lead; it is confirmed within minutes or it lapses.',
  },
  whatsapp_messages: {
    counts: ['created_at'],
    ignores: ['send_attempted_at', 'status_at'],
    why: 'A message received or sent, in a chat of theirs or in any chat on a number of theirs.',
  },
  whatsapp_stopped_phones: {
    counts: [],
    ignores: ['stopped_at'],
    why: 'That a number stopped messages: the platform writes it, and nobody was in contact.',
  },
  whatsapp_threads: {
    counts: ['last_inbound_at', 'updated_at'],
    ignores: ['created_at', 'handed_off_at', 'opted_out_at', 'welcomed_at', 'window_open_until'],
    why: 'The person’s last message, in a chat of theirs or in any chat on a number of theirs, whoever’s it is (`app.retention_chats()`); a change of the chat counts when a person made it (took it over, gave it back or said whose it is), not when the platform did.',
  },

  // Kept whatever the date: `app.lead_kept_reason()` keeps a customer who has one.
  commission_accruals: keeps(['cancelled_at', 'created_at', 'released_at']),
  dealer_outstanding: keeps(['as_of', 'created_at', 'oldest_unpaid_invoice_date']),
  dealer_terms: keeps(['created_at']),
  quotes: keeps(['created_at', 'sent_at', 'state_changed_at', 'updated_at', 'valid_until']),
  referral_partners: keeps(['created_at', 'updated_at']),
  sales_orders: keeps([
    'confirmed_at',
    'created_at',
    'credit_held_at',
    'credit_released_at',
    'payment_plan_failed_at',
    'state_changed_at',
    'updated_at',
  ]),
  serials: keeps([
    'created_at',
    'dcr_validated_at',
    'delivered_at',
    'state_changed_at',
    'supplier_warranty_until',
    'updated_at',
    'warranty_starts_on',
    'warranty_until',
  ]),
  warranty_claims: keeps(['created_at', 'state_changed_at', 'updated_at']),
  // Each belongs to an order, which keeps the customer.
  customer_loans: keeps([
    'created_at',
    'disbursed_at',
    'gates_waived_at',
    'sanctioned_at',
    'state_changed_at',
    'updated_at',
  ]),
  payment_reminders: keeps(['created_at', 'reminded_on']),
  payments: keeps(['created_at', 'paid_on']),
  projects: keeps(['created_at', 'handed_over_at', 'state_changed_at', 'updated_at']),
  visit_offers: keeps(['chosen_at', 'created_at', 'ends_at', 'expires_at', 'starts_at']),

  // A record beside something that is asked for itself.
  agent_runs: {
    counts: [],
    ignores: ['created_at'],
    why: 'An assistant’s run over a chat or a call of theirs; the message, the call or the action it made counts.',
  },
  agent_run_traces: {
    counts: [],
    ignores: ['created_at'],
    why: 'How an assistant came to an action; the message or action it is about counts.',
  },
  audit_logs: {
    counts: [],
    ignores: ['created_at'],
    why: 'The record of every change, those of the jobs among them; what was changed counts itself.',
  },
  customer_merges: {
    counts: [],
    ignores: ['created_at', 'undone_at', 'updated_at'],
    why: 'A join and its undoing change the customers’ own rows and their timeline.',
  },
  import_rows: {
    counts: [],
    ignores: ['created_at', 'updated_at'],
    why: 'What a file said of the customer it made or tied to a company, whose own rows change with it and count.',
  },
  identity_documents: {
    counts: [],
    ignores: ['created_at'],
    why: 'Written with the paper it belongs to, whose filing counts.',
  },
  notifications: {
    counts: [],
    ignores: ['created_at', 'read_at'],
    why: 'What a job told a member of staff.',
  },
  outbox_events: {
    counts: [],
    ignores: ['claimed_until', 'created_at', 'dead_lettered_at', 'next_attempt_at', 'published_at'],
    why: 'The delivery of a change that counts itself.',
  },
  whatsapp_message_keys: {
    counts: [],
    ignores: ['created_at', 'message_created_at'],
    why: 'Written with the message it belongs to, which counts.',
  },
  whatsapp_milestone_sends: {
    counts: [],
    ignores: ['created_at'],
    why: 'Written with the message it sent, which counts; it is about a quote, an order or a project.',
  },
} as const satisfies Record<string, ContactEntry>;

/** A record that keeps its customer whatever its dates say. */
function keeps(ignores: readonly string[]): ContactEntry {
  return {
    counts: [],
    ignores,
    why: 'Keeps the customer whatever its date (`app.lead_kept_reason()`), by itself or by its order.',
  };
}

export const RETENTION_CONTACT: Readonly<Record<string, ContactEntry>> = ENTRIES;

/** Tables whose column only looks like a customer's: it names a teammate or a place of ours. */
export const NOT_A_CUSTOMER: Readonly<Record<string, string>> = {
  auth_accounts: '`account_id` is a sign-in’s.',
  crews: '`lead_id` is the teammate who leads the crew.',
  targets: '`subject_id` is a caller or a team.',
};
