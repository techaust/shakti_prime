// Synthetic rows for the role × company visibility matrix (docs/07-security.md §11 item 1), written
// with the migrator connection: for every company one row in each table of ENTITY_TABLES, one
// customer shared by companies 1 and 2 (ADR 0008), and the group-wide rows (`entity_id null`) of
// the tables that allow them. Fixed ids so the fixture is re-creatable, except the audit rows,
// and the timeline rows, which are append-only and get new ids each run. Values are test data,
// never copy.
// `user_entity_roles` is the one table whose policy also shows the caller's own rows in any
// company (0049), so the owner holds a role in every company, as does a second person.
import { AGENT_PRINCIPAL_IDS, newId, SYSTEM_WORKERS_PRINCIPAL_ID } from '@shakti/contracts';
import { ALL_ENTITY_IDS } from '../../seeds/entities';
import { PIPELINE_SEED, stageId } from '../../seeds/pipelines';
import { tierId } from '../../seeds/price-tiers';
import { roleId } from '../../seeds/roles';
import { asMigrator, type ENTITY_TABLES } from './index';
import { clearTeamChanges } from './team-history';

/** Prefix for fixture ids; four hex characters follow. */
export const ENTITY_MATRIX_FIXTURE_PREFIX = '01990000-0000-7000-8000-0000000b';
const P = ENTITY_MATRIX_FIXTURE_PREFIX;
const id = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;

const OWNER_ID = id(0x0001);
/** Names no audit row, so unlike the owner it is removed with the fixture. */
const OTHER_USER_ID = id(0x0007);
const MATRIX_ROLE = roleId('tele_caller_cc');

/** The command the fixture's audit rows carry, so a reader can tell them from real ones. */
export const ENTITY_MATRIX_AUDIT_COMMAND = 'test.entity_matrix';

export type EntityTable = (typeof ENTITY_TABLES)[number];

/**
 * Shared reference tables that allow `entity_id null` for the whole group (docs/05-database.md §1)
 * beside rows of one company. `teams` is the fourth, and sits in ENTITY_TABLES.
 */
export const GROUP_WIDE_SHARED_TABLES = [
  'pipelines',
  'pipeline_stages',
  'price_lists',
  'call_dispositions',
  'lead_score_rules',
] as const;
export type GroupWideSharedTable = (typeof GROUP_WIDE_SHARED_TABLES)[number];

export type MatrixTable = EntityTable | GroupWideSharedTable;

/**
 * How a row of each table is named in the matrix, as SQL over the alias `x`. Most tables have an
 * `id`; `account_contacts` and `import_rows` have composite keys.
 */
export const MATRIX_ROW_KEY: Record<MatrixTable, string> = {
  entities: 'x.id::text',
  teams: 'x.id::text',
  contacts: 'x.id::text',
  contact_phones: 'x.id::text',
  accounts: 'x.id::text',
  account_entities: 'x.id::text',
  account_contacts: "x.account_id::text || '/' || x.contact_id::text",
  customer_sites: 'x.id::text',
  opportunities: 'x.id::text',
  sizings: 'x.id::text',
  calls: 'x.id::text',
  quotes: 'x.id::text',
  quote_lines: 'x.id::text',
  quote_versions: 'x.id::text',
  sales_orders: 'x.id::text',
  sales_order_lines: 'x.id::text',
  dealer_terms: 'x.id::text',
  dealer_outstanding: 'x.id::text',
  commission_accruals: 'x.id::text',
  consents: 'x.id::text',
  item_costs: 'x.id::text',
  document_sequences: 'x.id::text',
  audit_logs: 'x.id::text',
  files: 'x.id::text',
  import_mapping_templates: 'x.id::text',
  import_jobs: 'x.id::text',
  import_rows: "x.job_id::text || '/' || x.row_no::text",
  user_entity_roles: 'x.id::text',
  activities: 'x.id::text',
  tasks: 'x.id::text',
  tags: 'x.id::text',
  opportunity_tags: "x.opportunity_id::text || '/' || x.tag_id::text",
  agent_configs: 'x.id::text',
  agent_runs: 'x.id::text',
  agent_actions: 'x.id::text',
  inbox_items: 'x.id::text',
  agent_run_traces: 'x.id::text',
  chief_briefings: 'x.id::text',
  knowledge_files: 'x.id::text',
  knowledge_chunks: 'x.id::text',
  playbook_directives: 'x.id::text',
  playbook_conflict_checks: 'x.id::text',
  notifications: 'x.id::text',
  ask_conversations: 'x.id::text',
  ask_messages: 'x.id::text',
  voice_sessions: 'x.id::text',
  // VC1 Voice Command mode
  voice_commands: 'x.id::text',
  targets: 'x.id::text',
  team_membership_changes: 'x.id::text',
  pipelines: 'x.id::text',
  pipeline_stages: 'x.id::text',
  price_lists: 'x.id::text',
  call_dispositions: 'x.id::text',
  lead_score_rules: 'x.id::text',
  referral_partners: 'x.account_id::text',
  duplicate_candidates: 'x.id::text',
  customer_merges: 'x.id::text',
  caller_profiles: 'x.id::text',
  entity_channels: 'x.id::text',
  whatsapp_threads: 'x.id::text',
  whatsapp_messages: 'x.id::text',
  whatsapp_templates: 'x.id::text',
  whatsapp_milestones: 'x.id::text',
  ingest_sources: 'x.id::text',
  ingest_keys: 'x.id::text',
  lead_qualifications: 'x.opportunity_id::text',
  provider_calls: 'x.id::text',
  copilot_notes: 'x.id::text',
  // U1 vendors and supplier quotes.
  vendors: 'x.id::text',
  vendor_contacts: 'x.id::text',
  item_vendors: 'x.id::text',
  vendor_quotes: 'x.id::text',
  serials: 'x.id::text',
  stock_movements: 'x.id::text',
  stock_movement_costs: 'x.movement_id::text',
  stock_balances: 'x.id::text',
  // H3 stock counts
  stock_counts: 'x.id::text',
  stock_count_lines: 'x.id::text',
  // J3 customer documents and requirements.
  document_requirements: 'x.id::text',
  documents: 'x.id::text',
  identity_documents: 'x.id::text',
  // J7 document collection on WhatsApp.
  document_requests: 'x.id::text',
  document_intakes: 'x.id::text',
  // AG2 the Project Orchestrator.
  project_sla_alerts: 'x.id::text',
  // R3 warranty claims.
  warranty_claims: 'x.id::text',
  warranty_claim_costs: 'x.claim_id::text',
  // TC2 Tally ingest.
  tally_connector_companies: "x.connector_id::text || '/' || x.tally_company",
  tally_cursors: 'x.id::text',
  tally_vouchers: 'x.id::text',
  tally_purchase_vouchers: 'x.id::text',
  tally_ledgers: 'x.id::text',
  tally_snapshots: 'x.id::text',
  tally_voucher_tombstones: 'x.id::text',
  tally_refused_rows: 'x.id::text',
  // U2 purchase orders and goods receipt.
  reorder_rules: 'x.id::text',
  purchase_orders: 'x.id::text',
  po_lines: 'x.id::text',
  po_line_rates: 'x.po_line_id::text',
  goods_receipts: 'x.id::text',
  goods_receipt_lines: 'x.id::text',
  goods_receipt_line_rates: 'x.receipt_line_id::text',
  // HR1 people and leave.
  employees: 'x.id::text',
  leave_requests: 'x.id::text',
  leave_balances: 'x.id::text',
  shifts: 'x.id::text',
  holidays: 'x.id::text',
  leave_types: 'x.id::text',
  // F4 attendance and expense capture.
  attendance_sites: 'x.id::text',
  attendance_events: 'x.id::text',
  expense_claims: 'x.id::text',
  expense_lines: 'x.id::text',
  // FN5 expense approval and reimbursement.
  job_cost_entries: 'x.id::text',
  expense_reimbursements: 'x.id::text',
  // FN6 job costing.
  job_budgets: 'x.sales_order_id::text',
  // HR2 attendance review and regularisation.
  regularisations: 'x.id::text',
  attendance_event_reviews: 'x.id::text',
  // FN1 proformas and payment milestones.
  proformas: 'x.id::text',
  proforma_lines: 'x.id::text',
  payment_milestone_templates: 'x.id::text',
  payment_milestones: 'x.id::text',
  // TC3 reconciliation.
  reconciliation_links: 'x.id::text',
  payments: 'x.id::text',
  order_money_settlements: 'x.id::text',
  order_goods_credited: 'x.id::text',
  // FN4 stock valuation reconciliation.
  stock_valuation_checks: 'x.id::text',
  // FN3 collections.
  payment_reminders: 'x.id::text',
  reservation_needs: 'x.id::text',
  reservations: 'x.id::text',
  // D2 dispatch.
  dispatches: 'x.id::text',
  dispatch_lines: 'x.id::text',
  dispatch_picks: 'x.id::text',
  dispatch_serials: 'x.id::text',
  dispatch_packages: 'x.id::text',
  delivery_challans: 'x.id::text',
  eway_bills: 'x.id::text',
  dispatch_costs: 'x.dispatch_id::text',
  // R2 returns and the surplus pool.
  stock_returns: 'x.id::text',
  stock_return_lines: 'x.id::text',
  stock_return_serials: 'x.id::text',
  surplus_pool: 'x.id::text',
  // J1 projects
  projects: 'x.id::text',
  project_assignments: 'x.id::text',
  project_milestones: 'x.id::text',
  project_flow_templates: 'x.id::text',
  // J2 customer loans.
  lenders: 'x.id::text',
  customer_loans: 'x.id::text',
  // J6 QC and cost lines.
  checklists: 'x.id::text',
  qc_inspections: 'x.id::text',
  project_cost_lines: 'x.id::text',
  // F3 field jobs in the app.
  surveys: 'x.id::text',
  survey_photos: 'x.id::text',
  project_signatures: 'x.id::text',
  // J5 scheduling board.
  crews: 'x.id::text',
  crew_members: 'x.id::text',
  schedule_slots: 'x.id::text',
  unavailability: 'x.id::text',
  // HP1 help feedback.
  help_feedback: 'x.id::text',
  // DP1 privacy rights.
  privacy_requests: 'x.id::text',
  privacy_incidents: 'x.id::text',
  privacy_contacts: 'x.entity_id::text',
  privacy_request_items: 'x.id::text',
  // J4 PM Surya Ghar and subsidy gates.
  subsidy_applications: 'x.id::text',
  subsidy_gates: 'x.id::text',
  subsidy_gate_events: 'x.id::text',
  // J10 DISCOM packs.
  discom_packs: 'x.id::text',
  // J9 visit booking.
  visit_offers: 'x.id::text',
  // J11 handover, warranty and the CMC register.
  project_handovers: 'x.id::text',
  cmc_register: 'x.id::text',
  // HR3 incentives.
  incentive_rules: 'x.id::text',
  incentive_rule_slabs: 'x.id::text',
  incentive_closes: 'x.id::text',
  incentive_accruals: 'x.id::text',
  // HR4 the monthly sheet for the CA.
  salary_sheets: 'x.id::text',
  salary_sheet_lines: 'x.id::text',
  salary_sheet_runs: 'x.id::text',
};

/** One fixture row: its key as MATRIX_ROW_KEY renders it, and the companies it belongs to. */
export interface MatrixRow {
  key: string;
  /** The companies whose members may see the row; `null` for a group-wide row. */
  entities: readonly number[] | null;
  /**
   * The row is the acting principal's own (the matrix acts as `ownerId`), which a table's
   * `ownRows` rule shows in any company.
   */
  ownedByActor?: true;
  /**
   * For a customer row, the companies where the customer has a lead (0057): whoever reads one of
   * those leads reads the row, acting in that company.
   */
  leadIn?: readonly number[];
  /**
   * A timeline row on a lead: whoever reads the lead reads the row, agents included, in place of
   * the table's `read` rule.
   */
  onLead?: true;
  /** For a `files` row, its purpose, which names who reads it (`app.file_purpose_grant()`). */
  purpose?: string;
  /** A row of another person's own (a notice), which nobody acting as the owner reads. */
  othersOwn?: true;
  /**
   * A dealer's order without a lead, or its line: read with the customer in its company rather
   * than with a lead (the table's `readRow`).
   */
  withCustomer?: true;
  /**
   * A WhatsApp thread matched to no customer yet, or a message on one: read only with
   * `messaging.send` for the whole company (the table's `readRow`).
   */
  unmatched?: true;
  /** J3: a sensitive customer document, or its file: read only with `documents.sensitive.read`. */
  sensitive?: true;
  /**
   * J7: the masked copy of a document a customer sent on WhatsApp, waiting for a person: read by
   * whoever writes its project (`files_document_intake_read`).
   */
  intakeCopy?: true;
  /**
   * HR1: whose an employee row (or a leave request or balance movement of one) is: the actor's
   * own, someone the actor manages, or someone nobody in the fixture manages.
   */
  hr?: 'own' | 'managed' | 'unmanaged';
  /**
   * R2: a supplier return, or its line: read with the stock, or by whoever sends it back
   * (`procurement.grn.write`), in its company (the table's `readRow`).
   */
  supplierReturn?: true;
}

export interface EntityMatrixFixture {
  /**
   * A `principals` and `users` row that owns every CRM fixture row and holds a role in every
   * company; the matrix acts as this principal.
   */
  ownerId: string;
  /** A second person with a role in every company, whose rows the owner sees only in context. */
  otherUserId: string;
  /** The owner's team in each company, which owns that company's CRM fixture rows. */
  teamIds: Readonly<Record<number, string>>;
  rows: Readonly<Record<MatrixTable, readonly MatrixRow[]>>;
}

/**
 * Removes every fixture row but the audit rows (append-only) and the owner's `principals` row
 * they name.
 */
export async function removeEntityMatrixFixture(): Promise<void> {
  const like = `${P}%`;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      // HR4: a sheet's runs name FN5's run, its lines HR1's employee; none of them changes.
      await tx`alter table salary_sheet_runs disable trigger salary_sheet_runs_append_only`;
      await tx`alter table salary_sheet_lines disable trigger salary_sheet_lines_append_only`;
      await tx`alter table salary_sheets disable trigger salary_sheets_guard`;
      await tx`delete from salary_sheet_runs where id::text like ${like}`;
      await tx`delete from salary_sheet_lines where id::text like ${like}`;
      await tx`delete from salary_sheets where id::text like ${like}`;
      await tx`alter table salary_sheet_runs enable trigger salary_sheet_runs_append_only`;
      await tx`alter table salary_sheet_lines enable trigger salary_sheet_lines_append_only`;
      await tx`alter table salary_sheets enable trigger salary_sheets_guard`;
      // HR3: the ledger names its rules, orders and people; nothing in it changes otherwise.
      await tx`alter table incentive_accruals disable trigger incentive_accruals_append_only`;
      await tx`alter table incentive_rule_slabs disable trigger incentive_rule_slabs_append_only`;
      await tx`alter table incentive_rules disable trigger incentive_rules_append_only`;
      await tx`alter table incentive_closes disable trigger incentive_closes_guard`;
      await tx`delete from incentive_accruals where id::text like ${like}`;
      await tx`delete from incentive_rule_slabs where id::text like ${like}`;
      await tx`delete from incentive_rules where id::text like ${like}`;
      await tx`delete from incentive_closes where id::text like ${like}`;
      await tx`alter table incentive_accruals enable trigger incentive_accruals_append_only`;
      await tx`alter table incentive_rule_slabs enable trigger incentive_rule_slabs_append_only`;
      await tx`alter table incentive_rules enable trigger incentive_rules_append_only`;
      await tx`alter table incentive_closes enable trigger incentive_closes_guard`;
      // TC3: a voucher's link and its payment name the voucher, the order and the milestone.
      await tx`alter table payments disable trigger payments_append_only`;
      await tx`alter table reconciliation_links disable trigger reconciliation_links_append_only`;
      await tx`delete from order_goods_credited where id::text like ${like}`;
      await tx`alter table order_money_settlements disable trigger order_money_settlements_append_only`;
      await tx`delete from order_money_settlements where id::text like ${like}`;
      await tx`alter table order_money_settlements enable trigger order_money_settlements_append_only`;
      await tx`delete from payments where id::text like ${like}`;
      await tx`delete from reconciliation_links where id::text like ${like}`;
      await tx`alter table payments enable trigger payments_append_only`;
      await tx`alter table reconciliation_links enable trigger reconciliation_links_append_only`;
      // FN4: the companies' stock valuation checks, which are never changed or removed otherwise.
      await tx`alter table stock_valuation_checks disable trigger stock_valuation_checks_append_only`;
      await tx`delete from stock_valuation_checks where id::text like ${like}`;
      await tx`alter table stock_valuation_checks enable trigger stock_valuation_checks_append_only`;
      // FN1: an order's proformas and milestones, and the companies' payment terms, before it.
      // FN3: a milestone's reminders, before the milestone; they never change otherwise.
      await tx`alter table payment_reminders disable trigger payment_reminders_append_only`;
      await tx`delete from payment_reminders where id::text like ${like}`;
      await tx`alter table payment_reminders enable trigger payment_reminders_append_only`;
      await tx`alter table payment_milestones disable trigger payment_milestones_guard`;
      await tx`alter table proforma_lines disable trigger proforma_lines_append_only`;
      await tx`alter table proformas disable trigger proformas_guard`;
      await tx`alter table payment_milestone_templates disable trigger payment_milestone_templates_append_only`;
      await tx`delete from payment_milestones where id::text like ${like}`;
      await tx`delete from payment_milestone_templates where id::text like ${like}`;
      await tx`delete from proforma_lines where id::text like ${like}`;
      await tx`delete from proformas where id::text like ${like}`;
      await tx`alter table payment_milestones enable trigger payment_milestones_guard`;
      await tx`alter table proforma_lines enable trigger proforma_lines_append_only`;
      await tx`alter table proformas enable trigger proformas_guard`;
      await tx`alter table payment_milestone_templates enable trigger payment_milestone_templates_append_only`;
      // J2: a loan names its order and the company's lender.
      await tx`alter table customer_loans disable trigger customer_loans_guard`;
      await tx`delete from customer_loans where id::text like ${like}`;
      await tx`alter table customer_loans enable trigger customer_loans_guard`;
      await tx`delete from lenders where id::text like ${like}`;
      // J7: a document taken in names its ask, its project, its chat and its files.
      await tx`delete from document_intakes where id::text like ${like}`;
      await tx`delete from document_requests where id::text like ${like}`;
      // AG2: a late step's alert names the project and its step.
      await tx`delete from project_sla_alerts where id::text like ${like}`;
      // J9: an offer names a chat, a project's step and the visit its pick made.
      await tx`delete from visit_offers where id::text like ${like}`;
      // F3: a survey's photos name it and their file; a signature is append-only and names its file.
      await tx`delete from survey_photos where id::text like ${like}`;
      await tx`delete from surveys where id::text like ${like}`;
      await tx`alter table project_signatures disable trigger project_signatures_append_only`;
      await tx`delete from project_signatures where id::text like ${like}`;
      await tx`alter table project_signatures enable trigger project_signatures_append_only`;
      // J5: a visit names a project's step and a crew.
      await tx`delete from schedule_slots where id::text like ${like}`;
      await tx`delete from crew_members where id::text like ${like}`;
      await tx`delete from crews where id::text like ${like}`;
      await tx`delete from unavailability where id::text like ${like}`;
      // HP1: feedback is never removed by app_user; the fixture removes its own rows as owner.
      await tx`delete from help_feedback where id::text like ${like}`;
      // DP1: a request names a lead of the company; the grievance contact is the company's own.
      await tx`delete from privacy_request_items where id::text like ${like}`;
      await tx`delete from privacy_requests where id::text like ${like}`;
      await tx`delete from privacy_incidents where id::text like ${like}`;
      await tx`delete from privacy_contacts where email like 'matrix-grievance-%@shakti.test'`;
      // J10: a pack names its gate and its file, and is kept.
      await tx`alter table discom_packs disable trigger discom_packs_guard`;
      await tx`delete from discom_packs where id::text like ${like}`;
      await tx`alter table discom_packs enable trigger discom_packs_guard`;
      // J4: a subsidy flow names its project; its history is append-only.
      await tx`alter table subsidy_gate_events disable trigger subsidy_gate_events_append_only`;
      await tx`delete from subsidy_gate_events where id::text like ${like}`;
      await tx`alter table subsidy_gate_events enable trigger subsidy_gate_events_append_only`;
      await tx`delete from subsidy_gates where id::text like ${like}`;
      await tx`delete from subsidy_applications where id::text like ${like}`;
      // J11: a handover and a CMC term name their project; a term may name the one it follows.
      await tx`delete from cmc_register where id::text like ${like}`;
      await tx`delete from project_handovers where id::text like ${like}`;
      // FN5: job costs are append-only and name their project.
      await tx`alter table job_cost_entries disable trigger job_cost_entries_append_only`;
      // FN6: the triggers write an entry for the fixture's own cost line (by its project), and
      // a budget for none of its orders (they are made confirmed); the budget row is the fixture's.
      await tx`delete from job_cost_entries
                where id::text like ${like} or project_id::text like ${like} or so_id::text like ${like}`;
      await tx`alter table job_cost_entries enable trigger job_cost_entries_append_only`;
      await tx`alter table job_budgets disable trigger job_budgets_append_only`;
      await tx`delete from job_budgets where sales_order_id::text like ${like}`;
      await tx`alter table job_budgets enable trigger job_budgets_append_only`;
      // Orders and their commission first: they name a quote, a lead and a commission rule.
      // J6: an inspection and a cost line name the project; neither, nor a published checklist,
      // is ever removed by a request, so their triggers are set aside for the fixture's own rows.
      await tx`alter table project_cost_lines disable trigger project_cost_lines_append_only`;
      await tx`delete from project_cost_lines where id::text like ${like}`;
      await tx`alter table project_cost_lines enable trigger project_cost_lines_append_only`;
      await tx`alter table qc_inspections disable trigger qc_inspections_no_delete`;
      await tx`delete from qc_inspections where id::text like ${like}`;
      await tx`alter table qc_inspections enable trigger qc_inspections_no_delete`;
      await tx`alter table checklists disable trigger checklists_append_only`;
      await tx`delete from checklists where id::text like ${like}`;
      await tx`alter table checklists enable trigger checklists_append_only`;
      // HR2: a decision on a check-in is append-only and names it; a request names its employee.
      // F4: a check-in is append-only and may name its project.
      await tx`alter table attendance_event_reviews disable trigger attendance_event_reviews_append_only`;
      await tx`delete from attendance_event_reviews where id::text like ${like}`;
      await tx`alter table attendance_event_reviews enable trigger attendance_event_reviews_append_only`;
      await tx`delete from regularisations where id::text like ${like}`;
      await tx`alter table attendance_events disable trigger attendance_events_append_only`;
      await tx`delete from attendance_events where id::text like ${like}`;
      await tx`alter table attendance_events enable trigger attendance_events_append_only`;
      // J1: a project names its order and its checklist; published checklists never change, so
      // their trigger is set aside for the fixture's own rows.
      // F4: a claim's line may name its project.
      await tx`delete from expense_lines where id::text like ${like}`;
      await tx`delete from project_assignments where id::text like ${like}`;
      await tx`delete from project_milestones where id::text like ${like}`;
      await tx`delete from projects where id::text like ${like}`;
      await tx`alter table project_flow_templates disable trigger project_flow_templates_append_only`;
      await tx`delete from project_flow_templates where id::text like ${like}`;
      await tx`alter table project_flow_templates enable trigger project_flow_templates_append_only`;
      await tx`alter table commission_accruals disable trigger commission_accruals_guard`;
      await tx`delete from commission_accruals where id::text like ${like}`;
      await tx`alter table commission_accruals enable trigger commission_accruals_guard`;
      await tx`delete from commission_rules where id::text like ${like}`;
      // F4: a claim names an employee and a file.
      await tx`delete from expense_claims where id::text like ${like}`;
      // FN5: runs are append-only, and a paid claim names its run.
      await tx`alter table expense_reimbursements disable trigger expense_reimbursements_append_only`;
      await tx`delete from expense_reimbursements where id::text like ${like}`;
      await tx`alter table expense_reimbursements enable trigger expense_reimbursements_append_only`;
      await tx`delete from attendance_sites where id::text like ${like}`;
      // HR1: a balance's movements are append-only; requests and movements name their employee.
      await tx`alter table leave_balances disable trigger leave_balances_append_only`;
      await tx`delete from leave_balances where id::text like ${like}`;
      await tx`alter table leave_balances enable trigger leave_balances_append_only`;
      await tx`delete from leave_requests where id::text like ${like}`;
      await tx`delete from employees where id::text like ${like}`;
      await tx`delete from leave_types where id::text like ${like}`;
      await tx`delete from holidays where id::text like ${like}`;
      await tx`delete from shifts where id::text like ${like}`;
      await tx`alter table dealer_terms disable trigger dealer_terms_append_only`;
      await tx`alter table dealer_outstanding disable trigger dealer_outstanding_append_only`;
      await tx`alter table sales_order_lines disable trigger sales_order_lines_append_only`;
      // D2: a dispatch names the order, the hub, the matrix movement, serial and reservation; its
      // picks, serials, packages and e-way bills are append-only, so their triggers are set aside
      // for the fixture's own rows.
      for (const table of [
        'eway_bills',
        'dispatch_picks',
        'dispatch_serials',
        'dispatch_packages',
        'dispatch_costs',
      ]) {
        await tx.unsafe(`alter table ${table} disable trigger ${table}_append_only`);
      }
      // R2: a return names the matrix dispatch, its line and serial; a lot the group's bin.
      await tx`delete from surplus_pool where id::text like ${like}`;
      await tx`delete from stock_return_serials where id::text like ${like}`;
      await tx`delete from stock_return_lines where id::text like ${like}`;
      await tx`delete from stock_returns where id::text like ${like}`;
      await tx`delete from dispatch_costs where dispatch_id::text like ${like}`;
      await tx`delete from eway_bills where id::text like ${like}`;
      await tx`delete from delivery_challans where id::text like ${like}`;
      await tx`delete from dispatch_packages where id::text like ${like}`;
      await tx`delete from dispatch_serials where id::text like ${like}`;
      await tx`delete from dispatch_picks where id::text like ${like}`;
      await tx`delete from dispatch_lines where id::text like ${like}`;
      await tx`delete from dispatches where id::text like ${like}`;
      for (const table of [
        'eway_bills',
        'dispatch_picks',
        'dispatch_serials',
        'dispatch_packages',
        'dispatch_costs',
      ]) {
        await tx.unsafe(`alter table ${table} enable trigger ${table}_append_only`);
      }
      // H2: a reservation and its need name the order, its line, the bin and the item.
      await tx`delete from reservations where id::text like ${like}`;
      await tx`delete from reservation_needs where id::text like ${like}`;
      await tx`delete from dealer_terms where id::text like ${like}`;
      await tx`delete from dealer_outstanding where id::text like ${like}`;
      await tx`delete from sales_order_lines where id::text like ${like}`;
      await tx`delete from sales_orders where id::text like ${like}`;
      await tx`alter table dealer_terms enable trigger dealer_terms_append_only`;
      await tx`alter table dealer_outstanding enable trigger dealer_outstanding_append_only`;
      await tx`alter table sales_order_lines enable trigger sales_order_lines_append_only`;
      // Quotes next: they name the company's price list, a lead and the item's rate.
      await tx`alter table quote_lines disable trigger quote_lines_append_only`;
      await tx`alter table quote_versions disable trigger quote_versions_append_only`;
      await tx`delete from quote_versions where id::text like ${like}`;
      await tx`delete from quote_lines where id::text like ${like}`;
      await tx`delete from quotes where id::text like ${like}`;
      await tx`alter table quote_lines enable trigger quote_lines_append_only`;
      await tx`alter table quote_versions enable trigger quote_versions_append_only`;
      await tx`delete from tax_rates where id::text like ${like}`;
      // Agent runs and actions are append-only and keep new ids each run, as audit rows do; the
      // inbox items naming them are removed, so no screen shows a fixture's suggestion.
      await tx`delete from inbox_items where id::text like ${like}`;
      // AU1: a run's trace keeps the fixture's id; the owner removes it, as the daily sweep does.
      await tx`delete from agent_run_traces where id::text like ${like}`;
      // AG3: a briefing keeps the fixture's id; the owner removes it, as the daily sweep does.
      await tx`delete from chief_briefings where id::text like ${like}`;
      await tx`delete from notifications where id::text like ${like}`;
      // A conversation's messages go with it.
      await tx`delete from ask_conversations where id::text like ${like}`;
      // VC1: a spoken request's proposals name their session, so they go first.
      await tx`delete from voice_commands where id::text like ${like}`;
      // A voice session and its own principal row.
      await tx`delete from voice_sessions where id::text like ${like}`;
      await tx`delete from principals where kind = 'voice_session' and id::text like ${like}`;
      await tx`alter table targets disable trigger targets_append_only`;
      await tx`delete from targets where id::text like ${like}`;
      await tx`alter table targets enable trigger targets_append_only`;
      // A Co-pilot note names its call and the call's transcript: removed before both.
      await tx`alter table copilot_notes disable trigger copilot_notes_append_only`;
      await tx`delete from copilot_notes where id::text like ${like}`;
      await tx`alter table copilot_notes enable trigger copilot_notes_append_only`;
      await tx`alter table provider_calls disable trigger provider_calls_no_delete`;
      await tx`delete from provider_calls where id::text like ${like}`;
      await tx`alter table provider_calls enable trigger provider_calls_no_delete`;
      await tx`delete from caller_profiles where id::text like ${like}`;
      // The sweeps' records (sweep-records.ts): a milestone's send names a chat and its message.
      await tx`delete from whatsapp_milestone_sends where id::text like ${like}`;
      await tx`alter table whatsapp_messages disable trigger whatsapp_messages_guard`;
      await tx`delete from whatsapp_messages where id::text like ${like}`;
      await tx`alter table whatsapp_messages enable trigger whatsapp_messages_guard`;
      await tx`delete from whatsapp_threads where id::text like ${like}`;
      await tx`delete from whatsapp_milestones where id::text like ${like}`;
      await tx`delete from whatsapp_templates where id::text like ${like}`;
      await tx`delete from entity_channels where id::text like ${like}`;
      await tx`delete from ingest_sources where id::text like ${like}`;
      await tx`delete from ingest_keys where id::text like ${like}`;
      await tx`delete from lead_qualifications where opportunity_id::text like ${like}`;
      await tx`delete from agent_configs where id::text like ${like}`;
      await tx`delete from user_entity_roles where id::text like ${like}`;
      // The sweeps' records: a phone names its person; an agent's run and action are append-only.
      await tx`delete from mobile_devices where id::text like ${like}`;
      await tx`alter table agent_actions disable trigger agent_actions_append_only`;
      await tx`alter table agent_runs disable trigger agent_runs_append_only`;
      await tx`delete from agent_actions where id::text like ${like}`;
      await tx`delete from agent_runs where id::text like ${like}`;
      await tx`alter table agent_actions enable trigger agent_actions_append_only`;
      await tx`alter table agent_runs enable trigger agent_runs_append_only`;
      await clearTeamChanges(tx, tx`user_id::text like ${like} or team_id::text like ${like}`);
      await tx`delete from users where id::text like ${like}`;
      await tx`delete from import_rows where job_id::text like ${like}`;
      await tx`delete from import_jobs where id::text like ${like}`;
      await tx`delete from import_mapping_templates where id::text like ${like}`;
      await tx`delete from playbook_conflict_checks where id::text like ${like}`;
      await tx`delete from playbook_directives where id::text like ${like}`;
      // J3: an identity document names its document and file, a document its file.
      await tx`delete from identity_documents where id::text like ${like}`;
      await tx`delete from documents where id::text like ${like}`;
      await tx`delete from document_requirements where id::text like ${like}`;
      await tx`delete from knowledge_chunks where id::text like ${like}`;
      await tx`delete from knowledge_files where id::text like ${like}`;
      await tx`delete from files where id::text like ${like}`;
      // TC2: the Tally mirror names the fixture's connector, a principal of its own.
      await tx`alter table tally_voucher_tombstones disable trigger tally_voucher_tombstones_append_only`;
      await tx`delete from tally_voucher_tombstones where id::text like ${like}`;
      await tx`alter table tally_voucher_tombstones enable trigger tally_voucher_tombstones_append_only`;
      await tx`delete from tally_snapshots where id::text like ${like}`;
      await tx`delete from tally_refused_rows where id::text like ${like}`;
      await tx`delete from tally_vouchers where id::text like ${like}`;
      await tx`delete from tally_purchase_vouchers where id::text like ${like}`;
      await tx`delete from tally_ledgers where id::text like ${like}`;
      await tx`delete from tally_cursors where id::text like ${like}`;
      await tx`delete from tally_connector_companies where connector_id::text like ${like}`;
      await tx`delete from tally_connectors where id::text like ${like}`;
      await tx`delete from principals where kind = 'system' and id::text like ${like}`;
      // U2: the receipts and orders name the vendor, the hub, the bin and the matrix item; a
      // receipt line's rate is written once, so its trigger is set aside for the fixture's rows.
      await tx`alter table goods_receipt_line_rates disable trigger goods_receipt_line_rates_append_only`;
      await tx`delete from goods_receipt_line_rates where receipt_line_id::text like ${like}`;
      await tx`alter table goods_receipt_line_rates enable trigger goods_receipt_line_rates_append_only`;
      await tx`delete from goods_receipt_lines where id::text like ${like}`;
      await tx`delete from goods_receipts where id::text like ${like}`;
      await tx`delete from po_line_rates where po_line_id::text like ${like}`;
      await tx`delete from po_lines where id::text like ${like}`;
      await tx`delete from purchase_orders where id::text like ${like}`;
      await tx`delete from reorder_rules where id::text like ${like}`;
      // U1: the quotes, links and contacts name the vendor and the matrix item.
      await tx`delete from vendor_quotes where id::text like ${like}`;
      await tx`delete from item_vendors where id::text like ${like}`;
      await tx`delete from vendor_contacts where id::text like ${like}`;
      await tx`delete from vendors where id::text like ${like}`;
      await tx`delete from item_costs where id::text like ${like}`;
      // H3: a count's lines name its serial, bin and item.
      await tx`delete from stock_count_lines where id::text like ${like}`;
      await tx`delete from stock_counts where id::text like ${like}`;
      // R3: a claim names the serial, its costs the claim.
      await tx`delete from warranty_claim_costs where claim_id::text like ${like}`;
      await tx`delete from warranty_claims where id::text like ${like}`;
      // H1's ledger is append-only: its triggers are set aside for the fixture's own rows.
      await tx`alter table stock_movement_costs disable trigger stock_movement_costs_append_only`;
      await tx`alter table stock_movements disable trigger stock_movements_append_only`;
      await tx`delete from stock_movement_costs where movement_id::text like ${like}`;
      await tx`delete from stock_movements where id::text like ${like}`;
      await tx`alter table stock_movement_costs enable trigger stock_movement_costs_append_only`;
      await tx`alter table stock_movements enable trigger stock_movements_append_only`;
      await tx`delete from stock_balances where id::text like ${like}`;
      await tx`delete from serials where id::text like ${like}`;
      await tx`delete from bins where id::text like ${like}`;
      await tx`delete from warehouses where id::text like ${like}`;
      await tx`delete from items where id::text like ${like}`;
      await tx`delete from document_sequences where id::text like ${like}`;
      await tx`delete from customer_merges where id::text like ${like}`;
      await tx`delete from duplicate_candidates where id::text like ${like}`;
      await tx`delete from tasks where id::text like ${like}`;
      await tx`delete from opportunity_tags where opportunity_id::text like ${like}`;
      await tx`delete from tags where id::text like ${like}`;
      await tx`delete from consents where id::text like ${like}`;
      await tx`alter table sizings disable trigger sizings_append_only`;
      await tx`delete from sizings where id::text like ${like}`;
      await tx`alter table sizings enable trigger sizings_append_only`;
      await tx`alter table calls disable trigger calls_append_only`;
      await tx`delete from calls where id::text like ${like}`;
      await tx`alter table calls enable trigger calls_append_only`;
      await tx`delete from opportunities where id::text like ${like}`;
      await tx`delete from customer_sites where id::text like ${like}`;
      await tx`delete from account_contacts where account_id::text like ${like}`;
      await tx`delete from contact_phones where id::text like ${like}`;
      await tx`delete from account_entities where account_id::text like ${like}`;
      await tx`delete from referral_partners where account_id::text like ${like}`;
      await tx`delete from accounts where id::text like ${like}`;
      await tx`delete from contacts where id::text like ${like}`;
      await tx`delete from price_lists where id::text like ${like}`;
      await tx`delete from call_dispositions where id::text like ${like}`;
      await tx`delete from lead_score_rules where id::text like ${like}`;
      await tx`delete from pipeline_stages where id::text like ${like}`;
      await tx`delete from pipelines where id::text like ${like}`;
      await tx`delete from teams where id::text like ${like}`;
      await tx`delete from principals
                where kind = 'user' and id::text like ${like} and id <> ${OWNER_ID}`;
    }),
  );
}

/**
 * Writes the fixture after removing a previous run's. Callers remove it again when done
 * (`removeEntityMatrixFixture`), because the group-wide pipelines and price lists would otherwise
 * show on the screens and queries the later suites check.
 */
export async function entityMatrixFixture(): Promise<EntityMatrixFixture> {
  await removeEntityMatrixFixture();

  const ownerId = OWNER_ID;
  const otherUserId = OTHER_USER_ID;
  const groupTeam = id(0x0002);
  const item = id(0x0003);
  const groupPipeline = id(0x0004);
  const groupStage = id(0x0005);
  const groupPriceList = id(0x0006);
  const groupOutcome = id(0x000a);
  const groupScoreRule = id(0x000b);
  // An item's own rate, so a fixture quote line has the rate row every line names.
  const itemRate = id(0x0009);
  const groupTag = id(0x0008);
  // The customer shared by companies 1 and 2 (ADR 0008).
  const shared = {
    account: id(0x0501),
    link1: id(0x0502),
    link2: id(0x0503),
    contact: id(0x0504),
    phone: id(0x0505),
    site: id(0x0506),
    consent: id(0x0507),
    // A lead in company 2 only: a reader of leads sees the customer acting in company 2, never
    // in company 1, where the customer has no lead.
    opportunity: id(0x0508),
  };
  const per = (e: number, offset: number): string => id((e << 8) | offset);
  const teamIds: Record<number, string> = {};
  for (const e of ALL_ENTITY_IDS) teamIds[e] = per(e, 0x01);

  const rows: Record<MatrixTable, MatrixRow[]> = {
    entities: [],
    teams: [{ key: groupTeam, entities: null }],
    contacts: [{ key: shared.contact, entities: [1, 2], leadIn: [2] }],
    contact_phones: [{ key: shared.phone, entities: [1, 2], leadIn: [2] }],
    accounts: [{ key: shared.account, entities: [1, 2], leadIn: [2] }],
    account_entities: [
      { key: shared.link1, entities: [1], leadIn: [] },
      { key: shared.link2, entities: [2], leadIn: [2] },
    ],
    account_contacts: [
      { key: `${shared.account}/${shared.contact}`, entities: [1, 2], leadIn: [2] },
    ],
    customer_sites: [{ key: shared.site, entities: [1, 2], leadIn: [2] }],
    opportunities: [{ key: shared.opportunity, entities: [2] }],
    sizings: [],
    calls: [],
    quotes: [],
    quote_lines: [],
    quote_versions: [],
    sales_orders: [],
    sales_order_lines: [],
    dealer_terms: [],
    dealer_outstanding: [],
    commission_accruals: [],
    consents: [{ key: shared.consent, entities: [1, 2], leadIn: [2] }],
    item_costs: [],
    document_sequences: [],
    audit_logs: [],
    files: [],
    import_mapping_templates: [],
    import_jobs: [],
    import_rows: [],
    user_entity_roles: [],
    activities: [],
    tasks: [],
    tags: [],
    opportunity_tags: [],
    agent_configs: [],
    agent_runs: [],
    agent_actions: [],
    inbox_items: [],
    agent_run_traces: [],
    chief_briefings: [],
    knowledge_files: [],
    knowledge_chunks: [],
    playbook_directives: [],
    playbook_conflict_checks: [],
    notifications: [],
    ask_conversations: [],
    ask_messages: [],
    voice_sessions: [],
    voice_commands: [],
    targets: [],
    team_membership_changes: [],
    pipelines: [{ key: groupPipeline, entities: null }],
    pipeline_stages: [{ key: groupStage, entities: null }],
    price_lists: [{ key: groupPriceList, entities: null }],
    call_dispositions: [{ key: groupOutcome, entities: null }],
    lead_score_rules: [{ key: groupScoreRule, entities: null }],
    referral_partners: [{ key: shared.account, entities: [1, 2], leadIn: [2] }],
    duplicate_candidates: [],
    customer_merges: [],
    caller_profiles: [],
    entity_channels: [],
    whatsapp_threads: [],
    whatsapp_messages: [],
    whatsapp_templates: [],
    whatsapp_milestones: [],
    ingest_sources: [],
    ingest_keys: [],
    lead_qualifications: [],
    provider_calls: [],
    copilot_notes: [],
    // U1 vendors and supplier quotes.
    vendors: [],
    vendor_contacts: [],
    item_vendors: [],
    vendor_quotes: [],
    serials: [],
    stock_movements: [],
    stock_movement_costs: [],
    stock_balances: [],
    // H3 stock counts
    stock_counts: [],
    stock_count_lines: [],
    // J3 customer documents and requirements.
    document_requirements: [],
    documents: [],
    identity_documents: [],
    // J7 document collection on WhatsApp.
    document_requests: [],
    document_intakes: [],
    // AG2 the Project Orchestrator.
    project_sla_alerts: [],
    // R3 warranty claims.
    warranty_claims: [],
    warranty_claim_costs: [],
    // TC2 Tally ingest.
    tally_connector_companies: [],
    tally_cursors: [],
    tally_vouchers: [],
    tally_purchase_vouchers: [],
    tally_ledgers: [],
    tally_snapshots: [],
    tally_voucher_tombstones: [],
    tally_refused_rows: [],
    // U2 purchase orders and goods receipt.
    reorder_rules: [],
    purchase_orders: [],
    po_lines: [],
    po_line_rates: [],
    goods_receipts: [],
    goods_receipt_lines: [],
    goods_receipt_line_rates: [],
    // HR1 people and leave.
    employees: [],
    leave_requests: [],
    leave_balances: [],
    shifts: [],
    holidays: [],
    leave_types: [],
    // F4 attendance and expense capture.
    attendance_sites: [],
    attendance_events: [],
    expense_claims: [],
    expense_lines: [],
    job_cost_entries: [],
    expense_reimbursements: [],
    // FN6 job costing.
    job_budgets: [],
    // HR2 attendance review and regularisation.
    regularisations: [],
    attendance_event_reviews: [],
    // FN1 proformas and payment milestones.
    proformas: [],
    proforma_lines: [],
    payment_milestone_templates: [],
    payment_milestones: [],
    // TC3 reconciliation.
    reconciliation_links: [],
    payments: [],
    order_money_settlements: [],
    order_goods_credited: [],
    // FN4 stock valuation reconciliation.
    stock_valuation_checks: [],
    // FN3 collections.
    payment_reminders: [],
    reservation_needs: [],
    reservations: [],
    // D2 dispatch.
    dispatches: [],
    dispatch_lines: [],
    dispatch_picks: [],
    dispatch_serials: [],
    dispatch_packages: [],
    delivery_challans: [],
    eway_bills: [],
    dispatch_costs: [],
    // R2 returns and the surplus pool.
    stock_returns: [],
    stock_return_lines: [],
    stock_return_serials: [],
    surplus_pool: [],
    // J1 projects
    projects: [],
    project_assignments: [],
    project_milestones: [],
    project_flow_templates: [],
    // J2 customer loans.
    lenders: [],
    customer_loans: [],
    // J6 QC and cost lines.
    checklists: [],
    qc_inspections: [],
    project_cost_lines: [],
    // F3 field jobs in the app.
    surveys: [],
    survey_photos: [],
    project_signatures: [],
    // J5 scheduling board.
    crews: [],
    crew_members: [],
    schedule_slots: [],
    unavailability: [],
    // HP1 help feedback.
    help_feedback: [],
    privacy_requests: [],
    privacy_incidents: [],
    privacy_contacts: [],
    privacy_request_items: [],
    // J4 PM Surya Ghar and subsidy gates.
    subsidy_applications: [],
    subsidy_gates: [],
    subsidy_gate_events: [],
    // J10 DISCOM packs.
    discom_packs: [],
    // J9 visit booking.
    visit_offers: [],
    // J11 handover, warranty and the CMC register.
    project_handovers: [],
    cmc_register: [],
    // HR3 incentives.
    incentive_rules: [],
    incentive_rule_slabs: [],
    incentive_closes: [],
    incentive_accruals: [],
    // HR4 the monthly sheet for the CA.
    salary_sheets: [],
    salary_sheet_lines: [],
    salary_sheet_runs: [],
  };
  const groupAudit = newId();
  rows.audit_logs.push({ key: groupAudit, entities: null });
  rows.tags.push({ key: groupTag, entities: null });
  const groupAgentConfig = id(0x0009);
  rows.agent_configs.push({ key: groupAgentConfig, entities: null });
  // A vault file of the whole group, stored in company 1, with one chunk: a reader of staff
  // knowledge sees both acting in any company; its upload stays company 1's.
  const groupVaultUpload = id(0x000c);
  const groupVaultFile = id(0x000d);
  const groupVaultChunk = id(0x000e);
  rows.knowledge_files.push({ key: groupVaultFile, entities: null });
  rows.knowledge_chunks.push({ key: groupVaultChunk, entities: null });
  rows.files.push({ key: groupVaultUpload, entities: [1], purpose: 'knowledge' });
  // Two approved staff directives of the whole group and the pair the conflict check compared:
  // a reader of staff knowledge sees the directives acting in any company, a holder of a playbook
  // grant the pair too.
  const groupDirective = id(0x000f);
  const groupOtherDirective = id(0x0010);
  const groupConflictCheck = id(0x0011);
  rows.playbook_directives.push(
    { key: groupDirective, entities: null },
    { key: groupOtherDirective, entities: null },
  );
  rows.playbook_conflict_checks.push({ key: groupConflictCheck, entities: null });
  // An Ask conversation of the owner over every company, with one message: read only in a request
  // covering every company, so nobody acting in one company reads it.
  const groupConversation = id(0x0012);
  const groupAskMessage = id(0x0013);
  rows.ask_conversations.push({ key: groupConversation, entities: null });
  rows.ask_messages.push({ key: groupAskMessage, entities: null });
  // A voice session of the owner over every company: read only in a request covering every
  // company, so nobody acting in one company reads it.
  const groupVoiceSession = id(0x0014);
  rows.voice_sessions.push({ key: groupVoiceSession, entities: null });
  // H1: one hub and one bin of the group, which every company's stock rows name.
  const hub = id(0x0015);
  const bin = id(0x0016);
  // The fixture's agent rows name an agent no other suite sets, so its settings change nothing.
  const MATRIX_AGENT = 'agent:orchestrator';
  const agentId = AGENT_PRINCIPAL_IDS[MATRIX_AGENT];

  const pipeline = PIPELINE_SEED[0];
  if (!pipeline) throw new Error('pipeline seed missing');
  const firstStage = stageId(1, 1);
  const sha = 'f'.repeat(64);

  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into principals (id, kind, display_name)
        values (${ownerId}, 'user', 'entity matrix owner') on conflict (id) do nothing`;
      await tx`insert into principals (id, kind, display_name)
        values (${otherUserId}, 'user', 'entity matrix other user')`;
      await tx`insert into users (id, name, email) values
        (${ownerId}, 'entity matrix owner', 'entity-matrix-owner@shakti.test'),
        (${otherUserId}, 'entity matrix other user', 'entity-matrix-other@shakti.test')`;
      await tx`insert into teams (id, entity_id, name) values (${groupTeam}, null, 'matrix group team')`;
      await tx`insert into tags (id, entity_id, name, created_by) values (${groupTag}, null, 'matrix group tag', ${ownerId})`;
      await tx`insert into agent_configs (id, agent, action_type, entity_id, created_by)
        values (${groupAgentConfig}, ${MATRIX_AGENT}, null, null, ${ownerId})`;
      await tx`insert into items (id, sku, name, category, hsn, unit)
        values (${item}, 'FX-MATRIX', 'matrix item', 'pump', '8413', 'nos')`;
      await tx`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref)
        values (${itemRate}, ${item}, 0.00, '2090-01-01', 'matrix')`;
      await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
        values (${hub}, 'MX-HUB', 'matrix hub', 'godown', '08', '302001', ${ownerId})`;
      await tx`insert into bins (id, warehouse_id, code, kind, created_by)
        values (${bin}, ${hub}, 'MX-BIN', 'storage', ${ownerId})`;
      await tx`insert into pipelines (id, entity_id, key, name, segment)
        values (${groupPipeline}, null, 'matrix-group', 'matrix group pipeline', 'farmer_pumps')`;
      await tx`insert into pipeline_stages (id, pipeline_id, entity_id, key, name, position)
        values (${groupStage}, ${groupPipeline}, null, 'matrix-group', 'matrix group stage', 1)`;
      // Archived lists stay readable and sit outside the one-live-list-per-tier rule.
      await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
        values (${groupPriceList}, ${tierId('retail')}, null, 9000, '2090-01-01', now())`;
      await tx`insert into audit_logs (id, entity_id, actor_principal_id, actor_kind, command, outcome)
        values (${groupAudit}, null, ${ownerId}, 'user', ${ENTITY_MATRIX_AUDIT_COMMAND}, 'ok')`;
      // A segment list, so it never meets the seeded group list's keys.
      await tx`insert into call_dispositions (id, entity_id, segment, key, code, label, next_action, position)
        values (${groupOutcome}, null, 'commercial_epc', 9, 'matrix_outcome', 'matrix outcome', 'retry', 9)`;
      await tx`insert into lead_score_rules (id, entity_id, factor, match_json, points, position, created_by)
        values (${groupScoreRule}, null, 'age_days', '{"minDays": 36500}'::jsonb, 1, 50, ${ownerId})`;
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
        values (${groupVaultUpload}, 1, 'knowledge', 'matrix', ${`matrix/${groupVaultUpload}`}, 'matrix file', 'application/pdf', 1, ${sha}, 'ready', ${ownerId})`;
      await tx`insert into knowledge_files (id, entity_id, file_id, title, sensitivity, source_type, state, created_by)
        values (${groupVaultFile}, null, ${groupVaultUpload}, 'matrix group vault file', 'staff_ai_ok', 'pdf', 'indexed', ${ownerId})`;
      await tx`insert into knowledge_chunks (id, knowledge_file_id, entity_id, sensitivity, position, chunk_text, embedding)
        values (${groupVaultChunk}, ${groupVaultFile}, null, 'staff_ai_ok', 0, 'matrix group passage', array_fill(0.1::real, array[1024])::vector)`;
      await tx`insert into playbook_directives (id, entity_id, type, audience, title, text, state, approved_by, approved_at, checked_at, created_by) values
        (${groupDirective}, null, 'faq', 'staff', 'matrix group rule', 'matrix group rule text', 'approved', ${ownerId}, now(), now(), ${ownerId}),
        (${groupOtherDirective}, null, 'faq', 'staff', 'matrix group rule two', 'matrix group rule text two', 'approved', ${ownerId}, now(), now(), ${ownerId})`;
      await tx`insert into playbook_conflict_checks (id, entity_id, directive_id, other_id, distance, label, reason)
        values (${groupConflictCheck}, null, ${groupDirective}, ${groupOtherDirective}, 0.1, 'none', 'matrix reason')`;
      await tx`insert into ask_conversations (id, user_id, entity_id, entity_ids, title)
        values (${groupConversation}, ${ownerId}, null, ${[...ALL_ENTITY_IDS]}::smallint[], 'matrix question')`;
      await tx`insert into ask_messages (id, conversation_id, user_id, entity_id, entity_ids, question, answer, outcome)
        values (${groupAskMessage}, ${groupConversation}, ${ownerId}, null, ${[...ALL_ENTITY_IDS]}::smallint[], 'matrix question', 'matrix answer', 'answered')`;
      await tx`insert into principals (id, kind, display_name) values (${groupVoiceSession}, 'voice_session', 'matrix voice')`;
      await tx`insert into voice_sessions (id, user_id, entity_id, entity_ids, mode, consent_recording, max_minutes)
        values (${groupVoiceSession}, ${ownerId}, null, ${[...ALL_ENTITY_IDS]}::smallint[], 'ask', false, 15)`;

      for (const e of ALL_ENTITY_IDS) {
        const team = per(e, 0x01);
        const account = per(e, 0x02);
        const link = per(e, 0x03);
        const contact = per(e, 0x04);
        const phone = per(e, 0x05);
        const site = per(e, 0x06);
        const consent = per(e, 0x07);
        const opportunity = per(e, 0x08);
        const cost = per(e, 0x09);
        const sequence = per(e, 0x0a);
        const file = per(e, 0x0b);
        const template = per(e, 0x0c);
        const job = per(e, 0x0d);
        const pipelineE = per(e, 0x0e);
        const stageE = per(e, 0x0f);
        const priceList = per(e, 0x10);
        const ownerRole = per(e, 0x11);
        const task = per(e, 0x13);
        const tag = per(e, 0x14);
        const otherRole = per(e, 0x12);
        const [ownerStay, otherStay] = [per(e, 0xfe), per(e, 0xff)];
        const outcome = per(e, 0x19);
        const scoreRule = per(e, 0x1a);
        const agentConfig = per(e, 0x1c);
        const inboxItem = per(e, 0x1d);
        // AU1: a run's trace.
        const agentTrace = per(e, 0xea);
        // AG3: a morning briefing, of a day no run records.
        const chiefBriefing = per(e, 0xeb);
        // The owner's notice and another person's, about the company's lead.
        const ownNotice = per(e, 0x40);
        const ownConversation = per(e, 0x53);
        const othersConversation = per(e, 0x54);
        const ownAskMessage = per(e, 0x55);
        const othersAskMessage = per(e, 0x56);
        // The owner's voice session in the company and another person's.
        const ownVoiceSession = per(e, 0x70);
        const othersVoiceSession = per(e, 0x71);
        const othersNotice = per(e, 0x41);
        const agentRun = newId();
        const agentAction = newId();
        // One file of each purpose besides the import file, each read by its own rule.
        const purposeFiles = [
          ['quote_pdf', per(e, 0x13), 'application/pdf'],
          ['signed_quote', per(e, 0x14), 'image/jpeg'],
          ['entity_logo', per(e, 0x15), 'image/png'],
          ['letterhead', per(e, 0x16), 'image/png'],
          ['knowledge', per(e, 0x17), 'application/pdf'],
          ['consent_evidence', per(e, 0x18), 'image/jpeg'],
          ['print_proof', per(e, 0x19), 'application/pdf'],
          // U1: a supplier's quote document, read with procurement.rate.read.
          ['vendor_quote', per(e, 0x82), 'application/pdf'],
          // Q1: a sheet of QR labels, read with inventory.stock.move.
          ['label_sheet', per(e, 0x90), 'application/pdf'],
          // A sheet of a dispatch's package labels, read as the other labels are.
          ['package_label_sheet', per(e, 0xfc), 'application/pdf'],
          // U2: a purchase order's PDF, read with procurement.rate.read.
          ['purchase_order_pdf', per(e, 0xa0), 'application/pdf'],
          // FN1: a proforma's PDF, read with finance.read.
          ['proforma_pdf', per(e, 0xa4), 'application/pdf'],
          // HP1: a role's one-page guide, read by every principal of the company (0xdd: J7's photo
          // holds 0xd1 in files).
          ['role_guide', per(e, 0xdd), 'application/pdf'],
          // F4: the selfies of two check-ins and the receipts of two claims' lines.
          ['attendance_selfie', per(e, 0xc0), 'image/jpeg'],
          ['attendance_selfie', per(e, 0xc2), 'image/jpeg'],
          ['expense_receipt', per(e, 0xc1), 'image/jpeg'],
          ['expense_receipt', per(e, 0xc3), 'image/jpeg'],
          // D2: an arrival photo and a challan's PDF, read with inventory.stock.read.
          ['arrival_photo', per(e, 0xc8), 'image/jpeg'],
          ['challan_pdf', per(e, 0xc9), 'application/pdf'],
          // F3: a survey's photo, read with the project, and the customer's signature, by a person.
          ['survey_photo', per(e, 0xf2), 'image/jpeg'],
          ['signature', per(e, 0xf4), 'image/png'],
          // J10: a DISCOM pack's PDF, read with its pack (the project's readers).
          ['discom_pack_pdf', per(e, 0xdc), 'application/pdf'],
          // HR4: a month's salary sheet for the CA, read with hr.export alone.
          [
            'salary_sheet',
            per(e, 0xfb),
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          ],
        ] as const;
        // The company's vault file (staff knowledge) on its vault upload, with one chunk.
        const vaultFile = per(e, 0x42);
        const vaultChunk = per(e, 0x43);
        // Two approved staff directives of the company and the pair the conflict check compared.
        const directive = per(e, 0x50);
        const otherDirective = per(e, 0x51);
        const conflictCheck = per(e, 0x52);
        // The owner's caller profile and another person's.
        const ownProfile = per(e, 0x44);
        const othersProfile = per(e, 0x45);
        const sizing = per(e, 0x1b);
        const call = per(e, 0x30);
        // A provider call of the owner on the company's lead, ended, with its recording, which
        // only the file checks read as a file (calls.recording.play hears it).
        const providerCall = per(e, 0x53);
        const recording = per(e, 0x54);
        // The call's transcript, read with the call (and so the lead), and the Co-pilot's summary
        // of it on the lead.
        const transcript = per(e, 0x7a);
        const copilotNote = per(e, 0x7b);
        const quote = per(e, 0x1c);
        const quoteLine = per(e, 0x1d);
        const quoteVersion = per(e, 0x1e);
        // An order of the quote (read with the lead) and a dealer's order without one (read with
        // the customer), a line of each, the customer's credit entries and a commission.
        const leadOrder = per(e, 0x31);
        const dealerOrder = per(e, 0x32);
        const leadOrderLine = per(e, 0x33);
        const dealerOrderLine = per(e, 0x34);
        const terms = per(e, 0x35);
        const outstanding = per(e, 0x36);
        // The owner's target, another person's and the team's.
        const ownTarget = per(e, 0x46);
        const othersTarget = per(e, 0x47);
        const teamTarget = per(e, 0x48);
        // A number the company took out of use, so it never stands in for a real one.
        const channel = per(e, 0x49);
        // A WhatsApp thread of the company's customer (read with the customer) and one matched to
        // no customer yet (read with messaging.send for the company), a message on each, and a
        // template of the company. The threads name the company's number out of use above.
        const thread = per(e, 0x60);
        const unmatchedThread = per(e, 0x61);
        const message = per(e, 0x62);
        const unmatchedMessage = per(e, 0x63);
        const waTemplate = per(e, 0x64);
        // The company's map of one milestone to that template (S3).
        const waMilestone = per(e, 0x65);
        // A connected website and a revoked key of the company (I1).
        const ingestSource = per(e, 0x53);
        const ingestKey = per(e, 0x54);
        const commissionRule = per(e, 0x37);
        const commission = per(e, 0x38);
        // FN1: a proforma of the lead's order with its line, a milestone of it, and the company's
        // payment terms for a segment.
        const proforma = per(e, 0xa0);
        const proformaLine = per(e, 0xa1);
        const milestone = per(e, 0xa2);
        const paymentTerms = per(e, 0xa3);
        // A second customer of the company with the first one's name, put forward as its
        // duplicate and merged into it: the candidate needs both customers, the merge the first.
        const twin = per(e, 0x22);
        const twinLink = per(e, 0x23);
        const candidate = per(e, 0x24);
        const merge = per(e, 0x25);
        // A second open lead of the company's customer, put forward with the first as one: read
        // by whoever reads both leads, agents included.
        const secondLead = per(e, 0x26);
        const leadPair = per(e, 0x27);
        const audit = newId();
        const customerRow = newId();
        const leadRow = newId();
        const only = [e];

        await tx`insert into teams (id, entity_id, name) values (${team}, ${e}, ${`matrix team ${e} ${team}`})`;
        await tx`insert into contacts (id, name, created_by) values (${contact}, ${`matrix contact ${e}`}, ${ownerId})`;
        await tx`insert into contact_phones (id, contact_id, e164, created_by)
          values (${phone}, ${contact}, ${`+9197000${(10000 + e).toString()}`}, ${ownerId})`;
        await tx`insert into accounts (id, type, name, created_by) values (${account}, 'farm', ${`matrix account ${e}`}, ${ownerId})`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
          values (${link}, ${account}, ${e}, ${ownerId}, ${team}, ${ownerId})`;
        await tx`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${account}, ${contact}, 'owner', ${ownerId})`;
        await tx`insert into customer_sites (id, account_id, type, created_by) values (${site}, ${account}, 'borewell', ${ownerId})`;
        await tx`insert into consents (id, contact_id, channel, purpose, source, text_version, given_at, created_by)
          values (${consent}, ${contact}, 'call', 'service', 'walk_in_form', 'v1', now(), ${ownerId})`;
        await tx`insert into opportunities (id, entity_id, account_id, site_id, pipeline_id, stage_id, owner_id, team_id, created_by)
          values (${opportunity}, ${e}, ${account}, ${site}, ${pipeline.id}, ${firstStage}, ${ownerId}, ${team}, ${ownerId})`;
        await tx`insert into sizings (id, entity_id, opportunity_id, site_id, kind, inputs_json, result_json, in_bounds, reasons_json, engine_version, created_by)
          values (${sizing}, ${e}, ${opportunity}, ${site}, 'rooftop', '{}'::jsonb, '{}'::jsonb, true, '[]'::jsonb, 'matrix', ${ownerId})`;
        // An outcome of the group's own list, which the seed always writes.
        await tx`insert into calls (id, entity_id, opportunity_id, caller_id, direction, number_series, disposition_id, attempt_no, started_at)
          select ${call}, ${e}, ${opportunity}, ${ownerId}, 'outbound', 'manual', d.id, 1, now()
            from call_dispositions d
           where d.entity_id is null and d.segment is null and d.archived_at is null
           order by d.position limit 1`;
        await tx`insert into item_costs (id, item_id, entity_id, moving_avg_cost, last_purchase_rate, as_of)
          values (${cost}, ${item}, ${e}, 100.0000, 110.0000, now())`;
        // H1: one serial, the gain that brought it in with its cost, and the balance it leaves.
        const serial = per(e, 0x80);
        const movement = per(e, 0x81);
        const balance = per(e, 0x82);
        await tx`insert into serials (id, entity_id, item_id, serial_no, state, bin_id, created_by)
          values (${serial}, ${e}, ${item}, ${`MX-SERIAL-${e.toString()}`}, 'in_stock', ${bin}, ${ownerId})`;
        await tx`insert into stock_movements (id, entity_id, item_id, serial_id, to_bin_id, qty, reason, batch_id, moved_by)
          values (${movement}, ${e}, ${item}, ${serial}, ${bin}, 1, 'adjust_gain', ${movement}, ${ownerId})`;
        await tx`insert into stock_movement_costs (movement_id, entity_id, unit_cost)
          values (${movement}, ${e}, 100.0000)`;
        await tx`insert into stock_balances (id, entity_id, warehouse_id, bin_id, item_id, qty_on_hand)
          values (${balance}, ${e}, ${hub}, ${bin}, ${item}, 1)`;
        rows.serials.push({ key: serial, entities: only });
        rows.stock_movements.push({ key: movement, entities: only });
        rows.stock_movement_costs.push({ key: movement, entities: only });
        rows.stock_balances.push({ key: balance, entities: only });
        // H3: a cancelled count of the matrix hub, so it never holds the hub, with the serial's line.
        const stockCount = per(e, 0x84);
        const countLine = per(e, 0x85);
        await tx`insert into stock_counts (id, entity_id, warehouse_id, scope, state, started_by,
                                           cancelled_at, cancelled_by, cancel_reason)
          values (${stockCount}, ${e}, ${hub}, 'hub', 'cancelled', ${ownerId}, now(), ${ownerId}, 'matrix count')`;
        await tx`insert into stock_count_lines (id, entity_id, count_id, bin_id, item_id, serial_id, expected_qty)
          values (${countLine}, ${e}, ${stockCount}, ${bin}, ${item}, ${serial}, 1)`;
        rows.stock_counts.push({ key: stockCount, entities: only });
        rows.stock_count_lines.push({ key: countLine, entities: only });
        // R3: a claim on the company's customer for that serial, with its costs.
        const claim = per(e, 0x83);
        await tx`insert into warranty_claims (id, entity_id, claim_no, account_id, site_id, item_id, serial_id, reported_fault, state, created_by)
          values (${claim}, ${e}, ${`MX${e.toString()}/WC/0001`}, ${account}, ${site}, ${item}, ${serial}, 'matrix fault', 'serial_identified', ${ownerId})`;
        await tx`insert into warranty_claim_costs (claim_id, entity_id, replacement_cost)
          values (${claim}, ${e}, 100.00)`;
        rows.warranty_claims.push({ key: claim, entities: only });
        rows.warranty_claim_costs.push({ key: claim, entities: only });
        await tx`insert into document_sequences (id, entity_id, doc_type, fy, prefix)
          values (${sequence}, ${e}, 'challan', '2098-99', ${`MX${e.toString()}/C`})`;
        await tx`insert into audit_logs (id, entity_id, actor_principal_id, actor_kind, command, outcome)
          values (${audit}, ${e}, ${ownerId}, 'user', ${ENTITY_MATRIX_AUDIT_COMMAND}, 'ok')`;
        await tx`insert into activities (id, entity_id, opportunity_id, account_id, type, actor_principal_id) values
          (${customerRow}, ${e}, null, ${account}, 'customer_updated', ${ownerId}),
          (${leadRow}, ${e}, ${opportunity}, ${account}, 'lead_created', ${ownerId})`;
        await tx`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, team_id, kind, due_at, created_by)
          values (${task}, ${e}, ${opportunity}, ${account}, ${ownerId}, ${team}, 'callback', now(), ${ownerId})`;
        await tx`insert into tags (id, entity_id, name, created_by)
          values (${tag}, ${e}, ${`matrix tag ${e.toString()}`}, ${ownerId})`;
        await tx`insert into opportunity_tags (opportunity_id, account_id, tag_id, entity_id, created_by)
          values (${opportunity}, ${account}, ${tag}, ${e}, ${ownerId})`;
        await tx`insert into agent_configs (id, agent, action_type, entity_id, created_by)
          values (${agentConfig}, ${MATRIX_AGENT}, null, ${e}, ${ownerId})`;
        await tx`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, request_id)
          values (${agentRun}, ${e}, ${MATRIX_AGENT}, ${agentId}, 'matrix', 'crm.task.create', 'proposed', 'matrix')`;
        await tx`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy, state, created_by)
          values (${agentAction}, ${e}, ${agentRun}, ${MATRIX_AGENT}, 'crm.task.create', '{}'::jsonb, 'suggest', 'proposed', ${agentId})`;
        await tx`insert into inbox_items (id, entity_id, kind, assignee_id, team_id, subject_type, subject_id, agent_action_id, created_by)
          values (${inboxItem}, ${e}, 'agent_suggestion', ${ownerId}, ${team}, 'opportunity', ${opportunity}, ${agentAction}, ${agentId})`;
        await tx`insert into agent_run_traces (id, entity_id, run_id, agent, calls_json)
          values (${agentTrace}, ${e}, ${agentRun}, ${MATRIX_AGENT},
                  ${JSON.stringify([{ model: 'matrix', system: 'matrix', prompt: 'matrix', answer: 'matrix' }])}::text::jsonb)`;
        await tx`insert into chief_briefings (id, entity_id, briefing_date, narrative, facts_json, agent_run_id, created_by)
          values (${chiefBriefing}, ${e}, '2000-01-01', 'matrix briefing', '{}'::jsonb, ${agentRun},
                  ${AGENT_PRINCIPAL_IDS['agent:chief']})`;
        await tx`insert into notifications (id, user_id, entity_id, type, subject_type, subject_id, dedupe_key) values
          (${ownNotice}, ${ownerId}, ${e}, 'lead_assigned', 'opportunity', ${opportunity}, ${`matrix:${ownNotice}`}),
          (${othersNotice}, ${otherUserId}, ${e}, 'lead_assigned', 'opportunity', ${opportunity}, ${`matrix:${othersNotice}`})`;
        await tx`insert into ask_conversations (id, user_id, entity_id, entity_ids, title) values
          (${ownConversation}, ${ownerId}, ${e}, ${[e]}::smallint[], 'matrix question'),
          (${othersConversation}, ${otherUserId}, ${e}, ${[e]}::smallint[], 'matrix question')`;
        await tx`insert into ask_messages (id, conversation_id, user_id, entity_id, entity_ids, question, answer, outcome) values
          (${ownAskMessage}, ${ownConversation}, ${ownerId}, ${e}, ${[e]}::smallint[], 'matrix question', 'matrix answer', 'answered'),
          (${othersAskMessage}, ${othersConversation}, ${otherUserId}, ${e}, ${[e]}::smallint[], 'matrix question', 'matrix answer', 'answered')`;
        await tx`insert into principals (id, kind, display_name) values
          (${ownVoiceSession}, 'voice_session', 'matrix voice'),
          (${othersVoiceSession}, 'voice_session', 'matrix voice')`;
        await tx`insert into voice_sessions (id, user_id, entity_id, entity_ids, mode, consent_recording, ended_at, minutes, max_minutes) values
          (${ownVoiceSession}, ${ownerId}, ${e}, ${[e]}::smallint[], 'teach', true, now(), 3, 15),
          (${othersVoiceSession}, ${otherUserId}, ${e}, ${[e]}::smallint[], 'ask', false, null, null, 15)`;
        await tx`insert into targets (id, entity_id, scope, subject_id, team_id, metric, period, starts_on, value, set_by) values
          (${ownTarget}, ${e}, 'caller', ${ownerId}, ${team}, 'calls', 'day', '2026-01-01', 10, ${ownerId}),
          (${othersTarget}, ${e}, 'caller', ${otherUserId}, ${team}, 'calls', 'day', '2026-01-01', 12, ${ownerId}),
          (${teamTarget}, ${e}, 'team', ${team}, ${team}, 'calls', 'week', '2025-12-29', 80, ${ownerId})`;
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, created_by)
          values (${file}, ${e}, 'import', 'matrix', ${`matrix/${file}`}, 'matrix.csv', 'text/csv', 1, ${sha}, ${ownerId})`;
        for (const [purpose, fileId, type] of purposeFiles) {
          // A package label's file is stored under its own key (files_package_label_key_check).
          const fileKey =
            purpose === 'package_label_sheet'
              ? `${String(e)}/${purpose}/${fileId}.pdf`
              : `matrix/${fileId}`;
          await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
            values (${fileId}, ${e}, ${purpose}, 'matrix', ${fileKey}, 'matrix file', ${type}, 1, ${sha}, 'ready', ${ownerId})`;
        }
        // J3: the company's customer's bill and identity paper, each filed from its own customer
        // document, the paper's last four digits, and a requirement of the company.
        // Offsets of their own: Q1's label sheet holds the file at 0x90, U2's purchase order PDF
        // at 0xa0 and FN1's proforma PDF at 0xa4.
        const billFile = per(e, 0xa5);
        const idFile = per(e, 0xa6);
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, account_id, created_by) values
          (${billFile}, ${e}, 'customer_document', 'matrix', ${`matrix/${billFile}`}, 'matrix file', 'image/jpeg', 1, ${sha}, 'ready', ${account}, ${ownerId}),
          (${idFile}, ${e}, 'customer_document', 'matrix', ${`matrix/${idFile}`}, 'matrix file', 'image/jpeg', 1, ${sha}, 'ready', ${account}, ${ownerId})`;
        await tx`insert into documents (id, entity_id, account_id, requirement_key, kind, file_id, sensitive, filed_by_kind, filed_by) values
          (${billFile}, ${e}, ${account}, 'electricity_bill', 'electricity_bill', ${billFile}, false, 'person', ${ownerId}),
          (${idFile}, ${e}, ${account}, 'identity_proof', 'identity_proof', ${idFile}, true, 'person', ${ownerId})`;
        await tx`insert into identity_documents (id, entity_id, account_id, document_id, kind, last4, masked_file_id, created_by)
          values (${idFile}, ${e}, ${account}, ${idFile}, 'aadhaar', '0000', ${idFile}, ${ownerId})`;
        await tx`insert into document_requirements (id, entity_id, flow, step_key, requirement_key, mandatory, accepted_kinds, position)
          values (${billFile}, ${e}, 'surya_ghar', 'dbt_tracking', 'bank_proof', false, array['bank_proof'], 9)`;
        rows.files.push(
          { key: billFile, entities: only, purpose: 'customer_document' },
          { key: idFile, entities: only, purpose: 'customer_document', sensitive: true },
        );
        rows.documents.push(
          { key: billFile, entities: only },
          { key: idFile, entities: only, sensitive: true },
        );
        rows.identity_documents.push({ key: idFile, entities: only, sensitive: true });
        rows.document_requirements.push({ key: billFile, entities: only });
        await tx`insert into knowledge_files (id, entity_id, file_id, title, sensitivity, source_type, state, created_by)
          values (${vaultFile}, ${e}, ${per(e, 0x17)}, ${`matrix vault file ${e.toString()}`}, 'staff_ai_ok', 'pdf', 'indexed', ${ownerId})`;
        await tx`insert into knowledge_chunks (id, knowledge_file_id, entity_id, sensitivity, position, chunk_text, embedding)
          values (${vaultChunk}, ${vaultFile}, ${e}, 'staff_ai_ok', 0, 'matrix passage', array_fill(0.1::real, array[1024])::vector)`;
        await tx`insert into playbook_directives (id, entity_id, type, audience, title, text, state, approved_by, approved_at, checked_at, created_by) values
          (${directive}, ${e}, 'faq', 'staff', 'matrix rule', 'matrix rule text', 'approved', ${ownerId}, now(), now(), ${ownerId}),
          (${otherDirective}, ${e}, 'faq', 'staff', 'matrix rule two', 'matrix rule text two', 'approved', ${ownerId}, now(), now(), ${ownerId})`;
        await tx`insert into playbook_conflict_checks (id, entity_id, directive_id, other_id, distance, label, reason)
          values (${conflictCheck}, ${e}, ${directive}, ${otherDirective}, 0.1, 'none', 'matrix reason')`;
        await tx`insert into caller_profiles (id, user_id, entity_id, is_converter, presence) values
          (${ownProfile}, ${ownerId}, ${e}, true, 'present'),
          (${othersProfile}, ${otherUserId}, ${e}, false, 'away')`;
        await tx`insert into entity_channels (id, entity_id, channel, number_e164, is_active, created_by)
          values (${channel}, ${e}, 'missed_call', ${`+91800000000${e.toString()}`}, false, ${ownerId})`;
        await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id, contact_phone_id, opportunity_id, assignee_id, created_by) values
          (${thread}, ${e}, ${channel}, ${`9197000${(10000 + e).toString()}`}, ${account}, ${phone}, ${opportunity}, ${ownerId}, ${ownerId}),
          (${unmatchedThread}, ${e}, ${channel}, ${`9197100${(10000 + e).toString()}`}, null, null, null, null, ${ownerId})`;
        await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, provider_message_id, body_masked) values
          (${message}, ${e}, ${thread}, 'inbound', 'text', ${`wamid.matrix.${message}`}, 'matrix message'),
          (${unmatchedMessage}, ${e}, ${unmatchedThread}, 'inbound', 'text', ${`wamid.matrix.${unmatchedMessage}`}, 'matrix message')`;
        await tx`insert into whatsapp_templates (id, entity_id, name, label, category, created_by)
          values (${waTemplate}, ${e}, 'matrix_template', 'Matrix template', 'utility', ${ownerId})`;
        await tx`insert into whatsapp_milestones (id, entity_id, milestone, template_id, is_active, created_by)
          values (${waMilestone}, ${e}, 'handover_kit', ${waTemplate}, false, ${ownerId})`;
        await tx`insert into ingest_sources (id, entity_id, provider, external_id, name, pipeline_id, created_by)
          values (${ingestSource}, ${e}, 'website', ${`matrix-${e.toString()}.invalid`}, 'matrix site', ${pipeline.id}, ${ownerId})`;
        await tx`insert into ingest_keys (id, entity_id, label, key_hash, key_hint, revoked_at, revoked_by, created_by)
          values (${ingestKey}, ${e}, 'matrix key', ${`${'0'.repeat(60)}${(0xb000 + e).toString(16)}`}, 'mtrx', now(), ${ownerId}, ${ownerId})`;
        await tx`insert into lead_qualifications (opportunity_id, entity_id, pump_depth_ft, updated_by)
          values (${opportunity}, ${e}, 120, ${ownerId})`;
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
          values (${recording}, ${e}, 'call_recording', 'matrix', ${`matrix/${recording}`}, 'matrix file', 'audio/mpeg', 1, ${sha}, 'ready', ${ownerId})`;
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
          values (${transcript}, ${e}, 'call_transcript', 'matrix', ${`matrix/${transcript}`}, 'matrix file', 'text/plain', 1, ${sha}, 'ready', ${ownerId})`;
        await tx`insert into provider_calls (id, entity_id, opportunity_id, contact_phone_id, caller_id, direction, series, purpose, provider_call_sid, status, started_at, ended_at, duration_s, recording_file_id, transcript_file_id, call_id)
          values (${providerCall}, ${e}, ${opportunity}, ${phone}, ${ownerId}, 'outbound', '140', 'promotional', ${`matrix-${providerCall}`}, 'completed', now(), now(), 30, ${recording}, ${transcript}, ${call})`;
        await tx`insert into copilot_notes (id, entity_id, opportunity_id, provider_call_id, kind, body, created_by)
          values (${copilotNote}, ${e}, ${opportunity}, ${providerCall}, 'call_summary', 'matrix summary', ${AGENT_PRINCIPAL_IDS['agent:copilot']})`;
        await tx`insert into import_mapping_templates (id, entity_id, kind, name, mapping_json, created_by)
          values (${template}, ${e}, 'leads', 'matrix template', '{}'::jsonb, ${ownerId})`;
        await tx`insert into import_jobs (id, entity_id, kind, file_id, template_id, format, columns_json, created_by)
          values (${job}, ${e}, 'leads', ${file}, ${template}, 'csv', '[]'::jsonb, ${ownerId})`;
        await tx`insert into import_rows (job_id, entity_id, row_no, raw_json, created_by)
          values (${job}, ${e}, 1, '{}'::jsonb, ${ownerId})`;
        await tx`insert into pipelines (id, entity_id, key, name, segment)
          values (${pipelineE}, ${e}, ${`matrix-${e.toString()}`}, ${`matrix pipeline ${e}`}, 'farmer_pumps')`;
        await tx`insert into pipeline_stages (id, pipeline_id, entity_id, key, name, position)
          values (${stageE}, ${pipelineE}, ${e}, ${`matrix-${e.toString()}`}, ${`matrix stage ${e}`}, 1)`;
        await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
          values (${priceList}, ${tierId('dealer')}, ${e}, 9000, '2090-01-01', now())`;
        await tx`insert into call_dispositions (id, entity_id, segment, key, code, label, next_action, position)
          values (${outcome}, ${e}, 'commercial_epc', 9, 'matrix_outcome', 'matrix outcome', 'retry', 9)`;
        // Matches no lead: a lead would need to be a hundred years old.
        await tx`insert into lead_score_rules (id, entity_id, factor, match_json, points, position, created_by)
          values (${scoreRule}, ${e}, 'age_days', '{"minDays": 36500}'::jsonb, 1, 50, ${ownerId})`;
        // After the company's price list, which the quote names.
        await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, site_id, tier_id,
                   price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, subtotal, cgst,
                   sgst, igst, tax_total, round_off, grand_total, created_by)
          values (${quote}, ${e}, ${`MX${e.toString()}/Q/2098-99/0001`}, '2098-99', ${opportunity}, ${account},
                  ${site}, ${tierId('dealer')}, ${priceList}, 'none', '08', 'intra', now() + interval '15 days',
                  0, 0, 0, 0, 0, 0, 0, ${ownerId})`;
        await tx`insert into quote_lines (id, entity_id, quote_id, position, item_id, sku, description, unit, qty,
                   unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value, cgst, sgst, igst, line_total)
          values (${quoteLine}, ${e}, ${quote}, 1, ${item}, 'FX-MATRIX', 'matrix item', 'nos', 1, 0, '8413',
                  ${itemRate}, 0.00, 0, 0, 0, 0, 0)`;
        await tx`insert into quote_versions (id, entity_id, quote_id, version, snapshot_json, created_by)
          values (${quoteVersion}, ${e}, ${quote}, 1, '{}'::jsonb, ${ownerId})`;
        await tx`insert into referral_partners (account_id, code, created_by)
          values (${account}, ${`MX${e.toString()}PARTNER`}, ${ownerId})`;
        await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, site_id,
                   tier_id, price_list_id, place_of_supply_state, supply_kind, subtotal, cgst, sgst, igst,
                   tax_total, round_off, grand_total, created_by)
          values (${leadOrder}, ${e}, ${`MX${e.toString()}/SO/2098-99/0001`}, '2098-99', ${quote}, ${opportunity},
                  ${account}, ${site}, ${tierId('dealer')}, ${priceList}, '08', 'intra', 0, 0, 0, 0, 0, 0, 0,
                  ${ownerId}),
                 (${dealerOrder}, ${e}, ${`MX${e.toString()}/SO/2098-99/0002`}, '2098-99', null, null,
                  ${account}, null, ${tierId('dealer')}, ${priceList}, '08', 'intra', 0, 0, 0, 0, 0, 0, 0,
                  ${ownerId})`;
        await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku, description,
                   unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value, cgst, sgst, igst, line_total)
          values (${leadOrderLine}, ${e}, ${leadOrder}, 1, ${item}, 'FX-MATRIX', 'matrix item', 'nos', 1, 0,
                  '8413', ${itemRate}, 0.00, 0, 0, 0, 0, 0),
                 (${dealerOrderLine}, ${e}, ${dealerOrder}, 1, ${item}, 'FX-MATRIX', 'matrix item', 'nos', 1, 0,
                  '8413', ${itemRate}, 0.00, 0, 0, 0, 0, 0)`;
        // H2: the lead's order needs the item, and held it in the group's bin until a person
        // released it (released, so the bin's reserved quantity stays as the ledger left it).
        const need = per(e, 0x90);
        const reservation = per(e, 0x91);
        await tx`insert into reservation_needs (id, entity_id, sales_order_id, sales_order_line_id, item_id,
                   qty_needed, qty_backordered, queued_at)
          values (${need}, ${e}, ${leadOrder}, ${leadOrderLine}, ${item}, 1, 1, now())`;
        await tx`insert into reservations (id, entity_id, sales_order_id, sales_order_line_id, item_id,
                   warehouse_id, bin_id, qty, state, expires_at, release_kind, released_reason, created_by)
          values (${reservation}, ${e}, ${leadOrder}, ${leadOrderLine}, ${item}, ${hub}, ${bin}, 1,
                  'released', now(), 'by_hand', 'matrix release', ${ownerId})`;
        rows.reservation_needs.push({ key: need, entities: only });
        rows.reservations.push({ key: reservation, entities: only });
        // D2: a draft delivery of the lead's order from the group's hub, one line picked by the
        // company's matrix serial (its gain stands in for the pick), a package, its challan and an
        // e-way bill; read with the stock, the dispatch permission or the order.
        const dispatch = per(e, 0xc0);
        const dispatchLine = per(e, 0xc1);
        const dispatchPick = per(e, 0xc2);
        const dispatchSerial = per(e, 0xc3);
        const dispatchPackage = per(e, 0xc4);
        const challan = per(e, 0xc5);
        const ewayBill = per(e, 0xc6);
        await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id, state, created_by)
          values (${dispatch}, ${e}, 9001, 'delivery', ${leadOrder}, ${hub}, 'draft', ${ownerId})`;
        await tx`insert into dispatch_lines (id, entity_id, dispatch_id, position, sales_order_line_id, item_id, qty, qty_picked, created_by)
          values (${dispatchLine}, ${e}, ${dispatch}, 1, ${leadOrderLine}, ${item}, 1, 1, ${ownerId})`;
        await tx`insert into dispatch_picks (id, entity_id, dispatch_id, dispatch_line_id, reservation_id, item_id, from_bin_id,
                   serial_id, qty, movement_id, created_by)
          values (${dispatchPick}, ${e}, ${dispatch}, ${dispatchLine}, ${reservation}, ${item}, ${bin},
                  ${per(e, 0x80)}, 1, ${per(e, 0x81)}, ${ownerId})`;
        await tx`insert into dispatch_serials (id, entity_id, dispatch_id, dispatch_line_id, serial_id, created_by)
          values (${dispatchSerial}, ${e}, ${dispatch}, ${dispatchLine}, ${per(e, 0x80)}, ${ownerId})`;
        await tx`insert into dispatch_packages (id, entity_id, dispatch_id, package_no, weight_kg, lines, created_by)
          values (${dispatchPackage}, ${e}, ${dispatch}, 1, 1.50,
                  ${JSON.stringify([{ lineId: dispatchLine, qty: '1.000' }])}::text::jsonb, ${ownerId})`;
        await tx`insert into delivery_challans (id, entity_id, dispatch_id, challan_no, fy, seq, created_by)
          values (${challan}, ${e}, ${dispatch}, ${`MX${e.toString()}/DC/2098-99/0001`}, '2098-99', 1, ${ownerId})`;
        await tx`insert into eway_bills (id, entity_id, dispatch_id, ewb_no, valid_from, valid_until, vehicle_no,
                   linked_ref_type, linked_ref, recorded_by)
          values (${ewayBill}, ${e}, ${dispatch}, '281234567890', now(), now() + interval '1 day', 'RJ14AB1234',
                  'challan', 'matrix challan', ${ownerId})`;
        rows.dispatches.push({ key: dispatch, entities: only });
        rows.dispatch_lines.push({ key: dispatchLine, entities: only });
        rows.dispatch_picks.push({ key: dispatchPick, entities: only });
        rows.dispatch_serials.push({ key: dispatchSerial, entities: only });
        rows.dispatch_packages.push({ key: dispatchPackage, entities: only });
        rows.delivery_challans.push({ key: challan, entities: only });
        rows.eway_bills.push({ key: ewayBill, entities: only });
        // A consignment value kept apart as a transfer's is (a cost, finance.cost.read only).
        await tx`insert into dispatch_costs (dispatch_id, entity_id, consignment_value)
          values (${dispatch}, ${e}, 1.00)`;
        rows.dispatch_costs.push({ key: dispatch, entities: only });
        // R2: a customer return of the dispatch's line and serial, and a lot of leftover stock in
        // the group's bin; each read with the stock (the matrix's rows are written by the owner).
        const stockReturn = per(e, 0xf0);
        const returnLine = per(e, 0xf1);
        const returnSerial = per(e, 0xf2);
        const lot = per(e, 0xf3);
        await tx`insert into stock_returns (id, entity_id, return_no, kind, dispatch_id, warehouse_id, state,
                   reason, created_by)
          values (${stockReturn}, ${e}, 9001, 'customer', ${dispatch}, ${hub}, 'draft', 'matrix return',
                  ${ownerId})`;
        await tx`insert into stock_return_lines (id, entity_id, return_id, position, dispatch_line_id, item_id, qty,
                   created_by)
          values (${returnLine}, ${e}, ${stockReturn}, 1, ${dispatchLine}, ${item}, 1, ${ownerId})`;
        await tx`insert into stock_return_serials (id, entity_id, return_id, return_line_id, serial_id, created_by)
          values (${returnSerial}, ${e}, ${stockReturn}, ${returnLine}, ${per(e, 0x80)}, ${ownerId})`;
        await tx`insert into surplus_pool (id, entity_id, item_id, warehouse_id, bin_id, qty, source_kind,
                   source_id, state, created_by)
          values (${lot}, ${e}, ${item}, ${hub}, ${bin}, 1, 'dispatch', ${dispatch}, 'available', ${ownerId})`;
        rows.stock_returns.push({ key: stockReturn, entities: only });
        rows.stock_return_lines.push({ key: returnLine, entities: only });
        rows.stock_return_serials.push({ key: returnSerial, entities: only });
        rows.surplus_pool.push({ key: lot, entities: only });
        await tx`insert into dealer_terms (id, entity_id, account_id, credit_limit, credit_days, created_by)
          values (${terms}, ${e}, ${account}, 1.00, 1, ${ownerId})`;
        await tx`insert into dealer_outstanding (id, entity_id, account_id, outstanding, as_of, entered_by)
          values (${outstanding}, ${e}, ${account}, 0, '2098-04-01', ${ownerId})`;
        // A rule of the company's partner far in the future, so it never prices a real order.
        await tx`insert into commission_rules (id, partner_id, basis, amount, effective_from, created_by)
          values (${commissionRule}, ${account}, 'fixed', 1.00, '2098-04-01', ${ownerId})`;
        await tx`insert into commission_accruals (id, entity_id, partner_id, opportunity_id, sales_order_id,
                   commission_rule_id, basis, rate, measure, amount, created_by)
          values (${commission}, ${e}, ${account}, ${opportunity}, ${leadOrder}, ${commissionRule}, 'fixed',
                  1.00, 1, 1.00, ${ownerId})`;
        await tx`insert into proformas (id, entity_id, proforma_no, fy, sales_order_id, place_of_supply_state,
                   supply_kind, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
          values (${proforma}, ${e}, ${`MX${e.toString()}/PI/2098-99/0001`}, '2098-99', ${leadOrder}, '08',
                  'intra', 0, 0, 0, 0, 0, 0, 0, ${ownerId})`;
        await tx`insert into proforma_lines (id, entity_id, proforma_id, sales_order_line_id, position, item_id,
                   sku, description, unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value,
                   cgst, sgst, igst, line_total)
          values (${proformaLine}, ${e}, ${proforma}, ${leadOrderLine}, 1, ${item}, 'FX-MATRIX', 'matrix item',
                  'nos', 1, 0, '8413', ${itemRate}, 0.00, 0, 0, 0, 0, 0)`;
        // G5: a template of one valid step, so the reads that parse the steps answer a holder.
        await tx`insert into payment_milestone_templates (id, entity_id, segment, version, steps_json, created_by)
          values (${paymentTerms}, ${e}, 'farmer_pumps', 9000,
                  '[{"key":"full","label":"Full payment","percent":"100.00","amount":null,"dueRule":"on_confirmation","dueDays":null,"loanGate":"none"}]'::jsonb,
                  ${ownerId})`;
        await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                   due_rule, state, created_by)
          values (${milestone}, ${e}, ${leadOrder}, 1, 'matrix', 'matrix milestone', 0, 'on_confirmation',
                  'pending', ${ownerId})`;
        // FN3: a reminder of that milestone on the customer's chat, on a day no suite reaches.
        await tx`insert into payment_reminders (id, entity_id, payment_milestone_id, sales_order_id, account_id,
                   days_after_due, reminded_on, amount_due, with_upi, thread_id, message_id, created_by)
          values (${per(e, 0xc0)}, ${e}, ${milestone}, ${leadOrder}, ${account}, 0, '2098-04-01', 1.00, false,
                  ${thread}, ${message}, ${ownerId})`;
        // J1: the owner's project of the lead's order, with one step, a second person on it, and
        // a checklist of a version no suite publishes.
        const project = per(e, 0x90);
        const projectTemplate = per(e, 0x91);
        const projectStep = per(e, 0x92);
        const projectPerson = per(e, 0x93);
        await tx`insert into project_flow_templates (id, entity_id, segment, version, steps_json, published_by)
          values (${projectTemplate}, ${e}, 'commercial_epc', 9000, '[{"key": "survey", "title": "matrix step", "requires": []}]'::jsonb, ${ownerId})`;
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id, segment,
                   scheme, flow, template_version_id, owner_id, created_by)
          values (${project}, ${e}, ${`MX${e.toString()}/PRJ/2098-99/0001`}, '2098-99', ${leadOrder}, ${account},
                  ${site}, 'commercial_epc', 'none', 'standard', ${projectTemplate}, ${ownerId}, ${ownerId})`;
        await tx`insert into project_milestones (id, entity_id, project_id, position, key, title)
          values (${projectStep}, ${e}, ${project}, 1, 'survey', 'matrix step')`;
        await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
          values (${projectPerson}, ${e}, ${project}, ${otherUserId}, ${ownerId})`;
        // J7: the project's ask for the survey's bill, sent on the customer's chat, and the photo
        // the customer sent back with its masked copy (the platform's, as the worker makes it),
        // waiting for a person in the trial.
        const docRequest = per(e, 0xd0);
        const sentPhoto = per(e, 0xd1);
        const photoCopy = per(e, 0xd2);
        const photoMessage = per(e, 0xd3);
        const docIntake = per(e, 0xd4);
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, account_id, created_by) values
          (${sentPhoto}, ${e}, 'whatsapp_media', 'matrix', ${`matrix/${sentPhoto}`}, 'matrix file', 'image/jpeg', 1, ${sha}, 'ready', null, ${ownerId}),
          (${photoCopy}, ${e}, 'customer_document', 'matrix', ${`matrix/${photoCopy}`}, 'matrix file', 'image/jpeg', 1, ${sha}, 'ready', ${account}, ${SYSTEM_WORKERS_PRINCIPAL_ID})`;
        await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, provider_message_id, file_id)
          values (${photoMessage}, ${e}, ${thread}, 'inbound', 'media', ${`wamid.matrix.${photoMessage}`}, ${sentPhoto})`;
        await tx`insert into document_requests (id, entity_id, project_id, account_id, step_key, requirement_keys,
                   requested_on, requested_by, send_outcome, thread_id, message_id, sent_at)
          values (${docRequest}, ${e}, ${project}, ${account}, 'survey', array['electricity_bill'], '2098-01-01',
                  ${ownerId}, 'queued', ${thread}, ${message}, now())`;
        await tx`insert into document_intakes (id, entity_id, request_id, project_id, account_id, thread_id, message_id,
                   source_file_id, state, sender_is_customer, scan_clean, masked_file_id, suggested_kind,
                   confidence, classified_at, review_reason, created_by)
          values (${docIntake}, ${e}, ${docRequest}, ${project}, ${account}, ${thread}, ${photoMessage}, ${sentPhoto},
                  'masked', true, true, ${photoCopy}, 'electricity_bill', 0.5, now(), 'trial', ${ownerId})`;
        rows.document_requests.push({ key: docRequest, entities: only });
        rows.document_intakes.push({ key: docIntake, entities: only });
        rows.files.push(
          { key: sentPhoto, entities: only, purpose: 'whatsapp_media' },
          { key: photoCopy, entities: only, purpose: 'customer_document', intakeCopy: true },
        );
        rows.whatsapp_messages.push({ key: photoMessage, entities: only, leadIn: only });
        // AG2: the alert that the project's step ran past its days, raised to nobody in particular
        // (its General Managers), so the matrix reads it with projects.read alone.
        const slaAlert = per(e, 0x95);
        await tx`insert into project_sla_alerts (id, entity_id, project_id, milestone_id, days_late, created_by)
          values (${slaAlert}, ${e}, ${project}, ${projectStep}, 3, ${ownerId})`;
        rows.project_sla_alerts.push({ key: slaAlert, entities: only });
        // J6: the step's checklist of a version no suite publishes, an inspection the second
        // person submitted, and a labour charge on the project.
        const checklist = per(e, 0xa0);
        const inspection = per(e, 0xa1);
        const costLine = per(e, 0xa2);
        await tx`insert into checklists (id, entity_id, segment, step_key, version, items_json, published_by)
          values (${checklist}, ${e}, 'commercial_epc', 'survey', 9000,
                  '[{"key": "earthing", "label": "matrix item", "kind": "yes_no", "min": null, "max": null}]'::jsonb,
                  ${ownerId})`;
        await tx`insert into qc_inspections (id, entity_id, project_id, milestone_id, checklist_id, answers_json,
                   submitted_at, submitted_by)
          values (${inspection}, ${e}, ${project}, ${projectStep}, ${checklist},
                  '[{"key": "earthing", "value": true}]'::jsonb, now(), ${otherUserId})`;
        await tx`insert into project_cost_lines (id, entity_id, project_id, kind, quantity, rate, amount, created_by)
          values (${costLine}, ${e}, ${project}, 'labour', 1, 100.00, 100.00, ${ownerId})`;
        // F3: the project's survey the second person started, a photo of it on the company's
        // survey photo, and the customer's signature on the company's signature file.
        const survey = per(e, 0xf0);
        const surveyPhoto = per(e, 0xf1);
        const signature = per(e, 0xf3);
        await tx`insert into surveys (id, entity_id, project_id, kind, engineer_id, answers_json, created_by)
          values (${survey}, ${e}, ${project}, 'rooftop', ${otherUserId}, '{"roofAreaSqm": 40}'::jsonb,
                  ${otherUserId})`;
        await tx`insert into survey_photos (id, entity_id, survey_id, project_id, file_id, requirement_code, added_by)
          values (${surveyPhoto}, ${e}, ${survey}, ${project}, ${per(e, 0xf2)}, 'site_photos', ${ownerId})`;
        await tx`insert into project_signatures (id, entity_id, project_id, milestone_id, file_id, signer_name, recorded_by)
          values (${signature}, ${e}, ${project}, ${projectStep}, ${per(e, 0xf4)}, 'matrix signer', ${ownerId})`;
        await tx`insert into accounts (id, type, name, created_by) values (${twin}, 'farm', ${`matrix account ${e}`}, ${ownerId})`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
          values (${twinLink}, ${twin}, ${e}, ${ownerId}, ${team}, ${ownerId})`;
        await tx`insert into duplicate_candidates (id, entity_id, kind, account_id, other_account_id, reason, confidence, created_by)
          values (${candidate}, ${e}, 'customer', ${account}, ${twin}, 'name_village', 60, ${ownerId})`;
        await tx`insert into opportunities (id, entity_id, account_id, site_id, pipeline_id, stage_id, owner_id, team_id, created_by)
          values (${secondLead}, ${e}, ${account}, ${site}, ${pipeline.id}, ${firstStage}, ${ownerId}, ${team}, ${ownerId})`;
        await tx`insert into duplicate_candidates (id, entity_id, kind, opportunity_id, other_opportunity_id, reason, confidence, created_by)
          values (${leadPair}, ${e}, 'lead', ${opportunity}, ${secondLead}, 'phone', 95, ${ownerId})`;
        await tx`insert into customer_merges (id, entity_id, kept_account_id, merged_account_id, moved_json, created_by)
          values (${merge}, ${e}, ${account}, ${twin}, '{}'::jsonb, ${ownerId})`;
        await tx`insert into user_entity_roles (id, user_id, entity_id, role_id, team_id, created_by) values
          (${ownerRole}, ${ownerId}, ${e}, ${MATRIX_ROLE}, ${team}, ${ownerId}),
          (${otherRole}, ${otherUserId}, ${e}, ${MATRIX_ROLE}, ${team}, ${ownerId})`;
        // Their teams since long ago, so the trigger finds nothing to add as this commits.
        await tx`insert into team_membership_changes (id, entity_id, user_id, team_id, from_at) values
          (${ownerStay}, ${e}, ${ownerId}, ${team}, '2020-01-01'),
          (${otherStay}, ${e}, ${otherUserId}, ${team}, '2020-01-01')`;

        rows.entities.push({ key: e.toString(), entities: only });
        rows.teams.push({ key: team, entities: only });
        rows.contacts.push({ key: contact, entities: only, leadIn: only });
        rows.contact_phones.push({ key: phone, entities: only, leadIn: only });
        rows.accounts.push(
          { key: account, entities: only, leadIn: only },
          { key: twin, entities: only, leadIn: [] },
        );
        rows.account_entities.push(
          { key: link, entities: only, leadIn: only },
          { key: twinLink, entities: only, leadIn: [] },
        );
        rows.duplicate_candidates.push(
          { key: candidate, entities: only, leadIn: [] },
          { key: leadPair, entities: only, onLead: true },
        );
        rows.opportunities.push({ key: secondLead, entities: only });
        rows.customer_merges.push({ key: merge, entities: only, leadIn: only });
        rows.account_contacts.push({ key: `${account}/${contact}`, entities: only, leadIn: only });
        rows.customer_sites.push({ key: site, entities: only, leadIn: only });
        rows.opportunities.push({ key: opportunity, entities: only });
        rows.sizings.push({ key: sizing, entities: only });
        rows.calls.push({ key: call, entities: only });
        rows.quotes.push({ key: quote, entities: only });
        rows.quote_lines.push({ key: quoteLine, entities: only });
        rows.quote_versions.push({ key: quoteVersion, entities: only });
        rows.sales_orders.push(
          { key: leadOrder, entities: only },
          { key: dealerOrder, entities: only, leadIn: only, withCustomer: true },
        );
        rows.sales_order_lines.push(
          { key: leadOrderLine, entities: only },
          { key: dealerOrderLine, entities: only, leadIn: only, withCustomer: true },
        );
        rows.dealer_terms.push({ key: terms, entities: only, leadIn: only });
        rows.dealer_outstanding.push({ key: outstanding, entities: only, leadIn: only });
        rows.commission_accruals.push({ key: commission, entities: only });
        rows.proformas.push({ key: proforma, entities: only });
        rows.proforma_lines.push({ key: proformaLine, entities: only });
        rows.payment_milestone_templates.push({ key: paymentTerms, entities: only });
        rows.payment_milestones.push({ key: milestone, entities: only });
        rows.payment_reminders.push({ key: per(e, 0xc0), entities: only });
        rows.projects.push({ key: project, entities: only });
        rows.project_assignments.push({ key: projectPerson, entities: only });
        rows.project_milestones.push({ key: projectStep, entities: only });
        rows.project_flow_templates.push({ key: projectTemplate, entities: only });
        rows.checklists.push({ key: checklist, entities: only });
        rows.qc_inspections.push({ key: inspection, entities: only });
        rows.surveys.push({ key: survey, entities: only });
        rows.survey_photos.push({ key: surveyPhoto, entities: only });
        rows.project_signatures.push({ key: signature, entities: only });
        rows.project_cost_lines.push({ key: costLine, entities: only });
        rows.consents.push({ key: consent, entities: only, leadIn: only });
        rows.item_costs.push({ key: cost, entities: only });
        rows.document_sequences.push({ key: sequence, entities: only });
        rows.audit_logs.push({ key: audit, entities: only });
        rows.files.push({ key: file, entities: only, purpose: 'import' });
        // FN5: a receipt is read with the line that names it: the owner's draft, or the claim of
        // the person the owner manages.
        const receiptOf: Record<string, 'own' | 'managed'> = {
          [per(e, 0xc1)]: 'own',
          [per(e, 0xc3)]: 'managed',
        };
        for (const [purpose, fileId] of purposeFiles) {
          const hr = receiptOf[fileId];
          rows.files.push({
            key: fileId,
            entities: only,
            purpose,
            ...(hr === undefined ? {} : { hr }),
          });
        }
        rows.import_mapping_templates.push({ key: template, entities: only });
        rows.import_jobs.push({ key: job, entities: only });
        rows.import_rows.push({ key: `${job}/1`, entities: only });
        rows.pipelines.push({ key: pipelineE, entities: only });
        rows.pipeline_stages.push({ key: stageE, entities: only });
        rows.price_lists.push({ key: priceList, entities: only });
        rows.call_dispositions.push({ key: outcome, entities: only });
        rows.lead_score_rules.push({ key: scoreRule, entities: only });
        rows.referral_partners.push({ key: account, entities: only, leadIn: only });
        rows.tasks.push({ key: task, entities: only });
        rows.tags.push({ key: tag, entities: only });
        rows.opportunity_tags.push({ key: `${opportunity}/${tag}`, entities: only });
        rows.agent_configs.push({ key: agentConfig, entities: only });
        rows.agent_runs.push({ key: agentRun, entities: only });
        rows.agent_actions.push({ key: agentAction, entities: only });
        rows.inbox_items.push({ key: inboxItem, entities: only });
        rows.agent_run_traces.push({ key: agentTrace, entities: only });
        rows.chief_briefings.push({ key: chiefBriefing, entities: only });
        rows.caller_profiles.push(
          { key: ownProfile, entities: only },
          { key: othersProfile, entities: only, othersOwn: true },
        );
        rows.entity_channels.push({ key: channel, entities: only });
        rows.whatsapp_threads.push(
          { key: thread, entities: only, leadIn: only },
          { key: unmatchedThread, entities: only, unmatched: true },
        );
        rows.whatsapp_messages.push(
          { key: message, entities: only, leadIn: only },
          { key: unmatchedMessage, entities: only, unmatched: true },
        );
        rows.whatsapp_templates.push({ key: waTemplate, entities: only });
        rows.whatsapp_milestones.push({ key: waMilestone, entities: only });
        rows.ingest_sources.push({ key: ingestSource, entities: only });
        rows.ingest_keys.push({ key: ingestKey, entities: only });
        rows.lead_qualifications.push({ key: opportunity, entities: only });
        rows.provider_calls.push({ key: providerCall, entities: only });
        rows.files.push({ key: recording, entities: only, purpose: 'call_recording' });
        rows.files.push({ key: transcript, entities: only, purpose: 'call_transcript' });
        rows.copilot_notes.push({ key: copilotNote, entities: only });
        rows.knowledge_files.push({ key: vaultFile, entities: only });
        rows.knowledge_chunks.push({ key: vaultChunk, entities: only });
        rows.playbook_directives.push(
          { key: directive, entities: only },
          { key: otherDirective, entities: only },
        );
        rows.playbook_conflict_checks.push({ key: conflictCheck, entities: only });
        rows.targets.push(
          { key: ownTarget, entities: only },
          { key: othersTarget, entities: only, othersOwn: true },
          { key: teamTarget, entities: only },
        );
        rows.notifications.push(
          { key: ownNotice, entities: only },
          { key: othersNotice, entities: only, othersOwn: true },
        );
        rows.ask_conversations.push(
          { key: ownConversation, entities: only },
          { key: othersConversation, entities: only, othersOwn: true },
        );
        rows.ask_messages.push(
          { key: ownAskMessage, entities: only },
          { key: othersAskMessage, entities: only, othersOwn: true },
        );
        rows.voice_sessions.push(
          { key: ownVoiceSession, entities: only },
          { key: othersVoiceSession, entities: only, othersOwn: true },
        );
        rows.activities.push(
          { key: customerRow, entities: only, leadIn: only },
          { key: leadRow, entities: only, onLead: true },
        );
        rows.user_entity_roles.push(
          { key: ownerRole, entities: only, ownedByActor: true },
          { key: otherRole, entities: only },
        );
        rows.team_membership_changes.push(
          { key: ownerStay, entities: only },
          { key: otherStay, entities: only },
        );
      }

      // U1: one vendor of the group, with a contact and the matrix item, read acting in any
      // company; a quote of the group and one of each company.
      const vendor = id(0x0601);
      const vendorContact = id(0x0602);
      const itemVendor = id(0x0603);
      const groupQuote = id(0x0604);
      await tx`insert into vendors (id, name, created_by) values (${vendor}, 'matrix vendor', ${ownerId})`;
      await tx`insert into vendor_contacts (id, vendor_id, name, position, created_by)
        values (${vendorContact}, ${vendor}, 'matrix vendor person', 1, ${ownerId})`;
      await tx`insert into item_vendors (id, item_id, vendor_id, created_by)
        values (${itemVendor}, ${item}, ${vendor}, ${ownerId})`;
      await tx`insert into vendor_quotes (id, vendor_id, item_id, entity_id, rate, valid_from, valid_until, recorded_by)
        values (${groupQuote}, ${vendor}, ${item}, null, 90.0000, '2090-01-01', '2090-12-31', ${ownerId})`;
      for (const e of ALL_ENTITY_IDS) {
        await tx`insert into vendor_quotes (id, vendor_id, item_id, entity_id, rate, valid_from, valid_until, recorded_by)
          values (${per(e, 0x80)}, ${vendor}, ${item}, ${e}, 95.0000, '2090-01-01', '2090-12-31', ${ownerId})`;
        rows.vendor_quotes.push({ key: per(e, 0x80), entities: [e] });
      }
      const everyCompany = [...ALL_ENTITY_IDS];
      rows.vendors.push({ key: vendor, entities: everyCompany });
      rows.vendor_contacts.push({ key: vendorContact, entities: everyCompany });
      rows.item_vendors.push({ key: itemVendor, entities: everyCompany });
      rows.vendor_quotes.push({ key: groupQuote, entities: null });

      // TC2: one connector serving every company, under a Tally company name of each, with a
      // cursor, a sale, a purchase, a ledger, a snapshot and a tombstone in each company.
      const connector = id(0x0801);
      await tx`insert into principals (id, kind, display_name) values (${connector}, 'system', 'matrix connector')`;
      await tx`insert into tally_connectors (id, name, key_sealed, key_hint, created_by)
        values (${connector}, 'matrix connector', ${tx.json({ v: 1 })}, 'mx01', ${ownerId})`;
      for (const e of ALL_ENTITY_IDS) {
        const company = `MX Tally ${e.toString()}`;
        const guid = (n: number) =>
          `5f1c2a3b-4d5e-4f60-8a9b-0c1d2e3f4a5b-${(e * 16 + n).toString(16)}`;
        const cursor = per(e, 0xc0);
        const sale = per(e, 0xc1);
        const purchase = per(e, 0xc2);
        const ledger = per(e, 0xc3);
        const snapshot = per(e, 0xc4);
        const tombstone = per(e, 0xc5);
        const refused = per(e, 0xc6);
        await tx`insert into tally_connector_companies (connector_id, tally_company, entity_id, created_by)
          values (${connector}, ${company}, ${e}, ${ownerId})`;
        await tx`insert into tally_cursors (id, entity_id, tally_company, last_alter_id, connector_id)
          values (${cursor}, ${e}, ${company}, 10, ${connector})`;
        await tx`insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id, type, type_name,
            voucher_no, voucher_date, amount, is_cancelled, is_optional, payload_json, state, state_changed_at,
            received_at, updated_at)
          values (${sale}, ${e}, ${company}, ${connector}, ${guid(1)}, 5, 'sales', 'Sales', 'MX/1', '2090-01-01',
            100.00, false, false, '{}'::jsonb, 'received', now(), now(), now())`;
        await tx`insert into tally_purchase_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id, type,
            type_name, voucher_no, voucher_date, amount, is_cancelled, is_optional, payload_json, state,
            state_changed_at, received_at, updated_at)
          values (${purchase}, ${e}, ${company}, ${connector}, ${guid(2)}, 6, 'purchase', 'Purchase', 'MX/P1',
            '2090-01-01', 90.00, false, false, '{}'::jsonb, 'received', now(), now(), now())`;
        await tx`insert into tally_ledgers (id, entity_id, tally_company, connector_id, guid, alter_id, name, parent,
            opening_balance, closing_balance, as_of, received_at, updated_at)
          values (${ledger}, ${e}, ${company}, ${connector}, ${guid(3)}, 7, 'matrix ledger', 'Sundry Debtors',
            0.00, 100.00, '2090-01-01', now(), now())`;
        await tx`insert into tally_snapshots (id, entity_id, tally_company, connector_id, as_of, from_date, guid_count,
            live, tombstoned, missing, reappeared, state, compared_at)
          values (${snapshot}, ${e}, ${company}, ${connector}, now(), '2090-01-01', 2, 2, 1, 0, 0, 'applied', now())`;
        await tx`insert into tally_voucher_tombstones (id, entity_id, voucher_guid, voucher_type, snapshot_id, detected_at)
          values (${tombstone}, ${e}, ${guid(4)}, 'sales', ${snapshot}, now())`;
        await tx`insert into tally_refused_rows (id, entity_id, tally_company, connector_id, kind, guid, alter_id, reason, field, refused_at)
          values (${refused}, ${e}, ${company}, ${connector}, 'voucher', ${guid(5)}, 9, 'connector_refused', 'partyGstin', now())`;
        const only = [e];
        rows.tally_refused_rows.push({ key: refused, entities: only });
        rows.tally_connector_companies.push({ key: `${connector}/${company}`, entities: only });
        rows.tally_cursors.push({ key: cursor, entities: only });
        rows.tally_vouchers.push({ key: sale, entities: only });
        rows.tally_purchase_vouchers.push({ key: purchase, entities: only });
        rows.tally_ledgers.push({ key: ledger, entities: only });
        rows.tally_snapshots.push({ key: snapshot, entities: only });
        rows.tally_voucher_tombstones.push({ key: tombstone, entities: only });
      }

      // TC3: in each company the sale linked to the lead's order by hand, and a payment on the
      // order's milestone, written straight past the definers.
      for (const e of ALL_ENTITY_IDS) {
        const link = per(e, 0xd0);
        const payment = per(e, 0xd1);
        const sale = per(e, 0xc1);
        const leadOrder = per(e, 0x31);
        await tx`insert into reconciliation_links (id, entity_id, tally_voucher_id, voucher_alter_id, sales_order_id,
            ref_type, ref_id, method, applied, created_by)
          values (${link}, ${e}, ${sale}, 5, ${leadOrder}, 'sales_order', ${leadOrder}, 'manual', 1.00, ${ownerId})`;
        await tx`insert into payments (id, entity_id, account_id, sales_order_id, payment_milestone_id, tally_voucher_id,
            reconciliation_link_id, source, amount, paid_on, created_by)
          values (${payment}, ${e}, ${per(e, 0x02)}, ${leadOrder}, ${per(e, 0xa2)}, ${sale}, ${link}, 'tally_receipt',
            1.00, '2090-01-01', ${ownerId})`;
        const only = [e];
        rows.reconciliation_links.push({ key: link, entities: only });
        rows.payments.push({ key: payment, entities: only });
        // What was settled of money the order had no use for.
        const settled = per(e, 0xf7);
        await tx`insert into order_money_settlements (id, entity_id, sales_order_id, amount, note, created_by)
          values (${settled}, ${e}, ${leadOrder}, 1.00, 'matrix settlement', ${ownerId})`;
        rows.order_money_settlements.push({ key: settled, entities: only });
        // What came back of it, credited.
        const credited = per(e, 0xf6);
        await tx`insert into order_goods_credited (id, entity_id, sales_order_id, return_id, amount, created_by)
          values (${credited}, ${e}, ${leadOrder}, ${per(e, 0xf0)}, 1.00, ${ownerId})`;
        rows.order_goods_credited.push({ key: credited, entities: only });
      }

      // FN4: per company a month's stock valuation check, of a month no suite records.
      for (const e of ALL_ENTITY_IDS) {
        const check = per(e, 0xe4);
        await tx`insert into stock_valuation_checks (id, entity_id, month_end, version, bos_value, tally_value,
            tally_source, created_by)
          values (${check}, ${e}, '2090-01-31', 1, 100.00, 90.00, 'entered', ${ownerId})`;
        rows.stock_valuation_checks.push({ key: check, entities: [e] });
      }

      // U2: per company a reorder rule, a sent purchase order with one line and its rate, and a
      // goods receipt of it with its line and rate.
      for (const e of ALL_ENTITY_IDS) {
        const rule = per(e, 0x90);
        const order = per(e, 0x91);
        const orderLine = per(e, 0x92);
        const receipt = per(e, 0x93);
        const receiptLine = per(e, 0x94);
        const only = [e];
        await tx`insert into reorder_rules (id, entity_id, item_id, warehouse_id, reorder_level, reorder_qty, created_by)
          values (${rule}, ${e}, ${item}, ${hub}, 1, 2, ${ownerId})`;
        await tx`insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id, state, drafted_by,
                                              approved_by, approved_at, sent_at, sent_via, place_of_supply_state_code, created_by)
          values (${order}, ${e}, ${`MX${e.toString()}/PO/2098-99/0001`}, ${vendor}, ${hub}, 'partially_received', ${ownerId},
                  ${ownerId}, now(), now(), 'by_hand', '08', ${ownerId})`;
        await tx`insert into po_lines (id, po_id, entity_id, line_no, item_id, qty, purchase_unit, unit_factor, qty_received, hsn, created_by)
          values (${orderLine}, ${order}, ${e}, 1, ${item}, 2, 'nos', 1, 1, '8413', ${ownerId})`;
        await tx`insert into po_line_rates (po_line_id, entity_id, unit_rate, amount, created_by)
          values (${orderLine}, ${e}, 95.0000, 190.00, ${ownerId})`;
        await tx`insert into goods_receipts (id, entity_id, grn_no, po_id, warehouse_id, received_at, received_by, created_by)
          values (${receipt}, ${e}, ${`MX${e.toString()}/GRN/2098-99/0001`}, ${order}, ${hub}, now(), ${ownerId}, ${ownerId})`;
        await tx`insert into goods_receipt_lines (id, receipt_id, entity_id, po_line_id, item_id, bin_id, qty, stock_qty, is_serial_tracked, created_by)
          values (${receiptLine}, ${receipt}, ${e}, ${orderLine}, ${item}, ${bin}, 1, 1, false, ${ownerId})`;
        await tx`insert into goods_receipt_line_rates (receipt_line_id, entity_id, unit_rate)
          values (${receiptLine}, ${e}, 95.0000)`;
        rows.reorder_rules.push({ key: rule, entities: only });
        rows.purchase_orders.push({ key: order, entities: only });
        rows.po_lines.push({ key: orderLine, entities: only });
        rows.po_line_rates.push({ key: orderLine, entities: only });
        rows.goods_receipts.push({ key: receipt, entities: only });
        rows.goods_receipt_lines.push({ key: receiptLine, entities: only });
        rows.goods_receipt_line_rates.push({ key: receiptLine, entities: only });
        // R2: a supplier return of the receipt's line, read with the stock or by its sender.
        const supplierReturn = per(e, 0xf4);
        const supplierReturnLine = per(e, 0xf5);
        await tx`insert into stock_returns (id, entity_id, return_no, kind, goods_receipt_id, warehouse_id, state,
                   reason, created_by)
          values (${supplierReturn}, ${e}, 9002, 'supplier', ${receipt}, ${hub}, 'draft', 'matrix return',
                  ${ownerId})`;
        await tx`insert into stock_return_lines (id, entity_id, return_id, position, goods_receipt_line_id, item_id,
                   qty, bin_id, created_by)
          values (${supplierReturnLine}, ${e}, ${supplierReturn}, 1, ${receiptLine}, ${item}, 1, ${bin},
                  ${ownerId})`;
        rows.stock_returns.push({ key: supplierReturn, entities: only, supplierReturn: true });
        rows.stock_return_lines.push({
          key: supplierReturnLine,
          entities: only,
          supplierReturn: true,
        });
      }

      // HR1: a shift, a holiday and a leave type of the group and of each company; in each
      // company the owner's own employee record, a second person's whose manager the owner is, and
      // someone with no sign-in managed by nobody, each with a leave request and a movement.
      const groupShift = id(0x0701);
      const groupHoliday = id(0x0702);
      const groupLeaveType = id(0x0703);
      await tx`insert into shifts (id, entity_id, name, start_time, end_time, lunch_min, grace_min, weekly_off_days, created_by)
        values (${groupShift}, null, 'matrix group shift', '09:30', '18:00', 30, 10, '{7}', ${ownerId})`;
      await tx`insert into holidays (id, entity_id, on_date, name, created_by)
        values (${groupHoliday}, null, '2098-01-26', 'matrix group holiday', ${ownerId})`;
      await tx`insert into leave_types (id, entity_id, name, days_per_year, carries_forward, is_paid, created_by)
        values (${groupLeaveType}, null, 'matrix group leave', 12, false, true, ${ownerId})`;
      rows.shifts.push({ key: groupShift, entities: null });
      rows.holidays.push({ key: groupHoliday, entities: null });
      rows.leave_types.push({ key: groupLeaveType, entities: null });
      for (const e of ALL_ENTITY_IDS) {
        const only = [e];
        const [shiftE, holidayE, typeE] = [per(e, 0xb0), per(e, 0xb1), per(e, 0xb2)];
        const [own, managed, unmanaged] = [per(e, 0xb3), per(e, 0xb4), per(e, 0xb5)];
        const [ownAsk, managedAsk, unmanagedAsk] = [per(e, 0xb6), per(e, 0xb7), per(e, 0xb8)];
        const [ownMove, managedMove, unmanagedMove] = [per(e, 0xb9), per(e, 0xba), per(e, 0xbb)];
        await tx`insert into shifts (id, entity_id, name, start_time, end_time, lunch_min, grace_min, weekly_off_days, created_by)
          values (${shiftE}, ${e}, 'matrix shift', '09:30', '18:00', 30, 10, '{7}', ${ownerId})`;
        await tx`insert into holidays (id, entity_id, on_date, name, created_by)
          values (${holidayE}, ${e}, '2098-08-15', 'matrix holiday', ${ownerId})`;
        await tx`insert into leave_types (id, entity_id, name, days_per_year, carries_forward, is_paid, created_by)
          values (${typeE}, ${e}, 'matrix leave', 6, true, false, ${ownerId})`;
        await tx`insert into employees (id, entity_id, user_id, name, manager_id, shift_id, joined_on, created_by) values
          (${own}, ${e}, ${ownerId}, 'matrix own employee', null, ${shiftE}, '2090-01-01', ${ownerId}),
          (${managed}, ${e}, ${otherUserId}, 'matrix managed employee', ${own}, ${groupShift}, '2090-01-01', ${ownerId}),
          (${unmanaged}, ${e}, null, 'matrix unmanaged employee', null, null, '2090-01-01', ${ownerId})`;
        await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date, to_date, days, state, requested_by, decided_by, decided_at) values
          (${ownAsk}, ${e}, ${own}, ${typeE}, '2098-02-02', '2098-02-02', 1, 'requested', ${ownerId}, null, null),
          (${managedAsk}, ${e}, ${managed}, ${groupLeaveType}, '2098-02-02', '2098-02-02', 1, 'approved', ${otherUserId}, ${ownerId}, now()),
          (${unmanagedAsk}, ${e}, ${unmanaged}, ${typeE}, '2098-02-02', '2098-02-02', 1, 'requested', ${ownerId}, null, null)`;
        await tx`insert into leave_balances (id, entity_id, employee_id, leave_type_id, kind, days, leave_request_id, reason, created_by) values
          (${ownMove}, ${e}, ${own}, ${typeE}, 'grant', 6, null, 'matrix grant', ${ownerId}),
          (${managedMove}, ${e}, ${managed}, ${groupLeaveType}, 'use', -1, ${managedAsk}, null, ${ownerId}),
          (${unmanagedMove}, ${e}, ${unmanaged}, ${typeE}, 'adjust', 1, null, 'matrix adjust', ${ownerId})`;
        rows.shifts.push({ key: shiftE, entities: only });
        rows.holidays.push({ key: holidayE, entities: only });
        rows.leave_types.push({ key: typeE, entities: only });
        rows.employees.push(
          { key: own, entities: only, hr: 'own' },
          { key: managed, entities: only, hr: 'managed' },
          { key: unmanaged, entities: only, hr: 'unmanaged' },
        );
        rows.leave_requests.push(
          { key: ownAsk, entities: only, hr: 'own' },
          { key: managedAsk, entities: only, hr: 'managed' },
          { key: unmanagedAsk, entities: only, hr: 'unmanaged' },
        );
        rows.leave_balances.push(
          { key: ownMove, entities: only, hr: 'own' },
          { key: managedMove, entities: only, hr: 'managed' },
          { key: unmanagedMove, entities: only, hr: 'unmanaged' },
        );
      }

      // F4: an office of each company; a check-in and a submitted claim with its line of the
      // owner's own employee record (HR1's above), and of the person the owner manages.
      for (const e of ALL_ENTITY_IDS) {
        const only = [e];
        const [own, managed] = [per(e, 0xb3), per(e, 0xb4)];
        const office = per(e, 0xc4);
        const [ownEvent, managedEvent] = [per(e, 0xc5), per(e, 0xc6)];
        const [ownClaim, managedClaim] = [per(e, 0xc7), per(e, 0xc8)];
        const [ownLine, managedLine] = [per(e, 0xc9), per(e, 0xca)];
        await tx`insert into attendance_sites (id, entity_id, name, kind, lat, lng, radius_m, created_by)
          values (${office}, ${e}, 'matrix office', 'office', 28.0229, 73.3119, 200, ${ownerId})`;
        await tx`insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat, lng, accuracy_m, attendance_site_id, distance_m, within_geofence, needs_review, selfie_file_id, created_by) values
          (${ownEvent}, ${e}, ${own}, 'office_in', now(), 28.0229, 73.3119, 10, ${office}, 0, true, false, ${per(e, 0xc0)}, ${ownerId}),
          (${managedEvent}, ${e}, ${managed}, 'office_in', now(), 28.0329, 73.3119, 10, ${office}, 1112, false, true, ${per(e, 0xc2)}, ${otherUserId})`;
        await tx`insert into expense_claims (id, entity_id, employee_id, state, total, submitted_at, created_by) values
          (${ownClaim}, ${e}, ${own}, 'draft', 1.00, null, ${ownerId}),
          (${managedClaim}, ${e}, ${managed}, 'submitted', 1.00, now(), ${otherUserId})`;
        await tx`insert into expense_lines (id, entity_id, claim_id, category, spent_on, amount, description, receipt_file_id, created_by) values
          (${ownLine}, ${e}, ${ownClaim}, 'fuel', '2098-02-02', 1.00, 'matrix fuel', ${per(e, 0xc1)}, ${ownerId}),
          (${managedLine}, ${e}, ${managedClaim}, 'food', '2098-02-02', 1.00, 'matrix food', ${per(e, 0xc3)}, ${otherUserId})`;
        rows.attendance_sites.push({ key: office, entities: only });
        rows.attendance_events.push(
          { key: ownEvent, entities: only, hr: 'own' },
          { key: managedEvent, entities: only, hr: 'managed' },
        );
        rows.expense_claims.push(
          { key: ownClaim, entities: only, hr: 'own' },
          { key: managedClaim, entities: only, hr: 'managed' },
        );
        rows.expense_lines.push(
          { key: ownLine, entities: only, hr: 'own' },
          { key: managedLine, entities: only, hr: 'managed' },
        );
        // FN5: the managed line's job cost on the owner's project (J1's above), and a month's
        // reimbursement, a month no suite pays.
        const [cost, run] = [per(e, 0xd0), per(e, 0xd1)];
        await tx`insert into job_cost_entries (id, entity_id, project_id, type, amount, incurred_on, ref_type, ref_id, created_by)
          values (${cost}, ${e}, ${per(e, 0x90)}, 'expense', 1.00, '2098-02-02', 'expense_line', ${managedLine}, ${ownerId})`;
        await tx`insert into expense_reimbursements (id, entity_id, month_end, claim_count, total, created_by)
          values (${run}, ${e}, '2098-01-31', 1, 1.00, ${ownerId})`;
        rows.job_cost_entries.push({ key: cost, entities: only });
        rows.expense_reimbursements.push({ key: run, entities: only });
        // FN6: the dealer order's budget.
        await tx`insert into job_budgets (sales_order_id, entity_id, amount, uncosted_items)
          values (${per(e, 0x32)}, ${e}, 1.00, 0)`;
        rows.job_budgets.push({ key: per(e, 0x32), entities: only });
        // HR2: a request to correct a day of the owner's own record, of the person the owner
        // manages and of the person nobody manages; the decision on the managed check-in. 0xcb on:
        // J4's project and subsidy flow hold 0xd8 to 0xdb.
        const [unmanaged, ownFix, managedFix, unmanagedFix, review] = [
          per(e, 0xb5),
          per(e, 0xcb),
          per(e, 0xcc),
          per(e, 0xcd),
          per(e, 0xce),
        ];
        await tx`insert into regularisations (id, entity_id, employee_id, on_date, check_in_at, check_out_at, reason, state, requested_by, decided_by, decided_at, decision_note) values
          (${ownFix}, ${e}, ${own}, '2098-02-02', '2098-02-02 04:00:00+00', null, 'matrix forgot', 'requested', ${ownerId}, null, null, null),
          (${managedFix}, ${e}, ${managed}, '2098-02-02', '2098-02-02 04:00:00+00', '2098-02-02 12:30:00+00', 'matrix forgot', 'approved', ${otherUserId}, ${ownerId}, now(), null),
          (${unmanagedFix}, ${e}, ${unmanaged}, '2098-02-02', null, '2098-02-02 12:30:00+00', 'matrix forgot', 'rejected', ${ownerId}, ${ownerId}, now(), 'matrix no')`;
        await tx`insert into attendance_event_reviews (id, entity_id, event_id, decision, note, decided_by)
          values (${review}, ${e}, ${managedEvent}, 'accepted', null, ${ownerId})`;
        rows.regularisations.push(
          { key: ownFix, entities: only, hr: 'own' },
          { key: managedFix, entities: only, hr: 'managed' },
          { key: unmanagedFix, entities: only, hr: 'unmanaged' },
        );
        rows.attendance_event_reviews.push({ key: review, entities: only, hr: 'managed' });
      }

      // J2: each company's lender, and a loan on its dealer order, read with the customer there.
      for (const e of ALL_ENTITY_IDS) {
        const lender = per(e, 0x90);
        const loan = per(e, 0x91);
        await tx`insert into lenders (id, entity_id, name, created_by)
          values (${lender}, ${e}, ${`matrix lender ${e.toString()}`}, ${ownerId})`;
        await tx`insert into customer_loans (id, entity_id, account_id, sales_order_id, lender_id, amount, created_by)
          values (${loan}, ${e}, ${per(e, 0x02)}, ${per(e, 0x32)}, ${lender}, 1.00, ${ownerId})`;
        rows.lenders.push({ key: lender, entities: [e] });
        rows.customer_loans.push({ key: loan, entities: [e], leadIn: [e] });
      }

      // J5: each company's crew led by the owner with the second person in it, a visit by that
      // crew to the owner's project's step, and the second person's time away, all far ahead.
      for (const e of ALL_ENTITY_IDS) {
        const crew = per(e, 0xa0);
        const crewMember = per(e, 0xa1);
        const slot = per(e, 0xa2);
        const away = per(e, 0xa3);
        await tx`insert into crews (id, entity_id, name, lead_id, created_by)
          values (${crew}, ${e}, ${`matrix crew ${e.toString()}`}, ${ownerId}, ${ownerId})`;
        await tx`insert into crew_members (id, entity_id, crew_id, person_id, created_by)
          values (${crewMember}, ${e}, ${crew}, ${otherUserId}, ${ownerId})`;
        await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, crew_id, starts_at, ends_at,
                   proposed_by, created_by)
          values (${slot}, ${e}, ${per(e, 0x90)}, ${per(e, 0x92)}, ${crew}, '2098-06-01T04:00:00Z',
                  '2098-06-01T06:00:00Z', ${ownerId}, ${ownerId})`;
        await tx`insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind, created_by)
          values (${away}, ${e}, ${otherUserId}, '2098-06-02T00:00:00Z', '2098-06-03T00:00:00Z', 'training', ${ownerId})`;
        rows.crews.push({ key: crew, entities: [e] });
        rows.crew_members.push({ key: crewMember, entities: [e] });
        rows.schedule_slots.push({ key: slot, entities: [e] });
        rows.unavailability.push({ key: away, entities: [e] });
        // DP1: a grievance about the company's lead, an incident and the company's grievance
        // contact (left as it is when the company has one already).
        const privacyRequest = per(e, 0xe0);
        const privacyIncident = per(e, 0xe1);
        await tx`insert into privacy_requests (id, entity_id, kind, subject_kind, opportunity_id, details,
                   received_on, due_on, state, created_by)
          values (${privacyRequest}, ${e}, 'grievance', 'lead', ${per(e, 0x08)}, 'matrix grievance',
                  '2098-06-01', '2098-07-01', 'received', ${ownerId})`;
        await tx`insert into privacy_incidents (id, entity_id, detected_at, nature, records_affected,
                   board_due_at, people_due_at, created_by)
          values (${privacyIncident}, ${e}, '2098-06-01T00:00:00Z', 'matrix incident', 1,
                  '2098-06-04T00:00:00Z', '2098-06-04T00:00:00Z', ${ownerId})`;
        await tx`insert into privacy_contacts (entity_id, name, email, phone, created_by)
          values (${e}, 'matrix grievance officer', ${`matrix-grievance-${e.toString()}@shakti.test`},
                  '+919700000000', ${ownerId})
          on conflict (entity_id) do nothing`;
        // fu-erase-own: a choice made on a request, as the erasure's definer writes it.
        const privacyItem = per(e, 0xe2);
        await tx`insert into privacy_request_items (id, entity_id, request_id, kind, record_id, choice, created_by)
          values (${privacyItem}, ${e}, ${privacyRequest}, 'lead', ${per(e, 0x08)}, 'keep', ${ownerId})`;
        rows.privacy_request_items.push({ key: privacyItem, entities: [e] });
        rows.privacy_requests.push({ key: privacyRequest, entities: [e] });
        rows.privacy_incidents.push({ key: privacyIncident, entities: [e] });
        rows.privacy_contacts.push({ key: String(e), entities: [e] });
      }

      // HP1: feedback the owner sent from a screen of each company.
      for (const e of ALL_ENTITY_IDS) {
        const feedback = per(e, 0xd0);
        await tx`insert into help_feedback (id, entity_id, author_id, screen, body)
          values (${feedback}, ${e}, ${ownerId}, 'leads', 'matrix feedback')`;
        rows.help_feedback.push({ key: feedback, entities: [e] });
      }
      // J4: each company's PM Surya Ghar project on its dealer order, owned by the owner, with its
      // subsidy application, one gate submitted and the gate's history. The project and its flow
      // are cancelled, so the order stays free for the suites that make a project of it.
      for (const e of ALL_ENTITY_IDS) {
        // 0xd8 on: TC3's reconciliation link and payment hold 0xd0 and 0xd1.
        const project = per(e, 0xd8);
        const application = per(e, 0xd9);
        const gate = per(e, 0xda);
        const event = per(e, 0xdb);
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                   scheme, flow, state, cancel_reason, owner_id, created_by)
          values (${project}, ${e}, ${`MX${e.toString()}/PRJ/2098-99/0002`}, '2098-99', ${per(e, 0x32)},
                  ${per(e, 0x02)}, 'residential_rooftop', 'pm_surya_ghar', 'surya_ghar', 'cancelled',
                  'matrix', ${ownerId}, ${ownerId})`;
        await tx`insert into subsidy_applications (id, entity_id, project_id, state, cancel_reason, created_by)
          values (${application}, ${e}, ${project}, 'cancelled', 'matrix', ${ownerId})`;
        await tx`insert into subsidy_gates (id, entity_id, application_id, project_id, gate, position, state,
                   submitted_at, submitted_by)
          values (${gate}, ${e}, ${application}, ${project}, 'portal_registration', 1, 'submitted', now(),
                  ${ownerId})`;
        await tx`insert into subsidy_gate_events (id, entity_id, gate_id, project_id, event, from_state,
                   to_state, actor_id)
          values (${event}, ${e}, ${gate}, ${project}, 'submit', 'pending', 'submitted', ${ownerId})`;
        rows.projects.push({ key: project, entities: [e] });
        rows.subsidy_applications.push({ key: application, entities: [e] });
        rows.subsidy_gates.push({ key: gate, entities: [e] });
        rows.subsidy_gate_events.push({ key: event, entities: [e] });
        // J10: the gate's DISCOM pack, ready with its PDF.
        const pack = per(e, 0xdd);
        await tx`insert into discom_packs (id, entity_id, project_id, gate_id, gate, reason, state, file_id,
                   requested_by, ready_at)
          values (${pack}, ${e}, ${project}, ${gate}, 'portal_registration', 'submitted', 'ready',
                  ${per(e, 0xdc)}, ${ownerId}, now())`;
        rows.discom_packs.push({ key: pack, entities: [e] });
      }
      // J11: each company's handover of that project (cancelled after it), and its CMC term, which
      // ended with no renewal.
      for (const e of ALL_ENTITY_IDS) {
        const project = per(e, 0xd8);
        const handover = per(e, 0xdc);
        const cmc = per(e, 0xdd);
        await tx`insert into project_handovers (id, entity_id, project_id, handed_over_at, handed_over_by,
                   warranty_basis, serials_registered, kit_requested_at)
          values (${handover}, ${e}, ${project}, '2098-06-01T06:00:00Z', ${ownerId}, 'handover', 0,
                  '2098-06-01T06:00:00Z')`;
        await tx`insert into cmc_register (id, entity_id, project_id, starts_on, ends_on, term_years, state,
                   created_by)
          values (${cmc}, ${e}, ${project}, '2098-06-01', '2103-05-31', 5, 'expired', ${ownerId})`;
        rows.project_handovers.push({ key: handover, entities: [e] });
        rows.cmc_register.push({ key: cmc, entities: [e] });
      }
      // J9: each company's offer of a time for a visit to the owner's project's step, on its
      // customer's chat, far ahead.
      for (const e of ALL_ENTITY_IDS) {
        const offer = per(e, 0xa8);
        await tx`insert into visit_offers (id, entity_id, thread_id, project_id, milestone_id, batch_id, position,
                   engineer_id, starts_at, ends_at, expires_at, created_by)
          values (${offer}, ${e}, ${per(e, 0x60)}, ${per(e, 0x90)}, ${per(e, 0x92)}, ${offer}, 1, ${ownerId},
                  '2098-06-04T04:00:00Z', '2098-06-04T06:00:00Z', '2098-06-05T00:00:00Z', ${ownerId})`;
        rows.visit_offers.push({ key: offer, entities: [e], leadIn: [e] });
      }

      // HR3: each company's rule with a slab and a closed month, a month no suite closes; the
      // owner's accrual on the lead's order with its release, and the second person's.
      for (const e of ALL_ENTITY_IDS) {
        const only = [e];
        const [rule, slab, close] = [per(e, 0xf0), per(e, 0xf1), per(e, 0xf2)];
        const [own, released, others] = [per(e, 0xf3), per(e, 0xf4), per(e, 0xf5)];
        const order = per(e, 0x31);
        await tx`insert into incentive_rules (id, entity_id, role_key, metric, version, effective_from, mode,
                   release_on, published_by)
          select ${rule}, ${e}, 'tele_caller_lc', 'orders', coalesce(max(version), 0) + 1, '2090-01-01', 'flat',
                 'order_paid', ${ownerId}
            from incentive_rules where entity_id = ${e} and role_key = 'tele_caller_lc' and metric = 'orders'`;
        await tx`insert into incentive_rule_slabs (id, entity_id, rule_id, from_pct, per_unit)
          values (${slab}, ${e}, ${rule}, 0, 1.00)`;
        await tx`insert into incentive_closes (id, entity_id, month, closed_by)
          values (${close}, ${e}, '2090-01-01', ${ownerId})`;
        await tx`insert into incentive_accruals (id, entity_id, seq, kind, state, outcome, user_id, rule_id, month,
                   metric, target, actual, slab_pct, rate, measure, sales_order_id, amount, created_by) values
          (${own}, ${e}, 0, 'accrue', 'accrued', 'earned', ${ownerId}, ${rule}, '2090-01-01', 'orders', 1, 1, 0,
           1.00, 1, ${order}, 1.00, ${ownerId}),
          (${others}, ${e}, 0, 'accrue', 'accrued', 'earned', ${otherUserId}, ${rule}, '2090-01-01', 'orders', 1, 1,
           0, 1.00, 1, ${order}, 1.00, ${ownerId})`;
        await tx`insert into incentive_accruals (id, entity_id, accrual_id, seq, kind, state, user_id, rule_id,
                   sales_order_id, amount, created_by)
          values (${released}, ${e}, ${own}, 1, 'release', 'released', ${ownerId}, ${rule}, ${order}, 1.00, ${ownerId})`;
        rows.incentive_rules.push({ key: rule, entities: only });
        rows.incentive_rule_slabs.push({ key: slab, entities: only });
        rows.incentive_closes.push({ key: close, entities: only });
        rows.incentive_accruals.push(
          { key: own, entities: only, hr: 'own' },
          { key: released, entities: only, hr: 'own' },
          { key: others, entities: only, hr: 'managed' },
        );
      }
      // HR4: each company's sheet for FN5's month above, with the owner's own record's line (a
      // person not employed in it, so no day figure) and FN5's run, which the sheet took.
      for (const e of ALL_ENTITY_IDS) {
        const only = [e];
        const [sheet, line, taken] = [per(e, 0xf8), per(e, 0xf9), per(e, 0xfa)];
        await tx`insert into salary_sheets (id, entity_id, month_end, version, people_count, created_by)
          values (${sheet}, ${e}, '2098-01-31', 1, 1, ${ownerId})`;
        await tx`insert into salary_sheet_lines (id, entity_id, sheet_id, employee_id, name, has_shift, employed,
                   incentive_amount, claim_count, reimbursed_amount)
          values (${line}, ${e}, ${sheet}, ${per(e, 0xb3)}, 'matrix own employee', true, false, 0, 0, 0)`;
        await tx`insert into salary_sheet_runs (id, entity_id, month_end, reimbursement_id, sheet_id)
          values (${taken}, ${e}, '2098-01-31', ${per(e, 0xd1)}, ${sheet})`;
        rows.salary_sheets.push({ key: sheet, entities: only });
        rows.salary_sheet_lines.push({ key: line, entities: only });
        rows.salary_sheet_runs.push({ key: taken, entities: only });
      }
      // VC1: each company's proposal of a callback on its lead, filed by the owner's session there
      // (written as the owner, whose guard sets its times), and the other person's of the same.
      for (const e of ALL_ENTITY_IDS) {
        const [own, others] = [per(e, 0xa9), per(e, 0xaa)];
        const input = JSON.stringify({
          entityId: e,
          opportunityId: per(e, 0x08),
          kind: 'callback',
          dueAt: '2098-06-01T04:30:00.000Z',
        });
        await tx`insert into voice_commands (id, entity_id, session_id, user_id, group_id, action_type, input_json, expires_at) values
          (${own}, ${e}, ${per(e, 0x70)}, ${ownerId}, ${own}, 'crm.task.create', ${input}::text::jsonb, now() + interval '1 minute'),
          (${others}, ${e}, ${per(e, 0x71)}, ${otherUserId}, ${others}, 'crm.task.create', ${input}::text::jsonb, now() + interval '1 minute')`;
        rows.voice_commands.push(
          { key: own, entities: [e] },
          { key: others, entities: [e], othersOwn: true },
        );
      }

      // The shared customer: one account, contact and site, related to companies 1 and 2.
      const team1 = teamIds[1] ?? '';
      const team2 = teamIds[2] ?? '';
      await tx`insert into contacts (id, name, created_by) values (${shared.contact}, 'matrix shared contact', ${ownerId})`;
      await tx`insert into contact_phones (id, contact_id, e164, created_by)
        values (${shared.phone}, ${shared.contact}, '+919700020000', ${ownerId})`;
      await tx`insert into accounts (id, type, name, created_by) values (${shared.account}, 'farm', 'matrix shared account', ${ownerId})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by) values
        (${shared.link1}, ${shared.account}, 1, ${ownerId}, ${team1}, ${ownerId}),
        (${shared.link2}, ${shared.account}, 2, ${ownerId}, ${team2}, ${ownerId})`;
      await tx`insert into account_contacts (account_id, contact_id, role, created_by)
        values (${shared.account}, ${shared.contact}, 'owner', ${ownerId})`;
      await tx`insert into customer_sites (id, account_id, type, created_by) values (${shared.site}, ${shared.account}, 'rooftop', ${ownerId})`;
      await tx`insert into consents (id, contact_id, channel, purpose, source, text_version, given_at, created_by)
        values (${shared.consent}, ${shared.contact}, 'call', 'service', 'walk_in_form', 'v1', now(), ${ownerId})`;
      await tx`insert into referral_partners (account_id, code, created_by)
        values (${shared.account}, 'MXSHARED', ${ownerId})`;
      await tx`insert into opportunities (id, entity_id, account_id, site_id, pipeline_id, stage_id, owner_id, team_id, created_by)
        values (${shared.opportunity}, 2, ${shared.account}, ${shared.site}, ${pipeline.id}, ${firstStage}, ${ownerId}, ${team2}, ${ownerId})`;
      // The shared customer's own row in company 1, where it has no lead.
      const sharedRow = newId();
      await tx`insert into activities (id, entity_id, opportunity_id, account_id, type, actor_principal_id)
        values (${sharedRow}, 1, null, ${shared.account}, 'customer_updated', ${ownerId})`;
      rows.activities.push({ key: sharedRow, entities: [1], leadIn: [] });
    }),
  );

  return { ownerId, otherUserId, teamIds, rows };
}
