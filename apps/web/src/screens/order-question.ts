// The question the order sheet asks before Approve or Mark sent. A file of its own with no other
// code behind it, since it goes to the browser with the sheet's actions.

import type { PurchaseOrderDto, PurchaseOrderWithRatesDto } from '@shakti/contracts';

/** What the question before Approve or Mark sent names; the total is null for no reader of rates. */
export interface OrderQuestion {
  vendorName: string;
  total: string | null;
  /** When the order was last written, which an approval names. */
  updatedAt: string | null;
}

/** The question for the order as it was just read; undefined when it can no longer be done. */
export function orderQuestion(
  kind: 'approve' | 'sent',
  order: PurchaseOrderDto | PurchaseOrderWithRatesDto,
): OrderQuestion | undefined {
  const rated = 'totals' in order ? order : undefined;
  const open =
    kind === 'sent'
      ? order.state === 'approved'
      : order.state === 'draft' && rated?.approvalHolds.length === 0;
  if (!open) return undefined;
  return {
    vendorName: order.vendorName,
    total: rated?.totals?.grandTotal ?? null,
    updatedAt: order.updatedAt,
  };
}
