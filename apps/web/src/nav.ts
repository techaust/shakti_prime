import type { PermissionGrant } from '@shakti/contracts';
import {
  AudioLines,
  BookCheck,
  ClipboardCheck,
  Bot,
  Boxes,
  Calculator,
  // J5's Visit schedule and FN3's Payments due by age
  CalendarClock,
  Building2,
  // HR1 people and leave
  CalendarDays,
  ReceiptText,
  CalendarRange,
  Clock,
  IdCard,
  Cable,
  Combine,
  Contact,
  FileCheck,
  // RP1a the report library
  FileChartColumn,
  FileText,
  FileUp,
  Handshake,
  HardHat,
  House,
  Inbox,
  Layers,
  IndianRupee,
  Library,
  HandCoins,
  MessageCircle,
  ListChecks,
  ListTodo,
  // DP1 privacy rights
  LockKeyhole,
  MessageCircleQuestion,
  Landmark,
  MessageSquareText,
  Network,
  Package,
  PhoneCall,
  Palette,
  Percent,
  Plug,
  // FN4 stock valuation reconciliation
  Scale,
  ScrollText,
  Shuffle,
  Store,
  Target,
  ShieldCheck,
  ShoppingCart,
  UserPlus,
  UsersRound,
  Wallet,
  Warehouse,
  Workflow,
  // TC3 reconciliation
  Link2,
  // FN6 job costing
  PiggyBank,
  // HR3 incentives
  SlidersHorizontal,
  // HR2 attendance review
  CalendarCheck,
  // HR4 the monthly sheet for the CA
  FileSpreadsheet,
  MapPin,
  type LucideIcon,
} from 'lucide-react';
import type { Route } from 'next';
import type en from '../messages/en.json';

/** A screen's name in the menu, under `nav.*`. */
export type NavLabelKey = keyof (typeof en)['nav'];

/** The sidebar's sections: daily work, then administration, then the design preview. */
export type NavGroup = 'work' | 'admin' | 'more';

export interface NavItem {
  id: string;
  /** A typed route: `next build` fails when a listed screen has no page. */
  href: Route;
  label: NavLabelKey;
  icon: LucideIcon;
  group: NavGroup;
  /**
   * Every grant the screen needs, each at the narrowest scope that still lets its main query or
   * command run (docs/07-security.md §3.2). Empty: everyone who is signed in.
   */
  requires: readonly PermissionGrant[];
  /**
   * When set, the screen also needs at least one of these grants (a screen two kinds of user
   * open, as the stock counts are for a reader of stock and for a counter). The page checks it
   * with `navAnyOf()`.
   */
  anyOf?: readonly PermissionGrant[];
}

/**
 * The single list of BOS screens (docs/08-design-system.md §5, BLUEPRINT §11.1): the sidebar, the phone menu,
 * the command palette's "Go to" group and the home shortcuts all read it. An item is shown when
 * the principal's own grants allow it, never by role name; the screen and the command behind it
 * check again, so hiding an item is a courtesy, not the guard. It is read on the server: the shell
 * receives only the entries a person may open (`shellNav()`) and draws their icons from one sprite
 * (`menu-icons.ts`), so a new item adds nothing to the JavaScript of every staff page.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { id: 'home', href: '/home', label: 'home', icon: House, group: 'work', requires: [] },
  {
    id: 'inbox',
    href: '/inbox',
    label: 'inbox',
    icon: Inbox,
    group: 'work',
    // listInbox shows the suggestions the caller's inbox scope covers.
    requires: [{ key: 'agents.inbox.act', scope: 'own' }],
  },
  {
    id: 'leads',
    href: '/leads',
    label: 'leads',
    icon: ListTodo,
    group: 'work',
    // listLeads narrows an own-scope reader to their own leads.
    requires: [{ key: 'crm.lead.read', scope: 'own' }],
  },
  {
    id: 'calling',
    href: '/calling',
    label: 'calling',
    icon: PhoneCall,
    group: 'work',
    // The Cold Caller workspace: the caller's queue and calls.log, at the caller's own scope.
    requires: [{ key: 'calls.log', scope: 'own' }],
  },
  {
    id: 'converting',
    href: '/converting',
    label: 'converting',
    icon: Handshake,
    group: 'work',
    // The Lead Converter workspace: the converter's leads (crm.lead.read), the calls and
    // callbacks saved on them (calls.log) and the quotes made from the workspace
    // (sales.quote.create); sizing follows crm.lead.write and is checked by its command.
    requires: [
      { key: 'crm.lead.read', scope: 'own' },
      { key: 'calls.log', scope: 'own' },
      { key: 'sales.quote.create', scope: 'own' },
    ],
  },
  {
    id: 'messages',
    href: '/messages',
    label: 'messages',
    icon: MessageCircle,
    group: 'work',
    // The WhatsApp chats waiting for a reply that the caller may answer (messaging.send, design
    // phase2 §6.1); listWaitingThreads keeps to the chats the caller's scope covers.
    requires: [{ key: 'messaging.send', scope: 'own' }],
  },
  {
    id: 'customers',
    href: '/customers',
    label: 'customers',
    icon: Contact,
    group: 'work',
    // Every staff role that reads leads also reads customers at own scope or wider; listCustomers
    // shows the customers they look after and those of their leads (0057).
    requires: [{ key: 'crm.account.read', scope: 'own' }],
  },
  {
    id: 'duplicates',
    href: '/duplicates',
    label: 'duplicates',
    icon: Combine,
    group: 'work',
    // A team lead and above decide the cards (crm.lead.merge, SECURITY §3.2).
    requires: [{ key: 'crm.lead.merge', scope: 'team' }],
  },
  {
    id: 'quotes',
    href: '/quotes',
    label: 'quotes',
    icon: FileText,
    group: 'work',
    // Quotes are read with their leads (listQuotes), so whoever reads leads opens the list and the
    // quote page; sending, re-quoting and withdrawing follow their own permissions.
    requires: [{ key: 'crm.lead.read', scope: 'own' }],
  },
  {
    id: 'orders',
    href: '/orders',
    label: 'orders',
    icon: ShoppingCart,
    group: 'work',
    // An order of a quote is read with its lead, a dealer's own order with the dealer and, where
    // every customer is read, leads too (listSalesOrders takes either read); confirming, releasing and cancelling follow their own
    // permissions. Every role that reads leads also reads customers at own scope or wider, as does the
    // one that sends the goods, which reads every order of its companies without prices.
    requires: [{ key: 'crm.account.read', scope: 'own' }],
  },
  {
    id: 'dealer-credit',
    href: '/dealer-credit',
    label: 'dealerCredit',
    icon: Wallet,
    group: 'work',
    // Accounts enter dealer terms and outstanding (sales.dealer_terms.set,
    // sales.dealer_outstanding.record) and read the exposure (app.dealer_credit_position()).
    requires: [{ key: 'sales.credit.write', scope: 'entity' }],
  },
  {
    id: 'targets',
    href: '/targets',
    label: 'targets',
    icon: Target,
    group: 'work',
    // A team lead sets the targets of their team, the GM those of the company, the Executive any
    // (sales.target.set); the page reads what the grant's scope reaches.
    requires: [{ key: 'sales.targets.write', scope: 'team' }],
  },
  {
    id: 'converters',
    href: '/converters',
    label: 'converters',
    icon: Shuffle,
    group: 'work',
    // A team lead and above choose who takes qualified leads (crm.lead.assign, SECURITY §3.2).
    requires: [{ key: 'crm.lead.assign', scope: 'team' }],
  },
  {
    id: 'leads-new',
    href: '/leads/new',
    label: 'newLead',
    icon: UserPlus,
    group: 'work',
    // crm.lead.create writes the customer as well as the lead.
    requires: [
      { key: 'crm.lead.write', scope: 'own' },
      { key: 'crm.account.write', scope: 'own' },
    ],
  },
  {
    id: 'leads-walk-in',
    href: '/leads/walk-in',
    label: 'walkIn',
    icon: Store,
    group: 'work',
    // The walk-in form creates the lead through crm.lead.create, like New lead.
    requires: [
      { key: 'crm.lead.write', scope: 'own' },
      { key: 'crm.account.write', scope: 'own' },
    ],
  },
  {
    id: 'knowledge',
    href: '/knowledge',
    label: 'knowledge',
    icon: Library,
    group: 'work',
    // Every staff role searches staff knowledge; the files a reader sees follow their sensitivity,
    // and adding, reading again and archiving need knowledge.vault.write, which the commands check.
    requires: [{ key: 'knowledge.vault.read.staff', scope: 'all' }],
  },
  {
    id: 'knowledge-playbook',
    href: '/knowledge/playbook',
    label: 'knowledgePlaybook',
    icon: BookCheck,
    group: 'work',
    // listPlaybook: drafts and their review are the drafters' (Executive and GM, every company);
    // approving and settling a clash also need knowledge.playbook.approve, which the commands check.
    requires: [{ key: 'knowledge.playbook.draft', scope: 'all' }],
  },
  {
    id: 'ask',
    href: '/ask',
    label: 'ask',
    icon: MessageCircleQuestion,
    group: 'work',
    // Ask the Business: the scope only opens the screen; what an answer reads comes from the
    // person's own grants and row security (docs/03-roadmap-appendix/phase2.md §4).
    requires: [{ key: 'knowledge.ask', scope: 'team' }],
  },
  {
    id: 'voice',
    href: '/voice',
    label: 'voice',
    icon: AudioLines,
    group: 'work',
    // Talk to Shakti (docs/03-roadmap-appendix/phase2.md §7.5): Executives and GMs; a spoken
    // answer reads what the person reads, never a cost or a supplier's rate.
    requires: [{ key: 'voice.use', scope: 'all' }],
  },
  {
    id: 'price-master',
    href: '/price-master',
    label: 'priceMaster',
    icon: IndianRupee,
    group: 'work',
    requires: [{ key: 'pricing.read', scope: 'entity' }],
  },
  {
    id: 'catalogue',
    href: '/catalogue',
    label: 'catalogue',
    icon: Package,
    group: 'work',
    // Items are shared, carry no price and are readable with any context; the screen opens for
    // whoever reads prices, and for whoever keeps the catalogue, whose changes the commands check.
    requires: [],
    anyOf: [
      { key: 'pricing.read', scope: 'entity' },
      { key: 'catalogue.write', scope: 'entity' },
    ],
  },
  // U1: the group's vendors and supplier quotes (docs/03-roadmap-appendix/phase3.md §6.3).
  {
    id: 'procurement',
    href: '/procurement',
    label: 'procurement',
    // The top bar's company switcher already ships this icon, so the menu adds none to the shell
    // every page loads (js-budget, review H1).
    icon: Layers,
    group: 'work',
    // Vendors are read with inventory.stock.read or procurement.po.write; every holder of the
    // second holds the first. Rates need procurement.rate.read, which the comparison asks for.
    requires: [{ key: 'inventory.stock.read', scope: 'own' }],
  },
  // H4: Inventory › Inventory overview, first of the Inventory entries; the stock reports open
  // from it (docs/03-roadmap-appendix/phase3.md §8.2).
  {
    id: 'inventory-home',
    href: '/inventory',
    label: 'inventoryHome',
    // An icon the menu already ships.
    icon: Boxes,
    group: 'work',
    // readInventoryHome and the stock reports read with inventory.stock.read for the company.
    requires: [{ key: 'inventory.stock.read', scope: 'entity' }],
  },
  // D2: Inventory › Dispatch, beside U2's Procurement (docs/03-roadmap-appendix/phase3.md §8.1).
  {
    id: 'inventory-dispatch',
    href: '/inventory/dispatch',
    label: 'inventoryDispatch',
    // An icon the menu already ships, so the shell every page loads grows by no icon.
    icon: Boxes,
    group: 'work',
    // listDispatches reads a company's dispatches with inventory.stock.read or
    // inventory.dispatch.write for the company; every dispatcher reads stock too.
    requires: [{ key: 'inventory.stock.read', scope: 'entity' }],
  },
  // R2: Inventory › Returns and Leftover stock, beside Dispatch (docs/03-roadmap-appendix/phase3.md
  // §9.1). Icons the menu already ships, so the shell every page loads grows by none.
  {
    id: 'inventory-returns',
    href: '/inventory/returns',
    label: 'inventoryReturns',
    icon: Boxes,
    group: 'work',
    // listReturns reads a company's returns with inventory.stock.read for the company.
    requires: [{ key: 'inventory.stock.read', scope: 'entity' }],
  },
  {
    id: 'inventory-surplus',
    href: '/inventory/surplus',
    label: 'inventorySurplus',
    icon: Boxes,
    group: 'work',
    // listSurplus reads a company's leftover stock with inventory.stock.read for the company.
    requires: [{ key: 'inventory.stock.read', scope: 'entity' }],
  },
  // H1 stock ledger: Inventory › Stock, Hubs and bins, Stock valuation.
  {
    id: 'inventory-stock',
    href: '/inventory/stock',
    label: 'inventoryStock',
    icon: Boxes,
    group: 'work',
    // listStockBalances reads a company's balances with inventory.stock.read for the company.
    requires: [{ key: 'inventory.stock.read', scope: 'entity' }],
  },
  {
    id: 'inventory-hubs',
    href: '/inventory/hubs',
    label: 'inventoryHubs',
    icon: Warehouse,
    group: 'work',
    // Hubs and bins are read with inventory.stock.read; changes need it for every company.
    requires: [{ key: 'inventory.stock.read', scope: 'entity' }],
  },
  // H3 stock counts: Inventory › Stock counts.
  {
    id: 'inventory-counts',
    href: '/inventory/counts',
    label: 'inventoryCounts',
    icon: Warehouse,
    group: 'work',
    // listStockCounts reads a company's counts with inventory.stock.read or
    // inventory.count.record for the company, so a counter who does not read stock opens it too;
    // counting needs inventory.count.record and the review inventory.stock.adjust, which their
    // screens ask for.
    requires: [],
    anyOf: [
      { key: 'inventory.stock.read', scope: 'entity' },
      { key: 'inventory.count.record', scope: 'entity' },
    ],
  },
  // J1 projects: the company's projects, or an engineer's and a Lead Converter's own.
  {
    id: 'projects',
    href: '/projects',
    label: 'projects',
    icon: HardHat,
    group: 'work',
    requires: [{ key: 'projects.read', scope: 'own' }],
  },
  // J5 scheduling board: the company's schedulers book, move and confirm visits.
  {
    id: 'projects-schedule',
    href: '/projects/schedule',
    label: 'projectsSchedule',
    icon: CalendarClock,
    group: 'work',
    requires: [{ key: 'projects.schedule.write', scope: 'entity' }],
  },
  // J7: the documents customers sent on WhatsApp that wait for a person, for whoever writes
  // projects.
  {
    id: 'projects-documents',
    href: '/projects/documents',
    label: 'projectsDocuments',
    icon: FileCheck,
    group: 'work',
    requires: [{ key: 'projects.write', scope: 'own' }],
  },
  // J4 PM Surya Ghar: the approvals waiting, for those who send and decide them.
  {
    id: 'projects-subsidy',
    href: '/projects/subsidy',
    label: 'projectsSubsidy',
    icon: FileCheck,
    group: 'work',
    requires: [{ key: 'projects.gate.approve', scope: 'entity' }],
  },
  // J11: the PM Surya Ghar installations' maintenance contracts by state, renewed when due.
  {
    id: 'projects-cmc',
    href: '/projects/cmc',
    label: 'projectsCmc',
    icon: FileCheck,
    group: 'work',
    requires: [{ key: 'projects.read', scope: 'entity' }],
  },
  {
    id: 'inventory-valuation',
    href: '/inventory/valuation',
    label: 'inventoryValuation',
    icon: Calculator,
    group: 'work',
    requires: [
      { key: 'inventory.stock.read', scope: 'entity' },
      { key: 'finance.cost.read', scope: 'entity' },
    ],
  },
  // FN3 collections (docs/03-roadmap-appendix/phase5.md §7.2): a company's payments due by age;
  // readAgeing reads under finance.read, a caller's own orders at the narrowest.
  {
    id: 'finance-ageing',
    href: '/finance/ageing',
    label: 'financeAgeing',
    icon: CalendarClock,
    group: 'work',
    requires: [{ key: 'finance.read', scope: 'own' }],
  },
  // FN6: Finance › Job costs (docs/03-roadmap-appendix/phase5.md §8.2): each job's cost, budget,
  // revenue and margin, read with finance.cost.read and finance.read for the company.
  {
    id: 'finance-job-costs',
    href: '/finance/job-costs',
    label: 'financeJobCosts',
    icon: PiggyBank,
    group: 'work',
    requires: [
      { key: 'finance.cost.read', scope: 'entity' },
      { key: 'finance.read', scope: 'entity' },
    ],
  },
  // RP1a the report library (docs/03-roadmap-appendix/phase6.md §5): each report also checks its
  // own data grant, and the library lists only the reports the viewer reads.
  {
    id: 'reports',
    href: '/reports',
    label: 'reports',
    icon: FileChartColumn,
    group: 'work',
    requires: [{ key: 'reports.read', scope: 'team' }],
  },
  // FN5: Finance › Expense claims (docs/03-roadmap-appendix/phase5.md §8.1): the claims a person
  // decides (finance.expense.approve, a team lead's people at the narrowest) or verifies, and the
  // monthly payments (finance.payment.write); listExpenseClaims reads under the claims' policies.
  {
    id: 'finance-expenses',
    href: '/finance/expenses',
    label: 'financeExpenses',
    icon: ReceiptText,
    group: 'work',
    requires: [],
    anyOf: [
      { key: 'finance.expense.approve', scope: 'team' },
      { key: 'finance.expense.verify', scope: 'entity' },
      { key: 'finance.payment.write', scope: 'entity' },
    ],
  },
  // R3: Inventory › Warranty claims (docs/03-roadmap-appendix/phase3.md §7.5).
  {
    id: 'inventory-warranty',
    href: '/inventory/warranty',
    label: 'inventoryWarranty',
    icon: ShieldCheck,
    group: 'work',
    // listWarrantyClaims reads a company's claims with inventory.stock.read for the company (or
    // inventory.warranty.write, which every holder of the first that raises claims also holds).
    requires: [{ key: 'inventory.stock.read', scope: 'entity' }],
  },
  // HR1 people and leave (docs/03-roadmap-appendix/phase5.md §5): HR › People and Leave.
  {
    id: 'hr-people',
    href: '/hr/people',
    label: 'hrPeople',
    icon: IdCard,
    group: 'work',
    // listEmployees: HR and the Executive read everyone, the GM their company, a team lead the
    // people they manage; every holder of hr.leave.approve holds it at team scope or wider.
    requires: [{ key: 'hr.leave.approve', scope: 'team' }],
  },
  {
    id: 'hr-leave',
    href: '/hr/leave',
    label: 'hrLeave',
    icon: CalendarDays,
    group: 'work',
    // Every staff role asks for its own leave; approvers decide theirs on the same screen.
    requires: [{ key: 'hr.leave.request', scope: 'own' }],
  },
  // HR2 attendance review (docs/03-roadmap-appendix/phase5.md §7.4): My attendance for every staff
  // role (its own days), Team attendance for the holders of hr.attendance.read (a team or a
  // company).
  {
    id: 'hr-attendance',
    href: '/hr/attendance',
    label: 'hrAttendance',
    icon: CalendarCheck,
    group: 'work',
    requires: [{ key: 'hr.attendance.record', scope: 'own' }],
  },
  {
    id: 'hr-attendance-team',
    href: '/hr/attendance/team',
    label: 'hrAttendanceTeam',
    icon: ClipboardCheck,
    group: 'work',
    requires: [{ key: 'hr.attendance.read', scope: 'team' }],
  },
  // HR3 incentives (docs/03-roadmap-appendix/phase5.md §8.3): a person's own statement, and for
  // HR and the Executive everyone's (the ledger's policies decide the rows); the rules with
  // hr.incentive.manage.
  {
    id: 'hr-incentives',
    href: '/hr/incentives',
    label: 'hrIncentives',
    icon: HandCoins,
    group: 'work',
    requires: [],
    anyOf: [
      { key: 'hr.incentive.read', scope: 'own' },
      { key: 'hr.incentive.manage', scope: 'all' },
    ],
  },
  {
    id: 'hr-incentive-rules',
    href: '/hr/incentive-rules',
    label: 'hrIncentiveRules',
    icon: SlidersHorizontal,
    group: 'work',
    requires: [{ key: 'hr.incentive.manage', scope: 'all' }],
  },
  // HR4 the monthly sheet for the CA (docs/03-roadmap-appendix/phase5.md §9.1): made, read and
  // downloaded with hr.export for the company (the Executive, Accounts and the HR Admin).
  {
    id: 'hr-salary-sheets',
    href: '/hr/salary-sheets',
    label: 'hrSalarySheets',
    icon: FileSpreadsheet,
    group: 'work',
    requires: [{ key: 'hr.export', scope: 'all' }],
  },
  // F4: a person's own expense claims (docs/03-roadmap-appendix/phase4.md §8.5); every staff role
  // claims its own expenses.
  {
    id: 'my-expenses',
    href: '/expenses',
    label: 'myExpenses',
    icon: ReceiptText,
    group: 'work',
    requires: [{ key: 'finance.expense.submit', scope: 'own' }],
  },
  {
    id: 'imports',
    href: '/imports',
    label: 'imports',
    icon: FileUp,
    group: 'work',
    requires: [{ key: 'imports.write', scope: 'entity' }],
  },
  {
    id: 'admin-users',
    href: '/admin/users',
    label: 'adminUsers',
    icon: UsersRound,
    group: 'admin',
    requires: [{ key: 'admin.users.write', scope: 'all' }],
  },
  {
    id: 'admin-teams',
    href: '/admin/teams',
    label: 'adminTeams',
    icon: Network,
    group: 'admin',
    requires: [{ key: 'admin.users.write', scope: 'all' }],
  },
  {
    id: 'admin-roles',
    href: '/admin/roles',
    label: 'adminRoles',
    icon: ShieldCheck,
    group: 'admin',
    requires: [{ key: 'admin.roles.write', scope: 'all' }],
  },
  {
    id: 'admin-activity',
    href: '/admin/activity',
    label: 'adminActivity',
    icon: ScrollText,
    group: 'admin',
    requires: [{ key: 'audit.read', scope: 'entity' }],
  },
  {
    id: 'admin-integrations',
    href: '/admin/integrations',
    label: 'adminIntegrations',
    icon: Cable,
    group: 'admin',
    // app.outbox_health() and platform.probe.run
    requires: [{ key: 'admin.integrations.write', scope: 'all' }],
  },
  {
    id: 'admin-agents',
    href: '/admin/agents',
    label: 'adminAgents',
    icon: Bot,
    group: 'admin',
    // The kill switches, which Executives and GMs hold; autonomy and caps also need
    // agents.autonomy.write, which only Executives hold, and the screen shows them read-only else.
    requires: [{ key: 'agents.killswitch', scope: 'all' }],
  },
  {
    id: 'settings-companies',
    href: '/settings/companies',
    label: 'settingsCompanies',
    icon: Building2,
    group: 'admin',
    // org.entity.update
    requires: [{ key: 'admin.entities.write', scope: 'all' }],
  },
  {
    id: 'settings-pipelines',
    href: '/settings/pipelines',
    label: 'settingsPipelines',
    icon: Workflow,
    group: 'admin',
    // crm.pipeline.update, crm.stage.*, crm.disposition.set and crm.score_rule.set
    requires: [{ key: 'crm.config.write', scope: 'all' }],
  },
  {
    id: 'settings-lead-sources',
    href: '/settings/lead-sources',
    label: 'settingsLeadSources',
    icon: Plug,
    group: 'admin',
    // crm.source.set, crm.source.archive and the website keys (design phase2 §6.2)
    requires: [{ key: 'crm.sources.write', scope: 'all' }],
  },
  {
    id: 'settings-tax',
    href: '/settings/tax',
    label: 'settingsTax',
    icon: Percent,
    group: 'admin',
    // tax.rate.set and tax.composite.set; a change also needs a request for every company.
    requires: [{ key: 'tax.rates.write', scope: 'entity' }],
  },
  // HR1: HR's settings, written with hr.employee.write for every company.
  {
    id: 'hr-shifts',
    href: '/hr/shifts',
    label: 'hrShifts',
    icon: Clock,
    group: 'admin',
    requires: [{ key: 'hr.employee.write', scope: 'all' }],
  },
  {
    id: 'hr-holidays',
    href: '/hr/holidays',
    label: 'hrHolidays',
    icon: CalendarRange,
    group: 'admin',
    requires: [{ key: 'hr.employee.write', scope: 'all' }],
  },
  {
    id: 'hr-leave-types',
    href: '/hr/leave-types',
    label: 'hrLeaveTypes',
    icon: ListChecks,
    group: 'admin',
    requires: [{ key: 'hr.employee.write', scope: 'all' }],
  },
  // HR2: the offices and hubs people check in at (F4's hr.attendance.site.set).
  {
    id: 'hr-offices',
    href: '/hr/offices',
    label: 'hrOffices',
    icon: MapPin,
    group: 'admin',
    requires: [{ key: 'hr.employee.write', scope: 'all' }],
  },
  {
    id: 'settings-whatsapp-templates',
    href: '/settings/whatsapp-templates',
    label: 'settingsWhatsAppTemplates',
    icon: MessageSquareText,
    group: 'admin',
    // messaging.milestone.set (docs/03-roadmap-appendix/phase2.md §7.1)
    requires: [{ key: 'messaging.templates.write', scope: 'all' }],
  },
  // J3: documents.requirement.set (docs/03-roadmap-appendix/phase4.md §6.3), an Executive's.
  {
    id: 'settings-document-requirements',
    href: '/settings/document-requirements',
    label: 'settingsDocumentRequirements',
    icon: FileCheck,
    group: 'admin',
    requires: [{ key: 'documents.write', scope: 'all' }],
  },
  // TC2 Tally ingest (docs/03-roadmap-appendix/phase5.md §6.3): the connectors, an Executive's;
  // the daily checks held for a person, Accounts'.
  {
    id: 'admin-tally',
    href: '/admin/integrations/tally',
    label: 'adminTally',
    icon: BookCheck,
    group: 'admin',
    // tally.connector.register, .map, .unmap, .rotate, .retire_key and .revoke
    requires: [{ key: 'admin.integrations.write', scope: 'all' }],
  },
  {
    id: 'tally-checks',
    href: '/tally-checks',
    label: 'tallyChecks',
    icon: BookCheck,
    group: 'work',
    // tally.snapshot.confirm
    requires: [{ key: 'finance.recon.write', scope: 'entity' }],
  },
  // TC3: the Tally records waiting for Accounts (finance.recon.link and .unlink).
  {
    id: 'reconciliation',
    href: '/finance/reconciliation',
    label: 'reconciliation',
    icon: Link2,
    group: 'work',
    requires: [{ key: 'finance.recon.write', scope: 'entity' }],
  },
  // FN4 stock valuation reconciliation (docs/03-roadmap-appendix/phase5.md §7.3): the month-end
  // stock check, Accounts'. Its values are read with finance.cost.read and recorded with
  // finance.recon.write (finance.stock_valuation.record and .revise).
  {
    id: 'stock-valuation-checks',
    href: '/finance/stock-valuation',
    label: 'stockValuationChecks',
    icon: Scale,
    group: 'work',
    requires: [
      { key: 'finance.recon.write', scope: 'entity' },
      { key: 'finance.cost.read', scope: 'entity' },
    ],
  },
  // J1: the steps new projects follow, published by the Executive (projects.template.publish).
  {
    id: 'settings-project-steps',
    href: '/settings/project-steps',
    label: 'settingsProjectSteps',
    icon: ListChecks,
    group: 'admin',
    requires: [{ key: 'projects.write', scope: 'all' }],
  },
  // J6: the quality checklist of each step, published by the Executive (projects.checklist.publish).
  {
    id: 'settings-checklists',
    href: '/settings/checklists',
    label: 'settingsChecklists',
    icon: ClipboardCheck,
    group: 'admin',
    requires: [{ key: 'projects.write', scope: 'all' }],
  },
  // FN1: each company's payment terms per kind of order (finance.terms.publish).
  {
    id: 'settings-payment-terms',
    href: '/settings/payment-terms',
    label: 'settingsPaymentTerms',
    icon: HandCoins,
    group: 'admin',
    requires: [{ key: 'finance.payment.write', scope: 'all' }],
  },
  // J2 customer loans: each company's lenders (crm.lender.create and .update).
  {
    id: 'settings-lenders',
    href: '/settings/lenders',
    label: 'settingsLenders',
    icon: Landmark,
    group: 'admin',
    requires: [{ key: 'admin.entities.write', scope: 'all' }],
  },
  // DP1 privacy rights: a person's privacy cases, the incidents and the grievance contact, read
  // with privacy.read and written with privacy.write, the Executive's alone.
  {
    id: 'admin-privacy',
    href: '/admin/privacy',
    label: 'adminPrivacy',
    icon: LockKeyhole,
    group: 'admin',
    requires: [{ key: 'privacy.read', scope: 'entity' }],
  },
  { id: 'design', href: '/design', label: 'design', icon: Palette, group: 'more', requires: [] },
];

/**
 * The grants a menu screen's page checks through `screenAccess()`, read from the same list as the
 * menu, so the page guard and the menu cannot drift apart (a page test checks every item's page
 * asks for its own id).
 */
export function navRequires(id: string): readonly PermissionGrant[] {
  const item = NAV_ITEMS.find((i) => i.id === id);
  if (item === undefined) throw new Error(`no menu item ${id}`);
  return item.requires;
}

/** The grants of which a menu screen needs at least one (`NavItem.anyOf`); empty when none. */
export function navAnyOf(id: string): readonly PermissionGrant[] {
  const item = NAV_ITEMS.find((i) => i.id === id);
  if (item === undefined) throw new Error(`no menu item ${id}`);
  return item.anyOf ?? [];
}
