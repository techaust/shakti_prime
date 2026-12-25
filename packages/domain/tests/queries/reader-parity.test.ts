import { INVENTORY_HOME_FIGURES, newId, type Principal, type RoleKey } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  PIPELINE_SEED,
  principalFor,
  STAGE_SEED,
} from '@shakti/db/testing';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { removeAskData, seedAskData, type AskData } from '../fixtures/ask-data';
import { serialOf, stockFixture } from '../stock/stock-fixture';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { executeQuery } from '../../src/command/execute';
import { readTallyConnector } from '../../src/commands/tally/connectors';
import {
  findTallyConnector,
  listHeldTallySnapshots,
  listHeldTallyVouchers,
  listTallyConnectors,
  readTallyConnectorAlerts,
  readTallyConnectorHealth,
  readUnlinkedTallyConnectors,
  readTallyCursor,
} from '../../src/queries/tally/connector';
import { listTallyReleases, readLatestTallyRelease } from '../../src/queries/tally/releases';
import { runCommand } from '../../src/command/run-command';
import { adjustStock } from '../../src/commands/inventory/stock';
import { labelPayload } from '../../src/labels/payload';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import {
  countInbox,
  countInboxAcross,
  listInbox,
  listInboxAcross,
} from '../../src/queries/agents/inbox';
import { listInboxDecided, listInboxDecidedAcross } from '../../src/queries/agents/inbox-decided';
import { countInboxWaiting, countInboxWaitingAcross } from '../../src/queries/agents/inbox-waiting';
import { loadAgentSettings } from '../../src/queries/agents/settings';
// AU1 the promotion report
import { loadPromotionReport } from '../../src/queries/agents/promotion-report';
import { loadShadowReport } from '../../src/queries/agents/shadow-report';
import { listAgentRuns, readAgentRunTrace } from '../../src/queries/agents/runs';
import { loadConciergeDraft, loadConciergeReport } from '../../src/queries/agents/concierge';
import { loadCopilotPanel, loadCopilotReport } from '../../src/queries/agents/copilot';
// G2 shadow review pack
import {
  loadConciergeSample,
  loadCopilotSample,
  loadOrchestratorSample,
  loadOrchestratorShadowReport,
  loadSizingSample,
  loadSizingShadowReport,
} from '../../src/queries/agents/shadow-pack';
import { loadAgentWeeks } from '../../src/queries/agents/record-weeks';
import { loadAgentSpendSummary, readAgentSpend } from '../../src/queries/agents/spend';
import { readVoiceSpend } from '../../src/queries/voice/spend';
import { readVoiceStopped, readVoiceStoppedAt } from '../../src/queries/voice/stop';
import { readBriefingCard } from '../../src/queries/agents/briefing-card';
import { readChiefFacts } from '../../src/ai/chief/facts';
import { readTriageFacts } from '../../src/ai/triage/read-facts';
import { readSizingFacts, readSizingGate } from '../../src/ai/sizing/read-facts';
import { loadQuoteSuggestion } from '../../src/queries/agents/quote-suggestion';
import { fakeEmbedding } from '../../src/ai/transport';
import {
  approvedPlaybook,
  listPlaybook,
  listPlaybookSources,
  loadPlaybookReview,
} from '../../src/queries/knowledge/playbook';
import {
  askSourceLabels,
  askSourceLabelsAcross,
  itemCostsFor,
  listAskConversations,
  loadAskConversation,
  readAskConversation,
  readAskConversationAcross,
} from '../../src/queries/knowledge/ask';
import { readKnowledgeFileText } from '../../src/queries/knowledge/file-text';
import {
  countPlaybook,
  listRulesFromFile,
  loadPlaybookPeople,
} from '../../src/queries/knowledge/playbook-rules';
import {
  getKnowledgeFile,
  listKnowledgeFiles,
  searchKnowledge,
} from '../../src/queries/knowledge/vault';
import {
  countNotices,
  listNotices,
  listNoticesAcross,
} from '../../src/queries/notifications/notices';
import {
  listCallerProfiles,
  loadOwnPresence,
  loadOwnPresences,
} from '../../src/queries/crm/caller-profiles';
import {
  loadNotificationSettings,
  loadPushBrowser,
  loadNoticeTypesReached,
} from '../../src/queries/notifications/settings';
import { envelopeCipher, localKeyProvider } from '../../src/privacy/field-cipher';
import {
  countUsers,
  listUsers,
  listUserSessions,
  readUser,
} from '../../src/queries/admin/list-users';
// F1 field app foundation.
import { listMobileDevices } from '../../src/queries/field/devices';
import { readFeatureFlags } from '../../src/queries/field/feature-flags';
// F3: the deliveries of the caller's own jobs.
import { readJobDispatches } from '../../src/queries/inventory/job-dispatches';
import {
  readArrivalRecord,
  readHandoverSignature,
  readPhotoCaptures,
  readProjectSurvey,
} from '../../src/queries/projects/field-records';
import { fieldAppProfile } from '../../src/queries/field/me';
import { getRoleGrants, listRoles } from '../../src/queries/admin/roles';
import { searchPeople } from '../../src/queries/admin/search-people';
import {
  countOpenLeads,
  listTeamOptions,
  listTeamPeople,
  teamsScreen,
} from '../../src/queries/admin/teams';
import { listAuditPeople, queryAudit } from '../../src/queries/audit/query-audit';
import { getItem, getKit, listKits } from '../../src/queries/catalogue/catalogue-queries';
import { listItems, listItemsWithCost } from '../../src/queries/catalogue/list-items';
// VC1 Voice Command mode.
import { listVoiceCommands } from '../../src/queries/voice/commands';
import { listVoiceCommandLinks } from '../../src/queries/voice/command-links';
// U1 vendors and supplier quotes.
import {
  findVendorsNamed,
  getVendor,
  listItemVendorRates,
  listItemVendors,
  listVendors,
  readQuoteComparison,
} from '../../src/queries/procurement/vendor-queries';
// J3 customer documents and requirements.
import {
  listCustomerDocuments,
  listDocumentRequirements,
  missingDocuments,
  readDocument,
} from '../../src/queries/documents/documents';
// J7 document collection on WhatsApp.
import { readDocumentSettings } from '../../src/queries/documents/queue';
// U2 purchase orders and goods receipt.
import {
  getPurchaseOrder,
  getPurchaseOrderPdf,
  getReceiveGoods,
  listGoodsReceipts,
  listPurchaseOrders,
  listReorderRules,
} from '../../src/queries/procurement/order-queries';
// vs-buying: the buying lists and the kinds a person may bring in.
import { listImportKinds } from '../../src/queries/imports/import-kinds';
import { readPurchaseArrivals } from '../../src/queries/procurement/purchase-arrivals';
import { listPurchaseWork, readPurchaseTabs } from '../../src/queries/procurement/purchase-work';
import { readPurchaseOrderWorth } from '../../src/queries/procurement/purchase-worth';
import { listVendorWork, readVendorTabs } from '../../src/queries/procurement/vendor-work';
import { listSizingPumps } from '../../src/queries/catalogue/list-sizing-pumps';
import {
  dialNumber,
  listCallQueue,
  listTeamQueues,
  listTeamQueuesAcross,
  loadCallLead,
} from '../../src/queries/calls/call-queue';
import { loadCallingTeamAcross, countUnownedLeads } from '../../src/queries/calls/calling-team';
import {
  listCustomers,
  listCustomersAcross,
  listMyTasks,
  listMyTasksAcross,
  listTimeline,
  loadAccount360,
} from '../../src/queries/crm/customers';
import {
  listAccountDuplicates,
  listAccountDuplicatesAcross,
  listDuplicates,
  listDuplicatesAcross,
  countMergeMoves,
} from '../../src/queries/crm/duplicates';
import { loadConvertingBoard } from '../../src/queries/crm/converting-board';
import {
  countBoardKindsAcross,
  listBoardLeads,
  listBoardLeadsAcross,
  listBoardStageLeads,
  listBoardStageLeadsAcross,
} from '../../src/queries/crm/list-board-leads';
import { listLeadRowsAcross } from '../../src/queries/crm/list-lead-rows';
import {
  loadCustomerHeader,
  loadCustomerOpen,
  loadCustomerPeople,
  loadCustomerSales,
} from '../../src/queries/crm/customer-page';
import {
  countCustomerViewsAcross,
  listCustomersWithWorkAcross,
} from '../../src/queries/crm/customer-views';
import { loadDuplicatePairAcross } from '../../src/queries/crm/duplicate-pair';
import { countLeadViewsAcross } from '../../src/queries/crm/lead-views';
import { readAcrossCompanies } from '../../src/queries/across-companies';
import { listLeadAssignees } from '../../src/queries/crm/list-lead-assignees';
import { latestSizing } from '../../src/queries/crm/latest-sizing';
import { loadConvertingTeamAcross } from '../../src/queries/crm/converting-team';
import { listChatsAcross } from '../../src/queries/messaging/chats';
import { listLeadPeople } from '../../src/queries/crm/lead-people';
import { loadCustomerHolder } from '../../src/queries/crm/customer-holder';
import { loadLeadPage } from '../../src/queries/crm/lead-page';
import { openLeadsByPerson, openLeadsByStage } from '../../src/queries/crm/open-leads';
import { countLeads, listLeads, listLeadsAcross } from '../../src/queries/crm/list-leads';
import { listLeadSources, listPipelines } from '../../src/queries/crm/list-pipelines';
import {
  listCodedReferralPartners,
  listCommissionRules,
  listDispositions,
  listPipelineSettings,
  listReferralPartners,
  listScoreRules,
} from '../../src/queries/crm/pipeline-settings';
import { searchLeads, searchLeadsAcross } from '../../src/queries/crm/search-leads';
import { countStaleLeads } from '../../src/queries/crm/stale-leads';
import {
  countFilesAwaitingChecks,
  getFile,
  getStoredFile,
  getStoredFileAcross,
  listCompanyFiles,
} from '../../src/queries/files/file-queries';
import {
  getImportJob,
  getImportReconciliation,
  listImportJobs,
  readImportTabs,
  listImportRows,
  listImportTemplates,
} from '../../src/queries/imports/import-queries';
import { readEntityBankDetails, readSealedBankDetails } from '../../src/queries/org/bank-details';
import {
  getOrderLoans,
  listAccountLoans,
  listLenders,
  orderLoanGate,
  readCustomerLoan,
} from '../../src/queries/crm/loans';
import { loadCompanyForPrint } from '../../src/queries/org/company-print';
import { listEntities } from '../../src/queries/org/list-entities';
import {
  listEntityChannels,
  listOutOfUseEntityChannels,
} from '../../src/queries/org/list-channels';
import { dialFacts } from '../../src/queries/calls/dial-plan';
import {
  listIngestSources,
  readWaitingLeads,
  listUnownedIngestLeads,
  readLeadQualification,
} from '../../src/queries/crm/ingest-sources';
import { readOutboxHealth } from '../../src/queries/platform/outbox-health';
import { readScheduledJobs } from '../../src/queries/platform/scheduled-jobs';
import { readWebhookHealth } from '../../src/queries/platform/webhook-health';
import { readAlertCounts } from '../../src/queries/platform/alert-counts';
// G4: the Phase 4 alerts' counts.
import { readFieldAlertCounts } from '../../src/queries/platform/field-alert-counts';
import { readFinanceAlertCounts } from '../../src/queries/platform/finance-alert-counts';
import { readTallyConnectorStretches } from '../../src/queries/platform/tally-connector-stretches';
import { listPriceLists, listPrices } from '../../src/queries/pricing/list-prices';
import { listKitPrices, listPriceChanges } from '../../src/queries/pricing/price-history';
import { listPricedItems, listPricedKits } from '../../src/queries/pricing/priced-items';
import { readPriceLists, readPricesOnLists } from '../../src/queries/pricing/price-overview';
import { readPriceSheet } from '../../src/queries/pricing/price-sheet';
import { listPriceTierOptions } from '../../src/queries/pricing/price-tiers';
import {
  accountQuotes,
  getQuote,
  listQuotes,
  listQuotesAcross,
  searchQuotes,
} from '../../src/queries/sales/list-quotes';
import { dealerCreditHistory, listDealerCredit } from '../../src/queries/sales/dealer-credit';
import { listDealerStandings, readDealerStanding } from '../../src/queries/sales/dealer-standings';
// H1 stock ledger
import { getHub, listHubNames, listHubs } from '../../src/queries/inventory/hubs';
// The stock, dispatch and count screens (vs-stock)
import {
  listCountWork,
  readCountDifferences,
  readCountTabs,
} from '../../src/queries/inventory/count-work';
import {
  listClaimWork,
  listCustomerProducts,
  readClaimLog,
  readClaimTabs,
} from '../../src/queries/inventory/claim-work';
import { listLeftovers } from '../../src/queries/inventory/leftovers';
import {
  listReturnSources,
  listReturnWork,
  readReturnTabs,
  readReturnWaiters,
} from '../../src/queries/inventory/return-work';
import {
  findDispatches,
  listDispatchWork,
  readDispatchTabs,
  readPickBins,
} from '../../src/queries/inventory/dispatch-work';
import { readItemOrders } from '../../src/queries/inventory/item-orders';
import {
  listRunningLow,
  listStockItems,
  readStockTabs,
} from '../../src/queries/inventory/stock-lists';
// F4 expense capture
import { getMyExpenses } from '../../src/queries/finance/expenses';
import {
  countExpenseClaims,
  listExpenseClaims,
  listExpenseReimbursements,
  previewExpenseReimbursement,
  readExpenseClaim,
} from '../../src/queries/finance/expense-approval';
// HR1 people and leave
import {
  getEmployee,
  getHrChoices,
  getLeaveScreen,
  readLeaveRequest,
  getLeaveWithdrawal,
  listEmployees,
  listHolidays,
  listLeaveTypes,
  listShifts,
} from '../../src/queries/hr/hr';
import {
  listLeftSignIns,
  listNightClosed,
  readEmployeeLeaving,
  readPersonStanding,
} from '../../src/queries/hr/leaving';
// HR's settings pages.
import { countShiftPeople } from '../../src/queries/hr/settings';
// HR2 attendance review
import {
  listAttendanceSites,
  listCheckInsToReview,
  listRegularisations,
  readAttendanceDayCounts,
  readMyAttendanceMonth,
  readTeamAttendanceDay,
  readTeamAttendanceMonth,
} from '../../src/queries/hr/attendance';
// My work and people
import {
  listAttendanceToDecide,
  readAttendanceDecision,
} from '../../src/queries/hr/attendance-to-decide';
import { readDaysOff, readLeaveAway, readLeavePreview } from '../../src/queries/hr/leave-reads';
import { listStaff, readPersonFigures } from '../../src/queries/hr/staff';
// Q1 labels
import { loadLabelsForPrint, resolveScannedCode } from '../../src/queries/inventory/labels';
import {
  getSerial,
  getStockCard,
  listStockBalances,
  readItemValue,
  readStockValuation,
} from '../../src/queries/inventory/stock';
// H3 stock counts
import {
  getStockCountReview,
  getStockCountSheet,
  listStockCounts,
} from '../../src/queries/inventory/counts';
// R3 warranty claims
import { getWarrantyClaim, readWarrantyClaimCosts } from '../../src/queries/inventory/warranty';
// H2 reservations and availability
import { readLineAvailability } from '../../src/queries/inventory/availability';
// DP1 privacy rights
import { listPrivacyItems, listPrivacyLeftOut } from '../../src/queries/privacy/items';
import {
  getPrivacyContact,
  getPrivacyIncident,
  getPrivacyRequest,
  listPrivacyIncidents,
  listPrivacyRequests,
} from '../../src/queries/privacy/privacy';
import { listItemBackorders, listReservations } from '../../src/queries/inventory/reservations';
import {
  accountSalesOrders,
  getSalesOrder,
  listSalesOrders,
  listSalesOrdersAcross,
  searchSalesOrders,
} from '../../src/queries/sales/list-orders';
import { readOrderCancelEnds } from '../../src/queries/sales/order-cancel-ends';
import {
  readOrderContact,
  readOrderHistory,
  readOrderHistoryWithoutPrices,
  readOrderPaid,
  readOrderPapers,
  readOrderViewSizes,
} from '../../src/queries/sales/order-record';
import {
  listOrderView,
  listOrderViewWithoutPrices,
  readOrderWait,
} from '../../src/queries/sales/order-views';
import { listOrderDealers } from '../../src/queries/sales/order-dealers';
import { listSalespeople } from '../../src/queries/sales/salespeople';
import { listQuoteLeads } from '../../src/queries/sales/quote-leads';
import { listQuoteView } from '../../src/queries/sales/quote-views';
import { readDealerOrderCredit } from '../../src/queries/sales/order-credit';
import {
  loadSalesOrderBuilder,
  loadSalesOrderForm,
  previewSalesOrder,
  searchOrderItems,
} from '../../src/queries/sales/order-facts';
import {
  loadQuoteBuilder,
  loadQuoteForm,
  previewQuote,
  searchQuoteItems,
} from '../../src/queries/sales/quote-builder';
import {
  getOrderWithoutPrices,
  listOrdersWithoutPrices,
  searchOrdersWithoutPrices,
} from '../../src/queries/sales/orders-without-prices';
import { loadQuoteForPrint } from '../../src/queries/sales/quote-print';
import { readPressOutcome } from '../../src/queries/press-outcome';
import { quoteReadinessOf } from '../../src/queries/sales/quote-readiness';
// FN1 proformas and payment milestones.
import { listPaymentTerms, readOrderPayments } from '../../src/queries/finance/order-payments';
import {
  searchReconOrders,
  searchReconTargets,
  listLinkedVouchers,
  listReconQueue,
  readReconVoucher,
} from '../../src/queries/finance/reconciliation';
import {
  countMoneyToGiveBack,
  listMoneyToGiveBack,
  readOrderMoney,
  readReceiptRest,
} from '../../src/queries/finance/give-back';
import {
  countCreditNotesDue,
  listCreditNotesDue,
  readOrderGoodsCredited,
} from '../../src/queries/finance/goods-credited';
import { readOrdersToFollow } from '../../src/queries/finance/orders-to-follow';
// HR3 incentives
import {
  listIncentiveMonth,
  listIncentiveMonths,
  listIncentivePayees,
  listIncentiveRules,
  readIncentiveMonthSummary,
  readIncentiveStatement,
  readOwnIncentiveLines,
} from '../../src/queries/hr/incentives';
// HR4 the monthly sheet for the CA
import {
  checkSalarySheetMonth,
  listSalarySheets,
  listSalarySheetVersions,
  readSalarySheet,
  readSalarySheetContent,
  readSalarySheetStaff,
} from '../../src/queries/hr/salary-sheets';
import {
  listStockValuationChecks,
  readMonthStockValue,
  readStockValuationHistory,
} from '../../src/queries/finance/stock-valuation';
// FN6 job costing.
import {
  getJobCost,
  listJobCosts,
  listJobsOverBudget,
  readJobCostSummary,
} from '../../src/queries/finance/job-costs';
// FN3 collections.
import { listOrderReminders, readDueReminders } from '../../src/queries/finance/reminders';
import { readAgeing } from '../../src/queries/finance/ageing';
import {
  listPaymentsDue,
  readCustomerDues,
  readCustomerReach,
} from '../../src/queries/finance/payments-due';
import { readTallyLastRead, readTallyWorkCounts } from '../../src/queries/finance/tally-work';
import { loadProformaForPrint } from '../../src/queries/finance/proforma-print';
// D2 dispatch
import {
  listDispatches,
  listLapsingDispatches,
  listOrderDispatches,
  readDispatchSheet,
  resolveDispatchScan,
} from '../../src/queries/inventory/dispatch';
import { loadChallanForPrint } from '../../src/queries/inventory/dispatch-print';
// R2 returns and leftover stock
import {
  listSurplusSuggestions,
  readReturnSheet,
  readReturnSource,
} from '../../src/queries/inventory/returns';
// G3: the Phase 3 alerts' counts, the workers principal's only (the ledger check runs on app_user).
import { readStockAlertCounts } from '../../src/queries/platform/stock-alert-counts';
// H4 the Inventory home, the stock reports and serials in ⌘K
import { readInventoryHome } from '../../src/queries/inventory/home';
import {
  readBackorders,
  readMovements,
  readPurchaseOrderReport,
  readStockAgeing,
  readStockOnHand,
} from '../../src/queries/inventory/reports';
import { searchSerials } from '../../src/queries/inventory/serial-search';
import { searchRecords, searchRecordsAcross } from '../../src/queries/search/records';
import { recordIsHere, wentToColleague } from '../../src/queries/shell/record-place';
import { loadHandoverKitForPrint } from '../../src/queries/projects/handover-kit-print';
import { getProjectHandover, listProjectMilestoneSends } from '../../src/queries/projects/handover';
// J8: the dispatch sheet's Gates section.
import { readDispatchHolds } from '../../src/queries/inventory/dispatch-holds';
import {
  readDispatchGates,
  readOrderDispatchGates,
} from '../../src/queries/inventory/dispatch-gates';
import { listSavedViews } from '../../src/queries/profile/saved-views';
import { listOwnSignIns } from '../../src/queries/profile/sign-ins';
import { readTaxSettings } from '../../src/queries/tax/tax-settings';
import {
  homeAgents,
  homeCaller,
  homeCash,
  homeCredit,
  homePipeline,
  homeResponseTimes,
  homeSales,
  homeSalesBySegment,
  homeSlas,
} from '../../src/queries/home/home';
import * as homeAccounts from '../../src/queries/home/accounts';
import * as homeAnswers from '../../src/queries/home/answers';
import * as homeCalls from '../../src/queries/home/calls';
import * as homeConverter from '../../src/queries/home/converter';
import { homeJob } from '../../src/queries/home/engineer';
import * as homeGoods from '../../src/queries/home/goods';
import * as homeHr from '../../src/queries/home/hr';
import * as homeInventory from '../../src/queries/home/inventory';
import * as homeOrders from '../../src/queries/home/orders';
import { homePastDue } from '../../src/queries/home/past-due';
import { homePeople } from '../../src/queries/home/people';
import * as homeManager from '../../src/queries/home/project-manager';
import * as homeProjects from '../../src/queries/home/projects';
import { homeWeek } from '../../src/queries/home/week';
// RP1a the report library.
import {
  readAdRoi,
  readFulfilment,
  readFunnel,
  readLoanStatus,
  readProjectCycle,
  readQuoteToOrder,
  readReport,
  readStockValuationReport,
  readSubsidyStatus,
} from '../../src/queries/reports/index';
// RP1b margins, job-cost variance and incentive statements.
import { homeMargins, homeMarginsGroup } from '../../src/queries/home/margins';
import {
  readIncentiveStatements,
  readJobCostsAgainstBudget,
  readJobCostVariance,
  readLeadsAndOrders,
  readLeadsAndOrdersBefore,
  readOrdersConfirmed,
  readReportBefore,
  readReportPage,
} from '../../src/queries/reports/index';
import {
  myProgress,
  targetsGrid,
  targetsScreen,
  teamProgress,
} from '../../src/queries/sales/targets';
import {
  listAccountThreads,
  readSendFacts,
  readWhatsAppCounts,
  readWhatsAppThread,
} from '../../src/queries/messaging/whatsapp';
import { readInboundFacts, readSendExtras } from '../../src/queries/messaging/answers';
import {
  listWhatsAppTemplateSettings,
  readMilestoneSubject,
  readVisitBookedBy,
  readVisitsTold,
  readStatusSummary,
} from '../../src/queries/messaging/milestones';
import { readQuoteWhatsAppReadiness } from '../../src/sales/quote-whatsapp';
import { readScreenPop } from '../../src/queries/calls/screen-pop';
// J1 projects
import {
  accountProjects,
  getProject,
  listProjectPeople,
  listProjectTemplates,
  orderProject,
} from '../../src/queries/projects/list-projects';
import {
  listContracts,
  listFinishedProjects,
  readProjectBoard,
  listProjectBoardPeople,
  readProjectWait,
} from '../../src/queries/projects/project-board';
import { readApprovalsQueue, readPaperToCheck } from '../../src/queries/projects/approvals-queue';
import { readProjectPapers } from '../../src/queries/projects/project-papers';
import { listProjectStaff } from '../../src/queries/projects/project-staff';
// J6 QC and cost lines
import { getProjectCosts, listContractors } from '../../src/queries/projects/cost-queries';
import { getProjectQc, listChecklists } from '../../src/queries/projects/qc-queries';
// J5 scheduling board
import { visitCancelCheck } from '../../src/queries/projects/project-visits';
import {
  checkScheduleVisit,
  listCrews,
  listUnavailability,
  scheduleBoard,
  scheduleCounts,
  scheduleQueue,
  findVisitProjects,
  scheduleVisit,
  suggestScheduleSlots,
} from '../../src/queries/projects/schedule-board';
// J4 PM Surya Ghar and subsidy gates
import { getSubsidyFlow, readSubsidyFlow } from '../../src/queries/projects/subsidy';
import { listThreadVisitOffers } from '../../src/queries/projects/visit-offers';
// J10 DISCOM packs
import { listDiscomPacks } from '../../src/queries/projects/discom-packs';
import { loadDiscomPackForPrint } from '../../src/queries/projects/discom-pack-print';
import { handoverKitGaps, loadDiscomPackPreview } from '../../src/queries/projects/paper-gaps';
import { companyPaperGaps } from '../../src/queries/org/paper-gaps';
import { invitationFacts } from '../../src/queries/admin/invitation';

/** A ringing call as the key-value store holds it, the same for both pools (T4's screen-pop). */
const RINGING = {
  providerCallId: newId(),
  entityId: 1,
  accountIds: [newId()],
  phone: '+919812345678',
  ringingAt: new Date().toISOString(),
};

/** Ask's seeded records (an item with its cost side, a vault file, two rules), for its reads. */
let askData: AskData;

/** J9: a chat of company 1 holding two offered times, for the read of its visit offers. */
const VISIT_CHAT = newId();

/** A serial of company 1 in a storage bin, for the labels' reads (Q1). */
const labelled = { serialId: '', binId: '' };

/** A person of company 1 whose sign-in the lock refused, for the reads of Admin › People. */
let refusedPerson: string;
/** A dealer of company 1 with a limit, for the credit an order's form shows. */
const DEALER_WITH_LIMIT = newId();

beforeAll(async () => {
  const exec = await createTestPrincipal('executive');
  askData = await seedAskData(exec.id);
  refusedPerson = (await createTestUser([{ entityId: 1, roleKey: 'tele_caller_cc' }])).id;
  await asMigrator(
    (
      m,
    ) => m`insert into audit_logs (id, actor_principal_id, actor_kind, command, outcome, input_json)
             values (${newId()}, ${refusedPerson}, 'user', 'auth.sign_in', 'denied',
                     ${m.json({ detail: 'locked' })})`,
  );
  const f = await stockFixture(exec.id);
  const serialNo = `RP-${f.tag}`;
  await asPrincipal({ ...exec, entityIds: [1] }, (context) =>
    runCommand(
      adjustStock,
      { context, audit, outbox },
      {
        entityId: 1,
        itemId: f.pump,
        binId: f.binA,
        adjustment: 'gain',
        serialNos: [serialNo],
        note: 'Reader parity stock',
      },
    ),
  );
  const serial = await serialOf(f.pump, serialNo);
  if (serial === undefined) throw new Error('the serial was not made');
  labelled.serialId = serial.id;
  labelled.binId = f.binA;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${DEALER_WITH_LIMIT}, 'dealer', 'Reader parity dealer', ${exec.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${newId()}, ${DEALER_WITH_LIMIT}, 1, ${exec.id}, ${exec.id})`;
      await tx`insert into dealer_terms (id, entity_id, account_id, credit_limit, credit_days, created_by)
        values (${newId()}, 1, ${DEALER_WITH_LIMIT}, 5000.00, 30, ${exec.id})`;
    }),
  );
  // J9: two times offered on a chat of company 1, so both pools have rows to answer, and to hide
  // from the callers who read neither the chat nor the company's projects. Ids only: the triggers
  // are off for the fixture, as no chat or project of its own is needed.
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      for (const position of [1, 2]) {
        await tx`insert into visit_offers (id, entity_id, thread_id, project_id, milestone_id, batch_id,
                   position, engineer_id, starts_at, ends_at, expires_at, created_by)
          values (${newId()}, 1, ${VISIT_CHAT}, ${VISIT_CHAT}, ${VISIT_CHAT}, ${VISIT_CHAT}, ${position},
                  ${exec.id}, '2099-01-06T04:00:00Z', '2099-01-06T06:00:00Z', '2099-01-07T00:00:00Z',
                  ${exec.id})`;
      }
    }),
  );
});

afterAll(async () => {
  await asMigrator((m) => m`delete from visit_offers where thread_id = ${VISIT_CHAT}`);
  await removeAskData();
  await closeDb();
});

/** A dealer no row names. */
const NO_DEALER = newId();

/**
 * docs/03-roadmap-appendix/phase1.md §5.2: every query the app runs reads the same through the `app_reader`
 * pool as through `app_user` in a read-only transaction, for each kind of caller. The suite runs
 * with `DATABASE_URL_READER` set, so `executeQuery()` picks the reader by itself; each query runs
 * on both pools and the answers, or the refusals, must be equal.
 */
const WEEK_AGO = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
const NOW = new Date(Date.now() + 60_000).toISOString();
const PIPELINE = PIPELINE_SEED[0]?.key ?? 'farmer_pumps';
const STAGE = STAGE_SEED[0]?.id ?? newId();
const CIPHER = envelopeCipher(localKeyProvider(randomBytes(32).toString('base64')));

/** The moment the quote reads are asked at, so both pools judge validity alike. */
const QUOTES_AT = new Date('2026-10-05T06:00:00Z');

/** R3: a claim and a customer no company has, the same on both pools. */
const NO_CLAIM = newId();
/** An id no record has, the same for both pools' answers. */
const NO_RECORD = newId();
const NO_CUSTOMER = newId();
/** A paper and a visit no company has. */
const NO_PAPER = newId();

const QUERIES: Record<string, (ctx: RequestContext) => Promise<unknown>> = {
  listUsers: (ctx) => listUsers(ctx, { limit: 20 }, new Date(NOW)),
  countUsers: (ctx) => countUsers(ctx, {}, new Date(NOW)),
  readUser: (ctx) => readUser(ctx, { userId: refusedPerson }, new Date(NOW)),
  listUserSessions: (ctx) => listUserSessions(ctx, { userId: ctx.principal.id }),
  // Admin › Teams, the choice of a team, and the open leads a change of team takes along.
  listTeamOptions: (ctx) => listTeamOptions(ctx),
  listTeamPeople: (ctx) => listTeamPeople(ctx, { teamId: newId() }),
  countOpenLeads: (ctx) => countOpenLeads(ctx, { userId: ctx.principal.id }),
  // F1: a person's phones and the feature flags.
  listMobileDevices: (ctx) => listMobileDevices(ctx, { userId: ctx.principal.id }),
  readFeatureFlags: (ctx) => readFeatureFlags(ctx),
  // F3: the deliveries of the caller's own jobs (a project no one is on reads none).
  readJobDispatches: (ctx) => readJobDispatches(ctx.tx, [newId()]),
  readProjectSurvey: (ctx) => readProjectSurvey(ctx, { entityId: 1, projectId: newId() }),
  readHandoverSignature: (ctx) => readHandoverSignature(ctx, { entityId: 1, projectId: newId() }),
  readPhotoCaptures: (ctx) => readPhotoCaptures(ctx, { entityId: 1, fileIds: [newId()] }),
  readArrivalRecord: (ctx) => readArrivalRecord(ctx, { entityId: 1, dispatchId: newId() }),
  searchPeople: (ctx) => searchPeople(ctx, { q: 'kum' }),
  listRoles: (ctx) => listRoles(ctx),
  getRoleGrants: (ctx) => getRoleGrants(ctx, { roleKey: 'tele_caller_cc' }),
  queryAudit: (ctx) => queryAudit(ctx, { from: WEEK_AGO, to: NOW, limit: 20 }),
  listAuditPeople: (ctx) => listAuditPeople(ctx, { from: WEEK_AGO, to: NOW }),
  listItems: (ctx) => listItems(ctx, { limit: 20 }),
  listItemsWithCost: (ctx) => listItemsWithCost(ctx, 1, { limit: 20 }),
  listKits: (ctx) => listKits(ctx, { limit: 20, includeArchived: true }),
  getItem: (ctx) => getItem(ctx, { itemId: newId() }),
  getKit: (ctx) => getKit(ctx, { kitId: newId() }),
  // U1: the vendor list, and a vendor sheet asked for a vendor that does not exist.
  listVendors: (ctx) => listVendors(ctx, { limit: 20, includeArchived: true }),
  getVendor: (ctx) => getVendor(ctx, { vendorId: newId() }),
  // VC1: the person's open spoken proposals.
  listVoiceCommands: (ctx) => listVoiceCommands(ctx, {}),
  listVoiceCommandLinks: (ctx) => listVoiceCommandLinks(ctx, { commandIds: [newId()] }),
  // The comparison of company 1, judged on one day on both pools (review L11).
  readQuoteComparison: (ctx) => readQuoteComparison(ctx, { entityId: 1 }, QUOTES_AT),
  // J3: a customer's documents, one document and the company's requirements.
  listCustomerDocuments: (ctx) => listCustomerDocuments(ctx, { entityId: 1, accountId: newId() }),
  readDocument: (ctx) => readDocument(ctx.tx, newId()),
  readDocumentSettings: (ctx) => readDocumentSettings(ctx, 1),
  listDocumentRequirements: (ctx) => listDocumentRequirements(ctx, { entityId: 1 }),
  countBoardKindsAcross: (ctx) => countBoardKindsAcross(ctx.principal, (_, read) => read(ctx), {}),
  countLeadViewsAcross: (ctx) => countLeadViewsAcross(ctx.principal, (_, read) => read(ctx), {}),
  listBoardLeads: (ctx) => listBoardLeads(ctx, { pipelineKey: PIPELINE }),
  listBoardLeadsAcross: (ctx) =>
    listBoardLeadsAcross(ctx.principal, (_, read) => read(ctx), { pipelineKey: PIPELINE }),
  listBoardStageLeadsAcross: (ctx) =>
    listBoardStageLeadsAcross(ctx.principal, (_, read) => read(ctx), {
      pipelineKey: PIPELINE,
      stageId: STAGE,
      cursor: 'bm8',
    }),
  listLeadRowsAcross: (ctx) =>
    listLeadRowsAcross(ctx.principal, (_, read) => read(ctx), { view: 'attention', q: 'ramesh' }),
  listBoardStageLeads: (ctx) =>
    listBoardStageLeads(ctx, { pipelineKey: PIPELINE, stageId: STAGE, cursor: 'bm8' }),
  // A lead's own page: the newest lead the caller sees, and one that is not there.
  loadLeadPage: async (ctx) => {
    const { items } = await listLeads(ctx, { limit: 1 });
    const [lead] = items;
    return loadLeadPage(
      ctx,
      { entityId: lead?.entityId ?? 1, opportunityId: lead?.id ?? NO_CLAIM },
      QUOTES_AT,
    );
  },
  loadConvertingTeamAcross: (ctx) =>
    loadConvertingTeamAcross(ctx.principal, (_, read) => read(ctx), {}, new Date(NOW)),
  loadConvertingBoard: (ctx) => loadConvertingBoard(ctx, {}, new Date(NOW)),
  listLeadAssignees: (ctx) => listLeadAssignees(ctx, { entityId: 1 }),
  listLeads: (ctx) => listLeads(ctx, { limit: 20 }),
  // An `…Across` read per company is the plain one's; here both are the caller's one context.
  listLeadsAcross: (ctx) => listLeadsAcross(ctx.principal, (_, read) => read(ctx), { limit: 20 }),
  countLeads: (ctx) => countLeads(ctx),
  // The count of open leads a page asks company by company; here it is the caller's one context.
  readAcrossCompanies: (ctx) =>
    readAcrossCompanies(
      ctx.principal,
      ['crm.lead.read'],
      undefined,
      (_, read) => read(ctx),
      (one) => openLeadsByStage(one, { pipelineIds: PIPELINE_SEED.map((p) => p.id) }),
    ),
  listPipelines: (ctx) => listPipelines(ctx),
  listLeadSources: (ctx) => listLeadSources(ctx),
  listPipelineSettings: (ctx) => listPipelineSettings(ctx),
  listDispositions: (ctx) => listDispositions(ctx, { entityId: null, segment: null }),
  listScoreRules: (ctx) => listScoreRules(ctx, { entityId: 1, segment: 'farmer_pumps' }),
  listReferralPartners: (ctx) => listReferralPartners(ctx, { cursor: null }),
  listCommissionRules: (ctx) => listCommissionRules(ctx),
  listCodedReferralPartners: (ctx) => listCodedReferralPartners(ctx),
  readOrderHistory: (ctx) => readOrderHistory(ctx, { entityId: 1, orderId: newId() }),
  readOrderWait: (ctx) => readOrderWait(ctx, { entityId: 1, orderId: newId() }),
  readOrderPaid: (ctx) => readOrderPaid(ctx, { entityId: 1, orderId: newId() }),
  readOrderCancelEnds: (ctx) => readOrderCancelEnds(ctx, { entityId: 1, orderId: newId() }),
  readOrderPapers: (ctx) => readOrderPapers(ctx, { entityId: 1, orderId: newId() }),
  readPressOutcome: (ctx) => readPressOutcome(ctx, { key: newId() }),
  readOrderContact: (ctx) => readOrderContact(ctx, { entityId: 1, orderId: newId() }),
  readOrderViewSizes: (ctx) => readOrderViewSizes(ctx, { entityId: 1, orderId: newId() }),
  readDealerOrderCredit: (ctx) =>
    readDealerOrderCredit(ctx, { entityId: 1, accountId: DEALER_WITH_LIMIT }, QUOTES_AT),
  searchLeads: (ctx) => searchLeads(ctx, { q: 'ram' }),
  searchLeadsAcross: (ctx) =>
    searchLeadsAcross(ctx.principal, (_, read) => read(ctx), { q: 'ram' }),
  listCustomers: (ctx) => listCustomers(ctx, { limit: 20 }),
  listCustomersAcross: (ctx) =>
    listCustomersAcross(ctx.principal, (_, read) => read(ctx), { limit: 20 }),
  searchCustomers: (ctx) => listCustomers(ctx, { q: 'ram', limit: 20 }),
  searchCustomersByPhone: (ctx) => listCustomers(ctx, { q: '98765', limit: 20 }),
  loadCustomerHeader: (ctx) => loadCustomerHeader(ctx, { accountId: newId(), entityId: 1 }),
  loadCustomerOpen: (ctx) => loadCustomerOpen(ctx, { accountId: newId(), entityId: 1 }),
  loadCustomerPeople: (ctx) => loadCustomerPeople(ctx, { accountId: newId(), entityId: 1 }),
  loadCustomerSales: (ctx) => loadCustomerSales(ctx, { accountId: newId(), entityId: 1 }),
  listCustomersWithWorkAcross: (ctx) =>
    listCustomersWithWorkAcross(ctx.principal, (_, read) => read(ctx), { limit: 20 }),
  countCustomerViewsAcross: (ctx) =>
    countCustomerViewsAcross(ctx.principal, (_, read) => read(ctx), {}),
  loadDuplicatePairAcross: (ctx) =>
    loadDuplicatePairAcross(ctx.principal, (_, read) => read(ctx), {
      entityId: 1,
      candidateId: newId(),
    }),
  loadAccount360: (ctx) => loadAccount360(ctx, { accountId: newId(), entityId: 1 }),
  listDuplicates: (ctx) => listDuplicates(ctx, { limit: 20 }),
  listDuplicatesAcross: (ctx) =>
    listDuplicatesAcross(ctx.principal, (_, read) => read(ctx), { limit: 20 }),
  listAccountDuplicates: (ctx) => listAccountDuplicates(ctx, { entityId: 1, accountId: newId() }),
  listAccountDuplicatesAcross: (ctx) =>
    listAccountDuplicatesAcross(ctx.principal, (_, read) => read(ctx), {
      entityId: 1,
      accountId: newId(),
    }),
  countMergeMoves: (ctx) =>
    countMergeMoves(ctx, { entityId: 1, keptAccountId: newId(), mergedAccountId: newId() }),
  listTimeline: (ctx) => listTimeline(ctx, { entityId: 1, accountId: newId() }),
  listMyTasks: (ctx) => listMyTasks(ctx, { limit: 20 }),
  listMyTasksAcross: (ctx) =>
    listMyTasksAcross(ctx.principal, (_, read) => read(ctx), { limit: 20 }),
  getImportJob: (ctx) => getImportJob(ctx, { entityId: 1, jobId: newId() }),
  getImportReconciliation: (ctx) => getImportReconciliation(ctx, { entityId: 1, jobId: newId() }),
  // The retention job's dry run, which only the worker principal may run.
  countStaleLeads: (ctx) => countStaleLeads(ctx, { entityId: 1 }),
  listImportJobs: (ctx) => listImportJobs(ctx, { entityId: 1, limit: 20 }),
  readImportTabs: (ctx) => readImportTabs(ctx),
  listImportRows: (ctx) => listImportRows(ctx, { entityId: 1, jobId: newId(), limit: 20 }),
  listImportTemplates: (ctx) => listImportTemplates(ctx, { entityId: 1, kind: 'leads' }),
  listEntities: (ctx) => listEntities(ctx),
  listEntityChannels: (ctx) => listEntityChannels(ctx, { entityId: 1 }),
  listOutOfUseEntityChannels: (ctx) => listOutOfUseEntityChannels(ctx, { entityId: 1 }),
  // Settings › Lead sources, Integration health's leads with no owner and the qualification card (I1).
  listIngestSources: (ctx) => listIngestSources(ctx, { entityId: 1 }),
  readWaitingLeads: (ctx) =>
    readWaitingLeads(ctx, { entityId: 1, sourceId: newId(), inboxIds: [newId()] }),
  listUnownedIngestLeads: (ctx) => listUnownedIngestLeads(ctx),
  readLeadQualification: (ctx) =>
    readLeadQualification(ctx, { entityId: 1, opportunityId: newId() }),
  readSealedBankDetails: (ctx) => readSealedBankDetails(ctx, 1),
  readEntityBankDetails: (ctx) => readEntityBankDetails(ctx, CIPHER, 1),
  loadCompanyForPrint: (ctx) => loadCompanyForPrint(ctx, 1),
  readOutboxHealth: (ctx) => readOutboxHealth(ctx, { limit: 20 }),
  readScheduledJobs: (ctx) => readScheduledJobs(ctx, new Date('2026-09-29T00:00:00Z')),
  readWebhookHealth: (ctx) => readWebhookHealth(ctx),
  // The hourly jobs check's counts for the Phase 2 alerts (G2), the workers principal's only.
  readAlertCounts: (ctx) => readAlertCounts(ctx),
  // G4: the counts for the Phase 4 alerts, the workers principal's only.
  readFieldAlertCounts: (ctx) => readFieldAlertCounts(new Date('2026-09-29T00:00:00Z'))(ctx),
  // The hourly jobs check's counts for the Phase 5 alerts (G5), the workers principal's only.
  readFinanceAlertCounts: (ctx) => readFinanceAlertCounts(ctx),
  readTallyConnectorStretches: (ctx) => readTallyConnectorStretches(ctx),
  listPriceLists: (ctx) => listPriceLists(ctx, new Date('2026-09-29T00:00:00Z')),
  listPrices: (ctx) => listPrices(ctx, { priceListId: newId(), limit: 20 }),
  listPricedItems: (ctx) => listPricedItems(ctx, { entityId: 1, q: 'pump' }, QUOTES_AT),
  listPricedKits: (ctx) => listPricedKits(ctx, { entityId: 1 }, QUOTES_AT),
  readPriceSheet: (ctx) => readPriceSheet(ctx, { priceListId: newId() }, QUOTES_AT),
  readPriceLists: (ctx) => readPriceLists(ctx, { entityId: 1 }, QUOTES_AT),
  readPricesOnLists: (ctx) => readPricesOnLists(ctx, { itemId: newId(), entityId: 1 }, QUOTES_AT),
  listKitPrices: (ctx) => listKitPrices(ctx, { priceListId: newId(), limit: 20 }),
  listPriceChanges: (ctx) => listPriceChanges(ctx, { itemId: newId() }),
  readTaxSettings: (ctx) => readTaxSettings(ctx),
  listSavedViews: (ctx) => listSavedViews(ctx, { screen: 'leads' }),
  // SR1 hardening: a person's own sign-ins
  listOwnSignIns: (ctx) => listOwnSignIns(ctx, undefined, new Date()),
  getFile: (ctx) => getFile(ctx, newId()),
  getStoredFile: (ctx) => getStoredFile(ctx, newId()),
  getStoredFileAcross: (ctx) => getStoredFileAcross(ctx.principal, (_, read) => read(ctx), newId()),
  listCompanyFiles: (ctx) => listCompanyFiles(ctx, ['entity_logo', 'letterhead']),
  countFilesAwaitingChecks: (ctx) => countFilesAwaitingChecks(ctx, 10, new Date(NOW)),
  listInbox: (ctx) => listInbox(ctx, { limit: 20 }),
  listInboxAcross: (ctx) => listInboxAcross(ctx.principal, (_, read) => read(ctx), { limit: 20 }),
  countInbox: (ctx) => countInbox(ctx),
  countInboxAcross: (ctx) => countInboxAcross(ctx.principal, (_, read) => read(ctx)),
  countInboxWaiting: (ctx) => countInboxWaiting(ctx),
  countInboxWaitingAcross: (ctx) => countInboxWaitingAcross(ctx.principal, (_, read) => read(ctx)),
  listInboxDecided: (ctx) => listInboxDecided(ctx, { limit: 20 }, new Date(NOW)),
  listInboxDecidedAcross: (ctx) =>
    listInboxDecidedAcross(ctx.principal, (_, read) => read(ctx), { limit: 20 }, new Date(NOW)),
  listNotices: (ctx) => listNotices(ctx, { limit: 20 }),
  listNoticesAcross: (ctx) =>
    listNoticesAcross(ctx.principal, (_, read) => read(ctx), { limit: 20 }),
  countNotices: (ctx) => countNotices(ctx),
  loadNotificationSettings: (ctx) => loadNotificationSettings(ctx),
  loadNoticeTypesReached: (ctx) => loadNoticeTypesReached(ctx),
  loadPushBrowser: (ctx) =>
    loadPushBrowser(ctx, { endpoint: 'https://fcm.googleapis.com/fcm/send/reader-parity' }),
  listCallerProfiles: (ctx) => listCallerProfiles(ctx, { entityId: 1 }),
  loadOwnPresence: (ctx) => loadOwnPresence(ctx, { entityId: 1 }),
  loadOwnPresences: (ctx) => loadOwnPresences(ctx),
  loadAgentSettings: (ctx) => loadAgentSettings(ctx, { now: new Date(NOW) }),
  // AG3: the morning card under the viewer, and the Chief of Staff's facts of one company.
  readBriefingCard: (ctx) => readBriefingCard(ctx, new Date(NOW)),
  readChiefFacts: (ctx) => readChiefFacts(ctx, { entityId: 1, now: new Date(NOW) }),
  // AU1 the promotion report.
  loadPromotionReport: (ctx) => loadPromotionReport(ctx, { entityId: 1 }, { now: new Date(NOW) }),
  // G6: the runs and a run's trace.
  listAgentRuns: (ctx) => listAgentRuns(ctx, { entityId: 1, limit: 20 }),
  readAgentRunTrace: (ctx) => readAgentRunTrace(ctx, { entityId: 1, runId: newId() }),
  loadAgentWeeks: (ctx) =>
    loadAgentWeeks(ctx, {
      agent: 'agent:copilot',
      entityId: 1,
      from: '2026-09-01',
      to: '2026-09-30',
    }),
  loadAgentSpendSummary: (ctx) => loadAgentSpendSummary(ctx, { now: new Date(NOW) }),
  loadShadowReport: (ctx) =>
    loadShadowReport(ctx, { entityId: 1, from: '2026-09-01', to: '2026-09-30', limit: 20 }),
  // The Caller Co-pilot's panel and shadow report (A2).
  loadCopilotPanel: (ctx) => loadCopilotPanel(ctx, { entityId: 1, opportunityId: newId() }),
  loadCopilotReport: (ctx) =>
    loadCopilotReport(ctx, { entityId: 1, from: '2026-09-01', to: '2026-09-30', limit: 20 }),
  // The WhatsApp Concierge's draft line and shadow report (A3).
  loadConciergeDraft: (ctx) => loadConciergeDraft(ctx, { entityId: 1, threadId: newId() }),
  loadConciergeReport: (ctx) =>
    loadConciergeReport(ctx, { entityId: 1, from: '2026-09-01', to: '2026-09-30', limit: 20 }),
  // The review samples (G2 shadow review pack).
  loadConciergeSample: (ctx) =>
    loadConciergeSample(ctx, { entityId: 1, from: '2026-09-01', to: '2026-09-30' }),
  loadCopilotSample: (ctx) =>
    loadCopilotSample(ctx, { entityId: 1, from: '2026-09-01', to: '2026-09-30' }),
  // G6: the Sizing & Quote agent's and the Orchestrator's shadow figures and samples.
  loadSizingShadowReport: (ctx) =>
    loadSizingShadowReport(ctx, { entityId: 1, from: '2026-09-01', to: '2026-09-30' }),
  loadSizingSample: (ctx) =>
    loadSizingSample(ctx, { entityId: 1, from: '2026-09-01', to: '2026-09-30' }),
  loadOrchestratorShadowReport: (ctx) =>
    loadOrchestratorShadowReport(ctx, { entityId: 1, from: '2026-09-01', to: '2026-09-30' }),
  loadOrchestratorSample: (ctx) =>
    loadOrchestratorSample(ctx, { entityId: 1, from: '2026-09-01', to: '2026-09-30' }),
  readAgentSpend: (ctx) => readAgentSpend(ctx, new Date(NOW)),
  readVoiceSpend: (ctx) => readVoiceSpend(ctx, new Date(NOW)),
  readVoiceStopped: (ctx) => readVoiceStopped(ctx),
  readVoiceStoppedAt: (ctx) => readVoiceStoppedAt(ctx),
  readTriageFacts: (ctx) =>
    readTriageFacts(
      ctx.tx,
      { entityId: 1, opportunityId: newId(), existingCustomer: false },
      new Date(NOW),
    ),
  // AG1: the Sizing & Quote agent's gate and facts of a sized lead, and its suggested quote.
  loadQuoteSuggestion: (ctx) =>
    loadQuoteSuggestion(ctx, { entityId: 1, itemId: newId() }, new Date(NOW)),
  readSizingGate: (ctx) =>
    readSizingGate(ctx, { entityId: 1, opportunityId: newId(), sizingId: newId() }),
  readSizingFacts: (ctx) =>
    readSizingFacts(ctx, { entityId: 1, opportunityId: newId(), sizingId: newId() }, new Date(NOW)),
  listKnowledgeFiles: (ctx) => listKnowledgeFiles(ctx, {}),
  getKnowledgeFile: (ctx) => getKnowledgeFile(ctx, newId()),
  readKnowledgeFileText: (ctx) => readKnowledgeFileText(ctx, { knowledgeFileId: newId() }),
  searchKnowledge: (ctx) => searchKnowledge(ctx, fakeEmbedding('solar pump care')),
  listPlaybook: (ctx) => listPlaybook(ctx, {}),
  listPlaybookSources: (ctx) => listPlaybookSources(ctx, {}),
  loadPlaybookReview: (ctx) => loadPlaybookReview(ctx, { directiveId: newId() }),
  countPlaybook: (ctx) => countPlaybook(ctx, {}),
  listRulesFromFile: (ctx) => listRulesFromFile(ctx, { knowledgeFileId: newId() }),
  loadPlaybookPeople: (ctx) => loadPlaybookPeople(ctx, { directiveId: newId() }),
  loadAskConversation: (ctx) => loadAskConversation(ctx, newId(), 4),
  listAskConversations: (ctx) => listAskConversations(ctx, {}),
  readAskConversation: (ctx) => readAskConversation(ctx, { conversationId: newId() }),
  readAskConversationAcross: (ctx) =>
    readAskConversationAcross(ctx.principal, (_, read) => read(ctx), { conversationId: newId() }),
  listSizingPumps: (ctx) => listSizingPumps(ctx),
  listCallQueue: (ctx) => listCallQueue(ctx, { limit: 20 }, new Date(NOW)),
  loadCallLead: (ctx) => loadCallLead(ctx, { entityId: 1, opportunityId: newId() }),
  listTeamQueues: (ctx) => listTeamQueues(ctx, {}, new Date(NOW)),
  loadCallingTeamAcross: (ctx) =>
    loadCallingTeamAcross(ctx.principal, (_, read) => read(ctx), {}, new Date(NOW)),
  countUnownedLeads: (ctx) => countUnownedLeads(ctx),
  listOrderView: (ctx) =>
    listOrderView(ctx.principal, (_, read) => read(ctx), { q: 'pari', limit: 20 }),
  listQuoteLeads: (ctx) =>
    listQuoteLeads(ctx.principal, (_, read) => read(ctx), { q: 'pari' }, QUOTES_AT),
  listOrderDealers: (ctx) => listOrderDealers(ctx.principal, (_, read) => read(ctx), {}, QUOTES_AT),
  listSalespeople: (ctx) => listSalespeople(ctx),
  listQuoteView: (ctx) =>
    listQuoteView(ctx.principal, (_, read) => read(ctx), { q: 'pari', limit: 20 }, QUOTES_AT),
  listTeamQueuesAcross: (ctx) =>
    listTeamQueuesAcross(ctx.principal, (_, read) => read(ctx), {}, new Date(NOW)),
  listQuotesAcross: (ctx) =>
    listQuotesAcross(ctx.principal, (_, read) => read(ctx), { limit: 20 }, QUOTES_AT),
  listQuotes: (ctx) => listQuotes(ctx, { limit: 20 }, QUOTES_AT),
  searchQuotes: (ctx) => searchQuotes(ctx, { q: 'Q/2026', limit: 8 }, QUOTES_AT),
  getQuote: (ctx) => getQuote(ctx, { entityId: 1, quoteId: newId() }, QUOTES_AT),
  loadQuoteForm: (ctx) => loadQuoteForm(ctx, { entityId: 1, opportunityId: newId() }, QUOTES_AT),
  searchQuoteItems: (ctx) =>
    searchQuoteItems(ctx, { entityId: 1, opportunityId: newId(), q: 'pump' }, QUOTES_AT),
  loadSalesOrderForm: (ctx) =>
    loadSalesOrderForm(ctx, { entityId: 1, accountId: DEALER_WITH_LIMIT }, QUOTES_AT),
  searchOrderItems: (ctx) =>
    searchOrderItems(ctx, { entityId: 1, accountId: DEALER_WITH_LIMIT, q: 'pump' }, QUOTES_AT),
  loadQuoteBuilder: (ctx) =>
    loadQuoteBuilder(ctx, { entityId: 1, opportunityId: newId() }, QUOTES_AT),
  loadQuoteForPrint: (ctx) => loadQuoteForPrint(ctx, newId()),
  // FN1: an order's Payments tab, a company's payment terms and a proforma's print loader.
  readOrderPayments: (ctx) => readOrderPayments(ctx, { entityId: 1, orderId: newId() }),
  listPaymentTerms: (ctx) => listPaymentTerms(ctx, { entityId: 1 }),
  // FN4: a company's stock valuation checks, with finance.cost.read only.
  listStockValuationChecks: (ctx) => listStockValuationChecks(ctx, { entityId: 1 }),
  readStockValuationHistory: (ctx) =>
    readStockValuationHistory(ctx, { entityId: 1, month: '2090-01' }),
  readMonthStockValue: (ctx) =>
    readMonthStockValue(ctx, { entityId: 1, month: '2026-01' }, new Date(NOW)),
  // FN6 job costing: a fixed period, so both pools read the same jobs whatever the day.
  listJobCosts: (ctx) => listJobCosts(ctx, { entityId: 1, from: '2026-01-01', to: '2026-12-31' }),
  listJobsOverBudget: (ctx) =>
    listJobsOverBudget(ctx, { entityId: 1, from: '2026-01-01', to: '2026-12-31' }),
  getJobCost: (ctx) => getJobCost(ctx, { entityId: 1, orderId: newId() }),
  readJobCostSummary: (ctx) =>
    readJobCostSummary(ctx, { by: 'segment', from: '2026-01-01', to: '2026-12-31' }),
  loadProformaForPrint: (ctx) => loadProformaForPrint(ctx, newId()),
  // D2: the dispatch list, its lapsing e-way bills, the sheet, the order's tab and the challan's
  // print loader.
  listDispatches: (ctx) => listDispatches(ctx, { entityId: 1, view: 'to_pick', limit: 20 }),
  listLapsingDispatches: (ctx) => listLapsingDispatches(ctx, { entityId: 1 }, new Date(NOW)),
  readDispatchSheet: (ctx) => readDispatchSheet(ctx, { entityId: 1, dispatchId: newId() }),
  // H4: the home's every figure, each report's first page, and serials by their last characters.
  readInventoryHome: (ctx) =>
    readInventoryHome(ctx, { entityId: 1, figures: [...INVENTORY_HOME_FIGURES] }, new Date(NOW)),
  readStockOnHand: (ctx) => readStockOnHand(ctx, { entityId: 1, belowReorder: true }),
  readMovements: (ctx) =>
    readMovements(ctx, { entityId: 1, from: '2026-01-01', to: '2026-12-31' }, new Date(NOW)),
  readStockAgeing: (ctx) => readStockAgeing(ctx, { entityId: 1, limit: 20 }, new Date(NOW)),
  readBackorders: (ctx) => readBackorders(ctx, { entityId: 1 }),
  readPurchaseOrderReport: (ctx) =>
    readPurchaseOrderReport(ctx, { entityId: 1, view: 'overdue' }, new Date(NOW)),
  searchSerials: (ctx) => searchSerials(ctx, { q: 'zz9' }),
  searchRecords: (ctx) => searchRecords(ctx, { q: 'zz9' }, QUOTES_AT),
  searchRecordsAcross: (ctx) =>
    searchRecordsAcross(ctx.principal, (_, read) => read(ctx), { q: 'zz9' }),
  readDispatchGates: (ctx) => readDispatchGates(ctx, { entityId: 1, dispatchId: newId() }),
  readDispatchHolds: (ctx) => readDispatchHolds(ctx, { entityId: 1, dispatchId: newId() }),
  readOrderDispatchGates: (ctx) => readOrderDispatchGates(ctx, { entityId: 1, orderId: newId() }),
  listOrderDispatches: (ctx) => listOrderDispatches(ctx, { entityId: 1, salesOrderId: newId() }),
  loadChallanForPrint: (ctx) => loadChallanForPrint(ctx, newId()),
  // R2: the returns list and sheet, a return's dispatch or receipt, leftover stock and the
  // leftovers suggested for a dispatch's items.
  readReturnSheet: (ctx) => readReturnSheet(ctx, { entityId: 1, returnId: newId() }),
  readReturnSource: (ctx) =>
    readReturnSource(ctx, { entityId: 1, kind: 'customer', dispatchId: newId() }),
  listSurplusSuggestions: (ctx) => listSurplusSuggestions(ctx, { entityId: 1, itemIds: [newId()] }),
  // G3: the counts for the Phase 3 alerts, the workers principal's.
  readStockAlertCounts: (ctx) => readStockAlertCounts({ lapsingDays: 2, backorderDays: 14 })(ctx),
  // J11: the handover kit's print loader (the render worker's definer).
  loadHandoverKitForPrint: (ctx) => loadHandoverKitForPrint(ctx, newId()),
  // FN3: an order's reminders, and the milestones the daily job reminds (the platform's definer).
  listOrderReminders: (ctx) => listOrderReminders(ctx, { entityId: 1, orderId: newId() }),
  readDueReminders: (ctx) => readDueReminders(ctx, { entityId: 1, today: '2098-01-01' }),
  readAgeing: (ctx) => readAgeing(ctx, { entityId: 1 }, new Date(NOW)),
  listPaymentsDue: (ctx) =>
    listPaymentsDue(ctx, { entityId: 1, view: 'all', q: 'farm' }, new Date(NOW)),
  readCustomerDues: (ctx) =>
    readCustomerDues(ctx, { entityId: 1, accountId: newId() }, new Date(NOW)),
  readCustomerReach: (ctx) => readCustomerReach(ctx, { entityId: 1, accountIds: [NO_DEALER] }),
  readTallyWorkCounts: (ctx) => readTallyWorkCounts(ctx, { entityId: 1 }, new Date(NOW)),
  readTallyLastRead: (ctx) => readTallyLastRead(ctx, { entityId: 1 }),
  // RP1a the report library: each report of company 1 over a year to the clock.
  readFunnel: (ctx) => readFunnel(ctx, { entityId: 1, from: '2025-12-02', to: '2026-12-01' }),
  // The report pages: the same reads over a year, and the year before in a read of its own.
  readLeadsAndOrders: (ctx) =>
    readLeadsAndOrders(ctx, {
      entityId: 1,
      period: 'dates',
      filters: { from: '2025-12-02', to: '2026-12-01', groupBy: 'segment' },
    }),
  readLeadsAndOrdersBefore: (ctx) =>
    readLeadsAndOrdersBefore(ctx, {
      entityId: 1,
      period: 'dates',
      filters: { from: '2025-12-02', to: '2026-12-01' },
    }),
  readOrdersConfirmed: (ctx) =>
    readOrdersConfirmed(ctx, {
      entityId: 1,
      period: 'dates',
      filters: { from: '2025-12-02', to: '2026-12-01' },
    }),
  readReportBefore: (ctx) =>
    readReportBefore(
      ctx,
      {
        report: 'fulfilment',
        entityId: 1,
        period: 'dates',
        filters: { from: '2025-12-02', to: '2026-12-01' },
      },
      new Date(NOW),
    ),
  readReportPage: (ctx) =>
    readReportPage(
      ctx,
      {
        report: 'project_cycle',
        entityId: 1,
        period: 'dates',
        filters: { from: '2025-12-02', to: '2026-12-01', kind: 'farmer_pumps' },
      },
      new Date(NOW),
    ),
  readJobCostsAgainstBudget: (ctx) =>
    readJobCostsAgainstBudget(ctx, {
      entityId: 1,
      period: 'dates',
      filters: { from: '2026-01-01', to: '2026-12-31' },
    }),
  // RP1b: the job-cost variance over FN6's fixed period, and a month's incentive statements.
  readJobCostVariance: (ctx) =>
    readJobCostVariance(ctx, {
      entityId: 1,
      from: '2026-01-01',
      to: '2026-12-31',
      view: 'engineer',
    }),
  readIncentiveStatements: (ctx) => readIncentiveStatements(ctx, { entityId: 1, month: '2090-01' }),
  readAdRoi: (ctx) => readAdRoi(ctx, { entityId: 1, from: '2025-12-02', to: '2026-12-01' }),
  readQuoteToOrder: (ctx) =>
    readQuoteToOrder(ctx, { entityId: 1, from: '2025-12-02', to: '2026-12-01', groupBy: 'caller' }),
  // D2's part: order fulfilment time.
  readFulfilment: (ctx) =>
    readFulfilment(ctx, { entityId: 1, from: '2025-12-02', to: '2026-12-01' }, new Date(NOW)),
  readProjectCycle: (ctx) =>
    readProjectCycle(ctx, { entityId: 1, from: '2025-12-02', to: '2026-12-01' }),
  readLoanStatus: (ctx) =>
    readLoanStatus(ctx, { entityId: 1, from: '2025-12-02', to: '2026-12-01' }, new Date(NOW)),
  // J4's part: subsidy status.
  readSubsidyStatus: (ctx) =>
    readSubsidyStatus(ctx, { entityId: 1, from: '2025-12-02', to: '2026-12-01' }, new Date(NOW)),
  readStockValuationReport: (ctx) =>
    readStockValuationReport(ctx, { entityId: 1, asOf: '2026-12-01' }),
  readReport: (ctx) =>
    readReport(
      ctx,
      { report: 'funnel', entityId: 1, filters: { groupBy: 'campaign' } },
      new Date(NOW),
    ),
  listPriceTierOptions: (ctx) => listPriceTierOptions(ctx),
  listSalesOrdersAcross: (ctx) =>
    listSalesOrdersAcross(ctx.principal, (_, read) => read(ctx), { limit: 20 }),
  listSalesOrders: (ctx) => listSalesOrders(ctx, { limit: 20 }),
  searchSalesOrders: (ctx) => searchSalesOrders(ctx, { q: 'SO/2026', limit: 8 }),
  getSalesOrder: (ctx) => getSalesOrder(ctx, { entityId: 1, orderId: newId() }, QUOTES_AT),
  // The same orders without a price, for whoever dispatches them.
  listOrdersWithoutPrices: (ctx) => listOrdersWithoutPrices(ctx, { limit: 20 }),
  searchOrdersWithoutPrices: (ctx) => searchOrdersWithoutPrices(ctx, { q: 'SO/2026', limit: 8 }),
  listOrderViewWithoutPrices: (ctx) =>
    listOrderViewWithoutPrices(ctx, { view: 'all', q: 'pari', limit: 20 }),
  readOrderHistoryWithoutPrices: (ctx) =>
    readOrderHistoryWithoutPrices(ctx, { entityId: 1, orderId: newId() }),
  getOrderWithoutPrices: (ctx) => getOrderWithoutPrices(ctx, { entityId: 1, orderId: newId() }),
  loadSalesOrderBuilder: (ctx) =>
    loadSalesOrderBuilder(ctx, { entityId: 1, accountId: newId() }, QUOTES_AT),
  // WhatsApp (W1): /messages, a customer's chats, one chat, Integration Health's counts and the
  // messaging worker's facts (the platform's definer).
  listLeadPeople: (ctx) => listLeadPeople(ctx, { entityId: ctx.entityIds[0] ?? 1 }),
  // Every chat, with how many wait: the widest of the list's three views.
  listChatsAcross: (ctx) =>
    listChatsAcross(ctx.principal, (_, read) => read(ctx), { view: 'all' }, new Date(NOW)),
  listAccountThreads: (ctx) => listAccountThreads(ctx, { entityId: 1, accountId: newId() }),
  readWhatsAppThread: (ctx) => readWhatsAppThread(ctx, { entityId: 1, threadId: newId() }),
  readWhatsAppCounts: (ctx) => readWhatsAppCounts(ctx),
  readSendFacts: (ctx) => readSendFacts(ctx, newId()),
  // S3: a milestone's subject and STATUS on a chat (the platform's definers).
  readMilestoneSubject: (ctx) =>
    readMilestoneSubject(ctx, {
      entityId: 1,
      milestone: 'quote_sent',
      subjectKind: 'quote',
      subjectId: newId(),
      threadId: null,
    }),
  readVisitsTold: (ctx) =>
    readVisitsTold(ctx, { entityId: 1, projectId: newId(), slotIds: [newId()] }),
  // vs-visits: whom the worker asks to call a customer WhatsApp did not tell of a visit.
  readVisitBookedBy: (ctx) =>
    readVisitBookedBy(ctx, { entityId: 1, slotId: newId(), startsAt: '2099-01-05T04:00:00.000Z' }),
  readStatusSummary: (ctx) => readStatusSummary(ctx, newId()),
  readInboundFacts: (ctx) => readInboundFacts(ctx, newId()),
  readSendExtras: (ctx) => readSendExtras(ctx, newId()),
  readQuoteWhatsAppReadiness: (ctx) =>
    readQuoteWhatsAppReadiness(ctx, { entityId: 1, quoteId: newId() }),
  listWhatsAppTemplateSettings: (ctx) => listWhatsAppTemplateSettings(ctx),
  // The screen-pop's read of a ringing call, under the person's own policies.
  readScreenPop: (ctx) => readScreenPop(ctx, RINGING),
  listDealerStandings: (ctx) => listDealerStandings(ctx, { view: 'all', limit: 5 }, QUOTES_AT),
  readDealerStanding: (ctx) =>
    readDealerStanding(ctx, { entityId: 1, accountId: newId() }, QUOTES_AT),
  listDealerCredit: (ctx) => listDealerCredit(ctx, { entityId: 1, limit: 20 }),
  // H1 stock ledger
  listHubs: (ctx) => listHubs(ctx, { includeArchived: true }),
  listStockBalances: (ctx) => listStockBalances(ctx, { entityId: 1, limit: 20 }),
  getStockCard: (ctx) => getStockCard(ctx, { entityId: 1, itemId: newId() }, QUOTES_AT),
  getSerial: (ctx) => getSerial(ctx, { entityId: 1, serialId: newId() }, QUOTES_AT),
  readStockValuation: (ctx) => readStockValuation(ctx, { entityId: 1, asOf: '2026-11-01' }),
  // The stock, dispatch and count screens' reads (vs-stock).
  listHubNames: (ctx) => listHubNames(ctx),
  getHub: (ctx) => getHub(ctx, { hubId: NO_RECORD }),
  readItemValue: (ctx) => readItemValue(ctx, { entityId: 1, itemId: NO_RECORD }, QUOTES_AT),
  listItemVendors: (ctx) => listItemVendors(ctx, { itemId: NO_RECORD }),
  listItemVendorRates: (ctx) =>
    listItemVendorRates(ctx, { entityId: 1, itemId: NO_RECORD }, QUOTES_AT),
  listStockItems: (ctx) => listStockItems(ctx, { limit: 20 }),
  listRunningLow: (ctx) => listRunningLow(ctx, { limit: 20 }, QUOTES_AT),
  readStockTabs: (ctx) => readStockTabs(ctx, { tabs: ['running_low', 'items'] }),
  readItemOrders: (ctx) => readItemOrders(ctx, { entityId: 1, itemId: NO_RECORD }, QUOTES_AT),
  listDispatchWork: async (ctx) =>
    Promise.all(
      (['to_do', 'on_the_road', 'delivered'] as const).map((view) =>
        listDispatchWork(ctx, { view, limit: 20 }, QUOTES_AT),
      ),
    ),
  readDispatchTabs: (ctx) => readDispatchTabs(ctx, {}),
  readPickBins: (ctx) => readPickBins(ctx, { entityId: 1, dispatchId: NO_RECORD }),
  listCountWork: async (ctx) =>
    Promise.all(
      (['open', 'finished'] as const).map((view) => listCountWork(ctx, { view, limit: 20 })),
    ),
  readCountTabs: (ctx) => readCountTabs(ctx, {}),
  readCountDifferences: (ctx) => readCountDifferences(ctx, { countIds: [NO_RECORD] }),
  // H3 stock counts
  listStockCounts: (ctx) => listStockCounts(ctx, { entityId: 1, limit: 20 }),
  getStockCountSheet: (ctx) => getStockCountSheet(ctx, { countId: newId() }),
  getStockCountReview: (ctx) => getStockCountReview(ctx, { countId: newId() }),
  // R3 warranty claims
  getWarrantyClaim: (ctx) => getWarrantyClaim(ctx, { entityId: 1, claimId: NO_CLAIM }),
  readWarrantyClaimCosts: (ctx) => readWarrantyClaimCosts(ctx, { entityId: 1, claimId: NO_CLAIM }),
  // The returns, leftovers and warranty claims screens' reads (vs-returns).
  listReturnWork: async (ctx) =>
    Promise.all(
      (['to_do', 'finished'] as const).map((view) => listReturnWork(ctx, { view, limit: 20 })),
    ),
  readReturnTabs: (ctx) => readReturnTabs(ctx, {}),
  listReturnSources: async (ctx) =>
    Promise.all(
      (['customer', 'supplier'] as const).map((kind) => listReturnSources(ctx, { kind })),
    ),
  readReturnWaiters: (ctx) => readReturnWaiters(ctx, { entityId: 1, returnId: NO_RECORD }),
  listLeftovers: (ctx) => listLeftovers(ctx, { limit: 20 }),
  listClaimWork: async (ctx) =>
    Promise.all(
      (['with_us', 'with_vendor', 'finished'] as const).map((view) =>
        listClaimWork(ctx, { view, limit: 20 }, QUOTES_AT),
      ),
    ),
  readClaimTabs: (ctx) => readClaimTabs(ctx, {}),
  listCustomerProducts: (ctx) => listCustomerProducts(ctx, { accountId: NO_CUSTOMER }, QUOTES_AT),
  readClaimLog: (ctx) => readClaimLog(ctx, { entityId: 1, claimId: NO_CLAIM }),
  // TC2: a connector's cursor (its definer refuses anyone but the connector) and a connector as
  // the Executive sees it.
  readTallyCursor: (ctx) => readTallyCursor(ctx, { entityId: 1, company: 'Parity company' }),
  readTallyConnector: (ctx) => readTallyConnector(ctx, newId()),
  readTallyConnectorAlerts: (ctx) => readTallyConnectorAlerts(ctx),
  readTallyConnectorHealth: (ctx) => readTallyConnectorHealth(ctx, QUOTES_AT),
  readUnlinkedTallyConnectors: (ctx) => readUnlinkedTallyConnectors(ctx, QUOTES_AT),
  listTallyConnectors: (ctx) => listTallyConnectors(ctx),
  listHeldTallySnapshots: (ctx) => listHeldTallySnapshots(ctx),
  listHeldTallyVouchers: (ctx) => listHeldTallyVouchers(ctx, { snapshotId: newId() }),
  // TC4: the latest release (its definer refuses anyone but a connector) and the releases an
  // Executive reads.
  readLatestTallyRelease: (ctx) => readLatestTallyRelease(ctx),
  listTallyReleases: (ctx) => listTallyReleases(ctx),
  // TC3: company 1's review queue, waiting and linked, with the candidates of each.
  listReconQueue: (ctx) => listReconQueue(ctx, { entityId: 1, limit: 20 }),
  // HR3: a company's closed months, a month's payees, a statement and the rules.
  listIncentiveMonths: (ctx) => listIncentiveMonths(ctx, { entityId: 1 }),
  listIncentiveMonth: (ctx) => listIncentiveMonth(ctx, { entityId: 1, month: '2090-01' }),
  readIncentiveStatement: (ctx) =>
    readIncentiveStatement(ctx, {
      entityId: 1,
      month: '2090-01',
      payeeKind: 'person',
      payeeId: ctx.principal.id,
    }),
  listIncentiveRules: (ctx) => listIncentiveRules(ctx, { entityId: 1 }),
  // HR4: a company's months and its versions, and the matrix's version of a
  // month no suite makes (2098-01, the entity matrix's own) a page at a time and in full.
  listSalarySheets: (ctx) => listSalarySheets(ctx, { entityId: 1 }),
  listSalarySheetVersions: (ctx) => listSalarySheetVersions(ctx, { entityId: 1, month: '2098-01' }),
  readSalarySheet: (ctx) => readSalarySheet(ctx, { entityId: 1, sheetId: newId() }),
  readSalarySheetStaff: (ctx) => readSalarySheetStaff(ctx, { entityId: 1, month: '2026-01' }),
  readSalarySheetContent: (ctx) => readSalarySheetContent(ctx, { entityId: 1, sheetId: newId() }),
  listLinkedVouchers: (ctx) => listLinkedVouchers(ctx, { entityId: 1, limit: 20 }),
  listMoneyToGiveBack: (ctx) => listMoneyToGiveBack(ctx, { entityId: 1, limit: 20 }),
  countMoneyToGiveBack: (ctx) => countMoneyToGiveBack(ctx, 1),
  readReceiptRest: (ctx) => readReceiptRest(ctx, { entityId: 1, voucherId: newId() }),
  readOrderMoney: (ctx) => readOrderMoney(ctx, { entityId: 1, orderId: newId() }),
  listCreditNotesDue: (ctx) => listCreditNotesDue(ctx, { entityId: 1, limit: 20 }),
  countCreditNotesDue: (ctx) => countCreditNotesDue(ctx, 1),
  readOrderGoodsCredited: (ctx) => readOrderGoodsCredited(ctx, { entityId: 1, orderId: newId() }),
  readOrdersToFollow: (ctx) => readOrdersToFollow(ctx, { entityId: 1, afterId: null }),
  searchReconTargets: (ctx) =>
    searchReconTargets(ctx, { entityId: 1, number: 'SS/SO/2026-27/0001' }),
  searchReconOrders: (ctx) => searchReconOrders(ctx, { entityId: 1, q: 'SO/20' }),
  readReconVoucher: (ctx) => readReconVoucher(ctx, { entityId: 1, voucherId: newId() }),
  // U2: company 1's orders and receipts judged on one day on both pools, and an order, its
  // receiving and its PDF asked for an order that does not exist.
  listPurchaseOrders: (ctx) =>
    listPurchaseOrders(ctx, { entityId: 1, state: 'draft', limit: 20 }, QUOTES_AT),
  getPurchaseOrder: (ctx) => getPurchaseOrder(ctx, { purchaseOrderId: newId() }, QUOTES_AT),
  getPurchaseOrderPdf: (ctx) => getPurchaseOrderPdf(ctx, { purchaseOrderId: newId() }),
  getReceiveGoods: (ctx) => getReceiveGoods(ctx, { purchaseOrderId: newId() }, QUOTES_AT),
  listGoodsReceipts: (ctx) => listGoodsReceipts(ctx, { entityId: 1, limit: 20 }),
  listReorderRules: (ctx) => listReorderRules(ctx, { entityId: 1, itemId: newId() }),
  // vs-buying: the same reads with records in `buying-work.test.ts`, on both pools too.
  listPurchaseWork: (ctx) => listPurchaseWork(ctx, { view: 'attention', limit: 20 }, QUOTES_AT),
  readPurchaseTabs: (ctx) => readPurchaseTabs(ctx, {}, QUOTES_AT),
  readPurchaseOrderWorth: (ctx) =>
    readPurchaseOrderWorth(ctx, { purchaseOrderIds: [newId()] }, QUOTES_AT),
  readPurchaseArrivals: (ctx) => readPurchaseArrivals(ctx, { purchaseOrderId: newId() }),
  listVendorWork: (ctx) => listVendorWork(ctx, { limit: 20 }, QUOTES_AT),
  readVendorTabs: (ctx) => readVendorTabs(ctx),
  listImportKinds: (ctx) => listImportKinds(ctx),
  // F4 expense capture
  getMyExpenses: (ctx) => getMyExpenses(ctx),
  // FN5 expense approval and reimbursement
  countExpenseClaims: (ctx) => countExpenseClaims(ctx, { entityId: 1 }),
  listExpenseClaims: (ctx) =>
    listExpenseClaims(ctx, { entityId: 1, view: 'waiting', cursor: null }),
  readExpenseClaim: (ctx) => readExpenseClaim(ctx, { id: newId(), entityId: 1 }),
  listExpenseReimbursements: (ctx) => listExpenseReimbursements(ctx, { entityId: 1 }),
  // HR1 people and leave
  listEmployees: (ctx) => listEmployees(ctx, { limit: 20, includeLeft: true }),
  getEmployee: (ctx) => getEmployee(ctx, { id: newId() }),
  readEmployeeLeaving: (ctx) => readEmployeeLeaving(ctx, { id: newId() }),
  readPersonStanding: (ctx) => readPersonStanding(ctx, { userId: newId() }),
  listNightClosed: (ctx) => listNightClosed(ctx),
  listLeftSignIns: (ctx) => listLeftSignIns(ctx),
  getHrChoices: (ctx) => getHrChoices(ctx, { entityId: 1 }),
  getLeaveScreen: (ctx) => getLeaveScreen(ctx),
  getLeaveWithdrawal: (ctx) => getLeaveWithdrawal(ctx, { id: newId(), lastDayKept: null }),
  listShifts: (ctx) => listShifts(ctx, { includeArchived: true }),
  listLeaveTypes: (ctx) => listLeaveTypes(ctx, { includeArchived: true }),
  listHolidays: (ctx) => listHolidays(ctx, { year: 2031 }),
  countShiftPeople: (ctx) => countShiftPeople(ctx),
  // HR2 attendance review: company 1's lists and a past month, judged at one moment.
  readMyAttendanceMonth: (ctx) => readMyAttendanceMonth(ctx, { month: '2026-10' }, QUOTES_AT),
  readTeamAttendanceDay: (ctx) =>
    readTeamAttendanceDay(ctx, { entityId: 1, date: '2026-10-05', cursor: null }, QUOTES_AT),
  readTeamAttendanceMonth: (ctx) =>
    readTeamAttendanceMonth(ctx, { entityId: 1, month: '2026-10', cursor: null }, QUOTES_AT),
  listCheckInsToReview: (ctx) => listCheckInsToReview(ctx, { entityId: 1, cursor: null }),
  listRegularisations: (ctx) =>
    listRegularisations(ctx, { entityId: 1, view: 'waiting', cursor: null }),
  // My work and people: company 1's queue, day, staff and a month never closed; a preview, a
  // decision and a person's figures asked for someone who does not exist.
  readAttendanceDayCounts: (ctx) =>
    readAttendanceDayCounts(ctx, { entityId: 1, date: '2026-10-05' }, QUOTES_AT),
  listAttendanceToDecide: (ctx) => listAttendanceToDecide(ctx, { entityId: 1, limit: 20 }),
  readAttendanceDecision: (ctx) =>
    readAttendanceDecision(ctx, { entityId: 1, kind: 'check_in', id: newId() }, QUOTES_AT),
  readLeavePreview: (ctx) =>
    readLeavePreview(ctx, {
      employeeId: newId(),
      leaveTypeId: newId(),
      fromDate: '2031-03-03',
      toDate: '2031-03-04',
    }),
  readDaysOff: (ctx) =>
    readDaysOff(ctx, {
      employeeId: newId(),
      fromDate: '2031-03-03',
      toDate: '2031-03-04',
    }),
  readLeaveRequest: (ctx) => readLeaveRequest(ctx, { id: newId() }),
  readLeaveAway: (ctx) =>
    readLeaveAway(ctx, { entityId: 1, fromDate: '2031-03-01', toDate: '2031-03-31' }),
  listStaff: (ctx) => listStaff(ctx, { view: 'here', limit: 20 }, QUOTES_AT),
  readPersonFigures: (ctx) => readPersonFigures(ctx, { employeeId: newId() }, QUOTES_AT),
  readIncentiveMonthSummary: (ctx) =>
    readIncentiveMonthSummary(ctx, { entityId: 1, month: '2031-03' }),
  listIncentivePayees: (ctx) =>
    listIncentivePayees(ctx, { entityId: 1, month: '2031-03', kind: 'person', limit: 20 }),
  readOwnIncentiveLines: (ctx) => readOwnIncentiveLines(ctx),
  listAttendanceSites: (ctx) => listAttendanceSites(ctx, { entityId: 1 }),
  // H2 reservations and availability
  readLineAvailability: (ctx) =>
    readLineAvailability(ctx, { entityId: 1, kind: 'quote', id: newId() }),
  listReservations: (ctx) => listReservations(ctx, { entityId: 1, itemId: newId() }),
  listItemBackorders: (ctx) => listItemBackorders(ctx, { entityId: 1, itemId: newId() }),
  // J1 projects
  getProject: (ctx) => getProject(ctx, { entityId: 1, projectId: newId() }),
  listProjectTemplates: (ctx) => listProjectTemplates(ctx, { entityId: 1 }),
  listProjectPeople: (ctx) => listProjectPeople(ctx, { entityId: 1 }),
  // What the projects wait for, across the request's companies, and one project's papers and people.
  readProjectBoard: (ctx) => readProjectBoard(ctx, { view: 'going', q: 'parity' }),
  listProjectBoardPeople: (ctx) => listProjectBoardPeople(ctx),
  readProjectWait: (ctx) => readProjectWait(ctx, { entityId: 1, projectId: newId() }),
  listFinishedProjects: (ctx) => listFinishedProjects(ctx, {}),
  listContracts: (ctx) => listContracts(ctx, {}),
  // Papers and approvals across the companies of the caller, and a paper that does not exist.
  readApprovalsQueue: (ctx) => readApprovalsQueue(ctx, { side: 'waiting' }),
  readPaperToCheck: (ctx) => readPaperToCheck(ctx, { entityId: 1, intakeId: NO_PAPER }),
  readProjectPapers: (ctx) => readProjectPapers(ctx, { entityId: 1, projectId: newId() }),
  listProjectStaff: (ctx) => listProjectStaff(ctx, { entityId: 1, projectId: newId() }),
  // J4: a project's subsidy flow (the tab's read and the commands' answer) and the gates waiting.
  getSubsidyFlow: (ctx) => getSubsidyFlow(ctx, { entityId: 1, projectId: newId() }),
  readSubsidyFlow: (ctx) => readSubsidyFlow(ctx.tx, 1, newId()),
  // J11: the Handover tab, its milestones' outcomes, and the CMC register with its counts.
  getProjectHandover: (ctx) => getProjectHandover(ctx, { entityId: 1, projectId: newId() }),
  listProjectMilestoneSends: (ctx) => listProjectMilestoneSends(ctx, newId()),
  // J10: a project's packs for the electricity company, and the render worker's print loader.
  listDiscomPacks: (ctx) => listDiscomPacks(ctx, { entityId: 1, projectId: newId() }),
  loadDiscomPackForPrint: (ctx) => loadDiscomPackForPrint(ctx, newId()),
  loadDiscomPackPreview: (ctx) => loadDiscomPackPreview(ctx, newId()),
  // J6 QC checklists, inspections and cost lines
  getProjectQc: (ctx) => getProjectQc(ctx, { entityId: 1, projectId: newId() }),
  listChecklists: (ctx) => listChecklists(ctx, { entityId: 1 }),
  getProjectCosts: (ctx) => getProjectCosts(ctx, { entityId: 1, projectId: newId() }),
  listContractors: (ctx) => listContractors(ctx, { entityId: 1 }),
  // J2 customer loans
  readCustomerLoan: (ctx) => readCustomerLoan(ctx, 1, newId()),
  getOrderLoans: (ctx) => getOrderLoans(ctx, { entityId: 1, orderId: newId() }),
  listAccountLoans: (ctx) => listAccountLoans(ctx, { entityId: 1, accountId: newId() }),
  listLenders: (ctx) => listLenders(ctx, { entityId: 1 }),
  // J5 scheduling board
  listCrews: (ctx) => listCrews(ctx, { entityId: 1 }),
  listUnavailability: (ctx) => listUnavailability(ctx, { entityId: 1 }),
  // J9: the visit times offered on a chat, read by its readers and the company's project readers.
  listThreadVisitOffers: (ctx) => listThreadVisitOffers(ctx, { entityId: 1, threadId: VISIT_CHAT }),
  // Q1 labels: the render worker's read of a sheet.
  loadLabelsForPrint: (ctx) => loadLabelsForPrint(ctx, 'serial', [labelled.serialId]),
  // DP1: company 1's privacy cases, incidents and grievance contact, and a case and an incident
  // that do not exist.
  listPrivacyRequests: (ctx) => listPrivacyRequests(ctx, { entityId: 1, view: 'all', limit: 20 }),
  getPrivacyRequest: (ctx) => getPrivacyRequest(ctx, { entityId: 1, requestId: newId() }),
  listPrivacyItems: (ctx) => listPrivacyItems(ctx, { entityId: 1, requestId: newId() }),
  listPrivacyLeftOut: (ctx) => listPrivacyLeftOut(ctx, { entityId: 1, requestId: newId() }),
  listPrivacyIncidents: (ctx) => listPrivacyIncidents(ctx, { entityId: 1, limit: 20 }),
  getPrivacyIncident: (ctx) => getPrivacyIncident(ctx, { entityId: 1, incidentId: newId() }),
  getPrivacyContact: (ctx) => getPrivacyContact(ctx, { entityId: 1 }),
};

/** The request narrowed to its first company, as Home asks company by company. */
const firstCompany = (ctx: RequestContext): RequestContext => ({
  ...ctx,
  entityIds: ctx.entityIds.slice(0, 1),
});

/**
 * Reads the app runs whose names the export check below does not match; each still runs on both
 * pools for every caller.
 */
const OTHER_READS: Record<string, (ctx: RequestContext) => Promise<unknown>> = {
  findDispatches: (ctx) => findDispatches(ctx, { q: 'pump' }, QUOTES_AT),
  // Whether a record of an address is in the caller's companies (the not-found page).
  wentToColleague: (ctx) => wentToColleague(ctx, { kind: 'customer', id: newId() }),
  recordIsHere: (ctx) => recordIsHere(ctx, { kind: 'order', id: newId() }),
  // The people who need an administrator, read from the audit trail, leads and invitations.
  peopleWhoNeedYou: (ctx) => listUsers(ctx, { limit: 20, view: 'needs_you' }, new Date(NOW)),
  // P45: the vendors of a name, asked before one without a GSTIN is added.
  findVendorsNamed: (ctx) => findVendorsNamed(ctx, { name: 'Parity vendor' }),
  // D2: a code scanned on the picking screen, for a line no dispatch has.
  resolveDispatchScan: (ctx) =>
    resolveDispatchScan(ctx, {
      entityId: 1,
      dispatchId: newId(),
      lineId: newId(),
      code: labelPayload('serial', labelled.serialId),
    }),
  // J3: the completeness check a step's guard asks (app.documents_missing()).
  missingDocuments: (ctx) =>
    missingDocuments(ctx.tx, {
      entityId: 1,
      accountId: newId(),
      projectId: null,
      flow: 'standard',
      stepKey: 'survey',
    }),
  // TC2: a connector's keys, asked only as that connector.
  findTallyConnector: (ctx) => findTallyConnector(ctx, newId()),
  // Q1 labels: a scanned bin label and the render worker's read of a bin sheet, on a real bin.
  resolveScannedBin: (ctx) =>
    resolveScannedCode(ctx, { code: labelPayload('bin', labelled.binId) }),
  loadBinLabelsForPrint: (ctx) => loadLabelsForPrint(ctx, 'bin', [labelled.binId]),
  // The approved Playbook, the agents' and Ask's one read of it (K2).
  approvedPlaybook: (ctx) => approvedPlaybook(ctx, {}),
  // Admin › Teams.
  teamsScreen: (ctx) => teamsScreen(ctx),
  // FN5: what paying a month would take.
  previewExpenseReimbursement: (ctx) =>
    previewExpenseReimbursement(ctx, { entityId: 1, month: '2090-01' }, new Date(NOW)),
  // F1: what GET /me reads for the field app.
  fieldAppProfile: (ctx) => fieldAppProfile(ctx),
  // Ask's cited records' words and an item's cost side (B1), on real records.
  askSourceLabels: (ctx) =>
    askSourceLabels(ctx, [
      { kind: 'item', id: askData.itemId },
      { kind: 'knowledge_file', id: askData.vaultFileId },
      { kind: 'playbook_directive', id: askData.staffRuleId },
      { kind: 'playbook_directive', id: askData.managementRuleId },
      { kind: 'pipeline_stage', id: STAGE },
    ]),
  askSourceLabelsAcross: (ctx) =>
    askSourceLabelsAcross(ctx.principal, (_, read) => read(ctx), [
      { kind: 'item', id: askData.itemId },
      { kind: 'playbook_directive', id: askData.managementRuleId },
    ]),
  itemCostsFor: (ctx) => itemCostsFor(ctx, [askData.itemId]),
  // J2: an order's loan gates, as app.order_loan_gate() answers them.
  orderLoanGate: (ctx) => orderLoanGate(ctx, newId()),
  latestSizing: (ctx) => latestSizing(ctx, { entityId: 1, opportunityId: newId() }),
  // The calls set for later today, the other view of a caller's queue.
  listCallQueueLater: (ctx) => listCallQueue(ctx, { limit: 20, view: 'later' }, new Date(NOW)),
  // The open leads by stage and by person, and which of the newest a quote can be made for.
  openLeadsByStage: (ctx) =>
    openLeadsByStage(ctx, { pipelineIds: PIPELINE_SEED.map((p) => p.id), states: ['open', 'won'] }),
  openLeadsByPerson: async (ctx) => {
    const { items } = await listLeads(ctx, { limit: 50 });
    const owners = items.flatMap((lead) => (lead.ownerId === null ? [] : [lead.ownerId]));
    return openLeadsByPerson(ctx, { ownerIds: owners });
  },
  quoteReadinessOf: async (ctx) => {
    const { items } = await listLeads(ctx, { limit: 50 });
    return quoteReadinessOf(ctx, { leadIds: items.map((lead) => lead.id) }, QUOTES_AT);
  },
  dialNumber: (ctx) =>
    dialNumber(ctx, { entityId: 1, opportunityId: newId() }, new Date('2026-10-05T06:00:00Z')),
  // The facts a dial is checked against (app.dial_facts(), design phase2 §5.2).
  dialFacts: (ctx) =>
    dialFacts(ctx, { entityId: 1, opportunityId: newId(), contactPhoneId: newId() }),
  // The home pages and the targets (docs/03-roadmap-appendix/phase1.md §9).
  myProgress: (ctx) => myProgress(ctx, {}, new Date(NOW)),
  teamProgress: (ctx) => teamProgress(ctx, { entityId: 1, period: 'week' }, new Date(NOW)),
  targetsScreen: (ctx) => targetsScreen(ctx, { entityId: 1 }, new Date(NOW)),
  targetsGrid: (ctx) => targetsGrid(ctx, { entityId: 1 }, new Date(NOW)),
  homeCaller: (ctx) => homeCaller(ctx, new Date(NOW)),
  homePipeline: (ctx) => homePipeline(ctx),
  homeResponseTimes: (ctx) => homeResponseTimes(ctx, new Date(NOW)),
  homeSales: (ctx) => homeSales(ctx, new Date(NOW)),
  homeCredit: (ctx) => homeCredit(ctx),
  // RP1a: the Executive's sales by segment, cash and agents; the General Manager's service figures.
  homeSalesBySegment: (ctx) => homeSalesBySegment(ctx, new Date(NOW)),
  homeCash: (ctx) => homeCash(ctx, new Date(NOW)),
  homeAgents: (ctx) => homeAgents(ctx, new Date(NOW)),
  // RP1b: margin on jobs this financial year, one company's and the group's.
  homeMargins: (ctx) => homeMargins(ctx, new Date(NOW)),
  homeMarginsGroup: (ctx) => homeMarginsGroup(ctx, new Date(NOW)),
  homeSlas: (ctx) => homeSlas(ctx, new Date(NOW)),
  // Home's day: each read answers one company, so the request's first is asked.
  homeCallbacks: (ctx) => homeCalls.homeCallbacks(firstCompany(ctx), new Date(NOW)),
  homeLateCallbacks: (ctx) => homeCalls.homeLateCallbacks(firstCompany(ctx), {}, new Date(NOW)),
  homeNewLeads: (ctx) => homeCalls.homeNewLeads(firstCompany(ctx), {}, new Date(NOW)),
  homePurchaseOrdersLate: (ctx) =>
    homeGoods.homePurchaseOrdersLate(firstCompany(ctx), {}, new Date(NOW)),
  homeLeaveToDecide: (ctx) => homeAnswers.homeLeaveToDecide(firstCompany(ctx)),
  homeClaimsToCheck: (ctx) => homeAnswers.homeClaimsToCheck(firstCompany(ctx)),
  homeTeamCallbacks: (ctx) => homeCalls.homeTeamCallbacks(firstCompany(ctx), new Date(NOW)),
  homeTeamCallsLate: (ctx) => homeCalls.homeTeamCallsLate(firstCompany(ctx), {}, new Date(NOW)),
  homeChatsWaiting: (ctx) => homeCalls.homeChatsWaiting(firstCompany(ctx)),
  homeLateFirstCalls: (ctx) => homeCalls.homeLateFirstCalls(firstCompany(ctx), {}, new Date(NOW)),
  homeLeadsWithoutOwner: (ctx) => homeCalls.homeLeadsWithoutOwner(firstCompany(ctx)),
  homeLeadsHandedOver: (ctx) =>
    homeConverter.homeLeadsHandedOver(firstCompany(ctx), {}, new Date(NOW)),
  homeQuotesToday: (ctx) => homeConverter.homeQuotesToday(firstCompany(ctx), {}, new Date(NOW)),
  homeQuotesUnanswered: (ctx) =>
    homeConverter.homeQuotesUnanswered(firstCompany(ctx), {}, new Date(NOW)),
  homeOrdersPaymentLate: (ctx) =>
    homeConverter.homeOrdersPaymentLate(firstCompany(ctx), {}, new Date(NOW)),
  homeHeldOrders: (ctx) => homeOrders.homeHeldOrders(firstCompany(ctx), {}, new Date(NOW)),
  homeOrdersByDay: (ctx) => homeOrders.homeOrdersByDay(firstCompany(ctx), new Date(NOW)),
  homeUnpricedLists: (ctx) => homeOrders.homeUnpricedLists(firstCompany(ctx), {}, new Date(NOW)),
  homePastDue: (ctx) => homePastDue(firstCompany(ctx), {}, new Date(NOW)),
  homeLateProjects: (ctx) => homeProjects.homeLateProjects(firstCompany(ctx), {}, new Date(NOW)),
  homeVisits: (ctx) => homeProjects.homeVisits(firstCompany(ctx), new Date(NOW)),
  homeOwnVisits: (ctx) => homeProjects.homeOwnVisits(firstCompany(ctx), new Date(NOW)),
  homeDispatches: (ctx) => homeGoods.homeDispatches(firstCompany(ctx), new Date(NOW)),
  homeDispatchesWithoutEway: (ctx) => homeGoods.homeDispatchesWithoutEway(firstCompany(ctx)),
  homeDispatchesToCollect: (ctx) => homeGoods.homeDispatchesToCollect(firstCompany(ctx)),
  homePurchaseOrdersToApprove: (ctx) =>
    homeGoods.homePurchaseOrdersToApprove(firstCompany(ctx), {}, new Date(NOW)),
  homeWeek: (ctx) => homeWeek(firstCompany(ctx), new Date(NOW)),
  homePeople: (ctx) => homePeople(firstCompany(ctx), {}, new Date(NOW)),
  // The homes of the work (docs/runs/phase7/vs-home-work.md).
  homeGoodsIn: (ctx) => homeInventory.homeGoodsIn(firstCompany(ctx), new Date(NOW)),
  homeDispatchesToSend: (ctx) =>
    homeInventory.homeDispatchesToSend(firstCompany(ctx), {}, new Date(NOW)),
  homeCountsToCheck: (ctx) => homeInventory.homeCountsToCheck(firstCompany(ctx)),
  homeClaimsAtSupplier: (ctx) => homeInventory.homeClaimsAtSupplier(firstCompany(ctx)),
  homeSchedule: (ctx) => homeManager.homeSchedule(firstCompany(ctx), {}, new Date(NOW)),
  homeVisitsToBook: (ctx) => homeManager.homeVisitsToBook(firstCompany(ctx), {}, new Date(NOW)),
  homeChecksToSign: (ctx) => homeManager.homeChecksToSign(firstCompany(ctx)),
  homeApprovalsToSend: (ctx) => homeManager.homeApprovalsToSend(firstCompany(ctx)),
  homePapersToFile: (ctx) => homeManager.homePapersToFile(firstCompany(ctx)),
  homeJob: (ctx) => homeJob(firstCompany(ctx), { projectId: newId() }),
  homeTallyUnmatched: (ctx) => homeAccounts.homeTallyUnmatched(firstCompany(ctx)),
  homeTallyHeld: (ctx) => homeAccounts.homeTallyHeld(firstCompany(ctx)),
  homeClaimsToPay: (ctx) => homeAccounts.homeClaimsToPay(firstCompany(ctx)),
  homeWhoToAsk: (ctx) => homeAccounts.homeWhoToAsk(firstCompany(ctx), new Date(NOW)),
  homeHadStock: (ctx) => homeAccounts.homeHadStock(firstCompany(ctx), new Date(NOW)),
  homeMoneyWork: (ctx) => homeAccounts.homeMoneyWork(firstCompany(ctx), new Date(NOW)),
  homeDealersOverLimit: (ctx) =>
    homeAccounts.homeDealersOverLimit(firstCompany(ctx), {}, new Date(NOW)),
  homeLeaveAsked: (ctx) => homeHr.homeLeaveAsked(firstCompany(ctx)),
  homeAttendanceToDecide: (ctx) => homeHr.homeAttendanceToDecide(firstCompany(ctx)),
  homeRolesOf: (ctx) => homeHr.homeRolesOf(firstCompany(ctx), { employeeIds: [newId()] }),
  accountQuotes: (ctx) => accountQuotes(ctx, newId(), 1, QUOTES_AT),
  accountSalesOrders: (ctx) => accountSalesOrders(ctx, newId(), 1),
  // J1: Account 360's projects and the order page's link.
  accountProjects: (ctx) => accountProjects(ctx, { entityId: 1, accountId: newId() }),
  orderProject: (ctx) => orderProject(ctx, { entityId: 1, orderId: newId() }),
  // J5: the board of a week far ahead, the steps waiting for a visit, a visit's conflicts and the
  // slot finder's free times.
  scheduleBoard: (ctx) => scheduleBoard(ctx, { entityId: 1, firstDay: '2099-01-05', days: 7 }),
  scheduleCrewBoard: (ctx) =>
    scheduleBoard(ctx, { entityId: 1, firstDay: '2099-01-05', days: 1, view: 'crew' }),
  scheduleQueue: (ctx) => scheduleQueue(ctx, { entityId: 1 }),
  findVisitProjects: (ctx) => findVisitProjects(ctx, { entityId: 1, q: 'schedule' }),
  scheduleCounts: (ctx) => scheduleCounts(ctx),
  scheduleVisit: (ctx) => scheduleVisit(ctx, { entityId: 1, slotId: NO_PAPER }, new Date(NOW)),
  // HR4: a month of the sheet for the CA, checked as it would be made now (a `check…` name, so
  // listed here rather than among the exported `list…` and `read…` queries).
  checkSalarySheetMonth: (ctx) => checkSalarySheetMonth(ctx, { entityId: 1, month: '2026-01' }),
  // What a paper would print without, and an invitation's words.
  companyPaperGaps: (ctx) => companyPaperGaps(ctx, 1),
  handoverKitGaps: (ctx) => handoverKitGaps(ctx, newId()),
  invitationFacts: (ctx) => invitationFacts(ctx, ctx.principal.id),
  checkScheduleVisit: (ctx) =>
    checkScheduleVisit(ctx, {
      entityId: 1,
      projectId: newId(),
      engineerId: newId(),
      startsAt: '2099-01-05T04:00:00.000Z',
      endsAt: '2099-01-05T05:00:00.000Z',
    }),
  // Asked by people alone; its answers to them are compared in visit-cancelled.test.ts.
  visitCancelCheck: (ctx) => visitCancelCheck(ctx, { entityId: 1, projectId: newId() }),
  suggestScheduleSlots: (ctx) =>
    suggestScheduleSlots(
      ctx,
      { entityId: 1, projectId: newId(), firstDay: '2099-01-05', durationMin: 60 },
      new Date(NOW),
    ),
  // The answer names the dealer asked for, so both pools are asked for the same one.
  dealerCreditHistory: (ctx) => dealerCreditHistory(ctx, { entityId: 1, accountId: NO_DEALER }),
  previewSalesOrder: (ctx) =>
    previewSalesOrder(
      ctx,
      { entityId: 1, accountId: newId(), lines: [{ itemId: newId(), qty: '1' }] },
      QUOTES_AT,
    ),
  previewQuote: (ctx) =>
    previewQuote(
      ctx,
      { entityId: 1, opportunityId: newId(), lines: [{ itemId: newId(), qty: '1' }] },
      QUOTES_AT,
    ),
  // Q1 labels: what a scanned label names, under the caller's own policies, for a real serial
  // (company 1's, so the callers of other companies are answered `unknown`) and a real bin.
  resolveScannedCode: (ctx) =>
    resolveScannedCode(ctx, { code: labelPayload('serial', labelled.serialId) }),
};

/** The answer, or the refusal's code, so a query that refuses one pool must refuse the other. */
async function outcome(
  principal: Principal,
  pool: 'reader' | 'app_user',
  query: (ctx: RequestContext) => Promise<unknown>,
): Promise<unknown> {
  try {
    return { ok: await executeQuery(principal, {}, query, { name: 'readerParity', pool }) };
  } catch (e) {
    const code = (e as { code?: unknown }).code;
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : undefined;
    return { refused: typeof code === 'string' ? code : (cause?.message ?? String(e)) };
  }
}

const CALLERS: { role: RoleKey; entities: number[] }[] = [
  { role: 'executive', entities: [1, 2, 3, 4] },
  { role: 'executive', entities: [2] },
  { role: 'general_manager', entities: [1] },
  { role: 'accounts', entities: [1] },
  { role: 'tele_caller_cc', entities: [1] },
  { role: 'agent:chief', entities: [1] },
  { role: 'system:workers', entities: [1] },
];

/** Reads through a definer that is `app_user`'s to run: their action says `pool: 'app_user'`. */
const MAIN_POOL_ALONE: Readonly<Record<string, (ctx: RequestContext) => Promise<unknown>>> = {
  loadCustomerHolder: (ctx) => loadCustomerHolder(ctx, { entityId: 1, accountId: newId() }),
};

describe('every query reads the same on the reader pool as on app_user', () => {
  it('covers every query the domain exports', async () => {
    const domain = await import('../../src/index');
    const exported = Object.entries(domain)
      .filter(([name, value]) => typeof value === 'function' && QUERY_NAMES.test(name))
      .map(([name]) => name)
      .filter((name) => !(name in MAIN_POOL_ALONE))
      .sort();
    const covered = Object.keys(QUERIES).filter((name) => !SEARCH_VARIANTS.has(name));
    expect(exported).toEqual(covered.sort());
  });

  it.each(Object.entries(MAIN_POOL_ALONE))(
    'refuses %s on the reader pool, whose caller names the other one',
    async (_name, query) => {
      const lc = await createTestPrincipal('tele_caller_lc', [1]);
      expect(await outcome(lc, 'app_user', query)).toHaveProperty('ok');
      expect(await outcome(lc, 'reader', query)).toEqual({
        refused: expect.stringMatching(/^permission denied for function /) as string,
      });
    },
  );

  for (const { role, entities } of CALLERS) {
    it(`for ${role} in ${entities.join(', ')}`, async () => {
      // One principal row for both pools, so the queries that read "my own" rows match.
      const principal = principalFor(role, entities, { id: newId() });
      // About a hundred queries, each on both pools: the two pools are asked at once, so a caller
      // takes the time of one pool's reads, not of both one after the other (an Executive of the
      // four companies took about 12 s of the 20 s limit on a loaded PC when they were not).
      for (const [name, query] of Object.entries({ ...QUERIES, ...OTHER_READS })) {
        const [reader, app] = await Promise.all([
          outcome(principal, 'reader', query),
          outcome(principal, 'app_user', query),
        ]);
        expect({ name, reader }).toEqual({ name, reader: app });
      }
    });
  }
});

/**
 * The names of the exported read functions: `list…`, `search…`, `get…`, `count…`, `query…`,
 * `read…`, and `load…` but for `loadUserDto`, which runs inside commands on their transaction.
 */
const QUERY_NAMES = /^(list|search|get(?!Command)|count|query|read|load(?!UserDto))[A-Z]/;

/** Further calls of an exported query, with the input that takes another path through it. */
const SEARCH_VARIANTS = new Set(['searchCustomers', 'searchCustomersByPhone']);
