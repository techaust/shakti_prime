import {
  PAPER_GIVERS,
  PROJECT_WAITING_KINDS,
  SOLD_WAITING_KINDS,
  type SoldWaiting,
} from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { soldWaiting, soldWord, type SoldFacts } from './sold';

const NOW = new Date('2026-12-25T06:00:00Z');
const base: SoldFacts = {
  state: 'active',
  flow: 'standard',
  stepKey: 'install',
  gateState: null,
  loadMissing: false,
  checkState: null,
  checkOwed: false,
  papersCame: false,
  customerPapersMissing: false,
  ourPapersMissing: false,
  customerAsked: false,
  visitKept: false,
  visitBooked: false,
  visitMade: false,
  goods: null,
};
const word = (facts: Partial<SoldFacts>): SoldWaiting => soldWaiting({ ...base, ...facts }, NOW);
const rooftop = (stepKey: string | null, facts: Partial<SoldFacts> = {}) =>
  word({ flow: 'surya_ghar', stepKey, ...facts });

describe('what a project waits for, in the seller’s word', () => {
  it('says each of the words, in the order of the one rule', () => {
    expect(word({ state: 'on_hold', checkState: 'rejected' })).toBe('held');
    expect(rooftop(null)).toBe('subsidy_start');
    expect(rooftop('feasibility', { gateState: 'rejected' })).toBe('our_papers');
    expect(word({ checkState: 'rejected', papersCame: true })).toBe('check');
    expect(word({ checkState: 'submitted' })).toBe('check');
    expect(word({ papersCame: true, customerPapersMissing: true })).toBe('our_papers');
    expect(word({ ourPapersMissing: true })).toBe('our_papers');
    expect(word({ customerPapersMissing: true })).toBe('customer_papers');
    expect(word({ customerPapersMissing: true, ourPapersMissing: true })).toBe('customer_papers');
    expect(rooftop('feasibility', { gateState: 'pending', loadMissing: true })).toBe('our_papers');
    expect(rooftop('feasibility', { gateState: 'pending' })).toBe('our_papers');
    expect(word({ visitKept: true })).toBe('visit_to_arrange');
    expect(word({})).toBe('visit_to_arrange');
    expect(word({ visitBooked: true })).toBe('visit');
    expect(word({ visitMade: true, checkOwed: true })).toBe('check');
    expect(word({ visitMade: true })).toBe('next_step');
    expect(word({ stepKey: null })).toBe('next_step');
    expect(word({ stepKey: 'dispatch', goods: 'waiting' })).toBe('goods');
    expect(word({ stepKey: 'dispatch', goods: 'on_the_way' })).toBe('goods');
    expect(word({ stepKey: 'dispatch', goods: 'arrived' })).toBe('next_step');
    expect(rooftop('portal_registration', { gateState: 'submitted' })).toBe('portal');
    expect(rooftop('feasibility', { gateState: 'submitted' })).toBe('electricity_company');
    // The net meter's own visit comes before the company's answer, as on the project's page.
    expect(rooftop('net_metering', { gateState: 'submitted' })).toBe('visit_to_arrange');
    expect(rooftop('net_metering', { gateState: 'submitted', visitMade: true })).toBe(
      'electricity_company',
    );
    expect(rooftop('dbt_tracking')).toBe('subsidy');
    expect(rooftop('agreement', { customerPapersMissing: true, customerAsked: true })).toBe(
      'customer_papers',
    );
  });

  it('has a word for every kind of the rule, and none it does not use', () => {
    const words = PROJECT_WAITING_KINDS.flatMap((kind) => [
      soldWord({ kind, gate: 'portal_registration', fromCustomer: ['electricity_bill'] }),
      soldWord({ kind, gate: 'feasibility', fromCustomer: [] }),
    ]);
    expect([...new Set(words)].sort()).toEqual([...SOLD_WAITING_KINDS].sort());
  });

  it('stands on the givers of the two papers it hands the rule', () => {
    expect(PAPER_GIVERS.electricity_bill).toBe('customer');
    expect(PAPER_GIVERS.commissioning_report).not.toBe('customer');
  });
});
