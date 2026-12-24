import type {
  GoodsReceiptState,
  PurchaseOrderSentVia,
  PurchaseOrderState,
} from '@shakti/contracts';

// Purchase orders and receipts: the contract values browser code reads (see `contract-values.ts`).

// U2 purchase orders
/** A purchase order's states, in the order the machine moves through them. */
export const PURCHASE_ORDER_STATES = [
  'draft',
  'approved',
  'sent',
  'partially_received',
  'received',
  'closed',
  'cancelled',
] as const satisfies readonly PurchaseOrderState[];

/** How a purchase order reached its vendor. */
export const PURCHASE_ORDER_SENT_VIA = [
  'email',
  'by_hand',
] as const satisfies readonly PurchaseOrderSentVia[];

/**
 * The states a purchase order's PDF prints in once the order was approved
 * (`purchaseOrderPdfVersion` in the contracts): never a draft.
 */
export const PURCHASE_ORDER_PRINTED_STATES = [
  'approved',
  'sent',
  'partially_received',
  'received',
  'closed',
  'cancelled',
] as const satisfies readonly PurchaseOrderState[];

/** A goods receipt's states. */
export const GOODS_RECEIPT_STATES = [
  'posted',
  'reversed',
] as const satisfies readonly GoodsReceiptState[];
