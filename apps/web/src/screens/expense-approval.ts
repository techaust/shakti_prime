// FN5 expense approval and reimbursement (docs/03-roadmap-appendix/phase5.md §8.1): the pages'
// addresses, the states' tones, the months Accounts may pay and a run's download, in the screen's
// words. Pure, so the pages, the screens and their tests share them. Amounts go into the file as
// plain numbers, which a spreadsheet adds up.

import type {
  ExpenseCategory,
  ExpenseClaimState,
  ExpenseReimbursementExportDto,
} from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';
import type { Route } from 'next';
import { csvText } from './csv';
import { SEARCH_MIN_CHARS } from './contract-values';
import { isOneOf } from './customers';
import { searchParam, withQuery } from './grown-list';
import { istDay } from './ist';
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

/** The tabs of Expense claims: the claims that wait for the reader, for others, and for payment. */
export const CLAIM_TABS = ['waiting', 'others', 'approved'] as const;
export type ClaimTab = (typeof CLAIM_TABS)[number];

/** The states the filter shows on their own, beside what the tabs hold. */
export const CLAIM_STATES = ['submitted', 'manager_approved', 'rejected', 'reimbursed'] as const;
export type ClaimStateFilter = (typeof CLAIM_STATES)[number];

const EXPENSES_PATH = '/finance/expenses';

/** Where the list stands: a tab, or a state of the filter in its place. */
export interface ClaimsPlace {
  tab: ClaimTab;
  state?: ClaimStateFilter | undefined;
  /** Part of the name of the person who sent the claim. */
  q?: string | undefined;
  show?: string | undefined;
}

type Param = string | string[] | undefined;
const named = <T extends string>(values: readonly T[], value: Param): T | undefined =>
  typeof value === 'string' && isOneOf(values, value) ? value : undefined;

/**
 * The place the address names. `usual` is the tab a person opens on: the claims waiting for one
 * who decides, those to be paid for one who only pays.
 */
export function claimsPlace(query: Readonly<Record<string, Param>>, usual: ClaimTab): ClaimsPlace {
  return {
    tab: named(CLAIM_TABS, query.view) ?? usual,
    state: named(CLAIM_STATES, query.state),
    q: searchParam(query.q, SEARCH_MIN_CHARS),
    show: typeof query.show === 'string' ? query.show : undefined,
  };
}

/** The state an address from before the tabs named as its view (`?view=rejected`). */
export function stateAsView(view: Param): ClaimStateFilter | undefined {
  return named(CLAIM_STATES, view);
}

const inAddress = (company: string | undefined, place: ClaimsPlace) => ({
  company,
  view: place.state === undefined ? place.tab : undefined,
  state: place.state,
  q: place.q,
  show: place.show,
});

/** The list at a place, for a company the address has to name or not (`MoneyCompany.param`). */
export function expenseClaimsHref(company: string | undefined, place: ClaimsPlace): Route {
  return withQuery(EXPENSES_PATH, inAddress(company, place));
}

/** One claim's page, which leads back to the place it was opened from. */
export function expenseClaimHref(
  company: string | undefined,
  claimId: string,
  place: ClaimsPlace,
): Route {
  return withQuery(`${EXPENSES_PATH}/${claimId}`, inAddress(company, place));
}

/** Pay a month, for a company, with a month chosen when given. */
export function reimbursementsHref(company: string | undefined, month?: string): Route {
  return withQuery(`${EXPENSES_PATH}/reimbursements`, { company, month });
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

/** A month's file, paid or still to be: a heading row, then a row per claim, each once, in the server's order. */
export function reimbursementCsv(
  file: Pick<ExpenseReimbursementExportDto, 'rows'>,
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

/** The days between two moments by India's calendar: 0 for the same day. */
export function daysApart(from: string, to: Date): number {
  const day = (at: Date) => Date.parse(istDay(at));
  return Math.max(0, Math.round((day(to) - day(new Date(from))) / 86_400_000));
}
