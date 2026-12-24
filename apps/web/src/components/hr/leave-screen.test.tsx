import type { LeaveRequestRowDto, LeaveScreenDto, LeaveToDecideDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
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
  leftAfter: 6,
  othersAway: { count: 0, names: [] },
  canApprove,
});

const render = (node: ReactNode): string =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {node}
    </NextIntlClientProvider>,
  );

function page(canApprove: boolean): string {
  const screen: LeaveScreenDto = {
    own: [],
    leaveTypes: [],
    balances: [],
    requests: [],
    toDecide: [waiting(canApprove)],
  };
  return render(
    <LeaveScreen initial={screen} companies={[{ id: 1, name: 'Company' }]} canDecide />,
  );
}

const APPROVE = /aria-label="Approve Mohan Lal(?:'|&#x27;)s leave"/;
const REJECT = /aria-label="Turn down Mohan Lal(?:'|&#x27;)s leave"/;

describe('a request waiting for a decision', () => {
  it('is approved or turned down by whoever may', () => {
    const html = page(true);
    expect(html).toMatch(APPROVE);
    expect(html).toMatch(REJECT);
    expect(html).not.toContain('You asked for it');
  });

  it('is not approved by whoever asked for it, who is told who can and may still turn it down', () => {
    const html = page(false);
    expect(html).not.toMatch(APPROVE);
    expect(html).toMatch(REJECT);
    expect(html).toContain('You asked for it, so someone else who approves leave approves it.');
  });
});

/** The row of the person's own list: one for a decision without what only an approver is shown. */
function asOwn(row: LeaveToDecideDto): LeaveRequestRowDto {
  const own: Partial<LeaveToDecideDto> = { ...row };
  delete own.balance;
  delete own.canApprove;
  return own as LeaveRequestRowDto;
}

describe('your own leave', () => {
  const own = (over: Partial<LeaveRequestRowDto>): string => {
    const row = asOwn(waiting(false));
    const screen: LeaveScreenDto = {
      own: [{ id: row.employeeId, entityId: 1, name: row.employeeName }],
      leaveTypes: [],
      balances: [],
      requests: [{ ...row, state: 'approved', decisionNote: 'Fine', ...over }],
      toDecide: [],
    };
    return render(<LeaveScreen initial={screen} companies={[]} canDecide={false} />);
  };

  it('says of leave HR cut short to when it was, and why', () => {
    const html = own({
      toDate: '2026-12-07',
      days: 1,
      withdrawnAt: '2026-12-05T06:00:00.000Z',
      withdrawReason: 'Back at work',
      approvedToDate: '2026-12-09',
    });
    expect(html).toContain('Ended early, it was to 09-12-2026. Back at work');
    expect(html).toContain('>Note<');
    expect(html).not.toContain('Note from the approver');
  });

  it('says why HR cancelled it, and otherwise what the approver said', () => {
    const cancelled = own({
      state: 'cancelled',
      withdrawnAt: '2026-12-05T06:00:00.000Z',
      withdrawReason: 'The wedding moved',
      approvedToDate: '2026-12-09',
    });
    expect(cancelled).toContain('Cancelled');
    expect(cancelled).toContain('The wedding moved');
    expect(own({})).toContain('Fine');
  });

  it('keeps the dates, and the days, on one line', () => {
    const html = own({});
    expect(html).toContain('whitespace-nowrap">07-12-2026 to 09-12-2026<');
    expect(html).toContain('whitespace-nowrap">3 days<');
  });
});
