import type { PermissionGrant, StaffRoleKey } from '@shakti/contracts';
import {
  AskIcon,
  AttendanceIcon,
  CallingIcon,
  ConvertingIcon,
  CustomersIcon,
  DealerCreditIcon,
  DispatchIcon,
  ExpensesIcon,
  HomeIcon,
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
  SalesIcon,
  SettingsIcon,
  StockCountsIcon,
  StockIcon,
  TallyIcon,
  TargetsIcon,
  VendorsIcon,
  VisitScheduleIcon,
  WarrantyIcon,
} from '@shakti/ui/icons';
import type { LucideIcon } from 'lucide-react';
import type { Route } from 'next';
import type en from '../messages/en.json';

// Where every screen belongs (docs/08-design-system.md §5): each id of `nav.ts` stands in exactly
// one place, which is Home, an entry of an area, Reports, the top bar, My work, a line of the
// settings, or an action. `nav.ts` stays the list of the screens and their grants; this table only
// says where a person finds them. Read on the server alone (`screens/menu-access.ts` cuts it to a
// person's grants), so neither table reaches the browser.

/** An entry's name, under `shell.menu.*`; it also names the entry's icon. */
export type MenuEntryKey = keyof (typeof en)['shell']['menu'];
/** An area's name, under `shell.menuAreas.*`. */
export type MenuAreaKey = keyof (typeof en)['shell']['menuAreas'];
/** A heading of the settings, under `settingsList.groups.*`. */
export type SettingsGroupKey = keyof (typeof en)['settingsList']['groups'];
/** A line of the settings, under `settingsList.lines.*`. */
export type SettingsLineKey = keyof (typeof en)['settingsList']['lines'];

export interface MenuEntry {
  key: MenuEntryKey;
  icon: LucideIcon;
  /**
   * Its screens, by their `nav.ts` ids. The entry shows when the person can open one of them, and
   * opens the first they can; two or more are the page's tabs.
   */
  screens: readonly string[];
  /**
   * What the person must hold beside a screen's own grants, where one page serves two kinds of
   * reader: everyone's own leave, and the leave a person decides.
   */
  also?: readonly PermissionGrant[];
  /** The entry's address, where two entries share one id of `nav.ts`. */
  href?: Route;
  /** Further addresses that belong to the entry, where they do not stand under its own. */
  under?: readonly Route[];
}

export interface MenuArea {
  key: MenuAreaKey;
  icon: LucideIcon;
  entries: readonly MenuEntry[];
}

export interface SettingsLine {
  key: SettingsLineKey;
  /** One screen, or several that are tabs of one page's header. */
  screens: readonly string[];
}

export interface SettingsGroup {
  key: SettingsGroupKey;
  lines: readonly SettingsLine[];
}

export const HOME: MenuEntry = { key: 'home', icon: HomeIcon, screens: ['home'] };
export const REPORTS: MenuEntry = { key: 'reports', icon: ReportsIcon, screens: ['reports'] };

/** Buying is the stores' work: a Field Engineer reads vendors, but only from search. */
const READS_COMPANY_STOCK: readonly PermissionGrant[] = [
  { key: 'inventory.stock.read', scope: 'entity' },
];

export const MENU_AREAS: readonly MenuArea[] = [
  {
    key: 'sales',
    icon: SalesIcon,
    entries: [
      { key: 'leads', icon: LeadsIcon, screens: ['leads', 'duplicates', 'converters'] },
      { key: 'calling', icon: CallingIcon, screens: ['calling'] },
      { key: 'converting', icon: ConvertingIcon, screens: ['converting'] },
      { key: 'messages', icon: MessagesIcon, screens: ['messages'] },
      { key: 'customers', icon: CustomersIcon, screens: ['customers'] },
      { key: 'quotes', icon: QuotesIcon, screens: ['quotes'] },
      { key: 'orders', icon: OrdersIcon, screens: ['orders'] },
      { key: 'pricesAndItems', icon: PricesIcon, screens: ['price-master', 'catalogue'] },
      { key: 'targets', icon: TargetsIcon, screens: ['targets'] },
    ],
  },
  {
    key: 'stock',
    icon: StockIcon,
    entries: [
      {
        key: 'stock',
        icon: StockIcon,
        screens: ['inventory-home', 'inventory-stock', 'inventory-hubs', 'inventory-valuation'],
      },
      { key: 'dispatch', icon: DispatchIcon, screens: ['inventory-dispatch'] },
      {
        key: 'returnsAndLeftovers',
        icon: ReturnsIcon,
        screens: ['inventory-returns', 'inventory-surplus'],
      },
      { key: 'stockCounts', icon: StockCountsIcon, screens: ['inventory-counts'] },
      { key: 'warrantyClaims', icon: WarrantyIcon, screens: ['inventory-warranty'] },
    ],
  },
  {
    key: 'buying',
    icon: PurchasingIcon,
    entries: [
      {
        key: 'purchaseOrders',
        icon: PurchasingIcon,
        screens: ['procurement'],
        also: READS_COMPANY_STOCK,
        href: '/procurement/orders',
        under: ['/procurement', '/procurement/receipts'],
      },
      {
        key: 'vendors',
        icon: VendorsIcon,
        screens: ['procurement'],
        also: READS_COMPANY_STOCK,
        href: '/procurement/vendors',
        under: ['/procurement/compare'],
      },
    ],
  },
  {
    key: 'projects',
    icon: ProjectsIcon,
    entries: [
      { key: 'projects', icon: ProjectsIcon, screens: ['projects', 'projects-cmc'] },
      { key: 'visitSchedule', icon: VisitScheduleIcon, screens: ['projects-schedule'] },
      {
        key: 'papersAndApprovals',
        icon: PapersIcon,
        screens: ['projects-documents', 'projects-subsidy'],
      },
    ],
  },
  {
    key: 'money',
    icon: MoneyIcon,
    entries: [
      { key: 'paymentsDue', icon: MoneyIcon, screens: ['finance-ageing'] },
      { key: 'dealerCredit', icon: DealerCreditIcon, screens: ['dealer-credit'] },
      { key: 'expenseClaims', icon: ExpensesIcon, screens: ['finance-expenses'] },
      {
        key: 'tallyWork',
        icon: TallyIcon,
        screens: ['reconciliation', 'tally-checks', 'stock-valuation-checks'],
      },
      { key: 'jobCosts', icon: JobCostsIcon, screens: ['finance-job-costs'] },
    ],
  },
  {
    key: 'people',
    icon: PeopleIcon,
    entries: [
      { key: 'attendance', icon: AttendanceIcon, screens: ['hr-attendance-team'] },
      {
        key: 'leaveToDecide',
        icon: LeaveIcon,
        screens: ['hr-leave'],
        also: [{ key: 'hr.leave.approve', scope: 'team' }],
      },
      { key: 'staff', icon: PeopleIcon, screens: ['hr-people'] },
      {
        key: 'incentives',
        icon: IncentivesIcon,
        screens: ['hr-incentives'],
        also: [{ key: 'hr.incentive.manage', scope: 'all' }],
      },
      { key: 'salarySheets', icon: SalarySheetsIcon, screens: ['hr-salary-sheets'] },
    ],
  },
  {
    key: 'knowledge',
    icon: KnowledgeIcon,
    entries: [
      { key: 'ask', icon: AskIcon, screens: ['ask'] },
      { key: 'files', icon: KnowledgeIcon, screens: ['knowledge'] },
      { key: 'playbook', icon: PlaybookIcon, screens: ['knowledge-playbook'] },
    ],
  },
];

/** A person's own days, leave, claims and earnings, reached from the person's menu. */
export const MY_WORK: Omit<MenuEntry, 'icon'> = {
  key: 'myWork',
  screens: ['my-work', 'hr-attendance', 'my-leave', 'my-expenses', 'my-incentives'],
};

/** What stands in the top bar. */
export const TOP_BAR_SCREENS: readonly string[] = ['inbox', 'voice'];

/** What a person starts, from Leads and from search, and nobody looks for as a place. */
export const ACTION_SCREENS: readonly string[] = ['leads-new', 'leads-walk-in'];

/** The page that lists the settings; its lines are the screens of `SETTINGS_GROUPS`. */
export const SETTINGS: Pick<MenuEntry, 'key' | 'icon'> & { href: Route } = {
  key: 'settings',
  icon: SettingsIcon,
  href: '/settings',
};

/** The settings, by what they are about. A line shows under the grants of its own screens. */
export const SETTINGS_GROUPS: readonly SettingsGroup[] = [
  {
    key: 'company',
    lines: [
      { key: 'companies', screens: ['settings-companies'] },
      { key: 'pricesAndTax', screens: ['settings-tax'] },
      { key: 'messageTemplates', screens: ['settings-whatsapp-templates'] },
      { key: 'paymentTerms', screens: ['settings-payment-terms'] },
      { key: 'lenders', screens: ['settings-lenders'] },
    ],
  },
  {
    key: 'sales',
    lines: [
      { key: 'pipelinesAndStages', screens: ['settings-pipelines'] },
      { key: 'callResults', screens: ['settings-call-results'] },
      { key: 'leadSources', screens: ['settings-lead-sources'] },
      { key: 'referralPartners', screens: ['settings-referrals'] },
    ],
  },
  {
    key: 'projects',
    lines: [
      { key: 'projectSteps', screens: ['settings-project-steps'] },
      { key: 'checklists', screens: ['settings-checklists'] },
      { key: 'papersToCollect', screens: ['settings-document-requirements'] },
    ],
  },
  {
    key: 'people',
    lines: [
      { key: 'teamMembers', screens: ['admin-users'] },
      { key: 'teams', screens: ['admin-teams'] },
      { key: 'roles', screens: ['admin-roles'] },
      {
        key: 'shiftsLeaveAndHolidays',
        screens: ['hr-shifts', 'hr-leave-types', 'hr-holidays'],
      },
      { key: 'offices', screens: ['hr-offices'] },
      { key: 'incentiveRules', screens: ['hr-incentive-rules'] },
    ],
  },
  {
    key: 'safety',
    lines: [
      { key: 'privacyCases', screens: ['admin-privacy'] },
      { key: 'activityLog', screens: ['admin-activity'] },
    ],
  },
  {
    key: 'connections',
    lines: [
      { key: 'isEverythingWorking', screens: ['admin-integrations'] },
      { key: 'tally', screens: ['admin-tally'] },
      { key: 'bringInAFile', screens: ['imports'] },
      { key: 'assistants', screens: ['admin-agents'] },
    ],
  },
];

/** With this many entries or fewer the menu is one list, with no area to open. */
export const FLAT_MENU_ENTRIES = 9;

/** How many pins stand between Home and Menu in the bar at a phone's foot. */
export const PHONE_BAR_PINS = 3;

/**
 * The screens each role works in every day, which stand on top of its menu and in the bar at a
 * phone's foot. An order, not a right: a pin shows only when the person's own grants open it. A
 * role is known by its key, which stays when an Executive changes what the role may do.
 */
export const PINS: Readonly<Record<StaffRoleKey, readonly MenuEntryKey[]>> = {
  executive: ['orders', 'paymentsDue', 'leads'],
  general_manager: ['leads', 'orders', 'visitSchedule'],
  sales_team_lead: ['leads', 'calling', 'targets'],
  tele_caller_cc: ['calling', 'leads', 'messages', 'customers'],
  tele_caller_lc: ['converting', 'messages', 'quotes', 'orders'],
  store_manager: ['customers', 'converting', 'quotes', 'stock'],
  inventory_manager: ['dispatch', 'stock', 'purchaseOrders'],
  project_manager: ['visitSchedule', 'projects', 'papersAndApprovals'],
  field_engineer: ['projects', 'customers'],
  accounts: ['paymentsDue', 'expenseClaims', 'tallyWork'],
  hr_admin: ['attendance', 'leaveToDecide', 'staff'],
};
