import type { PermissionGrant } from './permissions';
import type { SystemRoleKey } from './roles';

/** The seeded principal row of the event workers (`principals.kind = system`). */
export const SYSTEM_WORKERS_PRINCIPAL_ID = '01990000-0000-7000-8000-000000000501';

/**
 * What each system role holds (docs/07-security.md §3.3): only what its jobs need, and never a cost,
 * admin, audit, integrations or sensitive-document permission (the agent refusal sweep checks it).
 * The seed writes these rows and the workers build their principal from the same list, so the two
 * cannot differ. The delivery check's handler writes nothing to the database; the file checks
 * (`files.file.uploaded`) move a file through them with `files.file.*`, which need `files.process`
 * and nothing else; the import worker stops a job whose last try failed with `imports.job.fail`,
 * which needs `imports.process`. Each slice that gives the workers a command adds its grant here and in
 * SECURITY §3.3.
 *
 * The workers hold no `crm.*` permission a person may hold: they follow an agent's customer
 * reading rules (ADR 0020), and the rules of C2 that test agents only rely on it.
 */
export const SYSTEM_MATRIX: Record<SystemRoleKey, readonly PermissionGrant[]> = {
  'system:workers': [
    { key: 'files.process', scope: 'all' },
    { key: 'imports.process', scope: 'all' },
    // The nightly rescoring (`crm.lead.score_refresh`): it reads each open lead's scoring facts and
    // writes its score through two definers, nothing more.
    { key: 'crm.score.refresh', scope: 'all' },
    // The nightly duplicate search (`crm.duplicate.scan`): it reads the matching facts of one
    // company's customers and records candidates through two definers, nothing more.
    { key: 'crm.duplicates.scan', scope: 'all' },
    // The daily quote expiry (`sales.quote.expire`): it reads the company's lapsed quotes and
    // marks them expired through two definers, nothing more.
    { key: 'sales.quote.expire', scope: 'all' },
    // The Knowledge Vault's index job (`knowledge.file.record_index`): it reads a vault file's
    // facts and records its chunks through definers, and never reads a vault file by sensitivity.
    { key: 'knowledge.index', scope: 'all' },
    // The notify worker and its scan (`notifications.event.notify`, `notifications.due.scan`,
    // `notifications.push.record`): it finds who a notice is for and writes it through definers,
    // nothing more.
    { key: 'notifications.send', scope: 'all' },
    // The handover of a qualified lead (`crm.opportunity.hand_over`): it reads the lead's facts and
    // the people who could take it and gives it over through definers, nothing more. Unlike the
    // others it moves the customer relationship too (ADR 0020, the owner's decision of 09-10-2026).
    { key: 'crm.handover.run', scope: 'all' },
    // The nightly anonymisation of unqualified leads idle for the retention period
    // (`crm.lead.anonymise`): it finds and anonymises them through one definer, nothing more.
    { key: 'crm.retention.run', scope: 'all' },
    // The check of the database's scheduled jobs (`jobs-check`): it reads each job's last run and
    // error through one definer, and nothing of any company.
    { key: 'platform.jobs.check', scope: 'all' },
    // The Playbook's conflict check (`knowledge.playbook.record_check`): it reads a draft and the
    // approved directives near it and records the labelled pairs through three definers, and
    // reads no directive by audience.
    { key: 'knowledge.playbook.check', scope: 'all' },
    // The DND record of a customer's phone (`crm.phone.dnd_record`), taken when a dial's check is
    // stale: it writes what the register answered through one definer, nothing more.
    { key: 'crm.dnd.record', scope: 'all' },
    // The webhook worker and its sweep: it claims, marks and purges `webhook_inbox` rows through
    // definers, and reads no row of any company (docs/03-roadmap-appendix/phase2.md §5.1).
    { key: 'webhooks.process', scope: 'all' },
    // The WhatsApp handler and the messaging worker: they record inbound messages, statuses and
    // template states, open and match threads, record an opt-out or a hand-off, and queue, take
    // and record the platform's sends through definers, and read no thread by a customer grant
    // (docs/03-roadmap-appendix/phase2.md §6.1).
    { key: 'messaging.process', scope: 'all' },
    // A lead from Lead Ads, a Google lead form, a website or WhatsApp (`crm.lead.ingest`): it makes
    // or attaches the lead, with its customer, attribution, consent and owner, through definers,
    // and reads no lead or customer by a person's rule (docs/03-roadmap-appendix/phase2.md §6.2).
    { key: 'crm.ingest.run', scope: 'all' },
    // A provider call's status, its recording's copy and removal (`calls.provider_call.record`,
    // `calls.recording.attach`, `calls.recording.delete`): it writes `provider_calls` and the
    // recording's file through definers, and reads no customer row.
    { key: 'calls.process', scope: 'all' },
    // A quote accepted from a verified WhatsApp reply or code (`sales.quote.accept.remote`): it
    // reads the quote's facts and accepts it into its draft order through two definers, nothing
    // more (docs/03-roadmap-appendix/phase2.md §7.1).
    { key: 'sales.quote.accept.remote', scope: 'all' },
    // A voice session's end, minutes, spend and turn timings from LiveKit's events
    // (`voice.session.record`): it writes them through one definer, and reads no session by a
    // person's rule.
    { key: 'voice.session.record', scope: 'all' },
    // W2: WhatsApp files past the retention period and keys no file names
    // (`messaging.media.expire`): it reads what is due, records what it removed and asks which
    // stored keys still belong to a file through definers, and reads no message by a person's rule.
    { key: 'messaging.media.expire', scope: 'all' },
    // U2: the reorder job (`procurement.reorder.draft`): it compares each reorder rule with free
    // stock and open purchase orders and drafts purchase orders with no rate through two definers,
    // and reads no rate, cost or stock row by a person's rule.
    { key: 'procurement.reorder.draft', scope: 'all' },
    // U2: the purchase order's PDF and its mail (`procurement.po.print`): the render worker reads
    // one approved order with its rates for the vendor's copy through one definer, and the
    // vendor's person and the sender's address of an order sent by email through another; it
    // reads no order, rate or vendor by a person's rule.
    { key: 'procurement.po.print', scope: 'all' },
    // H2: the backorder fill as stock arrives and the daily reservation scan
    // (`inventory.reservation.fill`, `inventory.reservation.scan`): it reserves for backorders,
    // lapses reservations past their hold and finds those due a reminder through definers, and
    // reads no stock, order or reservation by a person's rule.
    { key: 'inventory.reservations.process', scope: 'all' },
    // D2: the hourly e-way bill watch (`inventory.eway.watch`): it finds the dispatches in transit
    // whose e-way bill lapses within the warning hours or has lapsed through one definer, and reads
    // no dispatch, order or stock by a person's rule.
    { key: 'inventory.eway.watch', scope: 'all' },
    // J1: a project drafted from a confirmed order of an install segment with a site
    // (`projects.project.draft`): it reads the order's facts and makes the project with its copied
    // checklist through two definers, and reads no order or customer by a person's rule.
    { key: 'projects.draft', scope: 'all' },
    // FN1: an order's payment milestones planned from its company's terms on confirmation
    // (`finance.milestone.plan_confirmed`): it reads the order's facts and records the milestones
    // through two definers, and reads no order, customer or price by a person's rule.
    { key: 'finance.milestones.process', scope: 'all' },
    // DP1: the export of a person's records for their access request (`privacy.export.record`):
    // it reads them through one definer, only for a request an Executive asked an export of, and
    // records the file on the request through another; it reads no customer by a person's rule.
    { key: 'privacy.export.build', scope: 'all' },
    // J7: a customer's WhatsApp file on a chat with an open document request
    // (`documents.intake.receive`, `.scan`, `.mask`, `.classify`): it takes the file in, keeps its
    // masked copy as the customer's document, and files it or queues it for a person through
    // definers, and reads no document, project or chat by a person's rule.
    { key: 'documents.classify', scope: 'all' },
    // J9: the visit reminder the day before (`projects.visit.remind`): it finds the confirmed
    // visits starting the next day in India through one definer and queues the company's template
    // through the milestones' own (`messaging.process`), and reads no visit or customer by a
    // person's rule.
    { key: 'projects.reminders.process', scope: 'all' },
    // TC3: Tally vouchers reconciled (`finance.recon.match`): it reads the waiting vouchers and the
    // orders they may belong to, links, applies and undoes through definers, and reads no voucher,
    // order or customer by a person's rule.
    { key: 'finance.recon.match', scope: 'all' },
    // AU1: the nightly demotion check (`agents.autonomy.demote_check`): it reads each Automatic
    // action type's last seven days and demotes one under the rule through one definer, and reads
    // no agent action, run or setting by a person's rule.
    { key: 'agents.autonomy.demote', scope: 'all' },
    // FN3: the daily payment reminders (`finance.reminder.send`): it reads the company's due
    // milestones and queues each reminder on the customer's chat through three definers, and reads
    // no order or customer by a person's rule. A loan-gated milestone's loan is read through
    // app.order_loan_gate() with finance.milestones.process above.
    { key: 'finance.reminders.process', scope: 'all' },
    // HR3: each month's incentives at its close and each accrual's movement as its confirming
    // event arrives (`hr.incentive.close`, `.release`, `.withdraw`, `.cancel_order`,
    // `.copy_partner`): it reads R1's figures, the people and their monthly targets, an order's
    // payment and a partner's commission and writes the ledger through definers, and reads no
    // target, order, commission or statement by a person's rule.
    { key: 'hr.incentives.process', scope: 'all' },
    // Approved leave on the visit schedule (`projects.unavailability.record_leave`): it writes the
    // time away of one approved leave through one definer, which reads the person and the days from
    // the request, and reads no leave, employee or schedule by a person's rule.
    { key: 'projects.unavailability.process', scope: 'all' },
    // The sign-in of a person who left, closed the day after their last day where the setting says
    // so (`hr.sign_in.close_left`): one definer finds the people from the staff lists itself, never
    // closes the last Executive's, and takes no person's name from the caller.
    { key: 'hr.sign_ins.close', scope: 'all' },
  ],
  // TC2: a Tally connector reads its cursor and writes its vouchers, ledgers, snapshots and
  // heartbeats through definers, for the companies mapped to it only (the principal's companies);
  // it reads no table.
  'system:tally_connector': [{ key: 'tally.connector.sync', scope: 'all' }],
};
