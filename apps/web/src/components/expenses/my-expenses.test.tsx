import type { ExpenseClaimDto, ExpenseClaimState, MyExpensesDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { claimHolding } from './claim-lines';
import { ClaimView } from './claim-view';
import { MyExpensesScreen } from './my-expenses-screen';

vi.mock('../../actions/expenses', () => ({}));
vi.mock('../../actions/files', () => ({}));

// My expenses, rendered with the catalogue: every claim of the person's opens, whatever its state;
// one already sent shows its spends, receipts and reason and nothing to change; only one turned
// down is copied, and only until one of the person's claims holds its receipts. The journeys drive the buttons (e2e/expenses.spec.ts, expense-approval.spec.ts).
function render(node: ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {node}
    </NextIntlClientProvider>,
  );
}

const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;

function claim(n: number, state: ExpenseClaimState): ExpenseClaimDto {
  return {
    id: id(n),
    entityId: 1,
    employeeId: id(0xe0),
    state,
    total: '640.50',
    submittedAt: state === 'draft' ? null : '2026-12-21T20:30:00.000Z',
    // 01:30 on 22-12-2026 in India.
    createdAt: '2026-12-21T20:00:00.000Z',
    updatedAt: '2026-12-21T20:30:00.000Z',
    lines: [
      {
        id: id(n * 16 + 1),
        category: 'fuel',
        spentOn: '2026-12-20',
        amount: '600.50',
        description: 'Diesel for the site visit',
        receiptFileId: id(0xf1),
        projectId: id(0xa1),
        overLimit: false,
      },
      {
        id: id(n * 16 + 2),
        category: 'food',
        spentOn: '2026-12-20',
        amount: '40.00',
        description: 'Lunch at the site',
        receiptFileId: id(0xf2),
        projectId: id(0xa2),
        overLimit: false,
      },
    ],
  };
}

const STATES = [
  'draft',
  'submitted',
  'manager_approved',
  'approved',
  'rejected',
  'reimbursed',
] as const;

const screen: MyExpensesDto = {
  claims: STATES.map((state, i) => claim(i + 1, state)),
  companies: [1],
  projects: [],
  claimedProjects: [{ id: id(0xa1), entityId: 1, projectNo: 'PRJ/0001' }],
  progress: [],
};

const view = (state: ExpenseClaimState, copiedTo?: ExpenseClaimDto) =>
  render(
    <ClaimView
      claim={claim(9, state)}
      progress={{
        claimId: id(9),
        managerApprovedAt: null,
        approvedAt: null,
        rejectedAt: state === 'rejected' ? '2026-12-22T06:00:00.000Z' : null,
        rejectionReason: state === 'rejected' ? 'The bill is for a personal trip' : null,
        reimbursedAt: null,
      }}
      company={undefined}
      jobs={screen.claimedProjects}
      copiedTo={copiedTo}
      onCopy={() => undefined}
      onOpenCopy={() => undefined}
      onClose={() => undefined}
    />,
  );

describe('My expenses', () => {
  it('opens every claim, by the day it was started in India', () => {
    const html = render(
      <MyExpensesScreen
        initial={screen}
        companies={[{ id: 1, name: 'Shakti Supreme' }]}
        receiptLimit={{ contentTypes: ['image/png'], maxBytes: 1024 }}
      />,
    );
    // The grid draws each row twice, as a table row and as a phone card.
    const opens = html.match(/aria-label="Open the claim started on 22-12-2026"/g) ?? [];
    expect(opens).toHaveLength(STATES.length * 2);
    expect(html).not.toContain('21-12-2026');
  });

  it('shows a sent claim’s spends, jobs and receipts, with nothing to change', () => {
    const html = view('submitted');
    expect(html).toContain('Claim started on 22-12-2026');
    expect(html).toContain('Waiting for approval');
    expect(html).toContain('Diesel for the site visit');
    expect(html).toContain('₹600.50');
    expect(html).toContain('Job PRJ/0001');
    // A job the person no longer reads is still said to be one.
    expect(html).toContain('A job');
    expect(html).toContain('aria-label="Open receipt for Lunch at the site on 20-12-2026"');
    expect(html).not.toMatch(/<(input|select|textarea)\b/);
  });

  it('offers a copy, with the reason, only for a claim turned down', () => {
    const html = view('rejected');
    expect(html).toContain('Turned down on 22-12-2026: The bill is for a personal trip');
    expect(html).toContain('Copy to a new claim');
    for (const state of ['submitted', 'manager_approved', 'approved', 'reimbursed'] as const) {
      expect(view(state)).not.toContain('Copy to a new claim');
    }
  });

  it('shows the claim that holds the receipts in place of a second copy', () => {
    const html = view('rejected', { ...claim(10, 'submitted'), total: '1234.00' });
    expect(html).toContain('already on your claim of ₹1,234.00, started on 22-12-2026');
    expect(html).toContain('Open that claim');
    expect(html).not.toContain('Copy to a new claim');
    expect(html).not.toContain('copy them to a new claim');
  });

  it('knows which claim holds them: any but one turned down, and never the claim itself', () => {
    const turnedDown = claim(1, 'rejected');
    for (const state of STATES) {
      const other = claim(2, state);
      expect(claimHolding(turnedDown, [turnedDown, other])).toBe(
        state === 'rejected' ? undefined : other,
      );
    }
    const line = { ...claim(3, 'draft').lines[0], receiptFileId: null };
    const noReceipt = { ...claim(3, 'draft'), lines: [line] } as ExpenseClaimDto;
    expect(claimHolding(noReceipt, [noReceipt, { ...noReceipt, id: id(4) }])).toBeUndefined();
  });
});
