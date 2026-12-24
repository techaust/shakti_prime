'use client';

import dynamic from 'next/dynamic';

// The views of a customer's page and of the customers list, each fetched with the page that shows
// it: whoever opens one does not download the others (js-budget.json).
export const OpenView = dynamic(() => import('./open-view').then((m) => m.OpenView));
export const PeopleView = dynamic(() => import('./people-view').then((m) => m.PeopleView));
export const HistoryView = dynamic(() => import('./history-view').then((m) => m.HistoryView));
export const CustomerDocuments = dynamic(() =>
  import('../documents/customer-documents').then((m) => m.CustomerDocuments),
);
export const AccountLoans = dynamic(() =>
  import('../loans/account-loans').then((m) => m.AccountLoans),
);
export const PairsList = dynamic(() => import('../duplicates/pairs-list').then((m) => m.PairsList));
