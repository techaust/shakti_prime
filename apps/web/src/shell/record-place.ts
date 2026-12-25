// The pages that open one record of a company, for the person who changed company, or followed a
// link, and so asks for the record where it is not (docs/08-design-system.md §5). Read on the
// server: the grants of each page come from the menu's list.

import { hasGrant, IdSchema, type PermissionGrant, type RecordKind } from '@shakti/contracts';
import type { Route } from 'next';
import { NAV_ITEMS, navAnyOf, navRequires, type NavLabelKey } from '../nav';
import { AGENT_TRACES_REQUIRE } from '../screens/agent-runs';

interface RecordPage {
  /** The address up to the record, whose id is the next part; `:company` stands for a number. */
  path: string;
  /** The query field that names the record, for a form opened about it. */
  field?: string;
  kind: RecordKind;
  /** The menu entry whose grants the page asks for. */
  screen: string;
  /** What it asks for besides. */
  also?: readonly PermissionGrant[];
  /** The list of that kind: a menu entry, or a page of its own under one. */
  list: { screen: string; href?: Route };
}

const PURCHASE_ORDERS = { screen: 'procurement', href: '/procurement/orders' } as const;
const COUNT: readonly PermissionGrant[] = [{ key: 'inventory.count.record', scope: 'entity' }];
const ADJUST: readonly PermissionGrant[] = [{ key: 'inventory.stock.adjust', scope: 'entity' }];

/** Every page of one record; `record-place.test.ts` checks the list against `app/(bos)`. */
export const RECORD_PAGES: readonly RecordPage[] = [
  { path: '/leads/:company', kind: 'lead', screen: 'leads', list: { screen: 'leads' } },
  { path: '/orders/:company', kind: 'order', screen: 'orders', list: { screen: 'orders' } },
  { path: '/quotes/:company', kind: 'quote', screen: 'quotes', list: { screen: 'quotes' } },
  { path: '/projects/:company', kind: 'project', screen: 'projects', list: { screen: 'projects' } },
  {
    path: '/projects/schedule/:company',
    kind: 'visit',
    screen: 'projects-schedule',
    list: { screen: 'projects-schedule' },
  },
  {
    path: '/projects/schedule/crews',
    kind: 'crew',
    screen: 'projects-schedule',
    list: { screen: 'projects-schedule' },
  },
  {
    path: '/projects/approvals/:company',
    kind: 'paper',
    screen: 'projects-approvals',
    list: { screen: 'projects-approvals' },
  },
  { path: '/customers', kind: 'customer', screen: 'customers', list: { screen: 'customers' } },
  {
    path: '/procurement/orders',
    kind: 'purchaseOrder',
    screen: 'procurement',
    list: PURCHASE_ORDERS,
  },
  {
    path: '/inventory/dispatch',
    kind: 'dispatch',
    screen: 'inventory-dispatch',
    list: { screen: 'inventory-dispatch' },
  },
  {
    path: '/inventory/returns',
    kind: 'stockReturn',
    screen: 'inventory-returns',
    list: { screen: 'inventory-returns' },
  },
  {
    path: '/inventory/warranty',
    kind: 'warrantyClaim',
    screen: 'inventory-warranty',
    list: { screen: 'inventory-warranty' },
  },
  {
    path: '/inventory/serials',
    kind: 'serial',
    screen: 'inventory-stock',
    list: { screen: 'inventory-stock' },
  },
  {
    path: '/inventory/counts',
    kind: 'stockCount',
    screen: 'inventory-counts',
    list: { screen: 'inventory-counts' },
  },
  {
    path: '/finance/job-costs',
    kind: 'order',
    screen: 'finance-job-costs',
    list: { screen: 'finance-job-costs' },
  },
  {
    path: '/finance/expenses',
    kind: 'expenseClaim',
    screen: 'finance-expenses',
    list: { screen: 'finance-expenses' },
  },
  {
    path: '/finance/ageing',
    kind: 'customer',
    screen: 'finance-ageing',
    list: { screen: 'finance-ageing' },
  },
  {
    path: '/finance/reconciliation',
    kind: 'tallyRecord',
    screen: 'reconciliation',
    list: { screen: 'reconciliation' },
  },
  {
    path: '/tally-checks',
    kind: 'tallyCheck',
    screen: 'tally-checks',
    list: { screen: 'tally-checks' },
  },
  { path: '/hr/people', kind: 'employee', screen: 'my-leave', list: { screen: 'hr-people' } },
  { path: '/hr/leave', kind: 'leaveRequest', screen: 'hr-leave', list: { screen: 'hr-leave' } },
  {
    path: '/hr/attendance/team/check-in',
    kind: 'attendanceCheckIn',
    screen: 'hr-attendance-team',
    list: { screen: 'hr-attendance-team' },
  },
  {
    path: '/hr/attendance/team/correction',
    kind: 'attendanceCorrection',
    screen: 'hr-attendance-team',
    list: { screen: 'hr-attendance-team' },
  },
  {
    path: '/my-work/claims',
    kind: 'expenseClaim',
    screen: 'my-expenses',
    list: { screen: 'my-expenses' },
  },
  { path: '/imports/:company', kind: 'import', screen: 'imports', list: { screen: 'imports' } },
  {
    path: '/knowledge/files',
    kind: 'knowledgeFile',
    screen: 'knowledge',
    list: { screen: 'knowledge' },
  },
  {
    path: '/admin/agents/runs',
    kind: 'agentRun',
    screen: 'admin-agents',
    also: AGENT_TRACES_REQUIRE,
    list: { screen: 'admin-agents' },
  },
  {
    path: '/admin/privacy/incidents',
    kind: 'privacyIncident',
    screen: 'admin-privacy',
    list: { screen: 'admin-privacy', href: '/admin/privacy/incidents' },
  },
  {
    path: '/admin/privacy',
    kind: 'privacyCase',
    screen: 'admin-privacy',
    list: { screen: 'admin-privacy' },
  },
  {
    path: '/price-master/lists',
    kind: 'priceList',
    screen: 'price-master',
    list: { screen: 'price-master', href: '/price-master/lists' },
  },
  {
    path: '/dealer-credit/:company',
    kind: 'customer',
    screen: 'dealer-credit',
    list: { screen: 'dealer-credit' },
  },
  // The forms opened about a record: a lead's new quote, a dealer's new order. Making one asks for a
  // grant that reading the list does not.
  {
    path: '/quotes/new',
    field: 'lead',
    kind: 'lead',
    screen: 'quotes',
    also: [{ key: 'sales.quote.create', scope: 'own' }],
    list: { screen: 'leads' },
  },
  {
    path: '/orders/new',
    field: 'dealer',
    kind: 'customer',
    screen: 'orders',
    also: [
      { key: 'crm.account.read', scope: 'own' },
      { key: 'sales.order.create', scope: 'own' },
    ],
    list: { screen: 'customers' },
  },
];

export interface AskedRecord {
  kind: RecordKind;
  id: string;
  /** Every grant the page asks for, and at least one of `anyOf` when it has any. */
  requires: readonly PermissionGrant[];
  anyOf: readonly PermissionGrant[];
  list: { screen: string; href: Route; label: NavLabelKey };
  /**
   * The address is the record's own page and no part of it, such as a tab: what is not there may
   * then be only the part, and the record itself may well be.
   */
  whole: boolean;
}

/** The record an address asks for; undefined for an address that is no record's page. */
export function askedRecord(pathname: string, search: string): AskedRecord | undefined {
  const parts = pathname.split('/').slice(1);
  for (const page of RECORD_PAGES) {
    const wanted = page.path.split('/').slice(1);
    const at = wanted.every((part, i) =>
      part === ':company' ? /^\d{1,5}$/.test(parts[i] ?? '') : part === parts[i],
    );
    if (!at) continue;
    const id =
      page.field === undefined ? parts[wanted.length] : new URLSearchParams(search).get(page.field);
    if (!IdSchema.safeParse(id).success) continue;
    const item = NAV_ITEMS.find((i) => i.id === page.list.screen);
    if (item === undefined) throw new Error(`no menu item ${page.list.screen}`);
    return {
      kind: page.kind,
      id: String(id),
      requires: [...navRequires(page.screen), ...(page.also ?? stepGrants(page.kind, parts))],
      anyOf: navAnyOf(page.screen),
      list: { screen: item.id, href: page.list.href ?? item.href, label: item.label },
      whole:
        parts.length === wanted.length + (page.field === undefined ? 1 : 0) &&
        !new URLSearchParams(search).has('tab'),
    };
  }
  return undefined;
}

/** A stock count is counted by one grant; its count sheet and its review are for another. */
function stepGrants(kind: RecordKind, parts: readonly string[]): readonly PermissionGrant[] {
  if (kind !== 'stockCount') return [];
  return parts.length > 3 ? ADJUST : COUNT;
}

/** Whether these grants open the page the record was asked for on. */
export function opensRecord(grants: readonly PermissionGrant[], asked: AskedRecord): boolean {
  const holds = (g: PermissionGrant) => hasGrant(grants, g.key, g.scope);
  return asked.requires.every(holds) && (asked.anyOf.length === 0 || asked.anyOf.some(holds));
}

/** The record's own address in its company, for the way back to it. */
export function recordAddress(pathname: string, search: string, entityId: number): string {
  // An address that carries its company as a number needs no other.
  if (/^\/[a-z/]+\/\d{1,5}\//.test(pathname))
    return search === '' ? pathname : `${pathname}?${search}`;
  const query = new URLSearchParams(search);
  query.set('company', String(entityId));
  return `${pathname}?${query.toString()}`;
}
