// What Dealer credit keeps in its address, and how a dealer's standing is named
// (docs/01-blueprint.md §8.4). Browser code: types only from the contracts.
import type {
  DealerCreditHistoryDto,
  DealerStandingRowDto,
  DealerStandingSort,
  DealerStandingView,
} from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';
import { withoutCommas } from '@shakti/ui/commas';
import type { Route } from 'next';
import { DEALER_STANDING_VIEWS } from './contract-values';
import { oneOf } from './words';
import { one, searchedFor, type AddressParams } from './sales-lists';

export const DEALER_CREDIT = '/dealer-credit' as Route;

export const dealerHref = (dealer: { entityId: number; accountId: string }): Route =>
  `${DEALER_CREDIT}/${dealer.entityId}/${dealer.accountId}` as Route;

/** The orders the dealers can stand in; the first is the list's own and is not in the address. */
export const DEALER_ORDERS = ['over', 'late', 'name'] as const;
const DIRECTION = { over: 'desc', late: 'desc', name: 'asc' } as const;

/** What the address asks for; anything it does not know is left out. */
export function dealerFilters(params: AddressParams): {
  view: DealerStandingView;
  q?: string;
  sort?: DealerStandingSort;
} {
  const view = one(params, 'view') ?? '';
  const order = one(params, 'order') ?? '';
  const q = searchedFor(params);
  return {
    view: oneOf(DEALER_STANDING_VIEWS, view) ? view : 'attention',
    ...(q === undefined ? {} : { q }),
    ...(oneOf(DEALER_ORDERS, order)
      ? { sort: { column: order, direction: DIRECTION[order] } }
      : {}),
  };
}

/** The same dealers under another view: the company, the search and the order stay. */
export function dealerViewHref(
  view: DealerStandingView,
  params: AddressParams,
  without: readonly string[] = [],
): Route {
  const next = new URLSearchParams({ view });
  for (const name of ['company', 'q', 'order']) {
    const value = without.includes(name) ? undefined : one(params, name);
    if (value !== undefined) next.set(name, value);
  }
  return `${DEALER_CREDIT}?${next.toString()}` as Route;
}

/** The one word for how a dealer stands: the first reason to call, or that there is none. */
export type Standing = DealerStandingRowDto['reasons'][number] | 'fine' | 'none';

export const standingOf = ({
  reasons,
  creditLimit,
}: Pick<DealerStandingRowDto, 'reasons' | 'creditLimit'>): Standing =>
  reasons[0] ?? (creditLimit === null ? 'none' : 'fine');

export const STANDING_TONE: Record<Standing, StatusTone> = {
  over_limit: 'danger',
  overdue: 'danger',
  order_held: 'warning',
  no_limit: 'warning',
  fine: 'success',
  none: 'neutral',
};

/** One entry of the past: a limit with its days, or dues. */
export type EarlierFigure =
  | { kind: 'terms'; entry: DealerCreditHistoryDto['terms'][number] }
  | { kind: 'dues'; entry: DealerCreditHistoryDto['outstanding'][number] };

/** The limits and the dues that were entered, as one story with the newest first. */
export function earlierFigures(history: DealerCreditHistoryDto): EarlierFigure[] {
  return [
    ...history.terms.map((entry) => ({ kind: 'terms' as const, entry })),
    ...history.outstanding.map((entry) => ({ kind: 'dues' as const, entry })),
  ].toSorted((a, b) => b.entry.enteredAt.localeCompare(a.entry.enteredAt));
}

/** The days to pay, typed as a whole number of up to four digits, or undefined. */
export function creditDaysFromTyped(typed: string): number | undefined {
  const plain = withoutCommas(typed) ?? '';
  return /^\d{1,4}$/.test(plain) ? Number(plain) : undefined;
}

/** The history answers this many of each at most. */
export const EARLIER_SHOWN = 50;
