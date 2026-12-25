import type { PermissionGrant } from '@shakti/contracts';
import {
  AddIcon,
  AskIcon,
  AttendanceIcon,
  CallingIcon,
  ConvertingIcon,
  CustomersIcon,
  DealerCreditIcon,
  DispatchIcon,
  ExpensesIcon,
  HomeIcon,
  InboxIcon,
  IncentivesIcon,
  JobCostsIcon,
  KnowledgeIcon,
  LeadsIcon,
  LeaveIcon,
  MessagesIcon,
  MoneyIcon,
  OrdersIcon,
  PapersIcon,
  PeopleIcon,
  PlaybookIcon,
  PricesIcon,
  ProjectsIcon,
  PurchasingIcon,
  QuotesIcon,
  ReportsIcon,
  ReturnsIcon,
  SalarySheetsIcon,
  SettingsIcon,
  StockCountsIcon,
  StockIcon,
  TalkIcon,
  TallyIcon,
  TargetsIcon,
  VisitScheduleIcon,
  WarrantyIcon,
} from '@shakti/ui/icons';
import type { LucideIcon } from 'lucide-react';
import type { Route } from 'next';
import type en from '../messages/en.json';

/** A screen's name in the menu, under `nav.*`. */
export type NavLabelKey = keyof (typeof en)['nav'];

export interface NavItem {
  id: string;
  /** A typed route: `next build` fails when a listed screen has no page. */
  href: Route;
  label: NavLabelKey;
  /** Its menu entry's icon (`menu.ts`), so that a drawing means one thing. */
  icon: LucideIcon;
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
  { id: 'home', href: '/home', label: 'home', icon: HomeIcon, requires: [] },
  {
    id: 'inbox',
    href: '/inbox',
    label: 'inbox',
    icon: InboxIcon,
    // listInbox shows the suggestions the caller's inbox scope covers.
    requires: [{ key: 'agents.inbox.act', scope: 'own' }],
  },
  {
    id: 'leads',
    href: '/leads',
    label: 'leads',
    icon: LeadsIcon,
    // listLeads narrows an own-scope reader to their own leads.
    requires: [{ key: 'crm.lead.read', scope: 'own' }],
  },
  {
    id: 'calling',
    href: '/calling',
    label: 'calling',
    icon: CallingIcon,
    // The Cold Caller workspace: the caller's queue and calls.log, at the caller's own scope.
    requires: [{ key: 'calls.log', scope: 'own' }],
  },
  {
    id: 'converting',
    href: '/converting',
    label: 'converting',
    icon: ConvertingIcon,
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
    icon: MessagesIcon,
    // The WhatsApp chats waiting for a reply that the caller may answer (messaging.send, design
    // phase2 §6.1); listChats keeps to the chats the caller's scope covers.
    requires: [{ key: 'messaging.send', scope: 'own' }],
  },
  {
    id: 'customers',
    href: '/customers',
    label: 'customers',
    icon: CustomersIcon,
    // Every staff role that reads leads also reads customers at own scope or wider; listCustomers
    // shows the customers they look after and those of their leads (0057).
    requires: [{ key: 'crm.account.read', scope: 'own' }],
  },
  {
    id: 'duplicates',
    href: '/duplicates',
    label: 'duplicates',
    icon: LeadsIcon,
    // A team lead and above decide the cards (crm.lead.merge, SECURITY §3.2).
    requires: [{ key: 'crm.lead.merge', scope: 'team' }],
  },
  {
    id: 'quotes',
    href: '/quotes',
    label: 'quotes',
    icon: QuotesIcon,
    // Quotes are read with their leads (listQuotes), so whoever reads leads opens the list and the
    // quote page; sending, re-quoting and withdrawing follow their own permissions.
    requires: [{ key: 'crm.lead.read', scope: 'own' }],
  },
  {
    id: 'orders',
    href: '/orders',
    label: 'orders',
    icon: OrdersIcon,
    // An order of a quote is read with its lead, a dealer's own order with the dealer and, where
    // every customer is read, leads too (listSalesOrders takes either read); confirming, releasing
    // and cancelling follow their own permissions. Every role that reads leads also reads customers
    // at own scope or wider, as does the one that sends the goods, which reads every order of its
    // companies without prices.
    requires: [{ key: 'crm.account.read', scope: 'own' }],
  },
  {
    id: 'dealer-credit',
    href: '/dealer-credit',
    label: 'dealerCredit',
    icon: DealerCreditIcon,
    // Accounts enter dealer terms and outstanding (sales.dealer_terms.set,
    // sales.dealer_outstanding.record) and read the exposure (app.dealer_credit_position()).
    requires: [{ key: 'sales.credit.write', scope: 'entity' }],
  },
  {
    id: 'targets',
    href: '/targets',
    label: 'targets',
    icon: TargetsIcon,
    // A team lead sets the targets of their team, the GM those of the company, the Executive any
    // (sales.target.set); the page reads what the grant's scope reaches.
    requires: [{ key: 'sales.targets.write', scope: 'team' }],
  },
  {
    id: 'converters',
    href: '/converters',
    label: 'converters',
    icon: LeadsIcon,
    // A team lead and above choose who takes qualified leads (crm.lead.assign, SECURITY §3.2).
    requires: [{ key: 'crm.lead.assign', scope: 'team' }],
  },
  {
    id: 'leads-new',
    href: '/leads/new',
    label: 'newLead',
    icon: AddIcon,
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
    icon: AddIcon,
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
    icon: KnowledgeIcon,
    // Every staff role searches staff knowledge; the files a reader sees follow their sensitivity,
    // and adding, reading again and archiving need knowledge.vault.write, which the commands check.
    requires: [{ key: 'knowledge.vault.read.staff', scope: 'all' }],
  },
  {
    id: 'knowledge-playbook',
    href: '/knowledge/playbook',
    label: 'knowledgePlaybook',
    icon: PlaybookIcon,
    // listPlaybook: drafts and their review are the drafters' (Executive and GM, every company);
    // approving and settling a clash also need knowledge.playbook.approve, which the commands check.
    requires: [{ key: 'knowledge.playbook.draft', scope: 'all' }],
  },
  {
    id: 'ask',
    href: '/ask',
    label: 'ask',
    icon: AskIcon,
    // Ask the Business: the scope only opens the screen; what an answer reads comes from the
    // person's own grants and row security (docs/03-roadmap-appendix/phase2.md §4).
    requires: [{ key: 'knowledge.ask', scope: 'team' }],
  },
  {
    id: 'voice',
    href: '/voice',
    label: 'voice',
    icon: TalkIcon,
    // Talk to Shakti (docs/03-roadmap-appendix/phase2.md §7.5): Executives and GMs; a spoken
    // answer reads what the person reads, never a cost or a supplier's rate.
    requires: [{ key: 'voice.use', scope: 'all' }],
  },
  {
    id: 'price-master',
    href: '/price-master',
    label: 'priceMaster',
    icon: PricesIcon,
    requires: [{ key: 'pricing.read', scope: 'entity' }],
  },
  {
    id: 'catalogue',
    href: '/catalogue',
    label: 'catalogue',
    icon: PricesIcon,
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
    icon: PurchasingIcon,
    // Purchase orders are read with the company's inventory.stock.read or procurement.po.write;
    // every holder of the second holds the first. An engineer, who reads the stock of their own
    // jobs, opens a vendor from the search and no purchase order (`VENDORS_REQUIRE`). Rates need
    // procurement.rate.read, which the comparison asks for.
    requires: [{ key: 'inventory.stock.read', scope: 'entity' }],
  },
  // H4: Inventory › Inventory overview, first of the Inventory entries; the stock reports open
  // from it (docs/03-roadmap-appendix/phase3.md §8.2).
  {
    id: 'inventory-home',
    href: '/inventory',
    label: 'inventoryHome',
    // An icon the menu already ships.
    icon: StockIcon,
    // readInventoryHome and the stock reports read with inventory.stock.read for the company.
    requires: [{ key: 'inventory.stock.read', scope: 'entity' }],
  },
  // D2: Inventory › Dispatch, beside U2's Procurement (docs/03-roadmap-appendix/phase3.md §8.1).
  {
    id: 'inventory-dispatch',
    href: '/inventory/dispatch',
    label: 'inventoryDispatch',
    // An icon the menu already ships, so the shell every page loads grows by no icon.
    icon: DispatchIcon,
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
    icon: ReturnsIcon,
    // listReturnWork reads the companies' returns with inventory.stock.read for a company.
    requires: [{ key: 'inventory.stock.read', scope: 'entity' }],
  },
  {
    id: 'inventory-surplus',
    href: '/inventory/surplus',
    label: 'inventorySurplus',
    icon: ReturnsIcon,
    // listLeftovers reads the companies' leftover stock with inventory.stock.read for a company.
    requires: [{ key: 'inventory.stock.read', scope: 'entity' }],
  },
  // H1 stock ledger: Inventory › Stock, Hubs and bins, Stock valuation.
  {
    id: 'inventory-stock',
    href: '/inventory/stock',
    label: 'inventoryStock',
    icon: StockIcon,
    // listStockBalances reads a company's balances with inventory.stock.read for the company.
    requires: [{ key: 'inventory.stock.read', scope: 'entity' }],
  },
  {
    id: 'inventory-hubs',
    href: '/inventory/hubs',
    label: 'inventoryHubs',
    icon: StockIcon,
    // Hubs and bins are read with inventory.stock.read; changes need it for every company.
    requires: [{ key: 'inventory.stock.read', scope: 'entity' }],
  },
  // H3 stock counts: Inventory › Stock counts.
  {
    id: 'inventory-counts',
    href: '/inventory/counts',
    label: 'inventoryCounts',
    icon: StockCountsIcon,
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
    icon: ProjectsIcon,
    requires: [{ key: 'projects.read', scope: 'own' }],
  },
  // J5 scheduling board: the company's schedulers book, move and confirm visits.
  {
    id: 'projects-schedule',
    href: '/projects/schedule',
    label: 'projectsSchedule',
    icon: VisitScheduleIcon,
    requires: [{ key: 'projects.schedule.write', scope: 'entity' }],
  },
  // Papers customers sent, approvals of PM Surya Ghar projects and checks to sign off, for whoever
  // writes projects; an engineer sees those of their own.
  {
    id: 'projects-approvals',
    href: '/projects/approvals',
    label: 'projectsApprovals',
    icon: PapersIcon,
    requires: [{ key: 'projects.write', scope: 'own' }],
  },
  // J11: the PM Surya Ghar installations' maintenance contracts, a view of Projects now: the search
  // finds it by its own words, and its address leads there.
  {
    id: 'projects-cmc',
    href: '/projects/cmc',
    label: 'projectsCmc',
    icon: ProjectsIcon,
    requires: [{ key: 'projects.read', scope: 'entity' }],
  },
  {
    id: 'inventory-valuation',
    href: '/inventory/valuation',
    label: 'inventoryValuation',
    icon: StockIcon,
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
    icon: MoneyIcon,
    requires: [{ key: 'finance.read', scope: 'own' }],
  },
  // FN6: Finance › Job costs (docs/03-roadmap-appendix/phase5.md §8.2): each job's cost, budget,
  // revenue and margin, read with finance.cost.read and finance.read for the company.
  {
    id: 'finance-job-costs',
    href: '/finance/job-costs',
    label: 'financeJobCosts',
    icon: JobCostsIcon,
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
    icon: ReportsIcon,
    // The stock reports are here too, and a reader of the company's stock needs no other grant.
    requires: [],
    anyOf: [
      { key: 'reports.read', scope: 'team' },
      { key: 'inventory.stock.read', scope: 'entity' },
    ],
  },
  // FN5: Finance › Expense claims (docs/03-roadmap-appendix/phase5.md §8.1): the claims a person
  // decides (finance.expense.approve, a team lead's people at the narrowest) or verifies, and the
  // monthly payments (finance.payment.write); listExpenseClaims reads under the claims' policies.
  {
    id: 'finance-expenses',
    href: '/finance/expenses',
    label: 'financeExpenses',
    icon: ExpensesIcon,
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
    icon: WarrantyIcon,
    // listClaimWork reads the companies' warranty claims with inventory.stock.read for a company.
    requires: [{ key: 'inventory.stock.read', scope: 'entity' }],
  },
  // HR1 people and leave (docs/03-roadmap-appendix/phase5.md §5): HR › People and Leave.
  {
    id: 'hr-people',
    href: '/hr/people',
    label: 'hrPeople',
    icon: PeopleIcon,
    // listEmployees: HR and the Executive read everyone, the GM their company, a team lead the
    // people they manage; every holder of hr.leave.approve holds it at team scope or wider.
    requires: [{ key: 'hr.leave.approve', scope: 'team' }],
  },
  // fu-phone-empty: the phones of the people of one's companies, for a lost one: listPhonePeople and
  // listMobileDevices, the same grant as signing a phone out.
  {
    id: 'hr-phones',
    href: '/hr/phones',
    label: 'hrPhones',
    icon: PeopleIcon,
    requires: [{ key: 'field.device.revoke', scope: 'entity' }],
  },
  // A person's own days, leave, claims and earnings (docs/runs/phase7/vs-people.md point 12), all
  // under My work; every staff role holds the three grants.
  {
    id: 'my-work',
    href: '/my-work',
    label: 'myWork',
    icon: PeopleIcon,
    requires: [],
    anyOf: [
      { key: 'hr.attendance.record', scope: 'own' },
      { key: 'hr.leave.request', scope: 'own' },
      { key: 'finance.expense.submit', scope: 'own' },
    ],
  },
  {
    id: 'hr-attendance',
    href: '/my-work/attendance',
    label: 'hrAttendance',
    icon: AttendanceIcon,
    requires: [{ key: 'hr.attendance.record', scope: 'own' }],
  },
  {
    id: 'my-leave',
    href: '/my-work/leave',
    label: 'myLeave',
    icon: LeaveIcon,
    requires: [{ key: 'hr.leave.request', scope: 'own' }],
  },
  // F4: a person's own expense claims (docs/03-roadmap-appendix/phase4.md §8.5).
  {
    id: 'my-expenses',
    href: '/my-work/claims',
    label: 'myExpenses',
    icon: ExpensesIcon,
    requires: [{ key: 'finance.expense.submit', scope: 'own' }],
  },
  // HR3: a person's own statement, whatever their grants; My work shows its tab once they have one.
  {
    id: 'my-incentives',
    href: '/my-work/incentives',
    label: 'myIncentives',
    icon: IncentivesIcon,
    requires: [],
    anyOf: [{ key: 'hr.incentive.read', scope: 'own' }],
  },
  {
    id: 'hr-leave',
    href: '/hr/leave',
    label: 'hrLeave',
    icon: LeaveIcon,
    requires: [{ key: 'hr.leave.approve', scope: 'team' }],
  },
  // HR2 attendance review (docs/03-roadmap-appendix/phase5.md §7.4): the holders of
  // hr.attendance.read (a team or a company).
  {
    id: 'hr-attendance-team',
    href: '/hr/attendance/team',
    label: 'hrAttendanceTeam',
    icon: AttendanceIcon,
    requires: [{ key: 'hr.attendance.read', scope: 'team' }],
  },
  // HR3 incentives (docs/03-roadmap-appendix/phase5.md §8.3): everyone's, for HR and the Executive
  // (the ledger's policies decide the rows); the rules with hr.incentive.manage.
  {
    id: 'hr-incentives',
    href: '/hr/incentives',
    label: 'hrIncentives',
    icon: IncentivesIcon,
    requires: [],
    anyOf: [
      { key: 'hr.incentive.read', scope: 'all' },
      { key: 'hr.incentive.manage', scope: 'all' },
    ],
  },
  {
    id: 'hr-incentive-rules',
    href: '/hr/incentive-rules',
    label: 'hrIncentiveRules',
    icon: SettingsIcon,
    requires: [{ key: 'hr.incentive.manage', scope: 'all' }],
  },
  // HR4 the monthly sheet for the CA (docs/03-roadmap-appendix/phase5.md §9.1): made, read and
  // downloaded with hr.export for the company (the Executive, Accounts and the HR Admin).
  {
    id: 'hr-salary-sheets',
    href: '/hr/salary-sheets',
    label: 'hrSalarySheets',
    icon: SalarySheetsIcon,
    requires: [{ key: 'hr.export', scope: 'all' }],
  },
  {
    id: 'imports',
    href: '/imports',
    label: 'imports',
    icon: SettingsIcon,
    requires: [{ key: 'imports.write', scope: 'entity' }],
  },
  {
    id: 'admin-users',
    href: '/admin/users',
    label: 'adminUsers',
    icon: SettingsIcon,
    requires: [{ key: 'admin.users.write', scope: 'all' }],
  },
  {
    id: 'admin-teams',
    href: '/admin/teams',
    label: 'adminTeams',
    icon: SettingsIcon,
    requires: [{ key: 'admin.users.write', scope: 'all' }],
  },
  {
    id: 'admin-roles',
    href: '/admin/roles',
    label: 'adminRoles',
    icon: SettingsIcon,
    requires: [{ key: 'admin.roles.write', scope: 'all' }],
  },
  {
    id: 'admin-activity',
    href: '/admin/activity',
    label: 'adminActivity',
    icon: SettingsIcon,
    requires: [{ key: 'audit.read', scope: 'entity' }],
  },
  {
    id: 'admin-integrations',
    href: '/admin/integrations',
    label: 'adminIntegrations',
    icon: SettingsIcon,
    // app.outbox_health() and platform.probe.run
    requires: [{ key: 'admin.integrations.write', scope: 'all' }],
  },
  {
    id: 'admin-agents',
    href: '/admin/agents',
    label: 'adminAgents',
    icon: SettingsIcon,
    // The kill switches, which Executives and GMs hold; autonomy and caps also need
    // agents.autonomy.write, which only Executives hold, and the screen shows them read-only else.
    requires: [{ key: 'agents.killswitch', scope: 'all' }],
  },
  {
    id: 'settings-companies',
    href: '/settings/companies',
    label: 'settingsCompanies',
    icon: SettingsIcon,
    // org.entity.update
    requires: [{ key: 'admin.entities.write', scope: 'all' }],
  },
  {
    id: 'settings-pipelines',
    href: '/settings/pipelines',
    label: 'settingsPipelines',
    icon: SettingsIcon,
    // crm.pipeline.save
    requires: [{ key: 'crm.config.write', scope: 'all' }],
  },
  {
    id: 'settings-call-results',
    href: '/settings/call-results',
    label: 'settingsCallResults',
    icon: SettingsIcon,
    // crm.disposition.set and crm.score_rule.set
    requires: [{ key: 'crm.config.write', scope: 'all' }],
  },
  {
    id: 'settings-referrals',
    href: '/settings/referrals',
    label: 'settingsReferrals',
    icon: SettingsIcon,
    // crm.referral_partner.create, crm.referral_partner.set and crm.commission_rule.set
    requires: [{ key: 'crm.config.write', scope: 'all' }],
  },
  {
    id: 'settings-lead-sources',
    href: '/settings/lead-sources',
    label: 'settingsLeadSources',
    icon: SettingsIcon,
    // crm.source.set, crm.source.archive and the website keys (design phase2 §6.2)
    requires: [{ key: 'crm.sources.write', scope: 'all' }],
  },
  {
    id: 'settings-tax',
    href: '/settings/tax',
    label: 'settingsTax',
    icon: SettingsIcon,
    // tax.rate.set and tax.composite.set; a change also needs a request for every company.
    requires: [{ key: 'tax.rates.write', scope: 'entity' }],
  },
  // HR1: HR's settings, written with hr.employee.write for every company.
  {
    id: 'hr-shifts',
    href: '/hr/shifts',
    label: 'hrShifts',
    icon: SettingsIcon,
    requires: [{ key: 'hr.employee.write', scope: 'all' }],
  },
  {
    id: 'hr-holidays',
    href: '/hr/holidays',
    label: 'hrHolidays',
    icon: SettingsIcon,
    requires: [{ key: 'hr.employee.write', scope: 'all' }],
  },
  {
    id: 'hr-leave-types',
    href: '/hr/leave-types',
    label: 'hrLeaveTypes',
    icon: SettingsIcon,
    requires: [{ key: 'hr.employee.write', scope: 'all' }],
  },
  // HR2: the offices and hubs people check in at (F4's hr.attendance.site.set).
  {
    id: 'hr-offices',
    href: '/hr/offices',
    label: 'hrOffices',
    icon: SettingsIcon,
    requires: [{ key: 'hr.employee.write', scope: 'all' }],
  },
  {
    id: 'settings-whatsapp-templates',
    href: '/settings/whatsapp-templates',
    label: 'settingsWhatsAppTemplates',
    icon: SettingsIcon,
    // messaging.milestone.set (docs/03-roadmap-appendix/phase2.md §7.1)
    requires: [{ key: 'messaging.templates.write', scope: 'all' }],
  },
  // J3: documents.requirement.set (docs/03-roadmap-appendix/phase4.md §6.3), an Executive's.
  {
    id: 'settings-document-requirements',
    href: '/settings/document-requirements',
    label: 'settingsDocumentRequirements',
    icon: SettingsIcon,
    requires: [{ key: 'documents.write', scope: 'all' }],
  },
  // TC2 Tally ingest (docs/03-roadmap-appendix/phase5.md §6.3): the connectors, an Executive's;
  // the daily checks held for a person, Accounts'.
  {
    id: 'admin-tally',
    href: '/admin/integrations/tally',
    label: 'adminTally',
    icon: SettingsIcon,
    // tally.connector.register, .map, .unmap, .rotate, .retire_key and .revoke
    requires: [{ key: 'admin.integrations.write', scope: 'all' }],
  },
  {
    id: 'tally-checks',
    href: '/tally-checks',
    label: 'tallyChecks',
    icon: TallyIcon,
    // tally.snapshot.confirm
    requires: [{ key: 'finance.recon.write', scope: 'entity' }],
  },
  // TC3: the Tally records waiting for Accounts (finance.recon.link and .unlink).
  {
    id: 'reconciliation',
    href: '/finance/reconciliation',
    label: 'reconciliation',
    icon: TallyIcon,
    requires: [{ key: 'finance.recon.write', scope: 'entity' }],
  },
  // FN4 stock valuation reconciliation (docs/03-roadmap-appendix/phase5.md §7.3): the month-end
  // stock check, Accounts'. Its values are read with finance.cost.read and recorded with
  // finance.recon.write (finance.stock_valuation.record and .revise).
  {
    id: 'stock-valuation-checks',
    href: '/finance/stock-valuation',
    label: 'stockValuationChecks',
    icon: TallyIcon,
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
    icon: SettingsIcon,
    requires: [{ key: 'projects.write', scope: 'all' }],
  },
  // J6: the quality checklist of each step, published by the Executive (projects.checklist.publish).
  {
    id: 'settings-checklists',
    href: '/settings/checklists',
    label: 'settingsChecklists',
    icon: SettingsIcon,
    requires: [{ key: 'projects.write', scope: 'all' }],
  },
  // FN1: each company's payment terms per kind of order (finance.terms.publish).
  {
    id: 'settings-payment-terms',
    href: '/settings/payment-terms',
    label: 'settingsPaymentTerms',
    icon: SettingsIcon,
    requires: [{ key: 'finance.payment.write', scope: 'all' }],
  },
  // J2 customer loans: each company's lenders (crm.lender.create and .update).
  {
    id: 'settings-lenders',
    href: '/settings/lenders',
    label: 'settingsLenders',
    icon: SettingsIcon,
    requires: [{ key: 'admin.entities.write', scope: 'all' }],
  },
  // DP1 privacy rights: a person's privacy cases, the incidents and the grievance contact, read
  // with privacy.read and written with privacy.write, the Executive's alone.
  {
    id: 'admin-privacy',
    href: '/admin/privacy',
    label: 'adminPrivacy',
    icon: SettingsIcon,
    requires: [{ key: 'privacy.read', scope: 'entity' }],
  },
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

/** What a vendor's page asks for: the stock of one's own jobs is enough, as for the search's find. */
export const VENDORS_REQUIRE: readonly PermissionGrant[] = [
  { key: 'inventory.stock.read', scope: 'own' },
];
