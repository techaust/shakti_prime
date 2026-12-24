import {
  AgeingKindSchema,
  PaymentsDueSortSchema,
  PaymentsDueViewSchema,
  type AgeingKind,
  type PaymentsDueSort,
  type PaymentsDueView,
} from '@shakti/contracts';
import type { Route } from 'next';
import { withQuery } from './grown-list';
import { oneParam } from './money-company';

// Where Payments due stands in the address (`/finance/ageing`): the tab, the search, the filters
// and how far the list has grown. A customer's page carries the same values, so that its way back
// finds the list as it was left.

export const PAYMENTS_DUE_PATH = '/finance/ageing';

type Query = Record<string, string | string[] | undefined>;

export interface PaymentsDuePlace {
  view: PaymentsDueView;
  kind: AgeingKind;
  sort: PaymentsDueSort;
  q: string | undefined;
  show: string | undefined;
}

/** The least letters the search takes, as the query's contract. */
export const PAYMENTS_DUE_SEARCH_LEAST = 3;

export function paymentsDuePlace(query: Query): PaymentsDuePlace {
  const view = PaymentsDueViewSchema.safeParse(query.view);
  const kind = AgeingKindSchema.safeParse(query.kind);
  const sort = PaymentsDueSortSchema.safeParse(query.sort);
  const q = oneParam(query.q)?.slice(0, 80);
  return {
    view: view.success ? view.data : 'long_late',
    kind: kind.success ? kind.data : 'all',
    sort: sort.success ? sort.data : 'oldest',
    q: q !== undefined && q.length >= PAYMENTS_DUE_SEARCH_LEAST ? q : undefined,
    show: oneParam(query.show),
  };
}

/** The place as the address holds it: what the list shows by itself is left out. */
function inAddress(place: PaymentsDuePlace, company: string | undefined) {
  return {
    company,
    view: place.view === 'long_late' ? undefined : place.view,
    q: place.q,
    sort: place.sort === 'oldest' ? undefined : place.sort,
    kind: place.kind === 'all' ? undefined : place.kind,
    show: place.show,
  };
}

/** The list at a place, for a company the address has to name or not (`MoneyCompany.param`). */
export function paymentsDueHref(
  company: string | undefined,
  place: PaymentsDuePlace,
  change: Partial<PaymentsDuePlace> = {},
): Route {
  return withQuery(PAYMENTS_DUE_PATH, inAddress({ ...place, ...change }, company)) as Route;
}

/** What one customer owes, reached from a place of the list. */
export function customerDuesHref(
  company: string | undefined,
  accountId: string,
  place: PaymentsDuePlace,
): Route {
  return withQuery(`${PAYMENTS_DUE_PATH}/${accountId}`, inAddress(place, company)) as Route;
}
