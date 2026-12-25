import { z } from 'zod';
import type { StaffRoleKey } from './roles';

/** Permission catalogue (docs/07-security.md §3.2). `module.resource.action`, granted with a scope. */
export const PERMISSION_KEYS = [
  'crm.lead.read',
  'crm.lead.write',
  'crm.lead.assign',
  'crm.lead.merge',
  'crm.account.read',
  'crm.account.write',
  'crm.config.write',
  // The companies' lead sources: connected Lead Ads and Google forms, their field maps and the
  // website ingest keys (docs/03-roadmap-appendix/phase2.md §4).
  'crm.sources.write',
  'calls.dial',
  'calls.log',
  'calls.recording.listen',
  'sales.quote.create',
  'sales.quote.send',
  'sales.order.create',
  'sales.order.confirm',
  'sales.order.cancel',
  'sales.credit.release',
  'sales.credit.write',
  'sales.targets.write',
  'pricing.read',
  'pricing.write',
  'catalogue.write',
  'tax.rates.write',
  'inventory.stock.read',
  'inventory.stock.move',
  'inventory.stock.adjust',
  // H3: counting stock blind, item by item in each bin, without moving it (owner, 28-11-2026).
  'inventory.count.record',
  'inventory.dispatch.write',
  // F3: recording the arrival of the material of the engineer's own job (docs/03-roadmap-appendix/
  // phase4.md §4).
  'inventory.dispatch.arrive',
  'inventory.eway.write',
  'inventory.warranty.write',
  // A warranty claim on goods delivered on an order the person sold, and nothing else of the claims.
  'inventory.warranty.raise',
  'procurement.po.write',
  'procurement.grn.write',
  'procurement.rate.read',
  // U2: approving a purchase order (docs/03-roadmap-appendix/phase3.md §4, question 5 (a)).
  'procurement.po.approve',
  'projects.read',
  // How the projects of the orders a person sold stand: four facts, never the project itself.
  'projects.sold.read',
  'projects.write',
  'projects.gate.approve',
  'projects.qc.signoff',
  // J6: adding and reversing a project's cost lines (the owner's answer to question 1, (a)).
  'projects.cost.write',
  'projects.schedule.write',
  'documents.read',
  'documents.write',
  'documents.sensitive.read',
  // F1 (docs/03-roadmap-appendix/phase4.md §4): signing a person's phone out of the field app.
  'field.device.revoke',
  // FN1: proformas, payment milestones, payments and ageing, never a cost (docs/03-roadmap-appendix/
  // phase5.md §4).
  'finance.read',
  'finance.proforma.write',
  'finance.payment.write',
  'finance.recon.write',
  'finance.cost.read',
  'finance.expense.submit',
  'finance.expense.approve',
  'finance.expense.verify',
  'hr.employee.write',
  'hr.attendance.manage',
  // HR2: a team's or a company's attendance (docs/03-roadmap-appendix/phase5.md §4, §7.4).
  'hr.attendance.read',
  // F4: a person records their own check-in and check-out (docs/03-roadmap-appendix/phase4.md
  // §8.5), as every staff role asks for its own leave.
  'hr.attendance.record',
  'hr.leave.approve',
  // HR1: a person asks for their own leave (docs/03-roadmap-appendix/phase5.md §5), as every staff
  // role submits its own expense claims.
  'hr.leave.request',
  'hr.incentive.manage',
  // HR3: a person reads their own incentive statement; HR and the Executive every person's and
  // partner's of the company (docs/03-roadmap-appendix/phase5.md §8.3).
  'hr.incentive.read',
  'hr.export',
  'knowledge.vault.read.staff',
  'knowledge.vault.read.management',
  'knowledge.vault.read.exec',
  'knowledge.vault.write',
  'knowledge.playbook.draft',
  'knowledge.playbook.approve',
  // WhatsApp (docs/03-roadmap-appendix/phase2.md §4): session messages and templates on a thread
  // the person may message, and the template registry.
  'messaging.send',
  'messaging.templates.write',
  'knowledge.ask',
  // The Caller Co-pilot's briefs and call summaries (docs/03-roadmap-appendix/phase2.md §4, §7.3):
  // held only by `agent:copilot`, never by a person's role.
  'agents.note.write',
  // AG3: the Chief of Staff's morning briefing, held only by `agent:chief` (docs/runs/phase6/
  // ag3-chief-of-staff.md point 7).
  'agents.briefing.write',
  'agents.inbox.act',
  'agents.autonomy.write',
  'agents.killswitch',
  'voice.use',
  // RP1a: the report library (docs/03-roadmap-appendix/phase6.md §5, RPT-01, RPT-02).
  'reports.read',
  'reports.export',
  'audit.read',
  'imports.write',
  'profile.write',
  // HP1: reading the feedback people send from the help panel (docs/03-roadmap-appendix/phase7.md
  // §4), and being told of it.
  'help.feedback.read',
  'admin.users.write',
  'admin.roles.write',
  'admin.entities.write',
  'admin.integrations.write',
  'admin.flags.write',
  'integrations.dlq.replay',
  // The file checks before an upload is usable (malware scan, re-encoding, masking): held only by
  // the platform's worker principal, never by a person's role.
  'files.process',
  // The import worker stopping a job whose last try failed: held only by the platform's worker
  // principal, never by a person's role.
  'imports.process',
  // The nightly rescoring of open leads (CRM-06): held only by the platform's worker principal,
  // which reads a lead's scoring facts and writes its score through two definers, nothing more.
  'crm.score.refresh',
  // The nightly search for duplicate customers and leads (CRM-03): held only by the platform's
  // worker principal, which reads matching facts and records candidates through two definers.
  'crm.duplicates.scan',
  // The daily expiry of quotes past their validity (docs/03-roadmap-appendix/phase1.md §7.3): held only by the
  // platform's worker principal, which reads the lapsed quotes and marks them expired through two
  // definers, nothing more.
  'sales.quote.expire',
  // Reading, chunking and embedding Knowledge Vault files (docs/03-roadmap-appendix/phase1.md §8.4): held only
  // by the platform's worker principal, which reaches the vault tables through definers only.
  'knowledge.index',
  // The notices of the notify worker and its five-minute scan (docs/03-roadmap-appendix/phase1.md §8.1): held
  // only by the platform's worker principal, which finds who a notice is for and writes it through
  // narrow definers, nothing more.
  'notifications.send',
  // The round-robin handover of a qualified lead (docs/03-roadmap-appendix/phase1.md §8.2): held only by
  // the platform's worker principal, which picks a Lead Converter and gives the lead over through
  // narrow definers, nothing more.
  'crm.handover.run',
  // The nightly anonymisation of unqualified leads idle for the retention period (BLUEPRINT §7.9):
  // held only by the platform's worker principal, which finds and anonymises them through one
  // narrow definer, nothing more.
  'crm.retention.run',
  // The hourly check of the database's scheduled jobs (audit 2026-10, DATA-3): held only by the
  // platform's worker principal, which reads each job's last run through one definer, nothing more.
  'platform.jobs.check',
  // The Playbook's conflict check (docs/03-roadmap-appendix/phase2.md §5.4): held only by the
  // platform's worker principal, which reads a draft and its candidates and records the labelled
  // pairs through three narrow definers, nothing more.
  'knowledge.playbook.check',
  // Recording what the DND register answered for a customer's phone (BLUEPRINT §7.7, design
  // phase2 §5.2): held only by the platform's worker principal, which writes the phone's DND state
  // through one narrow definer, nothing more; no person may mark or clear a number.
  'crm.dnd.record',
  // The webhook worker and its sweep (docs/03-roadmap-appendix/phase2.md §5.1): held only by the
  // platform's worker principal, which claims, marks and purges `webhook_inbox` rows through narrow
  // definers, nothing more.
  'webhooks.process',
  // The WhatsApp handler and the messaging worker (docs/03-roadmap-appendix/phase2.md §6.1): held
  // only by the platform's worker principal, which records inbound messages and statuses, opens
  // threads, sends checked messages and records an opt-out or a hand-off through narrow definers,
  // nothing more.
  'messaging.process',
  // A lead from an integration (`crm.lead.ingest`, docs/03-roadmap-appendix/phase2.md §6.2): held
  // only by the platform's worker principal, which makes or attaches the lead, its customer,
  // attribution, consent and owner through narrow definers, nothing more.
  'crm.ingest.run',
  // The provider's call status, recording copy and recording removal (docs/03-roadmap-appendix/
  // phase2.md §6.3): held only by the platform's worker principal, which writes `provider_calls`
  // and their recordings through narrow definers, nothing more.
  'calls.process',
  // Accepting a quote from a verified WhatsApp reply or code (docs/03-roadmap-appendix/phase2.md
  // §7.1): held only by the platform's worker principal, which reads the quote's facts and accepts
  // it into its order through two narrow definers, nothing more.
  'sales.quote.accept.remote',
  // A voice session's end, minutes, spend and turn timings from LiveKit's events
  // (docs/03-roadmap-appendix/phase2.md §7.5): held only by the platform's worker principal, which
  // records them through one narrow definer, nothing more.
  'voice.session.record',
  // W2: the WhatsApp media retention job (docs/03-roadmap-appendix/phase2.md §11, BLUEPRINT §7.9):
  // held only by the platform's worker principal, which reads the files due, records what it
  // removed and asks which stored keys still belong to a file through narrow definers, nothing
  // more.
  'messaging.media.expire',
  // TC2: a Tally connector's own calls (docs/03-roadmap-appendix/phase5.md §6.3): held only by a
  // connector's principal, which reads its cursor and writes its vouchers, ledgers, snapshots and
  // heartbeats through narrow definers, for the companies mapped to it, and reads no table.
  'tally.connector.sync',
  // U2: the reorder job (docs/03-roadmap-appendix/phase3.md §4, §7.2): held only by the platform's
  // worker principal, which compares each reorder rule with free stock and open purchase orders and
  // drafts purchase orders with no rate through two narrow definers, nothing more.
  'procurement.reorder.draft',
  // U2: the purchase order's PDF and its mail (review R2): held only by the platform's worker
  // principal, which reads one approved order with its rates through one narrow definer to print
  // the vendor's copy, and, for an order sent by email, the vendor's person and the sender's
  // address through another to mail it; nothing more.
  'procurement.po.print',
  // H2: the backorder fill as stock arrives and the daily scan that lapses reservations and sends
  // the reminder before (docs/03-roadmap-appendix/phase3.md §4, §7.1): held only by the platform's
  // worker principal, which reserves, lapses and reminds through narrow definers, nothing more.
  'inventory.reservations.process',
  // D2: the hourly e-way bill watch (docs/03-roadmap-appendix/phase3.md §4, §8.1): held only by the
  // platform's worker principal, which finds dispatches in transit whose e-way bill lapses within
  // the warning hours or has lapsed through one narrow definer, nothing more.
  'inventory.eway.watch',
  // J1: drafting a project from a confirmed order of an install segment
  // (docs/03-roadmap-appendix/phase4.md §6.1): held only by the platform's worker principal, which
  // reads the order's facts and makes the project with its copied checklist through two narrow
  // definers, nothing more.
  'projects.draft',
  // FN1: an order's payment milestones planned from its company's terms when it is confirmed
  // (docs/03-roadmap-appendix/phase5.md §6.1): held only by the platform's worker principal, which
  // reads the order's facts and records its milestones through two narrow definers, nothing more.
  'finance.milestones.process',
  // DP1 privacy rights (docs/runs/phase7/dp1-privacy-rights.md): the register of a person's
  // rights requests and the privacy incidents, read by the Executive and the General Manager and
  // written by the Executive alone; the export of a person's records is built by the platform's
  // worker principal alone (`privacy.export.build`), through one definer that reads them.
  'privacy.read',
  'privacy.write',
  'privacy.export.build',
  // J7: a customer's document from WhatsApp (docs/03-roadmap-appendix/phase4.md §7.5): held only by
  // the platform's worker principal, which takes in a file sent on a chat with an open request,
  // keeps its masked copy, and files it or queues it for a person through narrow definers, nothing
  // more.
  'documents.classify',
  // J9 visit booking (docs/03-roadmap-appendix/phase4.md §4, §8.2): the WhatsApp Concierge's one
  // narrow tool, held only by the Concierge's own principal for the one chat its run is bound to,
  // which offers the chat's customer free times for a visit to their own project and records the
  // time they pick as a proposed visit a person confirms; nothing more.
  'projects.visit.propose',
  // J9: the visit reminder the day before (and, with J11, the yearly CMC reminder and the document
  // nudges): held only by the platform's worker principal, which finds the visits due a reminder
  // through one narrow definer and queues the company's template, nothing more.
  'projects.reminders.process',
  // TC3: reconciling Tally vouchers (docs/03-roadmap-appendix/phase5.md §7.1, question 5 (a)): held
  // only by the platform's worker principal, which links a voucher to its order on a unique match,
  // applies receipts and credit notes to the order's payments and undoes what a changed or removed
  // voucher did, through narrow definers, nothing more.
  'finance.recon.match',
  // AU1: the Executive's recorded sign-off that moves one action type of one agent to Automatic
  // in one company once its promotion report meets the rule (docs/03-roadmap-appendix/phase6.md
  // §5); and the nightly demotion check, held only by the platform's worker principal, which reads
  // each Automatic action type's last seven days and demotes it through one narrow definer.
  'agents.promotion.signoff',
  'agents.autonomy.demote',
  // FN3: the daily payment reminders on WhatsApp (docs/03-roadmap-appendix/phase5.md §7.2): held
  // only by the platform's worker principal, which reads the due milestones and queues each
  // reminder through narrow definers, nothing more.
  'finance.reminders.process',
  // HR3: each month's incentives worked out at its close, and each accrual released, withdrawn,
  // cancelled or copied as its confirming event arrives (docs/03-roadmap-appendix/phase5.md §8.3):
  // held only by the platform's worker principal, which reads R1's figures and writes the ledger
  // through narrow definers, nothing more.
  'hr.incentives.process',
  // Approved leave on the visit schedule (docs/03-roadmap-appendix/phase5.md §6.4): held only by
  // the platform's worker principal, which writes the time away of one approved leave through one
  // narrow definer, nothing more.
  'projects.unavailability.process',
  // Closing the sign-in of a person who left (docs/03-roadmap-appendix/phase5.md §6.4): held only
  // by the platform's worker principal, which closes it through one narrow definer that finds the
  // people itself, nothing more.
  'hr.signins.close',
] as const;

export const PermissionKeySchema = z.enum(PERMISSION_KEYS);
export type PermissionKey = z.infer<typeof PermissionKeySchema>;

/** Scopes from narrowest to widest. A grant at one scope implies every narrower scope. */
export const SCOPES = ['own', 'team', 'entity', 'all'] as const;
export const ScopeSchema = z.enum(SCOPES);
export type Scope = z.infer<typeof ScopeSchema>;

export const PermissionGrantSchema = z.object({
  key: PermissionKeySchema,
  scope: ScopeSchema,
});
export type PermissionGrant = z.infer<typeof PermissionGrantSchema>;

/** The two cost permissions (CLAUDE.md, SECURITY §4). No agent principal ever holds either. */
export const COST_PERMISSIONS = [
  'finance.cost.read',
  'procurement.rate.read',
] as const satisfies readonly PermissionKey[];

/**
 * The pay permissions a voice session never carries (SECURITY §3.4, G5): a spoken answer never
 * reads out a person's pay, incentives or the CA's salary sheet, which stay on the HR screens.
 */
export const VOICE_PAY_PERMISSIONS = [
  'hr.export',
  'hr.incentive.read',
  'hr.incentive.manage',
] as const satisfies readonly PermissionKey[];

/** Every grant a voice session's principal drops from the speaking person's (SECURITY §3.4). */
export const VOICE_DROPPED_PERMISSIONS = [
  ...COST_PERMISSIONS,
  ...VOICE_PAY_PERMISSIONS,
] as const satisfies readonly PermissionKey[];

/** Permissions no agent principal may hold (SECURITY §3.3). */
export const AGENT_FORBIDDEN_PERMISSIONS = [
  ...COST_PERMISSIONS,
  'documents.sensitive.read',
  'knowledge.vault.read.exec',
  'admin.users.write',
  'admin.roles.write',
  'admin.entities.write',
  'admin.integrations.write',
  'admin.flags.write',
  // Human approval and control of the agents themselves (AUDIT M13): an agent never approves its
  // own "Needs approval" actions, changes autonomy, stops agents, or releases credit.
  'agents.inbox.act',
  'agents.autonomy.write',
  'agents.killswitch',
  // AU1: the sign-off that lets an agent act on its own is a person's (phase6 §5).
  'agents.promotion.signoff',
  // Drafting and approving Playbook directives are people's (docs/03-roadmap-appendix/phase2.md §4).
  'knowledge.playbook.draft',
  'knowledge.playbook.approve',
  // The template registry decides what the platform may send in the companies' names (§4).
  'messaging.templates.write',
  // Ask the Business answers people from their own grants (docs/03-roadmap-appendix/phase2.md §4).
  'knowledge.ask',
  'sales.credit.release',
  // Dealer credit limits, credit days and outstanding decide which orders are held (SAL-07).
  'sales.credit.write',
  // Targets are what people are held to (design §9): a person sets them, never an agent.
  'sales.targets.write',
  // The second approval of an expense claim is a person's check (FIN-07), and replaying a dead
  // letter re-sends a message outside the agent's own work.
  'finance.expense.verify',
  'integrations.dlq.replay',
  // Pipelines, stages, dispositions and score rules shape every caller's work (design §4).
  'crm.config.write',
  // HP1: what people wrote about the app is read by people, never by an agent.
  'help.feedback.read',
  // Where leads come in from, and the keys that let a website send them (design phase2 §4).
  'crm.sources.write',
  // U2: approving a purchase order commits the company's money (phase3 question 5 (a)).
  'procurement.po.approve',
  // DP1: a person's rights requests, their export and erasure, and the privacy incidents.
  'privacy.read',
  'privacy.write',
  // J6: a project's cost lines are a person's charges (phase4 §7.3, question 1 (a)).
  'projects.cost.write',
  // Whoever sold an order answers its customer: a person's word, never an agent's.
  'projects.sold.read',
  'inventory.warranty.raise',
] as const satisfies readonly PermissionKey[];

/**
 * Permissions only the platform's own workers hold (SECURITY §3.1): no staff role may be granted
 * one. The role editor refuses them and the database refuses them for any role that is not a
 * system role (`app.platform_only_permissions()`, which a security test keeps equal to this
 * list). Plain strings, because a key joins the catalogue with the slice that first uses it.
 */
export const PLATFORM_ONLY_PERMISSIONS: readonly string[] = [
  'files.process',
  'imports.process',
  'crm.score.refresh',
  'crm.duplicates.scan',
  'sales.quote.expire',
  'knowledge.index',
  'notifications.send',
  'crm.handover.run',
  'crm.retention.run',
  'platform.jobs.check',
  'knowledge.playbook.check',
  'crm.dnd.record',
  'webhooks.process',
  'messaging.process',
  'crm.ingest.run',
  'calls.process',
  'sales.quote.accept.remote',
  'voice.session.record',
  // W2 media retention.
  'messaging.media.expire',
  // TC2 Tally connector.
  'tally.connector.sync',
  // U2 reorder drafts.
  'procurement.reorder.draft',
  // U2 the purchase order's PDF and its mail.
  'procurement.po.print',
  // H2 reservations.
  'inventory.reservations.process',
  // D2 the e-way bill watch.
  'inventory.eway.watch',
  // J1 projects.
  'projects.draft',
  // FN1 payment milestones.
  'finance.milestones.process',
  // DP1 the export of a person's records.
  'privacy.export.build',
  // J7 document collection on WhatsApp.
  'documents.classify',
  // J9 visit reminders.
  'projects.reminders.process',
  // TC3 reconciliation.
  'finance.recon.match',
  // AU1 the nightly demotion check.
  'agents.autonomy.demote',
  // FN3 collections.
  'finance.reminders.process',
  // HR3 incentives.
  'hr.incentives.process',
  // Approved leave on the visit schedule.
  'projects.unavailability.process',
  // The sign-in of a person who left.
  'hr.signins.close',
];

export function isPlatformOnlyPermission(key: string): boolean {
  return PLATFORM_ONLY_PERMISSIONS.includes(key);
}

/**
 * Grants the Executive role always keeps (SECURITY §3.1), so the group can never lock itself out
 * of managing people and roles.
 */
export const EXECUTIVE_KEPT_GRANTS = [
  { key: 'admin.roles.write', scope: 'all' },
  { key: 'admin.users.write', scope: 'all' },
] as const satisfies readonly PermissionGrant[];

/**
 * The only staff roles that may hold each cost permission (BLUEPRINT §7.2, SECURITY §3.1): the
 * role editor refuses any other role, and so does the database (`app.role_may_hold()`).
 */
export const COST_PERMISSION_HOLDERS = {
  'finance.cost.read': ['executive', 'accounts'],
  'procurement.rate.read': ['executive', 'inventory_manager', 'accounts'],
} as const satisfies Record<(typeof COST_PERMISSIONS)[number], readonly StaffRoleKey[]>;

/**
 * Permissions only the Executive role may hold (BLUEPRINT §7.1, SECURITY §3.1): every `admin.*`
 * permission and the replay of failed messages to other systems.
 */
export const EXECUTIVE_ONLY_PERMISSIONS = [
  'admin.users.write',
  'admin.roles.write',
  'admin.entities.write',
  'admin.integrations.write',
  'admin.flags.write',
  'integrations.dlq.replay',
  // DP1: answering a person's rights request, erasing their records and the incident register.
  'privacy.write',
  // AU1: the sign-off that moves an action type to Automatic (phase6 §5, the brief's point 2).
  'agents.promotion.signoff',
] as const satisfies readonly PermissionKey[];

/**
 * Permissions only an agent principal may hold (SECURITY §3.1, §3.3): the Caller Co-pilot's notes.
 * The role editor never offers them and the database refuses them to any other role.
 */
export const AGENT_ONLY_PERMISSIONS = [
  'agents.note.write',
  // J9: the Concierge's visit tool.
  'projects.visit.propose',
  // AG3: the Chief of Staff's morning briefing.
  'agents.briefing.write',
] as const satisfies readonly PermissionKey[];

export function isAgentOnlyPermission(key: string): boolean {
  return (AGENT_ONLY_PERMISSIONS as readonly string[]).includes(key);
}

/**
 * Whether a role may hold a permission at all, whoever grants it: a platform-only permission
 * only a system role, an agent-only permission only an agent role, an Executive-only permission
 * only the Executive role, a cost permission only its listed roles. `app.role_may_hold()` answers
 * the same, which a security test compares for every role and permission.
 */
export function roleMayHold(roleKey: string, permission: string): boolean {
  if (isPlatformOnlyPermission(permission)) return roleKey.startsWith('system:');
  if (isAgentOnlyPermission(permission)) return roleKey.startsWith('agent:');
  if ((EXECUTIVE_ONLY_PERMISSIONS as readonly string[]).includes(permission)) {
    return roleKey === 'executive';
  }
  const holders = (COST_PERMISSION_HOLDERS as Record<string, readonly string[] | undefined>)[
    permission
  ];
  return holders === undefined || holders.includes(roleKey);
}

/**
 * The scopes each permission honours, the ones the role editor offers (SECURITY §3.2): the
 * scopes the permission matrix uses for it, so an `admin.*` permission is held for all companies
 * and a cost permission for a company or all of them. The seed matrix keeps to it (a test).
 */
export const PERMISSION_SCOPES: Record<PermissionKey, readonly Scope[]> = {
  'crm.lead.read': ['own', 'team', 'entity', 'all'],
  'crm.lead.write': ['own', 'team', 'entity', 'all'],
  'crm.lead.assign': ['team', 'entity', 'all'],
  'crm.lead.merge': ['team', 'entity', 'all'],
  'crm.account.read': ['own', 'team', 'entity', 'all'],
  'crm.account.write': ['own', 'team', 'entity', 'all'],
  'crm.config.write': ['all'],
  'crm.sources.write': ['all'],
  'calls.dial': ['own', 'team', 'entity', 'all'],
  'calls.log': ['own', 'team', 'entity', 'all'],
  'calls.recording.listen': ['team', 'entity', 'all'],
  'sales.quote.create': ['own', 'team', 'entity', 'all'],
  'sales.quote.send': ['own', 'team', 'entity', 'all'],
  'sales.order.create': ['own', 'team', 'entity', 'all'],
  'sales.order.confirm': ['own', 'team', 'entity', 'all'],
  'sales.order.cancel': ['entity', 'all'],
  'sales.credit.release': ['all'],
  'sales.credit.write': ['entity', 'all'],
  'sales.targets.write': ['team', 'entity', 'all'],
  'pricing.read': ['entity', 'all'],
  'pricing.write': ['all'],
  'catalogue.write': ['entity', 'all'],
  'tax.rates.write': ['entity', 'all'],
  'inventory.stock.read': ['own', 'entity', 'all'],
  'inventory.stock.move': ['own', 'entity', 'all'],
  'inventory.stock.adjust': ['entity', 'all'],
  'inventory.count.record': ['own', 'entity', 'all'],
  'inventory.dispatch.write': ['entity', 'all'],
  'inventory.dispatch.arrive': ['own', 'entity', 'all'],
  'inventory.eway.write': ['entity', 'all'],
  'inventory.warranty.write': ['entity', 'all'],
  'inventory.warranty.raise': ['own', 'team', 'entity', 'all'],
  'procurement.po.write': ['entity', 'all'],
  'procurement.grn.write': ['entity', 'all'],
  'procurement.rate.read': ['entity', 'all'],
  'procurement.po.approve': ['entity', 'all'],
  'projects.read': ['own', 'entity', 'all'],
  'projects.sold.read': ['own', 'team', 'entity', 'all'],
  'projects.write': ['own', 'entity', 'all'],
  'projects.gate.approve': ['entity', 'all'],
  'projects.qc.signoff': ['entity', 'all'],
  'projects.cost.write': ['entity', 'all'],
  'projects.schedule.write': ['entity', 'all'],
  'documents.read': ['own', 'entity', 'all'],
  'documents.write': ['own', 'entity', 'all'],
  'documents.sensitive.read': ['entity', 'all'],
  // F1 (phase4 §4).
  'field.device.revoke': ['entity', 'all'],
  'finance.read': ['own', 'team', 'entity', 'all'],
  'finance.proforma.write': ['entity', 'all'],
  'finance.payment.write': ['entity', 'all'],
  'finance.recon.write': ['entity', 'all'],
  'finance.cost.read': ['entity', 'all'],
  'finance.expense.submit': ['own'],
  'finance.expense.approve': ['team', 'entity', 'all'],
  'finance.expense.verify': ['entity', 'all'],
  'hr.employee.write': ['all'],
  'hr.attendance.manage': ['all'],
  // HR2 attendance review.
  'hr.attendance.read': ['team', 'entity', 'all'],
  // F4 attendance and expense capture.
  'hr.attendance.record': ['own'],
  'hr.leave.approve': ['team', 'entity', 'all'],
  // HR1 people and leave.
  'hr.leave.request': ['own'],
  'hr.incentive.manage': ['all'],
  // HR3 incentives.
  'hr.incentive.read': ['own', 'all'],
  'hr.export': ['all'],
  'knowledge.vault.read.staff': ['all'],
  'knowledge.vault.read.management': ['all'],
  'knowledge.vault.read.exec': ['all'],
  'knowledge.vault.write': ['all'],
  'knowledge.playbook.draft': ['all'],
  'knowledge.playbook.approve': ['all'],
  'messaging.send': ['own', 'team', 'entity', 'all'],
  'messaging.templates.write': ['all'],
  'knowledge.ask': ['team', 'entity', 'all'],
  'agents.note.write': ['entity'],
  // AG3: the Chief of Staff's briefing, one company at a time.
  'agents.briefing.write': ['entity'],
  'agents.inbox.act': ['own', 'team', 'entity', 'all'],
  'agents.autonomy.write': ['all'],
  'agents.killswitch': ['all'],
  // AU1: the sign-off, for every company, as the other agent controls.
  'agents.promotion.signoff': ['all'],
  'voice.use': ['all'],
  // RP1a: the report library.
  'reports.read': ['team', 'entity', 'all'],
  'reports.export': ['team', 'entity', 'all'],
  'audit.read': ['entity', 'all'],
  'imports.write': ['entity', 'all'],
  'profile.write': ['own'],
  // HP1 help feedback.
  'help.feedback.read': ['entity', 'all'],
  'admin.users.write': ['all'],
  'admin.roles.write': ['all'],
  'admin.entities.write': ['all'],
  'admin.integrations.write': ['all'],
  'admin.flags.write': ['all'],
  'integrations.dlq.replay': ['all'],
  // Held only by the platform's workers, for every company; the role editor never offers them.
  'files.process': ['all'],
  'imports.process': ['all'],
  'crm.score.refresh': ['all'],
  'crm.duplicates.scan': ['all'],
  'sales.quote.expire': ['all'],
  'knowledge.index': ['all'],
  'notifications.send': ['all'],
  'crm.handover.run': ['all'],
  'crm.retention.run': ['all'],
  'platform.jobs.check': ['all'],
  'knowledge.playbook.check': ['all'],
  'crm.dnd.record': ['all'],
  'webhooks.process': ['all'],
  'messaging.process': ['all'],
  'crm.ingest.run': ['all'],
  'calls.process': ['all'],
  'sales.quote.accept.remote': ['all'],
  'voice.session.record': ['all'],
  // W2 media retention.
  'messaging.media.expire': ['all'],
  // TC2: held for every company, as the workers' are; a connector's principal names only the
  // companies mapped to it, and its definers check the mapping.
  'tally.connector.sync': ['all'],
  // U2 reorder drafts.
  'procurement.reorder.draft': ['all'],
  // U2 the purchase order's PDF and its mail.
  'procurement.po.print': ['all'],
  // H2 reservations.
  'inventory.reservations.process': ['all'],
  // D2 the e-way bill watch.
  'inventory.eway.watch': ['all'],
  // J1 projects.
  'projects.draft': ['all'],
  // FN1 payment milestones.
  'finance.milestones.process': ['all'],
  // DP1 privacy rights.
  'privacy.read': ['entity', 'all'],
  'privacy.write': ['all'],
  'privacy.export.build': ['all'],
  // J7 document collection on WhatsApp.
  'documents.classify': ['all'],
  // J9: the Concierge's visit tool, for the one chat its run is bound to.
  'projects.visit.propose': ['own'],
  // J9 visit reminders.
  'projects.reminders.process': ['all'],
  // TC3 reconciliation.
  'finance.recon.match': ['all'],
  // AU1 the nightly demotion check.
  'agents.autonomy.demote': ['all'],
  // FN3 collections.
  'finance.reminders.process': ['all'],
  // HR3 incentives.
  'hr.incentives.process': ['all'],
  // Approved leave on the visit schedule.
  'projects.unavailability.process': ['all'],
  // The sign-in of a person who left.
  'hr.signins.close': ['all'],
};

export function permissionModule(key: PermissionKey): string {
  return key.split('.')[0] ?? key;
}

/** Scopes implied by a grant: `all` implies `entity`, `team` and `own`. */
export function impliedScopes(scope: Scope): Scope[] {
  return SCOPES.slice(0, SCOPES.indexOf(scope) + 1);
}

/**
 * Serialises grants for the `app.permissions` transaction setting read by `app.has_perm()`:
 * `key:scope` pairs, comma separated, with implied scopes expanded so a policy that checks
 * `finance.cost.read:entity` also passes for a holder of `finance.cost.read:all`.
 */
export function serializeGrants(grants: readonly PermissionGrant[]): string {
  const pairs = new Set<string>();
  for (const grant of grants) {
    for (const scope of impliedScopes(grant.scope)) pairs.add(`${grant.key}:${scope}`);
  }
  return [...pairs].sort().join(',');
}

/** True when the grants satisfy `key` at `scope` or wider. */
export function hasGrant(
  grants: readonly PermissionGrant[],
  key: PermissionKey,
  scope: Scope,
): boolean {
  return grants.some((g) => g.key === key && impliedScopes(g.scope).includes(scope));
}
