import { PERMISSION_KEYS, permissionModule, type PermissionKey } from '@shakti/contracts';

/** Internal descriptions for Admin › Roles. These are read by Executives, so they stay plain. */
const DESCRIPTIONS: Record<PermissionKey, string> = {
  'crm.lead.read': 'See leads',
  'crm.lead.write': 'Add and update leads',
  'crm.lead.assign': 'Assign leads to callers',
  'crm.lead.merge': 'Merge duplicate leads',
  'crm.account.read': 'See customers',
  'crm.account.write': 'Add and update customers',
  'crm.config.write': 'Set up pipelines, call outcomes and lead scoring',
  'crm.sources.write': 'Connect lead forms and websites, and manage their keys',
  'calls.dial': 'Make calls from the app',
  'calls.log': 'Log calls and their outcomes',
  'calls.recording.listen': 'Listen to call recordings',
  'sales.quote.create': 'Create quotes',
  'sales.quote.send': 'Send quotes to customers',
  'sales.order.create': 'Create sales orders',
  'sales.order.confirm': 'Confirm sales orders',
  'sales.order.cancel': 'Cancel sales orders',
  'sales.credit.release': 'Release a dealer credit hold',
  'sales.credit.write': 'Enter dealer credit limits and outstanding',
  'sales.targets.write': 'Set the call, qualified, order and kW targets of callers and teams',
  'pricing.read': 'See price lists',
  'pricing.write': 'Change price lists',
  'catalogue.write': 'Maintain the item list',
  'tax.rates.write': 'Maintain GST rates',
  'inventory.stock.read': 'See stock',
  'inventory.stock.move': 'Move stock',
  'inventory.stock.adjust': 'Adjust stock with a reason',
  'inventory.count.record': 'Count stock',
  'inventory.dispatch.write': 'Create and update dispatches',
  'inventory.dispatch.arrive': 'Record the arrival of material at the site of a job',
  'inventory.eway.write': 'Enter e-way bill details',
  'inventory.warranty.write': 'Handle warranty claims',
  'inventory.warranty.raise': 'Raise a warranty claim for goods delivered on orders they sold',
  'procurement.po.write': 'Create purchase orders',
  'procurement.grn.write': 'Record goods received',
  'procurement.rate.read': 'See supplier rates',
  // U2 purchase orders.
  'procurement.po.approve': 'Approve purchase orders',
  'projects.read': 'See projects',
  'projects.sold.read': 'See how the projects of orders they sold stand',
  'projects.write': 'Update projects',
  'projects.gate.approve': 'Approve subsidy and project gates',
  'projects.qc.signoff': 'Sign off quality checks',
  'projects.cost.write': 'Add and reverse project costs',
  'projects.schedule.write': 'Schedule engineer visits',
  // F1 (phase4 §4).
  'field.device.revoke': "Sign a person's phone out of the field app",
  'documents.read': 'See documents',
  'documents.write': 'Add documents',
  'documents.sensitive.read': 'See identity documents',
  // FN1 proformas and payment milestones.
  'finance.read': 'See proformas, payments due and payments',
  'finance.proforma.write': 'Create proformas',
  'finance.payment.write': 'Record payments',
  'finance.recon.write': 'Reconcile with Tally',
  'finance.cost.read': 'See costs and margins',
  'finance.expense.submit': 'Submit their own expense claims',
  'finance.expense.approve': 'Approve expense claims',
  'finance.expense.verify': 'Give the final Accounts approval of expense claims',
  'hr.employee.write': 'Maintain employee records',
  'hr.attendance.manage': 'Manage attendance',
  // HR2 attendance review.
  'hr.attendance.read': 'See the attendance of their team or company',
  // F4 attendance and expense capture.
  'hr.attendance.record': 'Check in and out for themselves',
  'hr.leave.approve': 'Approve leave',
  // HR1 people and leave.
  'hr.leave.request': 'Ask for their own leave',
  'hr.incentive.manage': 'Manage incentives',
  // HR3 incentives.
  'hr.incentive.read': 'See incentive statements',
  'hr.export': 'Export salary and incentive sheets',
  'knowledge.vault.read.staff': 'Search staff knowledge',
  'knowledge.vault.read.management': 'Search management knowledge',
  'knowledge.vault.read.exec': 'Search executive knowledge',
  'knowledge.vault.write': 'Add and archive Knowledge Vault files',
  'knowledge.playbook.draft': 'Draft and edit Playbook directives',
  'knowledge.playbook.approve': 'Approve Playbook directives',
  'messaging.send': 'Send WhatsApp messages to customers',
  'messaging.templates.write': 'Keep the list of WhatsApp message templates',
  'knowledge.ask': 'Ask the Business',
  'agents.note.write': 'Write call briefs and call summaries',
  // AG3: the Chief of Staff's own (AGENT_MATRIX), no person's role.
  'agents.briefing.write': 'Write the morning briefing',
  'agents.inbox.act': 'Act on Agent Inbox items',
  'agents.autonomy.write': 'Change agent autonomy',
  'agents.killswitch': 'Pause agents',
  'voice.use': 'Talk to Shakti',
  // RP1a: the report library.
  'reports.read': 'See reports',
  'reports.export': 'Export reports',
  'audit.read': 'See the audit trail',
  'imports.write': 'Import leads, customers and items from files',
  'profile.write': 'Change their own screen settings, such as light or dark',
  // HP1 help feedback.
  'help.feedback.read': 'Read the feedback people send from the help panel',
  'admin.users.write': 'Manage users',
  'admin.roles.write': 'Manage roles',
  'admin.entities.write': 'Manage entities',
  'admin.integrations.write': 'Manage integrations',
  'admin.flags.write': 'Manage feature flags',
  'integrations.dlq.replay': 'Send failed messages to other systems again',
  'files.process': 'Check uploaded files before anyone can use them',
  'imports.process': 'Stop an import that could not finish',
  'crm.score.refresh': 'Bring lead scores up to date each night',
  'crm.duplicates.scan': 'Look for duplicate customers and leads each night',
  'sales.quote.expire': 'Mark quotes past their validity as expired each day',
  'knowledge.index': 'Read Knowledge Vault files so they can be searched',
  'notifications.send': 'Send notices to the people who act on them',
  'crm.handover.run': 'Give a qualified lead to a Lead Converter',
  'crm.retention.run': 'Remove the personal details of old leads that never went ahead',
  'platform.jobs.check': 'Check that the scheduled upkeep tasks ran',
  'knowledge.playbook.check': 'Check new Playbook guidance against the approved guidance',
  'crm.dnd.record': 'Record whether a customer number is on the do-not-disturb list',
  'webhooks.process': 'Handle the messages other systems send in',
  'messaging.process': 'Receive and send WhatsApp messages for the companies',
  'crm.ingest.run': 'Add leads that arrive from ads, lead forms, websites and WhatsApp',
  'calls.process': 'Record how a placed call went and keep its recording',
  'sales.quote.accept.remote': 'Accept a quote the customer accepted on WhatsApp',
  'voice.session.record': 'Record how long a Talk to Shakti session lasted and what it cost',
  // W2 media retention.
  'messaging.media.expire': 'Remove WhatsApp photos and files after the time they are kept',
  // TC2 Tally connector.
  'tally.connector.sync': 'Send records from Tally',
  // U2 reorder drafts.
  'procurement.reorder.draft': 'Draft purchase orders when stock falls below its reorder level',
  'procurement.po.print': 'Print a purchase order for its vendor and email it',
  // H2 reservations.
  'inventory.reservations.process':
    'Set stock aside for waiting orders as it arrives, and end holds that have run out',
  // D2 the e-way bill watch.
  'inventory.eway.watch': 'Warn when the e-way bill of a dispatch on the road is about to lapse',
  // J1 projects.
  'projects.draft': 'Start a project when an order that needs installing is confirmed',
  // FN1 payment milestones.
  'finance.milestones.process': 'Plan the payments of a confirmed order',
  // DP1 privacy rights.
  'privacy.read': "See people's privacy cases and the privacy incidents",
  'privacy.write':
    "Answer people's privacy cases, erase their records, and record privacy incidents",
  'privacy.export.build': "Prepare the copy of a person's records they asked to see",
  // J7 document collection on WhatsApp.
  'documents.classify': 'File a document a customer sends on WhatsApp, or keep it for a person',
  // J9 visit booking.
  'projects.visit.propose': 'Offer a customer times for a site visit on WhatsApp',
  'projects.reminders.process': 'Remind customers of their site visit the day before',
  // TC3 reconciliation.
  'finance.recon.match': 'Match records from Tally to their orders',
  // AU1 (docs/03-roadmap-appendix/phase6.md §5).
  'agents.promotion.signoff': 'Let an agent act on its own',
  'agents.autonomy.demote': 'Return agents to approval when their record slips',
  // FN3 collections.
  'finance.reminders.process': 'Remind customers on WhatsApp of payments due',
  // HR3 incentives.
  'hr.incentives.process':
    'Work out incentives when a month closes and release them when confirmed',
  // Approved leave on the visit schedule.
  'projects.unavailability.process': 'Show approved leave as time away on the visit schedule',
  // The sign-in of a person who left.
  'hr.signins.close': 'Close the sign-in of a person who has left',
};

export const PERMISSION_SEED = PERMISSION_KEYS.map((key) => ({
  key,
  module: permissionModule(key),
  description: DESCRIPTIONS[key],
}));
