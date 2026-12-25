import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/**
 * Every read of the web app and of the assistants that may cover several companies at once, found
 * in the source, and the list of them with the reason each is right for a person whose permission
 * covers a team (docs/05-database.md §4.1). A team belongs to one company, so a request for several
 * carries none, and row security then shows a team lead only what is their own: an empty list, or a
 * figure that is too low, and no error. `several-company-reads.test.ts` holds the two together.
 *
 * What it cannot see, so a reviewer must:
 * - whether a reason is true, and what a listed call is given: one of `own rows` handed a colleague's
 *   id, or a scope written as the person's first company;
 * - a list turned back to its plain query while an `…Across` name still stands in the same function;
 * - a query called inside a helper of the file that a listed call runs: the entry names the helper;
 * - the two calls or `companyRead()` under another name: a wrapper (give it a line in `WRAPPERS`), a
 *   constant that holds one, or `import * as` (which lint refuses);
 * - a read in `packages/domain/src` outside `ai`, whose caller hands in its context.
 */

/**
 * - `across`: read company by company for a team lead, and put together (`readAcrossCompanies()`).
 * - `narrowed`: the scope is worked out to one company, or asks for the record's own company.
 * - `own rows`: the person's own rows, or a file they are uploading, which need no team.
 * - `no team rule`: no row of it is decided by a team: the readers' grant covers whole companies,
 *   the rows are the group's, or "team" there means the people a manager manages.
 * - `system`: a job, a webhook or an assistant, with no team, for the company of its work.
 */
export type SeveralCompanies = 'across' | 'narrowed' | 'own rows' | 'no team rule' | 'system';

export interface ReadGroup {
  word: SeveralCompanies;
  reason: string;
  /** `<file>`: each call as `<functions it stands in> <every query it runs>`, once per call. */
  calls: Record<string, string[]>;
}

export const SEVERAL_COMPANY_READS: ReadGroup[] = [
  {
    word: 'across',
    reason: 'A list, a count or one record of a team’s rows, read through its `…Across` query.',
    calls: {
      'apps/web/src/actions/agents.ts': [
        'inboxCount.count companyRead',
        'inboxPage companyRead',
        'inboxWaiting companyRead',
        'listInboxDecided companyRead',
      ],
      'apps/web/src/actions/ask.ts': ['readAskConversation companyRead'],
      'apps/web/src/actions/calling.ts': [
        'listTeamQueues companyRead',
        'loadCallingTeam companyRead',
        'searchCallLeads companyRead',
      ],
      'apps/web/src/actions/converting.ts': ['loadConvertingTeam companyRead'],
      'apps/web/src/actions/crm.ts': [
        'listBoardLeads companyRead',
        'listBoardStageLeads companyRead',
        'listCustomers companyRead',
        'listMyTasks companyRead',
      ],
      'apps/web/src/actions/customers.ts': [
        'countCustomerViews companyRead',
        'listCustomersWithWork companyRead',
      ],
      'apps/web/src/actions/duplicates.ts': [
        'listAccountDuplicates companyRead',
        'listDuplicates companyRead',
        'loadDuplicatePair companyRead',
      ],
      'apps/web/src/actions/files.ts': ['openFile.file companyRead'],
      'apps/web/src/actions/leads-list.ts': [
        'countBoardKinds companyRead',
        'countLeadViews companyRead',
        'listLeadRows companyRead',
      ],
      'apps/web/src/actions/messaging.ts': ['chatPage companyRead'],
      'apps/web/src/actions/notifications.ts': ['listNotices.page companyRead'],
      'apps/web/src/actions/orders.ts': ['listOrderDealers read', 'listOrderView read'],
      'apps/web/src/actions/quotes.ts': ['listQuoteLeads read', 'listQuoteView read'],
      'apps/web/src/actions/return-work.ts': ['findClaimCustomers.pages companyRead'],
      'apps/web/src/actions/search.ts': ['searchPalette.found read'],
      'apps/web/src/ask/route-deps.ts': ['askRouteDeps.labels read'],
      'packages/domain/src/ai/ask/tools.ts': [
        'listLeadsTool.run.withStages query, listPipelines',
        'listOrdersTool.run.page listSalesOrdersAcross',
        'listQuotesTool.run.page listQuotesAcross',
        'readTeams.parts readAcrossCompanies',
      ],
    },
  },
  {
    word: 'across',
    reason: 'The wrapper such a query is handed: the scope is the one it asks for.',
    calls: {
      'apps/web/src/actions/support.ts': ['companyRead read'],
      'packages/domain/src/ai/ask/tools.ts': ['read query', 'reads query'],
    },
  },
  {
    word: 'narrowed',
    reason:
      'The company of the customers it is about, for a team lead whose request covers several (`customerScope()`, `…PairScope()`, `dismissScope()`).',
    calls: {
      'apps/web/src/actions/crm.ts': ['loadAccount360.view loadAccount360'],
      'apps/web/src/actions/customers.ts': [
        'loadCustomerHeader loadCustomerHeader',
        'loadCustomerOpen loadCustomerOpen',
        'loadCustomerPeople loadCustomerPeople',
        'loadCustomerSales loadCustomerSales',
      ],
      'apps/web/src/actions/leads-page.ts': [
        'customerHolder loadCustomerHolder',
        'leadPage loadLeadPage',
      ],
      'apps/web/src/actions/duplicates.ts': [
        'dismissDuplicate.scope companyRead',
        'mergeCustomers companyRead',
        'previewCustomerMerge.read companyRead',
        'unmergeCustomers companyRead',
      ],
      'apps/web/src/actions/messaging.ts': ['listAccountThreads listAccountThreads'],
      'apps/web/src/screens/messaging/thread-view.ts': [
        'readThreadView readWhatsAppThread, activeWhatsAppNumber',
      ],
    },
  },
  {
    word: 'narrowed',
    reason:
      'Always one company: the scope or the principal handed in is made for the company of the record, the month or the section.',
    calls: {
      'apps/web/src/actions/home-day.ts': [
        'homeDayLanes.parts whereAllowed, homeCallbacks, homeQuotesToday, homeTeamCallbacks, homeVisits, homeOwnVisits, homeDispatches',
        'homeOrdersMonth homeOrdersByDay',
        'homePastDues homePastDue',
        'homePeopleToday homePeople',
        'homeProjectsLate',
        'homeSteps loadConvertingBoard',
        'homeTeamQueues listTeamQueues',
        'homeWaiting whereAllowed',
        'homeWeeks homeWeek',
      ],
      'apps/web/src/actions/home-work.ts': [
        'homeDealersOver homeDealersOverLimit',
        'homeFieldDay homeOwnVisits, currentVisit, isOver, comingVisit, whereAllowed, homeJob',
        'homeGoodsIn homeGoodsIn',
        'homeGoodsOut listDispatchWork, countOf, readInventoryHome',
        'homeLeaves homeLeaveAsked',
        'homeMoneyDay homeMoneyWork, whereAllowed, readTallyLastRead',
        'homeOpenCounts listCountWork, countOf, readCountTabs',
        'homeOwnWork whereAllowed, readMyAttendanceMonth, istDay, getMyExpenses',
        'homeRunningLow listRunningLow',
        'homeStaffToday homePeople, homeRolesOf',
        'homeStages readProjectBoard',
        'homeStore listDispatchWork, readInventoryHome',
        'homeTeamToday homePeople',
        'homeWhoToAsk homeWhoToAsk',
        'monthEnd previousMonth, istDay, whereAllowed, readTallyWorkCounts, listIncentiveMonths, listSalarySheets, homeHadStock',
        'schedule homeSchedule',
      ],
      'apps/web/src/actions/home.ts': [
        'homeAgents.agents homeAgents',
        'homeCaller homeCaller',
        'homeCash.companies homeCash',
        'homeMargins.companies homeMargins',
        'homePipeline homePipeline',
        'homeResponseTimes homeResponseTimes',
        'homeSales.companies homeSales',
        'homeSalesBySegment.companies homeSalesBySegment',
        'homeSlas homeSlas',
      ],
      'apps/web/src/actions/incentives.ts': [
        'listIncentiveMonth listIncentiveMonth',
        'listIncentiveMonths listIncentiveMonths',
        'listIncentivePayees listIncentivePayees',
        'listIncentiveRules listIncentiveRules',
        'readIncentiveMonthSummary readIncentiveMonthSummary',
        'readIncentiveStatement readIncentiveStatement',
      ],
      'apps/web/src/actions/salary-sheets.ts': [
        'checkSalarySheetMonth checkSalarySheetMonth',
        'listSalarySheetVersions listSalarySheetVersions',
        'listSalarySheets listSalarySheets',
        'makeSalarySheetFile.content readSalarySheetContent',
      ],
      'apps/web/src/app/api/v1/calls/ringing/route.ts': ['GET.read readScreenPop'],
    },
  },
  {
    word: 'narrowed',
    reason:
      'Always with a company: every page names it. Without one the screen would be wrong for a team lead, so no page may leave it out. The two workspaces read one’s own leads without one, and refuse a team lead of several companies another person’s (`checkMember()`).',
    calls: {
      'apps/web/src/actions/calling.ts': ['queuePage listCallQueue'],
      'apps/web/src/actions/converting.ts': ['board loadConvertingBoard'],
      'apps/web/src/actions/targets.ts': ['teamProgress teamProgress'],
    },
  },
  {
    word: 'own rows',
    reason:
      'The person’s own notices, conversations, sign-ins, expenses and settings, the file they are uploading, or what became of their own press.',
    calls: {
      'apps/web/src/actions/ask.ts': ['listAskConversations listAskConversations'],
      'apps/web/src/actions/expenses.ts': ['getMyExpenses getMyExpenses'],
      'apps/web/src/actions/field.ts': ['listMobileDevices listMobileDevices'],
      'apps/web/src/actions/files.ts': ['fileStatus.file getFile'],
      'apps/web/src/actions/handover.ts': ['ownPresences loadOwnPresences'],
      'apps/web/src/actions/incentives.ts': ['readOwnIncentiveLines readOwnIncentiveLines'],
      'apps/web/src/actions/notifications.ts': [
        'noticeCount.count countNotices',
        'notificationSettings loadNotificationSettings, loadNoticeTypesReached',
        'pushBrowser loadPushBrowser',
      ],
      'apps/web/src/actions/press.ts': ['pressOutcome readPressOutcome'],
      'apps/web/src/actions/profile.ts': ['listSavedViews listSavedViews'],
      'apps/web/src/actions/sign-ins.ts': ['listOwnSignIns listOwnSignIns'],
      'apps/web/src/actions/voice.ts': ['readVoiceToday voiceToday, readVoiceStopped'],
      'apps/web/src/auth/mobile-routes.ts': ['defaultMobileDeps.profile fieldAppProfile'],
      'apps/web/src/auth/voice-principal.ts': ['defaultDeps.live liveVoiceSession'],
      'apps/web/src/files/uploads.ts': [
        'completeUploadFor.current getFile',
        'completeUploadFor.file getStoredFile',
      ],
      'apps/web/src/voice/route-deps.ts': [
        'recordingRouteDeps.begun voiceRecordingUpload',
        'recordingRouteDeps.session liveVoiceSessionFacts',
      ],
      'packages/domain/src/ai/ask/ask.ts': [
        'askTheBusiness.earlier loadAskConversation',
        'recordedTurn.recorded and',
        'recordedTurn.visible eq',
      ],
    },
  },
  {
    word: 'own rows',
    reason:
      'What the person’s own spoken requests made. The customer beside one stands only while the request that lists the requests reads the lead, so a colleague’s lead gives no link, as its card gives no name.',
    calls: {
      'apps/web/src/actions/voice.ts': ['readVoiceCommandLinks listVoiceCommandLinks'],
    },
  },
  {
    word: 'no team rule',
    reason:
      'The group’s own rows, or the company’s settings: people and their phones, roles, catalogue, prices, tax, holidays, connectors and what Executives set.',
    calls: {
      'apps/web/src/actions/admin.ts': [
        'countUsers countUsers',
        'getRoleGrants getRoleGrants',
        'inviteUser.facts invitationFacts',
        'listAuditLog queryAudit',
        'listAuditPeople listAuditPeople',
        'listRoles listRoles',
        'listUserSessions listUserSessions',
        'listUsers listUsers',
        'readUser readUser',
      ],
      'apps/web/src/actions/agents.ts': [
        'agentSettings loadAgentSettings',
        'agentSpendSummary loadAgentSpendSummary',
      ],
      'apps/web/src/actions/catalogue.ts': [
        'getItem getItem',
        'getKit getKit',
        'listItems listItems',
        'listKits listKits',
        'readCatalogueWrite.writesFor requestCoversAllCompanies',
      ],
      'apps/web/src/actions/crm-settings.ts': [
        'callResults effectiveDispositions, listScoreRules, listLeadSources, requestCoversAllCompanies',
        'listDispositions listDispositions, requestCoversAllCompanies',
        'scoreRules listScoreRules, listLeadSources, requestCoversAllCompanies',
      ],
      'apps/web/src/actions/crm.ts': [
        'leadFormOptions listPipelines, listLeadSources',
        'loadAccount360.canArchiveGroupTags requestCoversAllCompanies',
      ],
      // People › Phones and a lost phone's incident: whole companies' grants, over a person's phones.
      'apps/web/src/actions/field.ts': ['listPhonePeople listPhonePeople'],
      'apps/web/src/actions/files.ts': [
        'filesAwaitingChecks.count countFilesAwaitingChecks',
        'listCompanyBranding listCompanyFiles',
      ],
      'apps/web/src/actions/hr.ts': [
        'listHolidays listHolidays',
        'listLeaveTypes listLeaveTypes',
        'listShifts listShifts',
      ],
      'apps/web/src/actions/imports.ts': [
        'getImportReadyFile.kinds listImportKinds',
        'listImportJobs listImportJobs',
        'listImportKinds listImportKinds',
        'readImportTabs readImportTabs',
      ],
      'apps/web/src/actions/org.ts': ['listEntities listEntities'],
      'apps/web/src/actions/pin-codes.ts': ['lookupPin lookupPin'],
      'apps/web/src/actions/pricing.ts': [
        'listPriceChanges listPriceChanges',
        'listPricedItems listPricedItems',
        'listPricedKits listPricedKits',
        'readCoversAllCompanies requestCoversAllCompanies',
        'readPriceLists readPriceLists',
        'readPriceSheet readPriceSheet',
        'readPricesOnLists readPricesOnLists',
      ],
      'apps/web/src/actions/privacy.ts': ['getIncidentPhone getIncidentPhone'],
      'apps/web/src/actions/quotes.ts': ['listTierOptions listPriceTierOptions'],
      'apps/web/src/actions/tally-computers.ts': [
        'tallyComputers listTallyConnectors, connectorHealth, readTallyConnectorHealth, requestCoversAllCompanies',
      ],
      'apps/web/src/actions/tally-releases.ts': ['listTallyReleases listTallyReleases'],
      'apps/web/src/actions/tally.ts': [
        'listHeldTallySnapshots listHeldTallySnapshots',
        'listHeldTallyVouchers listHeldTallyVouchers',
      ],
      'apps/web/src/actions/tax.ts': ['readTaxSettings readTaxSettings'],
      // Settings › Teams: `admin.users.write` alone, over the companies of the request.
      'apps/web/src/actions/teams.ts': ['listTeamOptions listTeamOptions'],
      'apps/web/src/actions/whatsapp-templates.ts': [
        'loadWhatsAppTemplateSettings listWhatsAppTemplateSettings',
      ],
      'apps/web/src/app/(bos)/admin/integrations/tally/versions/page.tsx': [
        'TallyVersionsPage requestCoversAllCompanies',
      ],
      'apps/web/src/app/(bos)/hr/holidays/page.tsx': ['HolidaysPage requestCoversAllCompanies'],
      'apps/web/src/app/(bos)/hr/leave-types/page.tsx': [
        'LeaveTypesPage requestCoversAllCompanies',
      ],
      'apps/web/src/app/(bos)/hr/shifts/page.tsx': ['ShiftsPage requestCoversAllCompanies'],
      'apps/web/src/app/(bos)/procurement/vendors/[id]/page.tsx': [
        'VendorPage.coversGroup requestCoversAllCompanies',
      ],
      'apps/web/src/observability/integration-health.ts': [
        'readIntegrationHealth.aiSpend readAgentSpend',
        'readIntegrationHealth.connectors readTallyConnectorHealth, readUnlinkedTallyConnectors, readVoiceStoppedAt',
        'readIntegrationHealth.jobs readScheduledJobs',
        'readIntegrationHealth.outbox readOutboxHealth',
        'readIntegrationHealth.stored readWebhookHealth',
      ],
    },
  },
  {
    word: 'no team rule',
    reason:
      'Open leads are counted only for whoever reads every lead of the companies; anyone else is given no number, and the screen says so.',
    calls: {
      'apps/web/src/actions/teams.ts': [
        'countOpenLeads countOpenLeads',
        'listTeamPeople listTeamPeople',
        'loadTeams teamsScreen',
      ],
    },
  },
  {
    word: 'no team rule',
    reason:
      'Stock, dispatches, returns, purchases and the orders without prices are read with a grant over whole companies, and their row rules let that grant through.',
    calls: {
      'apps/web/src/actions/buying.ts': [
        'listPurchaseWork listPurchaseWork',
        'listVendorWork listVendorWork',
        'readPurchaseArrivals readPurchaseArrivals',
        'readPurchaseOrderWorth readPurchaseOrderWorth',
        'readPurchaseTabs readPurchaseTabs',
        'readVendorTabs readVendorTabs',
      ],
      'apps/web/src/actions/dispatch.ts': [
        'listDispatches listDispatches',
        'listLapsingDispatches listLapsingDispatches',
        'listOrderDispatches listOrderDispatches',
        'readDispatchSheet readDispatchSheet',
        'resolveDispatchScan resolveDispatchScan',
      ],
      'apps/web/src/actions/inventory-reports.ts': [
        'readInventoryHome readInventoryHome',
        'readMovements readMovements',
        'readPurchaseOrderReport readPurchaseOrderReport',
        'readStockAgeing readStockAgeing',
        'readStockOnHand readStockOnHand',
      ],
      'apps/web/src/actions/inventory.ts': ['listHubs listHubs'],
      'apps/web/src/actions/labels.ts': ['resolveScannedCode resolveScannedCode'],
      'apps/web/src/actions/orders.ts': ['listOrderViewWithoutPrices listOrderViewWithoutPrices'],
      'apps/web/src/actions/procurement.ts': [
        'compareQuotes readQuoteComparison',
        'findVendorsNamed findVendorsNamed',
        'getVendor getVendor',
        'listVendors listVendors',
      ],
      'apps/web/src/actions/purchase-orders.ts': [
        'getPurchaseOrder getPurchaseOrder',
        'getReceiveGoods getReceiveGoods',
        'listGoodsReceipts listGoodsReceipts',
        'listPurchaseOrders listPurchaseOrders',
        'listReorderRules listReorderRules',
      ],
      // A return's customer comes with its dispatch, from `app.dispatch_order_facts()`. The hubs, the
      // vendors and the bins of a claim are the group's rows.
      'apps/web/src/actions/return-work.ts': [
        'listReturnWork listReturnWork',
        'readClaimBins getHub',
        'readClaimLog readClaimLog',
        'readClaimTabs readClaimTabs',
        'readClaimVendors listVendors',
        'readCompanyHubs listHubNames',
        'readReturnTabs readReturnTabs',
        'readReturnWaiters readReturnWaiters',
        'readReturnedItemBins listStockBalances',
      ],
      'apps/web/src/actions/returns.ts': [
        'listSurplusSuggestions listSurplusSuggestions',
        'readReturnSheet readReturnSheet',
        'readReturnSource readReturnSource',
      ],
      'apps/web/src/actions/stock-work.ts': [
        'findDispatches findDispatches',
        'getHub getHub',
        'listCountWork listCountWork',
        'listDispatchWork listDispatchWork',
        'listHubNames listHubNames',
        'listItemVendorRates listItemVendorRates',
        'listItemVendors listItemVendors',
        'listRunningLow listRunningLow',
        'listStockItems listStockItems',
        'readCountDifferences readCountDifferences',
        'readCountTabs readCountTabs',
        'readDispatchTabs readDispatchTabs',
        'readItemValue readItemValue',
        'readPickBins readPickBins',
        'readStockTabs readStockTabs',
      ],
      'apps/web/src/actions/warranty.ts': ['readWarrantyClaimCosts readWarrantyClaimCosts'],
      'apps/web/src/app/(bos)/procurement/orders/[id]/pdf/route.ts': ['GET getPurchaseOrderPdf'],
    },
  },
  {
    word: 'no team rule',
    reason:
      'The people on the staff counted by shift, for `hr.employee.write` alone: a grant that exists only over whole companies and is the same in each one of the person’s, so the count of several is the sum of the count of each, and names nobody.',
    calls: { 'apps/web/src/actions/hr.ts': ['countShiftPeople countShiftPeople'] },
  },
  {
    word: 'no team rule',
    reason:
      'For the roles as seeded: only a grant over whole companies opens them. Each also reads orders, customers, leads or chats by their own row rule, so a role given that grant and only a team’s customers and leads would miss a teammate’s with several companies chosen.',
    calls: {
      'apps/web/src/actions/crm-settings.ts': [
        'listCodedReferralPartners listCodedReferralPartners',
        'listCommissionRules listCommissionRules, requestCoversAllCompanies',
        'listReferralPartners listReferralPartners',
        'pipelineSettings readPipelines',
        'pipelinesToChange readPipelines',
      ],
      'apps/web/src/actions/dealer-credit.ts': [
        'listDealerStandings listDealerStandings',
        'readDealerStanding readDealerStanding',
      ],
      'apps/web/src/actions/dispatch-gates.ts': [
        'readDispatchGates readDispatchGates',
        'readDispatchHolds readDispatchHolds',
        'readOrderDispatchGates readOrderDispatchGates',
      ],
      'apps/web/src/actions/home.ts': ['homeMargins.group homeMarginsGroup'],
      'apps/web/src/actions/inventory-reports.ts': ['readBackorders readBackorders'],
      'apps/web/src/actions/job-costs.ts': ['readJobCostSummary readJobCostSummary'],
      'apps/web/src/actions/lead-sources.ts': ['unownedIngestLeads listUnownedIngestLeads'],
      // The order a delivery or a leftover came from, and a claim's customer and place.
      'apps/web/src/actions/return-work.ts': [
        'listClaimWork listClaimWork',
        'listCustomerProducts.readAs listCustomerProducts',
        'listLeftovers listLeftovers',
        'listReturnSources listReturnSources',
      ],
      'apps/web/src/actions/stock-work.ts': ['readItemOrders readItemOrders'],
      'apps/web/src/actions/voice.ts': ['readVoiceCommands listVoiceCommands'],
      'apps/web/src/actions/warranty.ts': ['getWarrantyClaim getWarrantyClaim'],
      'apps/web/src/observability/integration-health.ts': [
        'readIntegrationHealth.whatsapp readWhatsAppCounts',
      ],
      'packages/domain/src/ai/ask/tools.ts': ['dealerCredit.run.rows listDealerCredit'],
    },
  },
  {
    word: 'no team rule',
    reason:
      'Which records an erasure asks about is answered by `app.privacy_erasure_items()`, for a grant over whole companies. Their words are read by their own row rule, so a role given that grant and only a team’s customers would see a teammate’s record named as one they may not open, never left out, and would miss the names of the other people on the customer.',
    calls: { 'apps/web/src/actions/privacy.ts': ['listPrivacyItems listPrivacyItems'] },
  },
  {
    word: 'no team rule',
    reason:
      'A team here is the people a manager manages, found from who reports to whom and not from the team of the request.',
    calls: {
      'apps/web/src/actions/attendance.ts': [
        'listAttendanceSites listAttendanceSites',
        'listAttendanceToDecide listAttendanceToDecide',
        'listCheckInsToReview listCheckInsToReview',
        'listRegularisations listRegularisations',
        'readAttendanceDayCounts readAttendanceDayCounts',
        'readAttendanceDecision readAttendanceDecision',
        'readMyAttendanceMonth readMyAttendanceMonth',
        'readTeamAttendanceDay readTeamAttendanceDay',
        'readTeamAttendanceMonth readTeamAttendanceMonth',
      ],
      'apps/web/src/actions/hr.ts': [
        'getEmployee getEmployee',
        'getHrChoices getHrChoices',
        'getLeaveScreen getLeaveScreen',
        'getLeaveWithdrawal getLeaveWithdrawal',
        'listEmployees listEmployees',
        'listStaff listStaff',
        'readDaysOff readDaysOff',
        'readLeaveAway readLeaveAway',
        'readLeavePreview readLeavePreview',
        'readLeaveRequest readLeaveRequest',
        'readPersonFigures readPersonFigures',
      ],
    },
  },
  {
    word: 'no team rule',
    reason:
      'Who left, and what still stands in their name, is read only with grants over whole companies.',
    calls: {
      'apps/web/src/actions/hr.ts': [
        'listLeftSignIns listLeftSignIns',
        'listNightClosed listNightClosed',
        'readEmployeeLeaving readEmployeeLeaving',
        'readPersonStanding readPersonStanding',
      ],
    },
  },
  {
    word: 'no team rule',
    reason:
      'The people whose quotes and orders a list may be kept to: a team lead’s by the teams they lead in each company, not by the team of the request.',
    calls: {
      'apps/web/src/actions/orders.ts': ['listSalespeople listSalespeople'],
    },
  },
  {
    word: 'no team rule',
    reason: 'Projects and their papers are read by company or by who works on the project.',
    calls: {
      'apps/web/src/actions/project-board.ts': [
        'loadBoardPeople listProjectBoardPeople',
        'loadContracts listContracts',
        'loadFinishedProjects listFinishedProjects',
        'loadProjectBoard readProjectBoard',
      ],
      'apps/web/src/actions/approvals.ts': [
        'loadApprovalsQueue readApprovalsQueue',
        'loadPaperToCheck readPaperToCheck',
      ],
      'apps/web/src/actions/schedule.ts': ['scheduleCounts scheduleCounts'],
      'apps/web/src/actions/field-jobs.ts': [
        'getArrivalRecord readArrivalRecord',
        'getHandoverSignature readHandoverSignature',
        'getPhotoCaptures readPhotoCaptures',
        'getProjectSurvey readProjectSurvey',
      ],
      'apps/web/src/sync/routes.ts': ['syncPullRoute.outcome syncPull, syncCursorKey'],
    },
  },
  {
    word: 'no team rule',
    reason:
      'Who reads a vault file, a playbook rule, an item or a dealer’s credit is decided by grants over whole companies.',
    calls: {
      'apps/web/src/actions/knowledge.ts': [
        'listFiles listKnowledgeFiles',
        'openKnowledgeFile.file openVaultFile',
        'playKnowledgeRecording.file openVaultFile',
        'readFile.file getKnowledgeFile',
        'readText.text readKnowledgeFileText',
        'searchKnowledge.hits searchKnowledge',
      ],
      'apps/web/src/actions/playbook.ts': [
        'countPlaybook countPlaybook',
        'draftFromVaultFile.source playbookSourcePassages',
        'listPlaybook listPlaybook',
        'listPlaybookSources listPlaybookSources',
        'listRulesFromFile listRulesFromFile',
        'loadPlaybookPeople loadPlaybookPeople',
        'loadPlaybookReview loadPlaybookReview',
        'recheckPlaybookReview loadPlaybookReview',
      ],
      'packages/domain/src/ai/ask/tools.ts': [
        'companyNames.rows listEntities',
        'findItems.run listItems, itemCostsFor',
        'readPlaybook.run.all approvedPlaybook',
        'searchVault.run.hits searchKnowledge',
      ],
    },
  },
  {
    word: 'system',
    reason: 'A worker, a connector or an assistant in the company of its job, which it hands in.',
    calls: {
      'apps/web/src/integrations/tally/routes.ts': ['latestRelease readLatestTallyRelease'],
      'apps/web/src/workers/agent-demotion.ts': ['runAgentDemotion.standing companyStanding'],
      'apps/web/src/workers/company-batches.ts': ['runCompanyBatches.standing companyStanding'],
      'apps/web/src/workers/eway-watch.ts': ['runEwayWatch.standing companyStanding'],
      'apps/web/src/workers/files/handle-file-uploaded.ts': [
        'handleFileUploaded.read getStoredFile',
      ],
      'apps/web/src/workers/files/sweep-retired.ts': [
        'packageLabels.due packageLabelsDue',
        'replacedFiles.due retiredFilesDue',
      ],
      'apps/web/src/workers/files/sweep-unnamed.ts': ['unusedFiles.due unusedFilesDue'],
      'apps/web/src/workers/hr/left-sign-ins.ts': ['runCloseLeftSignIns.standing companyStanding'],
      'apps/web/src/workers/incentive-close.ts': [
        'monthsDueByQuery incentiveMonthsDue',
        'runIncentiveClose.standing companyStanding',
      ],
      'apps/web/src/workers/lead-anonymise.ts': [
        'runLeadAnonymise.batch countStaleLeads',
        'runLeadAnonymise.standing companyStanding',
      ],
      'apps/web/src/workers/messaging/quote-press.ts': [
        'handleQuotePress.facts readInboundFacts',
        'readQuote readMilestoneSubject',
      ],
      'apps/web/src/workers/orchestrator/scan.ts': ['runOrchestratorScan.standing companyStanding'],
      'apps/web/src/workers/payment-reminders.ts': [
        'runPaymentReminders.spec.batch.page readDueReminders',
      ],
      'apps/web/src/workers/pdf/render-job.ts': [
        'dropUnrecorded.file getStoredFile',
        'recorded.file getStoredFile',
      ],
      'apps/web/src/workers/procurement-reorder.ts': ['runReorder.standing companyStanding'],
      'apps/web/src/workers/project-reminders.ts': ['runProjectReminders.standing companyStanding'],
      'apps/web/src/workers/quote-expiry.ts': ['runQuoteExpiry.standing companyStanding'],
      'apps/web/src/workers/reservation-scan.ts': ['runReservationScan.standing companyStanding'],
      'packages/domain/src/ai/runtime.ts': ['runAgentStep.config loadAgentConfig'],
    },
  },
];

const root = fileURLToPath(new URL('../../../../', import.meta.url));

/** Where the calls are read from. */
const FOLDERS = ['apps/web/src', 'packages/domain/src/ai'];

/** The two calls that open a request for a read. */
const READERS = ['executeQuery', 'withRequestContext'];

/** The wrappers that hand a scope on, by the file that has them: a call of one is a call too. */
const WRAPPERS: Record<string, string[]> = {
  'packages/domain/src/ai/ask/tools.ts': ['read', 'reads'],
};

/** The functions a call's own function uses that read nothing. */
const NO_QUERY = ['hasGrant'];

/** `companyRead()` of the server actions' support file, wherever it is imported. */
const COMPANY_READ = 'companyRead';

export interface FoundRead {
  file: string;
  call: string;
  /** The text of the outermost function or constant the call stands in. */
  within: string;
}

function* sources(folder: string): Generator<string> {
  for (const entry of readdirSync(`${root}${folder}`, { withFileTypes: true })) {
    const path = `${folder}/${entry.name}`;
    if (entry.isDirectory()) yield* sources(path);
    else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) yield path;
  }
}

/** The names a file imports, each by the name it has where it comes from. */
function importsOf(source: ts.SourceFile): Map<string, { name: string; from: string }> {
  const names = new Map<string, { name: string; from: string }>();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
      continue;
    }
    const bindings = statement.importClause?.namedBindings;
    if (bindings === undefined || !ts.isNamedImports(bindings)) continue;
    for (const { name, propertyName } of bindings.elements) {
      names.set(name.text, {
        name: (propertyName ?? name).text,
        from: statement.moduleSpecifier.text,
      });
    }
  }
  return names;
}

/** Every value a name is given in the file; null for a parameter or one taken out of a value. */
function valuesOf(source: ts.SourceFile): Map<string, (ts.Expression | null)[]> {
  const values = new Map<string, (ts.Expression | null)[]>();
  const add = (name: string, value: ts.Expression | null) =>
    values.set(name, [...(values.get(name) ?? []), value]);
  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      add(node.name.text, node.initializer ?? null);
    } else if ((ts.isParameter(node) || ts.isBindingElement(node)) && ts.isIdentifier(node.name)) {
      add(node.name.text, null);
    } else if (ts.isBinaryExpression(node) && ts.isIdentifier(node.left)) {
      if (node.operatorToken.kind === ts.SyntaxKind.EqualsToken) add(node.left.text, null);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return values;
}

const bare = (node: ts.Expression): ts.Expression =>
  ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node)
    ? bare(node.expression)
    : node;

/**
 * Whether the scope names one company at most, whatever the caller gives: `entityIds` written out
 * as a list of one or of none, after anything spread into it. A scope kept in a constant, or made
 * by a function of the file that only builds it, is followed to what it is; a choice between two
 * scopes, and one handed in, count as several.
 */
function oneCompany(scope: ts.Expression, values: ReturnType<typeof valuesOf>): boolean {
  const node = bare(scope);
  if (ts.isObjectLiteralExpression(node)) {
    let one = false;
    for (const property of node.properties) {
      if (ts.isSpreadAssignment(property)) one = oneCompany(property.expression, values);
      else if (property.name.getText() === 'entityIds') {
        const ids = ts.isPropertyAssignment(property) ? bare(property.initializer) : undefined;
        one =
          ids !== undefined &&
          ts.isArrayLiteralExpression(ids) &&
          ids.elements.length <= 1 &&
          !ids.elements.some(ts.isSpreadElement);
      }
    }
    return one;
  }
  if (ts.isIdentifier(node)) {
    const given = values.get(node.text) ?? [null];
    return given.every((v) => v !== null && oneCompany(v, values));
  }
  if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
    const made = values.get(node.expression.text) ?? [null];
    return made.every(
      (v) =>
        v !== null && ts.isArrowFunction(v) && !ts.isBlock(v.body) && oneCompany(v.body, values),
    );
  }
  return false;
}

/**
 * The queries a call runs, in the order they stand: the function given, or every one the function
 * given calls. A statement written out in it goes by the first of its operators, and a helper that
 * is no query (a permission asked of the grants) is left out.
 */
function queriesOf(run: ts.Expression | undefined, imports: ReturnType<typeof importsOf>): string {
  if (run === undefined) return '';
  if (ts.isIdentifier(run)) return imports.get(run.text)?.name ?? run.text;
  const found = new Set<string>();
  const operators: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const { name, from } = imports.get(node.expression.text) ?? {
        name: node.expression.text,
        from: '',
      };
      if (from === 'drizzle-orm') operators.push(name);
      else if (!NO_QUERY.includes(name)) found.add(name);
    }
    ts.forEachChild(node, visit);
  };
  visit(run);
  return found.size > 0 ? [...found].join(', ') : (operators[0] ?? '');
}

/**
 * What a wrapper that returns a read is handed: the query the read is called with at once
 * (`reads(ctx, name)(scope, query)`), or the query the read itself is given to.
 */
function handedTo(call: ts.CallExpression, imports: ReturnType<typeof importsOf>): string {
  const parent = call.parent;
  if (!ts.isCallExpression(parent)) return '';
  if (parent.expression === call) return queriesOf(parent.arguments[1], imports);
  return queriesOf(ts.isIdentifier(parent.expression) ? parent.expression : undefined, imports);
}

/** The reads of one file that are not of one company. */
export function severalCompanyReads(file: string, text: string): FoundRead[] {
  const source = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const imports = importsOf(source);
  const values = valuesOf(source);
  const found: FoundRead[] = [];
  const visit = (node: ts.Node, stack: { name: string; node: ts.Node }[]): void => {
    let within = stack;
    if ((ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) && node.name) {
      within = [...stack, { name: node.name.getText(), node }];
    } else if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      within = [...stack, { name: node.name.text, node }];
    } else if (ts.isPropertyAssignment(node)) {
      within = [...stack, { name: node.name.getText(), node }];
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const callee = node.expression.text;
      const real = imports.get(callee);
      const wrapper = WRAPPERS[file]?.includes(callee) === true;
      const reader = READERS.includes(real?.name ?? callee);
      const perCompany =
        real?.name === COMPANY_READ && /(^|\/)support$/.test(real.from.replace(/\.js$/, ''));
      const [, scope, run] = node.arguments;
      const several =
        wrapper || perCompany || (reader && (scope === undefined || !oneCompany(scope, values)));
      if (several) {
        const query = perCompany
          ? COMPANY_READ
          : wrapper && run === undefined
            ? handedTo(node, imports)
            : queriesOf(run, imports);
        found.push({
          file,
          call: `${within.map((w) => w.name).join('.')} ${query}`.trim(),
          within: (within[0]?.node ?? node).getText(),
        });
      }
    }
    ts.forEachChild(node, (child) => {
      visit(child, within);
    });
  };
  visit(source, []);
  return found;
}

/** Every such read of the web app and the assistants, as the source has it now. */
export function scanSeveralCompanyReads(): FoundRead[] {
  return FOLDERS.flatMap((folder) => [...sources(folder)]).flatMap((file) =>
    severalCompanyReads(file, readFileSync(`${root}${file}`, 'utf8')),
  );
}
