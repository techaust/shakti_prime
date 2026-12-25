import {
  hasGrant,
  type PermissionKey,
  type Principal,
  ROLE_KEYS,
  type RoleKey,
  type Scope,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ALL_ENTITY_IDS,
  asMigrator,
  asPrincipal,
  closeDb,
  ENTITY_TABLES,
  entityMatrixFixture,
  GROUP_WIDE_SHARED_TABLES,
  MATRIX_ROW_KEY,
  principalFor,
  removeEntityMatrixFixture,
  ROLE_SEED,
  type EntityMatrixFixture,
  type MatrixRow,
  type MatrixTable,
} from '../../src/testing/index';

/**
 * SECURITY §11 item 1: for every business table and every role acting in one company, only that
 * company's rows are visible. Every table in ENTITY_TABLES holds one fixture row per company;
 * the matrix acts as the rows' owner, in their team, so a role that holds the table's read
 * permission at any scope sees its own company's row, and a role without it sees nothing at all.
 * Beside the fixture rows, every row of the table is checked, whoever wrote it: none may belong
 * to another company. The customer master has no company of its own and is scoped through
 * `account_entities` (ADR 0008), whose rows a person, never an agent, also reads through a lead of
 * that customer they can read in the same company (0057); group-wide rows (`entity_id null`) are visible or not as their
 * table's policy says (docs/05-database.md §1, §4).
 */

type Rule =
  | { kind: 'context' }
  | { kind: 'grant'; key: PermissionKey; scope: Scope }
  | { kind: 'never' }
  /** A person as themselves: never an agent, the system principal or a voice session. */
  | { kind: 'person' }
  | { kind: 'any'; rules: readonly Rule[] }
  | { kind: 'all'; rules: readonly Rule[] }
  | { kind: 'not'; rule: Rule }
  /** G5: anyone acting in the company but a Tally connector, which reads no table. */
  | { kind: 'notConnector' };

interface TableRule {
  /** Who sees a row of their own company. */
  read: Rule;
  /** For a table whose rows are read by different rules (a file by its purpose): the row's rule. */
  readRow?: (row: MatrixRow) => Rule;
  /** Who sees a group-wide row; absent where the table has none. */
  group?: Rule;
  /** Who sees their own rows (`ownedByActor`) in every company; absent where the table has none. */
  ownRows?: Rule;
  /**
   * For the customer master (0057): which people see a customer row through one of its leads in
   * the company they act in (`leadIn`), whatever their customer scope. Never an agent.
   */
  throughLead?: Rule;
  /** Who sees a row marked `onLead`, agents included, in place of `read`. */
  lead?: Rule;
  /** A visible row that breaks isolation for someone acting in company `e`, over the alias `x`. */
  leak: (e: number, groupVisible: boolean) => SQL;
}

const CONTEXT: Rule = { kind: 'context' };
const NOT_CONNECTOR: Rule = { kind: 'notConnector' };
const grant = (key: PermissionKey, scope: Scope): Rule => ({ kind: 'grant', key, scope });

// The matrix acts as each row's owner, in its team, so `own` is the narrowest scope that reads it.
const ACCOUNT_READ = grant('crm.account.read', 'own');
const LEAD_READ = grant('crm.lead.read', 'own');
/**
 * A customer's WhatsApp chat: a person who may open the customer and reads leads or sends messages;
 * an agent only the chat its run is bound to, and here no run is. Each kind of customer and each
 * role, one by one, is in chat-readers.test.ts.
 */
const CHAT_READ: Rule = {
  kind: 'all',
  rules: [
    ACCOUNT_READ,
    { kind: 'any', rules: [LEAD_READ, grant('messaging.send', 'own')] },
    { kind: 'person' },
  ],
};
/**
 * A dealer's own order, with its amounts: read with the dealer, but where the dealer is read only
 * because every customer of the company is, by whoever reads leads too. So the
 * Inventory Manager, who reads every customer and no lead, reads none.
 */
const DEALER_ORDER_READ: Rule = {
  kind: 'all',
  rules: [
    ACCOUNT_READ,
    {
      kind: 'any',
      rules: [LEAD_READ, { kind: 'not', rule: grant('crm.account.read', 'entity') }],
    },
  ],
};
const IMPORTS = grant('imports.write', 'entity');
const NEVER: Rule = { kind: 'never' };
/** Either agent control reads the runs and actions of the company (DATABASE §4.4). */
const AGENT_CONTROLS: Rule = {
  kind: 'any',
  rules: [grant('agents.autonomy.write', 'entity'), grant('agents.killswitch', 'entity')],
};
const INBOX = grant('agents.inbox.act', 'own');
/** J10: a DISCOM pack and its PDF name the customer and the site: a person who reads both. */
const DISCOM_PACK_READ: Rule = {
  kind: 'all',
  rules: [grant('projects.read', 'own'), ACCOUNT_READ, { kind: 'person' }],
};

/** U1: the vendor master's readers, and the supplier rates' (docs/03-roadmap-appendix/phase3.md §6.3). */
const VENDOR_READ: Rule = {
  kind: 'any',
  rules: [grant('inventory.stock.read', 'own'), grant('procurement.po.write', 'entity')],
};
const RATE_READ = grant('procurement.rate.read', 'entity');

/** J5: a crew or a visit, read with projects.read at any scope or by the company's schedulers. */
const SCHEDULE_READ: Rule = {
  kind: 'any',
  rules: [grant('projects.read', 'own'), grant('projects.schedule.write', 'entity')],
};

/** TC2: the Tally mirror's readers (finance.read for the company), and the readers of a connector's
 * companies and cursors. */
const TALLY_READ = grant('finance.read', 'entity');
const TALLY_SETUP_READ: Rule = {
  kind: 'any',
  rules: [TALLY_READ, grant('admin.integrations.write', 'all')],
};
/** A company's purchase orders and reorder rules (U2): its stock readers and order writers. */
const ORDER_READ: Rule = {
  kind: 'any',
  rules: [grant('inventory.stock.read', 'entity'), grant('procurement.po.write', 'entity')],
};
/** A company's dispatches (D2): its stock readers and dispatchers, and the order's readers. */
const DISPATCH_READ: Rule = {
  kind: 'any',
  rules: [
    grant('inventory.stock.read', 'entity'),
    grant('inventory.dispatch.write', 'entity'),
    LEAD_READ,
  ],
};
/** A company's goods receipts (U2): as its orders, and whoever posts them. */
const RECEIPT_READ: Rule = {
  kind: 'any',
  rules: [ORDER_READ, grant('procurement.grn.write', 'entity')],
};
/**
 * J3: a customer's documents by documents.read at its scope (the matrix acts as the customer's
 * owner); a sensitive one, and an identity document's last four digits, with
 * documents.sensitive.read for the company as well.
 */
const DOCUMENT_READ = grant('documents.read', 'own');
const SENSITIVE_DOCUMENT_READ: Rule = {
  kind: 'all',
  rules: [DOCUMENT_READ, grant('documents.sensitive.read', 'entity')],
};
const documentRead = (row: MatrixRow): Rule =>
  row.sensitive === true ? SENSITIVE_DOCUMENT_READ : DOCUMENT_READ;
/**
 * J7: a project's asks for documents and the documents taken in for it, read with the project;
 * the masked copy of one waiting for a person, by whoever writes the project (the matrix acts as
 * the project's owner) and reads the document taken in.
 */
const PROJECT_READ = grant('projects.read', 'own');
const INTAKE_COPY_READ: Rule = {
  kind: 'all',
  rules: [PROJECT_READ, grant('projects.write', 'own')],
};

/**
 * HR1: an employee row, and the leave requests and balance movements read with it: the person's
 * own whatever their role; someone they manage with hr.leave.approve at team scope; anyone of the
 * company with it for the company, or with hr.employee.write (docs/03-roadmap-appendix/phase5.md §5).
 */
/** R2: a return with the stock; a supplier return also by whoever sends it back. */
const RETURN_ROW = (row: MatrixRow): Rule =>
  row.supplierReturn === true
    ? {
        kind: 'any',
        rules: [grant('inventory.stock.read', 'entity'), grant('procurement.grn.write', 'entity')],
      }
    : grant('inventory.stock.read', 'entity');
const HR_ROW = (row: MatrixRow): Rule =>
  row.hr === 'managed'
    ? { kind: 'any', rules: [grant('hr.employee.write', 'all'), grant('hr.leave.approve', 'team')] }
    : row.hr === 'unmanaged'
      ? {
          kind: 'any',
          rules: [grant('hr.employee.write', 'all'), grant('hr.leave.approve', 'entity')],
        }
      : CONTEXT;
/**
 * F4: a check-in, and a claim with its lines: the person's own whatever their role; another's with
 * hr.attendance.manage (HR, the Executive) or finance.expense.verify for every company (the
 * Executive) (docs/03-roadmap-appendix/phase4.md §8.5).
 */
const OWN_OR =
  (wider: Rule) =>
  (row: MatrixRow): Rule =>
    row.hr === 'own' ? CONTEXT : wider;
/**
 * FN5: a claim past its draft (the fixture's submitted claim of the person the actor manages), with
 * its lines and their receipts: the company's deciders and payers, and the actor as the person's
 * manager with finance.expense.approve at team scope (docs/03-roadmap-appendix/phase5.md §8.1).
 */
const CLAIM_APPROVERS: Rule = {
  kind: 'any',
  rules: [
    grant('finance.expense.verify', 'all'),
    grant('finance.expense.approve', 'team'),
    grant('finance.expense.verify', 'entity'),
    grant('finance.payment.write', 'entity'),
  ],
};
/** HR3: incentive rules and everyone's statements (docs/03-roadmap-appendix/phase5.md §8.3). */
const INCENTIVE_MANAGE = grant('hr.incentive.manage', 'all');
/**
 * HR2: a check-in, a request to correct a day and a decision on a check-in: the person's own
 * whatever their role; someone they manage with hr.attendance.read at team scope; anyone of the
 * company with it for the company, or with hr.attendance.manage (HR, the Executive)
 * (docs/03-roadmap-appendix/phase5.md §7.4).
 */
const ATTENDANCE_ROW = (row: MatrixRow): Rule =>
  row.hr === 'own'
    ? CONTEXT
    : {
        kind: 'any',
        rules: [
          grant('hr.attendance.manage', 'all'),
          grant('hr.attendance.read', row.hr === 'managed' ? 'team' : 'entity'),
        ],
      };
/** FN1: proformas, milestones and payment terms (docs/03-roadmap-appendix/phase5.md §4). */
const FINANCE_READ = grant('finance.read', 'own');

/** A vault file and its chunks of staff knowledge, which every fixture row is (0123). */
const STAFF_KNOWLEDGE = grant('knowledge.vault.read.staff', 'all');

/** The conflict check's pairs, read by either playbook grant with their directive (0161). */
const PLAYBOOK_GRANTS: Rule = {
  kind: 'any',
  rules: [grant('knowledge.playbook.draft', 'all'), grant('knowledge.playbook.approve', 'all')],
};

/**
 * A file is read by its purpose (0062, `app.file_purpose_grant()`); the matrix acts as the file's
 * uploader, so `own` is the narrowest scope that reads one. A logo and a letterhead are read by
 * every principal of the company; a vault upload with its vault file, here staff knowledge, or by
 * its uploader while they hold `knowledge.vault.write` (0123).
 */
const FILE_PURPOSE_READ: Readonly<Record<string, Rule>> = {
  import: IMPORTS,
  quote_pdf: LEAD_READ,
  signed_quote: LEAD_READ,
  entity_logo: CONTEXT,
  letterhead: CONTEXT,
  knowledge: { kind: 'any', rules: [STAFF_KNOWLEDGE, grant('knowledge.vault.write', 'all')] },
  consent_evidence: grant('crm.account.write', 'own'),
  // A company's proof page prints its bank account: an Executive's alone.
  print_proof: grant('admin.entities.write', 'own'),
  // A call's recording is heard only through calls.recording.play, never read as a file.
  call_recording: NEVER,
  // A call's transcript is read with its call, so with the lead (0190).
  call_transcript: LEAD_READ,
  // U1: a supplier's quote document shows the rate.
  vendor_quote: RATE_READ,
  // J3: a customer document is read with its document (the fixture's are filed).
  customer_document: DOCUMENT_READ,
  // A customer's WhatsApp file is read with its message, here on the customer's own chat (0185).
  whatsapp_media: CHAT_READ,
  // Q1: a sheet of QR labels, read by the stock handlers who print them.
  label_sheet: grant('inventory.stock.move', 'own'),
  // A sheet of a dispatch's package labels, read as the other labels are.
  package_label_sheet: grant('inventory.stock.move', 'own'),
  // U2: a purchase order's PDF prints its rates.
  purchase_order_pdf: RATE_READ,
  // FN1: a proforma's PDF, with finance.read (the matrix owns the file).
  proforma_pdf: FINANCE_READ,
  // HP1: a role's one-page guide, read by every principal of the company.
  role_guide: CONTEXT,
  // F4: a selfie by the person who took it (the matrix owns the file) and by HR; a receipt by the
  // person who claims.
  attendance_selfie: {
    kind: 'any',
    rules: [grant('hr.attendance.record', 'own'), grant('hr.attendance.manage', 'all')],
  },
  expense_receipt: grant('finance.expense.submit', 'own'),
  // D2: the arrival photo and the challan's PDF, with inventory.stock.read (the matrix owns them),
  // by a person only (files_dispatch_people): the challan names the customer and the site.
  arrival_photo: { kind: 'all', rules: [grant('inventory.stock.read', 'own'), { kind: 'person' }] },
  challan_pdf: { kind: 'all', rules: [grant('inventory.stock.read', 'own'), { kind: 'person' }] },
  // F3: a survey's photo with projects.read (the matrix owns it); the customer's signature with it,
  // by a person only (files_signature_people).
  survey_photo: grant('projects.read', 'own'),
  signature: { kind: 'all', rules: [grant('projects.read', 'own'), { kind: 'person' }] },
  // J10: a DISCOM pack's PDF, read only with its pack (files_discom_pack_read): a person who
  // reads the project and the customer; the matrix acts as the project's owner.
  discom_pack_pdf: DISCOM_PACK_READ,
  // HR4: a month's salary sheet for the CA, with hr.export alone (files_salary_sheet_only).
  salary_sheet: grant('hr.export', 'all'),
};
/** The file checks' permission (`system:workers`) reads every file of the company as well. */
const fileRead = (purpose: string | undefined): Rule => ({
  kind: 'any',
  rules: [
    (purpose === undefined ? undefined : FILE_PURPOSE_READ[purpose]) ?? NEVER,
    grant('files.process', 'entity'),
  ],
});

/** A row of another company; a group-wide row too, unless the policy shows it. */
const otherCompany = (e: number, groupVisible: boolean): SQL =>
  groupVisible ? sql`x.entity_id <> ${e}` : sql`x.entity_id is distinct from ${e}`;

/** A customer row whose account has no relation with company `e`. */
const accountOutside =
  (column: string) =>
  (e: number): SQL =>
    sql`not exists (select 1 from account_entities ae
                     where ae.account_id = ${sql.raw(column)} and ae.entity_id = ${e})`;

/** A contact row none of whose accounts has a relation with company `e`. */
const contactOutside =
  (column: string) =>
  (e: number): SQL =>
    sql`not exists (select 1 from account_contacts ac
                      join account_entities ae on ae.account_id = ac.account_id
                     where ac.contact_id = ${sql.raw(column)} and ae.entity_id = ${e})`;

const RULES: Record<MatrixTable, TableRule> = {
  entities: { read: CONTEXT, leak: (e) => sql`x.id <> ${e}` },
  teams: { read: CONTEXT, group: CONTEXT, leak: otherCompany },
  contacts: { read: ACCOUNT_READ, throughLead: LEAD_READ, leak: contactOutside('x.id') },
  contact_phones: {
    read: ACCOUNT_READ,
    throughLead: LEAD_READ,
    leak: contactOutside('x.contact_id'),
  },
  accounts: { read: ACCOUNT_READ, throughLead: LEAD_READ, leak: accountOutside('x.id') },
  account_entities: { read: ACCOUNT_READ, throughLead: LEAD_READ, leak: otherCompany },
  account_contacts: {
    read: ACCOUNT_READ,
    throughLead: LEAD_READ,
    leak: accountOutside('x.account_id'),
  },
  customer_sites: {
    read: ACCOUNT_READ,
    throughLead: LEAD_READ,
    leak: accountOutside('x.account_id'),
  },
  opportunities: { read: grant('crm.lead.read', 'own'), leak: otherCompany },
  // A child of the lead: read with it.
  sizings: { read: LEAD_READ, leak: otherCompany },
  // A child of the lead: read with it.
  calls: { read: LEAD_READ, leak: otherCompany },
  // A quote, its lines and its versions are children of the lead: read with it.
  quotes: { read: LEAD_READ, leak: otherCompany },
  quote_lines: { read: LEAD_READ, leak: otherCompany },
  quote_versions: { read: LEAD_READ, leak: otherCompany },
  // An order of a quote, and its line, are read with the lead; a dealer's order without one,
  // and its line, with the customer in its company (S2), and not by a reader of every customer
  // who reads no lead.
  sales_orders: {
    read: LEAD_READ,
    readRow: (row) => (row.withCustomer === true ? DEALER_ORDER_READ : LEAD_READ),
    throughLead: LEAD_READ,
    leak: otherCompany,
  },
  sales_order_lines: {
    read: LEAD_READ,
    readRow: (row) => (row.withCustomer === true ? DEALER_ORDER_READ : LEAD_READ),
    throughLead: LEAD_READ,
    leak: otherCompany,
  },
  // A dealer's credit entries: by Accounts (sales.credit.write) and as the dealer's order is.
  dealer_terms: {
    read: { kind: 'any', rules: [DEALER_ORDER_READ, grant('sales.credit.write', 'entity')] },
    throughLead: LEAD_READ,
    leak: otherCompany,
  },
  dealer_outstanding: {
    read: { kind: 'any', rules: [DEALER_ORDER_READ, grant('sales.credit.write', 'entity')] },
    throughLead: LEAD_READ,
    leak: otherCompany,
  },
  // A commission is read as the commission rules are: the Executive and Accounts.
  commission_accruals: {
    read: {
      kind: 'any',
      rules: [grant('crm.config.write', 'all'), grant('finance.payment.write', 'own')],
    },
    leak: otherCompany,
  },
  consents: { read: ACCOUNT_READ, throughLead: LEAD_READ, leak: contactOutside('x.contact_id') },
  item_costs: { read: grant('finance.cost.read', 'entity'), leak: otherCompany },
  // H1: a company's serials, movements and balances with inventory.stock.read for the company (a
  // Field Engineer's own scope reads none); each movement's cost with finance.cost.read.
  serials: { read: grant('inventory.stock.read', 'entity'), leak: otherCompany },
  stock_movements: { read: grant('inventory.stock.read', 'entity'), leak: otherCompany },
  stock_movement_costs: { read: grant('finance.cost.read', 'entity'), leak: otherCompany },
  // R3: a company's claims with inventory.stock.read or inventory.warranty.write for the company;
  // their costs only with finance.cost.read.
  warranty_claims: {
    read: {
      kind: 'any',
      rules: [grant('inventory.stock.read', 'entity'), grant('inventory.warranty.write', 'entity')],
    },
    leak: otherCompany,
  },
  warranty_claim_costs: { read: grant('finance.cost.read', 'entity'), leak: otherCompany },
  stock_balances: { read: grant('inventory.stock.read', 'entity'), leak: otherCompany },
  // H3: a company's counts with inventory.stock.read or inventory.count.record for the company;
  // their lines only with inventory.stock.adjust (docs/03-roadmap-appendix/phase3.md §7.3).
  stock_counts: {
    read: {
      kind: 'any',
      rules: [grant('inventory.stock.read', 'entity'), grant('inventory.count.record', 'entity')],
    },
    leak: otherCompany,
  },
  stock_count_lines: { read: grant('inventory.stock.adjust', 'entity'), leak: otherCompany },
  // H2: a company's order needs and reservations with inventory.stock.read for the company.
  reservation_needs: { read: grant('inventory.stock.read', 'entity'), leak: otherCompany },
  reservations: { read: grant('inventory.stock.read', 'entity'), leak: otherCompany },
  // D2: a company's dispatch with inventory.stock.read or inventory.dispatch.write for the
  // company, or with its order (the fixture's is the lead's: read with the lead); its lines,
  // picks, serials, packages, challan and e-way bills with it (docs/03-roadmap-appendix/phase3.md
  // §8.1).
  dispatches: { read: DISPATCH_READ, leak: otherCompany },
  dispatch_lines: { read: DISPATCH_READ, leak: otherCompany },
  dispatch_picks: { read: DISPATCH_READ, leak: otherCompany },
  dispatch_serials: { read: DISPATCH_READ, leak: otherCompany },
  dispatch_packages: { read: DISPATCH_READ, leak: otherCompany },
  delivery_challans: { read: DISPATCH_READ, leak: otherCompany },
  eway_bills: { read: DISPATCH_READ, leak: otherCompany },
  // A transfer's value is a cost: finance.cost.read only, never through the order or the stock.
  dispatch_costs: { read: grant('finance.cost.read', 'entity'), leak: otherCompany },
  // R2: a company's customer return with inventory.stock.read for the company, its lines and
  // serials with it; leftover stock with inventory.stock.read (docs/03-roadmap-appendix/phase3.md
  // §9.1).
  stock_returns: {
    read: grant('inventory.stock.read', 'entity'),
    readRow: RETURN_ROW,
    leak: otherCompany,
  },
  stock_return_lines: {
    read: grant('inventory.stock.read', 'entity'),
    readRow: RETURN_ROW,
    leak: otherCompany,
  },
  stock_return_serials: { read: grant('inventory.stock.read', 'entity'), leak: otherCompany },
  surplus_pool: { read: grant('inventory.stock.read', 'entity'), leak: otherCompany },
  // J1: the matrix acts as the project's owner, so `own` reads it (app.project_is_mine()); its
  // steps and people with it; the company's checklists with projects.read at any scope.
  projects: { read: grant('projects.read', 'own'), leak: otherCompany },
  project_assignments: { read: grant('projects.read', 'own'), leak: otherCompany },
  project_milestones: { read: grant('projects.read', 'own'), leak: otherCompany },
  project_flow_templates: { read: grant('projects.read', 'own'), leak: otherCompany },
  // J6: the step's checklist with projects.read at any scope; the project's inspection with it;
  // its cost line only with finance.cost.read for the company (whose holders read the project).
  checklists: { read: grant('projects.read', 'own'), leak: otherCompany },
  qc_inspections: { read: grant('projects.read', 'own'), leak: otherCompany },
  // F3: a project's survey, its photos and the customer's signature, read with the project.
  surveys: { read: grant('projects.read', 'own'), leak: otherCompany },
  survey_photos: { read: grant('projects.read', 'own'), leak: otherCompany },
  project_signatures: { read: grant('projects.read', 'own'), leak: otherCompany },
  project_cost_lines: { read: grant('finance.cost.read', 'entity'), leak: otherCompany },
  // J2: a company's lenders to every principal acting in it; a loan with the customer in its
  // company, as the customer's relationship there is read.
  lenders: { read: CONTEXT, leak: otherCompany },
  customer_loans: { read: ACCOUNT_READ, throughLead: LEAD_READ, leak: otherCompany },
  // J5: crews with projects.read at any scope, or by a scheduler; the matrix acts as the project's
  // owner, so `own` reads its visit too (app.project_is_mine()); the second person's time away by
  // the company's schedulers.
  crews: { read: SCHEDULE_READ, leak: otherCompany },
  crew_members: { read: SCHEDULE_READ, leak: otherCompany },
  schedule_slots: { read: SCHEDULE_READ, leak: otherCompany },
  unavailability: { read: grant('projects.schedule.write', 'entity'), leak: otherCompany },
  // HP1: feedback only with help.feedback.read for the company (the Executives).
  help_feedback: { read: grant('help.feedback.read', 'entity'), leak: otherCompany },
  // DP1: a company's privacy requests, incidents and grievance contact with privacy.read for it.
  privacy_requests: { read: grant('privacy.read', 'entity'), leak: otherCompany },
  privacy_incidents: { read: grant('privacy.read', 'entity'), leak: otherCompany },
  privacy_contacts: { read: grant('privacy.read', 'entity'), leak: otherCompany },
  // fu-erase-own: what an erasure request asked about, read with the request.
  privacy_request_items: { read: grant('privacy.read', 'entity'), leak: otherCompany },
  // J4: a PM Surya Ghar project's application, gates and their history with the project; the
  // matrix acts as the project's owner, so `own` reads them.
  subsidy_applications: { read: grant('projects.read', 'own'), leak: otherCompany },
  subsidy_gates: { read: grant('projects.read', 'own'), leak: otherCompany },
  subsidy_gate_events: { read: grant('projects.read', 'own'), leak: otherCompany },
  // J11: a project's handover and its CMC terms, read with the project.
  project_handovers: { read: grant('projects.read', 'own'), leak: otherCompany },
  cmc_register: { read: grant('projects.read', 'own'), leak: otherCompany },
  // J10: a gate's DISCOM packs, with the project, by a person who reads the customer.
  discom_packs: { read: DISCOM_PACK_READ, leak: otherCompany },
  // J9: an offer with its chat (the thread's read rule), or by the company's
  // schedulers and project readers.
  visit_offers: {
    read: {
      kind: 'any',
      rules: [
        grant('projects.schedule.write', 'entity'),
        grant('projects.read', 'entity'),
        CHAT_READ,
      ],
    },
    throughLead: LEAD_READ,
    leak: otherCompany,
  },
  document_sequences: { read: CONTEXT, leak: otherCompany },
  // HR1: people and their leave by HR_ROW; shifts, holidays and leave types of the company and the
  // group, read by every principal acting in some company but a Tally connector (G5).
  employees: { read: CONTEXT, readRow: HR_ROW, leak: otherCompany },
  leave_requests: { read: CONTEXT, readRow: HR_ROW, leak: otherCompany },
  leave_balances: { read: CONTEXT, readRow: HR_ROW, leak: otherCompany },
  shifts: { read: NOT_CONNECTOR, group: NOT_CONNECTOR, leak: otherCompany },
  holidays: { read: NOT_CONNECTOR, group: NOT_CONNECTOR, leak: otherCompany },
  leave_types: { read: NOT_CONNECTOR, group: NOT_CONNECTOR, leak: otherCompany },
  // F4: offices by every principal acting in the company but a Tally connector (G5); check-ins and
  // claims by OWN_OR.
  attendance_sites: { read: NOT_CONNECTOR, leak: otherCompany },
  // HR2: with the team and company readers of hr.attendance.read.
  attendance_events: { read: CONTEXT, readRow: ATTENDANCE_ROW, leak: otherCompany },
  // FN5: a claim past its draft, with its lines, by its approvers and payers too.
  expense_claims: { read: CONTEXT, readRow: OWN_OR(CLAIM_APPROVERS), leak: otherCompany },
  expense_lines: { read: CONTEXT, readRow: OWN_OR(CLAIM_APPROVERS), leak: otherCompany },
  // FN5: job costs only with finance.cost.read; a month's reimbursement with finance.payment.write.
  job_cost_entries: { read: grant('finance.cost.read', 'entity'), leak: otherCompany },
  expense_reimbursements: { read: grant('finance.payment.write', 'entity'), leak: otherCompany },
  // FN6: an order's budget only with finance.cost.read.
  job_budgets: { read: grant('finance.cost.read', 'entity'), leak: otherCompany },
  // HR2: requests to correct a day and the decisions on check-ins, by ATTENDANCE_ROW.
  regularisations: { read: CONTEXT, readRow: ATTENDANCE_ROW, leak: otherCompany },
  attendance_event_reviews: { read: CONTEXT, readRow: ATTENDANCE_ROW, leak: otherCompany },
  audit_logs: {
    read: grant('audit.read', 'entity'),
    group: grant('audit.read', 'all'),
    leak: otherCompany,
  },
  files: {
    read: IMPORTS,
    readRow: (row) =>
      row.intakeCopy === true
        ? { kind: 'any', rules: [INTAKE_COPY_READ, grant('files.process', 'entity')] }
        : row.purpose === 'customer_document'
          ? { kind: 'any', rules: [documentRead(row), grant('files.process', 'entity')] }
          : row.purpose === 'expense_receipt'
            ? // FN5: a receipt also by whoever reads the line that names it.
              { kind: 'any', rules: [fileRead(row.purpose), OWN_OR(CLAIM_APPROVERS)(row)] }
            : row.purpose === 'salary_sheet'
              ? // HR4: not even the file checks read a salary sheet (files_salary_sheet_only).
                grant('hr.export', 'all')
              : fileRead(row.purpose),
    // A supplier's quote document named by a group quote is read with that quote in any company
    // (0234, review M2): no leak of another company's file.
    leak: (e, groupVisible) =>
      sql`${otherCompany(e, groupVisible)} and not (x.purpose = 'vendor_quote' and exists (
            select 1 from vendor_quotes q
             where q.file_id = x.id and q.entity_id is null and q.withdrawn_at is null))`,
  },
  import_mapping_templates: { read: IMPORTS, leak: otherCompany },
  // The import worker (`system:workers`) reads a job of its company to stop it.
  import_jobs: {
    read: { kind: 'any', rules: [IMPORTS, grant('imports.process', 'entity')] },
    leak: otherCompany,
  },
  import_rows: { read: IMPORTS, leak: otherCompany },
  // 0049: every role reads the role map of the acting company, and its own roles in any company
  // (the profile and the company switcher), never another person's role in another company.
  user_entity_roles: {
    read: CONTEXT,
    ownRows: CONTEXT,
    leak: (e) => sql`x.entity_id <> ${e} and x.user_id <> ${fx.ownerId}`,
  },
  // A timeline row on a lead follows the lead; a row of no lead follows the customer (0057).
  activities: {
    read: ACCOUNT_READ,
    throughLead: LEAD_READ,
    lead: LEAD_READ,
    leak: otherCompany,
  },
  // The assignee is the task's owner; the matrix acts as the assignee, in their team.
  tasks: { read: LEAD_READ, leak: otherCompany },
  tags: { read: LEAD_READ, group: LEAD_READ, leak: otherCompany },
  opportunity_tags: { read: LEAD_READ, leak: otherCompany },
  // Every principal of a company reads its agent settings and the group's (DATABASE §4.4).
  agent_configs: { read: CONTEXT, group: CONTEXT, leak: otherCompany },
  agent_runs: { read: AGENT_CONTROLS, leak: otherCompany },
  // AU1: a run's masked prompts and answers, only with audit.read in the company.
  agent_run_traces: { read: grant('audit.read', 'entity'), leak: otherCompany },
  // AG3: every grant the Chief read the briefing with, at company scope or wider.
  chief_briefings: {
    read: {
      kind: 'all',
      rules: [
        grant('reports.read', 'entity'),
        grant('crm.lead.read', 'entity'),
        grant('crm.account.read', 'entity'),
        grant('projects.read', 'entity'),
        grant('inventory.stock.read', 'entity'),
      ],
    },
    leak: otherCompany,
  },
  // The fixture's suggestion is the owner's, in their team: the inbox reads it at own scope.
  agent_actions: {
    read: { kind: 'any', rules: [AGENT_CONTROLS, INBOX] },
    leak: otherCompany,
  },
  inbox_items: { read: INBOX, leak: otherCompany },
  knowledge_files: { read: STAFF_KNOWLEDGE, group: STAFF_KNOWLEDGE, leak: otherCompany },
  knowledge_chunks: { read: STAFF_KNOWLEDGE, group: STAFF_KNOWLEDGE, leak: otherCompany },
  // Every fixture directive is an approved one for staff, which every staff role reads.
  playbook_directives: { read: STAFF_KNOWLEDGE, group: STAFF_KNOWLEDGE, leak: otherCompany },
  playbook_conflict_checks: { read: PLAYBOOK_GRANTS, group: PLAYBOOK_GRANTS, leak: otherCompany },
  // A person's own notices in the company they act in, whatever their role; never another's.
  notifications: {
    read: CONTEXT,
    readRow: (row) => (row.othersOwn === true ? NEVER : CONTEXT),
    leak: otherCompany,
  },
  // A person's own Ask conversations and messages in the company they act in, whatever their
  // role; never another's, and never one covering several companies to someone acting in one.
  ask_conversations: {
    read: CONTEXT,
    readRow: (row) => (row.othersOwn === true ? NEVER : CONTEXT),
    group: NEVER,
    leak: otherCompany,
  },
  ask_messages: {
    read: CONTEXT,
    readRow: (row) => (row.othersOwn === true ? NEVER : CONTEXT),
    group: NEVER,
    leak: otherCompany,
  },
  // A person's own voice sessions; another person's only to the Executive (audit.read for the
  // group). A session over every company is read only in a request covering them all.
  voice_sessions: {
    read: CONTEXT,
    readRow: (row) => (row.othersOwn === true ? grant('audit.read', 'all') : CONTEXT),
    group: NEVER,
    leak: otherCompany,
  },
  // VC1: a person's own proposals of a spoken request in the company they act in, whatever their
  // role; never another's, not even to the Executive.
  voice_commands: {
    read: CONTEXT,
    readRow: (row) => (row.othersOwn === true ? NEVER : CONTEXT),
    leak: otherCompany,
  },
  // A caller's own target and their team's, whatever their role; another caller's only to a
  // holder of sales.targets.write over the team (a team lead), the company or the group.
  targets: {
    read: CONTEXT,
    readRow: (row) => (row.othersOwn === true ? grant('sales.targets.write', 'team') : CONTEXT),
    leak: otherCompany,
  },
  // Who was in which team: whoever changes the teams, and no team lead.
  team_membership_changes: { read: grant('admin.users.write', 'all'), leak: otherCompany },
  // A person's own caller profile, whatever their role; another person's to a manager of the
  // company, or to a team lead of their team (the fixture's other person is in the owner's team).
  caller_profiles: {
    read: CONTEXT,
    readRow: (row) => (row.othersOwn === true ? grant('crm.lead.assign', 'team') : CONTEXT),
    leak: otherCompany,
  },
  // A company's numbers: every principal acting in the company reads them (design phase2 §5.2).
  entity_channels: { read: CONTEXT, leak: otherCompany },
  // A WhatsApp thread and its messages are read by who works with the customer's leads or writes to
  // them (fu-chat-readers); one matched to no customer yet only with messaging.send for the company (design phase2 §6.1).
  whatsapp_threads: {
    read: CHAT_READ,
    readRow: (row) => (row.unmatched === true ? grant('messaging.send', 'entity') : CHAT_READ),
    throughLead: LEAD_READ,
    leak: otherCompany,
  },
  whatsapp_messages: {
    read: CHAT_READ,
    readRow: (row) => (row.unmatched === true ? grant('messaging.send', 'entity') : CHAT_READ),
    throughLead: LEAD_READ,
    leak: otherCompany,
  },
  // A company's templates: every principal acting in the company reads them (the composer).
  whatsapp_templates: { read: CONTEXT, leak: otherCompany },
  whatsapp_milestones: { read: CONTEXT, leak: otherCompany },
  // A company's connected forms and sites and its website keys: an Executive's (design phase2 §6.2).
  ingest_sources: { read: grant('crm.sources.write', 'all'), leak: otherCompany },
  ingest_keys: { read: grant('crm.sources.write', 'all'), leak: otherCompany },
  // A lead's qualification facts, read with the lead.
  lead_qualifications: { read: LEAD_READ, leak: otherCompany },
  // A provider's call is a child of the lead: read with it, as the call log is.
  provider_calls: { read: LEAD_READ, leak: otherCompany },
  // The Co-pilot's briefs and summaries are a child of the lead: read with it (design phase2 §7.3).
  copilot_notes: { read: LEAD_READ, leak: otherCompany },
  pipelines: { read: CONTEXT, group: CONTEXT, leak: otherCompany },
  pipeline_stages: { read: CONTEXT, group: CONTEXT, leak: otherCompany },
  price_lists: {
    read: grant('pricing.read', 'entity'),
    group: grant('pricing.read', 'entity'),
    leak: otherCompany,
  },
  // CRM set-up: every caller reads the group's rows and their own company's.
  call_dispositions: { read: CONTEXT, group: CONTEXT, leak: otherCompany },
  lead_score_rules: { read: CONTEXT, group: CONTEXT, leak: otherCompany },
  // A duplicate is read by whoever reads both customers (D1); the fixture's second customer has
  // no lead, so only customer scope reads it.
  // A customer pair needs both customers, a lead pair both leads (agents included).
  duplicate_candidates: {
    read: ACCOUNT_READ,
    throughLead: LEAD_READ,
    lead: LEAD_READ,
    leak: otherCompany,
  },
  // A merge is read with the customer it was merged into.
  customer_merges: { read: ACCOUNT_READ, throughLead: LEAD_READ, leak: otherCompany },
  // A referral partner is read with its customer (ADR 0008).
  referral_partners: {
    read: ACCOUNT_READ,
    throughLead: LEAD_READ,
    leak: accountOutside('x.account_id'),
  },
  // U1: the group's vendor master has no company, so no row of it is another company's; it is
  // read acting in any company with inventory.stock.read or procurement.po.write. A supplier
  // quote is read only with procurement.rate.read: the group's acting in any company, a company's
  // acting in that company (docs/03-roadmap-appendix/phase3.md §6.3).
  vendors: { read: VENDOR_READ, leak: () => sql`false` },
  vendor_contacts: { read: VENDOR_READ, leak: () => sql`false` },
  item_vendors: { read: VENDOR_READ, leak: () => sql`false` },
  vendor_quotes: { read: RATE_READ, group: RATE_READ, leak: otherCompany },
  // J3: every principal acting in a company reads its requirements; documents and identity
  // documents by documents.read, and a sensitive one with documents.sensitive.read too.
  document_requirements: { read: CONTEXT, leak: otherCompany },
  documents: { read: DOCUMENT_READ, readRow: documentRead, leak: otherCompany },
  // J7: asks for documents and the documents taken in, with the project.
  document_requests: { read: PROJECT_READ, leak: otherCompany },
  // AG2: a late step's alert, with the project (raised here to nobody in particular).
  project_sla_alerts: { read: PROJECT_READ, leak: otherCompany },
  document_intakes: { read: PROJECT_READ, leak: otherCompany },
  identity_documents: { read: SENSITIVE_DOCUMENT_READ, leak: otherCompany },
  // TC2: a company's Tally mirror with finance.read for the company; purchase vouchers with
  // procurement.rate.read as well; the mapped companies and cursors to an Executive too
  // (docs/03-roadmap-appendix/phase5.md §6.3). No connector reads any of them.
  tally_connector_companies: { read: TALLY_SETUP_READ, leak: otherCompany },
  tally_cursors: { read: TALLY_SETUP_READ, leak: otherCompany },
  tally_vouchers: { read: TALLY_READ, leak: otherCompany },
  tally_purchase_vouchers: {
    read: { kind: 'all', rules: [TALLY_READ, RATE_READ] },
    leak: otherCompany,
  },
  tally_ledgers: { read: TALLY_READ, leak: otherCompany },
  tally_snapshots: { read: TALLY_READ, leak: otherCompany },
  tally_voucher_tombstones: { read: TALLY_READ, leak: otherCompany },
  tally_refused_rows: { read: TALLY_READ, leak: otherCompany },
  // U2: a company's reorder rules, orders and receipts with inventory.stock.read or
  // procurement.po.write for the company (receipts also with procurement.grn.write); the rates
  // of their lines only with procurement.rate.read (docs/03-roadmap-appendix/phase3.md §7.2).
  reorder_rules: { read: ORDER_READ, leak: otherCompany },
  purchase_orders: { read: ORDER_READ, leak: otherCompany },
  po_lines: { read: ORDER_READ, leak: otherCompany },
  po_line_rates: { read: RATE_READ, leak: otherCompany },
  goods_receipts: { read: RECEIPT_READ, leak: otherCompany },
  goods_receipt_lines: { read: RECEIPT_READ, leak: otherCompany },
  goods_receipt_line_rates: { read: RATE_READ, leak: otherCompany },
  // FN1: an order's proformas, their lines and its milestones with finance.read over the order
  // (the matrix owns the lead), a company's payment terms with finance.read; no agent holds it.
  proformas: { read: FINANCE_READ, leak: otherCompany },
  proforma_lines: { read: FINANCE_READ, leak: otherCompany },
  payment_milestone_templates: { read: FINANCE_READ, leak: otherCompany },
  payment_milestones: { read: FINANCE_READ, leak: otherCompany },
  // TC3: a voucher's links and the payments they made, with finance.read over the order (the
  // matrix owns the lead); no agent holds it.
  reconciliation_links: { read: FINANCE_READ, leak: otherCompany },
  payments: { read: FINANCE_READ, leak: otherCompany },
  // FN4: a company's stock valuation checks with finance.cost.read for the company; no agent
  // holds it (docs/03-roadmap-appendix/phase5.md §7.3).
  stock_valuation_checks: { read: grant('finance.cost.read', 'entity'), leak: otherCompany },
  // FN3: a milestone's reminders with finance.read over the order, as the milestone.
  payment_reminders: { read: FINANCE_READ, leak: otherCompany },
  // HR3: rules and slabs with hr.incentive.manage; closed months by any statement reader; the
  // ledger's rows by their person, and everyone's by HR and the Executive. No agent, no team lead,
  // no Accounts (docs/03-roadmap-appendix/phase5.md §8.3).
  incentive_rules: { read: INCENTIVE_MANAGE, leak: otherCompany },
  incentive_rule_slabs: { read: INCENTIVE_MANAGE, leak: otherCompany },
  incentive_closes: {
    read: { kind: 'any', rules: [grant('hr.incentive.read', 'own'), INCENTIVE_MANAGE] },
    leak: otherCompany,
  },
  incentive_accruals: {
    read: CONTEXT,
    readRow: (row) =>
      row.hr === 'own'
        ? grant('hr.incentive.read', 'own')
        : { kind: 'any', rules: [grant('hr.incentive.read', 'all'), INCENTIVE_MANAGE] },
    leak: otherCompany,
  },
  // HR4: a month's sheets, their lines and the runs they took with hr.export alone: the Executive,
  // Accounts and the HR Admin; no agent (docs/03-roadmap-appendix/phase5.md §9.1).
  salary_sheets: { read: grant('hr.export', 'all'), leak: otherCompany },
  salary_sheet_lines: { read: grant('hr.export', 'all'), leak: otherCompany },
  salary_sheet_runs: { read: grant('hr.export', 'all'), leak: otherCompany },
};

const TABLES = Object.keys(RULES) as MatrixTable[];
const ROLES: RoleKey[] = ROLE_SEED.map((r) => r.key);

function allows(principal: Principal, rule: Rule | undefined): boolean {
  if (rule === undefined || rule.kind === 'never') return false;
  if (rule.kind === 'any') return rule.rules.some((r) => allows(principal, r));
  if (rule.kind === 'all') return rule.rules.every((r) => allows(principal, r));
  if (rule.kind === 'not') return !allows(principal, rule.rule);
  if (rule.kind === 'person') {
    return (
      principal.kind === 'user' &&
      !principal.roleKey.startsWith('agent:') &&
      !principal.roleKey.startsWith('system:')
    );
  }
  if (rule.kind === 'notConnector') return principal.roleKey !== 'system:tally_connector';
  return rule.kind === 'context' || hasGrant(principal.permissions, rule.key, rule.scope);
}

/**
 * The tables an agent reads at `own` scope only through the WhatsApp thread its run is bound to
 * (A3): the customer master and the leads, and every table read through them. For an agent, `own`
 * there is the bound thread's customer and lead, never rows it owns, and the matrix binds no
 * thread, so an agent's `own` grants read none of them (agent-thread-binding.test.ts reads them
 * bound).
 */
const THREAD_BOUND_FOR_AGENTS: ReadonlySet<MatrixTable> = new Set<MatrixTable>([
  'account_contacts',
  'account_entities',
  'accounts',
  'activities',
  'calls',
  'consents',
  'contact_phones',
  'contacts',
  // The Caller Co-pilot's notes, read with the lead (A2).
  'copilot_notes',
  'customer_merges',
  'customer_sites',
  // J2: a loan is read with its customer.
  'customer_loans',
  'dealer_outstanding',
  'dealer_terms',
  // D2: a dispatch and its rows, read with its order by an agent without the stock grants.
  'delivery_challans',
  'dispatch_lines',
  'dispatch_packages',
  'dispatch_picks',
  'dispatch_serials',
  'dispatches',
  'duplicate_candidates',
  'eway_bills',
  'lead_qualifications',
  'opportunities',
  'opportunity_tags',
  'provider_calls',
  'quote_lines',
  'quote_versions',
  'quotes',
  'referral_partners',
  'sales_order_lines',
  'sales_orders',
  'sizings',
  'tasks',
  // J9: an offer is read with its chat.
  'visit_offers',
  'whatsapp_messages',
  'whatsapp_threads',
]);

/** The principal as a table's policies read it: an agent unbound holds no `own` scope there. */
function readingAs(principal: Principal, table: MatrixTable): Principal {
  if (principal.kind !== 'agent' || !THREAD_BOUND_FOR_AGENTS.has(table)) return principal;
  return { ...principal, permissions: principal.permissions.filter((g) => g.scope !== 'own') };
}

const readRule = (rule: TableRule, row: MatrixRow): Rule => rule.readRow?.(row) ?? rule.read;

/**
 * The file purposes read through a lead (a call's transcript, with its call): for an agent, thread
 * bound like the tables above, so an unbound agent's `own` grants read none.
 */
const THREAD_BOUND_FILE_PURPOSES: ReadonlySet<string> = new Set([
  'call_transcript',
  // A customer's WhatsApp file, read with its message.
  'whatsapp_media',
]);

/** The principal as a row's policy reads it: `readingAs`, and a thread-bound file's too. */
function readingRowAs(principal: Principal, table: MatrixTable, row: MatrixRow): Principal {
  if (
    principal.kind === 'agent' &&
    table === 'files' &&
    row.purpose !== undefined &&
    THREAD_BOUND_FILE_PURPOSES.has(row.purpose)
  ) {
    return readingAs(principal, 'accounts');
  }
  return readingAs(principal, table);
}

interface Seen {
  seen: string[];
  leaked: number;
  total: number;
}

/** What `principal` sees of `table`: which of `keys`, how many rows of another company, all rows. */
async function observe(
  principal: Principal,
  entityId: number,
  tables: readonly MatrixTable[],
  keysOf: (table: MatrixTable) => readonly string[],
): Promise<Map<MatrixTable, Seen>> {
  return asPrincipal(principal, async ({ tx }) => {
    const out = new Map<MatrixTable, Seen>();
    for (const table of tables) {
      const rule = RULES[table];
      const t = sql.identifier(table);
      const key = sql.raw(MATRIX_ROW_KEY[table]);
      const keys = keysOf(table).join(',');
      const [row] = (await tx.execute(sql`
        select (select coalesce(array_agg(s.k), '{}') from (select ${key} as k from ${t} x) s
                 where s.k = any(string_to_array(${keys}, ','))) as seen,
               (select count(*)::int from ${t} x
                 where ${rule.leak(entityId, allows(readingAs(principal, table), rule.group))}) as leaked,
               (select count(*)::int from ${t}) as total`)) as unknown as Seen[];
      if (!row) throw new Error(`no answer for ${table}`);
      out.set(table, { ...row, seen: [...row.seen].sort() });
    }
    return out;
  });
}

let fx: EntityMatrixFixture;

beforeAll(async () => {
  fx = await entityMatrixFixture();
});

afterAll(async () => {
  await removeEntityMatrixFixture();
  await closeDb();
});

const actingIn = (role: RoleKey, entityId: number): Principal =>
  principalFor(role, [entityId], { id: fx.ownerId, teamId: fx.teamIds[entityId] });

describe('every role acting in one company sees only that company (SECURITY §11 item 1)', () => {
  it('has a rule for every table in ENTITY_TABLES and every group-wide shared table, and every seeded role', () => {
    expect([...TABLES].sort()).toEqual([...ENTITY_TABLES, ...GROUP_WIDE_SHARED_TABLES].sort());
    expect(Object.keys(MATRIX_ROW_KEY).sort()).toEqual([...TABLES].sort());
    expect([...ROLES].sort()).toEqual([...ROLE_KEYS].sort());
  });

  it('has a fixture row in every company for every table in ENTITY_TABLES', () => {
    for (const table of TABLES) {
      const missing = ALL_ENTITY_IDS.filter(
        (e) => !fx.rows[table].some((r) => r.entities?.includes(e) === true),
      );
      expect({ table, missing }).toEqual({ table, missing: [] });
    }
    for (const table of TABLES) {
      const groupWide = fx.rows[table].some((r) => r.entities === null);
      expect({ table, groupWide }).toEqual({ table, groupWide: RULES[table].group !== undefined });
    }
    // A table whose policy shows the caller's own rows holds, in every company, one of the
    // actor's rows and one of someone else's, so both halves of the policy are observed.
    for (const table of TABLES) {
      const own = fx.rows[table].filter((r) => r.ownedByActor === true);
      if (RULES[table].ownRows === undefined) {
        expect({ table, own: own.length }).toEqual({ table, own: 0 });
        continue;
      }
      const lacking = ALL_ENTITY_IDS.filter(
        (e) =>
          !own.some((r) => r.entities?.includes(e) === true) ||
          !fx.rows[table].some((r) => r.ownedByActor !== true && r.entities?.includes(e) === true),
      );
      expect({ table, lacking }).toEqual({ table, lacking: [] });
    }
  });

  it('the fixture wrote every row it names', async () => {
    for (const table of TABLES) {
      const keys = fx.rows[table].map((r) => r.key);
      const found = await asMigrator((m) =>
        m.unsafe<{ n: number }[]>(
          `select count(*)::int as n from "${table}" x where ${MATRIX_ROW_KEY[table]} = any($1::text[])`,
          [keys],
        ),
      );
      expect({ table, found: found[0]?.n }).toEqual({ table, found: keys.length });
    }
  });

  describe.each(ROLES)('%s', (role) => {
    it.each(ALL_ENTITY_IDS)('acting in company %i', async (entityId) => {
      const acting = actingIn(role, entityId);
      const seen = await observe(acting, entityId, TABLES, (t) => fx.rows[t].map((r) => r.key));
      const problems: unknown[] = [];
      for (const table of TABLES) {
        const rule = RULES[table];
        const principal = readingAs(acting, table);
        // Whether any row of the table is the caller's to read in their own company.
        const readsOwn = fx.rows[table].some((r) =>
          allows(readingRowAs(acting, table, r), readRule(rule, r)),
        );
        const readsGroup = allows(principal, rule.group);
        const readsOwnRows = allows(principal, rule.ownRows);
        // People only: an agent reads customers by crm.account.read scope alone (0057).
        const readsThroughLead = principal.kind !== 'agent' && allows(principal, rule.throughLead);
        const readsLead = allows(principal, rule.lead);
        const expected = fx.rows[table]
          .filter((r) =>
            r.entities === null
              ? readsGroup
              : r.onLead === true
                ? readsLead && r.entities.includes(entityId)
                : (allows(readingRowAs(acting, table, r), readRule(rule, r)) &&
                    r.entities.includes(entityId)) ||
                  (readsOwnRows && r.ownedByActor === true) ||
                  (readsThroughLead && r.leadIn?.includes(entityId) === true),
          )
          .map((r) => r.key)
          .sort();
        const got = seen.get(table);
        if (!got) throw new Error(`no answer for ${table}`);
        if (JSON.stringify(got.seen) !== JSON.stringify(expected)) {
          problems.push({ table, expected, seen: got.seen });
        }
        if (got.leaked !== 0) problems.push({ table, rowsOfAnotherCompany: got.leaked });
        if (
          !readsOwn &&
          !readsGroup &&
          !readsOwnRows &&
          !readsThroughLead &&
          !readsLead &&
          got.total !== 0
        ) {
          problems.push({ table, withoutReadPermission: got.total });
        }
      }
      expect(problems).toEqual([]);
    });
  });
});

describe('the customer master is scoped through account_entities (ADR 0008)', () => {
  const CUSTOMER_TABLES: MatrixTable[] = [
    'accounts',
    'account_entities',
    'account_contacts',
    'contacts',
    'contact_phones',
    'customer_sites',
    'consents',
    'opportunities',
  ];
  const onlyInCompany2 = (table: MatrixTable): string[] =>
    fx.rows[table].filter((r) => r.entities?.length === 1 && r.entities[0] === 2).map((r) => r.key);

  it.each(ROLES)(
    '%s acting in company 1 never sees a customer related only to company 2',
    async (role) => {
      const seen = await observe(actingIn(role, 1), 1, CUSTOMER_TABLES, onlyInCompany2);
      for (const table of CUSTOMER_TABLES) {
        expect(onlyInCompany2(table).length).toBeGreaterThan(0);
        expect({ table, seen: seen.get(table)?.seen }).toEqual({ table, seen: [] });
      }
    },
  );
});
