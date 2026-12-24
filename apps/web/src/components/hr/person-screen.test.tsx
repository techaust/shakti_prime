import type { EmployeeSheetDto, LeaveRequestRowDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { LeaveRequestFields } from './leave-request-form';
import { PersonScreen } from './person-screen';

vi.mock('../../actions/hr', () => ({ cancelLeaving: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

// A person's page and the fields of asking for leave, rendered with the catalogue: HR's "Ask for
// leave" stands on the page of a person on the staff, for a caller who may ask for someone else.
function render(node: ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {node}
    </NextIntlClientProvider>,
  );
}

const CASUAL = { id: '01990000-0000-7000-8000-00000000d501', name: 'Casual' };

const sheet = (
  active: boolean,
  leftOn = active ? null : '2026-11-30',
): EmployeeSheetDto => ({
  employee: {
    id: '01990000-0000-7000-8000-00000000d502',
    entityId: 1,
    userId: null,
    name: 'Mohan Lal',
    phone: null,
    managerId: null,
    shiftId: null,
    office: null,
    joinedOn: '2025-04-01',
    active,
    leftOn,
  },
  phoneShown: false,
  managerName: null,
  shift: null,
  leaveTypes: [CASUAL],
  balances: [],
  requests: [],
  movements: [],
});

const page = (active: boolean, canEdit: boolean) =>
  render(
    <PersonScreen
      sheet={sheet(active)}
      companies={[{ id: 1, name: 'Company' }]}
      canEdit={canEdit}
    />,
  );
const ASK = /<button[^>]*>(?:<span[^>]*>)?Ask for leave</;

describe("asking for leave on a person's page", () => {
  it('is offered to HR for a person on the staff, one with no sign-in included', () => {
    expect(page(true, true)).toMatch(ASK);
  });

  it('is not offered for a person who has left, nor to anyone who may ask only for themselves', () => {
    expect(page(false, true)).not.toMatch(ASK);
    expect(page(true, false)).not.toMatch(ASK);
  });

  it('offers the leave types it is given and says which day is missing', () => {
    const html = render(
      <LeaveRequestFields types={[CASUAL]} missing="to" fieldError={() => undefined} />,
    );
    expect(html).toContain('>Casual</option>');
    expect(html.match(/Type a date as DD-MM-YYYY\./g)).toHaveLength(1);
  });
});

describe('leaving and coming back', () => {
  const BACK = 'Put back on the list';
  it('offers HR Mark as left for a person on the staff, and Put back for one who left', () => {
    expect(page(true, true)).toContain('Mark as left');
    expect(page(true, true)).not.toContain(BACK);
    expect(page(false, true)).toContain(BACK);
    expect(page(false, true)).not.toContain('Mark as left');
  });

  it('shows a last day still to come, with another day and Take it back for HR alone', () => {
    const leaving = (canEdit: boolean) =>
      render(
        <PersonScreen
          sheet={sheet(true, '2027-01-31')}
          companies={[{ id: 1, name: 'Company' }]}
          canEdit={canEdit}
        />,
      );
    const html = leaving(true);
    expect(html).toContain('Leaves on 31-01-2027');
    expect(html).toContain('Until that day is over they work as before.');
    expect(html).toContain('Take it back');
    expect(html).toContain('Change last day');
    expect(html).toMatch(ASK);
    expect(html).not.toContain('Mark as left');
    expect(html).not.toContain(BACK);
    const reader = leaving(false);
    expect(reader).toContain('Leaves on 31-01-2027');
    expect(reader).not.toContain('Take it back');
    expect(reader).not.toContain('Change last day');
  });

  it('offers neither to anyone else', () => {
    for (const active of [true, false]) {
      expect(page(active, false)).not.toContain('Mark as left');
      expect(page(active, false)).not.toContain(BACK);
    }
  });
});

const leave = (over: Partial<LeaveRequestRowDto>): LeaveRequestRowDto => ({
  id: '01990000-0000-7000-8000-00000000d503',
  entityId: 1,
  employeeId: '01990000-0000-7000-8000-00000000d502',
  employeeName: 'Mohan Lal',
  leaveTypeId: CASUAL.id,
  leaveTypeName: CASUAL.name,
  fromDate: '2026-12-07',
  toDate: '2026-12-09',
  days: 3,
  note: 'A wedding',
  state: 'approved',
  decidedAt: '2026-12-01T06:00:00.000Z',
  decisionNote: 'Fine',
  withdrawnAt: null,
  withdrawReason: null,
  approvedToDate: null,
  canTakeBack: false,
  canCancel: false,
  ...over,
});

const withLeave = (over: Partial<LeaveRequestRowDto>, active = true) =>
  render(
    <PersonScreen
      sheet={{ ...sheet(active), requests: [leave(over)] }}
      companies={[{ id: 1, name: 'Company' }]}
      canEdit={false}
    />,
  );
const button = (label: string) => new RegExp(`<button[^>]*aria-label="${label}"`);
const CANCEL = button('Cancel leave from 07-12-2026');
const TAKE_BACK = button('Take back the leave from 07-12-2026');

describe("a leave on a person's page", () => {
  it('offers Cancel leave where the read says so, for a person who has left too', () => {
    for (const active of [true, false]) {
      const html = withLeave({ canCancel: true }, active);
      expect(html).toMatch(CANCEL);
      expect(html).not.toMatch(TAKE_BACK);
    }
  });

  it('offers Take back on a waiting one where the read says so', () => {
    const html = withLeave({ state: 'requested', canTakeBack: true });
    expect(html).toMatch(TAKE_BACK);
    expect(html).not.toMatch(CANCEL);
  });

  it('offers neither, and no column for them, to anyone else', () => {
    const html = withLeave({});
    expect(html).not.toMatch(CANCEL);
    expect(html).not.toMatch(TAKE_BACK);
    expect(html).not.toContain('Actions');
  });

  it('tells leave taken back while it waited from approved leave that was cancelled', () => {
    expect(withLeave({ state: 'cancelled' })).toContain('Taken back');
    const cancelled = withLeave({
      state: 'cancelled',
      withdrawnAt: '2026-12-05T06:00:00.000Z',
      withdrawReason: 'The wedding moved',
      approvedToDate: '2026-12-09',
    });
    expect(cancelled).toContain('Cancelled');
    expect(cancelled).not.toContain('Taken back');
    expect(cancelled).toContain('The wedding moved');
  });

  it('says of leave cut short to when it was, and why', () => {
    expect(
      withLeave({
        toDate: '2026-12-07',
        days: 1,
        withdrawnAt: '2026-12-05T06:00:00.000Z',
        withdrawReason: 'Back at work',
        approvedToDate: '2026-12-09',
      }),
    ).toContain(
      'Ended early, it was to <span class="whitespace-nowrap">09-12-2026</span>. Back at work',
    );
  });

  it('keeps the dates, and the days, on one line', () => {
    const html = withLeave({});
    expect(html).toContain('whitespace-nowrap">07-12-2026 to 09-12-2026<');
    expect(html).toContain('whitespace-nowrap">3 days<');
  });
});
