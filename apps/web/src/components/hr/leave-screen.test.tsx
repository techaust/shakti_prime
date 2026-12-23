import type { LeaveScreenDto, LeaveToDecideDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { LeaveScreen } from './leave-screen';

vi.mock('../../actions/hr', () => ({
  approveLeave: vi.fn(),
  cancelLeave: vi.fn(),
  getLeaveScreen: vi.fn(),
  rejectLeave: vi.fn(),
  requestLeave: vi.fn(),
}));

// HR › Leave, rendered with the catalogue: whoever asked for a person's leave is told that someone
// else approves it, in place of the button the command would refuse.
const waiting = (canApprove: boolean): LeaveToDecideDto => ({
  id: '01990000-0000-7000-8000-00000000d601',
  entityId: 1,
  employeeId: '01990000-0000-7000-8000-00000000d602',
  employeeName: 'Mohan Lal',
  leaveTypeId: '01990000-0000-7000-8000-00000000d603',
  leaveTypeName: 'Casual',
  fromDate: '2026-12-07',
  toDate: '2026-12-09',
  days: 3,
  note: null,
  state: 'requested',
  decidedAt: null,
  decisionNote: null,
  withdrawnAt: null,
  withdrawReason: null,
  approvedToDate: null,
  canTakeBack: true,
  canCancel: false,
  balance: 9,
  canApprove,
});

function page(canApprove: boolean): string {
  const screen: LeaveScreenDto = {
    own: [],
    leaveTypes: [],
    balances: [],
    requests: [],
    toDecide: [waiting(canApprove)],
  };
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <LeaveScreen initial={screen} companies={[{ id: 1, name: 'Company' }]} canDecide />
    </NextIntlClientProvider>,
  );
}

const APPROVE = /aria-label="Approve Mohan Lal(?:'|&#x27;)s leave"/;
const REJECT = /aria-label="Turn down Mohan Lal(?:'|&#x27;)s leave"/;

describe('a request waiting for a decision', () => {
  it('is approved or turned down by whoever may', () => {
    const html = page(true);
    expect(html).toMatch(APPROVE);
    expect(html).toMatch(REJECT);
    expect(html).not.toContain('someone else approves it');
  });

  it('is not approved by whoever asked for it, who is told who can and may still turn it down', () => {
    const html = page(false);
    expect(html).not.toMatch(APPROVE);
    expect(html).toMatch(REJECT);
    expect(html).toContain(
      'You asked for this leave, so someone else approves it: their Sales Team Lead, the General Manager, another HR Admin or an Executive.',
    );
  });
});
