'use client';

import dynamic from 'next/dynamic';

// The parts of an order's page that only some of its readers see, each in a file of its own: a
// person reads the order in full or without its prices, never both, and the Loan and Payments tabs
// and Start project are each one role's. The server draws them with the page, so none appears late.

export const OrderWithoutPricesScreen = dynamic(() =>
  import('./order-without-prices-screen').then((m) => m.OrderWithoutPricesScreen),
);

export const OrderLoanPanel = dynamic(() =>
  import('../loans/order-loan-panel').then((m) => m.OrderLoanPanel),
);

export const OrderPaymentsPanel = dynamic(() =>
  import('../finance/order-payments-panel').then((m) => m.OrderPaymentsPanel),
);

export const OrderRemindersPanel = dynamic(() =>
  import('../finance/order-reminders-panel').then((m) => m.OrderRemindersPanel),
);

export const StartProject = dynamic(() =>
  import('../projects/start-project').then((m) => m.StartProject),
);
