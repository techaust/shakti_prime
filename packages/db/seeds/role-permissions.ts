import {
  PERMISSION_KEYS,
  type AgentRoleKey,
  type PermissionGrant,
  type PermissionKey,
  type RoleKey,
  type Scope,
  type StaffRoleKey,
  type SystemRoleKey,
  AGENT_MATRIX,
  SYSTEM_MATRIX,
} from '@shakti/contracts';

type StaffRow = Partial<Record<StaffRoleKey, Scope>>;

const EXEC: StaffRow = { executive: 'all' };

/**
 * docs/07-security.md §3.2 transcribed cell by cell. Column order there: Executive, GM, Sales Lead,
 * CC, LC, Store, Inventory, Project Mgr, Field, Accounts, HR. This object is the seed and the
 * oracle for the security suite.
 */
export const STAFF_MATRIX: Record<PermissionKey, StaffRow> = {
  'crm.lead.read': {
    ...EXEC,
    general_manager: 'entity',
    sales_team_lead: 'team',
    tele_caller_cc: 'own',
    tele_caller_lc: 'own',
    store_manager: 'own',
    project_manager: 'entity',
    accounts: 'entity',
  },
  'crm.lead.write': {
    ...EXEC,
    general_manager: 'entity',
    sales_team_lead: 'team',
    tele_caller_cc: 'own',
    tele_caller_lc: 'own',
    store_manager: 'own',
  },
  'crm.lead.assign': { ...EXEC, general_manager: 'entity', sales_team_lead: 'team' },
  'crm.lead.merge': { ...EXEC, general_manager: 'entity', sales_team_lead: 'team' },
  'crm.account.read': {
    ...EXEC,
    general_manager: 'entity',
    sales_team_lead: 'team',
    tele_caller_cc: 'own',
    tele_caller_lc: 'own',
    store_manager: 'own',
    inventory_manager: 'entity',
    project_manager: 'entity',
    field_engineer: 'own',
    accounts: 'entity',
  },
  'crm.account.write': {
    ...EXEC,
    general_manager: 'entity',
    sales_team_lead: 'team',
    tele_caller_cc: 'own',
    tele_caller_lc: 'own',
    store_manager: 'own',
    project_manager: 'entity',
  },
  'crm.config.write': { ...EXEC },
  // Lead sources, form field maps and website ingest keys (design phase2 §4).
  'crm.sources.write': { ...EXEC },
  'calls.dial': {
    ...EXEC,
    general_manager: 'entity',
    sales_team_lead: 'team',
    tele_caller_cc: 'own',
    tele_caller_lc: 'own',
    store_manager: 'own',
  },
  'calls.log': {
    ...EXEC,
    general_manager: 'entity',
    sales_team_lead: 'team',
    tele_caller_cc: 'own',
    tele_caller_lc: 'own',
    store_manager: 'own',
  },
  'calls.recording.listen': { ...EXEC, general_manager: 'entity', sales_team_lead: 'team' },
  'sales.quote.create': {
    ...EXEC,
    general_manager: 'entity',
    sales_team_lead: 'team',
    tele_caller_lc: 'own',
    store_manager: 'own',
  },
  'sales.quote.send': {
    ...EXEC,
    general_manager: 'entity',
    sales_team_lead: 'team',
    tele_caller_lc: 'own',
    store_manager: 'own',
  },
  'sales.order.create': {
    ...EXEC,
    general_manager: 'entity',
    sales_team_lead: 'team',
    tele_caller_lc: 'own',
    store_manager: 'own',
  },
  'sales.order.confirm': {
    ...EXEC,
    general_manager: 'entity',
    sales_team_lead: 'team',
    tele_caller_lc: 'own',
    store_manager: 'own',
  },
  'sales.order.cancel': { ...EXEC, general_manager: 'entity' },
  'sales.credit.release': { ...EXEC },
  'sales.credit.write': { ...EXEC, accounts: 'entity' },
  'sales.targets.write': { ...EXEC, general_manager: 'entity', sales_team_lead: 'team' },
  // Not the Inventory Manager's: the role reads no order's amounts (the owner, 23-12-2026).
  'pricing.read': {
    ...EXEC,
    general_manager: 'entity',
    sales_team_lead: 'entity',
    tele_caller_cc: 'entity',
    tele_caller_lc: 'entity',
    store_manager: 'entity',
    project_manager: 'entity',
    accounts: 'entity',
  },
  'pricing.write': { ...EXEC },
  'catalogue.write': { ...EXEC, general_manager: 'entity', inventory_manager: 'entity' },
  'tax.rates.write': { ...EXEC, accounts: 'entity' },
  // H2 (the owner, 27-11-2026, Q14): the Lead Converter sees a line's availability as a status on
  // quotes and orders (question 4 (a)), never the stock itself.
  'inventory.stock.read': {
    ...EXEC,
    general_manager: 'entity',
    store_manager: 'entity',
    inventory_manager: 'entity',
    project_manager: 'entity',
    field_engineer: 'own',
    accounts: 'entity',
  },
  'inventory.stock.move': { ...EXEC, inventory_manager: 'entity', field_engineer: 'own' },
  'inventory.stock.adjust': { ...EXEC, inventory_manager: 'entity' },
  // H3: the counters (owner, 28-11-2026, question A).
  'inventory.count.record': { ...EXEC, store_manager: 'entity', inventory_manager: 'entity' },
  'inventory.dispatch.write': {
    ...EXEC,
    general_manager: 'entity',
    inventory_manager: 'entity',
    project_manager: 'entity',
  },
  // F3: the field engineer records the arrival at their own job's site (phase4 §4); every holder
  // of inventory.dispatch.write holds it for the company, so nobody loses the arrival photo.
  'inventory.dispatch.arrive': {
    ...EXEC,
    general_manager: 'entity',
    inventory_manager: 'entity',
    project_manager: 'entity',
    field_engineer: 'own',
  },
  'inventory.eway.write': { ...EXEC, inventory_manager: 'entity', accounts: 'entity' },
  'inventory.warranty.write': { ...EXEC, inventory_manager: 'entity' },
  // Whoever sold the order raises a claim for its customer (the owner, 25-12-2026).
  'inventory.warranty.raise': {
    ...EXEC,
    sales_team_lead: 'team',
    tele_caller_lc: 'own',
    store_manager: 'own',
  },
  'procurement.po.write': { ...EXEC, inventory_manager: 'entity' },
  'procurement.grn.write': { ...EXEC, inventory_manager: 'entity' },
  'procurement.rate.read': { ...EXEC, inventory_manager: 'entity', accounts: 'entity' },
  // U2: the Inventory Manager approves below the limit for their company (question 5 (a)).
  'procurement.po.approve': { ...EXEC, inventory_manager: 'entity' },
  'projects.read': {
    ...EXEC,
    general_manager: 'entity',
    tele_caller_lc: 'own',
    project_manager: 'entity',
    field_engineer: 'own',
    accounts: 'entity',
  },
  // Whoever sold the order sees how its project stands (the owner, 25-12-2026).
  'projects.sold.read': {
    ...EXEC,
    sales_team_lead: 'team',
    tele_caller_lc: 'own',
    store_manager: 'own',
  },
  'projects.write': {
    ...EXEC,
    general_manager: 'entity',
    project_manager: 'entity',
    field_engineer: 'own',
  },
  'projects.gate.approve': { ...EXEC, general_manager: 'entity', project_manager: 'entity' },
  'projects.qc.signoff': { ...EXEC, general_manager: 'entity', project_manager: 'entity' },
  // J6: a project's cost lines, added and reversed by the holders of finance.cost.read (question 1 (a)).
  'projects.cost.write': { ...EXEC, accounts: 'entity' },
  'projects.schedule.write': { ...EXEC, general_manager: 'entity', project_manager: 'entity' },
  // F1 (phase4 §4).
  'field.device.revoke': { ...EXEC, general_manager: 'entity', project_manager: 'entity' },
  'documents.read': {
    ...EXEC,
    general_manager: 'entity',
    tele_caller_lc: 'own',
    store_manager: 'own',
    project_manager: 'entity',
    field_engineer: 'own',
    accounts: 'entity',
  },
  'documents.write': {
    ...EXEC,
    general_manager: 'entity',
    tele_caller_lc: 'own',
    store_manager: 'own',
    project_manager: 'entity',
    field_engineer: 'own',
    accounts: 'entity',
  },
  'documents.sensitive.read': { ...EXEC, project_manager: 'entity', accounts: 'entity' },
  // FN1: proformas, milestones and payments of the orders a person works (docs/03-roadmap-appendix/
  // phase5.md §4); a Lead Converter their own orders, a Sales Lead their team's.
  'finance.read': {
    ...EXEC,
    general_manager: 'entity',
    sales_team_lead: 'team',
    tele_caller_lc: 'own',
    accounts: 'entity',
  },
  'finance.proforma.write': { ...EXEC, accounts: 'entity' },
  'finance.payment.write': { ...EXEC, accounts: 'entity' },
  'finance.recon.write': { ...EXEC, accounts: 'entity' },
  'finance.cost.read': { ...EXEC, accounts: 'entity' },
  'finance.expense.submit': {
    executive: 'own',
    general_manager: 'own',
    sales_team_lead: 'own',
    tele_caller_cc: 'own',
    tele_caller_lc: 'own',
    store_manager: 'own',
    inventory_manager: 'own',
    project_manager: 'own',
    field_engineer: 'own',
    accounts: 'own',
    hr_admin: 'own',
  },
  'finance.expense.approve': {
    ...EXEC,
    general_manager: 'entity',
    sales_team_lead: 'team',
    project_manager: 'entity',
    accounts: 'entity',
  },
  'finance.expense.verify': { ...EXEC, accounts: 'entity' },
  'hr.employee.write': { ...EXEC, hr_admin: 'all' },
  'hr.attendance.manage': { ...EXEC, hr_admin: 'all' },
  // HR2 attendance review: a team's attendance, or a company's.
  'hr.attendance.read': {
    ...EXEC,
    general_manager: 'entity',
    sales_team_lead: 'team',
    project_manager: 'entity',
    hr_admin: 'all',
  },
  // F4 attendance: every staff role checks in and out for itself.
  'hr.attendance.record': {
    executive: 'own',
    general_manager: 'own',
    sales_team_lead: 'own',
    tele_caller_cc: 'own',
    tele_caller_lc: 'own',
    store_manager: 'own',
    inventory_manager: 'own',
    project_manager: 'own',
    field_engineer: 'own',
    accounts: 'own',
    hr_admin: 'own',
  },
  'hr.leave.approve': {
    ...EXEC,
    general_manager: 'entity',
    sales_team_lead: 'team',
    hr_admin: 'all',
  },
  // HR1 people and leave: every staff role asks for its own leave.
  'hr.leave.request': {
    executive: 'own',
    general_manager: 'own',
    sales_team_lead: 'own',
    tele_caller_cc: 'own',
    tele_caller_lc: 'own',
    store_manager: 'own',
    inventory_manager: 'own',
    project_manager: 'own',
    field_engineer: 'own',
    accounts: 'own',
    hr_admin: 'own',
  },
  'hr.incentive.manage': { ...EXEC, hr_admin: 'all' },
  // HR3 incentives: every staff role reads its own statement; HR and the Executive everyone's.
  'hr.incentive.read': {
    executive: 'all',
    general_manager: 'own',
    sales_team_lead: 'own',
    tele_caller_cc: 'own',
    tele_caller_lc: 'own',
    store_manager: 'own',
    inventory_manager: 'own',
    project_manager: 'own',
    field_engineer: 'own',
    accounts: 'own',
    hr_admin: 'all',
  },
  'hr.export': { ...EXEC, accounts: 'all', hr_admin: 'all' },
  'knowledge.vault.read.staff': {
    executive: 'all',
    general_manager: 'all',
    sales_team_lead: 'all',
    tele_caller_cc: 'all',
    tele_caller_lc: 'all',
    store_manager: 'all',
    inventory_manager: 'all',
    project_manager: 'all',
    field_engineer: 'all',
    accounts: 'all',
    hr_admin: 'all',
  },
  'knowledge.vault.read.management': { ...EXEC, general_manager: 'all', accounts: 'all' },
  'knowledge.vault.read.exec': { ...EXEC },
  'knowledge.vault.write': { ...EXEC, general_manager: 'all' },
  'knowledge.playbook.draft': { ...EXEC, general_manager: 'all' },
  'knowledge.playbook.approve': { ...EXEC },
  'knowledge.ask': {
    ...EXEC,
    general_manager: 'all',
    sales_team_lead: 'team',
    inventory_manager: 'entity',
    project_manager: 'entity',
    accounts: 'entity',
  },
  // The Caller Co-pilot's briefs and call summaries: its own (AGENT_MATRIX), no person's role
  // (design phase2 §4).
  'agents.note.write': {},
  // AG3: the Chief of Staff's morning briefing: its own (AGENT_MATRIX), no person's role.
  'agents.briefing.write': {},
  'agents.inbox.act': {
    ...EXEC,
    general_manager: 'entity',
    sales_team_lead: 'team',
    tele_caller_cc: 'own',
    tele_caller_lc: 'own',
    store_manager: 'own',
    inventory_manager: 'entity',
    project_manager: 'entity',
    accounts: 'entity',
  },
  'agents.autonomy.write': { ...EXEC },
  'agents.killswitch': { ...EXEC, general_manager: 'all' },
  'voice.use': { ...EXEC, general_manager: 'all' },
  // WhatsApp (design phase2 §4): a person messages the customers they look after.
  'messaging.send': {
    ...EXEC,
    general_manager: 'entity',
    sales_team_lead: 'team',
    tele_caller_cc: 'own',
    tele_caller_lc: 'own',
    store_manager: 'own',
  },
  'messaging.templates.write': { ...EXEC },
  // RP1a: the report library, read by the roles that download reports (SECURITY §3.2).
  'reports.read': {
    ...EXEC,
    general_manager: 'entity',
    sales_team_lead: 'team',
    inventory_manager: 'entity',
    project_manager: 'entity',
    accounts: 'entity',
    hr_admin: 'all',
  },
  'reports.export': {
    ...EXEC,
    general_manager: 'entity',
    sales_team_lead: 'team',
    inventory_manager: 'entity',
    project_manager: 'entity',
    accounts: 'entity',
    hr_admin: 'all',
  },
  'audit.read': { ...EXEC, general_manager: 'entity', accounts: 'entity' },
  'imports.write': { ...EXEC, general_manager: 'entity' },
  'profile.write': {
    executive: 'own',
    general_manager: 'own',
    sales_team_lead: 'own',
    tele_caller_cc: 'own',
    tele_caller_lc: 'own',
    store_manager: 'own',
    inventory_manager: 'own',
    project_manager: 'own',
    field_engineer: 'own',
    accounts: 'own',
    hr_admin: 'own',
  },
  // HP1: the feedback people send from the help panel reaches the Executives only.
  'help.feedback.read': { ...EXEC },
  'admin.users.write': { ...EXEC },
  'admin.roles.write': { ...EXEC },
  'admin.entities.write': { ...EXEC },
  'admin.integrations.write': { ...EXEC },
  'admin.flags.write': { ...EXEC },
  'integrations.dlq.replay': { ...EXEC },
  // The platform's file checks and the import worker's stop; no person's role holds them
  // (SECURITY §3.3).
  'files.process': {},
  'imports.process': {},
  // The platform's nightly rescoring of leads; no person's role holds it (SECURITY §3.3).
  'crm.score.refresh': {},
  // The platform's nightly search for duplicates; no person's role holds it (SECURITY §3.3).
  'crm.duplicates.scan': {},
  // The platform's daily expiry of lapsed quotes; no person's role holds it (SECURITY §3.3).
  'sales.quote.expire': {},
  // The platform's reading of Knowledge Vault files; no person's role holds it (SECURITY §3.3).
  'knowledge.index': {},
  // The platform's notices and their scan; no person's role holds it (SECURITY §3.3).
  'notifications.send': {},
  // The platform's round-robin handover of qualified leads; no person's role holds it (SECURITY §3.3).
  'crm.handover.run': {},
  // The platform's nightly anonymisation of old unqualified leads; no person's role holds it
  // (SECURITY §3.3).
  'crm.retention.run': {},
  'platform.jobs.check': {},
  // The platform's conflict check of Playbook directives; no person's role holds it (SECURITY §3.3).
  'knowledge.playbook.check': {},
  // The platform's record of the DND register for a phone; no person's role holds it (SECURITY §3.3).
  'crm.dnd.record': {},
  // The platform's webhook worker and sweep; no person's role holds it (SECURITY §3.3).
  'webhooks.process': {},
  // The platform's WhatsApp handler and messaging worker; no person's role holds it (SECURITY §3.3).
  'messaging.process': {},
  // The platform's lead from an integration; no person's role holds it (SECURITY §3.3).
  'crm.ingest.run': {},
  // The platform's record of a provider call and its recording; no person's role holds it
  // (SECURITY §3.3).
  'calls.process': {},
  // The platform's acceptance of a quote from WhatsApp; no person's role holds it (SECURITY §3.3).
  'sales.quote.accept.remote': {},
  // The platform's record of a voice session from LiveKit's events; no person's role holds it
  // (SECURITY §3.3).
  'voice.session.record': {},
  // W2: the platform's removal of WhatsApp files past the retention period; no person's role holds
  // it (SECURITY §3.3).
  'messaging.media.expire': {},
  // TC2: a Tally connector's own calls; no person's role holds it (SECURITY §3.3).
  'tally.connector.sync': {},
  // U2: the platform's reorder drafts; no person's role holds it (SECURITY §3.3).
  'procurement.reorder.draft': {},
  'procurement.po.print': {},
  // H2: the platform's backorder fill and reservation scan; no person's role holds it (SECURITY
  // §3.3).
  'inventory.reservations.process': {},
  // D2: the platform's e-way bill watch; no person's role holds it (SECURITY §3.3).
  'inventory.eway.watch': {},
  // J1: the platform's drafting of a project from a confirmed order; no person's role holds it
  // (SECURITY §3.3).
  'projects.draft': {},
  // FN1: the platform's planning of an order's payment milestones on confirmation; no person's
  // role holds it (SECURITY §3.3).
  'finance.milestones.process': {},
  // DP1: a person's rights requests and the privacy incidents, read by the Executive and the
  // General Manager for their company and answered by the Executive alone (privacy.write is
  // Executive-only); the export of a person's records is the platform's (SECURITY §3.3).
  'privacy.read': { ...EXEC, general_manager: 'entity' },
  'privacy.write': { ...EXEC },
  'privacy.export.build': {},
  // J7: the platform's filing of a customer's WhatsApp document, or its queueing for a person; no
  // person's role holds it (SECURITY §3.3).
  'documents.classify': {},
  // J9: the Concierge's visit tool (an agent's alone) and the platform's visit reminders; no
  // person's role holds either (SECURITY §3.3).
  'projects.visit.propose': {},
  'projects.reminders.process': {},
  // TC3: the platform's matching of Tally records to their orders; no person's role holds it
  // (SECURITY §3.3).
  'finance.recon.match': {},
  // AU1: the Executive's sign-off that lets an agent act on its own (phase6 §5), and the
  // platform's nightly demotion check, which no person's role holds (SECURITY §3.3).
  'agents.promotion.signoff': { ...EXEC },
  'agents.autonomy.demote': {},
  // FN3: the platform's payment reminders; no person's role holds it (SECURITY §3.3).
  'finance.reminders.process': {},
  // HR3: the platform's month close and the incentive ledger's movements; no person's role holds
  // it (SECURITY §3.3).
  'hr.incentives.process': {},
  // The platform's writing of approved leave on the visit schedule; no person's role holds it
  // (SECURITY §3.3).
  'projects.unavailability.process': {},
  // The platform's closing of the sign-in of a person who left; no person's role holds it
  // (SECURITY §3.3).
  'hr.signins.close': {},
};

/** Agent principal permission sets (docs/07-security.md §3.3), from the contracts the runtime shares. */
export { AGENT_MATRIX };

/** The system principal's grants (docs/07-security.md §3.3), from the contracts the workers share. */
export { SYSTEM_MATRIX };

/** Grants for any role, staff, agent or system, from the matrices above. */
export function grantsForRole(roleKey: RoleKey): PermissionGrant[] {
  if (roleKey.startsWith('agent:')) return [...AGENT_MATRIX[roleKey as AgentRoleKey]];
  if (roleKey.startsWith('system:')) return [...SYSTEM_MATRIX[roleKey as SystemRoleKey]];
  const staff = roleKey as StaffRoleKey;
  const grants: PermissionGrant[] = [];
  for (const key of PERMISSION_KEYS) {
    const scope = STAFF_MATRIX[key][staff];
    if (scope) grants.push({ key, scope });
  }
  return grants;
}
