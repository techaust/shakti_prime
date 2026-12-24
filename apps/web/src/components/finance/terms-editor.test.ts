import { describe, expect, it, vi } from 'vitest';

vi.mock('../../actions/finance', () => ({}));
const { changedTerms } = await import('./terms-editor');

type Row = Parameters<typeof changedTerms>[0][number];
const row = (id: number, label: string): Row => ({
  id,
  label,
  kind: 'percent',
  value: '50.00',
  dueRule: 'on_confirmation',
  dueDays: '',
  loanGate: 'none',
});

describe('the changes of the payment terms', () => {
  const before = [row(0, 'Advance'), row(1, 'Balance')];

  it('counts each box that differs, and none put back', () => {
    expect(changedTerms(before, before)).toBe(0);
    expect(changedTerms(before, [{ ...row(0, 'First'), value: '40' }, row(1, 'Balance')])).toBe(2);
    expect(changedTerms(before, [row(0, 'Advance'), row(1, 'Balance')])).toBe(0);
  });

  it('counts a payment added, one removed, and both', () => {
    expect(changedTerms(before, [...before, row(2, '')])).toBe(1);
    expect(changedTerms(before, [row(1, 'Balance')])).toBe(1);
    expect(changedTerms(before, [row(1, 'Balance'), row(2, 'Rest')])).toBe(2);
  });
});
