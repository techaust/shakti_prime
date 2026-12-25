import { describe, expect, it } from 'vitest';
import { taxByRate, type RatedLine } from './tax-by-rate';

const line = (over: Partial<RatedLine>): RatedLine => ({
  taxRatePct: '5.00',
  goodsRatePct: null,
  servicesRatePct: null,
  taxableValue: '100.00',
  cgst: '2.50',
  sgst: '2.50',
  igst: '0.00',
  ...over,
});
const eighteen = { taxRatePct: '18.00', cgst: '9.00', sgst: '9.00' };
const contract = {
  taxRatePct: null,
  goodsRatePct: '12.00',
  servicesRatePct: '18.00',
  cgst: '6.90',
  sgst: '6.90',
};

describe('taxByRate', () => {
  it('adds the lines of one rate into one row, the lowest rate first', () => {
    expect(
      taxByRate([line(eighteen), line({}), line({ ...eighteen, taxableValue: '0.05' })]),
    ).toEqual([
      line({}),
      line({ ...eighteen, taxableValue: '100.05', cgst: '18.00', sgst: '18.00' }),
    ]);
  });

  it('keeps a works contract as a row of its own, under both its rates and last', () => {
    expect(
      taxByRate([line(contract), line(eighteen), line({ ...eighteen, taxRatePct: '12.00' })]),
    ).toEqual([line({ ...eighteen, taxRatePct: '12.00' }), line(eighteen), line(contract)]);
  });

  it('tells a line without tax from a line at another rate, and reads 5 and 5.00 as one rate', () => {
    const free = { taxRatePct: '0.00', cgst: '0.00', sgst: '0.00' };
    expect(taxByRate([line(free), line({ taxRatePct: '5' }), line({})])).toEqual([
      line(free),
      line({ taxRatePct: '5', taxableValue: '200.00', cgst: '5.00', sgst: '5.00' }),
    ]);
  });

  it('answers no row for no line', () => {
    expect(taxByRate([])).toEqual([]);
  });
});
