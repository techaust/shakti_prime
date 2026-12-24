import { describe, expect, it } from 'vitest';
import { byForce, taxView } from './tax';

describe('Settings › Prices and tax', () => {
  it('puts what applies today or later first, and what has ended behind it', () => {
    const rows = [
      { id: 'now', effectiveTo: null },
      { id: 'last day', effectiveTo: '2026-12-24' },
      { id: 'ended', effectiveTo: '2026-12-23' },
      { id: 'ends later', effectiveTo: '2027-03-31' },
    ];
    const { inForce, earlier } = byForce(rows, '2026-12-24');
    expect(inForce.map((r) => r.id)).toEqual(['now', 'last day', 'ends later']);
    expect(earlier.map((r) => r.id)).toEqual(['ended']);
  });

  it('opens on the rates for any address but that of the split', () => {
    expect(taxView('split')).toBe('split');
    expect(taxView('else')).toBe('rates');
    expect(taxView(undefined)).toBe('rates');
  });
});
