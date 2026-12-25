import type { SharedWriteRule } from '@shakti/db/testing';

/**
 * Every command that writes a record more than one company uses, or that belongs to none, with the
 * rule it follows (`SHARED_WRITE_TABLES` and `SHARED_WRITE_DEFINERS` in `@shakti/db/testing` say
 * what each rule means). `shared-writes.test.ts` finds the commands in the source and fails until
 * each stands here once.
 */
export interface SharedWriteCommands {
  rule: SharedWriteRule;
  reason: string;
  commands: readonly string[];
}

export const SHARED_WRITE_COMMANDS: readonly SharedWriteCommands[] = [
  {
    rule: 'group',
    reason: 'The catalogue is one for every company (`assertCatalogueGroupScope()`).',
    commands: [
      'catalogue.item.archive',
      'catalogue.item.create',
      'catalogue.item.restore',
      'catalogue.item.update',
      'catalogue.kit.archive',
      'catalogue.kit.create',
      'catalogue.kit.update',
      'catalogue.pump_curve.set',
    ],
  },
  {
    rule: 'group',
    reason: "Hubs and bins hold every company's stock (`assertHubGroupScope()`).",
    commands: [
      'inventory.bin.archive',
      'inventory.bin.create',
      'inventory.bin.update',
      'inventory.hub.archive',
      'inventory.hub.create',
      'inventory.hub.update',
    ],
  },
  {
    rule: 'group',
    reason: "GST rates, the referral commission and a role's grants reach every company.",
    commands: [
      'admin.role.permissions.set',
      'crm.commission_rule.set',
      'tax.composite.set',
      'tax.composite.take_back',
      'tax.rate.set',
      'tax.rate.take_back',
    ],
  },
  {
    rule: 'group',
    reason: 'A Tally connector and its releases serve every company.',
    commands: [
      'tally.connector.register',
      'tally.connector.retire_key',
      'tally.connector.revoke',
      'tally.connector.rotate',
      'tally.release.publish',
    ],
  },
  {
    rule: 'group_or_company',
    reason: "The row names its company, or none for the group's own.",
    commands: [
      'admin.team.archive',
      'admin.team.create',
      'admin.team.rename',
      'agents.config.set',
      'agents.killswitch.set',
      'agents.promotion.signoff',
      'agents.settings.save',
      'crm.disposition.set',
      'crm.pipeline.save',
      'crm.pipeline.update',
      'crm.score_rule.set',
      'crm.stage.archive',
      'crm.stage.create',
      'crm.stage.reorder',
      'crm.stage.update',
      'crm.tag.archive',
      'crm.tag.create',
      'hr.holiday.set',
      'hr.leave_type.set',
      'hr.shift.set',
      'knowledge.file.add',
      'knowledge.file.archive',
      'knowledge.file.reindex',
      'knowledge.playbook.approve',
      'knowledge.playbook.draft',
      'knowledge.playbook.draft_from_file',
      'knowledge.playbook.edit',
      'knowledge.playbook.resolve_conflict',
      'knowledge.playbook.retire',
      'knowledge.transcript.correct',
      'org.entity.update',
      'pricing.list.approve',
      'pricing.list.archive',
      'pricing.list.create',
      'pricing.price.set',
      'procurement.quote.record',
      'procurement.quote.withdraw',
      'webhooks.event.replay',
    ],
  },
  {
    rule: 'group_or_company',
    reason: 'A feature flag of the group or of one company.',
    commands: ['admin.flag.set', 'voice.stop.set'],
  },
  {
    rule: 'group_or_company',
    reason:
      'An import follows its kind: items and PIN codes need every company, the rest the company of the file.',
    commands: ['imports.job.commit_batch', 'imports.job.rollback'],
  },
  {
    rule: 'company',
    reason:
      'A form belongs to one company: only the messages that name it are read again (`app.ingest_source_release()`), and only its company’s own go back to nobody with it (`app.ingest_source_let_go()`).',
    commands: ['crm.source.set', 'crm.source.archive'],
  },
  {
    rule: 'company',
    reason:
      'Undoing or deciding what an agent did demotes the agent in that company alone (`app.agent_note_reversal()`).',
    commands: [
      'agents.inbox.approve',
      'agents.inbox.dismiss',
      'agents.inbox.edit',
      'agents.inbox.reject',
      'agents.note.record',
      'agents.reversal.note',
      'agents.run.record',
      'calls.call.log',
      'crm.duplicate.dismiss',
      'crm.lead.merge',
      'crm.lead.qualification.set',
      'crm.lead.reassign_all',
      'crm.opportunity.assign',
      'crm.opportunity.lose',
      'crm.opportunity.nurture',
      'crm.opportunity.reopen',
      'crm.opportunity.win',
      'crm.task.cancel',
      'projects.sla.dismiss',
      'projects.slot.cancel',
      'sales.order.confirm',
      'sales.quote.withdraw',
      'voice.command.confirm',
      'voice.command.propose',
    ],
  },
  {
    rule: 'person',
    reason: 'A person is administered from the companies they work in.',
    commands: [
      'admin.session.revoke',
      'admin.user.invite',
      'admin.user.reactivate',
      'admin.user.role.set',
      'admin.user.suspend',
      'admin.user.two_factor.reset',
      'field.device.revoke',
    ],
  },
  {
    rule: 'own',
    reason: "The caller's own row, whatever the companies.",
    commands: [
      'knowledge.ask.delete',
      'knowledge.ask.record',
      'notifications.preferences.set',
      'notifications.push.subscribe',
      'notifications.push.unsubscribe',
      'profile.contrast.set',
      'profile.phone.sign_out',
      'profile.session.end',
      'profile.theme.set',
      'profile.view.delete',
      'profile.view.save',
      'voice.session.start',
    ],
  },
  {
    rule: 'customer',
    reason: 'The shared customer, through their relationship with a company (ADR 0008).',
    commands: [
      'crm.account.tier.set',
      'crm.account.update',
      'crm.consent.record',
      'crm.consent.withdraw',
      'crm.contact.add',
      'crm.contact.update',
      'crm.customer.merge',
      'crm.customer.unmerge',
      'crm.enquiry.route',
      'crm.enquiry.take',
      'crm.lead.create',
      'crm.referral_partner.create',
      'crm.referral_partner.set',
      'crm.site.upsert',
      'privacy.request.erase',
    ],
  },
  {
    rule: 'supplier',
    reason: 'One supplier list for the group, kept by whoever buys (phase3.md §2 question 6).',
    commands: [
      'procurement.item_vendor.set',
      'procurement.vendor.archive',
      'procurement.vendor.contact.set',
      'procurement.vendor.create',
      'procurement.vendor.update',
    ],
  },
  {
    rule: 'platform',
    reason: 'A job of the platform or a Tally connector, under a permission no person holds.',
    commands: [
      'agents.autonomy.demote_check',
      'calls.inbound_call.record',
      'crm.lead.anonymise',
      'crm.lead.ingest',
      'crm.phone.dnd_record',
      'files.file.reject',
      'hr.sign_in.close_left',
      'imports.file.record_deleted',
      'imports.job.mask_identity',
      'imports.job.purge',
      'imports.purge.record_failure',
      'knowledge.file.record_index',
      'knowledge.file.record_transcript',
      'knowledge.playbook.record_check',
      'messaging.inbound.record',
      'messaging.media.expire',
      'messaging.media.record_orphans',
      'messaging.opt_in.record',
      'messaging.opt_out.record',
      'notifications.due.scan',
      'notifications.push.record',
      'tally.connector.record_alert',
      'tally.heartbeat.record',
      'voice.session.record',
      'webhooks.event.claim',
      'webhooks.event.mark',
      'webhooks.inbox.sweep',
    ],
  },
];

const REVERSAL =
  "The code it shares can note that an agent's work was undone, which demotes the agent in that company alone (`app.agent_note_reversal()`).";

const NEW_NUMBER =
  'The number it just wrote itself is looked up, and stands as stopped in every company if it did (`app.whatsapp_stops_arrived()`).';

/**
 * Records of another rule than its own that a command reaches too, and why it may. A command that
 * writes a record of the whole group is filed under `group` or named here for it.
 */
export const SHARED_WRITES_BESIDE: Readonly<
  Record<string, Readonly<Partial<Record<SharedWriteRule, string>>>>
> = {
  'admin.role.permissions.set': {
    person: "A role's holders are signed out, so that no sign-in keeps the old grants.",
  },
  'agents.config.set': { company: REVERSAL },
  'agents.promotion.signoff': { company: REVERSAL },
  'agents.settings.save': { company: REVERSAL },
  'calls.inbound_call.record': { customer: NEW_NUMBER },
  'crm.enquiry.take': { company: REVERSAL },
  'crm.lead.create': { company: REVERSAL },
  'crm.lead.ingest': { customer: NEW_NUMBER },
  'imports.job.commit_batch': {
    company: REVERSAL,
    customer: 'A file of customers.',
    group: 'A file of items or PIN codes, which is taken for every company only.',
    supplier: 'A file of suppliers.',
  },
  'imports.job.rollback': {
    customer: 'A file of customers taken back.',
    group: 'A file of items or PIN codes taken back, for every company only.',
    supplier: 'A file of suppliers taken back.',
  },
  'messaging.inbound.record': { customer: NEW_NUMBER },
  'profile.phone.sign_out': { person: "The caller's own phone." },
  'profile.session.end': { person: "The caller's own sign-in." },
  'voice.session.start': { company: REVERSAL },
};
