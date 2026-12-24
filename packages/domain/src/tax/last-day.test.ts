import type { CompositeRuleRow, PlaceOfSupply, TaxRateRow } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { priceQuote, type PricedSource } from '../sales/quote-pricing';
import { endAfterLastDay, lastDayBefore } from './last-day';
import { resolveRate } from './resolve-rate';

// Every rate here is a made-up value for these cases, never a client figure.
const LAST_DAY = '2027-03-31';

/** The first and the last minute of a day in India. */
const minutes = (day: string) => [
  new Date(`${day}T00:00:00+05:30`),
  new Date(`${day}T23:59:59+05:30`),
];
const HSN = '8541';
const ITEM = '01990000-0000-7000-8000-0000000000e1';
const KIT = '01990000-0000-7000-8000-0000000000e2';
const INTRA: PlaceOfSupply = { stateCode: '08', kind: 'intra', source: 'site' };

/** A rate typed with its last day, and the one that starts the day after. */
function rates(target: Pick<TaxRateRow, 'hsn' | 'itemId'>): TaxRateRow[] {
  return [
    {
      ...target,
      id: '01990000-0000-7000-8000-0000000000e3',
      ratePct: '5.00',
      effectiveFrom: '2026-04-01',
      effectiveTo: endAfterLastDay(LAST_DAY),
    },
    {
      ...target,
      id: '01990000-0000-7000-8000-0000000000e4',
      ratePct: '18.00',
      effectiveFrom: '2027-04-01',
      effectiveTo: null,
    },
  ];
}

describe('the last day a person types, and the first day without it that the tables keep', () => {
  it('turns one into the other and back, over months, years and a leap day', () => {
    for (const [lastDay, end] of [
      ['2027-03-31', '2027-04-01'],
      ['2026-12-31', '2027-01-01'],
      ['2028-02-28', '2028-02-29'],
      ['2028-02-29', '2028-03-01'],
      ['2027-02-28', '2027-03-01'],
    ] as const) {
      expect(endAfterLastDay(lastDay)).toBe(end);
      expect(lastDayBefore(end)).toBe(lastDay);
    }
    expect(endAfterLastDay(null)).toBeNull();
    expect(endAfterLastDay(undefined)).toBeNull();
    expect(lastDayBefore(null)).toBeNull();
  });

  it.each([
    ['an HSN code', { hsn: HSN, itemId: null }],
    ['one item', { hsn: null, itemId: ITEM }],
  ])(
    'taxes %s at its rate on its last day, from the first minute to the last',
    (_name, target) => {
      const pct = (on: Date) =>
        resolveRate(rates(target), { hsn: HSN, itemId: ITEM, on }).ratePct;
      for (const on of minutes('2027-03-30')) expect(pct(on)).toBe('5.00');
      for (const on of minutes(LAST_DAY)) expect(pct(on)).toBe('5.00');
      for (const on of minutes('2027-04-01')) expect(pct(on)).toBe('18.00');
    },
  );

  it.each(['item', 'kit'] as const)(
    'taxes a quote for %s by the split on its last day, and by the next one the day after',
    (kind) => {
      const terms = {
        segment: 'residential_rooftop' as const,
        goodsSharePct: '70.00',
        servicesSharePct: '30.00',
        servicesRatePct: '18.00',
      };
      const compositeRules: CompositeRuleRow[] = [
        {
          ...terms,
          id: '01990000-0000-7000-8000-0000000000e5',
          goodsRatePct: '5.00',
          effectiveFrom: '2026-04-01',
          effectiveTo: endAfterLastDay(LAST_DAY),
        },
        {
          ...terms,
          id: '01990000-0000-7000-8000-0000000000e6',
          goodsRatePct: '12.00',
          effectiveFrom: '2027-04-01',
          effectiveTo: null,
        },
      ];
      const source: PricedSource = {
        kind,
        id: kind === 'kit' ? KIT : ITEM,
        sku: 'E1',
        name: 'Rooftop set',
        unit: 'set',
        hsn: kind === 'kit' ? null : HSN,
        price: '1000.00',
      };
      const goods = (on: Date) =>
        priceQuote({
          segment: 'residential_rooftop',
          on,
          supply: INTRA,
          lines: [{ source, qty: '1', worksContract: true }],
          rates: [],
          compositeRules,
        }).lines[0]?.goodsRatePct;
      for (const on of minutes('2027-03-30')) expect(goods(on)).toBe('5.00');
      for (const on of minutes(LAST_DAY)) expect(goods(on)).toBe('5.00');
      for (const on of minutes('2027-04-01')) expect(goods(on)).toBe('12.00');
    },
  );
});
