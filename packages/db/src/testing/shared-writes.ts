/**
 * Who may write a record that more than one company uses, or that belongs to none (ADR 0016,
 * ADR 0008, docs/07-security.md §3.2). `packages/db/tests/security/shared-writes.test.ts` finds the
 * tables and the definers in the database's own catalogue and fails until each stands here with its
 * rule and its reason, then holds each table's policies to its rule.
 * `packages/domain/tests/security/shared-writes.test.ts` does the same for the commands. Triggers that
 * write and foreign keys that change other rows run past every policy, so they have lists of their
 * own below.
 *
 * - `group`: a record of the whole group. Only a request for every active company writes it.
 * - `group_or_company`: a company's own row needs that company in the request; the group's row (no
 *   company) needs every active company.
 * - `company`: the row is one company's, or is reached through a row that is: that company.
 * - `person`: a person or what is theirs, administered from a company they work in.
 * - `own`: the caller's own row, whatever the companies.
 * - `customer`: the shared customer record (ADR 0008), through its relationship with a company of
 *   the request.
 * - `supplier`: the group's one list of suppliers, kept by whoever buys, from any company.
 * - `platform`: a job of `system:workers` or a Tally connector, under a permission no person holds.
 */
export type SharedWriteRule =
  | 'group'
  | 'group_or_company'
  | 'company'
  | 'person'
  | 'own'
  | 'customer'
  | 'supplier'
  | 'platform';

export interface SharedWrite {
  rule: SharedWriteRule;
  reason: string;
  /**
   * A table whose insert policy does not ask for the rule, and why a new row reaches nobody.
   */
  newRow?: string;
}

const CATALOGUE = 'The catalogue: one row decides what every company sells.';
const TAX = 'GST: one rate or split prices every company.';
const HUBS = 'Hubs and bins hold the stock of every company side by side (phase3.md §5).';
const ROLES = "A role's grants reach every company its holders work in.";
const CUSTOMER = 'One customer record for the group; the relationship says whose customer it is.';
const UNSEEN = 'Nobody sees the row until its relationship or link is written, under its own rule.';
const SUPPLIERS =
  'One supplier list for the group (phase3.md §2 question 6), kept by any holder of procurement.po.write.';
const GROUP_SETTING =
  "The group's row shapes every company's work; a company's own row wins there.";
const TALLY = 'A Tally connector and its releases serve every company.';
const ERASED =
  "An erasure or the retention of old leads covers the customer's leads in every company, though asked for from one (docs/05-database.md §4.1).";
const RANG =
  'Whoever has the number that rang counts as in contact for the clean-up of old customers, in every company; the day of their number’s row moves, and the call is of the company rung.';
const STOPS = 'A STOP and a START are for a number, which every company may have on record.';
const RETENTION = 'The record of a retention job, filed under the company it ran for, or none.';

/**
 * Every table a request role may write that has no company of its own, may leave it empty, or has a
 * write policy that does not look at the companies of the request.
 */
export const SHARED_WRITE_TABLES: Record<string, SharedWrite> = {
  // The group's records.
  bins: { rule: 'group', reason: HUBS },
  commission_rules: { rule: 'group', reason: 'One referral commission rule for every company.' },
  composite_supply_rules: { rule: 'group', reason: TAX },
  items: { rule: 'group', reason: CATALOGUE },
  kit_components: { rule: 'group', reason: CATALOGUE },
  kits: { rule: 'group', reason: CATALOGUE },
  lead_sources: { rule: 'group', reason: "Every company's leads name a source of this one list." },
  pin_codes: { rule: 'group', reason: 'One list of PIN codes places every customer site.' },
  price_tiers: {
    rule: 'group',
    reason: 'Every price list, quote and order of every company names a tier.',
  },
  pump_curves: { rule: 'group', reason: CATALOGUE },
  role_permissions: { rule: 'group', reason: ROLES },
  roles: { rule: 'group', reason: ROLES },
  tax_rates: { rule: 'group', reason: TAX },
  warehouses: { rule: 'group', reason: HUBS },
  // The group's row, or one company's.
  agent_configs: { rule: 'group_or_company', reason: GROUP_SETTING },
  call_dispositions: { rule: 'group_or_company', reason: GROUP_SETTING },
  entities: {
    rule: 'group_or_company',
    reason: 'A company is changed from a request that holds it; a new one joins the whole group.',
  },
  feature_flags: {
    rule: 'group_or_company',
    reason: GROUP_SETTING,
  },
  holidays: { rule: 'group_or_company', reason: GROUP_SETTING },
  knowledge_files: { rule: 'group_or_company', reason: 'A vault file of the group, or of one.' },
  lead_score_rules: { rule: 'group_or_company', reason: GROUP_SETTING },
  leave_types: { rule: 'group_or_company', reason: GROUP_SETTING },
  pipeline_stages: { rule: 'group_or_company', reason: 'A stage follows its pipeline.' },
  pipelines: { rule: 'group_or_company', reason: GROUP_SETTING },
  playbook_conflict_checks: { rule: 'group_or_company', reason: 'A check follows its directive.' },
  playbook_directives: {
    rule: 'group_or_company',
    reason: 'A playbook rule of the group, or one.',
  },
  price_list_items: { rule: 'group_or_company', reason: 'A price follows its price list.' },
  price_lists: { rule: 'group_or_company', reason: "The group's price list, or a company's own." },
  shifts: { rule: 'group_or_company', reason: GROUP_SETTING },
  tags: { rule: 'group_or_company', reason: GROUP_SETTING },
  teams: {
    rule: 'group_or_company',
    reason: 'A team belongs to its company; one of no company is offered in all of them.',
  },
  vendor_quotes: { rule: 'group_or_company', reason: "A supplier's rate for the group, or one." },
  // People.
  mobile_devices: {
    rule: 'person',
    reason: "A person's phone: signed out by them, or from a company they work in.",
  },
  principals: {
    rule: 'person',
    reason:
      "A person's identity follows their users row; an agent's, a job's or a connector's is the group's.",
    newRow: 'The name of a person just invited, who holds no role yet: their users row says more.',
  },
  sessions: { rule: 'person', reason: 'A sign-in reaches every company its person works in.' },
  users: {
    rule: 'person',
    reason: 'A person is changed where every company they work in is in the request.',
    newRow: 'A person just invited holds no role: their company comes with the role, by its rule.',
  },
  // The caller's own.
  ask_conversations: { rule: 'own', reason: "A conversation with Ask Shakti is its asker's." },
  ask_messages: { rule: 'own', reason: "A message is its conversation's, so its asker's." },
  audit_logs: {
    rule: 'own',
    reason: 'Append-only, in the name of the caller alone; no company when the change has none.',
  },
  idempotency_keys: { rule: 'own', reason: "A caller's own keys." },
  notification_preferences: { rule: 'own', reason: "A person's own settings." },
  push_subscriptions: { rule: 'own', reason: "A person's own browser." },
  saved_views: { rule: 'own', reason: "A person's own saved view." },
  // Customers.
  account_contacts: { rule: 'customer', reason: CUSTOMER },
  accounts: { rule: 'customer', reason: CUSTOMER, newRow: UNSEEN },
  consents: { rule: 'customer', reason: CUSTOMER },
  contact_phones: { rule: 'customer', reason: CUSTOMER },
  contacts: { rule: 'customer', reason: CUSTOMER, newRow: UNSEEN },
  customer_sites: { rule: 'customer', reason: CUSTOMER },
  referral_partners: { rule: 'customer', reason: 'A referral partner is a customer (ADR 0008).' },
  // Suppliers.
  item_vendors: { rule: 'supplier', reason: SUPPLIERS },
  vendor_contacts: { rule: 'supplier', reason: SUPPLIERS },
  vendors: { rule: 'supplier', reason: SUPPLIERS },
};

/**
 * Every function a request role may call that runs with its owner's rights and that writes a table with no company of its own, or
 * writes without looking, itself or through what it calls, at the companies of the request.
 */
export const SHARED_WRITE_DEFINERS: Record<string, SharedWrite> = {
  // The group's records.
  recheck_site_pins: { rule: 'group', reason: 'Every site, after the one PIN code list changed.' },
  take_back_composite_rule: { rule: 'group', reason: TAX },
  take_back_tax_rate: { rule: 'group', reason: TAX },
  tally_connector_register: { rule: 'group', reason: TALLY },
  tally_connector_retire_key: { rule: 'group', reason: TALLY },
  tally_connector_revoke: { rule: 'group', reason: TALLY },
  tally_connector_rotate: { rule: 'group', reason: TALLY },
  tally_release_publish: { rule: 'group', reason: TALLY },
  webhook_replay: {
    rule: 'group_or_company',
    reason: 'A delivery belongs to no company until its handler names one.',
  },
  ingest_source_release: {
    rule: 'company',
    reason:
      'Messages that name a form of a company of the request, never one filed under another company.',
  },
  ingest_source_let_go: {
    rule: 'company',
    reason:
      'Messages that name a form a company of the request disconnected, filed under that company alone.',
  },
  // One company's setting, though the table also holds the group's.
  agent_note_reversal: { rule: 'company', reason: "Demotes the company's own agent setting only." },
  // People.
  reset_two_factor: { rule: 'person', reason: 'An authenticator serves every company.' },
  // The caller's own.
  claim_push_subscription: { rule: 'own', reason: "A person's own browser." },
  set_own_contrast: { rule: 'own', reason: "A person's own display setting." },
  set_own_theme: { rule: 'own', reason: "A person's own display setting." },
  voice_session_open: { rule: 'own', reason: 'A voice session of the caller, in its companies.' },
  // Customers.
  erase_privacy_subject: { rule: 'customer', reason: ERASED },
  merge_customers: { rule: 'customer', reason: CUSTOMER },
  whatsapp_stops_arrived: {
    rule: 'customer',
    reason:
      'Only phones and chats this very transaction wrote as the caller, under their own rules; the STOP on them holds in every company.',
  },
  whatsapp_stops_leave: { rule: 'customer', reason: CUSTOMER },
  record_routed_consent: { rule: 'customer', reason: CUSTOMER },
  unmerge_customers: { rule: 'customer', reason: CUSTOMER },
  // Suppliers.
  import_vendors_undo: { rule: 'supplier', reason: SUPPLIERS },
  // Jobs and connectors.
  close_left_sign_ins: {
    rule: 'platform',
    reason:
      'One sign-in serves every company, so it is closed only once no company in use has the person on its staff list.',
  },
  settle_left_statuses: {
    rule: 'platform',
    reason:
      'Closed already: only the word for why changes, for somebody no company has on its staff list.',
  },
  agent_demotion_check: { rule: 'platform', reason: "Demotes one company's own agent settings." },
  anonymise_stale_chats: {
    rule: 'platform',
    reason: 'The words, files and number of chats of the company named, matched to no customer.',
  },
  anonymise_stale_leads: { rule: 'platform', reason: ERASED },
  forget_phone_push_tokens: { rule: 'platform', reason: 'Phones of people of the company named.' },
  ingest_lead_write: { rule: 'platform', reason: CUSTOMER },
  purge_import_rows: { rule: 'platform', reason: RETENTION },
  record_import_files_deleted: { rule: 'platform', reason: RETENTION },
  record_import_identity_check: { rule: 'platform', reason: RETENTION },
  record_import_purge_failure: { rule: 'platform', reason: RETENTION },
  record_inbound_call: { rule: 'platform', reason: RANG },
  record_knowledge_index: { rule: 'platform', reason: 'The index of a vault file it was given.' },
  record_knowledge_transcript: { rule: 'platform', reason: 'The transcript of a vault recording.' },
  record_missed_call: { rule: 'platform', reason: RANG },
  record_notice_push: { rule: 'platform', reason: 'A push sent to a person of the company named.' },
  record_phone_dnd: { rule: 'platform', reason: CUSTOMER },
  record_playbook_check: { rule: 'platform', reason: 'The conflict check of a playbook rule.' },
  record_voice_session: {
    rule: 'platform',
    reason: 'A voice session may cover several companies, so it is recorded with none.',
  },
  tally_connector_alerted: { rule: 'platform', reason: TALLY },
  tally_heartbeat_write: { rule: 'platform', reason: "The connector's own row." },
  tally_update_report_write: { rule: 'platform', reason: "The connector's own update." },
  webhook_claim: { rule: 'platform', reason: 'A delivery belongs to no company when claimed.' },
  webhook_mark: { rule: 'platform', reason: 'The outcome of a delivery the worker holds.' },
  webhook_purge: { rule: 'platform', reason: RETENTION },
  whatsapp_expire_media: { rule: 'platform', reason: RETENTION },
  whatsapp_media_orphans_record: { rule: 'platform', reason: RETENTION },
  whatsapp_erased_sign: { rule: 'platform', reason: STOPS },
  whatsapp_erased_word: { rule: 'platform', reason: STOPS },
  whatsapp_record_opt_in: { rule: 'platform', reason: STOPS },
  whatsapp_record_opt_out: { rule: 'platform', reason: CUSTOMER },
};

/** A trigger that writes: the tables it may write, in the order of the alphabet, and why it may. */
export interface SharedWriteTrigger {
  writes: readonly string[];
  reason: string;
}

const JOB_COST = 'A cost of a job, filed under the company of the row that caused it.';

/** Every trigger function that writes a table, itself or through what it calls. */
export const SHARED_WRITE_TRIGGERS: Record<string, SharedWriteTrigger> = {
  // Records of the group, or of a company the row does not name.
  log_price_change: {
    writes: ['price_change_log'],
    reason: 'The history of a price, which has no company of its own, as its price list item.',
  },
  knowledge_files_archived: {
    writes: ['knowledge_chunks'],
    reason: 'The search text of the vault file just archived, of the group or of its company.',
  },
  // Leads of every company a shared customer has.
  retention_kept_lapse_merge: {
    writes: ['opportunities'],
    reason:
      'A merge and its undoing change who is judged together, so the leads of both customers are looked at again, in every company.',
  },
  retention_kept_lapse_type: {
    writes: ['opportunities'],
    reason:
      'A dealer who becomes a household is one customer everywhere: no company keeps the leads as a dealer.',
  },
  whatsapp_stop_leaves: {
    writes: ['app.whatsapp_stop_scope'],
    reason: 'The note that the number about to go was looked at, made in the same transaction.',
  },
  drop_anonymised_agent_traces: { writes: ['agent_run_traces'], reason: ERASED },
  drop_anonymised_voice_commands: { writes: ['voice_commands'], reason: ERASED },
  // The company of the row that set it off.
  expense_receipts_release: {
    writes: ['expense_lines'],
    reason: 'The receipts of the claim just turned down are let go: its own lines, in its company.',
  },
  lead_takes_its_work: {
    writes: ['inbox_items', 'tasks'],
    reason: "The open work about the lead that changed team, in the lead's own company.",
  },
  job_budget_on_confirm: { writes: ['job_budgets'], reason: "The budget of the order's own job." },
  job_cost_from_charge: { writes: ['job_cost_entries'], reason: JOB_COST },
  job_cost_from_movement: { writes: ['job_cost_entries'], reason: JOB_COST },
  job_cost_from_warranty: { writes: ['job_cost_entries'], reason: JOB_COST },
  record_team_change: {
    writes: ['team_membership_changes'],
    reason: "The team of the role just saved or taken away, in the role's own company.",
  },
  subsidy_gates_history: {
    writes: ['subsidy_gate_events'],
    reason: 'The history of the gate just moved, under its company.',
  },
  surplus_pool_mirror: {
    writes: ['surplus_pool'],
    reason: "The surplus lots of the movement's own company and item.",
  },
};

const ONE_NUMBER =
  'A number belongs to a shared customer: taking it off empties the link in the chats and calls of every company, which keep the number itself.';
const SAME_PARENT = 'The parent is of one company, and its rows are written with that company.';

/**
 * Every foreign key that deletes or changes rows when the row they point to goes or changes, unless
 * the key holds the company on both sides, which keeps the change inside it.
 */
export const SHARED_WRITE_KEYS: Record<string, string> = {
  ask_messages_conversation_fk: "A conversation takes its own messages with it: its asker's.",
  dispatch_picks_line_fk: SAME_PARENT,
  dispatch_serials_line_fk: SAME_PARENT,
  provider_calls_contact_phone_id_contact_phones_id_fk: ONE_NUMBER,
  reservation_needs_sales_order_line_id_sales_order_lines_id_fk: SAME_PARENT,
  reservations_need_fk: SAME_PARENT,
  whatsapp_stopped_phones_contact_phone_id_contact_phones_id_fk:
    'That a phone stands as stopped goes with the phone, once the STOP is kept another way.',
  whatsapp_threads_contact_phone_id_contact_phones_id_fk: ONE_NUMBER,
};
