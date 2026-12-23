/**
 * Who may write a record that more than one company uses, or that belongs to none (ADR 0016,
 * ADR 0008, docs/07-security.md §3.2). `packages/db/tests/security/shared-writes.test.ts` finds the
 * tables and the definers in the database's own catalogue and fails until each stands here with its
 * rule and its reason, then holds each table's policies to its rule.
 * `packages/domain/tests/security/shared-writes.test.ts` does the same for the commands.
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
   * A table whose insert policy asks for the permission alone, and why a new row reaches nobody.
   */
  newRow?: string;
  /**
   * A gap another branch closes: its rule is not checked until that branch merges, when this line
   * goes.
   */
  closedBy?: 'fix/fu-test-suites';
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
    closedBy: 'fix/fu-test-suites',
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
  // One company's, reached through its parent.
  project_milestones: {
    rule: 'company',
    reason: 'A milestone is written through its project, which the reader sees in its company.',
  },
  // People.
  mobile_devices: {
    rule: 'person',
    reason: "A person's phone: signed out by them, or from a company they work in.",
  },
  principals: {
    rule: 'person',
    reason:
      "A person's identity follows their users row; an agent's, a job's or a connector's is the group's.",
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
 * Every security definer a request role may call that writes a table with no company of its own, or
 * writes without looking, itself or through what it calls, at the companies of the request.
 */
export const SHARED_WRITE_DEFINERS: Record<string, SharedWrite> = {
  // The group's records.
  recheck_site_pins: { rule: 'group', reason: 'Every site, after the one PIN code list changed.' },
  tally_connector_register: { rule: 'group', reason: TALLY, closedBy: 'fix/fu-test-suites' },
  tally_connector_retire_key: { rule: 'group', reason: TALLY, closedBy: 'fix/fu-test-suites' },
  tally_connector_revoke: { rule: 'group', reason: TALLY, closedBy: 'fix/fu-test-suites' },
  tally_connector_rotate: { rule: 'group', reason: TALLY, closedBy: 'fix/fu-test-suites' },
  tally_release_publish: { rule: 'group', reason: TALLY, closedBy: 'fix/fu-test-suites' },
  webhook_replay: {
    rule: 'group_or_company',
    reason: 'A delivery belongs to no company until its handler names one.',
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
  erase_privacy_subject: { rule: 'customer', reason: CUSTOMER },
  merge_customers: { rule: 'customer', reason: CUSTOMER },
  record_routed_consent: { rule: 'customer', reason: CUSTOMER },
  unmerge_customers: { rule: 'customer', reason: CUSTOMER },
  // Suppliers.
  import_vendors_undo: { rule: 'supplier', reason: SUPPLIERS },
  // Jobs and connectors.
  agent_demotion_check: { rule: 'platform', reason: "Demotes one company's own agent settings." },
  anonymise_stale_leads: { rule: 'platform', reason: CUSTOMER },
  forget_phone_push_tokens: { rule: 'platform', reason: 'Phones of people of the company named.' },
  ingest_lead_write: { rule: 'platform', reason: CUSTOMER },
  purge_import_rows: { rule: 'platform', reason: RETENTION },
  record_import_files_deleted: { rule: 'platform', reason: RETENTION },
  record_import_identity_check: { rule: 'platform', reason: RETENTION },
  record_import_purge_failure: { rule: 'platform', reason: RETENTION },
  record_knowledge_index: { rule: 'platform', reason: 'The index of a vault file it was given.' },
  record_knowledge_transcript: { rule: 'platform', reason: 'The transcript of a vault recording.' },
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
  whatsapp_record_opt_out: { rule: 'platform', reason: CUSTOMER },
};
