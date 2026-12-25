// The Activity log's date window and its reading of a change (docs/03-roadmap-appendix/backend-weeks-3-5.md
// §3.4). Pure functions, so the screen and its tests share them.

import type { AuditOutcome, EventType } from '@shakti/contracts';
import { moneyFromPaise } from './agents';
import { istToday } from './ist';
import { wordsOf } from './words';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The longest window the audit reader accepts, in days (`AuditQueryInput`). */
const MAX_WINDOW_DAYS = 93;

function addDays(isoDate: string, days: number): string {
  return new Date(Date.parse(`${isoDate}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** The window the screen opens with: the last seven days, today included. */
export function defaultWindow(now: Date): { from: string; to: string } {
  const today = istToday(now);
  return { from: addDays(today, -6), to: today };
}

export type WindowProblem = 'dateMissing' | 'windowBackwards' | 'windowTooLong';

/**
 * The reader's window for two calendar dates as picked on screen: from the start of `from` to the
 * end of `to`, both in India time. Every day of both ends is included, so one day's window is
 * `from` = `to`.
 */
export function auditWindow(
  from: string | undefined,
  to: string | undefined,
): { ok: true; from: string; to: string } | { ok: false; problem: WindowProblem } {
  if (from === undefined || to === undefined || from === '' || to === '') {
    return { ok: false, problem: 'dateMissing' };
  }
  const start = Date.parse(`${from}T00:00:00Z`);
  const endExclusive = Date.parse(`${addDays(to, 1)}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(endExclusive))
    return { ok: false, problem: 'dateMissing' };
  if (endExclusive <= start) return { ok: false, problem: 'windowBackwards' };
  if (endExclusive - start > MAX_WINDOW_DAYS * DAY_MS)
    return { ok: false, problem: 'windowTooLong' };
  return { ok: true, from: `${from}T00:00:00+05:30`, to: `${addDays(to, 1)}T00:00:00+05:30` };
}

/** The names of the Activity log's filters in its address, beside `from` and `to`. */
export const ACTIVITY_PARAMS = { outcome: 'result', action: 'action', person: 'person' } as const;

/** What the Activity log's address asks for, each part only when it can be asked. */
export function activityAsked(
  query: Readonly<Record<string, string | string[] | undefined>>,
  now: Date,
): {
  dates: { from: string; to: string };
  asked: { from: string; to: string; outcome?: AuditOutcome; command?: string };
  person: string | undefined;
} {
  const one = (name: string) => {
    const value = query[name];
    return typeof value === 'string' && value !== '' ? value : undefined;
  };
  const fallback = defaultWindow(now);
  const typed = { from: one('from'), to: one('to') };
  let window = auditWindow(typed.from, typed.to);
  const ownDates = window.ok;
  if (!window.ok) window = auditWindow(fallback.from, fallback.to);
  // The last seven days are always a window; the check keeps the types honest.
  if (!window.ok) throw new Error('the default window is not valid');
  const outcome = one(ACTIVITY_PARAMS.outcome);
  const command = one(ACTIVITY_PARAMS.action);
  return {
    dates: ownDates ? { from: typed.from ?? '', to: typed.to ?? '' } : fallback,
    asked: {
      from: window.from,
      to: window.to,
      ...(outcome === 'ok' || outcome === 'denied' || outcome === 'failed' ? { outcome } : {}),
      ...(command !== undefined && Object.hasOwn(ACTIONS, command) ? { command } : {}),
    },
    person: one(ACTIVITY_PARAMS.person),
  };
}

/**
 * Commands and sign-in events with a name on screen, by the key of that name in the catalogue:
 * every command in the domain registry and every auth event (a test derives both lists).
 */
const ACTIONS = {
  'crm.lead.create': 'leadCreate',
  'crm.opportunity.stage.move': 'opportunityStageMove',
  'crm.opportunity.assign': 'opportunityAssign',
  'crm.opportunity.nurture': 'opportunityNurture',
  'crm.opportunity.reopen': 'opportunityReopen',
  'crm.opportunity.win': 'opportunityWin',
  'crm.opportunity.lose': 'opportunityLose',
  'crm.sizing.record': 'sizingRecord',
  'crm.account.tier.set': 'accountTierSet',
  'sales.quote.create': 'quoteCreate',
  'sales.quote.send': 'quoteSend',
  'sales.quote.requote': 'quoteRequote',
  'sales.quote.withdraw': 'quoteWithdraw',
  'sales.quote.expire': 'quoteExpire',
  'sales.quote.pdf.attach': 'quotePdfAttach',
  'sales.quote.accept': 'quoteAccept',
  'sales.quote.accept_remote': 'quoteAcceptRemote',
  'sales.order.create': 'orderCreate',
  'sales.order.confirm': 'orderConfirm',
  'sales.credit.release': 'creditRelease',
  'sales.order.cancel': 'orderCancel',
  'sales.dealer_terms.set': 'dealerTermsSet',
  'sales.dealer_outstanding.record': 'dealerOutstandingRecord',
  'sales.target.set': 'targetSet',
  'crm.task.create': 'taskCreate',
  'crm.task.complete': 'taskComplete',
  'crm.task.reschedule': 'taskReschedule',
  'crm.task.cancel': 'taskCancel',
  'crm.tag.create': 'tagCreate',
  'crm.tag.archive': 'tagArchive',
  'crm.lead.tag': 'leadTag',
  'crm.lead.untag': 'leadUntag',
  'crm.account.update': 'accountUpdate',
  'crm.contact.add': 'contactAdd',
  'crm.contact.update': 'contactUpdate',
  'crm.site.upsert': 'siteUpsert',
  'crm.note.add': 'noteAdd',
  'crm.consent.record': 'consentRecord',
  'crm.consent.withdraw': 'consentWithdraw',
  'org.entity.update': 'entityUpdate',
  'org.channel.set': 'channelSet',
  'org.channel.archive': 'channelArchive',
  'org.channel.restore': 'channelRestore',
  'crm.phone.dnd_record': 'phoneDndRecord',
  'messaging.message.send': 'whatsappSend',
  'messaging.reply.send': 'whatsappReply',
  'messaging.thread.hand_off': 'whatsappHandOff',
  'messaging.thread.return_to_assistant': 'whatsappReturn',
  'messaging.template.register': 'whatsappTemplateRegister',
  'messaging.template.request': 'whatsappTemplateRequest',
  'messaging.inbound.record': 'whatsappInbound',
  'messaging.thread.match': 'whatsappMatch',
  'messaging.status.record': 'whatsappStatus',
  'messaging.template.record_status': 'whatsappTemplateStatus',
  'messaging.opt_out.record': 'whatsappOptOut',
  'messaging.thread.record_hand_off': 'whatsappPlatformHandOff',
  'messaging.message.queue': 'whatsappQueue',
  'messaging.message.claim': 'whatsappClaim',
  'messaging.message.record_send': 'whatsappSendRecorded',
  'messaging.media.attach': 'whatsappMediaAttach',
  'messaging.media.note_video': 'whatsappVideoNotKept',
  'messaging.voice_note.play': 'whatsappVoiceNotePlay',
  'messaging.voice_note.delete': 'whatsappVoiceNoteDelete',
  'messaging.milestone.set': 'whatsappMilestoneSet',
  'messaging.milestone.send': 'whatsappMilestoneSend',
  'messaging.answer.queue': 'whatsappAnswerQueue',
  'crm.lead.ingest': 'leadIngest',
  'crm.lead.qualification.set': 'leadQualificationSet',
  'crm.source.set': 'sourceSet',
  'crm.source.archive': 'sourceArchive',
  'crm.source.record_questions': 'sourceQuestionsRecord',
  'crm.ingest_key.create': 'ingestKeyCreate',
  'crm.ingest_key.revoke': 'ingestKeyRevoke',
  'pricing.price.set': 'priceSet',
  'pricing.list.create': 'priceListCreate',
  'pricing.list.approve': 'priceListApprove',
  'pricing.list.archive': 'priceListArchive',
  'catalogue.item.create': 'itemCreate',
  'catalogue.item.update': 'itemUpdate',
  'catalogue.item.archive': 'itemArchive',
  'catalogue.item.restore': 'itemRestore',
  'catalogue.kit.create': 'kitCreate',
  'catalogue.kit.update': 'kitUpdate',
  'catalogue.kit.archive': 'kitArchive',
  'catalogue.pump_curve.set': 'pumpCurveSet',
  // H1 stock ledger
  'inventory.hub.create': 'hubCreate',
  'inventory.hub.update': 'hubUpdate',
  'inventory.hub.archive': 'hubArchive',
  'inventory.bin.create': 'binCreate',
  'inventory.bin.update': 'binUpdate',
  'inventory.bin.archive': 'binArchive',
  'inventory.stock.transfer': 'stockTransfer',
  'inventory.stock.adjust': 'stockAdjust',
  'inventory.stock.reverse': 'stockReverse',
  // H3 stock counts
  'inventory.count.start': 'countStart',
  'inventory.count.record': 'countRecord',
  'inventory.count.recount': 'countRecount',
  'inventory.count.submit': 'countSubmit',
  'inventory.count.post': 'countPost',
  'inventory.count.cancel': 'countCancel',
  // R3 warranty claims
  'inventory.warranty.raise': 'warrantyRaise',
  'inventory.warranty.identify_serial': 'warrantyIdentifySerial',
  'inventory.warranty.reject': 'warrantyReject',
  'inventory.warranty.settle': 'warrantySettle',
  'inventory.warranty.replace': 'warrantyReplace',
  'inventory.warranty.rma_raise': 'warrantyRmaRaise',
  // H2 reservations
  'inventory.reservation.extend': 'reservationExtend',
  'inventory.reservation.release': 'reservationRelease',
  'inventory.reservation.move': 'reservationMove',
  'inventory.reservation.fill': 'reservationFill',
  'inventory.reservation.scan': 'reservationScan',
  // D2 dispatch
  'inventory.dispatch.create': 'dispatchCreate',
  'inventory.dispatch.pick': 'dispatchPick',
  'inventory.dispatch.ready': 'dispatchReady',
  'inventory.dispatch.eway_record': 'ewayBillRecord',
  'inventory.dispatch.depart': 'dispatchDepart',
  'inventory.dispatch.deliver': 'dispatchDeliver',
  // F3: the engineer's arrival from the field app.
  'inventory.dispatch.arrive': 'dispatchArrive',
  'inventory.dispatch.cancel': 'dispatchCancel',
  'inventory.eway.watch': 'ewayWatch',
  'inventory.challan.pdf.attach': 'challanPdfAttach',
  // R2 returns and the surplus pool
  'inventory.return.create': 'returnCreate',
  'inventory.return.update': 'returnUpdate',
  'inventory.return.receive': 'returnReceive',
  'inventory.return.answer': 'returnAnswer',
  'inventory.return.dispose': 'returnDispose',
  'inventory.return.send': 'returnSend',
  'inventory.return.cancel': 'returnCancel',
  'inventory.surplus.log': 'surplusLog',
  'inventory.surplus.reuse': 'surplusReuse',
  'inventory.surplus.unhold': 'surplusUnhold',
  'inventory.surplus.scrap': 'surplusScrap',
  // J8 DCR gates
  'inventory.serial.dcr_certificate.set': 'serialDcrCertificateSet',
  // Q1 labels
  'inventory.label.print': 'labelPrint',
  'inventory.label.reprint': 'labelReprint',
  'tax.rate.set': 'taxRateSet',
  'tax.rate.take_back': 'taxRateTakenBack',
  'tax.composite.set': 'compositeRuleSet',
  'tax.composite.take_back': 'compositeRuleTakenBack',
  'imports.job.create': 'importCreate',
  'imports.job.map': 'importMap',
  'imports.job.preview': 'importPreview',
  'imports.job.commit': 'importCommit',
  'imports.job.commit_batch': 'importCommitBatch',
  'imports.job.rollback': 'importRollback',
  // vs-buying
  'imports.job.discard': 'importDiscard',
  'imports.job.fail': 'importFail',
  'imports.job.mask_identity': 'importIdentityCheck',
  'imports.purge.record_failure': 'importPurgeFailed',
  'imports.job.purge': 'importPurge',
  'imports.file.record_deleted': 'importFileDeleted',
  'files.upload.begin': 'fileUploadBegin',
  'files.upload.complete': 'fileUploadComplete',
  'files.file.mark_scanned': 'fileScanned',
  'files.file.mark_ready': 'fileReady',
  'files.file.reject': 'fileRejected',
  'files.file.continue_check': 'fileCheckContinued',
  'files.file.recheck': 'filesRecheck',
  'files.upload.sweep': 'uploadsSweep',
  'files.document.record': 'fileRendered',
  'files.document.retire': 'fileRetired',
  'files.document.record_deleted': 'retiredFilesDeleted',
  'files.package_label.expire': 'packageLabelsExpired',
  'print.proof.request': 'printProofRequest',
  'integrations.dlq.replay': 'deadLetterReplay',
  'platform.probe.run': 'deliveryCheck',
  'admin.user.invite': 'userInvite',
  'admin.user.role.set': 'userRoles',
  'admin.team.create': 'teamCreate',
  'admin.team.rename': 'teamRename',
  'admin.team.archive': 'teamArchive',
  'admin.role.permissions.set': 'rolePermissions',
  'admin.user.suspend': 'userSuspend',
  'admin.user.reactivate': 'userReactivate',
  'admin.session.revoke': 'sessionRevoke',
  'admin.user.two_factor.reset': 'twoFactorReset',
  'admin.user.lock.clear': 'signInLockClear',
  'profile.theme.set': 'themeSet',
  'profile.view.save': 'viewSave',
  'profile.view.delete': 'viewDelete',
  'realtime.token.issue': 'liveUpdatesOpen',
  'profile.contrast.set': 'contrastSet',
  // SR1 hardening: a person's own sign-ins
  'profile.session.end': 'ownSessionEnd',
  'profile.phone.sign_out': 'ownPhoneSignOut',
  'agents.run.record': 'agentRunRecord',
  'agents.note.record': 'copilotNoteRecord',
  // AG3
  'agents.briefing.record': 'chiefBriefingRecord',
  'agents.brief.request': 'copilotBriefRequest',
  'agents.inbox.approve': 'inboxApprove',
  'agents.inbox.edit': 'inboxEdit',
  'agents.inbox.reject': 'inboxReject',
  'agents.inbox.dismiss': 'inboxDismiss',
  'agents.config.set': 'agentConfigSet',
  'agents.settings.save': 'agentSettingsSave',
  'agents.killswitch.set': 'agentKillSwitchSet',
  // AU1 promotion, Automatic and demotion.
  'agents.promotion.signoff': 'promotionSignoff',
  'agents.autonomy.demote_check': 'demotionCheck',
  'agents.reversal.note': 'reversalNote',
  'knowledge.file.add': 'knowledgeFileAdd',
  'knowledge.file.reindex': 'knowledgeFileReindex',
  'knowledge.file.archive': 'knowledgeFileArchive',
  'knowledge.file.view': 'knowledgeFileView',
  'knowledge.file.record_index': 'knowledgeFileIndexed',
  'knowledge.file.record_transcript': 'knowledgeTranscriptKept',
  'knowledge.transcript.correct': 'knowledgeTranscriptCorrect',
  'knowledge.playbook.draft': 'playbookDraft',
  'knowledge.playbook.edit': 'playbookEdit',
  'knowledge.playbook.approve': 'playbookApprove',
  'knowledge.playbook.retire': 'playbookRetire',
  'knowledge.playbook.resolve_conflict': 'playbookResolveConflict',
  'knowledge.playbook.record_check': 'playbookCheckRecorded',
  'knowledge.playbook.draft_from_file': 'playbookDraftFromFile',
  'knowledge.ask.record': 'askRecord',
  'knowledge.ask.delete': 'askDelete',
  'agents.inbox.complete': 'inboxComplete',
  'crm.enquiry.route': 'enquiryRoute',
  'crm.enquiry.take': 'enquiryTake',
  'notifications.event.notify': 'noticesSend',
  'notifications.due.scan': 'noticesScan',
  'notifications.push.record': 'pushRecord',
  'notifications.notice.read': 'noticesRead',
  'notifications.notice.read_all': 'noticesReadAll',
  'notifications.preferences.set': 'noticeSettingsSet',
  'notifications.push.subscribe': 'pushSubscribe',
  'notifications.push.unsubscribe': 'pushUnsubscribe',
  'crm.pipeline.update': 'pipelineUpdate',
  'crm.pipeline.save': 'pipelineSave',
  'crm.stage.create': 'stageCreate',
  'crm.stage.update': 'stageUpdate',
  'crm.stage.reorder': 'stageReorder',
  'crm.stage.archive': 'stageArchive',
  'crm.disposition.set': 'dispositionsSet',
  'crm.score_rule.set': 'scoreRulesSet',
  'crm.lead.rescore': 'leadRescore',
  'crm.lead.score_refresh': 'leadScoreRefresh',
  'crm.lead.anonymise': 'leadAnonymise',
  'webhooks.event.claim': 'webhookClaim',
  'webhooks.event.mark': 'webhookMark',
  'webhooks.inbox.sweep': 'webhookSweep',
  'webhooks.event.replay': 'webhookReplay',
  'crm.duplicate.scan': 'duplicateScan',
  'crm.duplicate.dismiss': 'duplicateDismiss',
  'crm.duplicate.suggest': 'duplicateSuggest',
  'crm.customer.merge': 'customerMerge',
  'crm.customer.unmerge': 'customerUnmerge',
  'crm.lead.merge': 'leadMerge',
  'crm.caller_profile.set': 'callerProfileSet',
  'crm.caller_profile.set_presence': 'callerProfileSetPresence',
  'crm.opportunity.hand_over': 'leadHandOver',
  'crm.lead.reassign_all': 'leadReassignAll',
  'crm.referral_partner.set': 'referralPartnerSet',
  'crm.referral_partner.create': 'referralPartnerCreate',
  'crm.commission_rule.set': 'commissionRuleSet',
  'calls.call.log': 'callLog',
  'calls.call.dial': 'callDial',
  'calls.provider_call.record': 'providerCallRecord',
  'calls.inbound_call.record': 'inboundCallRecord',
  'calls.ringing.signal': 'ringingSignal',
  'calls.recording.attach': 'callRecordingAttach',
  'calls.transcript.attach': 'callTranscriptAttach',
  'calls.transcript.reserve': 'callTranscriptReserve',
  'calls.summary.hold': 'callSummaryHold',
  'calls.transcript.record_failure': 'callTranscriptFailure',
  'calls.transcript.retry': 'callTranscriptRetry',
  'calls.recording.delete': 'callRecordingDelete',
  'calls.recording.play': 'callRecordingPlay',
  'crm.caller_profile.set_dial_phone': 'callerProfileSetDialPhone',
  'voice.session.start': 'voiceSessionStart',
  'voice.stop.set': 'voiceStopSet',
  'voice.session.token': 'voiceSessionToken',
  'voice.session.record': 'voiceSessionRecord',
  // VC1 Voice Command mode
  'voice.command.propose': 'voiceCommandPropose',
  'voice.command.confirm': 'voiceCommandConfirm',
  'voice.command.discard': 'voiceCommandDiscard',
  // W2 media retention.
  'messaging.media.expire': 'whatsappMediaExpire',
  'messaging.media.record_orphans': 'whatsappMediaOrphansRecord',
  'auth.sign_in': 'signIn',
  'auth.two_factor.verify': 'twoFactorVerify',
  'auth.sign_out': 'signOut',
  'auth.password.reset_requested': 'passwordResetRequested',
  'auth.password.set': 'passwordSet',
  'auth.password.change': 'passwordChange',
  'auth.two_factor.enable': 'twoFactorEnable',
  'auth.backup_codes.regenerate': 'backupCodesRegenerate',
  // SR1 hardening.
  'auth.password.verify': 'passwordVerify',
  // F1 field app foundation.
  'auth.mobile.sign_in': 'mobileSignIn',
  'auth.mobile.sign_out': 'mobileSignOut',
  'auth.mobile.refresh_reused': 'mobileRefreshReused',
  // SR1 sessions and lockout.
  'auth.mobile.second_factor': 'mobileSecondFactor',
  'field.device.revoke': 'mobileDeviceRevoke',
  'admin.flag.set': 'featureFlagSet',
  // U1 vendors and supplier quotes.
  'procurement.vendor.create': 'vendorCreate',
  'procurement.vendor.update': 'vendorUpdate',
  'procurement.vendor.archive': 'vendorArchive',
  'procurement.vendor.contact.set': 'vendorContactsSet',
  'procurement.item_vendor.set': 'itemVendorSet',
  'procurement.quote.record': 'vendorQuoteRecord',
  'procurement.quote.withdraw': 'vendorQuoteWithdraw',
  // J3 customer documents and requirements.
  'documents.document.file': 'documentFile',
  'documents.document.unfile': 'documentUnfile',
  'documents.document.view': 'documentView',
  'documents.requirement.set': 'documentRequirementSet',
  // TC2 Tally ingest.
  'tally.batch.ingest': 'tallyBatchIngest',
  'tally.snapshot.record': 'tallySnapshotRecord',
  'tally.snapshot.confirm': 'tallySnapshotConfirm',
  'tally.heartbeat.record': 'tallyHeartbeatRecord',
  'tally.connector.register': 'tallyConnectorRegister',
  'tally.connector.map': 'tallyConnectorMap',
  'tally.connector.unmap': 'tallyConnectorUnmap',
  'tally.connector.rotate': 'tallyConnectorRotate',
  'tally.connector.retire_key': 'tallyConnectorRetireKey',
  'tally.connector.revoke': 'tallyConnectorRevoke',
  'tally.connector.record_alert': 'tallyConnectorRecordAlert',
  // G5: Tally restored from a backup, the company read again.
  'tally.company.read_again': 'tallyCompanyReadAgain',
  // TC4 the connector's releases.
  'tally.release.publish': 'tallyReleasePublish',
  // U2 purchase orders and goods receipt.
  'procurement.po.create': 'purchaseOrderCreate',
  'procurement.po.update': 'purchaseOrderUpdate',
  'procurement.po.approve': 'purchaseOrderApprove',
  'procurement.po.send': 'purchaseOrderSend',
  'procurement.po.cancel': 'purchaseOrderCancel',
  'procurement.po.close': 'purchaseOrderClose',
  'procurement.po.pdf.request': 'purchaseOrderPdfRequest',
  'procurement.grn.post': 'goodsReceiptPost',
  'procurement.grn.reverse': 'goodsReceiptReverse',
  'procurement.reorder_rule.set': 'reorderRuleSet',
  'procurement.reorder_rule.remove': 'reorderRuleRemove',
  'procurement.reorder.draft': 'reorderDraft',
  // F4 attendance and expense capture.
  'hr.attendance.site.set': 'attendanceSiteSet',
  'hr.attendance.check_in': 'attendanceCheckIn',
  'finance.expense.claim.create': 'expenseClaimCreate',
  'finance.expense.claim.update': 'expenseClaimUpdate',
  'finance.expense.claim.submit': 'expenseClaimSubmit',
  'files.selfie.expire': 'attendanceSelfieExpire',
  // FN5 expense approval and reimbursement.
  'finance.expense.claim.manager_approve': 'expenseClaimManagerApprove',
  'finance.expense.claim.accounts_approve': 'expenseClaimAccountsApprove',
  'finance.expense.claim.reject': 'expenseClaimReject',
  'finance.expense.reimburse': 'expenseReimburse',
  'finance.expense.to_pay.export': 'expensesToPayExport',
  'finance.expense.reimbursement.export': 'expenseReimbursementExport',
  // HR1 people and leave.
  'hr.employee.create': 'employeeCreate',
  'hr.employee.update': 'employeeUpdate',
  'hr.employee.deactivate': 'employeeDeactivate',
  'hr.employee.reinstate': 'employeeReinstate',
  'hr.employee.leaving.cancel': 'employeeLeavingCancel',
  'hr.sign_in.close_left': 'signInCloseLeft',
  'hr.shift.set': 'shiftSet',
  'hr.holiday.set': 'holidaySet',
  'hr.leave_type.set': 'leaveTypeSet',
  'hr.leave.request': 'leaveRequest',
  'hr.leave.approve': 'leaveApprove',
  'hr.leave.reject': 'leaveReject',
  'hr.leave.cancel': 'leaveCancel',
  'hr.leave.withdraw': 'leaveWithdraw',
  'hr.leave.adjust': 'leaveAdjust',
  // HR2 attendance review and regularisation.
  'hr.regularisation.request': 'regularisationRequest',
  'hr.regularisation.approve': 'regularisationApprove',
  'hr.regularisation.reject': 'regularisationReject',
  'hr.regularisation.cancel': 'regularisationCancel',
  'hr.attendance.review': 'checkInReview',
  // FN1 proformas and payment milestones.
  'finance.proforma.issue': 'proformaIssue',
  'finance.proforma.cancel': 'proformaCancel',
  'finance.milestone.plan': 'milestonesPlan',
  'finance.milestone.plan_confirmed': 'milestonesPlanConfirmed',
  'finance.milestone.waive': 'milestoneWaive',
  'finance.milestone.let_go': 'milestoneLetGo',
  // TC3 reconciliation
  'finance.recon.match': 'reconMatch',
  'finance.recon.link': 'reconLink',
  'finance.recon.unlink': 'reconUnlink',
  'finance.recon.link_rest': 'reconLinkRest',
  'finance.order.money.settle': 'moneySettle',
  'finance.order.money.unsettle': 'moneyUnsettle',
  'finance.order.never_invoiced': 'neverInvoiced',
  'finance.terms.publish': 'paymentTermsPublish',
  'finance.proforma.pdf.attach': 'proformaPdfAttach',
  'finance.order.settle_cancelled': 'orderFinanceSettled',
  'finance.order.follow': 'orderFollowed',
  // FN4 stock valuation reconciliation.
  'finance.stock_valuation.record': 'stockValuationRecord',
  'finance.stock_valuation.revise': 'stockValuationRevise',
  // FN3 collections.
  'finance.reminder.send': 'paymentReminderSend',
  'finance.ageing.export': 'ageingExport',
  // RP1a the report library.
  'reports.report.export': 'reportExport',
  // H4 a stock report downloaded.
  'inventory.report.export': 'inventoryReportExport',
  // J1 projects
  'projects.project.draft': 'projectDraft',
  'projects.project.create': 'projectCreate',
  'projects.milestone.complete': 'milestoneComplete',
  'projects.project.hold': 'projectHold',
  'projects.project.resume': 'projectResume',
  'projects.project.complete': 'projectComplete',
  'projects.project.cancel': 'projectCancel',
  'projects.project.assign': 'projectAssign',
  'projects.template.publish': 'projectStepsPublish',
  'projects.project.cancel_for_order': 'projectCancelForOrder',
  // J5 scheduling board
  'projects.slot.propose': 'slotPropose',
  'projects.slot.confirm': 'slotConfirm',
  'projects.slot.move': 'slotMove',
  'projects.slot.cancel': 'slotCancel',
  'projects.slot.done': 'slotDone',
  'projects.crew.save': 'crewSave',
  'projects.unavailability.record': 'unavailabilityRecord',
  'projects.unavailability.record_leave': 'unavailabilityRecordLeave',
  'projects.unavailability.record_person_leave': 'unavailabilityRecordLeave',
  'projects.unavailability.settle_leave': 'unavailabilityRecordLeave',
  'projects.unavailability.remove': 'unavailabilityRemove',
  // F3 field jobs in the app
  'projects.survey.save': 'surveySave',
  'projects.survey.submit': 'surveySubmit',
  'projects.survey.photo.add': 'surveyPhotoAdd',
  'projects.survey.photo.remove': 'surveyPhotoRemove',
  'projects.handover.sign': 'handoverSign',
  // J4 PM Surya Ghar and subsidy gates
  'projects.subsidy.open': 'subsidyOpen',
  'projects.subsidy.application.update': 'subsidyApplicationUpdate',
  'projects.subsidy.load.enhance': 'subsidyLoadEnhance',
  'projects.subsidy.survey.complete': 'subsidySurveyComplete',
  'projects.subsidy.load.sanction': 'subsidyLoadSanction',
  'projects.subsidy.registration.approve': 'subsidyRegistrationApprove',
  'projects.subsidy.feasibility.approve': 'subsidyFeasibilityApprove',
  'projects.subsidy.agreement.sign': 'subsidyAgreementSign',
  'projects.subsidy.material.deliver': 'subsidyMaterialDeliver',
  'projects.subsidy.installation.complete': 'subsidyInstallationComplete',
  'projects.subsidy.qc.signoff': 'subsidyQcSignoff',
  'projects.subsidy.net_meter.install': 'subsidyNetMeterInstall',
  'projects.subsidy.credit': 'subsidyCredit',
  'projects.subsidy.cancel': 'subsidyCancel',
  'projects.subsidy.gate.submit': 'subsidyGateSubmit',
  'projects.subsidy.gate.resubmit': 'subsidyGateResubmit',
  'projects.subsidy.gate.approve': 'subsidyGateApprove',
  'projects.subsidy.gate.reject': 'subsidyGateReject',
  // J10 DISCOM packs
  'projects.subsidy.pack.prepare': 'discomPackPrepare',
  'projects.subsidy.pack.attach': 'discomPackAttach',
  // J9 visit booking
  'projects.visit.bind': 'visitBind',
  'projects.visit.book': 'visitBook',
  'projects.visit.offer': 'visitOffer',
  'projects.visit.propose': 'visitPropose',
  'projects.visit.remind': 'visitRemind',
  // J11 handover, warranty and the CMC register
  'projects.handover.kit.prepare': 'handoverKitPrepare',
  'projects.handover.kit.attach': 'handoverKitAttach',
  'projects.cmc.renew': 'cmcRenew',
  'projects.cmc.remind': 'cmcRemind',
  // J2 customer loans
  'crm.loan.create': 'loanCreate',
  'crm.loan.sanction': 'loanSanction',
  'crm.loan.disburse': 'loanDisburse',
  'crm.loan.reject': 'loanReject',
  'crm.loan.gates.waive': 'loanGatesWaive',
  'crm.lender.create': 'lenderCreate',
  'crm.lender.update': 'lenderUpdate',
  // HP1 in-app help and feedback
  'help.feedback.submit': 'feedbackSubmit',
  'help.guide.request': 'guideRequest',
  // DP1 privacy rights
  'privacy.request.log': 'privacyRequestLog',
  'privacy.request.start': 'privacyRequestStart',
  'privacy.request.answer': 'privacyRequestAnswer',
  'privacy.request.refuse': 'privacyRequestRefuse',
  'privacy.request.export': 'privacyRequestExport',
  'privacy.request.erase': 'privacyRequestErase',
  'privacy.request.item.choose': 'privacyItemChoose',
  'privacy.request.copy_chat.choose': 'privacyCopyChatChoose',
  'privacy.export.record': 'privacyExportRecord',
  'privacy.export.expire': 'privacyExportExpire',
  'privacy.files.purge': 'privacyFilesPurge',
  'privacy.incident.record': 'privacyIncidentRecord',
  'privacy.incident.notify': 'privacyIncidentNotify',
  'privacy.incident.note': 'privacyIncidentNote',
  'privacy.incident.close': 'privacyIncidentClose',
  'privacy.contact.set': 'privacyContactSet',
  // HR3 incentives
  'hr.incentive.rule.publish': 'incentiveRulePublish',
  'hr.incentive.rule.archive': 'incentiveRuleArchive',
  'hr.incentive.rule.resume': 'incentiveRuleResume',
  'hr.incentive.close': 'incentiveClose',
  'hr.incentive.release': 'incentiveRelease',
  'hr.incentive.withdraw': 'incentiveWithdraw',
  'hr.incentive.cancel_order': 'incentiveCancelOrder',
  'hr.incentive.copy_partner': 'incentiveCopyPartner',
  'hr.incentive.confirm_month': 'incentiveConfirmMonth',
  'hr.incentive.cancel': 'incentiveCancel',
  // HR4 the monthly sheet for the CA
  'hr.salary_sheet.issue': 'salarySheetIssue',
  'hr.salary_sheet.file.record': 'salarySheetFileRecord',
  'hr.salary_sheet.download': 'salarySheetDownload',
  // J7 document collection on WhatsApp
  'documents.request.create': 'documentRequestCreate',
  'documents.request.deliver': 'documentRequestDeliver',
  'documents.intake.receive': 'documentIntakeReceive',
  'documents.intake.scan': 'documentIntakeScan',
  'documents.intake.mask': 'documentIntakeMask',
  'documents.intake.classify': 'documentIntakeClassify',
  'documents.trial.set': 'documentTrialSet',
  'documents.intake.file': 'documentIntakeFile',
  'documents.intake.reject': 'documentIntakeReject',
  'documents.intake.view': 'documentIntakeView',
  // J6 QC checklists, inspections and cost lines
  'projects.checklist.publish': 'checklistPublish',
  'projects.qc.submit': 'qcSubmit',
  'projects.qc.signoff': 'qcSignoff',
  'projects.qc.reject': 'qcReject',
  'projects.cost.add': 'costAdd',
  'projects.cost.reverse': 'costReverse',
  // AG2 the Project Orchestrator: a late step raised and marked not needed.
  'projects.sla.alert': 'slaAlert',
  'projects.sla.dismiss': 'slaDismiss',
} as const;

export type ActionKey = (typeof ACTIONS)[keyof typeof ACTIONS] | 'other';

/** The filter's choices: every recorded action with a name, in the order of the catalogue. */
export const ACTION_FILTERS = Object.entries(ACTIONS).map(([command, key]) => ({ command, key }));

/** The catalogue key naming a recorded action; `other` for one without a name yet. */
export function actionKey(command: string): ActionKey {
  return (ACTIONS as Record<string, ActionKey | undefined>)[command] ?? 'other';
}

/**
 * Every event the system sends on, by the key of its name under `activity.events`. Typed against
 * the event catalogue, so a new event without a name fails the typecheck.
 */
const EVENT_NAMES = {
  'org.entity.updated': 'entityUpdated',
  'crm.lead.created': 'leadCreated',
  'crm.lead.attached': 'leadAttached',
  'crm.duplicate.found': 'duplicateFound',
  'crm.opportunity.stage_moved': 'opportunityStageMoved',
  'crm.opportunity.assigned': 'opportunityAssigned',
  'crm.enquiry.routed': 'enquiryRouted',
  'crm.opportunity.nurtured': 'opportunityNurtured',
  'crm.opportunity.reopened': 'opportunityReopened',
  'crm.opportunity.won': 'opportunityWon',
  'crm.opportunity.lost': 'opportunityLost',
  'crm.sizing.recorded': 'sizingRecorded',
  'pricing.price.changed': 'priceChanged',
  'pricing.list.created': 'priceListCreated',
  'pricing.list.approved': 'priceListApproved',
  'pricing.list.archived': 'priceListArchived',
  'catalogue.item.created': 'itemCreated',
  // H1 stock ledger
  'inventory.stock.moved': 'stockMoved',
  // HR1 people and leave
  'hr.leave.approved': 'leaveApproved',
  'hr.leave.changed': 'leaveChanged',
  'hr.employee.sign_in_changed': 'staffSignInChanged',
  'hr.employee.left': 'staffLeft',
  'hr.employee.reinstated': 'staffBack',
  'projects.visit_people.changed': 'visitPeopleChanged',
  'catalogue.item.updated': 'itemUpdated',
  'catalogue.item.archived': 'itemArchived',
  'catalogue.kit.created': 'kitCreated',
  'catalogue.kit.updated': 'kitUpdated',
  'catalogue.kit.archived': 'kitArchived',
  'catalogue.pump_curve.set': 'pumpCurveSet',
  'auth.session.revoked': 'sessionRevoked',
  'admin.user.invited': 'userInvited',
  'admin.user.suspended': 'userSuspended',
  'admin.user.two_factor_reset': 'twoFactorReset',
  'admin.user.reactivated': 'userReactivated',
  'admin.user.roles_changed': 'userRolesChanged',
  'admin.team.created': 'teamCreated',
  'admin.team.renamed': 'teamRenamed',
  'admin.team.archived': 'teamArchived',
  'admin.role.permissions_changed': 'rolePermissionsChanged',
  'imports.job.committed': 'importCommitted',
  'imports.job.failed': 'importFailed',
  'imports.job.rolled_back': 'importRolledBack',
  // vs-buying
  'imports.job.discarded': 'importDiscarded',
  'platform.probe.requested': 'deliveryCheckRequested',
  'files.file.uploaded': 'fileUploaded',
  'print.document.requested': 'documentRequested',
  // Q1 labels
  'print.labels.requested': 'labelsRequested',
  'sales.quote.created': 'quoteCreated',
  'sales.quote.sent': 'quoteSent',
  'sales.quote.superseded': 'quoteSuperseded',
  'sales.quote.withdrawn': 'quoteWithdrawn',
  'sales.quote.expired': 'quoteExpired',
  'knowledge.file.index_requested': 'knowledgeIndexRequested',
  'knowledge.playbook.changed': 'playbookChanged',
  'messaging.message.requested': 'whatsappRequested',
  'messaging.message.received': 'whatsappReceived',
  'messaging.button.pressed': 'whatsappButtonPressed',
  'calls.dial.completed': 'dialCompleted',
  'calls.transcript.requested': 'callTranscriptRequested',
  'agents.brief.requested': 'copilotBriefRequested',
  // AU1
  'agents.action.executed': 'agentActionExecuted',
  'agents.autonomy.demoted': 'agentAutonomyDemoted',
  // AG3
  'agents.briefing.recorded': 'chiefBriefingRecorded',
  'calls.inbound.ringing': 'inboundRinging',
  'calls.missed.recorded': 'missedCallRecorded',
  'sales.quote.accepted': 'quoteAccepted',
  'sales.order.created': 'orderCreated',
  'sales.order.confirmed': 'orderConfirmed',
  'sales.order.credit_held': 'orderCreditHeld',
  'sales.order.credit_released': 'orderCreditReleased',
  'sales.order.cancelled': 'orderCancelled',
  'sales.commission.accrued': 'commissionAccrued',
  // U1 vendors and supplier quotes.
  'procurement.vendor.created': 'vendorCreated',
  'procurement.vendor.updated': 'vendorUpdated',
  'procurement.vendor.archived': 'vendorArchived',
  'procurement.quote.recorded': 'vendorQuoteRecorded',
  'procurement.quote.withdrawn': 'vendorQuoteWithdrawn',
  // R3 warranty claims
  'inventory.warranty.raised': 'warrantyRaised',
  'inventory.warranty.serial_identified': 'warrantySerialIdentified',
  'inventory.warranty.rejected': 'warrantyRejected',
  'inventory.warranty.closed': 'warrantyClosed',
  'inventory.warranty.replaced': 'warrantyReplaced',
  'inventory.warranty.rma_raised': 'warrantyRmaRaised',
  // U2 purchase orders and goods receipt.
  'procurement.po.drafted': 'purchaseOrderDrafted',
  'procurement.po.approved': 'purchaseOrderApproved',
  'procurement.po.sent': 'purchaseOrderSent',
  'procurement.po.cancelled': 'purchaseOrderCancelled',
  'procurement.po.closed': 'purchaseOrderClosed',
  'procurement.receipt.posted': 'goodsReceiptPosted',
  'procurement.receipt.reversed': 'goodsReceiptReversed',
  // FN1 proformas and payment milestones.
  'finance.proforma.issued': 'proformaIssued',
  'finance.proforma.cancelled': 'proformaCancelled',
  'finance.milestones.planned': 'milestonesPlanned',
  'finance.milestone.waived': 'milestoneWaived',
  'finance.milestone.let_go': 'milestoneLetGo',
  'finance.terms.published': 'paymentTermsPublished',
  'finance.milestones.plan_failed': 'milestonesPlanFailed',
  // H2 reservations
  'inventory.reservation.filled': 'reservationFilled',
  'inventory.reservation.extended': 'reservationExtended',
  'inventory.reservation.released': 'reservationReleased',
  'inventory.reservation.moved': 'reservationMoved',
  'inventory.reservation.lapsed': 'reservationLapsed',
  'inventory.reservation.expiring': 'reservationExpiring',
  // D2 dispatch
  'inventory.dispatch.readied': 'dispatchReadied',
  'inventory.dispatch.departed': 'dispatchDeparted',
  'inventory.eway.alert': 'ewayAlert',
  'inventory.dispatch.delivered': 'dispatchDelivered',
  'inventory.dispatch.cancelled': 'dispatchCancelled',
  // R2 returns and the surplus pool
  'inventory.return.received': 'returnReceived',
  'inventory.return.answered': 'returnAnswered',
  'inventory.return.closed': 'returnClosed',
  'inventory.return.sent': 'returnSent',
  'inventory.return.cancelled': 'returnCancelled',
  'inventory.surplus.logged': 'surplusLogged',
  'inventory.surplus.reused': 'surplusReused',
  'inventory.surplus.scrapped': 'surplusScrapped',
  // J1 projects
  'projects.project.drafted': 'projectDrafted',
  'projects.project.milestone_completed': 'milestoneCompleted',
  'projects.project.held': 'projectHeld',
  'projects.project.completed': 'projectCompleted',
  'projects.project.cancelled': 'projectCancelled',
  'projects.project.order_cancelled': 'projectOrderCancelled',
  'projects.project.site_missing': 'projectSiteMissing',
  // J4 PM Surya Ghar and subsidy gates
  'projects.subsidy.opened': 'subsidyOpened',
  'projects.subsidy.stage_moved': 'subsidyStageMoved',
  'projects.subsidy.gate_submitted': 'subsidyGateSubmitted',
  'projects.subsidy.gate_approved': 'subsidyGateApproved',
  'projects.subsidy.gate_rejected': 'subsidyGateRejected',
  // J2 customer loans
  'crm.loan.created': 'loanCreated',
  'crm.loan.sanctioned': 'loanSanctioned',
  'crm.loan.disbursed': 'loanDisbursed',
  'crm.loan.rejected': 'loanRejected',
  'crm.loan.gates_released': 'loanGatesReleased',
  // HP1 in-app help and feedback
  'help.feedback.submitted': 'feedbackSubmitted',
  // DP1 privacy rights
  'privacy.export.requested': 'privacyExportRequested',
  'privacy.files.erased': 'privacyFilesErased',
  // J7 document collection on WhatsApp
  'documents.request.created': 'documentRequestCreated',
  'messaging.media.checked': 'whatsappMediaChecked',
  'documents.intake.rejected': 'documentIntakeRejected',
  // J6 QC inspections
  'projects.qc.submitted': 'qcSubmitted',
  'projects.qc.signed_off': 'qcSignedOff',
  'projects.qc.rejected': 'qcRejected',
  // J11 handover, warranty and the CMC register
  'projects.project.handed_over': 'projectHandedOver',
  'projects.handover.kit_ready': 'handoverKitReady',
  'projects.cmc.reminder_due': 'cmcReminderDue',
  // J9 visit booking
  'projects.visit.booked': 'visitBooked',
  // AG2 the Project Orchestrator
  'projects.sla.alerted': 'slaAlerted',
  // F5: a confirmed visit cancelled, told to its people.
  'projects.visit.cancelled': 'visitCancelled',
  // The visits' fix round: a visit taken from people or joined by them; leave over a booked visit.
  'projects.visit.people_changed': 'visitGivenOrTaken',
  'projects.visit.person_away': 'visitPersonAway',
  // TC3 reconciliation
  'tally.batch.ingested': 'tallyBatchIngested',
  'tally.vouchers.tombstoned': 'tallyVouchersTombstoned',
  'finance.order.paid': 'orderPaid',
  // HR3
  'finance.order.unpaid': 'orderUnpaid',
} as const satisfies Record<EventType, string>;

export type EventNameKey = (typeof EVENT_NAMES)[EventType];

/** The catalogue key naming an event type; undefined for a type the catalogue does not know. */
export function eventNameKey(type: string): EventNameKey | undefined {
  return isNamedEvent(type) ? EVENT_NAMES[type] : undefined;
}

/**
 * The names are keyed by every event type and no other (the `satisfies` above), so a name here
 * means a type of the catalogue; the catalogue itself, with its schemas, stays off the browser.
 */
function isNamedEvent(type: string): type is EventType {
  return Object.hasOwn(EVENT_NAMES, type);
}

/** A value of a change, as the detail sheet shows it. */
export type ChangeValue =
  | { kind: 'empty' }
  | { kind: 'text'; text: string }
  | { kind: 'number'; value: number }
  | { kind: 'yesNo'; value: boolean }
  | { kind: 'money'; amount: string }
  | { kind: 'time'; iso: string }
  | { kind: 'userStatus'; value: string }
  | { kind: 'theme'; value: string }
  | { kind: 'contrast'; value: string }
  | { kind: 'role'; value: string }
  | {
      kind: 'viewSettings';
      /** How many columns the view hides. */
      hidden: number;
      /** How many columns it filters on. */
      filters: number;
      sorted: boolean;
      density: string;
    }
  | { kind: 'endReason'; value: string }
  | { kind: 'roles'; roles: { entityId: number; roleKey: string; team: string | null }[] }
  | { kind: 'grants'; grants: { permission: string; scope: string }[] }
  | { kind: 'date'; iso: string }
  | { kind: 'percent'; value: string }
  | { kind: 'code'; group: CodeGroup; value: string }
  /** The lead details a stage requires before a lead leaves it. */
  | { kind: 'stageFields'; fields: string[] }
  /** Several codes of one group, such as the reasons a sizing is outside its limits. */
  | { kind: 'codes'; group: CodeGroup; values: string[] }
  | {
      kind: 'specs';
      /** An item's specifications in the order they were recorded, each a number or a code. */
      entries: { key: string; value: string | number }[];
    }
  | {
      kind: 'mapping';
      /** Each lead field filled from a column of the file. */
      columns: { field: string; column: string }[];
      /** Each lead field given one value for every row. */
      defaults: { field: string; value: string }[];
    };

/**
 * Coded values the sheet reads through a catalogue of their own (the component knows which),
 * falling back to the code in plain words for a value the catalogue does not name yet.
 */
const CODE_GROUPS = [
  'state',
  'leadState',
  'taskState',
  'agentActionState',
  'duplicateState',
  'importState',
  'quoteState',
  'lostReason',
  'nurtureReason',
  'importKind',
  'fileType',
  'segment',
  'errorCode',
  'signInDetail',
  'method',
  'eventType',
  'screen',
  'nextAction',
  'scoreFactor',
  'commissionBasis',
  'sizingKind',
  'sizingReason',
  'taskKind',
  'accountType',
  'contactRole',
  'language',
  'siteType',
  'consentChannel',
  'consentPurpose',
  'consentSource',
  'webhookProvider',
  'itemCategory',
  'itemUnit',
  'priceTier',
  'fileStatus',
  'filePurpose',
  'contentType',
  'scanVerdict',
  'sanitising',
  'scanStatus',
  'documentType',
  'duplicateReason',
  'orderState',
  'acceptedVia',
  'commissionState',
  'agent',
  'agentAction',
  'autonomy',
  'runOutcome',
  'agentFilterReason',
  // AU1
  'agentDemotionCause',
  'knowledgeState',
  'knowledgeSensitivity',
  'knowledgeSource',
  'playbookType',
  'playbookAudience',
  'playbookState',
  'playbookResolution',
  'targetScope',
  'targetMetric',
  'targetPeriod',
  'channelKind',
  'whatsappMessageKind',
  'whatsappHandler',
  'whatsappHandoffReason',
  'feature',
  'whatsappTemplateCategory',
  'whatsappTemplateStatus',
  'whatsappTemplatePurpose',
  'whatsappMilestone',
  'quoteSendChannel',
  'leadChannel',
  'ingestOutcome',
  'ingestAssignee',
  'sourceProvider',
  'callPurpose',
  'callStatus',
  'transcriptFailure',
  'copilotNoteKind',
  'templateOccasion',
  'inboundLine',
  'voiceMode',
  // J1 projects
  'projectState',
  'projectFlow',
  'milestoneState',
  'subsidyScheme',
  // H1 stock ledger
  'hubKind',
  'binKind',
  'stockReason',
  // J3 customer documents and requirements
  'documentKind',
  'documentRequirement',
  'documentStep',
  'documentState',
  // R3 warranty claims
  'warrantyClaimState',
  'warrantySettlement',
  // TC2 Tally ingest
  'tallyAlert',
  'tallySnapshotState',
  // TC3 reconciliation
  'voucherState',
  'paymentMilestoneState',
  'reconMethod',
  'reconRef',
  'reconUndo',
  // U2 purchase orders
  'purchaseOrderState',
  'receiptState',
  'poSentVia',
  // HR1 people and leave
  'leaveState',
  'leaveMovementKind',
  // F4 attendance and expense capture
  'attendanceType',
  'attendanceSiteKind',
  'expenseClaimState',
  'weekday',
  'bankPart',
  // HR2 attendance review and regularisation
  'regularisationState',
  'checkInReview',
  // H2 reservations
  'reservationState',
  // VC1 Voice Command mode
  'voiceCommandState',
  // D2 dispatch
  'dispatchState',
  'dispatchKind',
  // R2 returns and the surplus pool
  'returnState',
  'returnKind',
  'returnDecision',
  'returnAnswer',
  'surplusState',
  // J2 customer loans
  'loanState',
  'loanDispatchGate',
  // Q1 labels
  'labelKind',
  // J6 QC and cost lines
  'qcInspectionState',
  'costLineKind',
  'vendorKind',
  // FN3: whose outstanding an ageing export covered.
  'ageingKind',
  // RP1a: which report a download was, and how it was grouped.
  'reportKey',
  'reportGroup',
  // H4: which stock report a download was, and which view of purchase orders.
  'inventoryReport',
  'poReportView',
  // J5 scheduling board
  'slotState',
  'awayKind',
  // HP1: the screen feedback is about, a menu item's id.
  'helpScreen',
  // DP1 privacy rights
  'privacyRequestKind',
  'privacySubjectKind',
  'privacyRequestState',
  'privacyItemKind',
  'privacyItemChoice',
  // F3 site surveys
  'surveyState',
  // J7 document collection on WhatsApp
  'documentIntakeState',
  'documentReviewReason',
  // J4 PM Surya Ghar and subsidy gates
  'subsidyStage',
  'subsidyGate',
  'subsidyGateState',
  // AG2 the Project Orchestrator
  'slaDismissReason',
  // J11 the CMC register
  'cmcState',
] as const;
export type CodeGroup = (typeof CODE_GROUPS)[number];
const IS_CODE: ReadonlySet<string> = new Set(CODE_GROUPS);

/** HR1: a shift's days off as the audit trail records them, the ISO day numbers as text. */
export const WEEKDAY_CODES = ['1', '2', '3', '4', '5', '6', '7'] as const;

/** How a sign-in went, as the sign-in hook records it (`apps/web/src/auth/create-auth.ts`). */
export const SIGN_IN_DETAILS = ['locked', 'inactive', 'code_required', 'complete'] as const;
/** What confirmed a sign-in: the authenticator app or a backup code. */
export const CONFIRM_METHODS = ['totp', 'backup_code'] as const;

/**
 * The fields with a name on screen, in the order they are listed, and how their values read:
 * every field a command or a sign-in event writes to the audit trail other than ids, which is
 * every command's `auditFields` and the auth events' allow-lists (a test reads both). Pairs rather
 * than an object, so no source line reads like a domain error's reason.
 */
const FIELD_KINDS = [
  // People, companies, prices, devices and new leads
  ['displayName', 'text'],
  ['email', 'text'],
  ['phone', 'text'],
  ['status', 'userStatus'],
  ['entityRoles', 'roles'],
  ['bosRole', 'role'],
  ['revokedSessions', 'number'],
  ['leftTeams', 'number'],
  ['personLeft', 'yesNo'],
  // Role permissions
  ['grants', 'grants'],
  ['customisedAt', 'time'],
  ['holders', 'number'],
  ['twoFactorEnabled', 'yesNo'],
  ['theme', 'theme'],
  ['contrast', 'contrast'],
  // Saved list views
  ['screen', 'screen'],
  ['settings', 'viewSettings'],
  ['brandName', 'text'],
  ['upiId', 'text'],
  ['gstin', 'text'],
  ['stateCode', 'text'],
  ['addressLine1', 'text'],
  ['addressLine2', 'text'],
  ['city', 'text'],
  ['pin', 'text'],
  ['website', 'text'],
  ['bankRecorded', 'yesNo'],
  ['bankParts', 'bankParts'],
  ['price', 'money'],
  ['reason', 'text'],
  ['revokedAt', 'time'],
  // An office computer that reads Tally: which one, and when it was stopped.
  ['computer', 'text'],
  ['stoppedAt', 'time'],
  ['revokedReason', 'endReason'],
  ['existingAccount', 'yesNo'],
  ['consent', 'recorded'],
  ['attached', 'yesNo'],
  // Sign-in
  ['detail', 'signInDetail'],
  ['method', 'method'],
  ['revokeOtherSessions', 'yesNo'],
  // Lead moves
  ['state', 'state'],
  ['lockedUntil', 'time'],
  ['isConverter', 'yesNo'],
  ['presence', 'text'],
  ['maxOpen', 'number'],
  ['languages', 'text'],
  ['segments', 'text'],
  ['handover', 'yesNo'],
  ['lostReason', 'lostReason'],
  ['nurtureReason', 'nurtureReason'],
  // Sizing
  ['sizingKind', 'sizingKind'],
  ['inBounds', 'yesNo'],
  ['sizingReasons', 'sizingReasons'],
  ['engineVersion', 'text'],
  // Tasks
  ['taskKind', 'taskKind'],
  ['title', 'text'],
  ['dueAt', 'time'],
  ['doneAt', 'time'],
  // Tags
  ['archivedAt', 'time'],
  // Customers
  ['accountType', 'accountType'],
  ['billingStateCode', 'text'],
  ['contactRole', 'contactRole'],
  ['preferredLanguage', 'language'],
  ['phones', 'text'],
  ['primaryPhone', 'text'],
  ['siteType', 'siteType'],
  ['address', 'text'],
  ['village', 'text'],
  ['tehsil', 'text'],
  ['district', 'text'],
  ['lat', 'text'],
  ['lng', 'text'],
  // Consents
  ['channel', 'consentChannel'],
  ['consentPurpose', 'consentPurpose'],
  ['source', 'consentSource'],
  ['textVersion', 'text'],
  ['givenAt', 'time'],
  ['withdrawnAt', 'time'],
  ['evidence', 'yesNo'],
  // A company's numbers (org.channel.set) and a phone's do-not-disturb check
  ['channelKind', 'channelKind'],
  ['channelNumber', 'text'],
  ['providerRef', 'text'],
  ['dltHeader', 'text'],
  ['verified', 'yesNo'],
  ['isDnd', 'yesNo'],
  ['dndCheckedAt', 'time'],
  // WhatsApp (docs/03-roadmap-appendix/phase2.md §6.1)
  ['messageKind', 'whatsappMessageKind'],
  ['templateName', 'text'],
  ['draftedByAssistant', 'yesNo'],
  ['handledBy', 'whatsappHandler'],
  ['handoffReason', 'whatsappHandoffReason'],
  ['templateCategory', 'whatsappTemplateCategory'],
  ['templateStatus', 'whatsappTemplateStatus'],
  ['templatePurpose', 'whatsappTemplatePurpose'],
  ['milestone', 'whatsappMilestone'],
  ['milestoneActive', 'yesNo'],
  ['matched', 'yesNo'],
  ['optedOutAt', 'time'],
  ['consentsWithdrawn', 'number'],
  // Tax
  ['hsn', 'text'],
  ['segment', 'segment'],
  ['ratePct', 'percent'],
  ['goodsSharePct', 'percent'],
  ['servicesSharePct', 'percent'],
  ['goodsRatePct', 'percent'],
  ['servicesRatePct', 'percent'],
  ['effectiveFrom', 'date'],
  ['effectiveTo', 'date'],
  ['lastDay', 'date'],
  ['takenBackReason', 'text'],
  ['sourceRef', 'text'],
  // Catalogue and price lists
  ['sku', 'text'],
  ['itemName', 'text'],
  ['kitName', 'text'],
  ['category', 'itemCategory'],
  ['unit', 'itemUnit'],
  ['isSerialTracked', 'yesNo'],
  ['isDcr', 'yesNo'],
  ['almmRef', 'text'],
  ['warrantyMonths', 'number'],
  ['supplierWarrantyMonths', 'number'],
  ['barcode', 'text'],
  ['purchaseUnit', 'itemUnit'],
  ['purchaseUnitFactor', 'text'],
  ['serialPattern', 'text'],
  ['isStocked', 'yesNo'],
  ['specs', 'specs'],
  ['isActive', 'yesNo'],
  ['components', 'listCount'],
  ['points', 'listCount'],
  ['tierCode', 'priceTier'],
  ['version', 'number'],
  ['prices', 'number'],
  ['approvedAt', 'time'],
  // Hubs, bins and stock moved by hand (H1)
  ['hubCode', 'text'],
  ['hubName', 'text'],
  ['hubKind', 'hubKind'],
  ['hubAddress', 'text'],
  ['hubStateCode', 'text'],
  ['hubPinCode', 'text'],
  ['hubPinCodes', 'text'],
  ['binCode', 'text'],
  ['binKind', 'binKind'],
  ['stockReason', 'stockReason'],
  ['quantity', 'number'],
  ['serialNo', 'text'],
  ['adjustNote', 'text'],
  // Stock counts (H3)
  ['countScope', 'text'],
  ['serialsCounted', 'number'],
  ['countNote', 'text'],
  // Reservations (H2)
  ['reservationState', 'reservationState'],
  ['expiresAt', 'time'],
  ['extendReason', 'text'],
  ['releaseReason', 'text'],
  ['filled', 'number'],
  ['lapsed', 'number'],
  ['reminded', 'number'],
  // Dispatches (D2)
  ['dispatchState', 'dispatchState'],
  ['dispatchKind', 'dispatchKind'],
  ['dispatchNo', 'number'],
  ['challanNo', 'text'],
  ['vehicleNo', 'text'],
  ['packageCount', 'number'],
  ['ewayBillNo', 'text'],
  ['ewayValidUntil', 'time'],
  ['alerted', 'number'],
  // Returns and leftover stock (R2)
  ['returnState', 'returnState'],
  ['returnKind', 'returnKind'],
  ['returnNo', 'number'],
  ['returnReason', 'text'],
  ['returnDecision', 'returnDecision'],
  ['returnAnswer', 'returnAnswer'],
  ['surplusState', 'surplusState'],
  ['scrapReason', 'text'],
  // QR labels printed (Q1)
  ['labelKind', 'labelKind'],
  ['labelCount', 'number'],
  ['labelNote', 'text'],
  // FN3: an ageing view exported.
  ['ageingKind', 'ageingKind'],
  ['rowCount', 'number'],
  // RP1a: a report downloaded, with its period and grouping.
  ['report', 'reportKey'],
  ['from', 'date'],
  ['to', 'date'],
  ['groupBy', 'reportGroup'],
  // H4: a stock report downloaded, with its filters and whether values were in it.
  ['inventoryReport', 'inventoryReport'],
  ['hubId', 'recorded'],
  ['belowReorder', 'yesNo'],
  ['noMovement', 'yesNo'],
  ['movementReason', 'stockReason'],
  ['ordersView', 'poReportView'],
  ['withValues', 'yesNo'],
  // Imports
  ['kind', 'importKind'],
  ['name', 'text'],
  ['format', 'fileType'],
  ['mapping', 'mapping'],
  ['totalRows', 'number'],
  ['validRows', 'number'],
  ['invalidRows', 'number'],
  ['skippedRows', 'number'],
  ['suggested', 'number'],
  ['linked', 'number'],
  ['companies', 'number'],
  ['batch', 'number'],
  ['fromRow', 'number'],
  ['toRow', 'number'],
  ['rows', 'number'],
  ['skipped', 'number'],
  ['expiryRefused', 'errorCode'],
  ['committedRows', 'number'],
  ['batches', 'number'],
  ['rolledBackRows', 'number'],
  // vs-buying
  ['clearedRows', 'number'],
  ['archived', 'number'],
  ['kept', 'number'],
  ['failedBatch', 'number'],
  ['failedRow', 'number'],
  ['refusedRows', 'number'],
  ['heldBackRows', 'number'],
  ['errorCode', 'errorCode'],
  // Messages the system sends on
  ['eventType', 'eventType'],
  ['attempts', 'number'],
  ['deadLetteredAt', 'time'],
  ['requestedAt', 'time'],
  // Messages other systems send in (P5)
  ['provider', 'webhookProvider'],
  ['failed', 'yesNo'],
  // Pipelines, call outcomes, scoring and referrals
  ['lockHours', 'number'],
  ['firstContactSlaMinutes', 'number'],
  ['position', 'number'],
  ['requiredFields', 'stageFields'],
  ['key', 'number'],
  ['label', 'text'],
  ['nextAction', 'nextAction'],
  ['factor', 'scoreFactor'],
  ['scorePoints', 'number'],
  ['score', 'number'],
  ['code', 'text'],
  ['codeActive', 'yesNo'],
  ['basis', 'commissionBasis'],
  ['amount', 'text'],
  // Calls
  ['callOutcome', 'text'],
  ['attemptNo', 'number'],
  ['durationSeconds', 'number'],
  // Click-to-dial calls and their recordings
  ['callPurpose', 'callPurpose'],
  ['numberSeries', 'text'],
  ['callStatus', 'callStatus'],
  ['endedAt', 'time'],
  ['listenedAt', 'time'],
  ['dialPhone', 'text'],
  // The Caller Co-pilot's notes and the WhatsApp follow-ups it proposes
  ['noteKind', 'copilotNoteKind'],
  // The Chief of Staff's morning briefing (AG3)
  ['briefingDate', 'date'],
  ['checks', 'number'],
  ['narrativeLength', 'number'],
  ['copilotBriefRequested', 'yesNo'],
  ['transcriptFailure', 'transcriptFailure'],
  ['transcriptRetried', 'yesNo'],
  ['occasion', 'templateOccasion'],
  // Calls customers made to the companies' lines (T4)
  ['inboundLine', 'inboundLine'],
  ['customersMatched', 'number'],
  ['personRung', 'yesNo'],
  // Uploaded files and their checks
  ['fileStatus', 'fileStatus'],
  ['purpose', 'filePurpose'],
  ['contentType', 'contentType'],
  ['size', 'number'],
  ['verdict', 'scanVerdict'],
  ['sanitising', 'sanitising'],
  ['regionsMasked', 'number'],
  ['rejectReason', 'errorCode'],
  ['scanStatus', 'scanStatus'],
  // Printed documents
  ['documentType', 'documentType'],
  // Duplicates and merges
  ['confidence', 'number'],
  ['duplicateReason', 'duplicateReason'],
  ['movedContacts', 'number'],
  ['movedSites', 'number'],
  ['movedRelationships', 'number'],
  ['movedLeads', 'number'],
  ['movedCustomers', 'number'],
  ['movedInboxItems', 'number'],
  ['movedTasks', 'number'],
  ['movedTags', 'number'],
  ['movedConsents', 'number'],
  ['movedActivities', 'number'],
  ['movedOrders', 'number'],
  ['movedPayments', 'number'],
  ['movedLoans', 'number'],
  ['movedProjects', 'number'],
  ['movedDocuments', 'number'],
  ['movedIdentityDocuments', 'number'],
  ['movedProducts', 'number'],
  ['movedClaims', 'number'],
  ['undoneAt', 'time'],
  ['leftOutColumns', 'number'],
  ['maskedValues', 'number'],
  // Retention
  ['anonymisedAt', 'time'],
  ['purgedAt', 'time'],
  ['deletedAt', 'time'],
  // Quotes
  ['quoteNo', 'text'],
  ['lineCount', 'number'],
  ['grandTotal', 'money'],
  ['validUntil', 'time'],
  ['withdrawnReason', 'text'],
  ['sendChannel', 'quoteSendChannel'],
  // Orders, acceptance, dealer credit and commission
  ['acceptedVia', 'acceptedVia'],
  ['soNo', 'text'],
  ['orderState', 'orderState'],
  ['creditHoldReason', 'errorCode'],
  ['creditReleaseReason', 'text'],
  ['cancelReason', 'text'],
  ['released', 'yesNo'],
  ['commissionState', 'commissionState'],
  ['commissionBasis', 'commissionBasis'],
  ['commissionAmount', 'money'],
  ['creditLimit', 'money'],
  ['creditDays', 'number'],
  ['outstanding', 'money'],
  ['oldestUnpaidInvoiceDate', 'date'],
  ['oldestUnpaidInvoiceNo', 'text'],
  ['asOf', 'date'],
  // Targets
  ['targetScope', 'targetScope'],
  ['targetMetric', 'targetMetric'],
  ['targetPeriod', 'targetPeriod'],
  ['startsOn', 'date'],
  ['targetValue', 'number'],
  // Agents and the Agent Inbox
  ['agent', 'agent'],
  ['actionType', 'agentAction'],
  ['autonomy', 'autonomy'],
  ['outcome', 'runOutcome'],
  ['filterReason', 'agentFilterReason'],
  ['edited', 'yesNo'],
  ['dailySpendCap', 'money'],
  // The feature switched on or off (admin.flag.set)
  ['feature', 'feature'],
  ['enabled', 'yesNo'],
  ['voiceStopped', 'yesNo'],
  // AU1 promotion, Automatic and demotion
  ['decided', 'number'],
  ['unedited', 'number'],
  ['editedCount', 'number'],
  ['rejectedCount', 'number'],
  ['uneditedPct', 'percent'],
  ['windowDays', 'number'],
  ['demotionCause', 'agentDemotionCause'],
  ['reversedAt', 'time'],
  ['refusalReason', 'errorCode'],
  // The Knowledge Vault
  ['sensitivity', 'knowledgeSensitivity'],
  ['sourceType', 'knowledgeSource'],
  ['wholeGroup', 'yesNo'],
  ['knowledgeState', 'knowledgeState'],
  ['chunks', 'number'],
  ['replaced', 'number'],
  ['errorReason', 'errorCode'],
  ['transcriptChars', 'number'],
  // The Playbook
  ['directiveType', 'playbookType'],
  ['audience', 'playbookAudience'],
  ['directiveState', 'playbookState'],
  ['fromVaultFile', 'yesNo'],
  ['textChanged', 'yesNo'],
  ['retiredReason', 'text'],
  ['conflictsSettled', 'number'],
  ['resolution', 'playbookResolution'],
  ['resolutionNote', 'text'],
  ['pairs', 'number'],
  ['openConflicts', 'number'],
  ['drafts', 'number'],
  // Ask the Business: what happened, never the question or the answer
  ['askAnswered', 'yesNo'],
  ['citedSources', 'number'],
  ['unsourcedFigures', 'number'],
  ['askMessages', 'number'],
  // Notifications and routed enquiries
  ['note', 'text'],
  ['notices', 'number'],
  ['recorded', 'number'],
  ['removed', 'number'],
  ['read', 'number'],
  ['centreOff', 'number'],
  ['pushOff', 'number'],
  ['quietFrom', 'text'],
  ['quietTo', 'text'],
  // Leads from integrations, lead sources, website keys and qualification facts (I1)
  ['leadChannel', 'leadChannel'],
  ['ingestOutcome', 'ingestOutcome'],
  ['assignedTo', 'ingestAssignee'],
  ['attribution', 'recorded'],
  ['qualification', 'recorded'],
  ['sourceProvider', 'sourceProvider'],
  ['externalId', 'text'],
  ['fieldMap', 'recorded'],
  ['pageTokenSet', 'yesNo'],
  ['messagesReadAgain', 'number'],
  ['keyHint', 'text'],
  ['pumpDepthFt', 'number'],
  ['requiredHp', 'number'],
  ['monthlyBillRupees', 'number'],
  ['roofAreaSqFt', 'number'],
  ['sanctionedLoadKw', 'number'],
  ['discomConsumerNo', 'text'],
  // Talk to Shakti sessions (V2)
  ['mode', 'voiceMode'],
  ['consentRecording', 'yesNo'],
  ['minutes', 'number'],
  // Whole paise, shown as rupees through the money formatter.
  ['costPaise', 'paise'],
  ['turns', 'number'],
  // VC1 Voice Command mode: how many readings a spoken task was filed as (never the words).
  ['readings', 'number'],
  // U1 vendors and supplier quotes (never a rate).
  ['vendorName', 'text'],
  ['pan', 'text'],
  ['paymentTermsDays', 'number'],
  ['leadTimeDays', 'number'],
  ['vendorContacts', 'listCount'],
  ['itemSupplied', 'yesNo'],
  ['vendorItemCode', 'text'],
  ['preferredVendor', 'yesNo'],
  ['quoteValidFrom', 'date'],
  ['restored', 'number'],
  ['quoteValidUntil', 'date'],
  // J3 customer documents and requirements (never a digit of an identity number).
  ['documentKind', 'documentKind'],
  ['requirementKey', 'documentRequirement'],
  ['sensitive', 'yesNo'],
  ['identityNumbers', 'number'],
  ['documentState', 'documentState'],
  ['unfiledReason', 'text'],
  ['stepKey', 'documentStep'],
  ['mandatory', 'yesNo'],
  ['acceptedKinds', 'documentKinds'],
  // J7 document collection on WhatsApp (never the customer's number or the model's words).
  ['requirementKeys', 'documentRequirements'],
  ['intakeState', 'documentIntakeState'],
  ['senderIsCustomer', 'yesNo'],
  ['scanClean', 'yesNo'],
  ['confidencePct', 'percent'],
  ['reviewReason', 'documentReviewReason'],
  ['documentTrial', 'yesNo'],
  ['intakeRejectReason', 'text'],
  // R3 warranty claims (never a cost).
  ['claimNo', 'text'],
  ['claimState', 'warrantyClaimState'],
  ['reportedFault', 'text'],
  ['claimRejectedReason', 'text'],
  ['settlement', 'warrantySettlement'],
  ['supplierRmaRef', 'text'],
  // TC2 Tally ingest: counts and Tally's own names, never an amount.
  ['lastAlterId', 'number'],
  ['vouchersNew', 'number'],
  ['vouchersChanged', 'number'],
  ['vouchersUnchanged', 'number'],
  ['ledgers', 'number'],
  ['guidCount', 'number'],
  ['tombstoned', 'number'],
  ['missing', 'number'],
  ['reappeared', 'number'],
  ['tallyCompany', 'text'],
  ['nextKeyHint', 'text'],
  ['refused', 'number'],
  ['held', 'number'],
  ['alert', 'tallyAlert'],
  // G5: the reading of a Tally company (`tally.company.read_again`).
  ['generation', 'number'],
  // TC4 the connector's releases
  ['releaseVersion', 'text'],
  ['downloadUrl', 'text'],
  ['sha256', 'text'],
  // U2 purchase orders and goods receipt (never a rate or an amount).
  ['poNo', 'text'],
  ['expectedAt', 'date'],
  ['poNotes', 'text'],
  ['poQuantities', 'itemQuantities'],
  ['poRatesChanged', 'itemQuantities'],
  ['sentVia', 'poSentVia'],
  ['closeReason', 'text'],
  ['grnNo', 'text'],
  ['vendorInvoiceNo', 'text'],
  ['vendorInvoiceDate', 'date'],
  ['reverseReason', 'text'],
  ['reorderLevel', 'number'],
  ['reorderQty', 'number'],
  // HR1 people, shifts, holidays and leave (never a phone number)
  ['employeeName', 'text'],
  ['phoneOnRecord', 'yesNo'],
  ['office', 'text'],
  ['joinedOn', 'date'],
  // A J3 requirement's and an HR1 employee's state alike.
  ['active', 'yesNo'],
  ['backFrom', 'date'],
  ['leftOn', 'date'],
  ['shiftName', 'text'],
  ['startTime', 'text'],
  ['endTime', 'text'],
  ['lunchMinutes', 'number'],
  ['graceMinutes', 'number'],
  ['weeklyOffDays', 'weekdays'],
  ['holidayDate', 'date'],
  ['holidayName', 'text'],
  ['leaveTypeName', 'text'],
  ['daysPerYear', 'number'],
  ['carriesForward', 'yesNo'],
  ['paid', 'yesNo'],
  ['fromDate', 'date'],
  ['toDate', 'date'],
  ['leaveDays', 'number'],
  ['decisionNote', 'text'],
  ['decisionNoteGiven', 'yesNo'],
  ['movementKind', 'leaveMovementKind'],
  ['onlyApprover', 'yesNo'],
  ['cancelReasonGiven', 'yesNo'],
  // F4 attendance and expense capture (never a position, never a line's amount)
  ['siteKind', 'attendanceSiteKind'],
  ['radiusMetres', 'number'],
  ['siteInUse', 'yesNo'],
  ['attendanceType', 'attendanceType'],
  ['withinGeofence', 'yesNo'],
  ['needsReview', 'yesNo'],
  ['distanceMetres', 'number'],
  ['claimTotal', 'money'],
  ['adjustReason', 'text'],
  // FN5 expense approval and reimbursement: a claim's reason; a month's run, never a cost.
  ['rejectionReason', 'text'],
  // HR2 attendance review and regularisation: the day, its times and the reason; a review's
  // decision and note, never a position or a distance.
  ['onDate', 'date'],
  ['checkInAt', 'time'],
  ['checkOutAt', 'time'],
  ['askReason', 'text'],
  ['decision', 'checkInReview'],
  ['reviewNote', 'text'],
  ['claimCount', 'number'],
  ['reimbursementTotal', 'money'],
  // The mark in the file's name, which the payment holds too.
  ['claimsFingerprint', 'text'],
  // FN1 proformas and payment milestones
  ['proformaNo', 'text'],
  ['milestoneAmount', 'money'],
  ['dueOn', 'date'],
  ['waiveReason', 'text'],
  ['letGoReason', 'text'],
  ['stepCount', 'number'],
  ['paymentPlanFailure', 'errorCode'],
  ['milestonesCancelled', 'number'],
  // TC3 reconciliation: the order and what the link names are recorded, never shown by id.
  ['matchedBy', 'reconMethod'],
  ['orderId', 'recorded'],
  ['refType', 'reconRef'],
  ['refId', 'recorded'],
  ['applied', 'money'],
  ['leftOver', 'money'],
  ['settledAmount', 'money'],
  ['settlementNote', 'text'],
  ['creditedAmount', 'money'],
  ['neverInvoicedNote', 'text'],
  ['paidAmount', 'money'],
  ['undoReason', 'reconUndo'],
  ['matchRefused', 'errorCode'],
  // FN4 stock valuation reconciliation: the month checked, never a value.
  ['monthEnd', 'date'],
  // HR3 incentives: a month's counts and a rule's slabs counted, never an amount or a rate.
  ['accrualCount', 'number'],
  ['releasedCount', 'number'],
  ['slabCount', 'number'],
  // HR4 the monthly sheet for the CA: the month, the version and why it replaces the one before,
  // the people, runs and claims counted, never an amount or a name.
  ['sheetReason', 'text'],
  ['peopleCount', 'number'],
  ['runCount', 'number'],
  ['fileStored', 'yesNo'],
  // J1 projects: who is on a project is counted, never named by id.
  ['projectNo', 'text'],
  ['projectState', 'projectState'],
  ['scheme', 'subsidyScheme'],
  // A project's flow, and the flow a document requirement belongs to (J3), the same two values.
  ['flow', 'projectFlow'],
  ['templateVersionId', 'recorded'],
  ['milestones', 'number'],
  ['holdReason', 'text'],
  ['milestoneKey', 'text'],
  ['milestoneState', 'milestoneState'],
  ['ownerId', 'recorded'],
  ['assigneeIds', 'listCount'],
  ['steps', 'listCount'],
  // F1 field app foundation: the app's version at sign-in.
  ['appVersion', 'text'],
  // J2 customer loans and lenders (a lender's name and state are `name` and `isActive`).
  ['loanState', 'loanState'],
  ['loanAmount', 'money'],
  ['sanctionedAmount', 'money'],
  ['lenderName', 'text'],
  ['loanReference', 'text'],
  ['dispatchGate', 'loanDispatchGate'],
  ['rejectedReason', 'text'],
  ['waiverReason', 'text'],
  // J6 QC checklists, inspections and cost lines: a cost line is named by its kind alone, never
  // its quantity, rate or amount (PRD PRJ-05). A checklist's `stepKey` is J3's above: both name a
  // step of a project's flow.
  ['items', 'listCount'],
  ['inspectionState', 'qcInspectionState'],
  ['checklistVersion', 'number'],
  ['qcRejectReason', 'text'],
  ['costKind', 'costLineKind'],
  ['reversedLineId', 'recorded'],
  ['vendorKind', 'vendorKind'],
  // J5 scheduling board: a visit's clashes are counted here and named in the audit row.
  ['slotState', 'slotState'],
  ['startsAt', 'time'],
  ['endsAt', 'time'],
  ['travelMin', 'number'],
  ['overrideReason', 'text'],
  ['conflicts', 'listCount'],
  ['confirmedAt', 'time'],
  ['doneNote', 'text'],
  ['crewName', 'text'],
  ['memberIds', 'listCount'],
  ['crewArchived', 'yesNo'],
  ['awayKind', 'awayKind'],
  // HP1 feedback: its screen, and how long it was (its words are not audited).
  ['helpScreen', 'helpScreen'],
  ['characters', 'number'],
  // DP1 privacy rights: what was asked for and done, never what the person asked, what they were
  // told or a reason in their words, and an export's counts, never a value.
  ['requestKind', 'privacyRequestKind'],
  ['subjectKind', 'privacySubjectKind'],
  ['receivedOn', 'date'],
  ['requestState', 'privacyRequestState'],
  ['exportRequestedAt', 'time'],
  ['exportRows', 'number'],
  ['exportParts', 'number'],
  ['exportExpiresAt', 'time'],
  ['exportAttached', 'yesNo'],
  ['detectedAt', 'time'],
  ['recordsAffected', 'number'],
  ['boardDueAt', 'time'],
  ['peopleDueAt', 'time'],
  ['boardNotifiedAt', 'time'],
  ['peopleNotifiedAt', 'time'],
  ['incidentClosed', 'yesNo'],
  ['stepsRecorded', 'number'],
  ['bytesPending', 'yesNo'],
  ['contactName', 'text'],
  ['erasedRows', 'number'],
  ['keptRecords', 'number'],
  ['waitingRecords', 'number'],
  ['itemKind', 'privacyItemKind'],
  ['itemChoice', 'privacyItemChoice'],
  ['itemCount', 'number'],
  // J4 PM Surya Ghar and subsidy gates: the gates opened are counted.
  ['subsidyStage', 'subsidyStage'],
  ['subsidyGates', 'listCount'],
  ['sanctionedLoadLocked', 'yesNo'],
  ['subsidyCreditedOn', 'date'],
  ['portalApplicationNo', 'text'],
  ['consumerNo', 'text'],
  ['discom', 'text'],
  ['loadEnhancementRequired', 'yesNo'],
  ['registeredOn', 'date'],
  ['feasibilityApprovedOn', 'date'],
  ['netMeterInstalledOn', 'date'],
  ['inspectedOn', 'date'],
  ['subsidyGate', 'subsidyGate'],
  ['subsidyGateState', 'subsidyGateState'],
  ['handedInOn', 'date'],
  // `rejectionReason` (a returned gate's reason) is FN5's `text` field above.
  // J9 visit booking: the times the Concierge offered a customer, counted.
  ['offeredTimes', 'listCount'],
  // AG2 the Project Orchestrator: a late step's days past, who was told, and why it was not needed.
  ['daysLate', 'number'],
  ['recipientId', 'recorded'],
  ['dismissReason', 'slaDismissReason'],
  // J11 the CMC register: a term's status, its years and dates, and the year last reminded.
  ['cmcState', 'cmcState'],
  ['cmcYears', 'number'],
  ['cmcStartsOn', 'date'],
  ['cmcEndsOn', 'date'],
  ['cmcRemindedYear', 'number'],
  // F3 site surveys: the survey's status, the fields a save changed (counted, never their
  // answers) and the requirement a photo meets.
  ['surveyState', 'surveyState'],
  ['surveyFields', 'listCount'],
  ['requirementCode', 'documentRequirement'],
  // J8 DCR gates: a panel serial's DCR certificate number.
  ['dcrCertificateNo', 'text'],
] as const;

export type FieldKey = (typeof FIELD_KINDS)[number][0];
type FieldKind = (typeof FIELD_KINDS)[number][1];
const KIND_OF: ReadonlyMap<string, FieldKind> = new Map(FIELD_KINDS);

/**
 * The catalogue a `state` reads through, by the kind of record the row changed: one value can
 * mean different things to two kinds ("dismissed" is a duplicate set aside, or an agent's action
 * dismissed). A kind not listed reads its state by value alone (`state`).
 */
const STATE_GROUP_OF: ReadonlyMap<string, CodeGroup> = new Map<string, CodeGroup>([
  ['opportunity', 'leadState'],
  ['task', 'taskState'],
  ['agent_action', 'agentActionState'],
  ['duplicate_candidate', 'duplicateState'],
  ['import_job', 'importState'],
  ['quote', 'quoteState'],
  ['sales_order', 'orderState'],
  ['tally_snapshot', 'tallySnapshotState'],
  // U2 purchase orders
  ['purchase_order', 'purchaseOrderState'],
  ['goods_receipt', 'receiptState'],
  // HR1 people and leave
  ['leave_request', 'leaveState'],
  // TC3 reconciliation
  ['tally_voucher', 'voucherState'],
  ['payment_milestone', 'paymentMilestoneState'],
  // F4 expense claims
  ['expense_claim', 'expenseClaimState'],
  // VC1 Voice Command mode
  ['voice_command', 'voiceCommandState'],
  // HR2 attendance review and regularisation
  ['regularisation', 'regularisationState'],
  // R2 returns
  ['stock_return', 'returnState'],
]);

/** Every field with a name on screen, in the order the sheet lists them. */
export const NAMED_FIELDS: readonly FieldKey[] = FIELD_KINDS.map(([field]) => field);

/** Whether a key has a name on screen; any other key falls back to `wordsOf`. */
export function isNamedField(key: string): key is FieldKey {
  return KIND_OF.has(key);
}

export interface ChangeRow {
  /** A field with a name in the catalogue, or undefined for one listed under Other details. */
  field: FieldKey | undefined;
  /** For other details: the field's name in plain words, such as `Text version`. */
  label: string;
  before: ChangeValue;
  after: ChangeValue;
}

const EMPTY: ChangeValue = { kind: 'empty' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * An id is an internal reference; the screen names records, never their ids. A named field wins
 * over the pattern, so the UPI ID (`upiId`) is shown like any other company detail.
 */
function isReference(key: string): boolean {
  return !KIND_OF.has(key) && (key === 'id' || /Ids?$/.test(key));
}

function plain(value: unknown): ChangeValue {
  if (value === null || value === undefined || value === '') return EMPTY;
  if (typeof value === 'boolean') return { kind: 'yesNo', value };
  if (typeof value === 'number') return { kind: 'number', value };
  if (typeof value === 'string') {
    return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value) && !Number.isNaN(Date.parse(value))
      ? { kind: 'time', iso: value }
      : { kind: 'text', text: value };
  }
  if (Array.isArray(value)) {
    const items = value.filter((v) => typeof v === 'string' || typeof v === 'number');
    return items.length === 0 ? EMPTY : { kind: 'text', text: items.join(', ') };
  }
  return EMPTY;
}

/** An import's column matching (`LeadImportMappingSchema`): columns, then fixed values. */
function mappingOf(value: Record<string, unknown>): ChangeValue {
  const pairs = (raw: unknown) =>
    isRecord(raw)
      ? Object.entries(raw).flatMap(([field, v]) =>
          typeof v === 'string' && v !== '' ? [[field, v] as const] : [],
        )
      : [];
  const columns = pairs(value.columns).map(([field, column]) => ({ field, column }));
  const defaults = pairs(value.defaults).map(([field, v]) => ({ field, value: v }));
  return columns.length === 0 && defaults.length === 0
    ? EMPTY
    : { kind: 'mapping', columns, defaults };
}

/**
 * A saved view's settings (`SavedViewSettings`) as a short description: how many columns it hides
 * and filters on, whether it sorts, and its row height. Column ids and filter text are the grid's
 * own and are never shown. Read field by field, so an older shape still reads.
 */
function viewSettingsOf(value: Record<string, unknown>): ChangeValue {
  const hidden = isRecord(value.columns) ? value.columns.hidden : undefined;
  return {
    kind: 'viewSettings',
    hidden: Array.isArray(hidden) ? hidden.length : 0,
    filters: isRecord(value.filters) ? Object.keys(value.filters).length : 0,
    sorted: isRecord(value.sort),
    density: typeof value.density === 'string' ? value.density : 'comfortable',
  };
}

/** An item's specifications: each plain number or code, in the order recorded. */
function specsOf(value: Record<string, unknown>): ChangeValue {
  const entries = Object.entries(value).flatMap(([key, v]) =>
    typeof v === 'number' || typeof v === 'string' ? [{ key, value: v }] : [],
  );
  return entries.length === 0 ? EMPTY : { kind: 'specs', entries };
}

/** Items by their stock code, each with its quantity where one is recorded: `CB-4: 60, PM-5`. */
function itemQuantitiesOf(value: unknown): ChangeValue {
  if (!Array.isArray(value)) return EMPTY;
  const items = value.flatMap((v: unknown) =>
    isRecord(v) && typeof v.sku === 'string'
      ? [typeof v.qty === 'number' ? `${v.sku}: ${String(v.qty)}` : v.sku]
      : [],
  );
  return items.length === 0 ? EMPTY : { kind: 'text', text: items.join(', ') };
}

function known(field: FieldKey, value: unknown, aggregateType: string | null): ChangeValue {
  const named = KIND_OF.get(field);
  const kind =
    named === 'state' && aggregateType !== null
      ? (STATE_GROUP_OF.get(aggregateType) ?? named)
      : named;
  // A side that does not carry the field at all (the before of a new record) shows nothing.
  if (value === undefined) return EMPTY;
  if (kind === 'recorded') return { kind: 'yesNo', value: value !== null };
  if (value === null) return EMPTY;
  if (kind === 'paise') {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
      ? { kind: 'money', amount: moneyFromPaise(value) }
      : EMPTY;
  }
  if (typeof value === 'string') {
    if (kind === 'money') return { kind: 'money', amount: value };
    if (kind === 'userStatus') return { kind: 'userStatus', value };
    if (kind === 'theme') return { kind: 'theme', value };
    if (kind === 'contrast') return { kind: 'contrast', value };
    if (kind === 'role') return { kind: 'role', value };
    if (kind === 'endReason') return { kind: 'endReason', value };
    if (kind === 'date') return { kind: 'date', iso: value };
    if (kind === 'percent') return { kind: 'percent', value };
    if (kind !== undefined && IS_CODE.has(kind)) {
      return { kind: 'code', group: kind as CodeGroup, value };
    }
  }
  if (kind === 'percent' && typeof value === 'number') {
    return { kind: 'percent', value: String(value) };
  }
  if (kind === 'mapping' && isRecord(value)) return mappingOf(value);
  if (kind === 'stageFields' && Array.isArray(value)) {
    const fields = value.filter((v): v is string => typeof v === 'string');
    return fields.length === 0 ? EMPTY : { kind: 'stageFields', fields };
  }
  if (kind === 'sizingReasons' && Array.isArray(value)) {
    const values = value.filter((v): v is string => typeof v === 'string');
    return values.length === 0 ? EMPTY : { kind: 'codes', group: 'sizingReason', values };
  }
  if (kind === 'documentKinds' && Array.isArray(value)) {
    const values = value.filter((v): v is string => typeof v === 'string');
    return values.length === 0 ? EMPTY : { kind: 'codes', group: 'documentKind', values };
  }
  if (kind === 'documentRequirements' && Array.isArray(value)) {
    const values = value.filter((v): v is string => typeof v === 'string');
    return values.length === 0 ? EMPTY : { kind: 'codes', group: 'documentRequirement', values };
  }
  if (kind === 'weekdays' && Array.isArray(value)) {
    const values = value.filter((v): v is string => typeof v === 'string');
    return values.length === 0 ? EMPTY : { kind: 'codes', group: 'weekday', values };
  }
  if (kind === 'bankParts' && Array.isArray(value)) {
    const values = value.filter((v): v is string => typeof v === 'string');
    return values.length === 0 ? EMPTY : { kind: 'codes', group: 'bankPart', values };
  }
  if (kind === 'listCount') {
    return Array.isArray(value) ? { kind: 'number', value: value.length } : EMPTY;
  }
  if (kind === 'itemQuantities') return itemQuantitiesOf(value);
  if (kind === 'specs') return isRecord(value) ? specsOf(value) : EMPTY;
  if (kind === 'viewSettings') return isRecord(value) ? viewSettingsOf(value) : EMPTY;
  if (kind === 'grants' && Array.isArray(value)) {
    return {
      kind: 'grants',
      grants: value.flatMap((g) =>
        isRecord(g) && typeof g.permission === 'string' && typeof g.scope === 'string'
          ? [{ permission: g.permission, scope: g.scope }]
          : [],
      ),
    };
  }
  if (kind === 'roles' && Array.isArray(value)) {
    return {
      kind: 'roles',
      roles: value.flatMap((r) =>
        isRecord(r) && typeof r.entityId === 'number' && typeof r.roleKey === 'string'
          ? [
              {
                entityId: r.entityId,
                roleKey: r.roleKey,
                team: typeof r.teamName === 'string' ? r.teamName : null,
              },
            ]
          : [],
      ),
    };
  }
  return plain(value);
}

/** Nested details of an unnamed field, one row per plain value: `Consent: Channel`. */
function leaves(prefix: string, value: unknown, out: Map<string, unknown>) {
  if (isRecord(value)) {
    for (const [k, v] of Object.entries(value)) {
      if (!isReference(k)) leaves(prefix === '' ? wordsOf(k) : `${prefix}: ${wordsOf(k)}`, v, out);
    }
    return;
  }
  out.set(prefix, value);
}

/**
 * What changed, field by field, from an audit row's before and after (both already redacted when
 * written). Named fields come first in the order of the catalogue; ids are left out; anything
 * else is listed with its name in plain words, never as raw data. `aggregateType`, the kind of
 * record the row changed, decides which catalogue a state reads through.
 */
export function auditChanges(
  before: unknown,
  after: unknown,
  aggregateType: string | null = null,
): ChangeRow[] {
  const b = isRecord(before) ? before : {};
  const a = isRecord(after) ? after : {};
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])].filter((k) => !isReference(k));
  const named = FIELD_KINDS.map(([field]) => field)
    .filter((f) => keys.includes(f))
    .map((field) => ({
      field,
      label: '',
      before: known(field, b[field], aggregateType),
      after: known(field, a[field], aggregateType),
    }));
  // Field by field, so a nested field's lines stay together whichever side carries them.
  const others = keys
    .filter((k) => !KIND_OF.has(k))
    .flatMap((k) => {
      const was = new Map<string, unknown>();
      const now = new Map<string, unknown>();
      if (b[k] !== undefined) leaves(wordsOf(k), b[k], was);
      if (a[k] !== undefined) leaves(wordsOf(k), a[k], now);
      return [...new Set([...was.keys(), ...now.keys()])].map((label) => ({
        field: undefined,
        label,
        before: plain(was.get(label)),
        after: plain(now.get(label)),
      }));
    })
    .filter((r) => r.before.kind !== 'empty' || r.after.kind !== 'empty');
  return [...named, ...others];
}
