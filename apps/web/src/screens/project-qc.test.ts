import type { QcInspectionDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  boundFromTyped,
  costProblemAfterEdit,
  withoutProblem,
  liveInspection,
  mayDecide,
  numberAnswer,
  quantityFromTyped,
  quantityShown,
} from './project-qc';
import { visibleProjectTabs } from './projects';

const VOLTAGE = {
  key: 'voltage',
  label: 'Output voltage',
  kind: 'number',
  min: 200,
  max: 250,
} as const;

function inspection(state: QcInspectionDto['state'], submittedBy = 'a'): QcInspectionDto {
  return {
    id: `${state}-${submittedBy}`,
    entityId: 1,
    projectId: 'p',
    milestoneId: 'm',
    checklistId: 'c',
    checklistVersion: 1,
    items: [],
    state,
    answers: [],
    submittedAt: '2026-11-28T06:30:00.000Z',
    submittedBy,
    decidedAt: null,
    decidedBy: null,
    rejectReason: null,
  };
}

describe('the QC and Costs tabs', () => {
  it('shows the Costs tab only with the cost grant', () => {
    // J4's Subsidy tab is in both; the page leaves it out on a standard project. F3's Survey tab,
    // after the steps, J7's Documents tab and J11's Handover tab are in both.
    expect(visibleProjectTabs(true)).toEqual([
      'milestones',
      'survey',
      'documents',
      'subsidy',
      'qc',
      'costs',
      'handover',
    ]);
    expect(visibleProjectTabs(false)).toEqual([
      'milestones',
      'survey',
      'documents',
      'subsidy',
      'qc',
      'handover',
    ]);
  });

  it('reads a quantity above zero with at most three decimals', () => {
    expect(quantityFromTyped('2.5')).toBe('2.5');
    expect(quantityFromTyped(' 1,000 ')).toBe('1000');
    expect(quantityFromTyped('0')).toBeUndefined();
    expect(quantityFromTyped('1.2345')).toBeUndefined();
    expect(quantityFromTyped('-1')).toBeUndefined();
  });

  it('shows a stored quantity without trailing zeros', () => {
    expect(quantityShown('2.500')).toBe('2.5');
    expect(quantityShown('-1.000')).toBe('-1');
    expect(quantityShown('0.125')).toBe('0.125');
  });

  it('takes a number answer within the item’s bounds only', () => {
    expect(numberAnswer('230', VOLTAGE)).toBe(230);
    expect(numberAnswer('200', VOLTAGE)).toBe(200);
    expect(numberAnswer('250.5', VOLTAGE)).toBeUndefined();
    expect(numberAnswer('about 230', VOLTAGE)).toBeUndefined();
  });

  it('reads a bound as none, a number or nothing usable', () => {
    expect(boundFromTyped('')).toBeNull();
    expect(boundFromTyped('-5.5')).toBe(-5.5);
    expect(boundFromTyped('five')).toBeUndefined();
  });

  it('finds the check that waits or is signed off, and who may decide it', () => {
    const waiting = inspection('submitted', 'a');
    expect(liveInspection([waiting, inspection('rejected')])).toBe(waiting);
    expect(liveInspection([inspection('rejected')])).toBeUndefined();
    expect(mayDecide(waiting, 'b', true)).toBe(true);
    expect(mayDecide(waiting, 'a', true)).toBe(false);
    expect(mayDecide(waiting, 'b', false)).toBe(false);
    expect(mayDecide(inspection('signed_off'), 'b', true)).toBe(false);
  });
});

describe('a form clears a field’s error when that field changes (the prep’s stale errors)', () => {
  it('the cost form clears the changed field’s problem and keeps another’s', () => {
    expect(costProblemAfterEdit('quantityWrong', 'quantity')).toBeUndefined();
    expect(costProblemAfterEdit('rateWrong', 'rate')).toBeUndefined();
    expect(costProblemAfterEdit('contractorMissing', 'vendorId')).toBeUndefined();
    expect(costProblemAfterEdit('rateWrong', 'quantity')).toBe('rateWrong');
    expect(costProblemAfterEdit(undefined, 'rate')).toBeUndefined();
  });

  it('the QC form clears only the changed item’s problem', () => {
    const problems = { voltage: 'numberWrong', panels: 'photoMissing' } as const;
    expect(withoutProblem(problems, 'voltage')).toEqual({ panels: 'photoMissing' });
    expect(withoutProblem(problems, 'earthing')).toEqual(problems);
  });
});
