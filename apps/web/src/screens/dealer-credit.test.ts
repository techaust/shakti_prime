import { describe, expect, it } from 'vitest';
import {
  dealerFilters,
  dealerHref,
  dealerViewHref,
  earlierFigures,
  standingOf,
} from './dealer-credit';

describe('the address of Dealer credit', () => {
  it('opens on the dealers who need attention', () => {
    expect(dealerFilters({})).toEqual({ view: 'attention' });
  });

  it('keeps what it knows and leaves out the rest', () => {
    expect(dealerFilters({ view: 'by_hand', q: ' shree ', order: 'late' })).toEqual({
      view: 'by_hand',
      q: 'shree',
      sort: { column: 'late', direction: 'desc' },
    });
    expect(dealerFilters({ order: 'name' }).sort).toEqual({ column: 'name', direction: 'asc' });
    expect(dealerFilters({ view: 'mine', q: '', order: ['late', 'name'] })).toEqual({
      view: 'attention',
    });
  });

  it('carries the company, the search and the order to another view, and drops what is let go', () => {
    const params = { view: 'all', company: '2', q: 'shree', order: 'name', other: 'x' };
    expect(dealerViewHref('by_hand', params)).toBe(
      '/dealer-credit?view=by_hand&company=2&q=shree&order=name',
    );
    expect(dealerViewHref('all', params, ['company'])).toBe(
      '/dealer-credit?view=all&q=shree&order=name',
    );
  });

  it('names a dealer by the company as well, since one dealer can buy from two', () => {
    expect(dealerHref({ entityId: 2, accountId: 'a' })).toBe('/dealer-credit/2/a');
  });
});

it('names how a dealer stands by the first reason', () => {
  expect(standingOf({ reasons: ['overdue', 'order_held'], creditLimit: '10.00' })).toBe('overdue');
  expect(standingOf({ reasons: [], creditLimit: '10.00' })).toBe('fine');
  expect(standingOf({ reasons: [], creditLimit: null })).toBe('none');
});

it('tells the limits and the dues as one story, the newest first', () => {
  const by = { accountId: 'a', entityId: 1, enteredByName: null };
  const terms = (id: string, enteredAt: string) => ({
    ...by,
    id,
    enteredAt,
    creditLimit: null,
    creditDays: null,
  });
  const story = earlierFigures({
    accountId: 'a',
    entityId: 1,
    terms: [terms('t2', '2026-12-03T00:00:00.000Z'), terms('t1', '2026-12-01T00:00:00.000Z')],
    outstanding: [
      {
        ...by,
        id: 'd1',
        enteredAt: '2026-12-02T00:00:00.000Z',
        outstanding: '5.00',
        oldestUnpaidInvoiceDate: null,
        oldestUnpaidInvoiceNo: null,
        asOf: '2026-12-02',
      },
    ],
  });
  expect(story.map(({ entry }) => entry.id)).toEqual(['t2', 'd1', 't1']);
});
