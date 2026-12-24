import { SalesOrderStateSchema } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { ORDER_FILTERS, orderFilter, orderFilterInput, ordersHref } from './order-filter';

describe('what the orders list offers to show', () => {
  it('is the orders held for credit first, then every state an order can be in', () => {
    expect(ORDER_FILTERS).toEqual(['held', ...SalesOrderStateSchema.options]);
    for (const state of SalesOrderStateSchema.options) {
      expect(en.orders.state[state]).toBeTruthy();
      expect(orderFilterInput(state)).toEqual({ state });
    }
    expect(orderFilterInput('held')).toEqual({ heldForCredit: true });
    expect(orderFilterInput(undefined)).toEqual({});
  });

  it('opens from an address that names a filter, and on all orders for anything else', () => {
    expect(ordersHref('held')).toBe('/orders?show=held');
    expect(orderFilter('held')).toBe('held');
    expect(orderFilter('invoiced')).toBe('invoiced');
    for (const other of [undefined, '', 'lost', ['held', 'draft']]) {
      expect(orderFilter(other)).toBeUndefined();
    }
  });
});
