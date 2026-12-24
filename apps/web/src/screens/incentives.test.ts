import type { IncentiveStatementLineDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  incentiveResults,
  incentivesHref,
  isNothing,
  kindParam,
  payeeParam,
  rupeesApart,
  rupeesTogether,
  stuckCommissions,
  waitingOrders,
} from './incentives';

const ID = '01990000-0000-7000-8000-000000000001';
let made = 0;
const line = (over: Partial<IncentiveStatementLineDto>): IncentiveStatementLineDto => ({
  accrualId: `01990000-0000-7000-8000-${String(++made).padStart(12, '0')}`,
  metric: 'orders',
  outcome: 'earned',
  releaseOn: 'order_paid',
  target: '12',
  actual: '14',
  slabPct: '100',
  rate: '250.00',
  measure: '1',
  orderId: ID,
  orderNo: 'SO-1131',
  amount: '250.00',
  state: 'accrued',
  settledByCreditNote: false,
  ...over,
});

describe('the addresses of incentives', () => {
  it('name only what differs from what shows by itself', () => {
    expect(incentivesHref({})).toBe('/hr/incentives');
    expect(incentivesHref({ company: undefined, kind: 'person', q: 'meena' })).toBe(
      '/hr/incentives?q=meena',
    );
    const payee = { kind: 'partner', id: ID } as const;
    const href = incentivesHref({ company: '3', month: '2026-11', payee });
    expect(payeeParam(new URL(href, 'https://example.in').searchParams.get('payee') ?? '')).toEqual(
      payee,
    );
    expect(kindParam('partner')).toBe('partner');
    expect(kindParam('anybody')).toBe('person');
  });
});

describe('amounts', () => {
  it('add up and come apart to the paisa', () => {
    expect(rupeesTogether([])).toBe('0.00');
    expect(rupeesTogether(['0.10', '0.20', '99999999999.70'])).toBe('100000000000.00');
    expect(rupeesApart('22744.00', '20910.00')).toEqual({ went: 'up', by: '1834.00' });
    expect(rupeesApart('0.05', '1.00')).toEqual({ went: 'down', by: '0.95' });
    expect(rupeesApart('5.00', '5')).toEqual({ went: undefined, by: '0.00' });
    expect([isNothing('0.00'), isNothing('0.01')]).toEqual([true, false]);
  });
});

describe('the lines of a statement', () => {
  it('come to one result for each thing counted, with what is paid out of it', () => {
    const results = incentiveResults([
      line({ state: 'released' }),
      line({}),
      line({ state: 'cancelled' }),
      line({ metric: 'calls', outcome: 'below_slab', slabPct: null, rate: null, amount: '0.00' }),
      line({ metric: null }),
    ]);
    expect(results.map((r) => [r.metric, r.outcome])).toEqual([
      ['orders', 'earned'],
      ['calls', 'below_slab'],
    ]);
    expect(results[0]?.steps).toEqual([
      { slabPct: '100', rate: '250.00', earned: '500.00', released: '250.00' },
    ]);
    expect(results[1]?.steps).toEqual([]);
  });

  it('part what a payment still pays out from what none ever will', () => {
    const waits = line({});
    const stuck = line({ metric: null, settledByCreditNote: true });
    const lines = [
      waits,
      stuck,
      line({ metric: null, settledByCreditNote: true, state: 'cancelled' }),
      line({ state: 'released' }),
      line({ metric: 'calls', releaseOn: 'month_confirmed', orderId: null, orderNo: null }),
    ];
    expect(waitingOrders(lines)).toEqual([waits]);
    expect(stuckCommissions(lines)).toEqual([stuck]);
  });
});
