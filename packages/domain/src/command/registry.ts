import { DomainError } from '@shakti/contracts';
import { clearSignInLock } from '../commands/admin/clear-sign-in-lock';
import { saveAgentSettings, setAgentConfig, setKillSwitch } from '../commands/agents/config';
import {
  approveInboxItem,
  completeInboxItem,
  dismissInboxItem,
  editInboxItem,
  rejectInboxItem,
} from '../commands/agents/inbox';
import { recordAgentRun } from '../commands/agents/record-run';
// AU1 promotion, Automatic and demotion.
import { signOffPromotion } from '../commands/agents/promotion';
import { checkDemotions, noteReversal } from '../commands/agents/demotion';
import { recordCopilotNote } from '../commands/agents/notes';
// AG3
import { recordChiefBriefing } from '../commands/agents/briefing';
import { requestCopilotBrief } from '../commands/agents/brief-request';
import { attachCallTranscript, reserveCallTranscript } from '../commands/calls/call-transcript';
import { holdCallSummary } from '../commands/calls/summary-hold';
import { recordTranscriptFailure } from '../commands/calls/transcript-failure';
import { retryCallTranscript } from '../commands/calls/transcript-retry';
import { inviteUser } from '../commands/admin/invite-user';
import { revokeSession } from '../commands/admin/revoke-session';
// F1 field app foundation.
import { setFeatureFlag } from '../commands/admin/set-feature-flag';
import { revokeMobileDevice } from '../commands/field/revoke-device';
import { setRolePermissions } from '../commands/admin/set-role-permissions';
import { setUserRoles } from '../commands/admin/set-user-roles';
import { archiveTeam, createTeam, renameTeam } from '../commands/admin/teams';
import { resetTwoFactor } from '../commands/admin/two-factor-reset';
import { reactivateUser, suspendUser } from '../commands/admin/user-status';
import { dialCall } from '../commands/calls/dial-call';
import { recordInboundCall, signalRinging } from '../commands/calls/inbound-calls';
import { logCall } from '../commands/calls/log-call';
import { playCallRecording } from '../commands/calls/play-recording';
import {
  deleteVoiceNote,
  noteWhatsAppVideo,
  playVoiceNote,
} from '../commands/messaging/voice-notes';
import {
  attachCallRecording,
  deleteCallRecording,
  recordProviderCall,
} from '../commands/calls/provider-calls';
import { assignOpportunity } from '../commands/crm/assign-opportunity';
import { setCallerProfile, setDialPhone, setPresence } from '../commands/crm/caller-profiles';
import { handOverLead } from '../commands/crm/hand-over-lead';
import { reassignAllLeads } from '../commands/crm/reassign-all';
import { createLead } from '../commands/crm/create-lead';
import { loseOpportunity } from '../commands/crm/lose-opportunity';
import { moveOpportunityStage } from '../commands/crm/move-opportunity-stage';
import { nurtureOpportunity } from '../commands/crm/nurture-opportunity';
import {
  archiveStage,
  createStage,
  reorderStages,
  updatePipeline,
  updateStage,
} from '../commands/crm/pipeline-settings';
import { savePipeline } from '../commands/crm/save-pipeline';
import {
  createReferralPartner,
  setCommissionRule,
  setReferralPartner,
} from '../commands/crm/referrals';
import { refreshLeadScores, rescoreLead, setScoreRules } from '../commands/crm/score-rules';
import { setAccountTier } from '../commands/crm/set-account-tier';
import { setDispositions } from '../commands/crm/set-dispositions';
import { recordSizing } from '../commands/crm/record-sizing';
import { dismissDuplicate, scanDuplicates, suggestDuplicate } from '../commands/crm/duplicates';
import { mergeCustomers, mergeLeads, unmergeCustomers } from '../commands/crm/merges';
import { reopenOpportunity } from '../commands/crm/reopen-opportunity';
import { recordConsent, withdrawConsent } from '../commands/crm/consent';
import { addContact } from '../commands/crm/add-contact';
import { addNote, updateAccount, updateContact, upsertSite } from '../commands/crm/customer';
import { archiveTag, createTag, tagLead, untagLead } from '../commands/crm/tags';
import { cancelTask, completeTask, createTask, rescheduleTask } from '../commands/crm/tasks';
import { winOpportunity } from '../commands/crm/win-opportunity';
import { routeEnquiry } from '../commands/crm/route-enquiry';
import { takeEnquiry } from '../commands/crm/take-enquiry';
import { notifyEvent, recordPush, scanNotices } from '../commands/notifications/notify';
import {
  markAllNoticesRead,
  markNoticesRead,
  setNotificationSettings,
  subscribePush,
  unsubscribePush,
} from '../commands/notifications/own';
import { beginUpload } from '../commands/files/begin-upload';
import {
  continueFileCheck,
  markFileReady,
  markFileScanned,
  rejectFile,
} from '../commands/files/check-file';
import { completeUpload } from '../commands/files/complete-upload';
import { recheckFiles } from '../commands/files/recheck-files';
import { sweepUploads } from '../commands/files/sweep-uploads';
import { recordRenderedFile } from '../commands/files/record-rendered';
import {
  checkStoredRound,
  deleteUnheldFile,
  recordStoredRound,
  releaseStoredRound,
} from '../commands/files/stored-round';
import { dropFileBytes, recordRefusedFiles, reserveFile } from '../commands/files/stored-bytes';
import { expirePackageLabels } from '../commands/files/expire-package-labels';
import { recordRetiredFilesDeleted } from '../commands/files/record-retired-deleted';
import { retireRenderedFiles } from '../commands/files/retire-rendered';
import {
  addKnowledgeFile,
  archiveKnowledgeFile,
  reindexKnowledgeFile,
} from '../commands/knowledge/files';
import { recordKnowledgeIndex } from '../commands/knowledge/record-index';
import { viewKnowledgeFile } from '../commands/knowledge/view-file';
import {
  correctKnowledgeTranscript,
  recordKnowledgeTranscript,
} from '../commands/knowledge/transcript';
import {
  approvePlaybookDirective,
  draftPlaybookDirective,
  editPlaybookDirective,
  resolvePlaybookConflict,
  retirePlaybookDirective,
} from '../commands/knowledge/playbook';
import { recordPlaybookCheck } from '../commands/knowledge/playbook-check';
import { draftPlaybookFromFile } from '../commands/knowledge/playbook-from-file';
import { deleteAskConversation, recordAsk } from '../commands/knowledge/ask';
import { commitImportBatch, commitImportJob } from '../commands/imports/commit-job';
import { createImportJob } from '../commands/imports/create-job';
import { discardImportJob } from '../commands/imports/discard';
import { failImportJob } from '../commands/imports/fail-job';
import { mapImportJob } from '../commands/imports/map-job';
import { previewImportJob } from '../commands/imports/preview-job';
import { maskImportIdentity, recordImportPurgeFailure } from '../commands/imports/mask-identity';
import { purgeImportRows, recordImportFilesDeleted } from '../commands/imports/purge';
import { rollbackImportJob } from '../commands/imports/rollback-job';
import { replayDeadLetter } from '../commands/integrations/replay-dead-letter';
import { updateEntity } from '../commands/org/update-entity';
import {
  archiveEntityChannel,
  restoreEntityChannel,
  setEntityChannel,
} from '../commands/org/channels';
import { recordPhoneDnd } from '../commands/crm/record-phone-dnd';
import { sendWhatsAppReply } from '../commands/messaging/reply';
import { sendWhatsAppMessage } from '../commands/messaging/send-message';
import { requestTemplate } from '../commands/messaging/template-request';
import { handOffWhatsAppThread, returnWhatsAppThread } from '../commands/messaging/threads';
import { registerWhatsAppTemplate } from '../commands/messaging/templates';
import { sendWhatsAppMilestone, setWhatsAppMilestone } from '../commands/messaging/milestones';
import { queueWhatsAppAnswer } from '../commands/messaging/answers';
// W2 media retention.
import {
  expireWhatsAppMedia,
  recordWhatsAppMediaOrphans,
} from '../commands/messaging/media-retention';
import {
  attachWhatsAppMedia,
  claimWhatsAppMessage,
  matchWhatsAppThread,
  queueWhatsAppMessage,
  recordInboundWhatsApp,
  recordWhatsAppHandOff,
  recordWhatsAppOptOut,
  recordWhatsAppSend,
  recordWhatsAppStatus,
  recordWhatsAppTemplateStatus,
} from '../commands/messaging/platform';
import { ingestLead } from '../commands/crm/ingest-lead';
import { setLeadQualification } from '../commands/crm/lead-qualification';
import {
  archiveIngestSource,
  createIngestKey,
  recordSourceQuestions,
  revokeIngestKey,
  setIngestSource,
} from '../commands/crm/ingest-sources';
import { archiveItem, createItem, restoreItem, updateItem } from '../commands/catalogue/items';
import { archiveKit, createKit, updateKit } from '../commands/catalogue/kits';
import { setPumpCurve } from '../commands/catalogue/pump-curve';
// J1 projects
import { assignProject } from '../commands/projects/assign-project';
import { cancelForOrder } from '../commands/projects/cancel-for-order';
import { createProject, draftProject } from '../commands/projects/create-project';
import {
  cancelProject,
  completeMilestone,
  completeProject,
  holdProject,
  resumeProject,
} from '../commands/projects/move-project';
import { publishProjectTemplate } from '../commands/projects/publish-template';
// H1 stock ledger
import {
  archiveBin,
  archiveHub,
  createBin,
  createHub,
  updateBin,
  updateHub,
} from '../commands/inventory/hubs';
import { adjustStock, reverseStock, transferStock } from '../commands/inventory/stock';
// DP1 privacy rights requests, incidents and the grievance contact
import {
  answerPrivacyRequest,
  choosePrivacyCopyChat,
  choosePrivacyItem,
  erasePrivacyRequest,
  exportPrivacyRequest,
  logPrivacyRequest,
  refusePrivacyRequest,
  startPrivacyRequest,
} from '../commands/privacy/requests';
import { purgeErasedFiles } from '../commands/privacy/erased-files';
import { expirePrivacyExports, recordPrivacyExport } from '../commands/privacy/export';
import {
  closePrivacyIncident,
  notePrivacyIncident,
  notifyPrivacyIncident,
  recordPrivacyIncident,
} from '../commands/privacy/incidents';
import { setPrivacyContact } from '../commands/privacy/contact';
// H3 stock counts
import {
  cancelStockCount,
  recordStockCount,
  recountStockCount,
  startStockCount,
  submitStockCount,
} from '../commands/inventory/counts';
import { postStockCount } from '../commands/inventory/counts-post';
// R3 warranty claims
import {
  identifyWarrantySerial,
  raiseWarrantyClaim,
  raiseWarrantyRma,
  rejectWarrantyClaim,
  replaceWarranty,
  settleWarrantyClaim,
} from '../commands/inventory/warranty';
// H2 reservations
import {
  extendReservation,
  moveReservation,
  releaseReservation,
} from '../commands/inventory/reservations';
import { fillBackorders, scanReservations } from '../commands/inventory/reservations-jobs';
// D2 dispatch, challans and the e-way bill gate
import {
  cancelDispatch,
  createDispatch,
  deliverDispatch,
  departDispatch,
  pickDispatch,
  readyDispatch,
  recordEwayBill,
} from '../commands/inventory/dispatch';
import { attachChallanPdf, watchEwayBills } from '../commands/inventory/dispatch-jobs';
// R2 returns and the surplus pool
import {
  cancelReturn,
  createReturn,
  disposeReturn,
  receiveReturn,
  sendReturn,
  updateReturn,
} from '../commands/inventory/returns';
import {
  logSurplus,
  reuseSurplus,
  scrapSurplus,
  unholdSurplus,
} from '../commands/inventory/surplus';
// H4 the stock reports' audited download
import { exportInventoryReport } from '../commands/inventory/report-export';
// J8 DCR/ALMM and loan gates on dispatch
import { setSerialDcrCertificate } from '../commands/inventory/serial-dcr';
// Q1 labels
import { printLabels, reprintLabels } from '../commands/inventory/labels';
import {
  approvePriceList,
  archivePriceList,
  createPriceList,
} from '../commands/pricing/price-lists';
import { runDeliveryProbe } from '../commands/platform/run-probe';
import { requestPrintProof } from '../commands/print/request-proof';
import { setPrice } from '../commands/pricing/set-price';
import { acceptQuote } from '../commands/sales/accept-quote';
import { acceptQuoteRemote } from '../commands/sales/accept-quote-remote';
import { attachQuotePdf } from '../commands/sales/attach-quote-pdf';
import { cancelSalesOrder } from '../commands/sales/cancel-order';
import { confirmSalesOrder } from '../commands/sales/confirm-order';
import { createSalesOrder } from '../commands/sales/create-order';
import { recordDealerOutstanding, setDealerTerms } from '../commands/sales/dealer-credit';
import { setTarget } from '../commands/sales/set-target';
import { createQuote } from '../commands/sales/create-quote';
import { expireQuotes } from '../commands/sales/expire-quotes';
import { anonymiseStaleLeads } from '../commands/crm/anonymise-stale-leads';
import {
  claimWebhook,
  markWebhook,
  replayWebhook,
  sweepWebhooks,
} from '../commands/webhooks/inbox';
import { releaseCredit } from '../commands/sales/release-credit';
import { requoteQuote } from '../commands/sales/requote';
import { sendQuote } from '../commands/sales/send-quote';
import { withdrawQuote } from '../commands/sales/withdraw-quote';
import { deleteView, saveView } from '../commands/profile/saved-views';
import { setTheme } from '../commands/profile/set-theme';
import { issueRealtimeToken } from '../commands/realtime/issue-token';
import {
  recordVoiceSession,
  refreshVoiceToken,
  startVoiceSession,
} from '../commands/voice/sessions';
import { setVoiceStop } from '../commands/voice/stop';
// VC1 Voice Command mode
import {
  confirmVoiceCommand,
  discardVoiceCommand,
  proposeVoiceCommand,
} from '../commands/voice/commands';
import { setContrast } from '../commands/profile/set-contrast';
// SR1 hardening: a person's own sign-ins
import { endOwnSession, signOutOwnPhone } from '../commands/profile/sign-ins';
import { setCompositeRule } from '../commands/tax/set-composite-rule';
import { takeBackCompositeRule } from '../commands/tax/take-back-composite-rule';
import { takeBackTaxRate } from '../commands/tax/take-back-tax-rate';
import { setTaxRate } from '../commands/tax/set-tax-rate';
// U1 vendors and supplier quotes.
import { archiveVendor, createVendor, updateVendor } from '../commands/procurement/vendors';
import { setItemVendor, setVendorContacts } from '../commands/procurement/vendor-links';
import { recordVendorQuote, withdrawVendorQuote } from '../commands/procurement/quotes';
// J3 customer documents and requirements.
import { fileDocument, unfileDocument, viewDocument } from '../commands/documents/documents';
import { setDocumentRequirement } from '../commands/documents/requirements';
// J7 document collection on WhatsApp.
import { deliverDocumentRequest, requestDocuments } from '../commands/documents/request';
import {
  maskDocumentIntake,
  reserveIntakeCopy,
  receiveDocumentIntake,
  scanDocumentIntake,
} from '../commands/documents/intake';
import { classifyDocument } from '../commands/documents/classify';
import { setDocumentTrial } from '../commands/documents/trial';
import {
  fileDocumentIntake,
  rejectDocumentIntake,
  viewDocumentIntake,
} from '../commands/documents/queue';
// TC2 Tally ingest (docs/03-roadmap-appendix/phase5.md §6.3).
import {
  confirmTallySnapshot,
  ingestTallyBatch,
  recordTallyAlert,
  recordTallyHeartbeat,
  recordTallySnapshot,
} from '../commands/tally/ingest';
import {
  mapTallyCompany,
  registerTallyConnector,
  retireTallyConnectorKey,
  revokeTallyConnector,
  rotateTallyConnectorKey,
  unmapTallyCompany,
} from '../commands/tally/connectors';
// G5 Tally restored from a backup: a new reading (docs/runs/phase5/g5-phase5-exit.md, question a).
import { readTallyCompanyAgain } from '../commands/tally/read-again';
// TC4 the connector's releases.
import { publishTallyRelease } from '../commands/tally/releases';
// U2 purchase orders and goods receipt.
import {
  approvePurchaseOrder,
  cancelPurchaseOrder,
  closePurchaseOrder,
  createPurchaseOrder,
  requestPurchaseOrderPdf,
  sendPurchaseOrder,
  updatePurchaseOrder,
} from '../commands/procurement/orders';
import { postGoodsReceipt, reverseGoodsReceipt } from '../commands/procurement/receipts';
import { draftReorders, removeReorderRule, setReorderRule } from '../commands/procurement/reorder';
// HR1 people and leave.
import {
  createEmployee,
  deactivateEmployee,
  cancelLeaving,
  reinstateEmployee,
  updateEmployee,
} from '../commands/hr/employees';
import {
  adjustLeave,
  approveLeave,
  cancelLeave,
  rejectLeave,
  requestLeave,
  withdrawLeave,
} from '../commands/hr/leave';
import { setHoliday, setLeaveType, setShift } from '../commands/hr/settings';
// FN1 proformas and payment milestones.
import {
  attachProformaPdf,
  cancelProforma,
  refreshMilestones,
  settleCancelledOrder,
  issueProforma,
  planConfirmedMilestones,
  planMilestonesByHand,
  publishPaymentTerms,
  waiveMilestone,
  // TC3 reconciliation.
  linkVoucher,
  reconcileVouchers,
  unlinkVoucher,
} from '../commands/finance/index';
// J2 customer loans.
import { createCustomerLoan } from '../commands/crm/loans-create';
import { sanctionCustomerLoan } from '../commands/crm/loans-sanction';
import { disburseCustomerLoan } from '../commands/crm/loans-disburse';
import { rejectCustomerLoan } from '../commands/crm/loans-reject';
import { waiveLoanGates } from '../commands/crm/loans-waive';
import { createLender, updateLender } from '../commands/crm/loans-lenders';
// J6 QC checklists, inspections and cost lines.
import { publishChecklist } from '../commands/projects/qc-checklist';
import { rejectQc, signoffQc, submitQc } from '../commands/projects/qc-inspections';
import { addCostLine, reverseCostLine } from '../commands/projects/cost-lines';
// F4 attendance and expense capture.
import { checkIn, expireAttendanceSelfie, setAttendanceSite } from '../commands/hr/attendance';
// HR2 attendance review and regularisation.
import { reviewCheckIns } from '../commands/hr/check-in-reviews';
import {
  approveRegularisation,
  cancelRegularisation,
  rejectRegularisation,
  requestRegularisation,
} from '../commands/hr/regularisations';
import {
  createExpenseClaim,
  submitExpenseClaim,
  updateExpenseClaim,
} from '../commands/finance/expenses';
// FN5 expense approval and reimbursement.
import {
  accountsApproveExpenseClaim,
  managerApproveExpenseClaim,
  rejectExpenseClaim,
} from '../commands/finance/expense-approval';
import {
  exportExpenseReimbursement,
  exportExpensesToPay,
  reimburseExpenses,
} from '../commands/finance/expense-reimburse';
// FN4 stock valuation reconciliation.
import { recordStockValuation, reviseStockValuation } from '../commands/finance/stock-valuation';
// FN3 collections.
import { sendPaymentReminder } from '../commands/finance/reminders';
import { exportAgeing } from '../commands/finance/ageing-export';
// J5 scheduling board.
import {
  cancelSlot,
  confirmSlot,
  doneSlot,
  moveSlot,
  proposeSlot,
} from '../commands/projects/schedule-slots';
import { saveCrew } from '../commands/projects/schedule-crews';
import {
  recordUnavailability,
  removeUnavailability,
} from '../commands/projects/schedule-unavailability';
import {
  recordLeaveUnavailability,
  recordPersonLeaveUnavailability,
  settleLeaveUnavailability,
} from '../commands/projects/leave-unavailability';
// AG2 the Project Orchestrator.
import { alertLateStep, dismissLateStep } from '../commands/projects/sla-alerts';
// HP1 in-app help and feedback.
import { requestGuide } from '../commands/help/request-guide';
import { submitFeedback } from '../commands/help/submit-feedback';
// J4 PM Surya Ghar and subsidy gates.
import {
  approveSubsidyFeasibility,
  approveSubsidyRegistration,
  cancelSubsidy,
  completeSubsidyInstallation,
  completeSubsidySurvey,
  creditSubsidy,
  deliverSubsidyMaterial,
  enhanceSubsidyLoad,
  installSubsidyNetMeter,
  openSubsidy,
  sanctionSubsidyLoad,
  signoffSubsidyQc,
  signSubsidyAgreement,
  updateSubsidyApplication,
} from '../commands/projects/subsidy-flow';
import {
  approveSubsidyGate,
  rejectSubsidyGate,
  resubmitSubsidyGate,
  submitSubsidyGate,
} from '../commands/projects/subsidy-gates';
// J10 DISCOM packs.
import { attachDiscomPack, prepareDiscomPack } from '../commands/projects/discom-packs';
// RP1a the report library.
import { exportReport } from '../commands/reports/export-report';
// J9 visit booking.
import { bindVisitOffer } from '../commands/projects/visit-bind';
import { bookVisit } from '../commands/projects/visit-book';
import { offerVisit } from '../commands/projects/visit-offer';
import { proposeVisit } from '../commands/projects/visit-propose';
import { remindVisits } from '../commands/projects/visit-remind';
// J11 handover, warranty and the CMC register.
import { attachHandoverKit, prepareHandoverKit } from '../commands/projects/handover-kit';
import { renewCmc } from '../commands/projects/cmc-renew';
import { remindCmc } from '../commands/projects/cmc-remind';
// F3 field jobs in the app.
import { arriveDispatch } from '../commands/inventory/dispatch-arrive';
import { signHandover } from '../commands/projects/handover-sign';
import { saveSurvey, submitSurvey } from '../commands/projects/survey';
import { addSurveyPhoto, removeSurveyPhoto } from '../commands/projects/survey-photos';
// HR3 incentives.
import { cancelIncentive, confirmIncentiveMonth } from '../commands/hr/incentives';
import { closeLeftSignIns } from '../commands/hr/close-left-sign-ins';
import { closeIncentiveMonth } from '../commands/hr/incentives-close';
import {
  cancelOrderIncentives,
  copyPartnerIncentive,
  releaseOrderIncentives,
  withdrawOrderIncentives,
} from '../commands/hr/incentives-moves';
import {
  archiveIncentiveRule,
  publishIncentiveRule,
  resumeIncentiveRule,
} from '../commands/hr/incentives-rules';
// HR4 the monthly sheet for the CA.
import {
  downloadSalarySheet,
  issueSalarySheet,
  recordSalarySheetFile,
  reserveSalarySheetFile,
} from '../commands/hr/salary-sheets';
import type { AnyCommand, RegisteredCommand } from './define-command';

/** Every command the system can perform, by name. Agents, voice and imports call through here. */
/** Frozen: no command can be added, replaced or removed at run time (audit ARCH-1). */
export const commands = Object.freeze({
  [updateEntity.name]: updateEntity,
  [setEntityChannel.name]: setEntityChannel,
  [archiveEntityChannel.name]: archiveEntityChannel,
  [restoreEntityChannel.name]: restoreEntityChannel,
  [recordPhoneDnd.name]: recordPhoneDnd,
  [sendWhatsAppMessage.name]: sendWhatsAppMessage,
  [sendWhatsAppReply.name]: sendWhatsAppReply,
  [requestTemplate.name]: requestTemplate,
  [handOffWhatsAppThread.name]: handOffWhatsAppThread,
  [returnWhatsAppThread.name]: returnWhatsAppThread,
  [registerWhatsAppTemplate.name]: registerWhatsAppTemplate,
  [recordInboundWhatsApp.name]: recordInboundWhatsApp,
  [matchWhatsAppThread.name]: matchWhatsAppThread,
  [recordWhatsAppStatus.name]: recordWhatsAppStatus,
  [recordWhatsAppTemplateStatus.name]: recordWhatsAppTemplateStatus,
  [recordWhatsAppOptOut.name]: recordWhatsAppOptOut,
  [recordWhatsAppHandOff.name]: recordWhatsAppHandOff,
  [queueWhatsAppMessage.name]: queueWhatsAppMessage,
  [claimWhatsAppMessage.name]: claimWhatsAppMessage,
  [recordWhatsAppSend.name]: recordWhatsAppSend,
  [attachWhatsAppMedia.name]: attachWhatsAppMedia,
  [noteWhatsAppVideo.name]: noteWhatsAppVideo,
  [playVoiceNote.name]: playVoiceNote,
  [deleteVoiceNote.name]: deleteVoiceNote,
  [setWhatsAppMilestone.name]: setWhatsAppMilestone,
  [sendWhatsAppMilestone.name]: sendWhatsAppMilestone,
  [queueWhatsAppAnswer.name]: queueWhatsAppAnswer,
  // W2 media retention.
  [expireWhatsAppMedia.name]: expireWhatsAppMedia,
  [recordWhatsAppMediaOrphans.name]: recordWhatsAppMediaOrphans,
  [ingestLead.name]: ingestLead,
  [setLeadQualification.name]: setLeadQualification,
  [setIngestSource.name]: setIngestSource,
  [archiveIngestSource.name]: archiveIngestSource,
  [createIngestKey.name]: createIngestKey,
  [revokeIngestKey.name]: revokeIngestKey,
  [recordSourceQuestions.name]: recordSourceQuestions,
  [createLead.name]: createLead,
  [moveOpportunityStage.name]: moveOpportunityStage,
  [assignOpportunity.name]: assignOpportunity,
  [setCallerProfile.name]: setCallerProfile,
  [setPresence.name]: setPresence,
  [setDialPhone.name]: setDialPhone,
  [handOverLead.name]: handOverLead,
  [reassignAllLeads.name]: reassignAllLeads,
  [nurtureOpportunity.name]: nurtureOpportunity,
  [reopenOpportunity.name]: reopenOpportunity,
  [winOpportunity.name]: winOpportunity,
  [loseOpportunity.name]: loseOpportunity,
  [updatePipeline.name]: updatePipeline,
  [createStage.name]: createStage,
  [updateStage.name]: updateStage,
  [reorderStages.name]: reorderStages,
  [archiveStage.name]: archiveStage,
  [savePipeline.name]: savePipeline,
  [setDispositions.name]: setDispositions,
  [setScoreRules.name]: setScoreRules,
  [rescoreLead.name]: rescoreLead,
  [refreshLeadScores.name]: refreshLeadScores,
  [setReferralPartner.name]: setReferralPartner,
  [createReferralPartner.name]: createReferralPartner,
  [setCommissionRule.name]: setCommissionRule,
  [recordSizing.name]: recordSizing,
  [scanDuplicates.name]: scanDuplicates,
  [dismissDuplicate.name]: dismissDuplicate,
  [suggestDuplicate.name]: suggestDuplicate,
  [mergeCustomers.name]: mergeCustomers,
  [unmergeCustomers.name]: unmergeCustomers,
  [mergeLeads.name]: mergeLeads,
  [createTask.name]: createTask,
  [completeTask.name]: completeTask,
  [rescheduleTask.name]: rescheduleTask,
  [cancelTask.name]: cancelTask,
  [createTag.name]: createTag,
  [archiveTag.name]: archiveTag,
  [tagLead.name]: tagLead,
  [untagLead.name]: untagLead,
  [updateAccount.name]: updateAccount,
  [updateContact.name]: updateContact,
  [addContact.name]: addContact,
  [upsertSite.name]: upsertSite,
  [addNote.name]: addNote,
  [recordConsent.name]: recordConsent,
  [withdrawConsent.name]: withdrawConsent,
  [logCall.name]: logCall,
  [dialCall.name]: dialCall,
  [recordProviderCall.name]: recordProviderCall,
  [recordInboundCall.name]: recordInboundCall,
  [signalRinging.name]: signalRinging,
  [attachCallRecording.name]: attachCallRecording,
  [deleteCallRecording.name]: deleteCallRecording,
  [playCallRecording.name]: playCallRecording,
  [startVoiceSession.name]: startVoiceSession,
  [setVoiceStop.name]: setVoiceStop,
  [refreshVoiceToken.name]: refreshVoiceToken,
  [recordVoiceSession.name]: recordVoiceSession,
  // VC1 Voice Command mode
  [proposeVoiceCommand.name]: proposeVoiceCommand,
  [confirmVoiceCommand.name]: confirmVoiceCommand,
  [discardVoiceCommand.name]: discardVoiceCommand,
  [setPrice.name]: setPrice,
  [createPriceList.name]: createPriceList,
  [approvePriceList.name]: approvePriceList,
  [archivePriceList.name]: archivePriceList,
  [createItem.name]: createItem,
  // H1 stock ledger
  [createHub.name]: createHub,
  [updateHub.name]: updateHub,
  [archiveHub.name]: archiveHub,
  [createBin.name]: createBin,
  [updateBin.name]: updateBin,
  [archiveBin.name]: archiveBin,
  [transferStock.name]: transferStock,
  [adjustStock.name]: adjustStock,
  [reverseStock.name]: reverseStock,
  // H3 stock counts
  [startStockCount.name]: startStockCount,
  [recordStockCount.name]: recordStockCount,
  [recountStockCount.name]: recountStockCount,
  [submitStockCount.name]: submitStockCount,
  [postStockCount.name]: postStockCount,
  [cancelStockCount.name]: cancelStockCount,
  // R3 warranty claims
  [raiseWarrantyClaim.name]: raiseWarrantyClaim,
  [identifyWarrantySerial.name]: identifyWarrantySerial,
  [rejectWarrantyClaim.name]: rejectWarrantyClaim,
  [replaceWarranty.name]: replaceWarranty,
  [raiseWarrantyRma.name]: raiseWarrantyRma,
  [settleWarrantyClaim.name]: settleWarrantyClaim,
  // H2 reservations
  [extendReservation.name]: extendReservation,
  [releaseReservation.name]: releaseReservation,
  [moveReservation.name]: moveReservation,
  [fillBackorders.name]: fillBackorders,
  [scanReservations.name]: scanReservations,
  // D2 dispatch, challans and the e-way bill gate
  [createDispatch.name]: createDispatch,
  [pickDispatch.name]: pickDispatch,
  [readyDispatch.name]: readyDispatch,
  [recordEwayBill.name]: recordEwayBill,
  [departDispatch.name]: departDispatch,
  [deliverDispatch.name]: deliverDispatch,
  [cancelDispatch.name]: cancelDispatch,
  [watchEwayBills.name]: watchEwayBills,
  [attachChallanPdf.name]: attachChallanPdf,
  // R2 returns and the surplus pool
  [createReturn.name]: createReturn,
  [updateReturn.name]: updateReturn,
  [receiveReturn.name]: receiveReturn,
  [disposeReturn.name]: disposeReturn,
  [sendReturn.name]: sendReturn,
  [cancelReturn.name]: cancelReturn,
  [logSurplus.name]: logSurplus,
  [reuseSurplus.name]: reuseSurplus,
  [unholdSurplus.name]: unholdSurplus,
  [scrapSurplus.name]: scrapSurplus,
  // H4 the stock reports' audited download
  [exportInventoryReport.name]: exportInventoryReport,
  // J8 DCR/ALMM and loan gates on dispatch (docs/03-roadmap-appendix/phase4.md §8.1).
  [setSerialDcrCertificate.name]: setSerialDcrCertificate,
  // Q1 labels
  [printLabels.name]: printLabels,
  [reprintLabels.name]: reprintLabels,
  [updateItem.name]: updateItem,
  [archiveItem.name]: archiveItem,
  [restoreItem.name]: restoreItem,
  [createKit.name]: createKit,
  [updateKit.name]: updateKit,
  [archiveKit.name]: archiveKit,
  [setPumpCurve.name]: setPumpCurve,
  [setTaxRate.name]: setTaxRate,
  [setCompositeRule.name]: setCompositeRule,
  [takeBackTaxRate.name]: takeBackTaxRate,
  [takeBackCompositeRule.name]: takeBackCompositeRule,
  [inviteUser.name]: inviteUser,
  [setUserRoles.name]: setUserRoles,
  [createTeam.name]: createTeam,
  [renameTeam.name]: renameTeam,
  [archiveTeam.name]: archiveTeam,
  [setRolePermissions.name]: setRolePermissions,
  [suspendUser.name]: suspendUser,
  [reactivateUser.name]: reactivateUser,
  [revokeSession.name]: revokeSession,
  [resetTwoFactor.name]: resetTwoFactor,
  [clearSignInLock.name]: clearSignInLock,
  [replayDeadLetter.name]: replayDeadLetter,
  [runDeliveryProbe.name]: runDeliveryProbe,
  [setTheme.name]: setTheme,
  [setContrast.name]: setContrast,
  // SR1 hardening: a person's own sign-ins
  [endOwnSession.name]: endOwnSession,
  [signOutOwnPhone.name]: signOutOwnPhone,
  [saveView.name]: saveView,
  [deleteView.name]: deleteView,
  [issueRealtimeToken.name]: issueRealtimeToken,
  [createImportJob.name]: createImportJob,
  [mapImportJob.name]: mapImportJob,
  [previewImportJob.name]: previewImportJob,
  [commitImportJob.name]: commitImportJob,
  [commitImportBatch.name]: commitImportBatch,
  [rollbackImportJob.name]: rollbackImportJob,
  [discardImportJob.name]: discardImportJob,
  [failImportJob.name]: failImportJob,
  [maskImportIdentity.name]: maskImportIdentity,
  [recordImportPurgeFailure.name]: recordImportPurgeFailure,
  [purgeImportRows.name]: purgeImportRows,
  [recordImportFilesDeleted.name]: recordImportFilesDeleted,
  [beginUpload.name]: beginUpload,
  [completeUpload.name]: completeUpload,
  [markFileScanned.name]: markFileScanned,
  [markFileReady.name]: markFileReady,
  [rejectFile.name]: rejectFile,
  [recheckFiles.name]: recheckFiles,
  [continueFileCheck.name]: continueFileCheck,
  [sweepUploads.name]: sweepUploads,
  [recordRenderedFile.name]: recordRenderedFile,
  [reserveFile.name]: reserveFile,
  [dropFileBytes.name]: dropFileBytes,
  [checkStoredRound.name]: checkStoredRound,
  [recordStoredRound.name]: recordStoredRound,
  [releaseStoredRound.name]: releaseStoredRound,
  [deleteUnheldFile.name]: deleteUnheldFile,
  [recordRefusedFiles.name]: recordRefusedFiles,
  [retireRenderedFiles.name]: retireRenderedFiles,
  [recordRetiredFilesDeleted.name]: recordRetiredFilesDeleted,
  [expirePackageLabels.name]: expirePackageLabels,
  [requestPrintProof.name]: requestPrintProof,
  [setAccountTier.name]: setAccountTier,
  [createQuote.name]: createQuote,
  [sendQuote.name]: sendQuote,
  [requoteQuote.name]: requoteQuote,
  [withdrawQuote.name]: withdrawQuote,
  [expireQuotes.name]: expireQuotes,
  [anonymiseStaleLeads.name]: anonymiseStaleLeads,
  [claimWebhook.name]: claimWebhook,
  [markWebhook.name]: markWebhook,
  [sweepWebhooks.name]: sweepWebhooks,
  [replayWebhook.name]: replayWebhook,
  [attachQuotePdf.name]: attachQuotePdf,
  [acceptQuote.name]: acceptQuote,
  [acceptQuoteRemote.name]: acceptQuoteRemote,
  [createSalesOrder.name]: createSalesOrder,
  [confirmSalesOrder.name]: confirmSalesOrder,
  [releaseCredit.name]: releaseCredit,
  [cancelSalesOrder.name]: cancelSalesOrder,
  [setDealerTerms.name]: setDealerTerms,
  [recordDealerOutstanding.name]: recordDealerOutstanding,
  [setTarget.name]: setTarget,
  [recordAgentRun.name]: recordAgentRun,
  [recordCopilotNote.name]: recordCopilotNote,
  // AG3
  [recordChiefBriefing.name]: recordChiefBriefing,
  [requestCopilotBrief.name]: requestCopilotBrief,
  [attachCallTranscript.name]: attachCallTranscript,
  [reserveCallTranscript.name]: reserveCallTranscript,
  [recordTranscriptFailure.name]: recordTranscriptFailure,
  [holdCallSummary.name]: holdCallSummary,
  [retryCallTranscript.name]: retryCallTranscript,
  [approveInboxItem.name]: approveInboxItem,
  [editInboxItem.name]: editInboxItem,
  [rejectInboxItem.name]: rejectInboxItem,
  [dismissInboxItem.name]: dismissInboxItem,
  [saveAgentSettings.name]: saveAgentSettings,
  [setAgentConfig.name]: setAgentConfig,
  [setKillSwitch.name]: setKillSwitch,
  [addKnowledgeFile.name]: addKnowledgeFile,
  [reindexKnowledgeFile.name]: reindexKnowledgeFile,
  [archiveKnowledgeFile.name]: archiveKnowledgeFile,
  [viewKnowledgeFile.name]: viewKnowledgeFile,
  [recordKnowledgeIndex.name]: recordKnowledgeIndex,
  [recordKnowledgeTranscript.name]: recordKnowledgeTranscript,
  [correctKnowledgeTranscript.name]: correctKnowledgeTranscript,
  [draftPlaybookDirective.name]: draftPlaybookDirective,
  [editPlaybookDirective.name]: editPlaybookDirective,
  [approvePlaybookDirective.name]: approvePlaybookDirective,
  [retirePlaybookDirective.name]: retirePlaybookDirective,
  [resolvePlaybookConflict.name]: resolvePlaybookConflict,
  [recordPlaybookCheck.name]: recordPlaybookCheck,
  [draftPlaybookFromFile.name]: draftPlaybookFromFile,
  [recordAsk.name]: recordAsk,
  [deleteAskConversation.name]: deleteAskConversation,
  [completeInboxItem.name]: completeInboxItem,
  [routeEnquiry.name]: routeEnquiry,
  [takeEnquiry.name]: takeEnquiry,
  [notifyEvent.name]: notifyEvent,
  [scanNotices.name]: scanNotices,
  [recordPush.name]: recordPush,
  [markNoticesRead.name]: markNoticesRead,
  [markAllNoticesRead.name]: markAllNoticesRead,
  [setNotificationSettings.name]: setNotificationSettings,
  [subscribePush.name]: subscribePush,
  [unsubscribePush.name]: unsubscribePush,
  // U1 vendors and supplier quotes (docs/03-roadmap-appendix/phase3.md §6.3).
  [createVendor.name]: createVendor,
  [updateVendor.name]: updateVendor,
  [archiveVendor.name]: archiveVendor,
  [setVendorContacts.name]: setVendorContacts,
  [setItemVendor.name]: setItemVendor,
  [recordVendorQuote.name]: recordVendorQuote,
  [withdrawVendorQuote.name]: withdrawVendorQuote,
  // J3 customer documents and requirements (docs/03-roadmap-appendix/phase4.md §6.3).
  [fileDocument.name]: fileDocument,
  [unfileDocument.name]: unfileDocument,
  [viewDocument.name]: viewDocument,
  [setDocumentRequirement.name]: setDocumentRequirement,
  // J7 document collection on WhatsApp (docs/03-roadmap-appendix/phase4.md §7.5).
  [requestDocuments.name]: requestDocuments,
  [deliverDocumentRequest.name]: deliverDocumentRequest,
  [receiveDocumentIntake.name]: receiveDocumentIntake,
  [scanDocumentIntake.name]: scanDocumentIntake,
  [maskDocumentIntake.name]: maskDocumentIntake,
  [reserveIntakeCopy.name]: reserveIntakeCopy,
  [classifyDocument.name]: classifyDocument,
  [setDocumentTrial.name]: setDocumentTrial,
  [fileDocumentIntake.name]: fileDocumentIntake,
  [rejectDocumentIntake.name]: rejectDocumentIntake,
  [viewDocumentIntake.name]: viewDocumentIntake,
  // TC2 Tally ingest (docs/03-roadmap-appendix/phase5.md §6.3).
  [ingestTallyBatch.name]: ingestTallyBatch,
  [recordTallySnapshot.name]: recordTallySnapshot,
  [confirmTallySnapshot.name]: confirmTallySnapshot,
  [recordTallyHeartbeat.name]: recordTallyHeartbeat,
  [recordTallyAlert.name]: recordTallyAlert,
  [registerTallyConnector.name]: registerTallyConnector,
  [mapTallyCompany.name]: mapTallyCompany,
  [unmapTallyCompany.name]: unmapTallyCompany,
  [rotateTallyConnectorKey.name]: rotateTallyConnectorKey,
  [retireTallyConnectorKey.name]: retireTallyConnectorKey,
  [revokeTallyConnector.name]: revokeTallyConnector,
  [readTallyCompanyAgain.name]: readTallyCompanyAgain,
  // TC4 the connector's releases
  [publishTallyRelease.name]: publishTallyRelease,
  // U2 purchase orders and goods receipt (docs/03-roadmap-appendix/phase3.md §7.2).
  [createPurchaseOrder.name]: createPurchaseOrder,
  [updatePurchaseOrder.name]: updatePurchaseOrder,
  [approvePurchaseOrder.name]: approvePurchaseOrder,
  [sendPurchaseOrder.name]: sendPurchaseOrder,
  [cancelPurchaseOrder.name]: cancelPurchaseOrder,
  [closePurchaseOrder.name]: closePurchaseOrder,
  [requestPurchaseOrderPdf.name]: requestPurchaseOrderPdf,
  [postGoodsReceipt.name]: postGoodsReceipt,
  [reverseGoodsReceipt.name]: reverseGoodsReceipt,
  [setReorderRule.name]: setReorderRule,
  [removeReorderRule.name]: removeReorderRule,
  [draftReorders.name]: draftReorders,
  // HR1 people and leave (docs/03-roadmap-appendix/phase5.md §5).
  [createEmployee.name]: createEmployee,
  [updateEmployee.name]: updateEmployee,
  [deactivateEmployee.name]: deactivateEmployee,
  [cancelLeaving.name]: cancelLeaving,
  [reinstateEmployee.name]: reinstateEmployee,
  [closeLeftSignIns.name]: closeLeftSignIns,
  [setShift.name]: setShift,
  [setHoliday.name]: setHoliday,
  [setLeaveType.name]: setLeaveType,
  [requestLeave.name]: requestLeave,
  [approveLeave.name]: approveLeave,
  [rejectLeave.name]: rejectLeave,
  [cancelLeave.name]: cancelLeave,
  [withdrawLeave.name]: withdrawLeave,
  [adjustLeave.name]: adjustLeave,
  // FN1 proformas and payment milestones (docs/03-roadmap-appendix/phase5.md §6.1).
  [issueProforma.name]: issueProforma,
  [cancelProforma.name]: cancelProforma,
  [planMilestonesByHand.name]: planMilestonesByHand,
  [planConfirmedMilestones.name]: planConfirmedMilestones,
  [waiveMilestone.name]: waiveMilestone,
  // TC3 reconciliation.
  [reconcileVouchers.name]: reconcileVouchers,
  [linkVoucher.name]: linkVoucher,
  [unlinkVoucher.name]: unlinkVoucher,
  [publishPaymentTerms.name]: publishPaymentTerms,
  [attachProformaPdf.name]: attachProformaPdf,
  [settleCancelledOrder.name]: settleCancelledOrder,
  [refreshMilestones.name]: refreshMilestones,
  // FN3 collections (docs/03-roadmap-appendix/phase5.md §7.2).
  [sendPaymentReminder.name]: sendPaymentReminder,
  [exportAgeing.name]: exportAgeing,
  // J1 projects
  [draftProject.name]: draftProject,
  [createProject.name]: createProject,
  [completeMilestone.name]: completeMilestone,
  [holdProject.name]: holdProject,
  [resumeProject.name]: resumeProject,
  [completeProject.name]: completeProject,
  [cancelProject.name]: cancelProject,
  [assignProject.name]: assignProject,
  [publishProjectTemplate.name]: publishProjectTemplate,
  [cancelForOrder.name]: cancelForOrder,
  // F1 field app foundation.
  [setFeatureFlag.name]: setFeatureFlag,
  [revokeMobileDevice.name]: revokeMobileDevice,
  // J2 customer loans (docs/03-roadmap-appendix/phase4.md §6.2).
  [createCustomerLoan.name]: createCustomerLoan,
  [sanctionCustomerLoan.name]: sanctionCustomerLoan,
  [disburseCustomerLoan.name]: disburseCustomerLoan,
  [rejectCustomerLoan.name]: rejectCustomerLoan,
  [waiveLoanGates.name]: waiveLoanGates,
  [createLender.name]: createLender,
  [updateLender.name]: updateLender,
  // J6 QC checklists, inspections and cost lines (docs/03-roadmap-appendix/phase4.md §7.3).
  [publishChecklist.name]: publishChecklist,
  [submitQc.name]: submitQc,
  [signoffQc.name]: signoffQc,
  [rejectQc.name]: rejectQc,
  [addCostLine.name]: addCostLine,
  [reverseCostLine.name]: reverseCostLine,
  // F4 attendance and expense capture (docs/03-roadmap-appendix/phase4.md §8.5).
  [setAttendanceSite.name]: setAttendanceSite,
  [checkIn.name]: checkIn,
  [createExpenseClaim.name]: createExpenseClaim,
  [updateExpenseClaim.name]: updateExpenseClaim,
  [submitExpenseClaim.name]: submitExpenseClaim,
  [expireAttendanceSelfie.name]: expireAttendanceSelfie,
  // HR2 attendance review and regularisation (docs/03-roadmap-appendix/phase5.md §7.4).
  [requestRegularisation.name]: requestRegularisation,
  [approveRegularisation.name]: approveRegularisation,
  [rejectRegularisation.name]: rejectRegularisation,
  [cancelRegularisation.name]: cancelRegularisation,
  [reviewCheckIns.name]: reviewCheckIns,
  // FN5 expense approval and reimbursement (docs/03-roadmap-appendix/phase5.md §8.1).
  [managerApproveExpenseClaim.name]: managerApproveExpenseClaim,
  [accountsApproveExpenseClaim.name]: accountsApproveExpenseClaim,
  [rejectExpenseClaim.name]: rejectExpenseClaim,
  [reimburseExpenses.name]: reimburseExpenses,
  [exportExpenseReimbursement.name]: exportExpenseReimbursement,
  [exportExpensesToPay.name]: exportExpensesToPay,
  // FN4 stock valuation reconciliation (docs/03-roadmap-appendix/phase5.md §7.3).
  [recordStockValuation.name]: recordStockValuation,
  [reviseStockValuation.name]: reviseStockValuation,
  // J5 scheduling board (docs/03-roadmap-appendix/phase4.md §7.2).
  [proposeSlot.name]: proposeSlot,
  [confirmSlot.name]: confirmSlot,
  [moveSlot.name]: moveSlot,
  [cancelSlot.name]: cancelSlot,
  [doneSlot.name]: doneSlot,
  [saveCrew.name]: saveCrew,
  [recordUnavailability.name]: recordUnavailability,
  [removeUnavailability.name]: removeUnavailability,
  [recordLeaveUnavailability.name]: recordLeaveUnavailability,
  [recordPersonLeaveUnavailability.name]: recordPersonLeaveUnavailability,
  [settleLeaveUnavailability.name]: settleLeaveUnavailability,
  // HP1 in-app help and feedback.
  [submitFeedback.name]: submitFeedback,
  [requestGuide.name]: requestGuide,
  // DP1 privacy rights requests, incidents and the grievance contact
  [logPrivacyRequest.name]: logPrivacyRequest,
  [startPrivacyRequest.name]: startPrivacyRequest,
  [answerPrivacyRequest.name]: answerPrivacyRequest,
  [refusePrivacyRequest.name]: refusePrivacyRequest,
  [exportPrivacyRequest.name]: exportPrivacyRequest,
  [erasePrivacyRequest.name]: erasePrivacyRequest,
  [choosePrivacyItem.name]: choosePrivacyItem,
  [choosePrivacyCopyChat.name]: choosePrivacyCopyChat,
  [recordPrivacyExport.name]: recordPrivacyExport,
  [expirePrivacyExports.name]: expirePrivacyExports,
  [purgeErasedFiles.name]: purgeErasedFiles,
  [recordPrivacyIncident.name]: recordPrivacyIncident,
  [notifyPrivacyIncident.name]: notifyPrivacyIncident,
  [notePrivacyIncident.name]: notePrivacyIncident,
  [closePrivacyIncident.name]: closePrivacyIncident,
  [setPrivacyContact.name]: setPrivacyContact,
  // J4 PM Surya Ghar and subsidy gates (docs/03-roadmap-appendix/phase4.md §7.1).
  [openSubsidy.name]: openSubsidy,
  [updateSubsidyApplication.name]: updateSubsidyApplication,
  [enhanceSubsidyLoad.name]: enhanceSubsidyLoad,
  [completeSubsidySurvey.name]: completeSubsidySurvey,
  [sanctionSubsidyLoad.name]: sanctionSubsidyLoad,
  [approveSubsidyRegistration.name]: approveSubsidyRegistration,
  [approveSubsidyFeasibility.name]: approveSubsidyFeasibility,
  [signSubsidyAgreement.name]: signSubsidyAgreement,
  [deliverSubsidyMaterial.name]: deliverSubsidyMaterial,
  [completeSubsidyInstallation.name]: completeSubsidyInstallation,
  [signoffSubsidyQc.name]: signoffSubsidyQc,
  [installSubsidyNetMeter.name]: installSubsidyNetMeter,
  [creditSubsidy.name]: creditSubsidy,
  [cancelSubsidy.name]: cancelSubsidy,
  [submitSubsidyGate.name]: submitSubsidyGate,
  [resubmitSubsidyGate.name]: resubmitSubsidyGate,
  [approveSubsidyGate.name]: approveSubsidyGate,
  [rejectSubsidyGate.name]: rejectSubsidyGate,
  // J10 DISCOM packs (docs/03-roadmap-appendix/phase4.md §8.3).
  [prepareDiscomPack.name]: prepareDiscomPack,
  [attachDiscomPack.name]: attachDiscomPack,
  // RP1a the report library (docs/03-roadmap-appendix/phase6.md §5).
  [exportReport.name]: exportReport,
  // J9 visit booking (docs/03-roadmap-appendix/phase4.md §8.2).
  [bindVisitOffer.name]: bindVisitOffer,
  [bookVisit.name]: bookVisit,
  [offerVisit.name]: offerVisit,
  [proposeVisit.name]: proposeVisit,
  [remindVisits.name]: remindVisits,
  // AU1 promotion, Automatic and demotion (docs/03-roadmap-appendix/phase6.md §5).
  [signOffPromotion.name]: signOffPromotion,
  [checkDemotions.name]: checkDemotions,
  [noteReversal.name]: noteReversal,
  // AG2 the Project Orchestrator: a late step's alert and its dismissal.
  [alertLateStep.name]: alertLateStep,
  [dismissLateStep.name]: dismissLateStep,
  // J11 handover, warranty and the CMC register (docs/03-roadmap-appendix/phase4.md §9.1).
  [prepareHandoverKit.name]: prepareHandoverKit,
  [attachHandoverKit.name]: attachHandoverKit,
  [renewCmc.name]: renewCmc,
  [remindCmc.name]: remindCmc,
  // F3 field jobs in the app.
  [saveSurvey.name]: saveSurvey,
  [submitSurvey.name]: submitSurvey,
  [addSurveyPhoto.name]: addSurveyPhoto,
  [removeSurveyPhoto.name]: removeSurveyPhoto,
  [signHandover.name]: signHandover,
  [arriveDispatch.name]: arriveDispatch,
  // HR3 incentives (docs/03-roadmap-appendix/phase5.md §8.3).
  [publishIncentiveRule.name]: publishIncentiveRule,
  [archiveIncentiveRule.name]: archiveIncentiveRule,
  [resumeIncentiveRule.name]: resumeIncentiveRule,
  [closeIncentiveMonth.name]: closeIncentiveMonth,
  [releaseOrderIncentives.name]: releaseOrderIncentives,
  [withdrawOrderIncentives.name]: withdrawOrderIncentives,
  [cancelOrderIncentives.name]: cancelOrderIncentives,
  [copyPartnerIncentive.name]: copyPartnerIncentive,
  [confirmIncentiveMonth.name]: confirmIncentiveMonth,
  [cancelIncentive.name]: cancelIncentive,
  // HR4 the monthly sheet for the CA (docs/03-roadmap-appendix/phase5.md §9.1).
  [issueSalarySheet.name]: issueSalarySheet,
  [recordSalarySheetFile.name]: recordSalarySheetFile,
  [reserveSalarySheetFile.name]: reserveSalarySheetFile,
  [downloadSalarySheet.name]: downloadSalarySheet,
} as const satisfies Record<string, RegisteredCommand>);

/**
 * Commands a test defines to exercise the runner itself (an event that fails after it is stored,
 * a timing line). Only `@shakti/domain/testing` adds one, and ESLint lets only tests import it.
 */
const testCommands = new WeakSet<AnyCommand>();

export function allowTestCommand(command: AnyCommand): void {
  testCommands.add(command);
}

/**
 * Whether `executeCommand()` may run this command: the registry's own object under its name, so a
 * command defined anywhere else, even under a registered name, never runs (audit ARCH-1).
 */
export function isRegistered(command: AnyCommand): boolean {
  return (
    (commands as Record<string, AnyCommand | undefined>)[command.name] === command ||
    testCommands.has(command)
  );
}

export function getCommand(name: string): AnyCommand {
  const command = (commands as Record<string, AnyCommand | undefined>)[name];
  if (!command) throw new DomainError('not_found', `no command named ${name}`, { command: name });
  return command;
}
