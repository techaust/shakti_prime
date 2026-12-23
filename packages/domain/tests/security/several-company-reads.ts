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
 * What it cannot see, so a reviewer must: whether a reason is true, and a wrapper of these calls
 * with a name of its own (give it a line in `WRAPPERS`).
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
  /** `<file>`: each call as `<functions it stands in> <query it runs>`, once per call. */
  calls: Record<string, string[]>;
}

export const SEVERAL_COMPANY_READS: ReadGroup[] = [
  {
    word: 'across',
    reason: 'A list, a count or one record of a team’s rows, read through its `…Across` query.',
    calls: {
      'apps/web/src/actions/agents.ts': ['inboxCount.count companyRead', 'listInbox companyRead'],
      'apps/web/src/actions/ask.ts': ['readAskConversation companyRead'],
      'apps/web/src/actions/calling.ts': [
        'listTeamQueues companyRead',
        'searchCallLeads companyRead',
      ],
      'apps/web/src/actions/crm.ts': [
        'listCustomers companyRead',
        'listLeads read',
        'listMyTasks companyRead',
      ],
      'apps/web/src/actions/duplicates.ts': [
        'listAccountDuplicates companyRead',
        'listDuplicates companyRead',
      ],
      'apps/web/src/actions/files.ts': ['openFile.file companyRead'],
      'apps/web/src/actions/messaging.ts': ['waitingPage companyRead'],
      'apps/web/src/actions/notifications.ts': ['listNotices.page companyRead'],
      'apps/web/src/actions/orders.ts': ['listOrders read'],
      'apps/web/src/actions/quotes.ts': ['listQuotes read'],
      'apps/web/src/actions/search.ts': ['searchPalette.found read'],
      'apps/web/src/ask/route-deps.ts': ['askRouteDeps.labels read'],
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
      'apps/web/src/actions/crm.ts': ['loadAccount360 loadAccount360'],
      'apps/web/src/actions/duplicates.ts': [
        'dismissDuplicate.scope companyRead',
        'mergeCustomers companyRead',
        'previewCustomerMerge.read companyRead',
        'unmergeCustomers companyRead',
      ],
      'apps/web/src/actions/messaging.ts': ['listAccountThreads listAccountThreads'],
      'apps/web/src/screens/messaging/thread-view.ts': ['readThreadView readWhatsAppThread'],
    },
  },
  {
    word: 'narrowed',
    reason:
      'Always one company: the scope or the principal handed in is made for the company of the record, the month or the section.',
    calls: {
      'apps/web/src/actions/home.ts': [
        'homeAgents.agents homeAgents',
        'homeCaller homeCaller',
        'homeCash.companies homeCash',
        'homeCredit homeCredit',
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
        'listIncentiveRules listIncentiveRules',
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
      'Always with a company: every page names it. Without one the screen would be wrong for a team lead, so no page may leave it out.',
    calls: {
      'apps/web/src/actions/crm.ts': [
        'listBoardLeads listBoardLeads',
        'listBoardStageLeads listBoardStageLeads',
      ],
      'apps/web/src/actions/targets.ts': ['teamProgress teamProgress'],
    },
  },
  {
    word: 'own rows',
    reason:
      'The person’s own queue, notices, conversations, sign-ins, expenses and settings, or the file they are uploading.',
    calls: {
      'apps/web/src/actions/ask.ts': ['listAskConversations listAskConversations'],
      'apps/web/src/actions/calling.ts': ['listCallQueue listCallQueue'],
      'apps/web/src/actions/converting.ts': ['loadConvertingBoard loadConvertingBoard'],
      'apps/web/src/actions/expenses.ts': ['getMyExpenses getMyExpenses'],
      'apps/web/src/actions/field.ts': ['listMobileDevices listMobileDevices'],
      'apps/web/src/actions/files.ts': ['fileStatus.file getFile'],
      'apps/web/src/actions/handover.ts': ['ownPresence loadOwnPresence'],
      'apps/web/src/actions/notifications.ts': [
        'noticeCount.count countNotices',
        'notificationSettings loadNotificationSettings',
        'pushBrowser loadPushBrowser',
      ],
      'apps/web/src/actions/profile.ts': ['listSavedViews listSavedViews'],
      'apps/web/src/actions/sign-ins.ts': ['listOwnSignIns listOwnSignIns'],
      'apps/web/src/actions/voice.ts': [
        'readVoiceCommands listVoiceCommands',
        'readVoiceToday voiceToday',
      ],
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
    word: 'no team rule',
    reason:
      'The group’s own rows, or the company’s settings: people, roles, catalogue, prices, tax, holidays, connectors and what Executives set.',
    calls: {
      'apps/web/src/actions/admin.ts': [
        'getRoleGrants getRoleGrants',
        'inviteUser.facts invitationFacts',
        'listAuditLog queryAudit',
        'listAuditPeople listAuditPeople',
        'listRoles listRoles',
        'listUserSessions listUserSessions',
        'listUsers listUsers',
      ],
      'apps/web/src/actions/agents.ts': ['agentSettings loadAgentSettings'],
      'apps/web/src/actions/catalogue.ts': [
        'getItem getItem',
        'getKit getKit',
        'listItems listItems',
        'listKits listKits',
        'readCatalogueWrite.writesFor requestCoversAllCompanies',
      ],
      'apps/web/src/actions/crm-settings.ts': [
        'listCodedReferralPartners listCodedReferralPartners',
        'listCommissionRules listCommissionRules',
        'listDispositions listDispositions',
        'listReferralPartners listReferralPartners',
        'listScoreRules listScoreRules',
        'pipelineSettings listPipelineSettings',
      ],
      'apps/web/src/actions/crm.ts': ['leadFormOptions listPipelines'],
      'apps/web/src/actions/files.ts': [
        'filesAwaitingChecks.count countFilesAwaitingChecks',
        'listCompanyBranding listCompanyFiles',
      ],
      'apps/web/src/actions/hr.ts': [
        'listHolidays listHolidays',
        'listLeaveTypes listLeaveTypes',
        'listShifts listShifts',
      ],
      'apps/web/src/actions/imports.ts': ['listImportJobs listImportJobs'],
      'apps/web/src/actions/lead-sources.ts': ['unownedIngestLeads listUnownedIngestLeads'],
      'apps/web/src/actions/org.ts': ['listEntities listEntities'],
      'apps/web/src/actions/pin-codes.ts': ['lookupPin lookupPin'],
      'apps/web/src/actions/pricing.ts': [
        'countUnpriced countUnpriced',
        'listKitPrices listKitPrices',
        'listPriceChanges listPriceChanges',
        'listPriceLists listPriceLists',
        'listPrices listPrices',
        'readCoversAllCompanies requestCoversAllCompanies',
      ],
      'apps/web/src/actions/quotes.ts': ['listTierOptions listPriceTierOptions'],
      'apps/web/src/actions/tally-releases.ts': ['listTallyReleases listTallyReleases'],
      'apps/web/src/actions/tally.ts': [
        'listHeldTallySnapshots listHeldTallySnapshots',
        'listHeldTallyVouchers listHeldTallyVouchers',
        'listTallyConnectors listTallyConnectors',
      ],
      'apps/web/src/actions/tax.ts': ['readTaxSettings readTaxSettings'],
      'apps/web/src/actions/whatsapp-templates.ts': [
        'loadWhatsAppTemplateSettings listWhatsAppTemplateSettings',
      ],
      'apps/web/src/app/(bos)/hr/holidays/page.tsx': [
        'HolidaysPage.coversGroup requestCoversAllCompanies',
      ],
      'apps/web/src/app/(bos)/hr/leave-types/page.tsx': [
        'LeaveTypesPage.coversGroup requestCoversAllCompanies',
      ],
      'apps/web/src/app/(bos)/hr/shifts/page.tsx': [
        'ShiftsPage.coversGroup requestCoversAllCompanies',
      ],
      'apps/web/src/app/(bos)/imports/new/page.tsx': [
        'NewImportPage.coversAll requestCoversAllCompanies',
      ],
      'apps/web/src/app/(bos)/procurement/vendors/page.tsx': [
        'VendorsPage.coversGroup requestCoversAllCompanies',
      ],
      'apps/web/src/observability/integration-health.ts': [
        'readIntegrationHealth.aiSpend readAgentSpend',
        'readIntegrationHealth.connectors readTallyConnectorHealth',
        'readIntegrationHealth.jobs readScheduledJobs',
        'readIntegrationHealth.outbox readOutboxHealth',
        'readIntegrationHealth.stored readWebhookHealth',
        'readIntegrationHealth.whatsapp readWhatsAppCounts',
      ],
    },
  },
  {
    word: 'no team rule',
    reason:
      'Stock, dispatches, returns and purchases are read with a grant over whole companies, and their row rules let that grant through.',
    calls: {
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
      'apps/web/src/actions/returns.ts': [
        'findDeliveredDispatch findDeliveredDispatch',
        'listReturns listReturns',
        'listSurplus listSurplus',
        'listSurplusSuggestions listSurplusSuggestions',
        'readReturnSheet readReturnSheet',
        'readReturnSource readReturnSource',
      ],
      'apps/web/src/app/(bos)/procurement/orders/[id]/pdf/route.ts': ['GET getPurchaseOrderPdf'],
    },
  },
  {
    word: 'no team rule',
    reason:
      'For the roles as seeded: only a grant over whole companies opens them. Each also reads the order by its own row rule, so a role given that grant and a team’s customers would miss a teammate’s order with several companies chosen.',
    calls: {
      'apps/web/src/actions/dispatch-gates.ts': [
        'readDispatchGates readDispatchGates',
        'readOrderDispatchGates readOrderDispatchGates',
      ],
      'apps/web/src/actions/inventory-reports.ts': ['readBackorders readBackorders'],
    },
  },
  {
    word: 'no team rule',
    reason:
      'A team here is the people a manager manages, found from who reports to whom and not from the team of the request.',
    calls: {
      'apps/web/src/actions/attendance.ts': [
        'listAttendanceSites listAttendanceSites',
        'listCheckInsToReview listCheckInsToReview',
        'listRegularisations listRegularisations',
        'readMyAttendanceMonth readMyAttendanceMonth',
        'readTeamAttendanceDay readTeamAttendanceDay',
        'readTeamAttendanceMonth readTeamAttendanceMonth',
      ],
      'apps/web/src/actions/hr.ts': [
        'getEmployee getEmployee',
        'getHrChoices getHrChoices',
        'getLeaveScreen getLeaveScreen',
        'listEmployees listEmployees',
      ],
    },
  },
  {
    word: 'no team rule',
    reason: 'Projects and their papers are read by company or by who works on the project.',
    calls: {
      'apps/web/src/actions/document-collection.ts': [
        'loadWaitingDocumentCounts waitingDocumentCounts',
      ],
      'apps/web/src/actions/field-jobs.ts': [
        'getArrivalRecord readArrivalRecord',
        'getHandoverSignature readHandoverSignature',
        'getPhotoCaptures readPhotoCaptures',
        'getProjectSurvey readProjectSurvey',
      ],
      'apps/web/src/sync/routes.ts': ['syncPullRoute.outcome syncPull'],
    },
  },
  {
    word: 'no team rule',
    reason:
      'Who reads a vault file, a playbook rule, an item or a dealer’s credit is decided by grants over whole companies.',
    calls: {
      'apps/web/src/actions/knowledge.ts': [
        'listFiles listKnowledgeFiles',
        'readFile.file getKnowledgeFile',
        'searchKnowledge.hits searchKnowledge',
      ],
      'apps/web/src/actions/playbook.ts': [
        'draftFromVaultFile.source playbookSourcePassages',
        'listPlaybook listPlaybook',
        'listPlaybookSources listPlaybookSources',
        'loadPlaybookReview loadPlaybookReview',
        'recheckPlaybookReview loadPlaybookReview',
      ],
      'packages/domain/src/ai/ask/tools.ts': [
        'companyNames.rows listEntities',
        'dealerCredit.run.rows listDealerCredit',
        'findItems.run listItems',
        'readPlaybook.run.all approvedPlaybook',
        'searchVault.run.hits searchKnowledge',
      ],
    },
  },
  {
    word: 'no team rule',
    reason: 'Costs and salaries are read with a grant over whole companies, or not at all.',
    calls: {
      'apps/web/src/actions/home.ts': ['homeMargins.group homeMarginsGroup'],
      'apps/web/src/actions/job-costs.ts': ['readJobCostSummary readJobCostSummary'],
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
      'apps/web/src/workers/pdf/render-job.ts': ['recorded.file getStoredFile'],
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
  'packages/domain/src/ai/ask/tools.ts': ['read'],
};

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
      else if (property.name?.getText() === 'entityIds') {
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

/** The query a call runs: the function given, or the first one the function given calls. */
function queryOf(run: ts.Expression | undefined, imports: ReturnType<typeof importsOf>): string {
  const named = (name: string) => imports.get(name)?.name ?? name;
  if (run === undefined) return '';
  if (ts.isIdentifier(run)) return named(run.text);
  let found = '';
  const visit = (node: ts.Node): void => {
    if (found !== '') return;
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      found = named(node.expression.text);
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(run);
  return found;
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
        const query = perCompany ? COMPANY_READ : queryOf(node.arguments[2] ?? run, imports);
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
