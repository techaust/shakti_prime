import type { CountCustomerViewsInput, CustomerView, CustomerWorkDto } from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';
import type { Route } from 'next';
import { ACCOUNT_TYPES, CUSTOMER_SEARCH_MIN_CHARS } from './contract-values';
import { waitTone } from './leads-list';
import { oneOf } from './words';

// The customers list (`/customers`, docs/runs/phase7/vs-customers.md, point 12): what its address
// holds, and how what is open reads. Browser code, so only types come from the contracts.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VIEWS = [
  'with_work',
  'dealers',
  'all',
  'may_be_same',
] as const satisfies readonly CustomerView[];

type Query = Readonly<Record<string, string | string[] | undefined>>;

const one = (value: string | string[] | undefined): string | undefined => {
  const text = (Array.isArray(value) ? value[0] : value)?.trim();
  return text === undefined || text === '' ? undefined : text;
};

/** The customers the list reads at a time: a page a phone gets quickly. */
export const CUSTOMERS_PAGE = 25;

/** The names the list's address uses, in the order it is written. */
export const CUSTOMERS_PARAMS = ['view', 'q', 'with', 'kind'] as const;

/** What an address asks the list for; what it cannot read is as if it were not there. */
export function customersAddress(query: Query): {
  view: CustomerView | undefined;
  filters: CountCustomerViewsInput;
} {
  const view = one(query.view);
  const q = one(query.q);
  const ownerId = one(query.with);
  const kind = one(query.kind);
  return {
    view: view !== undefined && oneOf(VIEWS, view) ? view : undefined,
    filters: {
      ...(q === undefined || q.length < CUSTOMER_SEARCH_MIN_CHARS || q.length > 100 ? {} : { q }),
      ...(ownerId === undefined || !UUID.test(ownerId) ? {} : { ownerId: ownerId.toLowerCase() }),
      // Every dealer is of one kind, so their view asks for no other.
      ...(kind === undefined || view === 'dealers' || !oneOf(ACCOUNT_TYPES, kind)
        ? {}
        : { type: kind }),
    },
  };
}

/** The list at another of its views, with its search and filters kept where the view has them. */
export function customersHref(query: Query, change: Readonly<Record<string, string>>): Route {
  const params = new URLSearchParams();
  const view = change.view ?? one(query.view);
  for (const name of view === 'may_be_same' ? (['view'] as const) : CUSTOMERS_PARAMS) {
    const value = change[name] ?? one(query[name]) ?? '';
    if (value !== '' && !(name === 'kind' && view === 'dealers')) params.set(name, value);
  }
  const rest = params.toString();
  return (rest === '' ? '/customers' : `/customers?${rest}`) as Route;
}

/** How a thing that is open is coloured, a lead's as its own list has it. */
export function workTone(work: CustomerWorkDto): StatusTone {
  switch (work.kind) {
    case 'lead':
      return waitTone(work.waitsFor, false);
    case 'order':
      return work.creditHeld ? 'danger' : work.state === 'draft' ? 'warning' : 'info';
    case 'project':
      return work.state === 'on_hold' ? 'warning' : 'neutral';
  }
}
