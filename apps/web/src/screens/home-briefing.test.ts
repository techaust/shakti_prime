import { describe, expect, it } from 'vitest';
import { checkHref, saidAbove } from './home-briefing';

const roles = [
  { entityId: 2, roleKey: 'executive' as const },
  { entityId: 3, roleKey: 'general_manager' as const },
];

describe('saidAbove', () => {
  it('knows what a line of that company’s role already says', () => {
    expect(saidAbove('orders_credit_held', 2, roles)).toBe(true);
    expect(saidAbove('orders_credit_held', 3, roles)).toBe(true);
    expect(saidAbove('leads_unassigned', 3, roles)).toBe(true);
    // The Executive's lines do not count the leads nobody owns, so the card says it.
    expect(saidAbove('leads_unassigned', 2, roles)).toBe(false);
    for (const check of ['quotes_expiring', 'eway_lapsing', 'vouchers_waiting'] as const) {
      expect(saidAbove(check, 3, roles)).toBe(false);
    }
  });
});

describe('checkHref', () => {
  const all = { opens: () => true };

  it('opens a page of just the check’s records, and nothing where there is none', () => {
    expect(checkHref('leads_unassigned', 2, all)).toBe('/home?list=leads_without_owner&company=2');
    expect(checkHref('vouchers_waiting', 3, all)).toBe('/finance/reconciliation?company=3');
    expect(checkHref('vouchers_waiting', 3, { opens: () => false })).toBeUndefined();
    expect(checkHref('quotes_expiring', 3, all)).toBeUndefined();
    expect(checkHref('eway_lapsing', 3, all)).toBeUndefined();
  });
});
