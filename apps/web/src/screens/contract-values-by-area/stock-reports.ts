import type {
  InventoryHomeFigure,
  InventoryReport,
  PurchaseOrderReportView,
} from '@shakti/contracts';

// The Inventory home and stock reports: the contract values browser code reads (see `contract-values.ts`).

// H4 the Inventory home and stock reports
/** The home's figures, in the home's order (`INVENTORY_HOME_FIGURES`). */
export const INVENTORY_HOME_FIGURES = [
  'toPick',
  'ready',
  'ewayLapsing',
  'reorderAlerts',
  'awaitingApproval',
  'overdueOrders',
  'receiptsToday',
  'countsOpen',
  'countsCounting',
  'countsInReview',
  'claimsRaised',
  'claimsSerialIdentified',
  'claimsReplacementIssued',
  'supplierClaims',
  'toPutAway',
  'belowReorder',
  'noMovement',
  'inQuarantine',
] as const satisfies readonly InventoryHomeFigure[];

/** The stock reports (`INVENTORY_REPORTS`). */
export const INVENTORY_REPORTS = [
  'stock_on_hand',
  'movements',
  'ageing',
  'backorders',
  'purchase_orders',
] as const satisfies readonly InventoryReport[];

/** The purchase order report's views (`PURCHASE_ORDER_REPORT_VIEWS`). */
export const PURCHASE_ORDER_REPORT_VIEWS = [
  'vendors',
  'overdue',
  'reorder_alerts',
  'awaiting_approval',
  'received_today',
] as const satisfies readonly PurchaseOrderReportView[];

/** The most rows one download carries (`INVENTORY_EXPORT_ROWS_MAX`). */
export const INVENTORY_EXPORT_ROWS_MAX = 10_000;
