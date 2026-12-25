// The Inventory home's figures (H4, docs/03-roadmap-appendix/phase3.md §8.2, PRD RPT-01): how they
// are grouped, which list each opens, and which a person sees. Hiding a figure is a courtesy: the
// read checks the grant again, and row security decides what each counts.

import type {
  InventoryHomeFigure,
  PermissionGrant,
  StockCountState,
  WarrantyClaimState,
} from '@shakti/contracts';
import type { Route } from 'next';
import { visibleNav } from './menu-access';
import type { InventoryReport } from './inventory-reports';
import { reportHref } from './inventory-reports';

/** The home's groups of figures, in the order the home shows them. */
export const FIGURE_GROUPS = [
  { id: 'dispatch', figures: ['toPick', 'ready', 'ewayLapsing'] },
  {
    id: 'purchasing',
    figures: ['reorderAlerts', 'awaitingApproval', 'overdueOrders', 'receiptsToday'],
  },
  { id: 'counts', figures: ['countsOpen', 'countsCounting', 'countsInReview'] },
  {
    id: 'claims',
    figures: [
      'claimsRaised',
      'claimsSerialIdentified',
      'claimsReplacementIssued',
      'supplierClaims',
    ],
  },
  { id: 'health', figures: ['toPutAway', 'belowReorder', 'noMovement', 'inQuarantine'] },
] as const satisfies readonly { id: string; figures: readonly InventoryHomeFigure[] }[];

export type FigureGroup = (typeof FIGURE_GROUPS)[number]['id'];

/**
 * The stock health figures are read after the page: for a counter during a live count each
 * balance and movement they touch weighs the blind count's policy, so they come in their own
 * read rather than hold the page back (the lead's decision, 03-12-2026).
 */
export const LATER_GROUP: FigureGroup = 'health';

/**
 * The menu screen of the list each figure counts: the figure shows only where it opens. The
 * purchasing figures open their stock report, which opens with the Inventory overview: no list of
 * purchase orders shows exactly what each counts.
 */
const LIST_SCREEN: Record<InventoryHomeFigure, string> = {
  toPick: 'inventory-dispatch',
  ready: 'inventory-dispatch',
  ewayLapsing: 'inventory-dispatch',
  reorderAlerts: 'inventory-home',
  awaitingApproval: 'inventory-home',
  overdueOrders: 'inventory-home',
  receiptsToday: 'inventory-home',
  countsOpen: 'inventory-counts',
  countsCounting: 'inventory-counts',
  countsInReview: 'inventory-counts',
  claimsRaised: 'inventory-warranty',
  claimsSerialIdentified: 'inventory-warranty',
  claimsReplacementIssued: 'inventory-warranty',
  supplierClaims: 'inventory-warranty',
  toPutAway: 'inventory-stock',
  belowReorder: 'inventory-stock',
  noMovement: 'inventory-stock',
  inQuarantine: 'inventory-stock',
};

/** The figures a person sees in a company, from their grants there: those whose list opens. */
export function visibleFigures(grants: readonly PermissionGrant[]): InventoryHomeFigure[] {
  const open = new Set(visibleNav(grants).map((item) => item.id));
  return FIGURE_GROUPS.flatMap((g) => g.figures).filter((figure) => open.has(LIST_SCREEN[figure]));
}

/** Whether a person has the Inventory home in a company: `inventory.stock.read` for it. */
export function hasInventoryHome(grants: readonly PermissionGrant[]): boolean {
  return visibleNav(grants).some((item) => item.id === 'inventory-home');
}

const report = (entityId: number, key: InventoryReport, query: Record<string, string>) =>
  reportHref(key, { company: String(entityId), ...query });

/** The state of the counts list each stock count figure opens (the contracts' `COUNT_FIGURE_STATES`). */
export const COUNT_STATE: Partial<Record<InventoryHomeFigure, StockCountState>> = {
  countsOpen: 'open',
  countsCounting: 'counting',
  countsInReview: 'review',
};

/** The state of the claims list each claim figure opens (the contracts' `CLAIM_FIGURE_STATES`). */
export const CLAIM_STATE: Partial<Record<InventoryHomeFigure, WarrantyClaimState>> = {
  claimsRaised: 'raised',
  claimsSerialIdentified: 'serial_identified',
  claimsReplacementIssued: 'replacement_issued',
  supplierClaims: 'rma_raised',
};

/**
 * The list a figure opens, in its company, filtered to exactly the rows the figure counts: each
 * figure is worked out by that list's own predicate (`readInventoryHome`).
 */
export function figureHref(figure: InventoryHomeFigure, entityId: number): Route {
  const company = String(entityId);
  switch (figure) {
    case 'toPick':
      return `/inventory/dispatch?company=${company}&view=to_do&kind=to_pick` as Route;
    case 'ready':
      return `/inventory/dispatch?company=${company}&view=to_do&kind=ready` as Route;
    case 'ewayLapsing':
      return `/inventory/dispatch?company=${company}&view=on_the_road&kind=bill_ends` as Route;
    case 'reorderAlerts':
      return report(entityId, 'purchase_orders', { view: 'reorder_alerts' });
    case 'awaitingApproval':
      return report(entityId, 'purchase_orders', { view: 'awaiting_approval' });
    case 'overdueOrders':
      return report(entityId, 'purchase_orders', { view: 'overdue' });
    case 'receiptsToday':
      return report(entityId, 'purchase_orders', { view: 'received_today' });
    case 'countsOpen':
    case 'countsCounting':
    case 'countsInReview':
      return `/inventory/counts?company=${company}&state=${COUNT_STATE[figure] ?? ''}` as Route;
    case 'claimsRaised':
    case 'claimsSerialIdentified':
    case 'claimsReplacementIssued':
    case 'supplierClaims':
      return `/inventory/warranty?company=${company}&state=${CLAIM_STATE[figure] ?? ''}` as Route;
    case 'toPutAway':
      return `/inventory/stock?company=${company}&view=items&only=to_put_away` as Route;
    case 'belowReorder':
      return `/inventory/stock?company=${company}&view=low` as Route;
    case 'noMovement':
      return `/inventory/stock?company=${company}&view=items&only=no_movement` as Route;
    case 'inQuarantine':
      return `/inventory/stock?company=${company}&view=items&only=in_quarantine` as Route;
  }
}

/** The `/home` view the General Manager and the Executive have chosen: theirs, or Inventory. */
export function homeView(raw: string | string[] | undefined): 'own' | 'inventory' {
  return (Array.isArray(raw) ? raw[0] : raw) === 'inventory' ? 'inventory' : 'own';
}

/** The companies of the request where a person has the Inventory home, with their figures. */
export function homeCompanies(
  entityIds: readonly number[],
  entities: readonly { entityId: number; entityName: string; grants: readonly PermissionGrant[] }[],
): { entityId: number; name: string; figures: InventoryHomeFigure[] }[] {
  return entities
    .filter((e) => entityIds.includes(e.entityId) && hasInventoryHome(e.grants))
    .map((e) => ({ entityId: e.entityId, name: e.entityName, figures: visibleFigures(e.grants) }));
}
