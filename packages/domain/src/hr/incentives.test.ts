import { toPaise } from '../money/paise';
import { describe, expect, it } from 'vitest';
import {
  decimalToScaled,
  planClose,
  slabAmount,
  splitByOrder,
  type CloseActuals,
  type SlabFacts,
} from './incentives';

// Every rate, target and slab below is a synthetic test value, never a client figure: the engine
// ships with no rule until the company's incentive policy is given (HR-3).

const TWO_SLABS = [
  { fromPct: '50', perUnit: '10.00' },
  { fromPct: '100', perUnit: '20.00' },
];

const facts = (over: Partial<SlabFacts>): SlabFacts => ({
  mode: 'flat',
  slabs: TWO_SLABS,
  target: '10',
  actual: '0',
  ...over,
});

describe('slabAmount', () => {
  it('pays nothing without a monthly target, or with a target of 0', () => {
    expect(slabAmount(facts({ target: null, actual: '12' }))).toEqual({
      outcome: 'no_target',
      amount: '0.00',
      slabPct: null,
      rate: null,
    });
    expect(slabAmount(facts({ target: '0', actual: '12' })).outcome).toBe('no_target');
  });

  it('pays nothing short of the first slab, at its edge it pays', () => {
    expect(slabAmount(facts({ actual: '4' })).outcome).toBe('below_slab');
    expect(slabAmount(facts({ actual: '4.999' })).outcome).toBe('below_slab');
    expect(slabAmount(facts({ actual: '5' }))).toEqual({
      outcome: 'earned',
      amount: '50.00',
      slabPct: '50',
      rate: '10.00',
    });
  });

  it('pays nothing when nothing was counted, even from a slab at 0 %', () => {
    const fromZero = [{ fromPct: '0', perUnit: '5.00' }];
    expect(slabAmount(facts({ slabs: fromZero, actual: '0' })).outcome).toBe('below_slab');
    expect(slabAmount(facts({ slabs: fromZero, actual: '1' })).amount).toBe('5.00');
  });

  it('flat: the slab the month reached sets the rate of every unit', () => {
    expect(slabAmount(facts({ actual: '9' })).amount).toBe('90.00');
    expect(slabAmount(facts({ actual: '10' }))).toMatchObject({
      amount: '200.00',
      slabPct: '100',
      rate: '20.00',
    });
    expect(slabAmount(facts({ actual: '12' })).amount).toBe('240.00');
  });

  it('stepped: each slab pays the units inside it', () => {
    const stepped = (actual: string) => slabAmount(facts({ mode: 'stepped', actual }));
    // 5 units below the first slab pay nothing; 5 to 10 at ₹10; above 10 at ₹20.
    expect(stepped('5').amount).toBe('0.00');
    expect(stepped('8').amount).toBe('30.00');
    expect(stepped('10').amount).toBe('50.00');
    expect(stepped('12')).toMatchObject({ amount: '90.00', slabPct: '100', rate: '20.00' });
  });

  it('takes the slabs in any order and a fractional edge exactly', () => {
    const slabs = [
      { fromPct: '100', perUnit: '3.00' },
      { fromPct: '33.33', perUnit: '1.00' },
    ];
    // The edge of the first slab is 3.333 kW of a 10 kW target.
    expect(slabAmount(facts({ slabs, actual: '3.33' })).outcome).toBe('below_slab');
    expect(slabAmount(facts({ slabs, actual: '3.334' }))).toMatchObject({
      outcome: 'earned',
      slabPct: '33.33',
    });
    // Stepped, 11.5 kW: 3.333 to 10 at ₹1 (₹6.667), 10 to 11.5 at ₹3 (₹4.50): ₹11.167 → ₹11.17.
    expect(slabAmount(facts({ mode: 'stepped', slabs, actual: '11.5' })).amount).toBe('11.17');
  });
});

describe('splitByOrder', () => {
  it('spreads a flat accrual evenly over the orders', () => {
    const orders = ['a', 'b', 'c'].map((orderId) => ({ orderId, units: '1' }));
    expect(splitByOrder(facts({ target: '2', actual: '3' }), orders).map((p) => p.amount)).toEqual([
      '20.00',
      '20.00',
      '20.00',
    ]);
  });

  it('gives the first slab to the first orders in stepped mode', () => {
    const orders = ['a', 'b', 'c', 'd'].map((orderId) => ({ orderId, units: '1' }));
    // A target of 2: the first order reaches 50 %, the second 100 %.
    const parts = splitByOrder(facts({ mode: 'stepped', target: '2', actual: '4' }), orders);
    expect(parts.map((p) => p.amount)).toEqual(['0.00', '10.00', '20.00', '20.00']);
  });

  it('gives the remainder to the last order', () => {
    const slabs = [{ fromPct: '0', perUnit: '1.00' }];
    const orders = [
      { orderId: 'a', units: '0.333' },
      { orderId: 'b', units: '0.333' },
      { orderId: 'c', units: '0.334' },
    ];
    const parts = splitByOrder(facts({ slabs, target: '1', actual: '1' }), orders);
    expect(parts.map((p) => p.amount)).toEqual(['0.33', '0.33', '0.34']);
  });

  it('answers no part for no order, and refuses an amount with nothing to spread on', () => {
    expect(splitByOrder(facts({ actual: '0' }), [])).toEqual([]);
    expect(() => splitByOrder(facts({ actual: '10' }), [])).toThrow();
  });

  it('always sums to the accrual (a seeded property check)', () => {
    // A small linear congruential generator, so every run checks the same 2,000 cases.
    let seed = 20261202;
    const next = (n: number): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    for (let run = 0; run < 2000; run += 1) {
      const slabCount = 1 + next(4);
      const pcts = new Set<number>();
      while (pcts.size < slabCount) pcts.add(next(30000) / 100);
      const slabs = [...pcts].map((p) => ({
        fromPct: p.toFixed(2),
        perUnit: `${String(next(5000))}.${String(next(100)).padStart(2, '0')}`,
      }));
      const orders = Array.from({ length: 1 + next(8) }, (_, i) => ({
        orderId: `o${String(i)}`,
        units: (next(20000) / 1000).toFixed(3),
      }));
      const sum = orders.reduce((s, o) => s + decimalToScaled(o.units, 3), 0n);
      // The month's actual is R1's kW to two decimals, which may differ from the orders' sum.
      const actual = (Number(sum) / 1000).toFixed(2);
      const f = facts({
        mode: next(2) === 0 ? 'flat' : 'stepped',
        slabs,
        target: (1 + next(5000) / 100).toFixed(2),
        actual,
      });
      const total = toPaise(slabAmount(f).amount);
      const parts = splitByOrder(f, orders);
      expect(parts.reduce((s, p) => s + toPaise(p.amount), 0n)).toBe(total);
      for (const p of parts) expect(toPaise(p.amount) >= 0n).toBe(true);
    }
  });
});

describe('planClose', () => {
  const rule = {
    id: 'rule-orders',
    roleKey: 'tele_caller_lc',
    metric: 'orders' as const,
    mode: 'stepped' as const,
    releaseOn: 'order_paid' as const,
    slabs: TWO_SLABS,
  };
  const calls = {
    ...rule,
    id: 'rule-calls',
    metric: 'calls' as const,
    mode: 'flat' as const,
    releaseOn: 'month_confirmed' as const,
  };
  const actuals = new Map<string, CloseActuals>([
    [
      'u1',
      {
        calls: 12,
        qualified: 0,
        orders: 3,
        kw: '0.00',
        counted: [
          { orderId: 'o1', kw: '0' },
          { orderId: 'o2', kw: '0' },
          { orderId: 'o3', kw: '0' },
        ],
      },
    ],
  ]);

  it('accrues each order part, and the month once for calls', () => {
    const rows = planClose(
      [rule, calls],
      [{ userId: 'u1', roleKey: 'tele_caller_lc', targets: { orders: '2', calls: '10' } }],
      actuals,
    );
    expect(rows.map((r) => [r.ruleId, r.orderId, r.measure, r.amount])).toEqual([
      ['rule-orders', 'o1', '1', '0.00'],
      ['rule-orders', 'o2', '1', '10.00'],
      ['rule-orders', 'o3', '1', '20.00'],
      ['rule-calls', null, '12', '240.00'],
    ]);
  });

  it('records why a person earned nothing, and leaves other roles alone', () => {
    const rows = planClose(
      [rule, calls],
      [
        { userId: 'u1', roleKey: 'tele_caller_lc', targets: { calls: '100' } },
        { userId: 'u2', roleKey: 'field_engineer', targets: { orders: '1' } },
      ],
      actuals,
    );
    expect(rows.map((r) => [r.userId, r.ruleId, r.outcome, r.amount, r.orderId])).toEqual([
      ['u1', 'rule-orders', 'no_target', '0.00', null],
      ['u1', 'rule-calls', 'below_slab', '0.00', null],
    ]);
  });
});
