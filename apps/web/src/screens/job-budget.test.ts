import type { JobCostRollupDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { otherCosts, usedOfHundred } from './job-budget';

const job = (material: string, budget: string | null, budgetIncomplete = false) =>
  ({ costs: { material }, budget, budgetIncomplete }) as Pick<
    JobCostRollupDto,
    'budget' | 'budgetIncomplete' | 'costs'
  >;

describe('a job against its budget', () => {
  it('adds up every cost but the material, to the paisa and below nought', () => {
    const costs = { material: '338000.10' } as JobCostRollupDto['costs'];
    expect(otherCosts({ totalCost: '384000.40', costs })).toBe('46000.30');
    // A credit for a warranty part can leave the other costs under nought.
    expect(otherCosts({ totalCost: '337000.10', costs })).toBe('-1000.00');
  });

  it('gives the material for each ₹100 of budget', () => {
    expect(usedOfHundred(job('338000.00', '310000.00'))).toBe(109);
    expect(usedOfHundred(job('0.00', '310000.00'))).toBe(0);
    expect(usedOfHundred(job('310000.00', '310000.00'))).toBe(100);
  });

  it('never writes 100 for a job that is a little over or a little under', () => {
    expect(usedOfHundred(job('310000.01', '310000.00'))).toBe(101);
    expect(usedOfHundred(job('309999.99', '310000.00'))).toBe(99);
  });

  it('has no share for a job without a full budget, or with a budget of nothing', () => {
    expect(usedOfHundred(job('100.00', null))).toBeNull();
    expect(usedOfHundred(job('100.00', '50.00', true))).toBeNull();
    expect(usedOfHundred(job('100.00', '0.00'))).toBeNull();
  });
});
