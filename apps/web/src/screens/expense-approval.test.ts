import { describe, expect, it } from 'vitest';
import {
  claimsPlace,
  daysApart,
  expenseClaimHref,
  expenseClaimsHref,
  monthOfDay,
  payableMonths,
  reimbursementCsv,
  reimbursementsHref,
  stateAsView,
} from './expense-approval';

const CLAIM = '01990000-0000-7000-8000-000000000001';

describe('FN5 expense approval helpers', () => {
  it('names the pages’ addresses, and a company only where the top bar has not', () => {
    expect(expenseClaimsHref(undefined, { tab: 'waiting' })).toBe('/finance/expenses?view=waiting');
    expect(expenseClaimsHref('2', { tab: 'others', show: '2' })).toBe(
      '/finance/expenses?company=2&view=others&show=2',
    );
    expect(expenseClaimsHref('2', { tab: 'waiting', state: 'rejected' })).toBe(
      '/finance/expenses?company=2&state=rejected',
    );
    expect(expenseClaimHref('1', CLAIM, { tab: 'approved' })).toBe(
      `/finance/expenses/${CLAIM}?company=1&view=approved`,
    );
    expect(reimbursementsHref('3')).toBe('/finance/expenses/reimbursements?company=3');
    expect(reimbursementsHref(undefined, '2026-10')).toBe(
      '/finance/expenses/reimbursements?month=2026-10',
    );
  });

  it('reads only a known tab and a known state, and the state an older address had as its view', () => {
    expect(claimsPlace({ view: 'others' }, 'waiting')).toMatchObject({ tab: 'others' });
    expect(claimsPlace({ view: 'draft', state: 'draft' }, 'approved')).toMatchObject({
      tab: 'approved',
      state: undefined,
    });
    expect(claimsPlace({ view: ['others'], state: 'rejected' }, 'waiting')).toMatchObject({
      tab: 'waiting',
      state: 'rejected',
    });
    expect(stateAsView('reimbursed')).toBe('reimbursed');
    expect(['approved', 'waiting', 'draft', undefined].map(stateAsView)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('counts the days a claim has waited by the day in India', () => {
    const now = new Date('2026-12-23T18:40:00.000Z'); // 24-12-2026, 00:10 in India
    expect(daysApart('2026-12-23T18:20:00.000Z', now)).toBe(1);
    expect(daysApart('2026-12-23T18:35:00.000Z', now)).toBe(0);
    expect(daysApart('2026-12-17T05:00:00.000Z', now)).toBe(7);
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
