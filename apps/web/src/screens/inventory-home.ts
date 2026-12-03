// The Inventory home's figures (H4, docs/03-roadmap-appendix/phase3.md §8.2, PRD RPT-01): how they
// are grouped, which list each opens, and which a person sees. Hiding a figure is a courtesy: the
// read checks the grant again, and row security decides what each counts.

import { hasGrant, type InventoryHomeFigure, type PermissionGrant } from '@shakti/contracts';
import type { Route } from 'next';
import { NAV_ITEMS } from '../nav';
import type { InventoryReport } from './inventory-reports';
import { reportHref } from './inventory-reports';

/** The home's groups of figures, in the order the home shows them. */
export const FIGURE_GROUPS = [
  { id: 'dispatch', figures: ['toPick', 'ready', 'ewayLapsing'] },
  {
    id: 'purchasing',
    figures: ['reorderAlerts', 'awaitingApproval', 'overdueOrders', 'receiptsToday'],
  },
  { id: 'counts', figures: ['openCounts', 'openClaims', 'supplierClaims'] },
  { id: 'health', figures: ['belowReorder', 'noMovement', 'inQuarantine'] },
] as const satisfies readonly { id: string; figures: readonly InventoryHomeFigure[] }[];

export type FigureGroup = (typeof FIGURE_GROUPS)[number]['id'];

/**
 * The stock health figures are read after the page: for a counter during a live count each
 * balance and movement they touch weighs the blind count's policy, so they come in their own
 * read rather than hold the page back (the lead's decision, 03-12-2026).
 */
export const LATER_GROUP: FigureGroup = 'health';

/** The menu screen of the list each figure counts: the figure shows only where it opens. */
const LIST_SCREEN: Record<InventoryHomeFigure, string> = {
  toPick: 'inventory-dispatch',
  ready: 'inventory-dispatch',
  ewayLapsing: 'inventory-dispatch',
  reorderAlerts: 'procurement',
  awaitingApproval: 'procurement',
  overdueOrders: 'inventory-home',
  receiptsToday: 'procurement',
  openCounts: 'inventory-counts',
  openClaims: 'inventory-warranty',
  supplierClaims: 'inventory-warranty',
  belowReorder: 'inventory-home',
  noMovement: 'inventory-home',
  inQuarantine: 'inventory-home',
};

/** Whether these grants, a person's in one company, open a menu screen. */
function opens(grants: readonly PermissionGrant[], id: string): boolean {
  const item = NAV_ITEMS.find((i) => i.id === id);
  if (item === undefined) return false;
  return (
    item.requires.every((g) => hasGrant(grants, g.key, g.scope)) &&
    (item.anyOf === undefined || item.anyOf.some((g) => hasGrant(grants, g.key, g.scope)))
  );
}

/**
 * The figures a person sees in a company, from their grants there: those whose list opens for
 * them (the orders and receipts also need a company's orders, U2's `orderCompanies`).
 */
export function visibleFigures(grants: readonly PermissionGrant[]): InventoryHomeFigure[] {
  const readsOrders =
    hasGrant(grants, 'inventory.stock.read', 'entity') ||
    hasGrant(grants, 'procurement.po.write', 'entity');
  return FIGURE_GROUPS.flatMap((g) => g.figures).filter(
    (figure) =>
      opens(grants, LIST_SCREEN[figure]) && (LIST_SCREEN[figure] !== 'procurement' || readsOrders),
  );
}

/** Whether a person has the Inventory home in a company: `inventory.stock.read` for it. */
export function hasInventoryHome(grants: readonly PermissionGrant[]): boolean {
  return hasGrant(grants, 'inventory.stock.read', 'entity');
}

const report = (entityId: number, key: InventoryReport, query: Record<string, string>) =>
  reportHref(key, { company: String(entityId), ...query });

/** The list a figure opens, in its company, filtered to what the figure counts. */
export function figureHref(figure: InventoryHomeFigure, entityId: number): Route {
  const company = String(entityId);
  switch (figure) {
    case 'toPick':
      return `/inventory/dispatch?company=${company}&view=to_pick` as Route;
    case 'ready':
      return `/inventory/dispatch?company=${company}&view=ready` as Route;
    case 'ewayLapsing':
      return `/inventory/dispatch?company=${company}&view=in_transit` as Route;
    case 'reorderAlerts':
    case 'awaitingApproval':
      return `/procurement/orders?company=${company}&state=draft` as Route;
    case 'overdueOrders':
      return report(entityId, 'purchase_orders', { view: 'overdue' });
    case 'receiptsToday':
      return `/procurement/receipts?company=${company}` as Route;
    case 'openCounts':
      return `/inventory/counts?company=${company}` as Route;
    case 'openClaims':
      return `/inventory/warranty?company=${company}` as Route;
    case 'supplierClaims':
      return `/inventory/warranty?company=${company}&state=rma_raised` as Route;
    case 'belowReorder':
      return report(entityId, 'stock_on_hand', { belowReorder: '1' });
    case 'noMovement':
      return report(entityId, 'ageing', { noMovement: '1' });
    case 'inQuarantine':
      return report(entityId, 'stock_on_hand', { binKind: 'quarantine' });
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
