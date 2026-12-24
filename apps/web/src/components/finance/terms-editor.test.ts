import { MilestoneStepsSchema } from '@shakti/contracts';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../actions/finance', () => ({}));
const { changedTerms, wrongTerms } = await import('./terms-editor');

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

describe('what is wrong with the payment terms', () => {
  const terms = [
    { ...row(0, 'Advance'), value: '40' },
    { ...row(1, 'Balance'), value: '60.00' },
  ];
  const wrong = (rows: readonly Row[]) => Object.fromEntries(wrongTerms(rows));

  it('finds nothing wrong with terms that add up', () => {
    expect(wrong(terms)).toEqual({});
  });

  it('names each box that is wrong, and why', () => {
    const [advance, balance] = terms as [Row, Row];
    expect(
      wrong([
        { ...advance, label: ' ', value: '0' },
        { ...advance, id: 2, kind: 'amount', value: 'ten' },
        { ...balance, dueRule: 'days_after_invoice', dueDays: '2.5' },
      ]),
    ).toEqual({
      '0-label': 'payment_name_invalid',
      '0-value': 'payment_share_invalid',
      '2-value': 'payment_amount_invalid',
      '1-days': 'payment_days_invalid',
    });
    expect(wrong([advance, { ...balance, kind: 'amount', value: '500' }])).toEqual({
      '1-kind': 'last_payment_not_share',
    });
  });

  it('puts a total that is not 100 at the last percentage, once every figure is one', () => {
    const [advance, balance] = terms as [Row, Row];
    expect(wrong([advance, { ...balance, value: '50' }])).toEqual({
      '1-value': 'payment_shares_not_whole',
    });
    expect(wrong([advance, { ...balance, value: '' }])).toEqual({
      '1-value': 'payment_share_invalid',
    });
  });

  it('refuses what the command would refuse, and takes what it would take', () => {
    const step = (r: Row) => ({
      key: `payment_${String(r.id)}`,
      label: r.label,
      percent: r.kind === 'percent' ? r.value : null,
      amount: r.kind === 'amount' ? r.value : null,
      dueRule: r.dueRule,
      dueDays: r.dueDays === '' ? null : Number(r.dueDays),
      loanGate: r.loanGate,
    });
    const first = row(0, 'Advance');
    for (const [rows, reason] of [
      [[first, row(1, 'Balance')], undefined],
      [[row(0, 'A'), row(1, 'Balance')], 'payment_name_invalid'],
      [[{ ...first, value: '0.00' }, row(1, 'Balance')], 'payment_share_invalid'],
      [[{ ...first, kind: 'amount', value: '0.00' }, row(1, 'Balance')], 'payment_amount_invalid'],
      [
        [{ ...first, dueRule: 'days_after_invoice', dueDays: '400' }, row(1, 'Balance')],
        'payment_days_invalid',
      ],
      [[first, { ...row(1, 'Balance'), kind: 'amount' }], 'last_payment_not_share'],
      [[first, { ...row(1, 'Balance'), value: '40.00' }], 'payment_shares_not_whole'],
    ] as const) {
      const parsed = MilestoneStepsSchema.safeParse(rows.map(step));
      expect(parsed.error?.issues.map((i) => i.message)[0]).toBe(reason);
      expect([...wrongTerms(rows).values()][0]).toBe(reason);
    }
  });
});
