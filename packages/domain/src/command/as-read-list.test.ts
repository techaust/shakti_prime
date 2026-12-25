import type { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { commands } from './registry';

/*
 * What a person read is what happens (AGENTS.md §5, "What the page showed"): every command of the
 * registry stands on one of these four lists, so that a new one is decided on and not forgotten.
 */
const HOW = `
Every command stands once on a list of packages/domain/src/command/as-read-list.test.ts. Yours is:
- ASKS, when its press sends what its page showed (\`seen\`) and the command holds it to that with
  assertAsRead(). A form or a question about a record that others change belongs here.
- SAFE, under its one reason, when nothing a colleague does meanwhile can change what the press does.
- NOBODY, under its one reason, when no person starts it.
- WAITS, only while its screen is still being built on another branch: the command, its screen and
  the branch that moves it to ASKS.
Not sure? Ask: a colleague changes the record between the page and the press. Does the person get
what they read? If not, it is ASKS. The recipe is in AGENTS.md §5, "What the page showed".`;

/** Its press sends what the page showed, as `seen` or under an older name (`seenUpdatedAt`). */
const ASKS = `
    projects.slot.propose projects.visit.book admin.role.permissions.set procurement.po.approve
    projects.project.complete projects.project.cancel projects.subsidy.credit
    projects.subsidy.cancel hr.leave.withdraw privacy.request.erase`;

/**
 * Not yet: the screen does not send what it showed, and `seen` is still optional or not there. The
 * branch named builds that screen; it sends `seen`, makes it required and moves the line to ASKS.
 */
const WAITS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'feat/vs-prices': {
    'pricing.list.approve': 'A price list: Approve',
    'pricing.list.archive': 'A price list: Set aside',
    'pricing.price.set': 'A price list: a price typed',
    'sales.dealer_terms.set': 'Dealer credit: Credit terms',
    'catalogue.kit.update': 'A kit: Edit',
    'catalogue.item.update': 'An item: Edit',
    'catalogue.pump_curve.set': 'A pump: its curve',
  },
  'feat/vs-sales': {
    'sales.credit.release': 'A sales order: Release the hold',
    'sales.order.cancel': 'A sales order: Cancel',
    'sales.quote.accept': 'A quote: Accept',
    'sales.quote.withdraw': 'A quote: Withdraw',
    'sales.quote.send': 'A quote: Send',
    'crm.loan.reject': "An order's loan: Turned down",
    'crm.account.tier.set': 'A customer: Price tier',
  },
  'feat/vs-buying': {
    'procurement.po.update': 'A purchase order: Edit',
    'procurement.po.cancel': 'A purchase order: Cancel',
    'procurement.vendor.contact.set': 'A vendor: People',
    'procurement.vendor.update': 'A vendor: Edit',
    'procurement.item_vendor.set': "An item's vendors",
    'procurement.grn.post': 'A purchase order: Receive goods',
    'procurement.reorder_rule.set': 'An item: Reorder level',
    'imports.job.commit': 'An import: Add the rows',
    'imports.job.map': 'An import: Match the columns',
  },
  'feat/vs-stock': {
    'inventory.count.post': "A stock count's review: Post",
    'inventory.count.cancel': 'A stock count: Cancel',
    'inventory.count.record': 'A stock count: Save a count',
    'inventory.dispatch.ready': 'A dispatch: Ready to go',
    'inventory.dispatch.cancel': 'A dispatch: Cancel',
    'inventory.stock.adjust': "An item's stock: Adjust",
    'inventory.hub.update': 'A hub: Edit',
    'inventory.bin.update': 'A bin: Edit',
  },
  'feat/vs-returns': {
    'inventory.return.update': 'A return: Edit',
    'inventory.return.receive': 'A return: Receive',
    'inventory.return.send': 'A return: Send to the vendor',
    'inventory.surplus.unhold': 'Leftovers: Free the hold',
  },
  'feat/vs-money': {
    'finance.expense.reimburse': 'Expense claims: Pay the month',
    'finance.recon.link': 'Reconciliation: Match',
    'finance.milestone.waive': 'A payment: Waive',
    'finance.milestone.plan': 'An order: Plan the payments',
    'finance.terms.publish': 'Payment terms: Publish',
    'finance.stock_valuation.record': 'Stock value: Record',
  },
  'fix/fu-field-server': {
    'finance.expense.claim.update': "One's own claim: Edit",
  },
  'feat/vs-settings-people': {
    'hr.employee.update': 'An employee: Edit',
    'hr.shift.set': 'Settings, people: Shifts',
    'hr.leave_type.set': 'Settings, people: Leave types',
    'hr.attendance.site.set': 'Settings, people: Places of work',
    'hr.holiday.set': 'Settings, people: Holidays',
    'hr.incentive.rule.publish': 'Settings, people: Incentive rules',
    'hr.incentive.rule.archive': 'Settings, people: Incentive rules',
  },
  'feat/vs-people-hr': {
    'hr.incentive.confirm_month': 'Incentives: Confirm the month',
    'hr.salary_sheet.issue': 'Salary sheet: Issue',
  },
  'feat/vs-settings': {
    'org.entity.update': 'A company: Bank account',
    'org.channel.set': 'A company: Phone numbers and mail',
    'crm.caller_profile.set': 'A caller: Limit, languages and lines of business',
    'messaging.template.register': "WhatsApp: A message's wording",
    'messaging.milestone.set': 'WhatsApp: Messages sent by themselves',
    'tax.rate.set': 'Tax rates: Set',
    'tax.composite.set': 'Tax rates: Supplies taxed in parts',
    'tax.rate.take_back': 'Tax rates: Take back, and what goes on in its place',
    'tax.composite.take_back': 'Tax rates: Take back a split, and what goes on in its place',
    'admin.user.invite': 'People: Invite a person',
    'admin.user.two_factor.reset': 'A person: Reset the authenticator app',
    'admin.user.suspend': 'A person: Suspend, but beside whoever left, which sends it',
  },
  'fix/fu-two-tabs': {
    'admin.user.role.set': 'A team member: Roles',
  },
  'feat/vs-settings-work': {
    'crm.score_rule.set': 'Settings, work: Lead scores',
    'crm.disposition.set': 'Settings, work: Call outcomes',
    'crm.stage.reorder': 'Settings, work: Stages',
    'crm.stage.update': 'Settings, work: Stages',
    'crm.source.set': 'Settings, work: Lead sources',
    'crm.referral_partner.set': 'Settings, work: A referral partner',
    'crm.commission_rule.set': 'Settings, work: Commission',
    'documents.requirement.set': 'Settings, work: Papers asked for',
    'projects.template.publish': 'Settings, work: Project steps',
    'projects.checklist.publish': 'Settings, work: Quality checks',
  },
  'feat/vs-settings-systems': {
    'agents.config.set': 'Settings, systems: An assistant',
    'tally.connector.rotate': "Settings, systems: Tally's key",
    'privacy.contact.set': 'Settings, systems: The privacy contact',
  },
  'feat/vs-customers': {
    'crm.account.update': 'A customer: Edit',
    'crm.contact.update': "A customer's person: Edit",
    'crm.site.upsert': "A customer's site: Edit",
  },
  'feat/vs-leads': {
    'crm.opportunity.assign': 'A lead: Give to',
    'crm.opportunity.stage.move': 'A lead: Move to a stage',
    'messaging.message.send': 'A chat: Send',
    'calls.call.dial': 'A lead: Call',
  },
  'feat/vs-projects': {
    'projects.project.assign': 'A project: Its people',
    'projects.subsidy.application.update': 'A subsidy: Numbers and dates',
    'projects.subsidy.gate.approve': 'A subsidy: Approve the papers',
    'documents.request.create': "A customer's papers: Ask for",
  },
  'feat/vs-visits': {
    'projects.slot.confirm': 'The schedule: Confirm a visit',
    'projects.slot.move': 'The schedule: Move a visit',
    'projects.slot.cancel': 'The schedule: Cancel a visit',
    'projects.crew.save': 'The schedule: A crew',
  },
  'feat/vs-assistants': {
    'knowledge.playbook.approve': 'A playbook rule: Approve',
    'knowledge.playbook.edit': 'A playbook rule: Edit',
    'knowledge.playbook.retire': 'A playbook rule: Retire',
    'knowledge.transcript.correct': "A recording's text: Correct",
  },
  'feat/vs-shell': {
    'notifications.notice.read_all': 'Notices: Mark all as read',
  },
};

/**
 * Of ASKS and WAITS, the commands that also run with no page behind them: these leave `seen` out for
 * good, so it stays optional there. On every other command of ASKS it is required.
 */
const ALSO_WITHOUT_A_PAGE: Readonly<Record<string, string>> = {
  "an assistant's draft, which runs as the person who approves it in the Automation Inbox": `
    crm.opportunity.assign documents.request.create projects.slot.propose messaging.message.send`,
  'another command, which runs it within its own change': `
    projects.slot.confirm crm.opportunity.stage.move knowledge.playbook.retire`,
  'an import, and its undo: the file is what was read': `
    catalogue.item.update procurement.vendor.update procurement.vendor.contact.set`,
  'the field app, which holds a record made offline to its own stamp when it sends it': `
    crm.site.upsert finance.expense.claim.update`,
};

/** Nothing a colleague does meanwhile changes what the press does, for the reason given. */
const SAFE: Readonly<Record<string, string>> = {
  'it adds something of its own': `
    crm.ingest_key.create crm.lead.create crm.stage.create crm.referral_partner.create
    crm.sizing.record crm.task.create crm.tag.create crm.note.add calls.call.log
    voice.session.start pricing.list.create catalogue.item.create inventory.hub.create
    inventory.bin.create inventory.count.start inventory.warranty.raise inventory.return.create
    inventory.surplus.log inventory.report.export catalogue.kit.create admin.team.create
    profile.view.save imports.job.create files.upload.begin files.upload.complete
    files.file.recheck print.proof.request sales.quote.create sales.quote.requote
    sales.order.create sales.dealer_outstanding.record agents.brief.request
    calls.transcript.retry knowledge.file.add knowledge.file.reindex knowledge.playbook.draft
    knowledge.playbook.draft_from_file crm.enquiry.take procurement.vendor.create
    procurement.quote.record documents.document.file tally.connector.register
    tally.company.read_again procurement.po.create hr.employee.create hr.leave.request
    hr.leave.adjust finance.ageing.export projects.project.create crm.loan.create
    crm.lender.create projects.cost.add hr.attendance.check_in finance.expense.claim.create
    hr.regularisation.request finance.expense.reimbursement.export
    projects.unavailability.record help.feedback.submit help.guide.request privacy.request.log
    privacy.incident.record privacy.incident.note projects.subsidy.open
    projects.subsidy.pack.prepare reports.report.export projects.handover.kit.prepare
    projects.cmc.renew imports.job.preview`,
  'its input names the whole of what it does': `
    org.channel.archive org.channel.restore crm.lead.qualification.set crm.source.archive
    crm.ingest_key.revoke crm.caller_profile.set_presence crm.caller_profile.set_dial_phone
    crm.lead.reassign_all crm.pipeline.update crm.duplicate.dismiss crm.customer.merge
    crm.customer.unmerge crm.lead.merge crm.tag.archive crm.lead.tag crm.lead.untag
    crm.consent.record crm.consent.withdraw calls.recording.play messaging.voice_note.play
    voice.stop.set inventory.hub.archive inventory.bin.archive inventory.stock.transfer
    inventory.stock.reverse inventory.serial.dcr_certificate.set inventory.label.print
    inventory.label.reprint catalogue.item.archive catalogue.kit.archive admin.team.rename
    admin.team.archive admin.user.reactivate admin.session.revoke privacy.request.item.choose
    admin.user.lock.clear profile.theme.set profile.contrast.set profile.session.end
    profile.phone.sign_out profile.view.delete sales.target.set agents.killswitch.set
    knowledge.file.archive knowledge.file.view knowledge.ask.delete notifications.notice.read
    notifications.preferences.set notifications.push.subscribe notifications.push.unsubscribe
    procurement.vendor.archive documents.document.unfile documents.document.view
    documents.trial.set documents.intake.view tally.connector.map tally.connector.unmap
    tally.connector.retire_key tally.connector.revoke tally.release.publish
    procurement.po.pdf.request procurement.reorder_rule.remove hr.employee.deactivate
    finance.recon.unlink finance.stock_valuation.revise admin.flag.set field.device.revoke
    crm.loan.gates.waive crm.lender.update projects.qc.submit hr.attendance.review
    projects.unavailability.remove projects.survey.save projects.survey.photo.add
    projects.survey.photo.remove projects.sla.dismiss hr.salary_sheet.download
    agents.promotion.signoff`,
  'the state machine refuses the record that moved on, in words that say so': `
    messaging.thread.hand_off messaging.thread.return_to_assistant crm.opportunity.nurture
    crm.opportunity.reopen crm.opportunity.win crm.opportunity.lose crm.stage.archive
    crm.task.complete crm.task.reschedule crm.task.cancel voice.command.confirm
    voice.command.discard inventory.count.recount inventory.count.submit
    inventory.warranty.identify_serial inventory.warranty.reject inventory.warranty.replace
    inventory.warranty.rma_raise inventory.warranty.settle inventory.reservation.extend
    inventory.reservation.release inventory.reservation.move inventory.dispatch.create
    inventory.dispatch.pick inventory.dispatch.eway_record inventory.dispatch.depart
    inventory.dispatch.deliver inventory.return.dispose inventory.return.cancel
    inventory.surplus.reuse inventory.surplus.scrap integrations.dlq.replay
    webhooks.event.replay sales.order.confirm agents.inbox.approve agents.inbox.edit
    agents.inbox.reject agents.inbox.dismiss knowledge.playbook.resolve_conflict
    agents.inbox.complete procurement.quote.withdraw documents.intake.file
    documents.intake.reject tally.snapshot.confirm procurement.po.close procurement.grn.reverse
    hr.leave.approve hr.leave.reject hr.leave.cancel finance.proforma.issue
    finance.proforma.cancel projects.milestone.complete projects.project.hold
    projects.project.resume crm.loan.sanction crm.loan.disburse projects.qc.signoff
    projects.qc.reject projects.cost.reverse finance.expense.claim.submit
    hr.regularisation.approve hr.regularisation.reject hr.regularisation.cancel
    finance.expense.claim.manager_approve finance.expense.claim.accounts_approve
    finance.expense.claim.reject projects.slot.done privacy.request.start privacy.request.answer
    privacy.request.refuse privacy.request.export privacy.incident.notify privacy.incident.close
    projects.subsidy.load.enhance projects.subsidy.survey.complete
    projects.subsidy.load.sanction projects.subsidy.agreement.sign
    projects.subsidy.material.deliver projects.subsidy.installation.complete
    projects.subsidy.qc.signoff projects.subsidy.gate.submit projects.subsidy.gate.resubmit
    projects.subsidy.gate.reject projects.survey.submit projects.handover.sign
    inventory.dispatch.arrive hr.incentive.cancel procurement.po.send imports.job.rollback
    hr.employee.reinstate hr.employee.leaving.cancel`,
};

/** Started by no person: these leave `seen` out for good, for the reason given. */
const NOBODY: Readonly<Record<string, string>> = {
  'runs inside another command, or when a person approves what an assistant drafted; that press is held to what it showed': `
    catalogue.item.restore crm.enquiry.route projects.subsidy.registration.approve
    projects.subsidy.feasibility.approve projects.subsidy.net_meter.install agents.reversal.note
    messaging.reply.send messaging.template.request hr.salary_sheet.file.record
    crm.phone.dnd_record crm.lead.rescore`,
  'an assistant or an AI run, which acts on what it has just read and has no page': `
    crm.duplicate.suggest projects.sla.alert agents.run.record agents.note.record
    agents.briefing.record calls.transcript.attach calls.transcript.reserve
    calls.transcript.record_failure calls.summary.hold knowledge.file.record_index
    knowledge.file.record_transcript knowledge.playbook.record_check knowledge.ask.record
    documents.intake.receive documents.intake.scan documents.intake.mask
    documents.intake.classify projects.visit.bind projects.visit.offer projects.visit.propose
    voice.session.token voice.command.propose`,
  'a worker, a webhook, a printed document or the Tally connector: nobody has read anything': `
    messaging.inbound.record messaging.thread.match messaging.status.record
    messaging.template.record_status messaging.opt_out.record messaging.thread.record_hand_off
    messaging.message.queue messaging.message.claim messaging.message.record_send
    messaging.media.attach messaging.media.note_video messaging.media.expire
    messaging.media.record_orphans messaging.voice_note.delete messaging.milestone.send
    messaging.answer.queue crm.lead.ingest crm.source.record_questions crm.opportunity.hand_over
    crm.lead.score_refresh crm.duplicate.scan crm.lead.anonymise calls.provider_call.record
    calls.inbound_call.record calls.ringing.signal calls.recording.attach calls.recording.delete
    voice.session.record inventory.reservation.fill inventory.reservation.scan
    inventory.eway.watch inventory.challan.pdf.attach platform.probe.run realtime.token.issue
    imports.job.commit_batch imports.job.fail imports.job.mask_identity imports.job.purge
    imports.purge.record_failure imports.file.record_deleted files.file.mark_scanned
    files.file.mark_ready files.file.reject files.file.continue_check files.upload.sweep
    files.document.record files.document.retire files.document.record_deleted
    files.package_label.expire files.selfie.expire sales.quote.expire sales.quote.pdf.attach
    sales.quote.accept_remote webhooks.event.claim webhooks.event.mark webhooks.inbox.sweep
    notifications.event.notify notifications.due.scan notifications.push.record
    documents.request.deliver tally.batch.ingest tally.snapshot.record tally.heartbeat.record
    tally.connector.record_alert procurement.reorder.draft finance.milestone.plan_confirmed
    finance.milestone.refresh finance.recon.match finance.proforma.pdf.attach
    finance.order.settle_cancelled finance.reminder.send projects.project.draft
    projects.project.cancel_for_order projects.unavailability.record_leave
    projects.subsidy.pack.attach projects.visit.remind projects.handover.kit.attach
    projects.cmc.remind privacy.export.record privacy.export.expire privacy.files.purge
    agents.autonomy.demote_check hr.incentive.close hr.incentive.release hr.incentive.withdraw
    hr.incentive.cancel_order hr.incentive.copy_partner
    projects.unavailability.record_person_leave projects.unavailability.settle_leave
    hr.sign_in.close_left`,
};

const names = (list: string) => list.split(/\s+/).filter((name) => name !== '');
const grouped = (list: Readonly<Record<string, string>>) => Object.values(list).flatMap(names);

const lists = {
  ASKS: names(ASKS),
  WAITS: Object.values(WAITS).flatMap((screens) => Object.keys(screens)),
  SAFE: grouped(SAFE),
  NOBODY: grouped(NOBODY),
};
const everyName = Object.values(lists).flat();

const alsoWithoutAPage = grouped(ALSO_WITHOUT_A_PAGE);

const shapeOf = (name: string): Readonly<Record<string, z.ZodType>> =>
  (commands[name]?.input as { shape?: Record<string, z.ZodType> } | undefined)?.shape ?? {};

/** The facts a command asks its page for, by the names its input gives them. */
const asksFor = (name: string): string[] =>
  Object.keys(shapeOf(name)).filter((key) =>
    /^seen([A-Z]|$)|^expected(Version|UpdatedAt)$/.test(key),
  );

const mayLeaveOut = (name: string): boolean =>
  shapeOf(name).seen?.safeParse(undefined).success === true;

describe('every command that a person starts does what its page showed', () => {
  it('stands on one list, and no list names a command that is gone', () => {
    const missing = Object.keys(commands).filter((name) => !everyName.includes(name));
    expect(missing, `${missing.join(', ')}: on no list.\n${HOW}`).toEqual([]);
    const twice = everyName.filter((name, i) => everyName.indexOf(name) !== i);
    expect(twice, `${twice.join(', ')}: on two lists.\n${HOW}`).toEqual([]);
    const gone = everyName.filter((name) => !(name in commands));
    expect(gone, `${gone.join(', ')}: no such command. Take the line out.`).toEqual([]);
  });

  it('names no other command as one that also runs without a page', () => {
    const asking = [...lists.ASKS, ...lists.WAITS];
    expect(alsoWithoutAPage.filter((name) => !asking.includes(name))).toEqual([]);
  });

  it('asks its page for what it showed when its list says so, and only then', () => {
    const silent = lists.ASKS.filter((name) => asksFor(name).length === 0);
    expect(silent, `${silent.join(', ')}: on ASKS, but the input has no \`seen\`.\n${HOW}`).toEqual(
      [],
    );
    const lenient = lists.ASKS.filter(
      (name) => mayLeaveOut(name) && !alsoWithoutAPage.includes(name),
    );
    expect(
      lenient,
      `${lenient.join(', ')}: on ASKS, so every screen sends \`seen\`: make it required.\n${HOW}`,
    ).toEqual([]);
    const strict = alsoWithoutAPage.filter((name) => 'seen' in shapeOf(name) && !mayLeaveOut(name));
    expect(
      strict,
      `${strict.join(', ')}: also runs with no page, so \`seen\` stays optional.`,
    ).toEqual([]);
    const unsaid = [...lists.SAFE, ...lists.NOBODY].filter((name) => asksFor(name).length > 0);
    expect(unsaid, `${unsaid.join(', ')}: asks for \`seen\`, so ASKS or WAITS.\n${HOW}`).toEqual(
      [],
    );
  });
});
