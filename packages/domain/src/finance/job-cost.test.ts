import { JOB_COST_TYPES } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  isGstLedger,
  marginShareBp,
  overBudget,
  rollupJobCost,
  rollupJobCosts,
  voucherTaxableValue,
  type GroupedJob,
  type JobBudgetAmount,
  type JobCostInput,
} from './job-cost';

// FN6 (docs/03-roadmap-appendix/phase5.md §8.2, §13): the roll-up's property test against hand
// sums over generated jobs, the margin share at zero revenue, the engineers' rows counting a job in
// each, and the taxable value of Tally vouchers. Amounts are synthetic test values.

/** A small seeded generator (mulberry32), so every run draws the same jobs. */
function generator(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function draw(random: () => number, below: number): number {
  return Math.floor(random() * below);
}

/** A signed amount in paise up to ±₹10 lakh, sometimes negative (a reversal, a credit). */
function amount(random: () => number, negativeShare = 0.2): bigint {
  const paise = BigInt(1 + draw(random, 100_000_000));
  return random() < negativeShare ? -paise : paise;
}

function job(random: () => number): JobCostInput {
  const entries = Array.from({ length: draw(random, 30) }, () => ({
    type: JOB_COST_TYPES[draw(random, JOB_COST_TYPES.length)] ?? 'material',
    amount: amount(random),
  }));
  const budget =
    random() < 0.15
      ? null
      : { amount: BigInt(draw(random, 50_000_000)), uncostedItems: draw(random, 3) };
  const revenue = Array.from({ length: draw(random, 3) }, () => amount(random, 0.3));
  return { entries, budget, revenue };
}

describe('rollupJobCost', () => {
  it('equals the hand sums over 500 generated jobs', () => {
    const random = generator(20261202);
    for (let i = 0; i < 500; i += 1) {
      const input = job(random);
      const r = rollupJobCost(input);
      let total = 0n;
      for (const type of JOB_COST_TYPES) {
        let sum = 0n;
        for (const e of input.entries) if (e.type === type) sum += e.amount;
        expect(r.costs[type]).toBe(sum);
        total += sum;
      }
      let revenue = 0n;
      for (const v of input.revenue) revenue += v;
      expect(r.totalCost).toBe(total);
      expect(r.revenue).toBe(revenue);
      expect(r.margin).toBe(revenue - total);
      expect(r.budget).toBe(input.budget?.amount ?? null);
      expect(r.variance).toBe(
        input.budget === null ? null : r.costs.material - input.budget.amount,
      );
      expect(r.noRevenue).toBe(revenue <= 0n);
      expect(r.credited).toBe(revenue <= 0n && input.revenue.some((v) => v < 0n));
      expect(r.budgetIncomplete).toBe(input.budget === null || input.budget.uncostedItems > 0);
      if (revenue > 0n) {
        // Within half a basis point of the exact share.
        const exact = (Number(revenue - total) * 10_000) / Number(revenue);
        expect(Math.abs((r.marginShareBp ?? Number.NaN) - exact)).toBeLessThanOrEqual(0.5 + 1e-6);
      } else {
        expect(r.marginShareBp).toBeNull();
      }
    }
  });

  it('shows no margin share while revenue is zero or below', () => {
    const none = rollupJobCost({
      entries: [{ type: 'material', amount: 10_000n }],
      budget: { amount: 9_000n, uncostedItems: 0 },
      revenue: [],
    });
    expect(none).toMatchObject({
      revenue: 0n,
      margin: -10_000n,
      marginShareBp: null,
      noRevenue: true,
      credited: false,
      budgetIncomplete: false,
      variance: 1_000n,
    });
    // A sale wholly credited back.
    const credited = rollupJobCost({ entries: [], budget: null, revenue: [50_000n, -50_000n] });
    expect(credited).toMatchObject({
      revenue: 0n,
      marginShareBp: null,
      noRevenue: true,
      credited: true,
    });
    expect(credited.budgetIncomplete).toBe(true);
  });

  it('works a job by hand: a sale less a credit note, every type of cost', () => {
    const r = rollupJobCost({
      entries: [
        { type: 'material', amount: 4_000_000n },
        { type: 'labour', amount: 500_000n },
        { type: 'labour', amount: -500_000n },
        { type: 'labour', amount: 300_000n },
        { type: 'expense', amount: 120_000n },
        { type: 'warranty', amount: 250_000n },
        { type: 'warranty', amount: -200_000n },
        { type: 'other', amount: 30_000n },
      ],
      budget: { amount: 3_800_000n, uncostedItems: 1 },
      revenue: [10_535_714n, -1_000_000n],
    });
    expect(r.costs).toEqual({
      material: 4_000_000n,
      labour: 300_000n,
      expense: 120_000n,
      warranty: 50_000n,
      other: 30_000n,
    });
    expect(r.totalCost).toBe(4_500_000n);
    expect(r.variance).toBe(200_000n);
    expect(r.revenue).toBe(9_535_714n);
    expect(r.margin).toBe(5_035_714n);
    // 5,035,714 / 9,535,714 = 52.81 %.
    expect(r.marginShareBp).toBe(5281);
    expect(r.budgetIncomplete).toBe(true);
  });

  it('rounds the share half away from zero', () => {
    expect(marginShareBp(1n, 20_000n)).toBe(1);
    expect(marginShareBp(-1n, 20_000n)).toBe(-1);
    expect(marginShareBp(-30_000n, 10_000n)).toBe(-30_000);
    expect(marginShareBp(5n, 0n)).toBeNull();
  });
});

describe('overBudget', () => {
  const used = (material: bigint, budget: JobCostInput['budget']) =>
    overBudget(
      rollupJobCost({ entries: [{ type: 'material', amount: material }], budget, revenue: [] }),
    );
  const full = { amount: 1000n, uncostedItems: 0 };

  it('is past the budget by a paisa, not on it', () => {
    expect(used(1001n, full)).toBe(true);
    expect(used(1000n, full)).toBe(false);
    expect(used(0n, full)).toBe(false);
  });

  it('counts material alone', () => {
    const rollup = rollupJobCost({
      entries: [
        { type: 'labour', amount: 5000n },
        { type: 'material', amount: 900n },
      ],
      budget: full,
      revenue: [],
    });
    expect(overBudget(rollup)).toBe(false);
  });

  it('is never said of a job without a full budget', () => {
    expect(used(9999n, null)).toBe(false);
    expect(used(9999n, { amount: 1000n, uncostedItems: 1 })).toBe(false);
  });
});

describe('rollupJobCosts', () => {
  it('adds generated jobs into groups as the hand sums do, each job once per group', () => {
    const random = generator(7);
    const keys = ['a', 'b', 'c', 'd', 'e'];
    const jobs: GroupedJob[] = Array.from({ length: 300 }, () => {
      const groups = Array.from({ length: draw(random, 4) }, () => keys[draw(random, 5)] ?? 'a');
      return { rollup: rollupJobCost(job(random)), groups };
    });
    const out = new Map(rollupJobCosts(jobs).map((g) => [g.key, g]));
    for (const key of keys) {
      const members = jobs.filter((j) => j.groups.includes(key)).map((j) => j.rollup);
      const g = out.get(key);
      if (members.length === 0) {
        expect(g).toBeUndefined();
        continue;
      }
      if (g === undefined) throw new Error(`group ${key} is missing`);
      expect(g.jobs).toBe(members.length);
      for (const type of JOB_COST_TYPES) {
        expect(g.costs[type]).toBe(members.reduce((s, m) => s + m.costs[type], 0n));
      }
      const total = members.reduce((s, m) => s + m.totalCost, 0n);
      const billed = members.filter((m) => m.revenue > 0n);
      const revenue = billed.reduce((s, m) => s + m.revenue, 0n);
      expect(g.totalCost).toBe(total);
      expect(g.revenue).toBe(revenue);
      const margin = revenue - billed.reduce((s, m) => s + m.totalCost, 0n);
      expect(g.margin).toBe(margin);
      const full = members.filter((m) => !m.budgetIncomplete);
      const budget = full.reduce((s, m) => s + (m.budget ?? 0n), 0n);
      const material = full.reduce((s, m) => s + m.costs.material, 0n);
      expect([g.budget, g.budgetedMaterial, g.variance]).toEqual([
        budget,
        material,
        material - budget,
      ]);
      expect(g.jobs - g.noRevenueJobs).toBe(billed.length);
      expect(g.creditedJobs).toBe(members.filter((m) => m.credited).length);
      expect(g.budgetIncompleteJobs).toBe(members.filter((m) => m.budgetIncomplete).length);
      expect(g.marginShareBp).toBe(marginShareBp(margin, revenue));
    }
  });

  it('sets only jobs with a full budget against their budget', () => {
    const material = (amount: bigint, budget: JobBudgetAmount | null) => ({
      rollup: rollupJobCost({ entries: [{ type: 'material', amount }], budget, revenue: [] }),
      groups: ['all'],
    });
    // One job over by 200, one under by 50; one with 100 for some of its items and 5,000,000 of
    // material, and one with no budget at all.
    const [all] = rollupJobCosts([
      material(1_200n, { amount: 1_000n, uncostedItems: 0 }),
      material(450n, { amount: 500n, uncostedItems: 0 }),
      material(5_000_000n, { amount: 100n, uncostedItems: 2 }),
      material(9_000n, null),
    ]);
    expect(all).toMatchObject({
      jobs: 4,
      budget: 1_500n,
      budgetedMaterial: 1_650n,
      variance: 150n,
      budgetIncompleteJobs: 2,
      totalCost: 5_010_650n,
    });
  });

  it('takes the revenue and the margin from the jobs it counts as billed', () => {
    const job = (cost: bigint, revenue: bigint[]) => ({
      rollup: rollupJobCost({ entries: [{ type: 'labour', amount: cost }], budget: null, revenue }),
      groups: ['all'],
    });
    const [all] = rollupJobCosts([
      job(6_000n, [10_000n]),
      job(90_000n, []),
      // Billed and then credited in full: it brought in nothing.
      job(500n, [2_000n, -2_000n]),
      // Credited past what it was billed.
      job(300n, [1_000n, -2_000n]),
    ]);
    expect(all).toMatchObject({
      jobs: 4,
      noRevenueJobs: 3,
      creditedJobs: 2,
      revenue: 10_000n,
      totalCost: 96_800n,
      margin: 4_000n,
      marginShareBp: 4_000,
    });
  });

  it('counts a job in full under each engineer who visited it, so their rows exceed the company', () => {
    const one = rollupJobCost({
      entries: [{ type: 'labour', amount: 1_000n }],
      budget: null,
      revenue: [5_000n],
    });
    const two = rollupJobCost({
      entries: [{ type: 'material', amount: 2_000n }],
      budget: null,
      revenue: [],
    });
    const byEngineer = rollupJobCosts([
      { rollup: one, groups: ['asha', 'ravi', 'asha'] },
      { rollup: two, groups: ['ravi'] },
    ]);
    expect(byEngineer.map((g) => [g.key, g.jobs, g.totalCost, g.revenue])).toEqual([
      ['asha', 1, 1_000n, 5_000n],
      ['ravi', 2, 3_000n, 5_000n],
    ]);
    const [company] = rollupJobCosts([
      { rollup: one, groups: ['company'] },
      { rollup: two, groups: ['company'] },
    ]);
    expect(company?.totalCost).toBe(3_000n);
    expect(byEngineer.reduce((s, g) => s + g.totalCost, 0n)).toBeGreaterThan(3_000n);
  });
});

describe('voucherTaxableValue', () => {
  const entry = (ledgerName: string, amount: string) => ({ ledgerName, amount });

  it('takes CGST and SGST off a sale within the state', () => {
    const value = voucherTaxableValue({
      amount: '118000.00',
      ledgerEntries: [
        entry('Kisan Seva Kendra Bikaner', '118000.00'),
        entry('Sales Solar Pumps 12%', '-105357.14'),
        entry('Output CGST 6%', '-6321.43'),
        entry('Output SGST 6%', '-6321.43'),
      ],
    });
    expect(value).toBe(10_535_714n);
  });

  it('takes IGST off a sale across states, and a cess too', () => {
    expect(
      voucherTaxableValue({
        amount: '113000.00',
        ledgerEntries: [
          entry('Agro Traders Jaipur', '113000.00'),
          entry('Interstate Sales 12%', '-100000.00'),
          entry('igst output', '-12000.00'),
          entry('Compensation Cess', '-1000.00'),
        ],
      }),
    ).toBe(10_000_000n);
  });

  it('reads a credit note the same way, its entries on the other side', () => {
    expect(
      voucherTaxableValue({
        amount: '11800.00',
        ledgerEntries: [
          entry('Kisan Seva Kendra Bikaner', '-11800.00'),
          entry('Sales Returns', '10000.00'),
          entry('CGST', '900.00'),
          entry('SGST', '900.00'),
        ],
      }),
    ).toBe(1_000_000n);
  });

  it('keeps the whole amount when no entry is on a GST ledger', () => {
    expect(
      voucherTaxableValue({
        amount: '50000.00',
        ledgerEntries: [entry('Dealer Account', '50000.00'), entry('Exempt Sales', '-50000.00')],
      }),
    ).toBe(5_000_000n);
  });

  it('never goes below zero', () => {
    expect(
      voucherTaxableValue({ amount: '100.00', ledgerEntries: [entry('IGST 18%', '-500.00')] }),
    ).toBe(0n);
  });

  it('matches the words whole, in any case', () => {
    expect(isGstLedger('Output CGST @ 9%')).toBe(true);
    expect(isGstLedger('sgst-payable')).toBe(true);
    expect(isGstLedger('UTGST Output')).toBe(true);
    expect(isGstLedger('Cess on Coal')).toBe(true);
    expect(isGstLedger('Processing Charges')).toBe(false);
    expect(isGstLedger('Recess Account')).toBe(false);
    expect(isGstLedger('CGSTX Ledger')).toBe(false);
    expect(isGstLedger('Sales 18%')).toBe(false);
    expect(isGstLedger('Output CGST', [])).toBe(false);
    expect(isGstLedger('GST (old) paid', ['GST (old)'])).toBe(true);
    expect(isGstLedger('Output CGST', ['GST (old)'])).toBe(false);
  });
});
