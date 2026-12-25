import { describe, expect, it } from 'vitest';
import {
  cursorParam,
  expenseClaimHref,
  expenseClaimsHref,
  monthOfDay,
  payableMonths,
  reimbursementCsv,
  reimbursementsHref,
  viewParam,
} from './expense-approval';

const CLAIM = '01990000-0000-7000-8000-000000000001';

describe('FN5 expense approval helpers', () => {
  it('names the pages’ addresses', () => {
    expect(expenseClaimsHref(2, 'waiting')).toBe('/finance/expenses?company=2&view=waiting');
    expect(expenseClaimsHref(1, 'approved', 'a|b')).toBe(
      '/finance/expenses?company=1&view=approved&cursor=a%7Cb',
    );
    expect(expenseClaimHref(1, CLAIM)).toBe(`/finance/expenses/${CLAIM}?company=1`);
    expect(reimbursementsHref(3)).toBe('/finance/expenses/reimbursements?company=3');
    expect(reimbursementsHref(3, '2026-10')).toBe(
      '/finance/expenses/reimbursements?company=3&month=2026-10',
    );
  });

  it('reads only a known view and a short cursor from the address', () => {
    expect(viewParam('rejected')).toBe('rejected');
    expect(viewParam('draft')).toBeUndefined();
    expect(viewParam(['waiting'])).toBeUndefined();
    expect(cursorParam('x'.repeat(81))).toBeNull();
    expect(cursorParam('')).toBeNull();
    expect(cursorParam('2026-11-01T00:00:00.000Z|id')).toBe('2026-11-01T00:00:00.000Z|id');
  });

  it('offers the twelve months before the current one, the last first', () => {
    const months = payableMonths('2027-02');
    expect(months).toHaveLength(12);
    expect(months.slice(0, 3)).toEqual(['2027-01', '2026-12', '2026-11']);
    expect(months.at(-1)).toBe('2026-02');
    expect(monthOfDay('2026-10-31')).toBe('2026-10');
  });

  it('writes a run’s file with a heading and one row per claim', () => {
    const csv = reimbursementCsv(
      {
        reimbursement: {
          id: CLAIM,
          entityId: 1,
          monthEnd: '2026-10-31',
          claimCount: 1,
          total: '1430.00',
          createdAt: '2026-11-02T05:00:00.000Z',
        },
        rows: [
          {
            claimId: CLAIM,
            person: 'Neha Saini, office',
            company: 'Shakti Supreme',
            submittedOn: '2026-10-03',
            approvedOn: '2026-10-05',
            total: '1430.00',
            categories: ['food', 'site_purchase'],
          },
        ],
      },
      {
        person: 'Person',
        company: 'Company',
        submitted: 'Sent on',
        approved: 'Approved on',
        total: 'Total',
        categories: 'Spends',
        category: (key) => (key === 'food' ? 'Food' : 'Bought for a site'),
      },
    );
    expect(csv).toBe(
      'Person,Company,Sent on,Approved on,Total,Spends\r\n' +
        '"Neha Saini, office",Shakti Supreme,2026-10-03,2026-10-05,1430.00,Food; Bought for a site\r\n',
    );
  });
});
