import { describe, expect, it } from 'vitest';
import { orderBadge, orderViewOf, waitedFor } from './order-list';

describe('the view of the orders the address names', () => {
  it('is what needs a person for nothing, for the held ones and for a word no view has', () => {
    for (const params of [{}, { show: 'held' }, { view: 'open' }, { show: 'nothing' }]) {
      expect(orderViewOf(params)).toBe('attention');
    }
  });

  it('is all orders for an older address that names a state, and the one it names otherwise', () => {
    expect(orderViewOf({ show: 'confirmed' })).toBe('all');
    expect(orderViewOf({ show: 'confirmed', view: 'delivered' })).toBe('delivered');
  });
});

describe('an order in the list', () => {
  it('shows what it waits for before where it stands', () => {
    expect(orderBadge({ state: 'draft', wait: 'credit' })).toEqual({
      tone: 'danger',
      key: 'waits.credit',
    });
    expect(orderBadge({ state: 'cancelled', wait: null }).key).toBe('stands.cancelled');
  });

  it('counts its days from the time kept, and says when that is the confirmation’s', () => {
    const now = '2026-12-20T06:00:00.000Z';
    const since = '2026-12-18T06:00:00.000Z';
    expect(waitedFor({ wait: 'credit', since }, now)).toEqual({ days: 2, since, confirmed: false });
    expect(waitedFor({ wait: 'stock', since }, now)).toMatchObject({ confirmed: true });
    expect(waitedFor({ wait: null, since: null }, now)).toBeUndefined();
    // A clock a minute behind never gives a day less than none.
    expect(waitedFor({ wait: 'ready', since: '2026-12-21T06:00:00.000Z' }, now)?.days).toBe(0);
  });
});
