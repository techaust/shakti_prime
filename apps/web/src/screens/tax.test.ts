import { effectiveOn, endAfterLastDay } from '@shakti/domain';
import { describe, expect, it } from 'vitest';
import { byForce, startsFarAhead, taxView } from './tax';

const TODAY = '2026-12-24';

describe('Settings › Prices and tax', () => {
  it('puts what applies today first, then what is to come, and what has ended behind', () => {
    const rows = [
      { id: 'later', effectiveFrom: '2027-04-01', lastDay: null },
      { id: 'soon', effectiveFrom: '2026-12-25', lastDay: '2027-03-31' },
      { id: 'from today', effectiveFrom: TODAY, lastDay: '2026-12-24' },
      { id: 'last day', effectiveFrom: '2026-04-01', lastDay: TODAY },
      { id: 'open', effectiveFrom: '2026-04-01', lastDay: null },
      { id: 'ended', effectiveFrom: '2026-04-01', lastDay: '2026-12-23' },
    ];
    const { inForce, toCome, earlier } = byForce(rows, TODAY);
    expect(inForce.map((r) => r.id)).toEqual(['from today', 'last day', 'open']);
    expect(toCome.map((r) => r.id)).toEqual(['soon', 'later']);
    expect(earlier.map((r) => r.id)).toEqual(['ended']);
  });

  it('says a rate applies on the very days the tax engine takes it', () => {
    for (const lastDay of ['2026-12-23', TODAY, '2026-12-25', null]) {
      for (const effectiveFrom of ['2026-12-22', TODAY, '2026-12-25']) {
        if (lastDay !== null && lastDay < effectiveFrom) continue;
        const { inForce } = byForce([{ effectiveFrom, lastDay }], TODAY);
        expect({ effectiveFrom, lastDay, applies: inForce.length === 1 }).toEqual({
          effectiveFrom,
          lastDay,
          applies: effectiveOn({ effectiveFrom, effectiveTo: endAfterLastDay(lastDay) }, TODAY),
        });
      }
    }
  });

  it('asks about a first day more than a year ahead alone', () => {
    expect(startsFarAhead('2926-04-01', TODAY)).toBe(true);
    expect(startsFarAhead('2027-12-25', TODAY)).toBe(true);
    expect(startsFarAhead('2027-12-24', TODAY)).toBe(false);
    expect(startsFarAhead('2017-07-01', TODAY)).toBe(false);
  });

  it('opens on the rates for any address but that of the split', () => {
    expect(taxView('split')).toBe('split');
    expect(taxView('else')).toBe('rates');
    expect(taxView(undefined)).toBe('rates');
  });
});
