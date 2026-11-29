import type { AgeingDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { ageingCsv } from './collections';

const zero = { first: '0.00', second: '0.00', third: '0.00', beyond: '0.00', total: '0.00' };
const AGEING: AgeingDto = {
  entityId: 1,
  kind: 'all',
  asOf: '2026-11-29',
  bucketDays: [30, 60, 90],
  rows: [
    {
      accountId: '01990000-0000-7000-8000-000000000001',
      name: 'Sharma, Pump House',
      dealer: true,
      amounts: { ...zero, first: '12500.00', beyond: '4000.50', total: '16500.50' },
    },
    {
      accountId: '01990000-0000-7000-8000-000000000002',
      name: null,
      dealer: false,
      amounts: { ...zero, second: '800.00', total: '800.00' },
    },
  ],
  totals: {
    first: '12500.00',
    second: '800.00',
    third: '0.00',
    beyond: '4000.50',
    total: '17300.50',
  },
  truncated: false,
};

const LABELS = {
  customer: 'Customer',
  kind: 'Kind',
  buckets: ['0 to 30 days', '31 to 60 days', '61 to 90 days', 'Over 90 days'] as const,
  total: 'Total',
  kindOf: (dealer: boolean) => (dealer ? 'Dealer' : 'Customer'),
  hidden: 'Not shown to you',
  totals: 'All customers',
};

describe('the ageing download', () => {
  it('reads as the screen: a heading, a row per customer and the totals', () => {
    expect(ageingCsv(AGEING, LABELS).split('\r\n')).toEqual([
      'Customer,Kind,0 to 30 days,31 to 60 days,61 to 90 days,Over 90 days,Total',
      '"Sharma, Pump House",Dealer,12500.00,0.00,0.00,4000.50,16500.50',
      'Not shown to you,Customer,0.00,800.00,0.00,0.00,800.00',
      'All customers,,12500.00,800.00,0.00,4000.50,17300.50',
      '',
    ]);
  });

  it('never lets a name be read as a formula', () => {
    const first = AGEING.rows[0];
    if (first === undefined) throw new Error('no row');
    const csv = ageingCsv({ ...AGEING, rows: [{ ...first, name: '=HYPERLINK("x")' }] }, LABELS);
    expect(csv.split('\r\n')[1]?.startsWith(`"'=HYPERLINK(""x"")"`)).toBe(true);
  });
});
