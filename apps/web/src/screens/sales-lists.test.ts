import { describe, expect, it } from 'vitest';
import { daysBetween, idOf, one, searchedFor, viewHref } from './sales-lists';

const ID = '01990000-0000-7000-8000-000000000001';

describe('the address of a list of quotes or orders', () => {
  it('gives one value, and none for a name that is missing, empty or there twice', () => {
    expect(one({ view: 'all' }, 'view')).toBe('all');
    for (const view of [undefined, '', ['all', 'sent']])
      expect(one({ view }, 'view')).toBeUndefined();
  });

  it('takes only words the search takes, and only an id where an id stands', () => {
    expect(searchedFor({ q: '  ram ' })).toBe('ram');
    for (const q of ['r', ' r ', 'x'.repeat(81)]) expect(searchedFor({ q })).toBeUndefined();
    expect(idOf({ by: ID }, 'by')).toBe(ID);
    expect(idOf({ by: "x' or 1=1" }, 'by')).toBeUndefined();
  });

  it('keeps the search and whose when another view opens, and drops the rest', () => {
    expect(
      viewHref('/quotes', 'waiting', { q: 'ram lal', by: ID, sort: 'newest', view: 'all' }),
    ).toBe(`/quotes?view=waiting&q=ram+lal&by=${ID}`);
    expect(viewHref('/orders', 'delivered', {})).toBe('/orders?view=delivered');
    // What is shown stays where the view that opens offers it too (`filterOf()`).
    expect(viewHref('/orders', 'all', { q: 'ram', show: 'held' }, 'held')).toBe(
      '/orders?view=all&q=ram&show=held',
    );
  });
});

describe('the days between two moments', () => {
  it('are those of the calendar in India, not of the clock', () => {
    // 23:30 and 00:30 in India.
    expect(daysBetween('2026-12-20T18:00:00.000Z', '2026-12-20T19:00:00.000Z')).toBe(1);
    expect(daysBetween('2026-12-20T19:00:00.000Z', '2026-12-21T18:00:00.000Z')).toBe(0);
    expect(daysBetween('2026-12-22T06:00:00.000Z', '2026-12-20T06:00:00.000Z')).toBe(-2);
  });
});
