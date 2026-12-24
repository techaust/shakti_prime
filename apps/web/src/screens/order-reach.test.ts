import { STAFF_ROLE_KEYS, type Principal, type StaffRoleKey } from '@shakti/contracts';
import { grantsForRole } from '@shakti/db/testing';
import { describe, expect, it } from 'vitest';
import { orderReachOf } from './order-reach';

const as = (roleKey: StaffRoleKey) =>
  orderReachOf({ permissions: grantsForRole(roleKey) } as unknown as Principal);

describe('what a reader has on an order’s page beside the order', () => {
  it('asks for what is paid, and shows it, only for a reader of payments', () => {
    const readers = STAFF_ROLE_KEYS.filter((role) => as(role).readsPayments);
    expect(readers).toContain('accounts');
    expect(readers).toContain('executive');
    for (const role of ['store_manager', 'project_manager', 'inventory_manager'] as const) {
      expect(as(role).readsPayments, role).toBe(false);
    }
  });
});
