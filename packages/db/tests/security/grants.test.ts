import { sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import {
  asMigrator,
  AUTH_TABLES,
  closeDb,
  CONFIG_TABLES,
  CONNECTOR_TABLES,
  OUTBOX_TABLES,
  PERMISSION_SHARED_TABLES,
  PLATFORM_TABLES,
  PRINCIPAL_TABLES,
  RLS_TABLES,
  withoutContext,
} from '../../src/testing/index';
import { BACKUP_CONNECTION_LIMIT, backupRoleProblems } from '../../src/migrate';

afterAll(closeDb);

describe('app_user role (docs/05-database.md §3)', () => {
  it('is not a superuser and cannot bypass RLS', async () => {
    const [row] = await withoutContext<{ rolsuper: boolean; rolbypassrls: boolean }>(
      sql`select rolsuper, rolbypassrls from pg_roles where rolname = current_user`,
    );
    expect(row).toEqual({ rolsuper: false, rolbypassrls: false });
  });

  // The loops below cover only the listed tables. A table missing from the lists would escape
  // every fail-closed and privilege check, so the lists are compared with the catalogue (AUDIT H3).
  it('lists every table in public, and every table there forces RLS', async () => {
    const rows = await withoutContext<{ name: string; enabled: boolean; forced: boolean }>(sql`
      select c.relname as name, c.relrowsecurity as enabled, c.relforcerowsecurity as forced
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relispartition
      order by c.relname
    `);
    expect(rows.map((r) => r.name)).toEqual(
      [
        ...RLS_TABLES,
        ...CONFIG_TABLES,
        ...AUTH_TABLES,
        ...OUTBOX_TABLES,
        ...PRINCIPAL_TABLES,
        ...PLATFORM_TABLES,
        ...PERMISSION_SHARED_TABLES,
        ...CONNECTOR_TABLES,
      ].sort(),
    );
    expect(rows.filter((r) => !r.enabled || !r.forced).map((r) => r.name)).toEqual([]);
  });

  it.each([
    ...RLS_TABLES,
    ...CONFIG_TABLES,
    ...AUTH_TABLES,
    ...OUTBOX_TABLES,
    ...PRINCIPAL_TABLES,
    ...PLATFORM_TABLES,
    ...PERMISSION_SHARED_TABLES,
    ...CONNECTOR_TABLES,
  ])('does not own %s and the table forces RLS', async (table) => {
    const [row] = await withoutContext<{ owner: string; enabled: boolean; forced: boolean }>(sql`
      select pg_get_userbyid(c.relowner) as owner, c.relrowsecurity as enabled, c.relforcerowsecurity as forced
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = ${table}
    `);
    expect(row?.owner).not.toBe('app_user');
    expect(row?.enabled).toBe(true);
    expect(row?.forced).toBe(true);
  });

  /**
   * Append-only ledgers take no update, and price history is written only by its trigger;
   * audit_logs is append-only and written by the runner (insert, never update);
   * consents take a withdrawal only (column grant); series counters are written only by app.next_document_no();
   * user_entity_roles, a kit's components and a pump's curve are replaced as a set
   * (docs/05-database.md §6.1, §6.3).
   */
  const NARROWER: Partial<
    Record<(typeof RLS_TABLES)[number], { i: boolean; u: boolean; d?: boolean }>
  > = {
    price_change_log: { i: false, u: false },
    audit_logs: { i: true, u: false },
    activities: { i: true, u: false },
    // A task changes only its due time and state after the insert.
    tasks: { i: true, u: false },
    // A number comes off a contact through crm.contact.update, which keeps one (ADR 0008).
    contact_phones: { i: true, u: true, d: true },
    // A tag is only archived; a tag on a lead is put on or taken off (DATABASE §6.2).
    tags: { i: true, u: false },
    opportunity_tags: { i: true, u: false, d: true },
    consents: { i: true, u: false },
    document_sequences: { i: false, u: false },
    user_entity_roles: { i: true, u: true, d: true },
    // The role editor replaces a role's grants as a set (admin.role.permissions.set).
    role_permissions: { i: true, u: true, d: true },
    // The seed owns the catalogue and the roles; app_user updates only a role's customised
    // mark, a column-level grant (role-editor.test.ts).
    roles: { i: false, u: false },
    permissions: { i: false, u: false },
    kit_components: { i: true, u: true, d: true },
    pump_curves: { i: true, u: true, d: true },
    users: { i: true, u: false },
    // A saved template is written once; a job and a row update only their working columns,
    // never what the file said (migration 0041); a stored file only its status and the checks'
    // columns (0062, files.test.ts).
    files: { i: true, u: false },
    import_mapping_templates: { i: true, u: false },
    import_jobs: { i: true, u: false },
    import_rows: { i: true, u: false },
    // The PIN code import adds and corrects offices (taluk, district and state only) and its
    // rollback removes the ones it added (pin-codes.test.ts).
    pin_codes: { i: true, u: false, d: true },
    // A sizing is append-only: a new sizing is a new row.
    sizings: { i: true, u: false },
    // A call is append-only: an outcome is never changed, a new call is a new row.
    calls: { i: true, u: false },
    // A target is append-only: setting it again is a new row.
    targets: { i: true, u: false },
    // Written by the trigger on the roles alone, never changed (team-membership.test.ts).
    team_membership_changes: { i: false, u: false },
    // A candidate changes only its state and who decided it; a merge is written only by its
    // definers (DATABASE §4.1).
    duplicate_candidates: { i: true, u: false },
    customer_merges: { i: false, u: false },
    // A lead changes only what the commands change (its stage, owner, team, state, lock, score,
    // referral partner and stamps; column grants, SEC-4), never its customer or company.
    opportunities: { i: true, u: false },
    // A number keeps its company, channel and digits: only its references, verification and the
    // active mark change after the insert (column grants, 0161).
    entity_channels: { i: true, u: false },
    // A quote changes only its state and withdrawal (column grants, 0110 and DOM-4); its lines and
    // versions are append-only.
    quotes: { i: true, u: false },
    quote_lines: { i: true, u: false },
    quote_versions: { i: true, u: false },
    // An order changes only its state, credit hold, release and cancel reason (column grants,
    // 0117); its lines and the dealer credit entries are append-only; a commission is written
    // only by its definers (DATABASE §4.1).
    sales_orders: { i: true, u: false },
    sales_order_lines: { i: true, u: false },
    dealer_terms: { i: true, u: false },
    dealer_outstanding: { i: true, u: false },
    commission_accruals: { i: false, u: false },
    // An agent setting changes its autonomy, cap and switch only; a run is written once; an
    // action changes only its decision, an inbox item only its state (agents.test.ts).
    agent_configs: { i: true, u: false },
    agent_runs: { i: true, u: false },
    agent_actions: { i: true, u: false },
    inbox_items: { i: true, u: false },
    // AU1: a run's trace is written once and never changed; only the daily sweep removes it.
    agent_run_traces: { i: true, u: false },
    // AG3: written once by the Chief, never changed.
    chief_briefings: { i: true, u: false },
    // A vault file changes only its state (indexed again or archived, a column grant, 0123); its
    // chunks are written only by the index job's definer (knowledge.test.ts).
    knowledge_files: { i: true, u: false },
    knowledge_chunks: { i: false, u: false },
    // A directive changes only through its column grants and guard (0161); a conflict check's
    // pair is written by the check's definer, and a person changes only its resolution.
    playbook_directives: { i: true, u: false },
    playbook_conflict_checks: { i: false, u: false },
    // A notice is written only by the notify worker's definer; a person changes its read time
    // alone (notifications.test.ts).
    notifications: { i: false, u: false },
    // An Ask conversation changes only its last-used time and is removed by its person with its
    // messages; a message is written once (ask.test.ts).
    ask_conversations: { i: true, u: false, d: true },
    ask_messages: { i: true, u: false },
    // A profile changes only its settings and presence (column grants, 0125); never deleted.
    caller_profiles: { i: true, u: false },
    // A thread is written by the platform's definers; a person changes only who answers it and
    // whether it waits for a reply (column grants, docs/03-roadmap-appendix/phase2.md §6.1). A
    // message is queued by a person and moved on only by the definers; a template changes only
    // what it says and carries, never its status (column grants; whatsapp.test.ts).
    whatsapp_threads: { i: false, u: false },
    whatsapp_messages: { i: true, u: false },
    whatsapp_templates: { i: true, u: false },
    // A milestone's map changes only its template and whether it is on (column grants, S3).
    whatsapp_milestones: { i: true, u: false },
    // A lead source is written column by column, its sealed Page token never read back; a key
    // keeps its hash and changes only by its revoke (column grants, I1); a lead's facts change
    // only their values.
    ingest_sources: { i: true, u: false },
    ingest_keys: { i: true, u: false },
    lead_qualifications: { i: true, u: false },
    // A provider call is inserted as dialling by the person who dials; after that a person sets
    // only the link to their log (a column grant), and the platform's definers write the rest
    // (0169, provider-calls.test.ts).
    provider_calls: { i: true, u: false },
    // A Co-pilot note is written once by the Co-pilot and never changed (copilot-notes.test.ts).
    copilot_notes: { i: true, u: false },
    // Written only through the voice definers (0190): app_user reads it and nothing more.
    voice_sessions: { i: false, u: false },
    // VC1: a proposal is filed by its person's Command session and changes only its decision
    // (state, decided_at and result_id, column grants); nobody removes one but the anonymisation.
    voice_commands: { i: true, u: false },
    // U1: a vendor and an item link change only their own columns (column grants); contacts are
    // replaced as a set and a link removed when the vendor stops supplying the item; a supplier
    // quote is written once and changes only its withdrawal (column grants).
    vendors: { i: true, u: false },
    vendor_contacts: { i: true, u: false, d: true },
    item_vendors: { i: true, u: false, d: true },
    vendor_quotes: { i: true, u: false },
    // H1: the ledger, its costs, the balances, the serials and the moving average are written
    // only by app.stock_move(), as the table owner (stock-ledger.test.ts).
    serials: { i: false, u: false },
    stock_movements: { i: false, u: false },
    stock_movement_costs: { i: false, u: false },
    stock_balances: { i: false, u: false },
    item_costs: { i: false, u: false },
    // H3: a count changes only its state and stamps (column grants); its lines are written only
    // by the count's definers, and no request role selects their expected quantity
    // (stock-counts.test.ts).
    stock_counts: { i: true, u: false },
    stock_count_lines: { i: false, u: false },
    // J3: a requirement changes only its settings, a document only its unfiling (column grants);
    // an identity document is written once with its document and never changed.
    document_requirements: { i: true, u: false },
    documents: { i: true, u: false },
    identity_documents: { i: true, u: false },
    // J7: an ask closes only as replaced (column grants); a document taken in is written only by
    // the platform's definers.
    document_requests: { i: true, u: false },
    document_intakes: { i: false, u: false },
    // AG2: a late step's alert is raised only by its definer and changes only to be dismissed
    // (column grants).
    project_sla_alerts: { i: false, u: false },
    // R3: a claim changes only its step columns (column grants); its costs are written only by
    // the claim's definers (warranty.test.ts).
    warranty_claims: { i: true, u: false },
    warranty_claim_costs: { i: false, u: false },
    // DP1: a request and an incident change only their step columns, a grievance contact only its
    // own (column grants; privacy.test.ts).
    privacy_requests: { i: true, u: false },
    privacy_incidents: { i: true, u: false },
    privacy_contacts: { i: true, u: false },
    // fu-erase-own: written only by the erasure's definers (privacy-items.test.ts).
    privacy_request_items: { i: false, u: false },
    // TC2: the Tally mirror and the connectors' mappings and cursors are written only by their
    // definers (tally.test.ts).
    tally_connector_companies: { i: false, u: false },
    tally_cursors: { i: false, u: false },
    tally_vouchers: { i: false, u: false },
    tally_purchase_vouchers: { i: false, u: false },
    tally_ledgers: { i: false, u: false },
    tally_snapshots: { i: false, u: false },
    tally_voucher_tombstones: { i: false, u: false },
    tally_refused_rows: { i: false, u: false },
    // U2: a reorder rule, an order and its lines change only their own columns (column grants,
    // the order's guard); a draft's lines and their rates are replaced as a set; a receipt is
    // written once and changes only to reversed; its lines are written once and their rates only
    // by app.goods_receipt_post() (purchase-orders.test.ts).
    reorder_rules: { i: true, u: false, d: true },
    purchase_orders: { i: true, u: false },
    po_lines: { i: true, u: false, d: true },
    po_line_rates: { i: true, u: false, d: true },
    goods_receipts: { i: true, u: false },
    goods_receipt_lines: { i: true, u: false },
    goods_receipt_line_rates: { i: false, u: false },
    // HR1: every update is column by column, so a row keeps its company and person; a holiday
    // comes off the list by its removal; a balance's movements are append-only.
    employees: { i: true, u: false },
    shifts: { i: true, u: false },
    holidays: { i: true, u: false, d: true },
    leave_types: { i: true, u: false },
    leave_requests: { i: true, u: false },
    leave_balances: { i: true, u: false },
    // F4: updates column by column, so a row keeps its company and person; a check-in is
    // append-only; a draft's line is removed by its person.
    attendance_sites: { i: true, u: false },
    attendance_events: { i: true, u: false },
    expense_claims: { i: true, u: false },
    expense_lines: { i: true, u: false, d: true },
    // FN5: job costs and a month's reimbursements are written by their definers alone.
    job_cost_entries: { i: false, u: false },
    expense_reimbursements: { i: false, u: false },
    // FN6: a budget is written by its trigger alone.
    job_budgets: { i: false, u: false },
    // HR3: rules, closed months and the incentive ledger are written by the HR3 definers alone,
    // and never changed but a month's confirmation (incentives.test.ts).
    incentive_rules: { i: false, u: false },
    incentive_rule_slabs: { i: false, u: false },
    incentive_closes: { i: false, u: false },
    incentive_accruals: { i: false, u: false },
    // HR2: a request changes column by column (its decision), so it keeps its person, day, times
    // and reason; a decision on a check-in is append-only.
    regularisations: { i: true, u: false },
    // HR4: a version, its lines and the runs it took are written by the HR4 definers alone and never
    // changed but a version's file being recorded, once (salary-sheets.test.ts).
    salary_sheets: { i: false, u: false },
    salary_sheet_lines: { i: false, u: false },
    salary_sheet_runs: { i: false, u: false },
    attendance_event_reviews: { i: true, u: false },
    // FN1: a proforma changes only its cancel (column grants), its lines and the payment terms are
    // never changed, and an order's milestones are written only through
    // app.record_order_milestones() and change only their waiver (column grants).
    proformas: { i: true, u: false },
    proforma_lines: { i: true, u: false },
    payment_milestone_templates: { i: true, u: false },
    payment_milestones: { i: false, u: false },
    // TC3: links and payments are written only by the reconciliation definers, as the table
    // owner, and never changed (reconciliation.test.ts).
    reconciliation_links: { i: false, u: false },
    payments: { i: false, u: false },
    // FN3: reminders are queued only by app.payment_reminder_queue(), as the table owner.
    payment_reminders: { i: false, u: false },
    // H2: needs and reservations are written only by the reservation definers, as the table
    // owner (reservations.test.ts).
    reservation_needs: { i: false, u: false },
    reservations: { i: false, u: false },
    // D2: every dispatch row is written by the dispatch definers alone (dispatch.test.ts).
    dispatches: { i: false, u: false },
    dispatch_lines: { i: false, u: false },
    dispatch_picks: { i: false, u: false },
    dispatch_serials: { i: false, u: false },
    dispatch_packages: { i: false, u: false },
    delivery_challans: { i: false, u: false },
    eway_bills: { i: false, u: false },
    dispatch_costs: { i: false, u: false },
    // R2: returns and leftover stock are written by the return and leftover definers alone
    // (returns.test.ts).
    stock_returns: { i: false, u: false },
    stock_return_lines: { i: false, u: false },
    stock_return_serials: { i: false, u: false },
    surplus_pool: { i: false, u: false },
    // J1: a project and its steps are made only by app.create_project() and change only in their
    // state columns (column grants); the people on a project are added and removed as a set; a
    // published checklist never changes (projects.test.ts).
    projects: { i: false, u: false },
    project_milestones: { i: false, u: false },
    project_assignments: { i: true, u: false, d: true },
    project_flow_templates: { i: true, u: false },
    // J2: a lender changes only its name and whether it is active; a loan only its state, the
    // sanction, the disbursal, the reference and the rejection (column grants).
    lenders: { i: true, u: false },
    customer_loans: { i: true, u: false },
    // J6: a published checklist and a cost line never change (a correction is a reversal line);
    // an inspection changes only in its decision (column grants; project-qc-costs.test.ts).
    checklists: { i: true, u: false },
    qc_inspections: { i: true, u: false },
    project_cost_lines: { i: true, u: false },
    // FN4: a stock valuation check is never changed; a correction is its next version.
    stock_valuation_checks: { i: true, u: false },
    // J5: a crew changes only its name, lead and archive, a visit only its people, times, state
    // and reasons (column grants); a crew's members and a person's time away are added and
    // removed, never edited (schedule.test.ts).
    crews: { i: true, u: false },
    crew_members: { i: true, u: false, d: true },
    schedule_slots: { i: true, u: false },
    unavailability: { i: true, u: false, d: true },
    // HP1: feedback is sent and never changed or removed (help-feedback.test.ts).
    help_feedback: { i: true, u: false },
    // J4: an application and its gates are opened only by app.open_subsidy_flow() and change only
    // in their stage, the portal's facts and the decisions (column grants); a gate's history is
    // written only by its trigger and never changed (subsidy.test.ts).
    subsidy_applications: { i: false, u: false },
    subsidy_gates: { i: false, u: false },
    subsidy_gate_events: { i: false, u: false },
    // J11: written only by their definers.
    project_handovers: { i: false, u: false },
    cmc_register: { i: false, u: false },
    // J10: a pack is added only by app.request_discom_pack() and made ready only by
    // app.attach_discom_pack() (discom-packs.test.ts).
    discom_packs: { i: false, u: false },
    // J9: an offer is made by the Concierge's tool and picked only through its definer.
    visit_offers: { i: true, u: false },
    // F3: a survey changes only in its answers and state, a photo only in its removal (column
    // grants); a signature is append-only (field-jobs tests).
    surveys: { i: true, u: false },
    survey_photos: { i: true, u: false },
    project_signatures: { i: true, u: false },
  };

  /**
   * Tables selected column by column: `entities`, whose sealed bank account no request role may
   * select (the test below).
   */
  const COLUMN_SELECT: ReadonlySet<string> = new Set([
    'entities',
    'ingest_sources',
    'ingest_keys',
    // H3: every column of a count's line but its expected quantity.
    'stock_count_lines',
  ]);

  it.each(RLS_TABLES)('may select, insert and update %s but never delete', async (table) => {
    const [row] = await withoutContext<{ s: boolean; i: boolean; u: boolean; d: boolean }>(sql`
      select (has_table_privilege('app_user', ${table}, 'SELECT')
              or (${COLUMN_SELECT.has(table)} and has_any_column_privilege('app_user', ${table}, 'SELECT'))) as s,
             has_table_privilege('app_user', ${table}, 'INSERT') as i,
             has_table_privilege('app_user', ${table}, 'UPDATE') as u,
             has_table_privilege('app_user', ${table}, 'DELETE') as d
    `);
    expect(row).toEqual({ s: true, d: false, ...(NARROWER[table] ?? { i: true, u: true }) });
  });

  it('updates users through profile and status columns only; sign-in state stays with the auth module', async () => {
    const [row] = await withoutContext<{
      name: boolean;
      status: boolean;
      email: boolean;
      verified: boolean;
      totp: boolean;
      login: boolean;
    }>(sql`
      select has_column_privilege('app_user', 'users', 'name', 'UPDATE') as name,
             has_column_privilege('app_user', 'users', 'status', 'UPDATE') as status,
             has_column_privilege('app_user', 'users', 'email', 'UPDATE') as email,
             has_column_privilege('app_user', 'users', 'email_verified', 'UPDATE') as verified,
             has_column_privilege('app_user', 'users', 'two_factor_enabled', 'UPDATE') as totp,
             has_column_privilege('app_user', 'users', 'last_login_at', 'UPDATE') as login
    `);
    expect(row).toEqual({
      name: true,
      status: true,
      email: false,
      verified: false,
      totp: false,
      login: false,
    });
  });

  it('holds column privileges only on sessions and none on the other auth tables', async () => {
    const [row] = await withoutContext<{
      s: boolean;
      cs: boolean;
      cu: boolean;
      tok: boolean;
      d: boolean;
    }>(sql`
      select has_table_privilege('app_user', 'sessions', 'SELECT') as s,
             has_any_column_privilege('app_user', 'sessions', 'SELECT') as cs,
             has_any_column_privilege('app_user', 'sessions', 'UPDATE') as cu,
             has_column_privilege('app_user', 'sessions', 'token', 'SELECT') as tok,
             has_table_privilege('app_user', 'sessions', 'DELETE') as d
    `);
    expect(row).toEqual({ s: false, cs: true, cu: true, tok: false, d: false });
    for (const table of ['auth_accounts', 'auth_verifications', 'user_two_factor']) {
      const [priv] = await withoutContext<{ any: boolean; reporter: boolean }>(sql`
        select has_any_column_privilege('app_user', ${table}, 'SELECT') as any,
               has_any_column_privilege('readonly_reporter', ${table}, 'SELECT') as reporter
      `);
      expect(priv, table).toEqual({ any: false, reporter: false });
    }
  });

  it('has request timeouts so a stuck transaction cannot hold locks open', async () => {
    const [row] = await withoutContext<{ s: string; l: string; i: string }>(sql`
      select current_setting('statement_timeout') as s,
             current_setting('lock_timeout') as l,
             current_setting('idle_in_transaction_session_timeout') as i
    `);
    expect(row).toEqual({ s: '30s', l: '10s', i: '30s' });
  });

  it('only the application role may issue document numbers', async () => {
    const [row] = await withoutContext<{ app: boolean; reporter: boolean; pub: boolean }>(sql`
      select has_function_privilege('app_user', 'app.next_document_no(smallint,text,text,text)', 'execute') as app,
             has_function_privilege('readonly_reporter', 'app.next_document_no(smallint,text,text,text)', 'execute') as reporter,
             has_function_privilege('public', 'app.next_document_no(smallint,text,text,text)', 'execute') as pub
    `);
    expect(row).toEqual({ app: true, reporter: false, pub: false });
  });

  it('selects every column of entities but the sealed bank account, as every request role', async () => {
    const rows = await withoutContext<{ role: string; column: string; s: boolean }>(sql`
      select r.role, c.column_name as column,
             has_column_privilege(r.role, 'entities', c.column_name, 'SELECT') as s
        from information_schema.columns c
       cross join (values ('app_user'), ('app_reader'), ('readonly_reporter')) as r(role)
       where c.table_schema = 'public' and c.table_name = 'entities'
       order by 1, 2
    `);
    expect(rows.length).toBeGreaterThan(3 * 10);
    for (const row of rows) {
      expect(row).toEqual({ ...row, s: row.column !== 'bank_json' });
    }
    const [table] = await withoutContext<{ user: boolean; reader: boolean; reporter: boolean }>(sql`
      select has_table_privilege('app_user', 'entities', 'SELECT') as user,
             has_table_privilege('app_reader', 'entities', 'SELECT') as reader,
             has_table_privilege('readonly_reporter', 'entities', 'SELECT') as reporter
    `);
    expect(table).toEqual({ user: false, reader: false, reporter: false });
  });

  it('readonly_reporter may only select', async () => {
    const [row] = await withoutContext<{ s: boolean; i: boolean; d: boolean; bypass: boolean }>(sql`
      select has_any_column_privilege('readonly_reporter', 'entities', 'SELECT') as s,
             has_table_privilege('readonly_reporter', 'entities', 'INSERT') as i,
             has_table_privilege('readonly_reporter', 'entities', 'DELETE') as d,
             (select rolbypassrls from pg_roles where rolname = 'readonly_reporter') as bypass
    `);
    expect(row).toEqual({ s: true, i: false, d: false, bypass: false });
  });
});

describe('database functions and hosted API roles (AUDIT H3, M1, M2)', () => {
  it('every security-definer function searches pg_temp last or nothing at all', async () => {
    const rows = await withoutContext<{ fn: string; path: string | null }>(sql`
      select n.nspname || '.' || p.proname as fn,
             (select substring(c from 'search_path=(.*)') from unnest(p.proconfig) c
               where c like 'search_path=%') as path
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where p.prosecdef and n.nspname in ('app', 'public')
       order by 1
    `);
    expect(rows.length).toBeGreaterThan(0);
    const unsafe = rows.filter(
      (r) => r.path === null || !(r.path === '""' || r.path.endsWith('pg_temp')),
    );
    expect(unsafe).toEqual([]);
  });

  it('no security-definer function is executable by everyone or by reporting', async () => {
    const rows = await withoutContext<{ fn: string; grantee: string }>(sql`
      select n.nspname || '.' || p.proname as fn, coalesce(r.rolname, 'public') as grantee
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
        cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
        left join pg_roles r on r.oid = a.grantee
       where p.prosecdef and n.nspname in ('app', 'public')
         and a.privilege_type = 'EXECUTE'
         and (a.grantee = 0 or r.rolname = 'readonly_reporter')
    `);
    expect(rows).toEqual([]);
  });

  it('every security-definer function, trigger functions included, is closed to everyone and to reporting (final audit)', async () => {
    // Read through the privilege check itself, so a grant inherited through public counts too.
    const rows = await withoutContext<{ fn: string; pub: boolean; reporter: boolean }>(sql`
      select p.oid::regprocedure::text as fn,
             has_function_privilege('public', p.oid, 'EXECUTE') as pub,
             has_function_privilege('readonly_reporter', p.oid, 'EXECUTE') as reporter
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where p.prosecdef and n.nspname in ('app', 'public')
       order by 1
    `);
    expect(rows.map((r) => r.fn)).toContain('app.ensure_account_entity()');
    expect(rows.filter((r) => r.pub)).toEqual([]);
    expect(rows.filter((r) => r.reporter)).toEqual([]);
  });

  it('the customer scope helpers serve write policies only, so reporting may not call them (0050)', async () => {
    const helpers = ['app.account_in_scope(uuid,text)', 'app.contact_in_scope(uuid,text)'];
    for (const fn of helpers) {
      const [row] = await withoutContext<{ app: boolean; reporter: boolean; pub: boolean }>(sql`
        select has_function_privilege('app_user', ${fn}, 'EXECUTE') as app,
               has_function_privilege('readonly_reporter', ${fn}, 'EXECUTE') as reporter,
               has_function_privilege('public', ${fn}, 'EXECUTE') as pub
      `);
      expect(row, fn).toEqual({ app: true, reporter: false, pub: false });
    }
    // no read policy calls them: reads use a plain exists (docs/05-database.md §4.2)
    const readers = await withoutContext<{ policy: string }>(sql`
      select tablename || '.' || policyname as policy from pg_policies
       where cmd in ('SELECT', 'ALL')
         and coalesce(qual, '') || coalesce(with_check, '') ~ '(account|contact)_in_scope'
    `);
    expect(readers).toEqual([]);
  });

  it('no session may create temporary objects', async () => {
    const [row] = await withoutContext<{ app: boolean; pub: boolean }>(sql`
      select has_database_privilege('app_user', current_database(), 'TEMPORARY') as app,
             has_database_privilege('public', current_database(), 'TEMPORARY') as pub
    `);
    expect(row).toEqual({ app: false, pub: false });
  });

  it('the Supabase API roles hold nothing on application tables, sequences or functions', async () => {
    const roles = await withoutContext<{ name: string }>(sql`
      select rolname as name from pg_roles where rolname in ('anon', 'authenticated', 'service_role')
    `);
    for (const { name } of roles) {
      const rows = await withoutContext<{ obj: string }>(sql`
        select c.relname as obj from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relkind in ('r', 'p', 'S', 'v')
           and (has_table_privilege(${name}, c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
                or (c.relkind = 'S' and has_sequence_privilege(${name}, c.oid, 'USAGE')))
        union all
        select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'app' and has_function_privilege(${name}, p.oid, 'EXECUTE')
           and has_schema_privilege(${name}, 'app', 'USAGE')
      `);
      expect({ role: name, objects: rows.map((r) => r.obj) }).toEqual({ role: name, objects: [] });
    }
  });
});

describe('app_reader role (docs/05-database.md §3, docs/03-roadmap-appendix/phase1.md §5.2)', () => {
  it('logs in, cannot bypass RLS, is no superuser and reads only, as its own setting', async () => {
    const [row] = await withoutContext(sql`
      select r.rolcanlogin as login, r.rolsuper as super, r.rolbypassrls as bypass,
             r.rolcreaterole as createrole, r.rolcreatedb as createdb,
             (select array_agg(s order by s) from pg_db_role_setting d, unnest(d.setconfig) s
               where d.setrole = r.oid and d.setdatabase = 0) as settings
        from pg_roles r where r.rolname = 'app_reader'
    `);
    expect(row).toEqual({
      login: true,
      super: false,
      bypass: false,
      createrole: false,
      createdb: false,
      settings: [
        'default_transaction_read_only=on',
        'idle_in_transaction_session_timeout=30s',
        'lock_timeout=10s',
        'statement_timeout=30s',
      ],
    });
  });

  it('selects exactly what app_user selects, table by table and column by column, and writes nothing', async () => {
    const rows = await withoutContext<{
      table: string;
      app: boolean;
      reader: boolean;
      appAny: boolean;
      readerAny: boolean;
      write: boolean;
    }>(sql`
      select c.relname as table,
             has_table_privilege('app_user', c.oid, 'SELECT') as app,
             has_table_privilege('app_reader', c.oid, 'SELECT') as reader,
             has_any_column_privilege('app_user', c.oid, 'SELECT') as "appAny",
             has_any_column_privilege('app_reader', c.oid, 'SELECT') as "readerAny",
             has_table_privilege('app_reader', c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
               or has_any_column_privilege('app_reader', c.oid, 'INSERT, UPDATE, REFERENCES') as write
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relispartition
       order by 1
    `);
    expect(rows.length).toBeGreaterThan(30);
    for (const r of rows) {
      expect({ table: r.table, reader: r.reader, readerAny: r.readerAny, write: r.write }).toEqual({
        table: r.table,
        reader: r.app,
        readerAny: r.appAny,
        write: false,
      });
    }
    const columns = await withoutContext<{ column: string; app: boolean; reader: boolean }>(sql`
      select a.attname as column,
             has_column_privilege('app_user', 'sessions', a.attname, 'SELECT') as app,
             has_column_privilege('app_reader', 'sessions', a.attname, 'SELECT') as reader
        from pg_attribute a
       where a.attrelid = 'public.sessions'::regclass and a.attnum > 0 and not a.attisdropped
    `);
    expect(columns.find((c) => c.column === 'token')).toMatchObject({ app: false, reader: false });
    for (const c of columns)
      expect({ column: c.column, reader: c.reader }).toEqual({ column: c.column, reader: c.app });
  });

  it('every policy that lets app_user select names app_reader too', async () => {
    const missing = await withoutContext<{ policy: string }>(sql`
      select tablename || '.' || policyname as policy from pg_policies
       where cmd in ('SELECT', 'ALL') and 'app_user' = any (roles) and not 'app_reader' = any (roles)
    `);
    expect(missing).toEqual([]);
  });

  it('may call only the definers a read needs, and none that writes', async () => {
    const rows = await withoutContext<{ fn: string }>(sql`
      select p.oid::regprocedure::text as fn
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where p.prosecdef and n.nspname in ('app', 'public')
         and has_function_privilege('app_reader', p.oid, 'EXECUTE')
       order by 1
    `);
    expect(rows.map((r) => r.fn)).toEqual([
      // A customer's orders for whoever dispatches for the company, ids only (beside the four of
      // `/orders` without prices below).
      'app.account_orders_without_prices(smallint,uuid,integer)',
      // The thread an agent's run is bound to, which the customer, lead, task and Playbook read
      // policies ask (A3).
      // Whether the group's daily limit of an assistant is spent, yes or no.
      'app.agent_group_limits_spent()',
      'app.agent_thread_binding()',
      // The hourly jobs check's counts for the Phase 2 alerts, the workers principal's only (G2).
      'app.alert_counts()',
      // HR2: the approved leave days, a person's or the lists' people's facts, whether a team reader
      // manages a person (the check-ins', requests' and reviews' policies) and the team roster.
      'app.attendance_leave_days(uuid[],date,date)',
      'app.attendance_manages(uuid)',
      'app.attendance_people(uuid[])',
      'app.attendance_person(uuid)',
      'app.attendance_roster(smallint,text,uuid,integer,date)',
      // A customer's opt-out by the dial rules, for the queue, the leads list and Show number (E1).
      'app.call_opt_out(uuid)',
      // A caller profile is read by its person and by whoever manages them, and the converters
      // page lists the people of a manager's scope (0125).
      'app.caller_profile_manages(uuid,smallint)',
      'app.caller_profile_people(smallint)',
      // D2: the delivery challan's print loader of the render worker.
      'app.challan_for_print(uuid)',
      // When a lead's Co-pilot brief was last asked for or started, for its panel (A2, 0194).
      'app.copilot_brief_started_at(smallint,uuid,timestamp with time zone,interval)',
      // Yes or no: whether an erasure of one of a customer's people waits for an open order.
      'app.customer_erasure_waits(uuid)',
      // R2: what of an item stays with a customer of an order or dispatch, the one bound of a
      // return and a leftover, read by the return source's screen.
      'app.customer_item_left(uuid,uuid,uuid)',
      'app.customer_search_ids(text,text,integer)',
      // The record search's candidates, for people only: ids, by each table's read rule.
      'app.customer_search_ranked(text,real,text,integer)',
      // The dealer credit screen's figures, the one place the exposure is worked out (0117).
      'app.dealer_credit_position(smallint,uuid,uuid)',
      // The same for every dealer of the companies at once, for the dealers' list and Accounts' home.
      'app.dealer_credit_positions(integer[],uuid[])',
      // The limit and dues of a dealer, for the person who may make the dealer's order.
      'app.dealer_order_credit(smallint,uuid)',
      // TC3: whether a dealer's outstanding comes from its ledger in Tally.
      'app.dealer_outstanding_from_tally(smallint,uuid)',
      // What a dial is checked against, for the workspaces' plan of a call (0161).
      'app.dial_facts(uuid,uuid)',
      // J10: a pack for the electricity company, the render worker's print loader.
      'app.discom_pack_for_print(uuid)',
      // What a pack would lack, before it is made, for a person who could open it (phase4.md §8.3).
      'app.discom_pack_preview(uuid)',
      // J8: a dispatch's DCR serial check for its sheet, for its stock readers and dispatchers.
      'app.dispatch_dcr_problems(uuid)',
      // The Dispatch list's search, by number, order or customer, for the page's readers.
      'app.dispatch_find_ids(text,integer,real,smallint,text[],integer)',
      // D2: whether a dispatch needs an e-way bill, never its value (a transfer's is a cost).
      'app.dispatch_needs_eway(uuid)',
      // D2: the order a dispatch is for and where it goes, read by its dispatchers.
      'app.dispatch_order_facts(uuid[])',
      'app.dispatch_search_ids(text,integer,integer)',
      // Whether Accounts has something to see to before a dispatch leaves, for the store: a yes
      // or a no, never what it is.
      'app.dispatch_waits_on_accounts(uuid)',
      // J7: what the platform's worker reads of a document taken in, between its steps.
      'app.document_intake_facts(uuid)',
      // J3: the completeness check a step's guard asks, counting documents its caller cannot read.
      'app.documents_missing(smallint,uuid,uuid,text,text)',
      // DP1: a company's privacy exports to remove, with their keys, the worker principal's only.
      'app.due_privacy_exports(smallint,integer)',
      // An Executive's bank account form and the print loader.
      // What HR is told of a person's sign-in before it marks them as left.
      'app.employee_leaving(uuid)',
      'app.entity_bank_envelope(smallint)',
      // DP1: the companies holding a file an erasure deleted whose bytes are due, the worker's only.
      'app.erased_file_entities()',
      // FN5: whether a team approver manages a claim's person (the claims' read policy), and the
      // person behind each claim the caller reads (the approvers' lists).
      'app.expense_claimants(uuid[])',
      'app.expense_managed_employees()',
      'app.expense_manages(uuid)',
      // DP1: the companies holding a privacy export to remove, the worker principal's only.
      'app.expired_privacy_export_entities()',
      // G4: the hourly jobs check's counts for the Phase 4 alerts, the workers principal's only.
      'app.field_alert_counts(timestamp with time zone,integer)',
      // J3: a customer document is read by its uploader until it is filed
      // (files_customer_document_read).
      'app.file_is_filed(uuid)',
      // J3: a file any document named as sensitive stays sensitive (files_customer_document_read,
      // documents.document.file).
      'app.file_is_sensitive(uuid)',
      // G5: the hourly jobs check's counts for the Phase 5 alerts, the workers principal's only.
      'app.finance_alert_counts()',
      // HR1: whether an employee's manager is the caller, for the employees policy.
      // J11: the handover kit's print loader of the render worker.
      'app.handover_kit_for_print(uuid)',
      // What the kit would lack, asked by a person who could open it (phase4.md §9.1).
      'app.handover_kit_gaps(uuid)',
      'app.hr_manages(uuid)',
      // HR1: a person's own manager's name, for their own page.
      'app.hr_own_manager_name(uuid)',
      // HR3: what a statement shows of the accruals the reader reads, and the payees it names.
      'app.incentive_accrual_details(smallint,uuid[])',
      // HR3: the months the daily close still owes, read on the read-only pool for the platform
      // (hr.incentives.process, checked inside).
      'app.incentive_months_due(smallint,integer)',
      'app.incentive_payees(smallint,uuid[],uuid[])',
      // The ingest lookups of a form, its sealed Page token and a website key, which the lead
      // handlers and the website route ask as queries (I1).
      'app.ingest_key_find(text)',
      // What became of the leads that waited for a form, for the page that connected it.
      'app.ingest_source_outcomes(uuid,uuid[])',
      'app.ingest_source_token(uuid)',
      'app.ingest_source(text,text)',
      // F3: the deliveries of the caller's own jobs, with what was issued on each.
      'app.job_dispatches(uuid[])',
      // Where a published vault file of the whole group is kept, signed as its page opens it.
      'app.knowledge_group_upload(uuid)',
      // Q1: what a sheet of QR labels prints, read by the render worker.
      'app.labels_for_print(text,uuid[])',
      'app.lead_search_ids(text,boolean,text,integer)',
      // HR1: whether an Executive who typed a request for leave is the only one who may approve it.
      // Whether the leave HR is about to cancel stands on the visit schedule, and which companies
      // hold a person's leave, the worker's only.
      'app.leave_on_schedule(uuid)',
      'app.leave_sole_approver(uuid)',
      // The leave a company's schedulers list as time away, from today on.
      'app.leave_under_way(smallint)',
      // Who left and can still sign in, for whoever manages people; one of them for a notice.
      'app.left_person(uuid,date)',
      'app.left_sign_ins(date,timestamp with time zone)',
      // A quote's or an order's availability per line, status only without inventory.stock.read
      // (H2).
      'app.line_availability(text,uuid)',
      // Whose sign-in the last night closed, for the Executives and HR.
      'app.night_closed_sign_ins(timestamp with time zone)',
      // R2: whether an order still has goods out (a dispatch not yet delivered, or anything
      // delivered still with the customer), the order page's Cancel order.
      'app.order_dispatch_active(uuid)',
      // FN1: whether a reader reads an order's money (the proforma and milestone policies), and the
      // dispatch's payment gate.
      'app.order_dispatch_payment_gate(uuid)',
      'app.order_finance_readable(uuid)',
      // An order's lines without a price, for whoever dispatches it (with its list and search below).
      'app.order_history_without_prices(uuid)',
      'app.order_lines_without_prices(uuid)',
      // J2: an order's loan gates, read by the order's Loan tab, the dispatch guard (J8) and the
      // payment milestones (FN1, also by the platform planning them).
      'app.order_loan_gate(uuid)',
      'app.order_page_without_prices(smallint,text,boolean,text,timestamp with time zone,uuid,integer)',
      // The ⌘K and /orders search's candidate orders (RPT-03).
      'app.order_search_ids(text,text,integer)',
      'app.order_search_without_prices(text,integer)',
      'app.order_view_counts_without_prices(smallint,text,boolean,uuid[],text)',
      'app.order_view_without_prices(text,smallint,text,boolean,uuid[],text,timestamp with time zone,uuid,integer)',
      'app.orders_without_prices(uuid[])',
      'app.outbox_health(timestamp with time zone,uuid,integer)',
      // A company's package label files past their 30 days, which the hourly files sweep deletes,
      // the worker's only.
      'app.package_labels_due(text,timestamp with time zone,integer)',
      // Whether a pair of customers can be joined only with a company outside the request, for the
      // pair's page.
      'app.pair_needs_other_company(uuid,uuid)',
      // FN3: the milestones the daily reminder job reads on the read-only pool for the platform
      // (finance.reminders.process, checked inside).
      'app.payment_reminders_due(smallint,date,smallint[],uuid,integer)',
      // DP1: a company's files an erasure deleted whose bytes are due, the worker's only.
      'app.pending_erased_files(smallint,integer,uuid[])',
      // Which of a company's people can go on no visit any more, for the schedule and its forms.
      'app.people_not_going(smallint,uuid[])',
      // Whom a staff list has back, for People and the question about who left.
      'app.people_on_staff(uuid[],date)',
      'app.person_leave_companies(uuid)',
      // Whether a number is on the do-not-disturb list by any record that holds it, for the lists.
      'app.phone_on_dnd(uuid)',
      // Which recordings on a timeline page its reader may play (T3, 0171).
      'app.playable_recordings(uuid[])',
      // The quote builder's lines' availability before the quote is made (H2).
      'app.preview_availability(smallint,jsonb)',
      // DP1: a person's records for their export, the worker principal's only.
      // What an erasure asks about, by kind, id, company and day.
      'app.privacy_copy_chats(smallint,uuid)',
      'app.privacy_erasure_items(smallint,uuid)',
      // What the question before an erasure says of the customers joined into the person's.
      'app.privacy_erasure_joined(smallint,uuid)',
      'app.privacy_export_records(smallint,uuid,uuid)',
      // Yes or no: whether an erasure about a lead must name the person instead.
      'app.privacy_lead_has_several(smallint,uuid)',
      // FN1: the proforma print loader of the render worker.
      'app.proforma_for_print(uuid)',
      // J1: the customer and village of the projects a caller reads, the `own` predicate the
      // project read policies ask, and the documents a step still needs.
      // F3: the customer's phone's last four digits and the manager's name.
      'app.project_contacts(uuid[])',
      'app.project_customers(uuid[])',
      // J8: a project's DCR serial check for `material.delivered`, for the project's readers.
      'app.project_dcr_problems(uuid)',
      // J11: the Handover tab's installed serials and its two WhatsApp messages.
      'app.project_handover_serials(uuid)',
      'app.project_is_mine(uuid)',
      'app.project_milestone_sends(uuid)',
      'app.project_missing_documents(uuid,text)',
      // J6: whether a step's quality check lets it be marked done (the QC tab and the step's guard).
      'app.project_qc_signed_off(uuid,text)',
      'app.project_search_ids(text,real,integer)',
      // Whether the goods of many projects left the hub, and the papers their steps still need.
      'app.projects_goods(uuid[])',
      'app.projects_missing_documents(uuid[])',
      // DP1: the grievance contacts the client published, for the public notice and landing page,
      // asked with no principal.
      'app.published_grievance_contacts()',
      'app.purchase_order_search_ids(text,integer)',
      // The quote print loader of the render worker (0110).
      'app.quote_for_print(uuid)',
      // The ⌘K search's candidate quotes (0110).
      'app.quote_search_ids(text,integer)',
      // TC3: the orders a Tally voucher could belong to, for the review queue.
      'app.recon_candidates(smallint,text,text)',
      // The catalogue and GST rates screens ask it before they offer a change (0072).
      'app.request_covers_group()',
      // A company's replaced proof pages and guides the hourly files sweep deletes again, the
      // worker's only.
      'app.retired_files_due(text,timestamp with time zone,integer)',
      // The search of Returns and leftovers by a customer's name, for whom its rows name them.
      'app.returned_from_customer(text)',
      // HR4: a month's people, attendance facts and money for the sheet for the CA, a version's
      // claims and where the months begin, each with hr.export for the company, checked inside.
      'app.salary_sheet_attendance(smallint,date)',
      'app.salary_sheet_claims(uuid)',
      'app.salary_sheet_first_month(smallint)',
      'app.salary_sheet_money(smallint,date)',
      'app.salary_sheet_people(smallint,date)',
      // J5: when the people on a visit are busy, and where the board's projects are.
      'app.schedule_busy(uuid[],timestamp with time zone,timestamp with time zone)',
      'app.schedule_site_points(uuid[])',
      // Integration Health and the hourly check read each scheduled job's last run (audit 2026-10).
      'app.scheduled_jobs()',
      // Why nobody reviewed a sizing outside its limits, for the lead's readers.
      'app.sizing_review_gap(uuid)',
      // And the chats matched to no customer, which the same dry run counts.
      'app.stale_chats(smallint,integer,integer)',
      // The retention job's dry run counts a company's stale leads on the reader pool, as the
      // worker (lead-anonymise.test.ts); the anonymisation itself is app_user's alone.
      'app.stale_leads(smallint,integer,timestamp with time zone,uuid,integer)',
      // The sweep of abandoned uploads asks which companies to visit, as the worker
      // (pin-codes.test.ts).
      'app.stale_upload_entities(integer)',
      // STATUS: the chat's customer's own quotes and orders, read by the platform (S3).
      'app.status_summary(uuid)',
      // G3: the hourly jobs check's counts for the Phase 3 alerts, the workers principal's only.
      'app.stock_alert_counts(integer,integer)',
      // H3: a stock count's sheet for its counter, its progress, and its review for the Inventory
      // Manager, each checking its grant (stock-counts.test.ts).
      'app.stock_count_bins(uuid)',
      // H3: the blind-counting policies on the stock tables (owner, question B), and in which of
      // the request's companies the counts are blind to the caller (vs-stock).
      'app.stock_count_blind()',
      'app.stock_count_hidden(smallint,uuid,uuid)',
      'app.stock_count_hides(smallint,uuid)',
      'app.stock_count_hub(uuid)',
      'app.stock_count_progress(uuid)',
      'app.stock_count_review(uuid)',
      'app.stock_count_sheet(uuid)',
      // F2: the sites of the projects in the field app's working set, read by the pull.
      'app.sync_project_sites(uuid[])',
      // TC2: a Tally connector's own keys and companies, its cursor, and the stored vouchers a
      // snapshot or a batch is compared with, which its routes read as queries.
      // TC3: whether a company has synced from Tally, for the dealer credit screen.
      'app.tally_company_synced(smallint)',
      'app.tally_connector_alerts()',
      'app.tally_connector_auth(uuid)',
      'app.tally_cursor(smallint,text)',
      // TC4: the latest connector release, which the release and heartbeat routes read as a query.
      'app.tally_release_latest()',
      'app.tally_vouchers_known(smallint,text,text[])',
      // The targets' progress: a person's own figures, or the company's to its managers.
      'app.target_actuals(smallint,timestamp with time zone,timestamp with time zone,uuid[])',
      // Whether a person is in a team now and may be set a target (the targets' policies, 0125).
      'app.target_caller_in_team(uuid,smallint,uuid)',
      'app.target_caller_ok(uuid,smallint,uuid)',
      // A team's figures: the work done while a person was in it (team-membership.test.ts).
      'app.team_actuals(smallint,uuid,timestamp with time zone,timestamp with time zone)',
      // The GST rates and splits no paper carries, which Prices and tax offers to take back.
      'app.unused_tax_rows()',
      'app.user_is_active(uuid)',
      // Whether every company of a person is being viewed, for People (ADR 0016).
      'app.user_roles_outside_request(uuid)',
      // A vault upload is read with a vault file the reader may read (files_knowledge_read, 0123).
      'app.vault_upload_readable(uuid)',
      // The cancelled visits a customer may still wait for, and a visit they expect otherwise or were
      // told nothing of, read before the visit worker writes to them or asks for a call.
      'app.visit_acts_waiting(smallint,uuid,timestamp with time zone)',
      // Whether a customer would hear of a visit booked now, asked before a person books one.
      'app.visit_booked_check(smallint,uuid)',
      'app.visit_booking_untold(smallint,uuid,uuid)',
      // Whether a customer would hear of a cancelled visit, asked before a person cancels one.
      'app.visit_cancel_check(smallint,uuid,uuid)',
      // What the customer was told of cancelled visits, read before the visit worker writes to them.
      'app.visit_messages_told(smallint,uuid,uuid[])',
      // The projects with a cancelled visit a customer may still wait for, for the hourly sweep.
      'app.visit_projects_waiting(smallint,uuid,integer)',
      // J9: the Concierge's own customer's projects waiting for a visit, read with its run's facts.
      'app.visit_projects()',
      // Which of the assistant's replies about a visit can no longer be sent (the Agent Inbox).
      'app.visit_replies_of_ended_projects(uuid[])',
      // Talk to Shakti's spend, the sums only, for whoever reads the agents' runs.
      'app.voice_spend(timestamp with time zone,timestamp with time zone)',
      // Whose each warranty claim is, and the claims a customer's name finds, for the claims' readers.
      'app.warranty_claim_customers(uuid[])',
      'app.warranty_claims_of_customer(text)',
      // Integration Health's webhook counts and failed rows (P5).
      'app.webhook_health(integer)',
      // The company of a WhatsApp delivery, and the companies of a template, found before the
      // handler acts in one company's request (W1).
      'app.whatsapp_channel_entity(text,text)',
      // A pressed button's chat, number and payload, read before the platform answers it (S3).
      'app.whatsapp_inbound_facts(uuid)',
      // What a milestone of a quote or an order carries, read before it is queued (S3).
      'app.whatsapp_milestone_subject(smallint,text,text,uuid,uuid,uuid)',
      // What a message carries beyond its values (a quote's buttons and PDF, a code), read before
      // the worker takes it (S3).
      'app.whatsapp_send_extras(uuid)',
      // What the messaging worker checks before a send, read before it takes the message (W1).
      'app.whatsapp_send_facts(uuid)',
      'app.whatsapp_template_entities(text,text)',
      // Whether a thread's number opted out, for the thread and the composer (W1).
      'app.whatsapp_thread_opted_out(uuid)',
      // The messages that wait on a number out of use, which the hourly sweep refuses.
      'app.whatsapp_waiting_out_of_use(smallint,uuid,integer)',
      // The messages a worker took and never answered for, which the same sweep settles.
      'app.whatsapp_waiting_unanswered(smallint,uuid,integer)',
    ]);
  });

  it('owns nothing and holds no sequence', async () => {
    const [row] = await withoutContext<{ owned: number; sequences: number }>(sql`
      select (select count(*)::int from pg_class c where c.relowner = 'app_reader'::regrole) as owned,
             (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
               where n.nspname = 'public'
                 and case when c.relkind = 'S'
                          then has_sequence_privilege('app_reader', c.oid, 'USAGE, UPDATE')
                          else false end) as sequences
    `);
    expect(row).toEqual({ owned: 0, sequences: 0 });
  });
});

describe('app_backup role (docs/05-database.md §3, §10)', () => {
  it('logs in and reads past the policies, starts read-only, holds two sessions and is nothing more', async () => {
    const [row] = await withoutContext(sql`
      select r.rolcanlogin as login, r.rolsuper as super, r.rolbypassrls as bypass,
             r.rolcreaterole as createrole, r.rolcreatedb as createdb,
             r.rolreplication as replication, r.rolconnlimit as limit,
             (select array_agg(s order by s) from pg_db_role_setting d, unnest(d.setconfig) s
               where d.setrole = r.oid and d.setdatabase = 0) as settings,
             (select count(*)::int from pg_auth_members m where m.member = r.oid) as memberships
        from pg_roles r where r.rolname = 'app_backup'
    `);
    expect(row).toEqual({
      login: true,
      super: false,
      bypass: true,
      createrole: false,
      createdb: false,
      replication: false,
      limit: BACKUP_CONNECTION_LIMIT,
      settings: ['default_transaction_read_only=on'],
      memberships: 0,
    });
  });

  it('selects every table and sequence of the BOS, partitions too, and writes none', async () => {
    const rows = await withoutContext<{ name: string; read: boolean; write: boolean }>(sql`
      select n.nspname || '.' || c.relname as name,
             has_table_privilege('app_backup', c.oid, 'SELECT') as read,
             case when c.relkind = 'S' then has_sequence_privilege('app_backup', c.oid, 'USAGE, UPDATE')
                  else has_table_privilege('app_backup', c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
                       or has_any_column_privilege('app_backup', c.oid, 'INSERT, UPDATE, REFERENCES') end
               as write
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname in ('public', 'app', 'audit_archive', 'audit_partitions', 'crm_partitions',
                           'messaging_partitions', 'drizzle')
         and c.relkind in ('r', 'p', 'S')
         and not exists (select 1 from pg_depend d
                          where d.objid = c.oid and d.deptype = 'e')
       order by 1
    `);
    expect(rows.length).toBeGreaterThan(50);
    expect(rows.filter((r) => !r.read).map((r) => r.name)).toEqual([]);
    expect(rows.filter((r) => r.write).map((r) => r.name)).toEqual([]);
    // The monthly partitions are among them, and the migrations' own record.
    expect(rows.some((r) => r.name.startsWith('audit_partitions.'))).toBe(true);
    expect(rows.map((r) => r.name)).toContain('messaging_partitions.whatsapp_messages_default');
    expect(rows.map((r) => r.name)).toContain('drizzle.__drizzle_migrations');
  });

  it('reads a table made later by the migrator, through the default privileges', async () => {
    // Made in a transaction that is rolled back, so nothing of the probe stays.
    const rollBack = new Error('roll the probe back');
    let read: boolean | undefined;
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`create table audit_partitions.backup_probe (id int)`;
        await tx`create table messaging_partitions.backup_probe (id int)`;
        const [row] = await tx<{ read: boolean }[]>`
          select has_table_privilege('app_backup', 'audit_partitions.backup_probe', 'SELECT')
             and has_table_privilege('app_backup', 'messaging_partitions.backup_probe', 'SELECT') as read`;
        read = row?.read;
        throw rollBack;
      }),
    ).catch((error: unknown) => {
      if (error !== rollBack) throw error;
    });
    expect(read).toBe(true);
  });

  it('may call no security-definer function', async () => {
    const rows = await withoutContext<{ fn: string }>(sql`
      select p.oid::regprocedure::text as fn
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where p.prosecdef and n.nspname in ('app', 'public')
         and has_function_privilege('app_backup', p.oid, 'EXECUTE')
    `);
    expect(rows).toEqual([]);
  });

  it('is read back as made, and the migrator stops on a role granted it or a changed attribute', async () => {
    const rollBack = new Error('roll the probe back');
    const seen: Record<string, string[]> = {};
    await asMigrator(async (m) => {
      seen.asMade = await backupRoleProblems(m);
      await m
        .begin(async (tx) => {
          // Through such a grant the app would read past every policy.
          await tx`grant app_backup to app_user`;
          seen.granted = await backupRoleProblems(tx);
          throw rollBack;
        })
        .catch((error: unknown) => {
          if (error !== rollBack) throw error;
        });
      await m
        .begin(async (tx) => {
          await tx`alter role app_backup connection limit 5`;
          seen.limit = await backupRoleProblems(tx);
          throw rollBack;
        })
        .catch((error: unknown) => {
          if (error !== rollBack) throw error;
        });
      await m
        .begin(async (tx) => {
          await tx`alter role app_backup nobypassrls`;
          seen.bypass = await backupRoleProblems(tx);
          throw rollBack;
        })
        .catch((error: unknown) => {
          if (error !== rollBack) throw error;
        });
    });
    expect(seen).toEqual({
      asMade: [],
      granted: ['app_user is a member of app_backup'],
      limit: [`app_backup's connection limit is 5, not ${String(BACKUP_CONNECTION_LIMIT)}`],
      bypass: ['app_backup lacks bypassrls, so a copy would miss rows'],
    });
  });
});
