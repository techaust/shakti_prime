import type { Route } from 'next';
import { withQuery } from './grown-list';

// The addresses of Tally work (docs/runs/phase7/vs-money.md points 8 to 10): the four screens
// Accounts work Tally's records on, each a tab with an address of its own.

/** The lists on `/finance/reconciliation`: the records to match, and those matched. */
export type RecordsView = 'waiting' | 'matched';

/** Which of the two the address asks for (`?view=matched`). */
export function recordsView(value: string | string[] | undefined): RecordsView {
  return value === 'matched' ? 'matched' : 'waiting';
}

/** The records to match, or those matched, of a company (`company` undefined for the usual one). */
export function recordsHref(
  company: string | undefined,
  view: RecordsView = 'waiting',
  show?: string,
): Route {
  return withQuery('/finance/reconciliation', {
    company,
    view: view === 'matched' ? view : undefined,
    show,
  }) as Route;
}

/** The page that finds the order of one record. */
export function findOrderHref(company: string | undefined, voucherId: string): Route {
  return withQuery(`/finance/reconciliation/${voucherId}`, { company }) as Route;
}

/** The daily checks that wait. */
export function dailyChecksHref(company: string | undefined): Route {
  return withQuery('/tally-checks', { company }) as Route;
}

/** One daily check and the records it found gone. */
export function dailyCheckHref(
  company: string | undefined,
  snapshotId: string,
  show?: string,
): Route {
  return withQuery(`/tally-checks/${snapshotId}`, { company, show }) as Route;
}

/** The months of the month-end stock, or one of them. */
export function monthStockHref(
  company: string | undefined,
  { month, show }: { month?: string; show?: string } = {},
): Route {
  return withQuery('/finance/stock-valuation', { company, month, show }) as Route;
}

/** The form that records a month's stock. */
export function recordStockHref(company: string | undefined, month?: string): Route {
  return withQuery('/finance/stock-valuation/new', { company, month }) as Route;
}
