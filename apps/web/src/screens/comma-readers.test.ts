import type { ChecklistItem } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { spendProblems } from '../components/expenses/claim-lines';
import { paiseFromRupees } from './agents';
import { curveNumber, kitQuantity, purchaseFactor, readCurve, specNumber } from './catalogue';
import { twoDecimals } from './finance';
import { parseTargetValue } from './home';
import { readLevels } from './incentive-rules';
import { qualificationInput } from './lead-sources';
import { ruleInput, wholeOrEmpty } from './pipeline-settings';
import { boundFromTyped, numberAnswer, quantityFromTyped } from './project-qc';
import { measurement } from './sizing';
import { moneyFromTyped } from './typed-money';
import { quantityFromTyped as stockQuantity } from './typed-quantity';
import { rateFromTyped } from './typed-rate';

// Every reader of a box that takes commas, over the spellings of docs/runs/phase7/fu-commas.md: a
// comma of thousands is taken, and any other is no number, for the box to say how to write it.

const ITEM = { min: null, max: null } as ChecklistItem;
const SPEC = { key: 'x', kind: 'number', min: 0, max: 9_999_999, decimals: 2 } as const;

const READERS: Readonly<Record<string, (typed: string) => unknown>> = {
  'an amount of money': moneyFromTyped,
  'the figure of a payment term': twoDecimals,
  "an agent's daily limit": (typed) => {
    const paise = paiseFromRupees(typed);
    return typeof paise === 'number' ? paise / 100 : paise;
  },
  'a target': parseTargetValue,
  'a measurement of a sizing': measurement,
  "an item's specification": (typed) => specNumber(typed, SPEC),
  "a pump curve's flow": (typed) => curveNumber(typed, 10),
  "a kit's quantity": kitQuantity,
  'the stock units in a bought unit': purchaseFactor,
  "a project cost's quantity": quantityFromTyped,
  'an answer of a site check': (typed) => numberAnswer(typed, ITEM),
  "a checklist item's range": boundFromTyped,
  'what an incentive pays for one': (typed) =>
    readLevels([{ id: 1, fromPct: '80', perUnit: typed }]).slabs?.[0]?.perUnit,
  'stock adjusted, moved or ordered': stockQuantity,
  "a vendor's rate": rateFromTyped,
  'a whole number of a pipeline': (typed) => {
    const whole = wholeOrEmpty(typed);
    return Number.isNaN(whole) ? undefined : whole;
  },
};

describe.each(Object.entries(READERS))('%s', (_name, read) => {
  it('takes the commas of thousands', () => {
    expect(Number(read('1,200'))).toBe(1200);
    expect(Number(read('1,25,000'))).toBe(125000);
  });

  it('reads no other comma as a number', () => {
    for (const typed of ['7,5', '1,2', '12,34', '1,250,000', '0,75', '0,750', '1,', '1.200,50']) {
      expect(read(typed) ?? undefined, typed).toBeUndefined();
    }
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
    // As it was typed: no number, which the command refuses.
    expect(facts('7,5')).toEqual({ requiredHp: '7,5' });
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
