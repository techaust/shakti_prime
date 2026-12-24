import { describe, expect, it } from 'vitest';
import { paiseFromRupees } from './agents';
import { curveNumber, specNumber } from './catalogue';
import { twoDecimals } from './finance';
import { moneyFromTyped } from './format';
import { parseTargetValue } from './home';
import { quantityFromTyped } from './inventory';
import { rateFromTyped } from './procurement';
import { boundFromTyped, numberAnswer, quantityFromTyped as costQuantity } from './project-qc';
import { measurement } from './sizing';
import { countedQtyFromTyped } from './stock-counts';

const SPEC = { key: 'flow', kind: 'number', min: 0, max: 999999, decimals: 2 } as const;
const ITEM = { key: 'v', label: 'V', kind: 'number', min: null, max: null } as Parameters<
  typeof numberAnswer
>[1];

/** Everything that reads a number a person types and lets commas stand in it. */
const READERS: Readonly<Record<string, (typed: string) => unknown>> = {
  'a price, a payment, a claim': moneyFromTyped,
  "a vendor's rate": rateFromTyped,
  'the figure of a payment': twoDecimals,
  'a spending limit': paiseFromRupees,
  'a target': parseTargetValue,
  'stock adjusted or moved, a reorder level': quantityFromTyped,
  'stock counted': countedQtyFromTyped,
  'the quantity of a charge': costQuantity,
  'an answer of a checklist': (typed) => numberAnswer(typed, ITEM),
  'a bound of a checklist': boundFromTyped,
  'a measurement': measurement,
  'a specification': (typed) => specNumber(typed, SPEC),
  "a pump's curve": (typed) => curveNumber(typed, 10),
};

describe.each(Object.entries(READERS))('%s', (_name, read) => {
  it('takes the commas of thousands', () => {
    expect(read('1,25,000')).toEqual(read('125000'));
    expect(read('1,200.5')).toEqual(read('1200.5'));
    expect(read('125000') ?? undefined).toBeDefined();
  });

  it('never reads a comma typed for a point as nothing', () => {
    for (const typed of ['1,5', '12,5', ',5', '1,20,00', '1,2,3', '1.200,5'])
      expect(read(typed) ?? undefined, typed).toBeUndefined();
  });
});
