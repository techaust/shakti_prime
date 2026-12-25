import {
  newId,
  type AttendanceDayDto,
  type ExpenseApprovalLineDto,
  type ExpenseClaimDto,
  type ExpenseClaimProgressDto,
  type LeaveRequestRowDto,
  type LeaveScreenDto,
  type MyAttendanceMonthDto,
  type MyExpensesDto,
  type PermissionGrant,
} from '@shakti/contracts';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { pageMarkup } from '../../../screens/render-page';

// My work, drawn from stand-in answers: what each page says with much, little and nothing on it
// and with a read that failed, which tabs a person has, and where the addresses of before lead.
// The reads and the commands are proved on the database (`leave-reads.test.ts`,
// `attendance-review.test.ts`, `expense-approval.test.ts`).

const caller = vi.hoisted((): { principal: unknown } => ({ principal: undefined }));
const actions = vi.hoisted(() => ({
  attendance: { readMyAttendanceMonth: vi.fn(), listRegularisations: vi.fn() },
  hr: {
    getLeaveScreen: vi.fn(),
    readDaysOff: vi.fn(),
    previewLeave: vi.fn(),
    cancelLeave: vi.fn(),
    requestLeave: vi.fn(),
  },
  expenses: {
    getMyExpenses: vi.fn(),
    createExpenseClaim: vi.fn(),
    updateExpenseClaim: vi.fn(),
    submitExpenseClaim: vi.fn(),
  },
  approval: { readExpenseClaim: vi.fn() },
  incentives: {
    readOwnIncentiveLines: vi.fn(),
    listIncentiveMonths: vi.fn(),
    readIncentiveStatement: vi.fn(),
  },
}));

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found');
  },
  redirect: (to: string) => {
    throw new Error(`to ${to}`);
  },
  usePathname: () => '/my-work',
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next-intl/server', async () => (await import('../../../screens/render-page')).serverWords);
vi.mock('../../../auth/current-principal', () => ({
  currentSession: () =>
    Promise.resolve({
      principal: caller.principal,
      access: {
        entities: [
          { entityId: 1, entityName: 'Shakti Supreme' },
          { entityId: 3, entityName: 'Agro Solar Hub' },
        ],
      },
    }),
}));
vi.mock('../../../actions/attendance', () => actions.attendance);
vi.mock('../../../actions/hr', () => actions.hr);
vi.mock('../../../actions/expenses', () => actions.expenses);
vi.mock('../../../actions/expense-approval', () => actions.approval);
vi.mock('../../../actions/incentives', () => actions.incentives);
vi.mock('../../../actions/files', () => ({ openFile: vi.fn() }));

const { default: OverviewPage } = await import('./page');
const { default: AttendancePage } = await import('./attendance/page');
const { default: LeavePage } = await import('./leave/page');
const { default: AskLeavePage } = await import('./leave/new/page');
const { default: ClaimsPage } = await import('./claims/page');
const { default: ClaimPage } = await import('./claims/[id]/page');
const { default: NewClaimPage } = await import('./claims/new/page');
const { default: IncentivesPage } = await import('./incentives/page');
const { default: OldAttendancePage } = await import('../hr/attendance/page');
const { default: OldExpensesPage } = await import('../expenses/page');

vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T06:00:00.000Z') });
afterAll(() => {
  vi.useRealTimers();
});

const OWN: PermissionGrant[] = [
  { key: 'hr.attendance.record', scope: 'own' },
  { key: 'hr.leave.request', scope: 'own' },
  { key: 'finance.expense.submit', scope: 'own' },
];
const me = newId();
function as(permissions: PermissionGrant[] = OWN, entityIds = [1]): void {
  caller.principal = { id: me, kind: 'user', entityIds, permissions };
}
const ok = <T,>(data: T) => Promise.resolve({ ok: true, data });
const failed = () => Promise.resolve({ ok: false, error: 'internal' });
const asked = (query: Record<string, string> = {}) => ({ searchParams: Promise.resolve(query) });

const employeeId = newId();
const day = (date: string, change: Partial<AttendanceDayDto> = {}): AttendanceDayDto => ({
  date,
  status: 'present',
  dayOff: null,
  presence: 'in',
  marks: [],
  firstInAt: `${date}T03:54:00.000Z`,
  lastOutAt: `${date}T13:00:00.000Z`,
  minutesWorked: 501,
  checkIns: [],
  elsewhere: false,
  waitingRegularisationId: null,
  ...change,
});
const nothingIn = {
  presence: 'not_in' as const,
  firstInAt: null,
  lastOutAt: null,
  minutesWorked: null,
};
const month = (change: Partial<MyAttendanceMonthDto> = {}): MyAttendanceMonthDto => ({
  month: '2026-12',
  records: [{ employeeId, entityId: 1 }],
  employeeId,
  days: [
    day('2026-12-17', { status: 'absent', ...nothingIn }),
    day('2026-12-18', {
      status: 'half_day',
      marks: ['no_check_out'],
      firstInAt: '2026-12-18T04:01:00.000Z',
      lastOutAt: null,
      minutesWorked: null,
    }),
    day('2026-12-20', { status: 'weekly_off', dayOff: 'weekly_off', ...nothingIn }),
    day('2026-12-23', {
      lastOutAt: null,
      minutesWorked: null,
      checkIns: [
        {
          id: newId(),
          type: 'office_in',
          occurredAt: '2026-12-23T03:54:00.000Z',
          needsReview: false,
          review: null,
          withinGeofence: true,
          distanceM: 20,
          placeName: 'Sikar Road office',
          atSite: false,
        },
      ],
    }),
    day('2026-12-25', { status: 'not_due', dayOff: 'holiday', ...nothingIn }),
    day('2026-12-28', { status: 'not_due', dayOff: 'on_leave', ...nothingIn }),
    day('2026-12-29', { status: 'not_due', ...nothingIn }),
  ],
  totals: {
    daysPresent: 17,
    present: 16,
    late: 1,
    halfDays: 1,
    absent: 1,
    // One of them a Sunday inside the leave, which is no working day.
    onLeave: 2,
    holidays: 0,
    weeklyOff: 3,
    waitingReview: 0,
  },
  workingDays: 19,
  leaveDays: 1,
  today: '2026-12-23',
  ...change,
});
const nobody = month({
  records: [],
  employeeId: null,
  days: [],
  totals: null,
  workingDays: null,
  leaveDays: null,
});

const request = (change: Partial<LeaveRequestRowDto> = {}): LeaveRequestRowDto => ({
  id: newId(),
  entityId: 1,
  employeeId,
  leaveTypeId: newId(),
  fromDate: '2026-12-11',
  toDate: '2026-12-11',
  days: 1,
  note: null,
  state: 'approved',
  decidedAt: '2026-12-09T06:00:00.000Z',
  decisionNote: null,
  withdrawnAt: null,
  withdrawReason: null,
  approvedToDate: null,
  employeeName: 'Neha Saini',
  leaveTypeName: 'Casual leave',
  canTakeBack: false,
  canCancel: false,
  ...change,
});
const leaveScreen = (change: Partial<LeaveScreenDto> = {}): LeaveScreenDto => ({
  own: [{ id: employeeId, entityId: 1, name: 'Neha Saini' }],
  left: false,
  leaveTypes: [{ id: newId(), entityId: 1, name: 'Casual leave' }],
  balances: [{ leaveTypeId: newId(), leaveTypeName: 'Casual leave', days: 4, employeeId }],
  requests: [request()],
  toDecide: [],
  ...change,
});

const claimOf = (change: Partial<ExpenseClaimDto> = {}): ExpenseClaimDto => ({
  id: newId(),
  entityId: 1,
  employeeId,
  state: 'submitted',
  total: '640.00',
  submittedAt: '2026-12-22T05:00:00.000Z',
  createdAt: '2026-12-22T05:00:00.000Z',
  updatedAt: '2026-12-22T05:50:00.000Z',
  lines: [
    {
      id: newId(),
      category: 'fuel',
      spentOn: '2026-12-21',
      amount: '640.00',
      description: 'Petrol, visits in Chomu',
      receiptFileId: newId(),
      projectId: null,
      overLimit: false,
    },
  ],
  ...change,
});
const stepsOf = (
  claim: ExpenseClaimDto,
  change: Partial<ExpenseClaimProgressDto> = {},
): ExpenseClaimProgressDto => ({
  claimId: claim.id,
  managerApprovedAt: null,
  approvedAt: null,
  rejectedAt: null,
  rejectionReason: null,
  reimbursedAt: null,
  ...change,
});
const expenses = (change: Partial<MyExpensesDto> = {}): MyExpensesDto => ({
  claims: [],
  companies: [1],
  projects: [],
  claimedProjects: [],
  progress: [],
  toPay: { claims: 0, total: '0.00' },
  ...change,
});
const turnedDown = claimOf({ state: 'rejected', createdAt: '2026-12-14T05:00:00.000Z' });
const turnedDownSteps = stepsOf(turnedDown, {
  rejectedAt: '2026-12-15T05:00:00.000Z',
  rejectionReason: 'The fuel bill could not be read',
});

beforeEach(() => {
  vi.clearAllMocks();
  as();
  actions.attendance.readMyAttendanceMonth.mockReturnValue(ok(month()));
  actions.attendance.listRegularisations.mockReturnValue(ok({ rows: [], nextCursor: null }));
  actions.hr.getLeaveScreen.mockReturnValue(ok(leaveScreen()));
  actions.hr.readDaysOff.mockReturnValue(ok({ days: [] }));
  actions.expenses.getMyExpenses.mockReturnValue(ok(expenses()));
  actions.incentives.readOwnIncentiveLines.mockReturnValue(ok({ any: false }));
});

/** The names of the row of tabs, as links. */
const tabs = (page: string) =>
  [
    ...page.matchAll(
      /<a [^>]*href="(\/my-work[^"]*)"[^>]*>(Overview|Attendance|Leave|Claims|Incentives)</g,
    ),
  ].map(([, , name]) => name);

describe('My work, Overview', () => {
  const overview = async () => pageMarkup(await OverviewPage());

  it('says when the person came in and where, and what waits for them', async () => {
    const draft = claimOf({ state: 'draft', submittedAt: null, total: '740.00' });
    actions.expenses.getMyExpenses.mockReturnValue(
      ok(
        expenses({
          claims: [draft, turnedDown],
          progress: [stepsOf(draft), turnedDownSteps],
          toPay: { claims: 2, total: '2150.00' },
        }),
      ),
    );
    const page = await overview();
    expect(page).toContain('Wednesday 23-12-2026. You came in at 09:24, at Sikar Road office.');
    expect(page).toContain('Friday 18-12-2026 has no check-out');
    expect(page).toContain('Your claim of 14-12-2026 was turned down');
    expect(page).toContain('The fuel bill could not be read. ₹640.00.');
    expect(page).toContain(`/my-work/claims/${draft.id}`);
    expect(page).toContain('17 of 19 days');
    // On leave as the leave page counts it, without the Sunday inside.
    expect(page).toContain('On leave</dt><dd');
    expect(page).not.toContain('2 days');
    expect(page).toContain('4 days');
    expect(page).toContain('₹2,150.00');
  });

  it('says leave, a holiday and a day off on the day itself, never that nobody checked in', async () => {
    const today = async (change: Partial<AttendanceDayDto>) => {
      const days = [day('2026-12-23', { status: 'not_due', ...nothingIn, ...change })];
      actions.attendance.readMyAttendanceMonth.mockReturnValue(ok(month({ days })));
      return overview();
    };
    const cases = [
      [{ presence: 'away', dayOff: 'on_leave' }, 'You are on leave today.'],
      [{ presence: 'day_off', dayOff: 'holiday' }, 'Today is a holiday.'],
      [{ presence: 'day_off', dayOff: 'weekly_off' }, 'Today is your day off.'],
      [
        { presence: 'waiting', dayOff: 'weekly_off' },
        'Today is your day off. Your check-in waits to be accepted.',
      ],
      [
        { presence: 'waiting', dayOff: 'on_leave' },
        'You are on leave today. Your check-in waits to be accepted.',
      ],
      [{ presence: 'later' }, 'Your shift starts later today.'],
    ] as const;
    for (const [change, said] of cases) {
      const page = await today(change);
      expect(page).toContain(`Wednesday 23-12-2026. ${said}`);
      expect(page).not.toContain('You have not checked in yet');
    }
    expect(await today({})).toContain('Wednesday 23-12-2026. You have not checked in yet.');
  });

  it('puts the newest day with nothing recorded there, and counts the others', async () => {
    const absent = (date: string) => day(date, { status: 'absent', ...nothingIn });
    const read = (...dates: string[]) => {
      actions.attendance.readMyAttendanceMonth.mockReturnValue(
        ok(month({ days: dates.map(absent) })),
      );
      return overview();
    };
    const one = await read('2026-12-17');
    expect(one).toContain('Thursday 17-12-2026 counts as absent');
    expect(one).toContain('There is no check-in and no leave.');
    expect(one).toContain('Correct the day, Thursday 17-12-2026');
    expect(one).not.toContain('like this');
    const three = await read('2026-12-15', '2026-12-16', '2026-12-17');
    expect(three).toContain('Thursday 17-12-2026 counts as absent');
    expect(three).not.toContain('Wednesday 16-12-2026 counts as absent');
    expect(three).toContain('href="/my-work/attendance">2 other days</a> are like this.');
  });

  it('reads every company whose staff list has the person, each by its name', async () => {
    const other = newId();
    as(OWN, [1, 3]);
    const records = [
      { employeeId, entityId: 1 },
      { employeeId: other, entityId: 3 },
    ];
    actions.attendance.readMyAttendanceMonth.mockImplementation((input: { employeeId?: string }) =>
      ok(
        input.employeeId === other
          ? month({
              records,
              employeeId: other,
              days: [
                day('2026-12-10', { status: 'absent', ...nothingIn }),
                day('2026-12-21', { marks: ['no_check_out'], lastOutAt: null }),
                day('2026-12-23', { status: 'not_due', ...nothingIn }),
              ],
              workingDays: 21,
            })
          : month({ records }),
      ),
    );
    const page = await overview();
    expect(page).toContain(
      'Wednesday 23-12-2026. Shakti Supreme: You came in at 09:24, at Sikar Road office. ' +
        'Agro Solar Hub: You have not checked in yet.',
    );
    expect(page).toContain('December so far, Shakti Supreme');
    expect(page).toContain('December so far, Agro Solar Hub');
    expect(page).toContain('17 of 19 days');
    expect(page).toContain('17 of 21 days');
    expect(page).toContain('Monday 21-12-2026 has no check-out');
    expect(page).toContain('Agro Solar Hub: Say when you left, so that the day counts right.');
    expect(page).toContain('Shakti Supreme: There is no check-in and no leave.');
    expect(page).toContain('href="/my-work/attendance?company=3">One other day</a> is like this.');
  });

  it('asks nothing of a day the person was in, on leave or off in another company', async () => {
    const elsewhere = { status: 'absent' as const, elsewhere: true, ...nothingIn };
    const days = [day('2026-12-21', elsewhere), day('2026-12-22', elsewhere)];
    actions.attendance.readMyAttendanceMonth.mockReturnValue(ok(month({ days })));
    const page = await overview();
    expect(page).toContain('Nothing waits for you.');
    expect(page).not.toContain('counts as absent');
  });

  it('says plainly that nothing waits, and offers leave and a claim', async () => {
    actions.attendance.readMyAttendanceMonth.mockReturnValue(ok(month({ days: [] })));
    const page = await overview();
    expect(page).toContain('Nothing waits for you.');
    expect(page).toContain('No claim of yours waits to be paid.');
    expect(page).toContain('href="/my-work/leave/new"');
    expect(page).toContain('href="/my-work/claims/new"');
  });

  it('keeps the parts that loaded when one did not', async () => {
    actions.hr.getLeaveScreen.mockReturnValue(failed());
    const page = await overview();
    expect(page).toContain('Try again');
    expect(page).toContain('17 of 19 days');
    actions.hr.getLeaveScreen.mockReturnValue(ok(leaveScreen()));
    actions.attendance.readMyAttendanceMonth.mockReturnValue(failed());
    expect(await overview()).toContain('Casual leave');
  });

  it('tells a person on no staff list whom to ask', async () => {
    actions.attendance.readMyAttendanceMonth.mockReturnValue(ok(nobody));
    actions.hr.getLeaveScreen.mockReturnValue(ok(leaveScreen({ own: [], balances: [] })));
    expect(await overview()).toContain('ask HR to add you');
  });

  it('asks about the month before early in a month', async () => {
    vi.setSystemTime(new Date('2027-01-04T06:00:00.000Z'));
    await overview();
    expect(actions.attendance.readMyAttendanceMonth.mock.calls).toEqual([
      [{ month: '2027-01' }],
      [{ month: '2026-12' }],
    ]);
    vi.setSystemTime(new Date('2026-12-23T06:00:00.000Z'));
  });

  it('has a tab for each thing the person has, and Incentives once there is a line', async () => {
    expect(tabs(await overview())).toEqual(['Overview', 'Attendance', 'Leave', 'Claims']);
    actions.incentives.readOwnIncentiveLines.mockReturnValue(ok({ any: true }));
    expect(tabs(await overview())).toEqual([
      'Overview',
      'Attendance',
      'Leave',
      'Claims',
      'Incentives',
    ]);
    as([{ key: 'finance.expense.submit', scope: 'own' }]);
    actions.incentives.readOwnIncentiveLines.mockReturnValue(failed());
    expect(tabs(await overview())).toEqual(['Overview', 'Claims']);
  });

  it('is not there for somebody with none of it', async () => {
    as([{ key: 'crm.lead.read', scope: 'own' }]);
    await expect(overview()).rejects.toThrow('not found');
  });
});

describe('My work, Attendance', () => {
  const attendance = async (query: Record<string, string> = {}) =>
    pageMarkup(await AttendancePage(asked(query)));

  it('shows the month, the day chosen and the days to look at', async () => {
    const page = await attendance();
    expect(page).toContain('December 2026');
    expect(page).toContain('17 of 19 working days present, 1 on leave, 1 absent.');
    expect(page).toContain('Friday 18-12-2026, no check-out');
    expect(page).toContain('Thursday 17-12-2026, absent');
    // A day to come says what is known of it: a day off, or leave already approved.
    expect(page).toContain('>Friday 25-12-2026, Holiday<');
    expect(page).toContain('>Monday 28-12-2026, On leave<');
    expect(page).toContain('>Tuesday 29-12-2026, Nothing to count yet<');
  });

  it('tells a day accounted for in another company as that, not as an absence', async () => {
    const days = [day('2026-12-22', { status: 'absent', elsewhere: true, ...nothingIn })];
    actions.attendance.readMyAttendanceMonth.mockReturnValue(ok(month({ days })));
    const page = await attendance();
    expect(page).toContain('>Tuesday 22-12-2026, A day in another company<');
    expect(page).toContain('No day of this month needs you.');
    expect(page).not.toContain('Tuesday 22-12-2026, Absent');
  });

  it('says beside a day off that a check-in on it waits', async () => {
    const waits = { ...nothingIn, presence: 'waiting' as const };
    const days = [
      day('2026-12-20', { status: 'weekly_off', dayOff: 'weekly_off', ...waits }),
      day('2026-12-23', { status: 'on_leave', dayOff: 'on_leave', ...waits }),
    ];
    actions.attendance.readMyAttendanceMonth.mockReturnValue(ok(month({ days })));
    const page = await attendance();
    expect(page).toContain('Sunday 20-12-2026, Day off, a check-in waits to be accepted<');
    // The day chosen, today, says so under To know.
    expect(page).toContain('>On leave<');
    expect(page).toContain('>a check-in waits to be accepted<');
  });

  it('says of today that it is leave or a day off, with nothing to correct', async () => {
    const days = [day('2026-12-23', { status: 'not_due', dayOff: 'on_leave', ...nothingIn })];
    actions.attendance.readMyAttendanceMonth.mockReturnValue(ok(month({ days })));
    const page = await attendance();
    expect(page).toContain('>Wednesday 23-12-2026, On leave<');
    expect(page).not.toContain('Nothing to count yet');
    expect(page).not.toContain('Correct the day');
  });

  it('opens on a month of the last twelve, and on this one for any other', async () => {
    actions.attendance.readMyAttendanceMonth.mockReturnValue(ok(month({ month: '2026-11' })));
    await attendance({ month: '2026-11' });
    expect(actions.attendance.readMyAttendanceMonth).toHaveBeenLastCalledWith({ month: '2026-11' });
    await attendance({ month: '2019-01' });
    expect(actions.attendance.readMyAttendanceMonth).toHaveBeenLastCalledWith({ month: '2026-12' });
  });

  it('reads the record of the company chosen, for a person on the staff of two', async () => {
    const other = newId();
    as(OWN, [1, 3]);
    const records = [
      { employeeId, entityId: 1 },
      { employeeId: other, entityId: 3 },
    ];
    actions.attendance.readMyAttendanceMonth.mockReturnValue(ok(month({ records })));
    const correction = {
      id: newId(),
      onDate: '2026-12-10',
      checkInAt: '2026-12-10T04:00:00.000Z',
      checkOutAt: null,
      reason: 'Phone was at home',
      state: 'approved',
      decisionNote: null,
      askedByMe: true,
    };
    actions.attendance.listRegularisations.mockReturnValue(
      ok({ rows: [correction], nextCursor: null }),
    );
    // The corrections are of the company shown, and say which that is.
    expect(await attendance()).toContain('Your corrections, Shakti Supreme');
    expect(actions.attendance.listRegularisations).toHaveBeenLastCalledWith({
      view: 'mine',
      entityId: 1,
      cursor: null,
    });
    actions.attendance.readMyAttendanceMonth.mockImplementation((input: { employeeId?: string }) =>
      ok(month({ records, employeeId: input.employeeId ?? employeeId })),
    );
    expect(await attendance({ company: '3' })).toContain('Your corrections, Agro Solar Hub');
    expect(actions.attendance.listRegularisations).toHaveBeenLastCalledWith({
      view: 'mine',
      entityId: 3,
      cursor: null,
    });
    expect(actions.attendance.readMyAttendanceMonth).toHaveBeenLastCalledWith({
      month: '2026-12',
      employeeId: other,
    });
  });

  it('keeps the month when the corrections did not load', async () => {
    actions.attendance.listRegularisations.mockReturnValue(failed());
    const page = await attendance();
    expect(page).toContain('Try again');
    expect(page).toContain('Days to look at');
  });

  it('tells a person on no staff list whom to ask', async () => {
    actions.attendance.readMyAttendanceMonth.mockReturnValue(ok(nobody));
    expect(await attendance()).toContain('You are not on the staff list');
  });
});

describe('My work, Leave', () => {
  const leave = async (...requests: LeaveRequestRowDto[]) => {
    actions.hr.getLeaveScreen.mockReturnValue(ok(leaveScreen({ requests })));
    return pageMarkup(await LeavePage());
  };

  it('shows what is left and each request with its answer', async () => {
    const page = await leave(
      request({ state: 'requested', decidedAt: null, canTakeBack: true }),
      request({ state: 'rejected', decisionNote: 'Dealer meeting that day.' }),
    );
    expect(page).toContain('Casual leave');
    expect(page).toContain('Waits for an answer');
    expect(page).toContain('Take back');
    expect(page).toContain('Turned down');
    expect(page).toContain('Dealer meeting that day.');
    expect(page).toContain('href="/my-work/leave/new"');
  });

  it('says when leave ended early and to when it was approved', async () => {
    const page = await leave(
      request({
        fromDate: '2026-10-19',
        toDate: '2026-10-20',
        days: 2,
        withdrawnAt: '2026-10-21T06:00:00.000Z',
        withdrawReason: 'Came back early.',
        approvedToDate: '2026-10-23',
      }),
    );
    expect(page).toContain('Ended early on 20-10-2026, it was to 23-10-2026.');
    expect(page).toContain('Came back early.');
    expect(page).toContain('Approved');
  });

  it('says that leave was cancelled after it was approved, when and why', async () => {
    const page = await leave(
      request({
        state: 'cancelled',
        withdrawnAt: '2026-12-10T06:00:00.000Z',
        withdrawReason: 'She was at work that day.',
        approvedToDate: '2026-12-11',
      }),
    );
    expect(page).toContain('Cancelled');
    expect(page).toContain('On 10-12-2026.');
    expect(page).toContain('She was at work that day.');
  });

  it('names no day broken over two lines', async () => {
    const page = await leave(request({ fromDate: '2026-11-02', toDate: '2026-11-03', days: 2 }));
    expect(page).toContain(
      '<time dateTime="2026-11-02" class="whitespace-nowrap">Mon 02-11-2026</time>',
    );
    expect(page).toContain(
      '<time dateTime="2026-11-03" class="whitespace-nowrap">Tue 03-11-2026</time>',
    );
  });

  it('tells a kind of leave nobody set up from days HR has not given in this company', async () => {
    const screen = (leaveTypes: LeaveScreenDto['leaveTypes']) => {
      actions.hr.getLeaveScreen.mockReturnValue(ok(leaveScreen({ leaveTypes, balances: [] })));
      return LeavePage().then(pageMarkup);
    };
    const kind = { id: newId(), name: 'Casual leave' };
    // The group's kind is offered here too, though this person has no days of it here.
    expect(await screen([{ ...kind, entityId: null }])).toContain(
      'HR has not given you days in this company yet.',
    );
    expect(await screen([{ ...kind, entityId: 4 }])).toContain('HR has not set up any leave yet.');
    expect(await screen([])).toContain('HR has not set up any leave yet.');
  });

  it('says so when no leave was asked for, when it did not load, and with no staff record', async () => {
    expect(await leave()).toContain('You have not asked for leave yet');
    actions.hr.getLeaveScreen.mockReturnValue(ok(leaveScreen({ own: [] })));
    const none = await pageMarkup(await LeavePage());
    expect(none).toContain('You are not on the staff list');
    expect(none).not.toContain('href="/my-work/leave/new"');
    actions.hr.getLeaveScreen.mockReturnValue(ok(leaveScreen({ own: [], left: true })));
    const left = await pageMarkup(await LeavePage());
    expect(left).toContain('Your last day is over');
    expect(left).not.toContain('You are not on the staff list');
    actions.hr.getLeaveScreen.mockReturnValue(failed());
    expect(await pageMarkup(await LeavePage())).toContain('Try again');
  });

  it('asks for leave on a calendar, with what is left of each kind', async () => {
    const type = newId();
    actions.hr.getLeaveScreen.mockReturnValue(
      ok(
        leaveScreen({
          leaveTypes: [{ id: type, entityId: 1, name: 'Casual leave' }],
          balances: [{ leaveTypeId: type, leaveTypeName: 'Casual leave', days: 4, employeeId }],
        }),
      ),
    );
    const page = await pageMarkup(await AskLeavePage());
    expect(page).toContain('Casual leave, 4 left');
    expect(page).toContain('December 2026');
    expect(page).toContain('Note for your manager');
  });
});

describe('My work, Claims', () => {
  const claims = async () => pageMarkup(await ClaimsPage());
  const one = async (
    claim: ExpenseClaimDto,
    others: ExpenseClaimDto[] = [],
    lines: ExpenseApprovalLineDto[] = [],
  ) => {
    actions.expenses.getMyExpenses.mockReturnValue(ok(expenses({ claims: [claim, ...others] })));
    actions.approval.readExpenseClaim.mockReturnValue(
      ok({
        id: claim.id,
        entityId: 1,
        person: 'Neha Saini',
        state: claim.state,
        total: claim.total,
        submittedAt: claim.submittedAt,
        managerApproval: null,
        accountsApproval: null,
        rejection:
          claim.state === 'rejected'
            ? {
                by: 'Rakesh Choudhary',
                at: '2026-12-15T05:00:00.000Z',
                reason: 'The fuel bill could not be read',
              }
            : null,
        reimbursedAt: null,
        mine: true,
        can: { managerApprove: false, accountsApprove: false, reject: false },
        lines,
      }),
    );
    return pageMarkup(await ClaimPage({ params: Promise.resolve({ id: claim.id }) }));
  };

  it('says of each claim what it was for, where it is and its total', async () => {
    const waits = claimOf();
    actions.expenses.getMyExpenses.mockReturnValue(
      ok(
        expenses({
          claims: [waits, turnedDown],
          progress: [stepsOf(waits), turnedDownSteps],
        }),
      ),
    );
    const page = await claims();
    expect(page).toContain('Petrol, visits in Chomu');
    expect(page).toContain('Your manager has it since 22-12-2026.');
    expect(page).toContain('The fuel bill could not be read');
    expect(page).toContain(`href="/my-work/claims/${waits.id}"`);
    expect(page).toContain('Yesterday');
    expect(page).toContain('14-12-2026');
  });

  it('says so with no claim, and when they did not load', async () => {
    expect(await claims()).toContain('href="/my-work/claims/new"');
    actions.expenses.getMyExpenses.mockReturnValue(failed());
    expect(await claims()).toContain('Try again');
  });

  it('says of a spend that it has a receipt, where the claim is read', async () => {
    const spend = (receiptFileId: string | null): ExpenseApprovalLineDto => ({
      id: newId(),
      category: 'fuel',
      spentOn: '2026-12-21',
      amount: '640.00',
      description: 'Petrol, visits in Chomu',
      receiptFileId,
      project: null,
      overLimit: false,
      policyLimit: null,
      overBy: null,
    });
    const signs = async (...lines: ExpenseApprovalLineDto[]) =>
      (await one(claimOf(), [], lines)).match(/<\/svg>Receipt<\/span>/g)?.length ?? 0;
    expect(await signs(spend(newId()), spend(null), spend(newId()))).toBe(2);
    expect(await signs(spend(null))).toBe(0);
  });

  it('copies a claim turned down, until another claim holds its receipts', async () => {
    const page = await one(turnedDown);
    expect(page).toContain('Turned down by Rakesh Choudhary');
    expect(page).toContain(`href="/my-work/claims/new?copy=${turnedDown.id}"`);
    const copy = claimOf({ state: 'draft', lines: turnedDown.lines });
    const held = await one(turnedDown, [copy]);
    expect(held).toContain(`href="/my-work/claims/${copy.id}"`);
    expect(held).not.toContain('?copy=');
  });

  it('opens a claim not sent as its form, and no claim of somebody else', async () => {
    const draft = claimOf({ state: 'draft', submittedAt: null });
    const page = await one(draft);
    expect(page).toContain('Claim not sent yet');
    expect(page).toContain('Petrol, visits in Chomu');
    expect(actions.approval.readExpenseClaim).not.toHaveBeenCalled();
    await expect(
      ClaimPage({ params: Promise.resolve({ id: newId() }) }).then(pageMarkup),
    ).rejects.toThrow('not found');
  });

  it('starts a copy with the spends of the claim turned down, once', async () => {
    const copy = async () => pageMarkup(await NewClaimPage(asked({ copy: turnedDown.id })));
    actions.expenses.getMyExpenses.mockReturnValue(
      ok(expenses({ claims: [turnedDown], progress: [turnedDownSteps] })),
    );
    const page = await copy();
    expect(page).toContain('Petrol, visits in Chomu');
    expect(page).toContain('turned down on <span class="whitespace-nowrap">15-12-2026</span>');
    const held = claimOf({ state: 'draft', lines: turnedDown.lines });
    actions.expenses.getMyExpenses.mockReturnValue(
      ok(expenses({ claims: [turnedDown, held], progress: [turnedDownSteps] })),
    );
    await expect(copy()).rejects.toThrow(`to /my-work/claims/${held.id}`);
    // Only a claim turned down is copied.
    actions.expenses.getMyExpenses.mockReturnValue(ok(expenses({ claims: [claimOf()] })));
    await expect(copy()).rejects.toThrow('not found');
  });

  it('has no new claim for a person on no staff list', async () => {
    actions.expenses.getMyExpenses.mockReturnValue(ok(expenses({ companies: [] })));
    expect(await pageMarkup(await NewClaimPage(asked()))).toContain(
      'You are not on the staff list',
    );
  });
});

describe('My work, Incentives', () => {
  const incentives = async (query: Record<string, string> = {}) =>
    pageMarkup(await IncentivesPage(asked(query)));
  const statement = (monthOf: string) => ({
    entityId: 1,
    month: monthOf,
    confirmed: true,
    payee: {
      kind: 'person',
      id: me,
      name: 'Neha Saini',
      leftOn: null,
      phone: null,
      phoneLast4: null,
    },
    lines: [
      {
        accrualId: newId(),
        metric: 'calls',
        outcome: 'earned',
        releaseOn: 'immediately',
        target: '800',
        actual: '872',
        slabPct: '100',
        rate: '2.00',
        measure: '872',
        orderId: null,
        orderNo: null,
        amount: '1744.00',
        state: 'released',
        settledByCreditNote: false,
      },
    ],
    totals: { earned: '1744.00', waiting: '0.00', released: '1744.00', withdrawn: '0.00' },
  });

  beforeEach(() => {
    as([...OWN, { key: 'hr.incentive.read', scope: 'own' }]);
    actions.incentives.listIncentiveMonths.mockReturnValue(
      ok({ months: [{ month: '2026-11' }, { month: '2026-09' }] }),
    );
    actions.incentives.readIncentiveStatement.mockImplementation(
      ({ month: m }: { month: string }) => ok(statement(m)),
    );
  });

  it('opens on the newest closed month, with what was earned and how', async () => {
    const page = await incentives();
    expect(actions.incentives.readIncentiveStatement).toHaveBeenCalledWith({
      entityId: 1,
      month: '2026-11',
      payeeKind: 'person',
      payeeId: me,
    });
    expect(page).toContain('November 2026');
    expect(page).toContain('₹1,744.00');
    expect(page).toContain('872');
    // Released is not paid yet: it says where the money goes, and HR's word on the month apart.
    expect(page).toContain('Released');
    expect(page).toContain('It is paid with your salary.');
    expect(page).toContain('HR has confirmed the month');
    expect(page).not.toContain('Paid out');
    // The step back goes over October, which was never closed.
    expect(page).toContain('href="/my-work/incentives?month=2026-09"');
    expect(page).not.toContain('Taken back');
  });

  it('says so while no month is closed, and when it did not load', async () => {
    actions.incentives.listIncentiveMonths.mockReturnValue(ok({ months: [] }));
    expect(await incentives()).toContain('My work');
    expect(actions.incentives.readIncentiveStatement).not.toHaveBeenCalled();
    actions.incentives.listIncentiveMonths.mockReturnValue(failed());
    expect(await incentives()).toContain('Try again');
  });
});

describe('the addresses of before', () => {
  it('My attendance leads to the same month in My work', async () => {
    await expect(OldAttendancePage(asked())).rejects.toThrow('to /my-work/attendance');
    await expect(OldAttendancePage(asked({ month: '2026-11' }))).rejects.toThrow(
      'to /my-work/attendance?month=2026-11',
    );
  });

  it('My expenses leads to Claims', () => {
    expect(() => OldExpensesPage()).toThrow('to /my-work/claims');
  });
});
