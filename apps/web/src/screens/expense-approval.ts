// FN5 expense approval and reimbursement (docs/03-roadmap-appendix/phase5.md §8.1): the pages'
// addresses, the states' tones, the months Accounts may pay and a run's download, in the screen's
// words. Pure, so the pages, the screens and their tests share them. Amounts go into the file as
// plain numbers, which a spreadsheet adds up.

import type {
  ExpenseApprovalView,
  ExpenseCategory,
  ExpenseClaimState,
  ExpenseReimbursementExportDto,
} from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';
import type { Route } from 'next';
import { EXPENSE_APPROVAL_VIEWS } from './contract-values';
import { csvText } from './csv';
import { isOneOf } from './customers';
import { monthOf, monthParts, previousMonth } from './stock-valuation';

/** A claim's state as a badge's tone, as My expenses shows it. */
export const EXPENSE_STATE_TONE: Readonly<Record<ExpenseClaimState, StatusTone>> = {
  draft: 'neutral',
  submitted: 'warning',
  manager_approved: 'info',
  approved: 'success',
  rejected: 'danger',
  reimbursed: 'success',
};

/** `/finance/expenses` for a company and view, with the page after `cursor` when given. */
export function expenseClaimsHref(
  entityId: number,
  view: ExpenseApprovalView,
  cursor?: string | null,
): Route {
  const params = new URLSearchParams({ company: String(entityId), view });
  if (cursor !== undefined && cursor !== null) params.set('cursor', cursor);
  return `/finance/expenses?${params.toString()}` as Route;
}

/** One claim's page. */
export function expenseClaimHref(entityId: number, claimId: string): Route {
  return `/finance/expenses/${claimId}?company=${String(entityId)}` as Route;
}

/** The monthly payments of a company, with a month opened to pay when given. */
export function reimbursementsHref(entityId: number, month?: string): Route {
  const params = new URLSearchParams({ company: String(entityId) });
  if (month !== undefined) params.set('month', month);
  return `/finance/expenses/reimbursements?${params.toString()}` as Route;
}

/** The `?view=` of the address when it names a view, else undefined. */
export function viewParam(value: string | string[] | undefined): ExpenseApprovalView | undefined {
  return typeof value === 'string' && isOneOf(EXPENSE_APPROVAL_VIEWS, value) ? value : undefined;
}

/** The `?cursor=` of the address, or null. */
export function cursorParam(value: string | string[] | undefined): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= 80 ? value : null;
}

/** How many months back Accounts may pay, newest first. */
export const PAYABLE_MONTHS = 12;

/** The months over in India that Accounts may pay, the last one first. */
export function payableMonths(current: string): string[] {
  const months: string[] = [];
  let month = current;
  for (let i = 0; i < PAYABLE_MONTHS; i++) {
    month = previousMonth(month);
    months.push(month);
  }
  return months;
}

/** `2026-10` from a month's last day, `2026-10-31`. */
export function monthOfDay(day: string): string {
  const { year, month } = monthParts(day.slice(0, 7));
  return monthOf(year, month);
}

export interface ReimbursementCsvLabels {
  person: string;
  company: string;
  submitted: string;
  approved: string;
  total: string;
  categories: string;
  /** A category's name. */
  category: (key: ExpenseCategory) => string;
}

/** A run's file: a heading row, then a row per claim, each once, in the server's order. */
export function reimbursementCsv(
  file: ExpenseReimbursementExportDto,
  label: ReimbursementCsvLabels,
): string {
  return csvText([
    [label.person, label.company, label.submitted, label.approved, label.total, label.categories],
    ...file.rows.map((row) => [
      row.person,
      row.company,
      row.submittedOn,
      row.approvedOn,
      row.total,
      row.categories.map(label.category).join('; '),
    ]),
  ]);
}
