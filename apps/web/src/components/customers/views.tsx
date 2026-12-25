'use client';

import dynamic from 'next/dynamic';

// The views of a customer's page, each fetched with the address that shows it: whoever opens one
// does not download the others (js-budget.json).
export const OpenView = dynamic(() => import('./open-view').then((m) => m.OpenView));
export const PeopleView = dynamic(() => import('./people-view').then((m) => m.PeopleView));
export const HistoryView = dynamic(() => import('./history-view').then((m) => m.HistoryView));
export const CustomerDocuments = dynamic(() =>
  import('../documents/customer-documents').then((m) => m.CustomerDocuments),
);
export const PapersWanted = dynamic(() =>
  import('../documents/papers-wanted').then((m) => m.PapersWanted),
);
export const AccountLoans = dynamic(() =>
  import('../loans/account-loans').then((m) => m.AccountLoans),
);
/** The row over the history; no other view of the page has one. */
export const HistoryFilters = dynamic(() =>
  import('../shell/list-filters').then((m) => m.ListFilters),
);
