export { defineCommand } from './command/define-command';
export type { AnyCommand, Command, PermissionByInput, Requirement } from './command/define-command';
export type { AuditChange, CommandContext, DomainEvent, NestedRunOptions } from './command/context';
export {
  runCommand,
  checkPermission,
  failureOf,
  RUNNER_REASONS,
  SHARED_CONSTRAINT_REASONS,
} from './command/run-command';
export type { FailureStage, RunOptions } from './command/run-command';
export { AUTH_EVENT_FIELDS, redactAuthEvent, redactForAudit } from './audit/redact';
export { auditDevice, auditIp, databaseAuditSink, memoryAuditSink } from './audit/sink';
export type { AuditRecord, AuditSink, ClientMeta } from './audit/sink';
export { databaseOutboxSink, memoryOutboxSink } from './outbox/sink';
export type { OutboxRecord, OutboxSink } from './outbox/sink';
export { OUTBOX_BATCH_SIZE, OUTBOX_MAX_ATTEMPTS, runOutboxPublisher } from './outbox/publisher';
export type { OutboxPublisherOptions } from './outbox/publisher';
export { deliveryDeduplicationId, memoryEventPublisher } from './ports/event-publisher';
export { canonicalJson, inputHash } from './idempotency/hash';
export { databaseIdempotencyStore, memoryIdempotencyStore } from './idempotency/store';
export type { IdempotencyClaim, IdempotencyStore } from './idempotency/store';
// F1: the Redis front of idempotency_keys for the field app's mutations.
export { IDEMPOTENCY_FRONT_SECONDS } from './idempotency/front';
export type { EventPublisher, PublishResult } from './ports/event-publisher';
export { commands, getCommand } from './command/registry';
export { executeCommand, executeQuery } from './command/execute';
export type { ExecuteOptions } from './command/execute';
export { updateEntity } from './commands/org/update-entity';
export {
  archiveEntityChannel,
  restoreEntityChannel,
  setEntityChannel,
} from './commands/org/channels';
export { recordPhoneDnd } from './commands/crm/record-phone-dnd';
export { sendWhatsAppMessage } from './commands/messaging/send-message';
export { sendWhatsAppReply } from './commands/messaging/reply';
export { requestTemplate } from './commands/messaging/template-request';
export { handOffWhatsAppThread, returnWhatsAppThread } from './commands/messaging/threads';
export { registerWhatsAppTemplate } from './commands/messaging/templates';
export { sendWhatsAppMilestone, setWhatsAppMilestone } from './commands/messaging/milestones';
export { queueWhatsAppAnswer } from './commands/messaging/answers';
// W2 media retention.
export {
  expireWhatsAppMedia,
  recordWhatsAppMediaOrphans,
} from './commands/messaging/media-retention';
export {
  dueWhatsAppMedia,
  MEDIA_KEYS_MAX,
  whatsAppMediaKeysKept,
  whatsAppMediaOrphansLast,
} from './queries/messaging/media-retention';
export {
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
} from './commands/messaging/platform';
export { ingestLead } from './commands/crm/ingest-lead';
export { setLeadQualification } from './commands/crm/lead-qualification';
export {
  archiveIngestSource,
  createIngestKey,
  recordSourceQuestions,
  revokeIngestKey,
  setIngestSource,
} from './commands/crm/ingest-sources';
export { hashIngestKey, newIngestKey } from './crm/ingest-key';
export { formQuestions, ingestIdempotencyKey, isTicked, mapFormAnswers } from './crm/ingest-map';
export type { FormAnswer, MappedLead, SourceMapping } from './crm/ingest-map';
export {
  findIngestKey,
  findIngestSource,
  ingestSourceToken,
  listIngestSources,
  listUnownedIngestLeads,
  readLeadQualification,
  readWaitingLeads,
} from './queries/crm/ingest-sources';
export type { FoundIngestSource } from './queries/crm/ingest-sources';
export { dialCall, recordedDndState } from './commands/calls/dial-call';
export { playCallRecording } from './commands/calls/play-recording';
export {
  deleteVoiceNote,
  noteWhatsAppVideo,
  playVoiceNote,
} from './commands/messaging/voice-notes';
export {
  attachCallRecording,
  callRecordingKey,
  callRecordingName,
  deleteCallRecording,
  recordProviderCall,
  toProviderCallDto,
} from './commands/calls/provider-calls';
export {
  inboundCallLines,
  missedCallCallbackDue,
  recordInboundCall,
  signalRinging,
} from './commands/calls/inbound-calls';
export { readScreenPop } from './queries/calls/screen-pop';
export type { InboundCallLine } from './commands/calls/inbound-calls';
export { placeDial } from './calls/place-dial';
export {
  dialReadiness,
  dueCallRecordings,
  dueVoiceNotes,
  ownDialPhone,
  ownProviderCall,
  playableRecordings,
  providerCallForReport,
  toDialReadiness,
  unendedProviderCalls,
  dialPhoneTaken,
} from './queries/calls/provider-calls';
export type { PlaceDialDeps } from './calls/place-dial';
export {
  ClickToDialNotSetUp,
  ClickToDialRefused,
  ClickToDialUncertain,
  fakeClickToDial,
  unreachableClickToDial,
} from './ports/click-to-dial';
export type { ClickToDial, ClickToDialRequest, PlacedProviderCall } from './ports/click-to-dial';
export { listEntityChannels, listOutOfUseEntityChannels } from './queries/org/list-channels';
export { dialFacts, dndRecordInput, toDialPlanDto } from './queries/calls/dial-plan';
export { createLead } from './commands/crm/create-lead';
export { moveOpportunityStage } from './commands/crm/move-opportunity-stage';
export { assignOpportunity } from './commands/crm/assign-opportunity';
export { setCallerProfile, setDialPhone, setPresence } from './commands/crm/caller-profiles';
export { handOverLead } from './commands/crm/hand-over-lead';
export { reassignAllLeads, REASSIGN_ALL_LIMIT } from './commands/crm/reassign-all';
export {
  listCallerProfiles,
  loadOwnPresence,
  loadOwnPresences,
  type OwnPresence,
} from './queries/crm/caller-profiles';
export { pickCaller, pickConverter, qualifiesAsConverter } from './crm/handover';
export type { CallerCandidate, ConverterCandidate, HandoverLead } from './crm/handover';
export { nurtureOpportunity } from './commands/crm/nurture-opportunity';
export { recordSizing } from './commands/crm/record-sizing';
export { reopenOpportunity } from './commands/crm/reopen-opportunity';
export { winOpportunity } from './commands/crm/win-opportunity';
export { loseOpportunity } from './commands/crm/lose-opportunity';
export {
  archiveStage,
  createStage,
  reorderStages,
  updatePipeline,
  updateStage,
} from './commands/crm/pipeline-settings';
export { savePipeline } from './commands/crm/save-pipeline';
export { setDispositions } from './commands/crm/set-dispositions';
export { setAccountTier } from './commands/crm/set-account-tier';
export { createQuote } from './commands/sales/create-quote';
export { sendQuote } from './commands/sales/send-quote';
export { requoteQuote } from './commands/sales/requote';
export { withdrawQuote } from './commands/sales/withdraw-quote';
export { expireQuotes, QUOTE_EXPIRY_BATCH } from './commands/sales/expire-quotes';
export { anonymiseStaleLeads, LEAD_RETENTION_BATCH } from './commands/crm/anonymise-stale-leads';
export { claimWebhook, markWebhook, replayWebhook, sweepWebhooks } from './commands/webhooks/inbox';
export { countStaleLeads } from './queries/crm/stale-leads';
export { attachQuotePdf } from './commands/sales/attach-quote-pdf';
export { acceptQuote } from './commands/sales/accept-quote';
export { acceptQuoteRemote } from './commands/sales/accept-quote-remote';
export { createSalesOrder } from './commands/sales/create-order';
export { confirmSalesOrder } from './commands/sales/confirm-order';
export { releaseCredit } from './commands/sales/release-credit';
export { cancelSalesOrder } from './commands/sales/cancel-order';
export { recordDealerOutstanding, setDealerTerms } from './commands/sales/dealer-credit';
export { setTarget } from './commands/sales/set-target';
export {
  myProgress,
  targetsGrid,
  targetsScreen,
  teamProgress,
  currentStarts,
} from './queries/sales/targets';
export {
  homeCaller,
  homeCredit,
  homePipeline,
  homeResponseTimes,
  homeSales,
  salesGroupTotal,
  // RP1a: the Executive's sales by segment, cash and agents; the General Manager's service figures.
  agentsOverview,
  cashGroupTotal,
  homeAgents,
  homeCash,
  homeSalesBySegment,
  homeSlas,
  salesBySegmentGroupTotal,
} from './queries/home/home';
// Home's day: the callers' and team lead's, the Lead Converter's, the Executive's, the projects',
// the goods', the week's and the people's reads, each of one company.
export {
  homeCallbacks,
  homeChatsWaiting,
  homeLateCallbacks,
  homeLateFirstCalls,
  homeLeadsWithoutOwner,
  homeNewLeads,
  homeTeamCallbacks,
  homeTeamCallsLate,
} from './queries/home/calls';
export {
  homeLeadsHandedOver,
  homeOrdersPaymentLate,
  homeQuotesToday,
  homeQuotesUnanswered,
} from './queries/home/converter';
export {
  homeDispatches,
  homeDispatchesToCollect,
  homeDispatchesWithoutEway,
  homePurchaseOrdersLate,
  homePurchaseOrdersToApprove,
} from './queries/home/goods';
export { homeClaimsToCheck, homeLeaveToDecide } from './queries/home/answers';
export { HOME_WAITING_READS } from './queries/home/kinds';
export { homeHeldOrders, homeOrdersByDay, homeUnpricedLists } from './queries/home/orders';
export { homePastDue } from './queries/home/past-due';
export { homePeople } from './queries/home/people';
export { homeLateProjects, homeOwnVisits, homeVisits } from './queries/home/projects';
export { homeWeek } from './queries/home/week';
// The homes of the work: the store's, the Project Manager's, the engineer's, Accounts' and HR's.
export {
  homeClaimsAtSupplier,
  homeCountsToCheck,
  homeDispatchesToSend,
  homeGoodsIn,
} from './queries/home/inventory';
export {
  homeApprovalsToSend,
  homeChecksToSign,
  homePapersToFile,
  homeSchedule,
  homeVisitsToBook,
} from './queries/home/project-manager';
export { homeJob } from './queries/home/engineer';
export {
  homeClaimsToPay,
  homeDealersOverLimit,
  homeHadStock,
  homeMoneyWork,
  homeTallyHeld,
  homeTallyUnmatched,
  homeWhoToAsk,
} from './queries/home/accounts';
export { homeAttendanceToDecide, homeLeaveAsked, homeRolesOf } from './queries/home/hr';
export {
  isPeriodStart,
  periodBounds,
  periodEndOn,
  periodStartOn,
  progressFraction,
} from './sales/targets';
export { refreshLeadScores, rescoreLead, setScoreRules } from './commands/crm/score-rules';
export { dismissDuplicate, scanDuplicates, suggestDuplicate } from './commands/crm/duplicates';
export { mergeCustomers, mergeLeads, unmergeCustomers } from './commands/crm/merges';
export {
  createReferralPartner,
  setCommissionRule,
  setReferralPartner,
} from './commands/crm/referrals';
export { applyLeadAttribution, scoreLeads } from './commands/crm/lead-attribution';
export { scoreLead } from './crm/score';
export { createTask, completeTask, rescheduleTask, cancelTask } from './commands/crm/tasks';
export { createTag, archiveTag, tagLead, untagLead } from './commands/crm/tags';
export { updateAccount, updateContact, upsertSite, addNote } from './commands/crm/customer';
export { addContact } from './commands/crm/add-contact';
export { recordConsent, withdrawConsent } from './commands/crm/consent';
export { logCall } from './commands/calls/log-call';
export {
  dialNumber,
  listCallQueue,
  listTeamQueues,
  listTeamQueuesAcross,
  loadCallLead,
} from './queries/calls/call-queue';
export { loadCallingTeamAcross, countUnownedLeads } from './queries/calls/calling-team';
export { afterUnanswered, callingStartOnDay, nurtureCallTimes } from './telecom/call-schedule';
export { setPrice } from './commands/pricing/set-price';
export {
  approvePriceList,
  archivePriceList,
  createPriceList,
} from './commands/pricing/price-lists';
export { archiveItem, createItem, restoreItem, updateItem } from './commands/catalogue/items';
// H1 stock ledger
export {
  archiveBin,
  archiveHub,
  createBin,
  createHub,
  updateBin,
  updateHub,
} from './commands/inventory/hubs';
export { adjustStock, reverseStock, transferStock } from './commands/inventory/stock';
// R3 warranty claims
export {
  identifyWarrantySerial,
  raiseWarrantyClaim,
  raiseWarrantyRma,
  rejectWarrantyClaim,
  replaceWarranty,
  settleWarrantyClaim,
} from './commands/inventory/warranty';
export { getWarrantyClaim, readWarrantyClaimCosts } from './queries/inventory/warranty';
// Q1 labels
export { printLabels, reprintLabels } from './commands/inventory/labels';
export { loadLabelsForPrint, resolveScannedCode } from './queries/inventory/labels';
export { labelPayload, parseLabelPayload, type ParsedLabel } from './labels/payload';
export { getHub, listHubNames, listHubs } from './queries/inventory/hubs';
export {
  getSerial,
  getStockCard,
  listStockBalances,
  readItemValue,
  readStockValuation,
} from './queries/inventory/stock';
// vs-stock: the stock, dispatch and count screens' reads
export { listRunningLow, listStockItems, readStockTabs } from './queries/inventory/stock-lists';
export { readItemOrders } from './queries/inventory/item-orders';
export {
  findDispatches,
  listDispatchWork,
  readDispatchTabs,
  readPickBins,
} from './queries/inventory/dispatch-work';
export { listCountWork, readCountDifferences, readCountTabs } from './queries/inventory/count-work';
// vs-returns: the returns, leftovers and warranty claims screens' reads
export {
  listReturnSources,
  listReturnWork,
  readReturnTabs,
  readReturnWaiters,
} from './queries/inventory/return-work';
export { listLeftovers } from './queries/inventory/leftovers';
export {
  listClaimWork,
  listCustomerProducts,
  readClaimLog,
  readClaimTabs,
} from './queries/inventory/claim-work';
export { existingSerialsOf } from './stock/serials';
// H3 stock counts
export {
  cancelStockCount,
  recordStockCount,
  recountStockCount,
  startStockCount,
  submitStockCount,
} from './commands/inventory/counts';
export { postStockCount } from './commands/inventory/counts-post';
export {
  getStockCountReview,
  getStockCountSheet,
  listStockCounts,
} from './queries/inventory/counts';
// H2 reservations and availability
export {
  extendReservation,
  moveReservation,
  releaseReservation,
} from './commands/inventory/reservations';
export {
  fillBackorders,
  scanReservations,
  RESERVATION_BATCH,
} from './commands/inventory/reservations-jobs';
// D2 dispatch, challans and the e-way bill gate
export {
  cancelDispatch,
  createDispatch,
  deliverDispatch,
  departDispatch,
  pickDispatch,
  readyDispatch,
  recordEwayBill,
} from './commands/inventory/dispatch';
export {
  attachChallanPdf,
  EWAY_WATCH_BATCH,
  watchEwayBills,
} from './commands/inventory/dispatch-jobs';
export { loadChallanForPrint } from './queries/inventory/dispatch-print';
export {
  listDispatches,
  listLapsingDispatches,
  listOrderDispatches,
  readDispatchSheet,
  resolveDispatchScan,
} from './queries/inventory/dispatch';
// R2 returns and the surplus pool
export {
  cancelReturn,
  createReturn,
  disposeReturn,
  receiveReturn,
  sendReturn,
  updateReturn,
} from './commands/inventory/returns';
export {
  logSurplus,
  reuseSurplus,
  scrapSurplus,
  unholdSurplus,
} from './commands/inventory/surplus';
export {
  listSurplusSuggestions,
  readReturnSheet,
  readReturnSource,
} from './queries/inventory/returns';
// H4 the Inventory home, the stock reports and their download, serials in ⌘K
export { exportInventoryReport } from './commands/inventory/report-export';
export { readInventoryHome } from './queries/inventory/home';
export {
  readBackorders,
  readMovements,
  readPurchaseOrderReport,
  readStockAgeing,
  readStockOnHand,
} from './queries/inventory/reports';
export { searchSerials } from './queries/inventory/serial-search';
// G3's Phase 3 alerts: the counts and the ledger check the hourly jobs check reads (g3-phase3-exit).
export {
  readStockAlertCounts,
  checkStockLedger,
  type StockAlertCounts,
  type StockLedgerMismatch,
} from './queries/platform/stock-alert-counts';
// J8 DCR/ALMM and loan gates on dispatch
export { setSerialDcrCertificate } from './commands/inventory/serial-dcr';
export { readDispatchHolds } from './queries/inventory/dispatch-holds';
export { readDispatchGates, readOrderDispatchGates } from './queries/inventory/dispatch-gates';
export {
  previewLineAvailability,
  readLineAvailability,
  readsStockCounts,
} from './queries/inventory/availability';
export {
  listItemBackorders,
  listReservations,
  RESERVATION_LIST_LIMIT,
} from './queries/inventory/reservations';
export { archiveKit, createKit, updateKit } from './commands/catalogue/kits';
export { setPumpCurve } from './commands/catalogue/pump-curve';
// U1 vendors and supplier quotes.
export { archiveVendor, createVendor, updateVendor } from './commands/procurement/vendors';
export { setItemVendor, setVendorContacts } from './commands/procurement/vendor-links';
export { recordVendorQuote, withdrawVendorQuote } from './commands/procurement/quotes';
// U2 purchase orders and goods receipt.
export {
  approvePurchaseOrder,
  cancelPurchaseOrder,
  closePurchaseOrder,
  createPurchaseOrder,
  requestPurchaseOrderPdf,
  sendPurchaseOrder,
  updatePurchaseOrder,
} from './commands/procurement/orders';
export { postGoodsReceipt, reverseGoodsReceipt } from './commands/procurement/receipts';
export { draftReorders, removeReorderRule, setReorderRule } from './commands/procurement/reorder';
export { poLineAmount, purchaseOrderTotals, stockUnitCost } from './procurement/po-totals';
export { purchaseOrderPdfFileId } from './procurement/po-pdf';
export {
  getPurchaseOrder,
  getPurchaseOrderPdf,
  purchaseOrderForPrint,
  purchaseOrderMailTo,
  getReceiveGoods,
  listGoodsReceipts,
  listPurchaseOrders,
  listReorderRules,
  purchaseOrderOverdue,
  readsOrders,
} from './queries/procurement/order-queries';
export type {
  PurchaseOrderMailTo,
  PurchaseOrderPdfState,
  PurchaseOrderPrintData,
} from './queries/procurement/order-queries';
export {
  findVendorsNamed,
  readQuoteComparison,
  getVendor,
  listItemVendorRates,
  listItemVendors,
  listVendors,
} from './queries/procurement/vendor-queries';
export { readsRates, readsVendors } from './queries/procurement/vendor-read';
// vs-buying: purchase orders as work, what they come to, what came in, and the vendors
export {
  listPurchaseWork,
  purchaseWorkOnly,
  purchaseWorkOpensOn,
  purchaseWorkRows,
  readPurchaseTabs,
} from './queries/procurement/purchase-work';
export { readPurchaseOrderWorth } from './queries/procurement/purchase-worth';
export { readPurchaseArrivals } from './queries/procurement/purchase-arrivals';
export { listVendorWork, readVendorTabs } from './queries/procurement/vendor-work';
// J3 customer documents and requirements (docs/03-roadmap-appendix/phase4.md §6.3).
export { fileDocument, unfileDocument, viewDocument } from './commands/documents/documents';
export { setDocumentRequirement } from './commands/documents/requirements';
export {
  CUSTOMER_DOCUMENTS_LIMIT,
  listCustomerDocuments,
  listDocumentRequirements,
  missingDocuments,
  readDocument,
} from './queries/documents/documents';
// J7 document collection on WhatsApp (docs/03-roadmap-appendix/phase4.md §7.5).
export { deliverDocumentRequest, requestDocuments } from './commands/documents/request';
export {
  maskDocumentIntake,
  reserveIntakeCopy,
  receiveDocumentIntake,
  scanDocumentIntake,
} from './commands/documents/intake';
export { classifyDocument } from './commands/documents/classify';
export { setDocumentTrial } from './commands/documents/trial';
export {
  fileDocumentIntake,
  rejectDocumentIntake,
  viewDocumentIntake,
} from './commands/documents/queue';
export { readDocumentSettings } from './queries/documents/queue';
export { decideFiling } from './documents/filing-decision';
export { takeInWhatsAppDocument, type TakeInDeps } from './documents/take-in';
// J2 customer loans.
export { createCustomerLoan } from './commands/crm/loans-create';
export { sanctionCustomerLoan } from './commands/crm/loans-sanction';
export { disburseCustomerLoan } from './commands/crm/loans-disburse';
export { rejectCustomerLoan } from './commands/crm/loans-reject';
export { waiveLoanGates } from './commands/crm/loans-waive';
export { createLender, updateLender } from './commands/crm/loans-lenders';
export {
  getOrderLoans,
  listAccountLoans,
  listLenders,
  orderLoanGate,
  readCustomerLoan,
} from './queries/crm/loans';
export { serialMatchesPattern, serialsOutsidePattern } from './catalogue/serial-pattern';
export type { ItemSerialPattern } from './catalogue/serial-pattern';
export { setTaxRate } from './commands/tax/set-tax-rate';
export { setCompositeRule } from './commands/tax/set-composite-rule';
export { takeBackTaxRate } from './commands/tax/take-back-tax-rate';
export { takeBackCompositeRule } from './commands/tax/take-back-composite-rule';
export { inviteUser } from './commands/admin/invite-user';
export { setUserRoles } from './commands/admin/set-user-roles';
export { setRolePermissions } from './commands/admin/set-role-permissions';
export { archiveTeam, createTeam, renameTeam } from './commands/admin/teams';
export { needsTeam } from './auth/needs-team';
export { suspendUser, reactivateUser } from './commands/admin/user-status';
export { revokeSession } from './commands/admin/revoke-session';
export { resetTwoFactor } from './commands/admin/two-factor-reset';
export { clearSignInLock } from './commands/admin/clear-sign-in-lock';
// F1 field app foundation.
export { setFeatureFlag } from './commands/admin/set-feature-flag';
export { revokeMobileDevice } from './commands/field/revoke-device';
export { listMobileDevices } from './queries/field/devices';
export {
  clickToDialOn,
  readFeatureFlags,
  resolveFeatureFlags,
  type FeatureFlagRow,
} from './queries/field/feature-flags';
export { fieldAppProfile } from './queries/field/me';
// F2 sync engine.
export { syncPull, SYNC_OVERLAP_MS, type SyncPullOutcome, type SyncPullRequest } from './sync/pull';
export { syncPush, type SyncPushOptions } from './sync/push';
export { SYNC_REGISTRY, pushableCommand, type SyncCollectionSpec } from './sync/collections';
// G4: what a push refused for now is, for the phones' sync record.
export { RETRY_LATER_CODES, RETRY_LATER_REASONS } from './sync/conflicts';
export { replayDeadLetter } from './commands/integrations/replay-dead-letter';
export { runDeliveryProbe } from './commands/platform/run-probe';
export { requestPrintProof } from './commands/print/request-proof';
export { setTheme } from './commands/profile/set-theme';
export { setContrast } from './commands/profile/set-contrast';
// SR1 hardening: a person's own sign-ins
export { endOwnSession, signOutOwnPhone } from './commands/profile/sign-ins';
export { listOwnSignIns } from './queries/profile/sign-ins';
export { deleteView, saveView } from './commands/profile/saved-views';
export { listSavedViews, toSavedViewDto } from './queries/profile/saved-views';
export { issueRealtimeToken } from './commands/realtime/issue-token';
export {
  recordVoiceSession,
  refreshVoiceToken,
  startVoiceSession,
} from './commands/voice/sessions';
export { setVoiceStop } from './commands/voice/stop';
export { readVoiceStopped, readVoiceStoppedAt } from './queries/voice/stop';
export { readVoiceSpend } from './queries/voice/spend';
export {
  liveVoiceSession,
  liveVoiceSessionFacts,
  voiceToday,
  type VoiceToday,
  voiceSessionLive,
  voiceSessionNotAfter,
  voiceRecordingUpload,
  type VoiceSessionFacts,
} from './queries/voice/sessions';
export { voiceSessionPrincipal } from './auth/voice-principal';
// VC1 Voice Command mode
export {
  confirmVoiceCommand,
  discardVoiceCommand,
  proposeVoiceCommand,
} from './commands/voice/commands';
export { voiceCommandTypesFor, VOICE_COMMAND_TYPES } from './commands/voice/command-types';
export { listVoiceCommands } from './queries/voice/commands';
export { listVoiceCommandLinks } from './queries/voice/command-links';
export { createImportJob } from './commands/imports/create-job';
export { mapImportJob } from './commands/imports/map-job';
export { previewImportJob } from './commands/imports/preview-job';
export {
  commitImportBatch,
  commitImportJob,
  IMPORT_BATCH_BUDGET_MS,
  ROW_BY_ROW_SLICE_MS,
  SET_BASED_MIN_MS,
} from './commands/imports/commit-job';
export { rollbackImportJob } from './commands/imports/rollback-job';
export { discardImportJob } from './commands/imports/discard';
export { failImportJob } from './commands/imports/fail-job';
export { maskImportIdentity, recordImportPurgeFailure } from './commands/imports/mask-identity';
export { purgeImportRows, recordImportFilesDeleted } from './commands/imports/purge';
export { importFilesToDelete, nextImportJobToCheck } from './queries/imports/import-purge';
export {
  maskIdentityText,
  namesAadhaar,
  namesPhone,
  withoutIdentityNumbers,
} from './imports/identity-columns';
export { lookupPin } from './queries/crm/pin-lookup';
export { gstStateCode } from './imports/gst-states';
export { checkAccountRow, companyNames, foldAccountRows } from './imports/accounts';
export { checkPinCodeRow, localityName } from './imports/pin-codes';
export {
  getImportJob,
  getImportReconciliation,
  listImportJobs,
  listImportRows,
  listImportTemplates,
  readImportTabs,
} from './queries/imports/import-queries';
// vs-buying: the kinds of file a person may bring in
export { listImportKinds } from './queries/imports/import-kinds';
export {
  parseImportFile,
  detectHeaderRow,
  detectImportFormat,
  importFileReadable,
} from './imports/parse';
export type { ImportFileReason, ParsedImportFile } from './imports/parse';
export { checkLeadRow, firstRowByPhone, leadCandidate } from './imports/leads';
export { assertImportJobMove, canMoveImportJob } from './imports/job-state';
export { importRowKey, rollbackChunks } from './imports/row-key';
export {
  assertFileKey,
  contentDisposition,
  assertListPrefix,
  LIST_PAGE_MAX,
  localDiskFileStore,
  memoryFileStore,
  PRESIGN_SECONDS,
  rfc5987,
  sha256Hex,
  signLocalGrant,
  verifyLocalGrant,
} from './ports/file-store';
export type {
  FileStore,
  ListOptions,
  LocalDiskOptions,
  LocalGrant,
  PresignedGet,
  PresignedPut,
  PresignGetOptions,
  PresignPutRequest,
  StoredKey,
  StoredKeyPage,
  StoredObject,
} from './ports/file-store';
export { loadUserDto } from './queries/admin/user-dto';
export { invitationFacts } from './queries/admin/invitation';
export type { InvitationFacts } from './queries/admin/invitation';
export {
  groupUserGrants,
  intersectGrants,
  parseUserAccess,
  principalForAll,
  principalForEntity,
  resolvePrincipalFromGrants,
} from './auth/resolve-principal';
export type { EntityGrants, ResolveOutcome, UserAccess } from './auth/resolve-principal';
export {
  createLockout,
  createSignInGuard,
  lockoutDelaySeconds,
  LOCKOUT_FREE_ATTEMPTS,
  SIGN_IN_ACCOUNT_CAP,
  SIGN_IN_NOTICE_EVERY,
} from './auth/lockout';
export type { Lockout, LockoutPlace, SignInGuard, SignInPlace } from './auth/lockout';
export { greaterNumber, memoryKeyValue } from './ports/key-value';
export type { KeyValue } from './ports/key-value';
export { consoleMailer, memoryMailer, recipientOnlyMailer } from './ports/mailer';
export { jsonLogger, memoryLogger, redact, redactError, redactText } from './ports/logger';
export type { Logger, LogLevel } from './ports/logger';
export type { MailAttachment, Mailer, MailMessage } from './ports/mailer';
export { listAuditPeople, queryAudit, toAuditLogDto } from './queries/audit/query-audit';
export { companyStanding, listEntities } from './queries/org/list-entities';
export { readOutboxHealth } from './queries/platform/outbox-health';
export { readWebhookHealth, type StoredWebhookHealth } from './queries/platform/webhook-health';
// G2's Phase 2 alerts: the counts the hourly jobs check reads (g2-alerts).
export { readAlertCounts, type AlertCounts } from './queries/platform/alert-counts';
// G4: the Phase 4 alerts' counts, and J7's classification for the document measure.
export { readFieldAlertCounts, type FieldAlertCounts } from './queries/platform/field-alert-counts';
export { classifyPictures } from './ai/documents/evaluate';
// G5: the review queue's counts for the Phase 5 alerts.
export {
  readFinanceAlertCounts,
  type FinanceAlertCounts,
} from './queries/platform/finance-alert-counts';
export {
  readTallyConnectorStretches,
  type TallyConnectorStretch,
} from './queries/platform/tally-connector-stretches';
export {
  JOB_RUN_LIMIT_MINUTES,
  readScheduledJobs,
  scheduledJobHealth,
  scheduleEveryHours,
} from './queries/platform/scheduled-jobs';
export type { ScheduledJobReport, ScheduledJobRow } from './queries/platform/scheduled-jobs';
export type { OutboxHealth } from './queries/platform/outbox-health';
export { ENTITY_COLUMNS, toEntityDto } from './queries/org/entity-dto';
export type { EntityRow } from './queries/org/entity-dto';
export {
  bankCipherContext,
  bankFacts,
  mayReadBankDetails,
  openBankDetails,
  readEntityBankDetails,
  readSealedBankDetails,
  sealBankDetails,
} from './queries/org/bank-details';
export { loadCompanyForPrint } from './queries/org/company-print';
export type { CompanyForPrint } from './queries/org/company-print';
export { customerScope, readAcrossCompanies } from './queries/across-companies';
export type { CompanyRead } from './queries/across-companies';
export { listLeads, listLeadsAcross, countLeads } from './queries/crm/list-leads';
export type { LeadPage, ListLeadsOptions } from './queries/crm/list-leads';
export {
  countCustomerViewsAcross,
  customerViewsOf,
  listCustomersWithWorkAcross,
} from './queries/crm/customer-views';
export {
  loadCustomerHeader,
  loadCustomerOpen,
  loadCustomerPeople,
  loadCustomerSales,
} from './queries/crm/customer-page';
export { loadDuplicatePairAcross } from './queries/crm/duplicate-pair';
export { listLeadRowsAcross } from './queries/crm/list-lead-rows';
export { countLeadViewsAcross, leadViewsOf } from './queries/crm/lead-views';
export {
  countBoardKindsAcross,
  listBoardLeads,
  listBoardLeadsAcross,
  listBoardStageLeads,
  listBoardStageLeadsAcross,
} from './queries/crm/list-board-leads';
export { openLeadsByPerson, openLeadsByStage } from './queries/crm/open-leads';
export type { PersonLeads, StageLeads } from './queries/crm/open-leads';
export { listLeadAssignees } from './queries/crm/list-lead-assignees';
export { nextBestActions, rulesMet } from './crm/next-best-action';
export { loadConvertingBoard } from './queries/crm/converting-board';
export { loadConvertingTeamAcross } from './queries/crm/converting-team';
export { listLeadPeople } from './queries/crm/lead-people';
export { loadCustomerHolder } from './queries/crm/customer-holder';
export { loadLeadPage } from './queries/crm/lead-page';
export { latestSizing } from './queries/crm/latest-sizing';
export { listSizingPumps } from './queries/catalogue/list-sizing-pumps';
export { searchLeads, searchLeadsAcross } from './queries/crm/search-leads';
export { searchRecords, searchRecordsAcross } from './queries/search/records';
export { recordIsHere, wentToColleague } from './queries/shell/record-place';
export {
  accountQuotes,
  getQuote,
  listQuotes,
  listQuotesAcross,
  searchQuotes,
} from './queries/sales/list-quotes';
export {
  readOrderContact,
  readOrderHistory,
  readOrderHistoryWithoutPrices,
  readOrderPaid,
  readOrderPapers,
  readOrderViewSizes,
} from './queries/sales/order-record';
export { readOrderCancelEnds } from './queries/sales/order-cancel-ends';
export { readPressOutcome } from './queries/press-outcome';
export { listOrderDealers } from './queries/sales/order-dealers';
export {
  listOrderView,
  listOrderViewWithoutPrices,
  readOrderWait,
} from './queries/sales/order-views';
export { listSalespeople, seesOthersSales } from './queries/sales/salespeople';
export { listQuoteLeads } from './queries/sales/quote-leads';
export { listQuoteView } from './queries/sales/quote-views';
export {
  loadQuoteBuilder,
  loadQuoteForm,
  previewQuote,
  searchQuoteItems,
} from './queries/sales/quote-builder';
export { quoteReadinessOf } from './queries/sales/quote-readiness';
export {
  accountSalesOrders,
  getSalesOrder,
  listSalesOrders,
  listSalesOrdersAcross,
  orderSearchQuery,
  salesOrderListQuery,
  searchSalesOrders,
} from './queries/sales/list-orders';
export {
  loadSalesOrderBuilder,
  loadSalesOrderForm,
  previewSalesOrder,
  searchOrderItems,
} from './queries/sales/order-facts';
export { readDealerOrderCredit } from './queries/sales/order-credit';
// An order without its prices, for whoever dispatches it.
export {
  getOrderWithoutPrices,
  listOrdersWithoutPrices,
  orderPageQuery,
  orderSearchWithoutPricesQuery,
  searchOrdersWithoutPrices,
  seesOrdersWithoutPrices,
} from './queries/sales/orders-without-prices';
export {
  dealerCreditHistory,
  dealerCreditQuery,
  listDealerCredit,
} from './queries/sales/dealer-credit';
export { listDealerStandings, readDealerStanding } from './queries/sales/dealer-standings';
export { listPriceTierOptions } from './queries/pricing/price-tiers';
export { loadQuoteForPrint } from './queries/sales/quote-print';
export type { QuoteForPrint } from './queries/sales/quote-print';
export { shownQuoteState } from './queries/sales/quote-dto';
export { priceQuote } from './sales/quote-pricing';
export {
  listCustomers,
  listCustomersAcross,
  listTimeline,
  loadAccount360,
  listMyTasks,
  listMyTasksAcross,
} from './queries/crm/customers';
export {
  countMergeMoves,
  customerPairScope,
  dismissScope,
  leadPairScope,
  listAccountDuplicates,
  listAccountDuplicatesAcross,
  listDuplicates,
  listDuplicatesAcross,
} from './queries/crm/duplicates';
export { searchPeople } from './queries/admin/search-people';
export { toLeadDto } from './queries/crm/lead-dto';
export { listItems, listItemsWithCost } from './queries/catalogue/list-items';
export type { ListItemsOptions } from './queries/catalogue/list-items';
export { getItem, getKit, listKits } from './queries/catalogue/catalogue-queries';
export { listKitPrices, listPriceChanges } from './queries/pricing/price-history';
export { readTaxSettings, requestCoversAllCompanies } from './queries/tax/tax-settings';
export { countUsers, listUsers, listUserSessions, readUser } from './queries/admin/list-users';
export {
  countOpenLeads,
  listTeamOptions,
  listTeamPeople,
  teamsScreen,
} from './queries/admin/teams';
export { getRoleGrants, listRoles } from './queries/admin/roles';
export { listPipelines, listLeadSources } from './queries/crm/list-pipelines';
export {
  effectiveDispositions,
  listCodedReferralPartners,
  listCommissionRules,
  listDispositions,
  listPipelineSettings,
  listReferralPartners,
  listScoreRules,
} from './queries/crm/pipeline-settings';
export { listPriceLists, listPrices } from './queries/pricing/list-prices';
export { readPriceLists, readPricesOnLists } from './queries/pricing/price-overview';
export { readPriceSheet } from './queries/pricing/price-sheet';
export { listPricedItems, listPricedKits } from './queries/pricing/priced-items';
export { toItemDto, toItemWithCostDto } from './queries/catalogue/item-dto';
export {
  documentPrefix,
  financialYear,
  formatDocumentNo,
  istCalendarDate,
  istDayStart,
  IST_OFFSET_MS,
} from './numbering/financial-year';
export { nextDocumentNo } from './numbering/next-document-no';
export { readsNoOrderAmounts } from './privacy/order-amounts';
export { providerIdDigest } from './privacy/provider-id';
export { verhoeffCheckDigit, verhoeffValid } from './privacy/verhoeff';
export {
  AADHAAR_VISIBLE_FROM,
  findIdentityNumbers,
  isAadhaarNumber,
  maskedDigitIndices,
  maskIdentityNumbers,
  maskLine,
  normalizeOcrDigits,
  summarizeSpans,
} from './privacy/identity-numbers';
export type {
  IdentityNumberKind,
  IdentityNumberSpan,
  LineMask,
  MaskedText,
} from './privacy/identity-numbers';
export { WORKSHOP_DEFAULTS } from './workshop-defaults';
export type { SizingDefaults, WorkshopDefaults } from './workshop-defaults';
export { divideHalfUp, fromPaise, moneyFromPaise, toPaise, toScaled } from './money/paise';
export {
  computeDocument,
  taxByRate,
  computeLine,
  compositeSplit,
  effectiveOn,
  endAfterLastDay,
  placeOfSupply,
  resolveCompositeRule,
  resolveRate,
} from './tax';
export type {
  CompositeParts,
  CompositeQuery,
  LineInput,
  RatedLine,
  RateQuery,
  SupplyParties,
} from './tax';
export {
  dcrRule,
  hazenWilliamsLossM,
  KW_PER_HP,
  nextStandardHp,
  pumpDutyPoint,
  pumpMatch,
  pumpPower,
  pumpSpecsOf,
  quoteSizingFacts,
  rooftopSize,
  sanctionedLoadRule,
  SIZING_ENGINE_VERSION,
  sizePump,
  sizeRooftop,
  solarArrayForPump,
  suctionLift,
  totalDynamicHead,
} from './sizing';
export type {
  Bounded,
  ChosenPump,
  CurvePoint,
  DcrRuleInput,
  DcrRuleResult,
  DutyPointResult,
  HeadInput,
  HeadResult,
  ModuleLine,
  PowerInput,
  PowerResult,
  PumpMatchInput,
  PumpMatchResult,
  PumpSpecs,
  QuoteSizingContext,
  QuoteSizingFacts,
  RooftopInput,
  RooftopResult,
  SanctionedLoadInput,
  SolarPumpInput,
  SolarPumpResult,
  SuctionInput,
  SuctionResult,
} from './sizing';
export { creditCheck } from './sales/credit-check';
export { quoteReadiness } from './sales/ready-to-quote';
export type { QuoteReadiness, QuoteReadinessFacts } from './sales/ready-to-quote';
export { commissionAmount } from './sales/commission';
export type { Commission, CommissionFacts } from './sales/commission';
export type { CreditFacts, CreditOutcome, CreditRelease } from './sales/credit-check';
export {
  allOf,
  defineMachine,
  findTransition,
  reasonGiven,
  transition,
} from './state-machines/define-machine';
export type {
  Actor,
  AnyMachine,
  Effect,
  Guard,
  GuardFailure,
  Machine,
  MachineRecord,
  MachineSpec,
  TransitionContext,
  TransitionResult,
  TransitionSpec,
} from './state-machines/define-machine';
export { MACHINE_REASONS, MACHINES } from './state-machines/registry';
export { renderAll } from './state-machines/render';
export { opportunityMachine } from './state-machines/machines/opportunity';
export type { OpportunityParams, OpportunityRecord } from './state-machines/machines/opportunity';
export { quoteMachine, quoteValidUntil } from './state-machines/machines/quote';
export type { QuoteParams, QuoteRecord } from './state-machines/machines/quote';
export { salesOrderMachine } from './state-machines/machines/sales-order';
export type { SalesOrderParams, SalesOrderRecord } from './state-machines/machines/sales-order';
export { dispatchMachine, needsEwayBill } from './state-machines/machines/dispatch';
export { stockReturnMachine } from './state-machines/machines/stock-return';
export type { DispatchParams, DispatchRecord } from './state-machines/machines/dispatch';
export {
  projectStandardMachine,
  STANDARD_MILESTONES,
} from './state-machines/machines/project-standard';
export { projectSuryaGharMachine } from './state-machines/machines/project-surya-ghar';
export { subsidyGateMachine } from './state-machines/machines/subsidy-gate';
export { customerLoanMachine } from './state-machines/machines/customer-loan';
export { warrantyClaimMachine } from './state-machines/machines/warranty-claim';
export { documentFilingMachine } from './state-machines/machines/document-filing';
export { expenseClaimMachine } from './state-machines/machines/expense-claim';
export { playbookDirectiveMachine } from './state-machines/machines/playbook-directive';
export { tallyVoucherMachine } from './state-machines/machines/tally-voucher';
export {
  CALLING_WINDOW_IST,
  checkDial,
  isIndianMobile,
  istMinuteOfDay,
  nationalNumber,
  nextCallingWindowStart,
  numberSeries,
  withinCallingHours,
} from './telecom/dial-policy';
export type {
  CallPurpose,
  DialDecision,
  DialRefusal,
  DialRequest,
  NumberSeries,
} from './telecom/dial-policy';
export { DIAL_REFUSALS } from './telecom/dial-policy';
export { CUSTOMER_REQUEST_CHANNELS, callPurpose } from './telecom/call-purpose';
export type { PurposeDecision, PurposeFacts, PurposeReason } from './telecom/call-purpose';
export { DND_LOOKUP_TIMEOUT_MS, dndIsFresh, planDial, prepareDial } from './telecom/dial-plan';
export type { DialFacts, DialPlan, DndState, PrepareDialDeps } from './telecom/dial-plan';
export {
  DndRegistryNotSetUp,
  DndRegistryUnavailable,
  FIXTURE_DND_NUMBERS,
  fixtureDndRegistry,
  unavailableDndRegistry,
} from './ports/dnd';
export type { DndAnswer, DndRegistry } from './ports/dnd';
export {
  checkBatch,
  connectorHealth,
  DEFAULT_SNAPSHOT_LIMITS,
  diffSnapshot,
  HEARTBEAT_INTERVAL_MS,
  HEARTBEAT_SILENCE_MS,
  shouldAlertSilence,
} from './tally/sync-rules';
export { isDebtorLedgerParent } from './tally/ledger-groups';
export type {
  BatchCheck,
  BatchOutcome,
  BatchVoucherRef,
  ConnectorHealth,
  SnapshotCheck,
  SnapshotDiff,
  SnapshotLimits,
  StoredVoucher,
} from './tally/sync-rules';
export { beginUpload } from './commands/files/begin-upload';
export { completeUpload } from './commands/files/complete-upload';
export { AWAITING_CHECKS, recheckFiles } from './commands/files/recheck-files';
export { sweepUploads } from './commands/files/sweep-uploads';
export { countFilesAwaitingChecks } from './queries/files/file-queries';
export {
  continueFileCheck,
  markFileReady,
  markFileScanned,
  rejectFile,
} from './commands/files/check-file';
export { recordRenderedFile } from './commands/files/record-rendered';
export { dropFileBytes, recordRefusedFiles, reserveFile } from './commands/files/stored-bytes';
export {
  checkStoredRound,
  deleteUnheldFile,
  recordStoredRound,
  releaseStoredRound,
} from './commands/files/stored-round';
export {
  storedKeysStanding,
  storedRoundState,
  storedRoundStopped,
  type StoredRoundState,
} from './queries/files/stored-round';
export {
  keepRoundMark,
  ROUND_MARKS,
  storeBeside,
  StoredBytesMissing,
  StoredBytesOther,
  storedRoundMark,
  storeRowFirst,
} from './files/row-first';
export type { RowFirst, RowFirstOutcome } from './files/row-first';
export { markMayStillGo } from './files/may-still-go';
export { namedKeys, pagesFolder, storedKeysOf, type KeyedFile } from './files/stored-keys';
export { expirePackageLabels } from './commands/files/expire-package-labels';
export { recordRetiredFilesDeleted } from './commands/files/record-retired-deleted';
export { retireRenderedFiles } from './commands/files/retire-rendered';
export {
  getFile,
  getStoredFile,
  getStoredFileAcross,
  listCompanyFiles,
  packageLabelsDue,
  quoteErasureMark,
  refusedFiles,
  refusedLeftOvers,
  retiredFilesDue,
  staleUploadCompanies,
} from './queries/files/file-queries';
export type { StoredFile } from './queries/files/file-queries';
export {
  FILE_PURPOSE_RULES,
  filePurposeGrant,
  UPLOADABLE_PURPOSES,
  uploadPermission,
} from './files/purposes';
export type { FilePurposeRule } from './files/purposes';
export {
  EXTENSIONS,
  UPLOAD_LIMITS,
  uploadKey,
  uploadLimitProblem,
  uploadMaxBytes,
} from './files/limits';
export type { UploadLimit, UploadLimitProblem } from './files/limits';
export { fileUploadMachine } from './state-machines/machines/file-upload';
export {
  contextBytes,
  contextFields,
  envelopeCipher,
  FieldCipherError,
  FieldEnvelopeSchema,
  localKeyProvider,
} from './privacy/field-cipher';
export type {
  CipherContext,
  DataKeyProvider,
  FieldCipher,
  FieldEnvelope,
} from './privacy/field-cipher';
export { createAiProvider, partSpendKey, spendKey } from './ai/provider';
export type {
  AiProvider,
  AiProviderDeps,
  CompleteCall,
  CompleteResult,
  EmbedCall,
  EmbedResult,
  SpendCap,
} from './ai/provider';
export { fakeEmbedding, fakeModelTransport, fakeReply, ModelCallError } from './ai/transport';
export type {
  EmbeddingTransport,
  FakeModelTransport,
  FakeStep,
  ModelReply,
  ModelRequest,
  ModelTransport,
} from './ai/transport';
export { vendorTransports } from './ai/env';
export {
  costInPaise,
  DEFAULT_CLAUDE_MODEL,
  DEFAULT_EMBEDDING_MODEL,
  MODEL_PRICES,
  type ModelPrice,
} from './ai/models';
export {
  AGENT_ACTION_TYPES,
  automaticAvailable,
  automaticEarned,
  isShadowOnly,
} from './ai/action-types';
export { AGENT_DEFAULTS } from './ai/agent-defaults';
export { resolveAgentConfig } from './ai/config';
export { agentPrincipal, agentStepKey, runAgentStep } from './ai/runtime';
export type { AgentDecision, AgentStep, AgentStepDeps, RunModel } from './ai/runtime';
export { runTriage, TRIAGE_PURPOSE } from './ai/triage/run-triage';
export type { TriageDeps, TriageLead, TriageResult } from './ai/triage/run-triage';
export { buildTriagePrompt, TRIAGE_SYSTEM } from './ai/triage/prompt';
export { filterTriageAnswer, noteProblem, parseTriageAnswer } from './ai/triage/filter';
export type { TriageDecision, TriageVerdicts } from './ai/triage/filter';
export type { TriageFacts } from './ai/triage/facts';
export { readTriageFacts } from './ai/triage/read-facts';
// AG1: the Sizing & Quote agent.
export {
  runSizing,
  SIZING_ACTION_TYPE,
  SIZING_PURPOSE,
  sizingAnswerKey,
} from './ai/sizing/run-sizing';
export type { SizingDeps, SizingEvent } from './ai/sizing/run-sizing';
export { buildSizingPrompt, SIZING_SYSTEM } from './ai/sizing/prompt';
export { checkSizingAnswer, filterSizingAnswer, parseSizingAnswer } from './ai/sizing/filter';
export type { SizingCheck, SizingDecision } from './ai/sizing/filter';
export type { SizingCandidate, SizingFacts } from './ai/sizing/facts';
export { readSizingFacts, readSizingGate } from './ai/sizing/read-facts';
export {
  copilotCeilings,
  copilotMayRun,
  COPILOT_BRIEF_PURPOSE,
  COPILOT_SUMMARY_PURPOSE,
  runCopilot,
} from './ai/copilot/run-copilot';
export type {
  CopilotDeps,
  CopilotRunInput,
  CopilotRunOutcome,
  CopilotRunResult,
} from './ai/copilot/run-copilot';
export { copilotCoverage, coveredCall, summariseCall } from './ai/copilot/summarise-call';
export type {
  SummariseDeps,
  SummariseJob,
  SummariseResult,
  SummarySkip,
} from './ai/copilot/summarise-call';
export {
  buildCopilotPrompt,
  COPILOT_BRIEF_SYSTEM,
  COPILOT_SUMMARY_SYSTEM,
} from './ai/copilot/prompt';
export { filterCopilotOutput } from './ai/copilot/filter';
export type { CopilotRunFacts } from './ai/copilot/facts';
export { CONCIERGE_PURPOSE, conciergeCeilings, runConcierge } from './ai/concierge/run-concierge';
export { conciergeAnswersChats, conciergeMayRun } from './ai/concierge/availability';
export type {
  ConciergeDeps,
  ConciergeRunInput,
  ConciergeRunOutcome,
  ConciergeRunResult,
} from './ai/concierge/run-concierge';
export { buildConciergePrompt, CONCIERGE_SYSTEM } from './ai/concierge/prompt';
export { filterConciergeAnswer } from './ai/concierge/filter';
export type { ConciergeRunFacts } from './ai/concierge/facts';
export type { ConciergeSkip } from './ai/concierge/read-facts';
export { maskForModel, labelUntrusted } from './privacy/model-text';
export { recordAgentRun } from './commands/agents/record-run';
// AU1 promotion, Automatic and demotion.
export { signOffPromotion } from './commands/agents/promotion';
export { checkDemotions, noteReversal } from './commands/agents/demotion';
export { loadPromotionReport } from './queries/agents/promotion-report';
// G6: the runs and traces an Executive reads.
export { listAgentRuns, readAgentRunTrace } from './queries/agents/runs';
export { recordCopilotNote } from './commands/agents/notes';
// AG3: the Chief of Staff's morning briefing.
export { recordChiefBriefing } from './commands/agents/briefing';
export {
  CHECK_GRANTS,
  mayRunCheck,
  runChiefChecks,
  unassignedLeadsSql,
  ewayLapsingSql,
} from './ai/chief/checks';
export { readChiefFacts, briefingFacts, ageOf } from './ai/chief/facts';
export { readBriefingCard } from './queries/agents/briefing-card';
export { filterChiefNarrative, offerableName, type ChiefVerdict } from './ai/chief/filter';
export { buildChiefPrompt, CHIEF_SYSTEM } from './ai/chief/prompt';
export { evaluateChief, CHIEF_EVAL_PURPOSE } from './ai/chief/evaluate';
export {
  runChiefBriefing,
  chiefBriefingKey,
  CHIEF_BRIEFING_PURPOSE,
  type ChiefRunResult,
} from './ai/chief/run-chief';
export { requestCopilotBrief } from './commands/agents/brief-request';
export { attachCallTranscript, reserveCallTranscript } from './commands/calls/call-transcript';
export { holdCallSummary } from './commands/calls/summary-hold';
export { recordTranscriptFailure } from './commands/calls/transcript-failure';
export { retryCallTranscript } from './commands/calls/transcript-retry';
export { callTranscriptStates } from './queries/calls/transcript-states';
export {
  approveInboxItem,
  completeInboxItem,
  dismissInboxItem,
  editInboxItem,
  rejectInboxItem,
} from './commands/agents/inbox';
export { routeEnquiry } from './commands/crm/route-enquiry';
export { takeEnquiry } from './commands/crm/take-enquiry';
export { notifyEvent, recordPush, scanNotices } from './commands/notifications/notify';
export {
  markAllNoticesRead,
  markNoticesRead,
  setNotificationSettings,
  subscribePush,
  unsubscribePush,
} from './commands/notifications/own';
export { countNotices, listNotices, listNoticesAcross } from './queries/notifications/notices';
export {
  loadNotificationSettings,
  loadPushBrowser,
  loadNoticeTypesReached,
} from './queries/notifications/settings';
export {
  choiceFor,
  inQuietHours,
  NOTICE_LOOKBACK_MS,
  NOTICE_SCAN_LIMIT,
  pushPlan,
  QUOTE_EXPIRY_NOTICE_MS,
} from './notifications/push-plan';
export { saveAgentSettings, setAgentConfig, setKillSwitch } from './commands/agents/config';
export { countInbox, countInboxAcross, listInbox, listInboxAcross } from './queries/agents/inbox';
export { listInboxDecided, listInboxDecidedAcross } from './queries/agents/inbox-decided';
export { countInboxWaiting, countInboxWaitingAcross } from './queries/agents/inbox-waiting';
// AG1: a suggested quote as its Inbox card and the builder read it.
export { loadQuoteSuggestion } from './queries/agents/quote-suggestion';
export { loadAgentSettings } from './queries/agents/settings';
export { loadShadowReport } from './queries/agents/shadow-report';
export { loadCopilotPanel, loadCopilotReport } from './queries/agents/copilot';
export { loadConciergeDraft, loadConciergeReport } from './queries/agents/concierge';
// G2 shadow review pack: the review samples.
export {
  loadConciergeSample,
  loadCopilotSample,
  // G6: the Sizing & Quote agent's and the Orchestrator's shadow figures and samples.
  loadOrchestratorSample,
  loadOrchestratorShadowReport,
  loadSizingSample,
  loadSizingShadowReport,
} from './queries/agents/shadow-pack';
export { loadAgentSpendSummary, readAgentSpend } from './queries/agents/spend';
export { loadAgentWeeks } from './queries/agents/record-weeks';
export {
  addKnowledgeFile,
  archiveKnowledgeFile,
  reindexKnowledgeFile,
} from './commands/knowledge/files';
export { viewKnowledgeFile } from './commands/knowledge/view-file';
export {
  openVaultFile,
  type OpenVaultFile,
  type UploadPlace,
} from './queries/knowledge/vault-upload';
export { recordKnowledgeIndex } from './commands/knowledge/record-index';
export {
  correctKnowledgeTranscript,
  recordKnowledgeTranscript,
} from './commands/knowledge/transcript';
export { knowledgeFileForIndex, knowledgeFileTranscript } from './commands/knowledge/shared';
export {
  approvePlaybookDirective,
  draftPlaybookDirective,
  editPlaybookDirective,
  resolvePlaybookConflict,
  retirePlaybookDirective,
} from './commands/knowledge/playbook';
export {
  getKnowledgeFile,
  KNOWLEDGE_PAGE_SIZE,
  listKnowledgeFiles,
  searchKnowledge,
} from './queries/knowledge/vault';
export { readKnowledgeFileText } from './queries/knowledge/file-text';
export { chunkText, KNOWLEDGE_CHUNKING } from './knowledge/chunk';
export {
  extractWorkbook,
  KNOWLEDGE_EXTRACT_SYSTEM,
  knowledgeSourceType,
} from './knowledge/extract';
export { EMBED_BATCH, indexKnowledgeFile, knowledgeReadKey } from './knowledge/index-file';
export { KnowledgeExtractError } from './knowledge/extract';
export type {
  IndexKnowledgeDeps,
  IndexKnowledgeOutcome,
  RecordingTranscriber,
} from './knowledge/index-file';
export { KNOWLEDGE_FARTHEST_MATCH, knowledgeQueryVector } from './knowledge/search';
export {
  bumpPlaybookVersion,
  PLAYBOOK_VERSION_KEY,
  playbookVersion,
} from './knowledge/playbook-version';
export { checkPlaybook, parseLabel, playbookCheckWait } from './knowledge/playbook-check';
export type { PlaybookCheckDeps, PlaybookCheckOutcome } from './knowledge/playbook-check';
export { recordPlaybookCheck } from './commands/knowledge/playbook-check';
export {
  audiencesFromSource,
  draftPlaybookFromFile,
} from './commands/knowledge/playbook-from-file';
export { DRAFT_SYSTEM, filterDrafts, proposeDirectives } from './knowledge/playbook-draft';
export {
  approvedPlaybook,
  listPlaybook,
  listPlaybookSources,
  loadPlaybookReview,
  playbookListQuery,
  playbookSourcePassages,
} from './queries/knowledge/playbook';
export type { PlaybookSource } from './queries/knowledge/playbook';
export {
  countPlaybook,
  listRulesFromFile,
  loadPlaybookPeople,
} from './queries/knowledge/playbook-rules';
export { askCapReached, askTheBusiness, personSpendKey } from './ai/ask/ask';
export { firstRecord, recordedAskTransport, STAND_IN_ASK } from './ai/ask/recorded';
export type { AskRecording, LookupResults } from './ai/ask/recorded';
export type { AskDeps, AskOptions } from './ai/ask/ask';
export { ASK_SYSTEM } from './ai/ask/prompt';
export { citationMarker, collectFigures, groundAnswer, UNSOURCED } from './ai/ask/grounding';
export { ASK_TOOLS, toolsFor } from './ai/ask/tools';
export { deleteAskConversation, recordAsk } from './commands/knowledge/ask';
export {
  askConversationListQuery,
  askSourceLabels,
  askSourceLabelsAcross,
  listAskConversations,
  loadAskConversation,
  readAskConversation,
  readAskConversationAcross,
} from './queries/knowledge/ask';
export { checkZipArchive } from './imports/zip-guard';
export { listChatsAcross } from './queries/messaging/chats';
export {
  listAccountThreads,
  activeWhatsAppNumber,
  readSendFacts,
  readWhatsAppCounts,
  readWhatsAppThread,
  threadMessagesSql,
  whatsappChannelEntity,
  whatsappTemplateEntities,
  type SendFactsRow,
} from './queries/messaging/whatsapp';
export {
  listWhatsAppTemplateSettings,
  readMilestoneSubject,
  readVisitBookedBy,
  readVisitsTold,
  readStatusSummary,
  type MilestoneSubject,
  type StatusLine,
} from './queries/messaging/milestones';
export {
  readInboundFacts,
  readSendExtras,
  type InboundFacts,
  type SendExtras,
} from './queries/messaging/answers';
export {
  acceptanceCode,
  acceptanceCodeWaits,
  checkAcceptanceCode,
  codeOf,
  codeWaiting,
  dropAcceptanceCode,
  holdAcceptanceCode,
  needsAcceptanceCode,
  pendingAcceptanceCode,
  type CodeChat,
  type CodeCheck,
} from './messaging/acceptance-code';
export {
  quoteWhatsAppReadiness,
  readQuoteWhatsAppReadiness,
  type QuoteWhatsAppReadiness,
  type QuoteWhatsAppRefusal,
} from './sales/quote-whatsapp';
export { matchKeyword, type WhatsAppKeyword } from './messaging/keywords';
export {
  QUOTE_BUTTON_ACTIONS,
  quoteButtonToken,
  quoteButtonTokens,
  verifyQuoteButtonToken,
  type QuoteButtonAction,
  type QuoteButtonAudience,
} from './messaging/quote-button';
export { filterOutbound, type OutputFilterReason } from './messaging/output-filter';
export {
  decideSend,
  DEFAULT_SEND_RULES,
  type SendBudget,
  type SendDecision,
  type SendFacts,
  type SendState,
} from './messaging/send-checks';
export { qualityRating } from './messaging/quality';
export {
  noteConversation,
  budgetFor,
  messagingHealth,
  noteHeld,
  qualityIsLow,
  wasHeld,
  recordQuality,
  tierLimit,
} from './messaging/budget';
// TC2 Tally ingest (docs/03-roadmap-appendix/phase5.md §6.3).
export {
  confirmTallySnapshot,
  ingestTallyBatch,
  recordTallyAlert,
  recordTallyHeartbeat,
  recordTallySnapshot,
} from './commands/tally/ingest';
export {
  mapTallyCompany,
  readTallyConnector,
  registerTallyConnector,
  retireTallyConnectorKey,
  revokeTallyConnector,
  rotateTallyConnectorKey,
  unmapTallyCompany,
} from './commands/tally/connectors';
export { readTallyCompanyAgain } from './commands/tally/read-again';
export {
  findTallyConnector,
  listHeldTallySnapshots,
  listHeldTallyVouchers,
  listTallyConnectors,
  readTallyConnectorAlerts,
  readTallyConnectorHealth,
  readUnlinkedTallyConnectors,
  readTallyCursor,
  shouldAlertHeldRows,
  type TallyConnectorAlertFacts,
  type TallyConnectorAuth,
  type TallyConnectorCompany,
} from './queries/tally/connector';
// TC4 the connector's releases
export { publishTallyRelease } from './commands/tally/releases';
export { listTallyReleases, readLatestTallyRelease } from './queries/tally/releases';
export {
  connectorKeyContext,
  newConnectorKey,
  openConnectorKeys,
  sealConnectorKey,
} from './tally/connector-key';
// HR1 people and leave
export {
  createEmployee,
  deactivateEmployee,
  cancelLeaving,
  reinstateEmployee,
  updateEmployee,
} from './commands/hr/employees';
export {
  adjustLeave,
  approveLeave,
  cancelLeave,
  rejectLeave,
  requestLeave,
  withdrawLeave,
} from './commands/hr/leave';
export { setHoliday, setLeaveType, setShift } from './commands/hr/settings';
// F4 attendance and expense capture (docs/03-roadmap-appendix/phase4.md §8.5).
export { checkIn, expireAttendanceSelfie, setAttendanceSite } from './commands/hr/attendance';
export { dueAttendanceSelfies } from './queries/hr/attendance-selfies';
// HR3 incentives (docs/03-roadmap-appendix/phase5.md §8.3).
export { cancelIncentive, confirmIncentiveMonth } from './commands/hr/incentives';
export { closeLeftSignIns } from './commands/hr/close-left-sign-ins';
export { closeIncentiveMonth } from './commands/hr/incentives-close';
export {
  cancelOrderIncentives,
  copyPartnerIncentive,
  releaseOrderIncentives,
  withdrawOrderIncentives,
} from './commands/hr/incentives-moves';
export {
  archiveIncentiveRule,
  publishIncentiveRule,
  resumeIncentiveRule,
} from './commands/hr/incentives-rules';
export { planClose, slabAmount, splitByOrder } from './hr/incentives';
export {
  incentiveMonthsDue,
  listIncentiveMonth,
  listIncentiveMonths,
  listIncentivePayees,
  listIncentiveRules,
  readIncentiveMonthSummary,
  readIncentiveStatement,
  readOwnIncentiveLines,
} from './queries/hr/incentives';
// HR4 the monthly sheet for the CA (docs/03-roadmap-appendix/phase5.md §9.1).
export {
  downloadSalarySheet,
  issueSalarySheet,
  recordSalarySheetFile,
  reserveSalarySheetFile,
  salarySheetKey,
} from './commands/hr/salary-sheets';
export {
  SALARY_SHEET_CLAIM_COLUMNS,
  SALARY_SHEET_COLUMNS,
  salarySheetWorkbook,
  type SalarySheetClaimColumn,
  type SalarySheetColumn,
  type SalarySheetWorkbookText,
} from './hr/salary-sheet-file';
export { salarySheetMonthClosed } from './hr/salary-sheet';
export {
  checkSalarySheetMonth,
  listSalarySheets,
  listSalarySheetVersions,
  readSalarySheet,
  readSalarySheetContent,
  readSalarySheetStaff,
} from './queries/hr/salary-sheets';
// HR2 attendance review and regularisation (docs/03-roadmap-appendix/phase5.md §7.4).
export {
  approveRegularisation,
  cancelRegularisation,
  rejectRegularisation,
  requestRegularisation,
} from './commands/hr/regularisations';
export { reviewCheckIns } from './commands/hr/check-in-reviews';
export {
  attendanceMonthTotals,
  listAttendanceSites,
  listCheckInsToReview,
  listRegularisations,
  readAttendanceDayCounts,
  readMyAttendanceMonth,
  readTeamAttendanceDay,
  readTeamAttendanceMonth,
} from './queries/hr/attendance';
// My work and people (docs/runs/phase7/vs-people.md).
export { listAttendanceToDecide, readAttendanceDecision } from './queries/hr/attendance-to-decide';
export { readDaysOff, readLeaveAway, readLeavePreview } from './queries/hr/leave-reads';
export { listStaff, readPersonFigures } from './queries/hr/staff';
export {
  attendanceDayWindow,
  attendanceTotals,
  checkInCounts,
  classifyAttendanceDay,
  type AttendanceDay,
  type AttendanceDayInput,
  type AttendanceShift,
  type AttendanceTotals,
} from './hr/attendance-day';
export {
  createExpenseClaim,
  submitExpenseClaim,
  updateExpenseClaim,
} from './commands/finance/expenses';
export { lineOverLimit } from './commands/finance/expense-limits';
export { getMyExpenses } from './queries/finance/expenses';
// FN5 expense approval and reimbursement (docs/03-roadmap-appendix/phase5.md §8.1).
export {
  accountsApproveExpenseClaim,
  managerApproveExpenseClaim,
  rejectExpenseClaim,
} from './commands/finance/expense-approval';
export {
  exportExpenseReimbursement,
  exportExpensesToPay,
  reimburseExpenses,
} from './commands/finance/expense-reimburse';
export { linePolicyLimit } from './commands/finance/expense-limits';
export {
  countExpenseClaims,
  listExpenseClaims,
  listExpenseReimbursements,
  previewExpenseReimbursement,
  readExpenseClaim,
} from './queries/finance/expense-approval';
export { distanceMetres, measureCheckIn } from './hr/geofence';
export {
  getEmployee,
  getHrChoices,
  getLeaveScreen,
  readLeaveRequest,
  getLeaveWithdrawal,
  listEmployees,
  listHolidays,
  listLeaveTypes,
  listShifts,
} from './queries/hr/hr';
export {
  listLeftSignIns,
  listNightClosed,
  readEmployeeLeaving,
  readPersonStanding,
} from './queries/hr/leaving';
// HR's settings pages (docs/03-roadmap-appendix/phase5.md §5 and §8.3).
export { countShiftPeople } from './queries/hr/settings';
export {
  incentiveMonthAt,
  incentiveRulesToRead,
  incentiveRuleStandings,
  newVersionEffect,
  type NewVersionEffect,
  type RuleStanding,
  type RuleToRead,
  type RuleVersion,
} from './hr/incentive-rule-standing';
// FN1 proformas and payment milestones (docs/03-roadmap-appendix/phase5.md §6.1).
export {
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
} from './commands/finance/index';
// TC3 the review queue (docs/03-roadmap-appendix/phase5.md §7.1).
export {
  searchReconOrders,
  searchReconTargets,
  linkedVouchersQuery,
  listLinkedVouchers,
  listReconQueue,
  readReconVoucher,
  reconQueueQuery,
} from './queries/finance/reconciliation';
export { readTallyLastRead, readTallyWorkCounts } from './queries/finance/tally-work';
export {
  milestoneDueOn,
  milestoneLoanAnswer,
  planMilestones,
  splitMilestoneAmounts,
} from './finance/plan-milestones';
export type {
  LoanGateAnswer,
  MilestoneMoments,
  OrderLoan,
  PlannedMilestone,
} from './finance/plan-milestones';
export { listPaymentTerms, readOrderPayments } from './queries/finance/order-payments';
export { loadProformaForPrint, type ProformaForPrint } from './queries/finance/proforma-print';
export { isListedPayment, proformaAsk, type ProformaAsk } from './finance/proforma-ask';
// FN3 collections (docs/03-roadmap-appendix/phase5.md §7.2).
export { sendPaymentReminder } from './commands/finance/reminders';
export { exportAgeing } from './commands/finance/ageing-export';
export { readAgeing } from './queries/finance/ageing';
export {
  listPaymentsDue,
  readCustomerDues,
  readCustomerReach,
} from './queries/finance/payments-due';
export { upiIntentLink, type UpiPayment } from './finance/upi';
export { upiPayeeLink } from './finance/upi-payee';
export { listOrderReminders, readDueReminders } from './queries/finance/reminders';
// J1 projects and the standard flow (docs/03-roadmap-appendix/phase4.md §6.1).
export { createProject, draftProject } from './commands/projects/create-project';
export {
  cancelProject,
  completeMilestone,
  completeProject,
  holdProject,
  resumeProject,
} from './commands/projects/move-project';
export { assignProject } from './commands/projects/assign-project';
export { cancelForOrder } from './commands/projects/cancel-for-order';
export { publishProjectTemplate } from './commands/projects/publish-template';
export {
  accountProjects,
  getProject,
  listProjectPeople,
  listProjectTemplates,
  orderProject,
} from './queries/projects/list-projects';
// What a project waits for, and the project screens' reads across companies.
export {
  needsAttention,
  projectWaiting,
  type ProjectFacts,
  type ProjectWait,
  type WaitingViewer,
} from './projects/waiting';
export {
  listContracts,
  listFinishedProjects,
  readProjectBoard,
  listProjectBoardPeople,
  readProjectWait,
} from './queries/projects/project-board';
export { readProjectPapers } from './queries/projects/project-papers';
export { listProjectStaff } from './queries/projects/project-staff';
export { readApprovalsQueue, readPaperToCheck } from './queries/projects/approvals-queue';
// J6 QC checklists, inspections and cost lines (docs/03-roadmap-appendix/phase4.md §7.3).
export { publishChecklist } from './commands/projects/qc-checklist';
export { rejectQc, signoffQc, submitQc } from './commands/projects/qc-inspections';
// F3 field jobs in the app (docs/03-roadmap-appendix/phase4.md §8.4).
export { saveSurvey, submitSurvey } from './commands/projects/survey';
export { addSurveyPhoto, removeSurveyPhoto } from './commands/projects/survey-photos';
export { signHandover } from './commands/projects/handover-sign';
export { arriveDispatch } from './commands/inventory/dispatch-arrive';
export { readJobDispatches } from './queries/inventory/job-dispatches';
export {
  readArrivalRecord,
  readHandoverSignature,
  readPhotoCaptures,
  readProjectSurvey,
} from './queries/projects/field-records';
export { surveyMachine } from './state-machines/machines/survey';
export { addCostLine, reverseCostLine } from './commands/projects/cost-lines';
export { listChecklists, getProjectQc } from './queries/projects/qc-queries';
export { listContractors, getProjectCosts } from './queries/projects/cost-queries';
// FN4 stock valuation reconciliation (docs/03-roadmap-appendix/phase5.md §7.3).
export { recordStockValuation, reviseStockValuation } from './commands/finance/stock-valuation';
export {
  listStockValuationChecks,
  monthEndOf,
  readMonthStockValue,
  readStockValuationHistory,
} from './queries/finance/stock-valuation';
// FN6 job costing and project profit (docs/03-roadmap-appendix/phase5.md §8.2).
export {
  getJobCost,
  listJobCosts,
  listJobsOverBudget,
  readJobCostSummary,
} from './queries/finance/job-costs';
export {
  isGstLedger,
  marginShareBp,
  overBudget,
  rollupJobCost,
  rollupJobCosts,
  voucherTaxableValue,
  type GroupedJob,
  type JobCostGroup,
  type JobCostInput,
  type JobCostRollup,
} from './finance/job-cost';
export { orderSegmentSql } from './queries/sales/order-segment';
// J5 scheduling board (docs/03-roadmap-appendix/phase4.md §7.2).
export {
  cancelSlot,
  confirmSlot,
  doneSlot,
  moveSlot,
  proposeSlot,
} from './commands/projects/schedule-slots';
export { saveCrew } from './commands/projects/schedule-crews';
export {
  recordUnavailability,
  removeUnavailability,
} from './commands/projects/schedule-unavailability';
export {
  recordLeaveUnavailability,
  recordPersonLeaveUnavailability,
  settleLeaveUnavailability,
} from './commands/projects/leave-unavailability';
export {
  findScheduleConflicts,
  firstFreeTime,
  suggestSlots,
  travelMinutes,
  type SlotSuggestion,
  type VisitFact,
} from './projects/schedule';
export { personLeaveCompanies } from './queries/projects/leave-companies';
export {
  boardSlotsQuery,
  checkScheduleVisit,
  listCrews,
  listUnavailability,
  scheduleBoard,
  scheduleCounts,
  scheduleQueue,
  scheduleQueueQuery,
  findVisitProjects,
  visitProjectsQuery,
  scheduleVisit,
  suggestScheduleSlots,
} from './queries/projects/schedule-board';
export {
  projectVisits,
  projectVisitsQuery,
  visitBookedCheck,
  visitCancelCheck,
  visitContact,
  visitsOfStep,
  visitsToCome,
} from './queries/projects/project-visits';
// HP1 in-app help and feedback (docs/03-roadmap-appendix/phase7.md §4).
export { submitFeedback } from './commands/help/submit-feedback';
export { requestGuide } from './commands/help/request-guide';
export { guideFileIds } from './help/guide-file';
// DP1 privacy rights requests, incidents and the grievance contact
// (docs/runs/phase7/dp1-privacy-rights.md).
export {
  answerPrivacyRequest,
  choosePrivacyCopyChat,
  choosePrivacyItem,
  erasePrivacyRequest,
  exportPrivacyRequest,
  logPrivacyRequest,
  privacyRequestDueOn,
  refusePrivacyRequest,
  startPrivacyRequest,
} from './commands/privacy/requests';
export {
  erasedFileCompanies,
  pendingErasedFiles,
  purgeErasedFiles,
} from './commands/privacy/erased-files';
export {
  duePrivacyExports,
  expiredPrivacyExportCompanies,
  expirePrivacyExports,
  PRIVACY_EXPORT_CONTENT_TYPE,
  privacyExportKey,
  privacyExportRecords,
  recordPrivacyExport,
} from './commands/privacy/export';
export {
  closePrivacyIncident,
  notePrivacyIncident,
  notifyPrivacyIncident,
  recordPrivacyIncident,
} from './commands/privacy/incidents';
export { setPrivacyContact } from './commands/privacy/contact';
export {
  buildPrivacyExport,
  PRIVACY_EXPORT_COLUMNS,
  type PrivacyExportArchive,
  type PrivacyExportCopy,
  type PrivacyExportRecords,
} from './privacy/export';
export { zipArchive, type ZipEntry } from './files/zip';
export { privacyRequestMachine } from './state-machines/machines/privacy-request';
export {
  findPrivacySubjects,
  getPrivacyContact,
  getPrivacyIncident,
  getPrivacyRequest,
  listPrivacyIncidents,
  listPrivacyRequests,
  publishedGrievanceContacts,
} from './queries/privacy/privacy';
export { listPrivacyItems, listPrivacyLeftOut } from './queries/privacy/items';
// J4 PM Surya Ghar and subsidy gates (docs/03-roadmap-appendix/phase4.md §7.1).
export {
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
} from './commands/projects/subsidy-flow';
export {
  approveSubsidyGate,
  rejectSubsidyGate,
  resubmitSubsidyGate,
  submitSubsidyGate,
} from './commands/projects/subsidy-gates';
export { getSubsidyFlow, readSubsidyFlow } from './queries/projects/subsidy';
// RP1a the report library and its home figures (docs/03-roadmap-appendix/phase6.md §5).
export { exportReport } from './commands/reports/export-report';
export {
  readAdRoi,
  readFulfilment,
  readFunnel,
  readLoanStatus,
  readProjectCycle,
  readQuoteToOrder,
  readReport,
  readStockValuationReport,
  readSubsidyStatus,
  // RP1b: the job-cost variance and the incentive statements.
  readIncentiveStatements,
  readJobCostVariance,
  readsEveryStatement,
  // The report pages and the one library (docs/runs/phase7/vs-insight.md).
  readJobCostsAgainstBudget,
  readLeadsAndOrders,
  readLeadsAndOrdersBefore,
  readOrdersConfirmed,
  readReportBefore,
  readReportPage,
  reportLibrary,
} from './queries/reports/index';
// The days a choice of period names, for a page to say before it has read them.
export { chosenPeriod } from './queries/reports/shared';
// RP1b: the Executive home's margin on jobs and project margins.
export { homeMargins, homeMarginsGroup, marginsPeriod, readsMargins } from './queries/home/margins';
// J9 visit booking (docs/03-roadmap-appendix/phase4.md §8.2).
export { bindVisitOffer } from './commands/projects/visit-bind';
export { bookVisit } from './commands/projects/visit-book';
export { offerVisit } from './commands/projects/visit-offer';
export { proposeVisit } from './commands/projects/visit-propose';
export { remindVisits } from './commands/projects/visit-remind';
// AG2 the Project Orchestrator (docs/03-roadmap-appendix/phase6.md §5).
export { alertLateStep, dismissLateStep } from './commands/projects/sla-alerts';
export { runOrchestrator, ORCHESTRATOR_PURPOSE, scanEventId } from './ai/orchestrator/run';
export type { OrchestratorResult, OrchestratorTrigger } from './ai/orchestrator/run';
export { scanCompany, scanProjects } from './ai/orchestrator/scan';
export { istDay } from './projects/schedule';
export type { CompanyScan } from './ai/orchestrator/scan';
export { listThreadVisitOffers } from './queries/projects/visit-offers';
export {
  cancelledVisitWords,
  distinctTimes,
  pickVisitOffers,
  visitMessageRefusal,
  visitMilestoneValues,
  visitOfferLine,
  visitTimeWords,
} from './projects/visits';
// J11 handover, warranty and the CMC register (docs/03-roadmap-appendix/phase4.md §9.1).
export { attachHandoverKit, prepareHandoverKit } from './commands/projects/handover-kit';
export { renewCmc } from './commands/projects/cmc-renew';
export { CMC_REMIND_BATCH, remindCmc } from './commands/projects/cmc-remind';
export { loadHandoverKitForPrint } from './queries/projects/handover-kit-print';
export {
  cmcNextReminderOn,
  getProjectHandover,
  listProjectMilestoneSends,
} from './queries/projects/handover';
export { cmcMachine } from './state-machines/machines/cmc';
export { addYears, cmcAnniversary, cmcEndsOn, cmcRenewalStart, cmcRunStep } from './projects/cmc';
// J10 DISCOM packs (docs/03-roadmap-appendix/phase4.md §8.3).
export { attachDiscomPack, prepareDiscomPack } from './commands/projects/discom-packs';
export { requestDiscomPack } from './projects/discom-packs';
export { listDiscomPacks } from './queries/projects/discom-packs';
export { handoverKitGaps, loadDiscomPackPreview } from './queries/projects/paper-gaps';
export { missingPaperDetails } from './queries/org/missing-paper-details';
export { companyPaperGaps } from './queries/org/paper-gaps';
export { loadDiscomPackForPrint } from './queries/projects/discom-pack-print';
