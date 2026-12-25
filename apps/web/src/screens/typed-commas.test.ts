import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { paiseFromRupees } from './agents';
import { curveNumber, kitQuantity, purchaseFactor, specNumber } from './catalogue';
import { creditDaysFromTyped } from './dealer-credit';
import { twoDecimals } from './finance';
import { moneyFromTyped } from './typed-money';
import { parseTargetValue } from './home';
import { readLevels } from './incentive-rules';
import { quantityFromTyped } from './inventory';
import { boundFromTyped, numberAnswer, quantityFromTyped as costQuantity } from './project-qc';
import { measurement } from './sizing';
import { countedQtyFromTyped } from './stock-counts';
import { lineQty } from './returns';
import { loadFromTyped } from './subsidy';
import { rateFromTyped } from './typed-rate';
import { readTypedPrice } from './typed-price';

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
  "a price on a list's sheet": (typed) => {
    const read = readTypedPrice(typed, null);
    return read.do === 'save' ? read.price : undefined;
  },
  'what a level of an incentive rule pays': (typed) =>
    readLevels([{ id: 1, fromPct: '80', perUnit: typed }]).slabs?.[0]?.perUnit,
  'how many a kit holds': kitQuantity,
  'how much a bought unit holds': purchaseFactor,
  'the load of a connection': loadFromTyped,
  'what comes back, goes back or is left over': (typed) => {
    const read = lineQty(typed, '999999.000');
    return read.kind === 'qty' ? read.qty : undefined;
  },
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

describe('the days a dealer has to pay', () => {
  it('are whole, with the comma of a thousand or none', () => {
    expect(creditDaysFromTyped('45')).toBe(45);
    expect(creditDaysFromTyped(' 1,000 ')).toBe(1000);
    for (const typed of ['1,5', '12,5', ',5', '1,00', '1.5', '10000', '-1', ''])
      expect(creditDaysFromTyped(typed), typed).toBeUndefined();
  });
});

describe('what a box says of a number it cannot take', () => {
  it.each([
    en.agents.admin.capInvalid,
    en.catalogue.curveForm.pointWrong,
    en.catalogue.itemForm.factorWrong,
    en.catalogue.itemForm.numberWrong,
    en.catalogue.kitForm.quantityWrong,
    en.checklists.boundsWrong,
    en.dealerCredit.outstanding.amountInvalid,
    en.dealerCredit.terms.limitInvalid,
    en.expenses.problems.amount,
    en.finance.terms.stepsInvalid,
    en.incentives.rules.form.amountMissing,
    en.loans.create.amountInvalid,
    en.priceMaster.setPrice.priceWrong,
    en.priceMaster.sheet.wrong,
    en.procurement.quoteForm.moqWrong,
    en.procurement.quoteForm.rateWrong,
    en.projects.answer.wrong.load,
    en.projects.costs.quantityWrong,
    en.projects.costs.rateWrong,
    en.projects.qc.numberWrong,
    en.stockValuation.form.valueInvalid,
    en.subsidy.details.loadWrong,
    en.targets.form.valueInvalid,
    en.returns.decide.noNumber,
    en.returns.form.noNumber,
    en.returns.leftoverList.noNumber,
    en.returns.leftovers.noNumber,
    en.warranty.ask.amountWrong,
  ])('shows where the point goes: %s', (sentence) => {
    expect(sentence).toMatch(/\d\.\d|(?:after|with) (?:a|the) point/);
  });
});
