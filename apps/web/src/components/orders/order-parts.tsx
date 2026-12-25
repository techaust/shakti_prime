'use client';

import dynamic from 'next/dynamic';

/**
 * The parts of an order's page that one view or one reader alone has. Each comes with the view that
 * draws it, so that opening an order fetches the scripts of the view that is open and of no other.
 */
export const OrderPaymentsPanel = dynamic(() =>
  import('../finance/order-payments-panel').then((m) => m.OrderPaymentsPanel),
);
export const OrderLoanPanel = dynamic(() =>
  import('../loans/order-loan-panel').then((m) => m.OrderLoanPanel),
);
export const ReservationsPanel = dynamic(() =>
  import('../inventory/reservations-panel').then((m) => m.ReservationsPanel),
);
export const OrderPapers = dynamic(() => import('./order-papers').then((m) => m.OrderPapers));
export const StartProject = dynamic(() =>
  import('../projects/start-project').then((m) => m.StartProject),
);
export const LinesWithTotals = dynamic(() =>
  import('../sales-builder/lines').then((m) => m.LinesWithTotals),
);
/** The same items for whoever packs them and may not read their prices. */
export const ItemsToPack = dynamic(() => import('./items-to-pack').then((m) => m.ItemsToPack));
export const MakeDispatch = dynamic(() =>
  import('../dispatch/make-dispatch').then((m) => m.MakeDispatch),
);
