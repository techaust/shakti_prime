import type { Route } from 'next';
import { withQuery } from './grown-list';

// The addresses of Tally work (docs/runs/phase7/vs-money.md points 8 to 10): the four screens
// Accounts work Tally's records on, each a tab with an address of its own.

/**
 * The lists on `/finance/reconciliation`: the records to match, those matched, the credit notes to
 * write and the money to give back.
 */
const RECORDS_VIEWS = ['waiting', 'matched', 'credit-notes', 'give-back'] as const;
export type RecordsView = (typeof RECORDS_VIEWS)[number];

/** Which of them the address asks for (`?view=matched`). */
export function recordsView(value: string | string[] | undefined): RecordsView {
  return RECORDS_VIEWS.find((view) => view === value) ?? 'waiting';
}

/** The records to match, or another of the lists, of a company (`company` undefined for the usual one). */
export function recordsHref(
  company: string | undefined,
  view: RecordsView = 'waiting',
  { q, show }: { q?: string | undefined; show?: string } = {},
): Route {
  return withQuery('/finance/reconciliation', {
    company,
    view: view === 'waiting' ? undefined : view,
    q,
    show,
  });
}

/** The page that finds the order of one record. */
export function findOrderHref(company: string | undefined, voucherId: string): Route {
  return withQuery(`/finance/reconciliation/${voucherId}`, { company });
}

/** The page that uses what one receipt left over for another order of its customer. */
export function leftOverHref(company: string | undefined, voucherId: string): Route {
  return withQuery(`/finance/reconciliation/${voucherId}/left-over`, { company });
}

/** The daily checks that wait. */
export function dailyChecksHref(company: string | undefined): Route {
  return withQuery('/tally-checks', { company });
}

/** One daily check and the records it found gone. */
export function dailyCheckHref(
  company: string | undefined,
  snapshotId: string,
  show?: string,
): Route {
  return withQuery(`/tally-checks/${snapshotId}`, { company, show });
}

/** The months of the month-end stock, or one of them. */
export function monthStockHref(
  company: string | undefined,
  { month, show }: { month?: string; show?: string } = {},
): Route {
  return withQuery('/finance/stock-valuation', { company, month, show });
}

/** The form that records a month's stock. */
export function recordStockHref(company: string | undefined, month?: string): Route {
  return withQuery('/finance/stock-valuation/new', { company, month });
}
