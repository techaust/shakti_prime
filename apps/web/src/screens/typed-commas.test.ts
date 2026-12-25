import type { ChecklistItem } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { spendProblems } from '../components/expenses/claim-lines';
import en from '../../messages/en.json';
import { paiseFromRupees } from './agents';
import { curveNumber, kitQuantity, purchaseFactor, readCurve, specNumber } from './catalogue';
import { creditDaysFromTyped } from './dealer-credit';
import { twoDecimals } from './finance';
import { typedTarget } from './target-edits';
import { moneyFromTyped } from './typed-money';
import { readLevels } from './incentive-rules';
import { quantityFromTyped } from './inventory';
import { qualificationInput } from './lead-sources';
import { ruleInput, wholeOrEmpty } from './pipeline-settings';
import { boundFromTyped, numberAnswer, quantityFromTyped as costQuantity } from './project-qc';
import { measurement } from './sizing';
import { countedQtyFromTyped } from './stock-counts';
import { lineQty } from './returns';
import { loadFromTyped } from './subsidy';
import { readTypedPrice } from './typed-price';
import { rateFromTyped } from './typed-rate';

const SPEC = { key: 'flow', kind: 'number', min: 0, max: 999999, decimals: 2 } as const;
const ITEM = { min: null, max: null } as ChecklistItem;

/** Everything that reads a number a person types and lets commas stand in it. */
const READERS: Readonly<Record<string, (typed: string) => unknown>> = {
  'a price, a payment, a claim': moneyFromTyped,
  "a vendor's rate": rateFromTyped,
  'the figure of a payment': twoDecimals,
  'a spending limit': paiseFromRupees,
  'a target': typedTarget,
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
  'a whole number of a pipeline': (typed) => {
    const whole = wholeOrEmpty(typed);
    return Number.isNaN(whole) ? undefined : whole;
  },
  'what comes back, goes back or is left over': (typed) => {
    const read = lineQty(typed, '999999.000');
    return read.kind === 'qty' ? read.qty : undefined;
  },
};

describe.each(Object.entries(READERS))('%s', (name, read) => {
  it('takes the commas of thousands', () => {
    expect(read('1,25,000')).toEqual(read('125000'));
    expect(read('1,200.5')).toEqual(read('1200.5'));
    const plain = read('125000');
    expect(plain ?? undefined).toBeDefined();
    if (name !== 'a spending limit') expect(Number(plain)).toBe(125000);
  });

  it('never reads a comma typed for a point as nothing', () => {
    const others = ['7,5', '12,34', '1,250,000', '0,75', '0,750', '1,', '1.200,50'];
    for (const typed of ['1,5', '12,5', ',5', '1,20,00', '1,2,3', '1.200,5', ...others])
      expect(read(typed) ?? undefined, typed).toBeUndefined();
  });
});

describe('a form of several numbers', () => {
  it('sends a lead’s facts as they are meant, and never ten times one', () => {
    const facts = (typed: string) =>
      qualificationInput(
        {
          entityId: 1,
          opportunityId: '01990000-0000-7000-8000-000000000001',
          pumpDepthFt: null,
          requiredHp: null,
          monthlyBillRupees: null,
          roofAreaSqFt: null,
          sanctionedLoadKw: null,
          discomConsumerNo: null,
          updatedAt: null,
        },
        (fact) => (fact === 'requiredHp' ? typed : ''),
      ).facts;
    expect(facts('1,200')).toEqual({ requiredHp: 1200 });
    // As it was typed: no number, which the command refuses. Nor is 16 what "0x10" says.
    for (const typed of ['7,5', '0x10', '1e3', '7.5 kW']) {
      expect(facts(typed)).toEqual({ requiredHp: typed });
    }
  });

  it('refuses a score rule, a curve and a spend with an unclear comma', () => {
    const rule = { rowId: 'a', factor: 'system_size', unit: 'kw', max: '' } as const;
    const lists = { sourceCodes: [], segments: [], districts: '' };
    expect(ruleInput({ ...rule, ...lists, min: '7,5', points: '1,2' })).toEqual({
      factor: 'system_size',
      match: { unit: 'kw', min: Number.NaN },
      points: Number.NaN,
    });
    const from = { flow: '1,200', head: '40' };
    expect(readCurve([from, { flow: '2,500', head: '30.5' }])).toMatchObject({ ok: true });
    expect(readCurve([from, { flow: '2,500', head: '30,5' }])).toEqual({
      ok: false,
      problem: 'pointWrong',
    });
    const spend = {
      id: 'a',
      category: 'fuel' as const,
      spentOn: '2026-12-01',
      amount: '640,50',
      description: 'Diesel',
      receiptFileId: null,
      projectId: null,
    };
    expect(spendProblems(spend, false)).toEqual(['amount']);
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
    en.returns.decide.noNumber,
    en.returns.form.noNumber,
    en.returns.leftoverList.noNumber,
    en.returns.leftovers.noNumber,
    en.systems.assistant.limitInvalid,
    en.targets.wrong,
    en.warranty.ask.amountWrong,
  ])('shows where the point goes: %s', (sentence) => {
    expect(sentence).toMatch(/\d\.\d|(?:after|with) (?:a|the) point/);
  });
});
