import type en from '../../messages/en.json';

/** A top-level group of the message catalogue. */
export type Namespace = keyof typeof en;

/** A group, or one part of it (`auth.changePassword`) where a screen uses no other. */
type GroupOrPart =
  Namespace | { [N in Namespace]: `${N}.${keyof (typeof en)[N] & string}` }[Namespace];

/**
 * The message groups the browser gets, by where the page is (AUDIT L12, WEB-1): only what the
 * client components of that part of the app translate, and each group once. A provider adds its
 * groups to the ones above it (`ClientMessages`): the root layout's go to every page, a route
 * group's to its pages, and a `(bos)` screen's own to that screen alone. A group most of which a
 * screen never shows is named by its part. Everything else (mail,
 * print, the home page's server text, role names) stays on the server.
 * `client-namespaces.test.ts` follows each scope's imports and checks this list against them.
 */
export const CLIENT_SCOPES = {
  /** The root error screen. */
  root: ['app', 'errorPage'],
  /** Sign-in, passwords and the code screen; their errors are cut to `PUBLIC_ERROR_KEYS`. */
  public: ['auth', 'errors', 'fields'],
  /** The app shell: the menu, the top bar, the search palette and the notification centre. */
  // HP1: Help in the top bar, its panel and feedback form.
  bos: ['errors', 'help', 'nav', 'notifications', 'shell', 'theme'],
  '/admin': [
    'activity',
    'adminRoles',
    'agents',
    'catalogue',
    'common',
    'customers',
    // J3: the Activity log names a customer document's kind, requirement and step.
    'documents',
    'duplicates',
    'files',
    // The count of what is not saved, in the header of a form.
    'formPage',
    'imports',
    'integrations',
    'knowledge',
    'leadBoard',
    'leads',
    // Who left and can still sign in, above the team.
    'leaving',
    // J2: a loan's status and what its dispatch waits for, in the Activity log's details.
    'loans',
    'messaging',
    'orders',
    'pipelineSettings',
    'playbook',
    'priceMaster',
    // DP1 privacy rights
    'privacy',
    'qualification',
    'quotes',
    'roles',
    // What the pages of a setting share: a read that failed, their tabs.
    'settingsParts',
    'signal',
    'sizing',
    // What runs by itself: connections, Tally and the assistants.
    'systems',
    'tallyConnectors',
    // TC4: the connector versions on Admin › Integrations › Tally.
    'tallyReleases',
    'targets',
    'teams',
    // The question before a role's changes are left unsaved.
    'unsaved',
    'users',
  ],
  '/ask': ['ask', 'knowledgePages'],
  // The question before drafted rules nobody kept are left.
  '/voice': ['ask', 'common', 'playbook', 'unsaved', 'voice'],
  // Calling: the lead's band and questions, its calls and what the assistant suggests.
  '/calling': [
    'agents',
    'calling',
    'common',
    'customers.timeline',
    'leadBoard',
    'leadPage',
    'leads.language',
    'pipelineSettings.stageField',
    'qualification',
    'quotes.state',
    'signal',
    'unsaved',
  ],
  '/catalogue': ['catalogue', 'common', 'formPage', 'salesLists', 'unsaved'],
  // U1 vendors and supplier quotes.
  '/procurement': ['common', 'files', 'formPage', 'listWait', 'procurement', 'scan', 'unsaved'],
  // H1 stock ledger
  // D2 dispatch: the sheet's dialogs, the arrival photo's uploader and the picking screen's scan.
  // R3: the warranty claims' screens, and Raise a claim on a serial's page.
  // F3: the sheet shows a photo's place and time when the arrival was recorded in the app.
  '/inventory': [
    'catalogue',
    'common',
    'dispatch',
    'fieldPhotos',
    'files',
    'formPage',
    'holds',
    'inventory',
    // R2: the return and leftover stock screens, and leftover stock on the dispatch screens.
    'returns',
    'scan',
    'unsaved',
    'warranty',
  ],
  // HR1 people and leave
  // HR3: the incentive statements and rules.
  // What HR is asked before a person is marked as left, and when they are put back.
  // The questions on leave are asked by Money's hook, which holds the words for what changed
  // meanwhile.
  // The settings' forms: what is not saved yet, and the question before it is left.
  '/hr': [
    'common',
    'formPage',
    'hr',
    'incentives',
    'leaveToDecide',
    'leaving',
    'moneyChanged',
    'pictureViewer',
    'teamAttendance',
    'unsaved',
  ],
  // My work: a person's own days, leave and claims. A claim's spends are shown as Money shows them
  // (`finance.expenses`, the one part of the group its layout keeps).
  '/my-work': [
    'common',
    'expenses',
    'files',
    'finance',
    'formPage',
    'moneyChanged',
    'myWork',
    'pictureViewer',
    'unsaved',
  ],
  // F4: My expenses, with the receipt uploader's words and the question before a claim is left unsaved.
  '/converters': ['common', 'converters', 'unsaved', 'users'],
  '/converting': [
    'agents',
    'calling',
    'common',
    'converting',
    'customers.timeline',
    'formPage',
    'holds',
    'leadBoard',
    'leadPage',
    'leads.language',
    'messaging',
    'paperGaps',
    'qualification',
    'quotes',
    'salesBuilder',
    'signal',
    'sizing',
    'unsaved',
  ],
  // The list with its views; a customer's page adds its own.
  '/customers': [
    'calling.near',
    'calling.nearDay',
    'common',
    'customerWork',
    'customersList',
    'leadWaits',
    'leads',
    'leadsList',
    'pairs',
    'signal',
  ],
  '/customers/[accountId]': [
    'customerPage',
    'customers',
    'documents',
    'duplicates',
    'files',
    // What is wrong with a person's number, in the words of the New lead form.
    'leadNew.problem',
    // J2: the loans under Quotes and orders.
    'loans',
    'messaging',
    'pinLookup',
    // Papers: what a project still needs, and the question before the customer is asked for it.
    'projects.ask',
    'projects.lost',
    'projects.papers',
    // The price list of a customer (PRICE-1).
    'quotes.tier',
    'sizing',
    'unsaved',
    // R3: Start a warranty claim.
    'warranty.begin',
  ],
  '/dealer-credit': ['common', 'dealerCredit', 'salesLists', 'unsaved'],
  // FN3: the ageing view; TC3: the reconciliation review queue; FN4: the month-end stock check.
  // FN5: the expense claims, their payments and the months' names.
  // The month's stock form counts what is not saved and asks before it is left; a claim's receipts
  // open larger.
  // One page, which leads on to My work.
  '/expenses': [],
  '/finance': [
    'collections',
    'common',
    // A credit note that is not to come, and money to give back: their dialogs.
    'creditNotes.never',
    'finance',
    'formPage',
    'moneyBack.settle',
    'moneyBack.takeBack',
    'moneyBack.use',
    'moneyChanged',
    'pictureViewer',
    'stockValuation',
    'unsaved',
  ],
  '/design': ['common', 'design', 'formPage', 'leadBoard', 'unsaved'],
  '/duplicates': ['common', 'pairs', 'signal'],
  // Who left and can still sign in, for the Executives; whose sign-in the night closed.
  '/home': ['common', 'leaving'],
  '/imports': ['common', 'files', 'formPage', 'imports', 'leads', 'listWait', 'unsaved'],
  // AG1: a suggested quote's panel shows its lines, sizing and availability as the quote screens do;
  // AG2: a suggested document request names the documents it asks for.
  '/inbox': [
    'activity',
    'agentInbox',
    'agents',
    'common',
    'customers',
    'documents',
    'holds',
    'qualification',
    'quotes',
    // The question before words typed and not sent are left.
    'unsaved',
  ],
  '/knowledge': ['common', 'files', 'knowledge', 'playbook', 'unsaved'],
  // The list's words, which its full page of leads leaves little room beside (js-budget.json); the
  // board and the two forms add their own.
  '/leads': [
    'calling.near',
    'calling.nearDay',
    'calling.wants',
    'common',
    'leadBoard',
    'leadPage.size',
    'leadWaits',
    'leads',
    'leadsList',
    'signal',
  ],
  '/leads/board': ['qualification', 'unsaved'],
  // A lead's own page: its calls, its size and quote, and its chats.
  '/leads/[entityId]/[opportunityId]': [
    'agents',
    'calling',
    'converting',
    'customers.timeline',
    'formPage',
    'holds',
    'leadPage',
    'messaging',
    'paperGaps',
    'qualification',
    'quotes',
    'sizing',
    'salesBuilder',
    'unsaved',
  ],
  '/leads/new': ['leadNew', 'pinLookup', 'unsaved'],
  '/leads/walk-in': ['leadNew', 'pinLookup', 'unsaved'],
  '/messages': ['calling.near', 'calling.nearDay', 'common', 'messaging', 'signal', 'unsaved'],
  '/orders': [
    'common',
    // Money to give back and goods that were credited, on the order's Payments.
    'creditNotes.never',
    'dispatch',
    'finance',
    'formPage',
    'holds',
    'loans',
    'moneyBack.settle',
    'moneyBack.takeBack',
    'moneyBack.use',
    'moneyChanged',
    'orders',
    'paperGaps',
    'projects',
    'quotes',
    'salesBuilder',
    'salesLists',
    'unsaved',
  ],
  '/price-master': ['catalogue', 'common', 'formPage', 'priceMaster', 'salesLists', 'unsaved'],
  // J1 projects
  // J6: the Checks tab's photo uploader; J5: the visit schedule's words beside the project
  // screens'. J4: a rooftop's steps and approvals, with the papers they ask for. J7: the Papers tab
  // and the papers waiting for a person. F3: a photo's place and time. J10: an approval's packs for the electricity company.
  '/projects': [
    'approvals',
    'common',
    'discomPacks',
    'documents',
    'fieldPhotos',
    'files',
    // The project's own forms: how much is not saved, and the question before it is lost.
    'formPage',
    'paperGaps',
    'pictureViewer',
    'projects',
    'schedule',
    'subsidy',
    'unsaved',
  ],
  '/quotes': [
    'common',
    'files',
    'formPage',
    'holds',
    'orders',
    'paperGaps',
    'quotes',
    'salesBuilder',
    'salesLists',
    'unsaved',
  ],
  // RP1a the report library: a loan's state, a project step, and (J4) a subsidy stage and gate by
  // their own names.
  '/reports': ['loans', 'projects', 'reports', 'subsidy'],
  '/settings': [
    'activity',
    // The profile page's change of password.
    'auth.changePassword',
    // J6: Settings › Checklists.
    'checklists',
    'common',
    'companies',
    // J3: Settings › Papers to collect.
    'documents',
    'fields',
    'files',
    'finance',
    // The header of a page that is one form, and what these settings' own parts say.
    'formPage',
    'leadSources',
    // A company's list being read, or not read, and the question before unsaved changes are left.
    'loans',
    'pipelineSettings',
    'profile',
    'projectSteps',
    // What the pages of a setting share: a read that failed, their tabs.
    'settingsParts',
    'settingsWork',
    'taxSettings',
    'unsaved',
    'whatsappTemplates',
  ],
  // No other page has the words of these settings (`PANEL_FRAME_WORDS`).
  '/settings/notifications': ['notifications.settings', 'notifications.types'],
  // The question before targets typed and not saved are left.
  '/targets': ['common', 'formPage', 'targets', 'unsaved'],
  // TC2 Tally checks.
  '/tally-checks': ['common', 'moneyChanged', 'tallyChecks'],
} as const satisfies Record<string, readonly GroupOrPart[]>;

export type ClientScope = keyof typeof CLIENT_SCOPES;

/**
 * Of the words of Help and of the notices, the ones every page has: those of the button in the top
 * bar, and what the panel says until its answer has come, or has failed to. The answer brings the
 * rest (`panelWords()`).
 */
export const PANEL_FRAME_WORDS = {
  help: [
    'open',
    'close',
    'loading',
    'panelIntro',
    'panelKey',
    'panelOwnKey',
    'readFailed',
    'titleFor',
  ],
  notifications: [
    'allRead',
    'bell',
    'bellMore',
    'bellMoreLabel',
    'bellUnread',
    'close',
    'loading',
    'markAllRead',
    'panelIntro',
    'panelTitle',
    'readFailed',
  ],
} as const satisfies Partial<Record<Namespace, readonly string[]>>;

export type PanelWithWords = keyof typeof PANEL_FRAME_WORDS;
