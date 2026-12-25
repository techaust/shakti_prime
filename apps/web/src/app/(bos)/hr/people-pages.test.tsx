import {
  newId,
  type AttendanceDecisionDto,
  type AttendanceToDecideDto,
  type LeaveDecisionDto,
  type LeaveScreenDto,
  type LeaveToDecideDto,
  type PermissionGrant,
} from '@shakti/contracts';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { pageMarkup } from '../../../screens/render-page';

// Attendance and Leave to decide, drawn from stand-in answers: what each says with much, little and
// nothing on it and with a read that failed, who may do what, and where a person's own old
// addresses lead. The reads and the commands are proved on the database (`leave-reads.test.ts`,
// `attendance-review.test.ts`).

const caller = vi.hoisted((): { principal: unknown } => ({ principal: undefined }));
const actions = vi.hoisted(() => ({
  attendance: {
    listAttendanceToDecide: vi.fn(),
    readAttendanceDayCounts: vi.fn(),
    readTeamAttendanceDay: vi.fn(),
    readTeamAttendanceMonth: vi.fn(),
    readAttendanceDecision: vi.fn(),
    reviewCheckIns: vi.fn(),
    decideRegularisation: vi.fn(),
  },
  hr: {
    getLeaveScreen: vi.fn(),
    readLeaveRequest: vi.fn(),
    readLeaveAway: vi.fn(),
    readLeaveVisits: vi.fn(() => Promise.resolve({ ok: true, data: { visits: [], others: 0 } })),
    approveLeave: vi.fn(),
    rejectLeave: vi.fn(),
    cancelLeave: vi.fn(),
  },
}));

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found');
  },
  redirect: (to: string) => {
    throw new Error(`to ${to}`);
  },
  usePathname: () => '/hr/leave',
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
vi.mock('../../../actions/files', () => ({ openFile: vi.fn() }));
vi.mock('../../../actions/incentives', () => ({
  listIncentiveMonth: vi.fn(),
  listIncentiveMonths: vi.fn(),
  readIncentiveStatement: vi.fn(),
}));

const { default: TeamPage } = await import('./attendance/team/page');
const { default: DecisionPage } = await import('./attendance/team/[kind]/[id]/page');
const { default: LeaveQueuePage } = await import('./leave/page');
const { default: LeavePage } = await import('./leave/[id]/page');
const { default: IncentivesPage } = await import('./incentives/page');

vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T06:00:00.000Z') });
afterAll(() => {
  vi.useRealTimers();
});

function as(permissions: PermissionGrant[], entityIds = [1]): void {
  caller.principal = { id: newId(), kind: 'user', entityIds, permissions };
}
const MANAGER: PermissionGrant[] = [
  { key: 'hr.attendance.read', scope: 'team' },
  { key: 'hr.leave.approve', scope: 'team' },
  { key: 'hr.leave.request', scope: 'own' },
];
const HR: PermissionGrant[] = [
  { key: 'hr.attendance.read', scope: 'entity' },
  { key: 'hr.attendance.manage', scope: 'all' },
  { key: 'hr.leave.approve', scope: 'entity' },
];
const ok = <T,>(data: T) => Promise.resolve({ ok: true, data });
const refused = (error = 'internal') => Promise.resolve({ ok: false, error });
const asked = (query: Record<string, string> = {}) => ({ searchParams: Promise.resolve(query) });

const CHECK_IN: Extract<AttendanceToDecideDto, { kind: 'check_in' }> = {
  kind: 'check_in',
  id: newId(),
  employeeId: newId(),
  employeeName: 'Vikram Yadav',
  day: '2026-12-22',
  type: 'office_in',
  occurredAt: '2026-12-22T03:48:00.000Z',
  cause: 'outside',
  placeName: 'Sikar Road office',
  atSite: false,
  distanceM: 640,
};
const CORRECTION: Extract<AttendanceToDecideDto, { kind: 'correction' }> = {
  kind: 'correction',
  id: newId(),
  employeeId: newId(),
  employeeName: 'Neha Saini',
  day: '2026-12-18',
  checkInAt: null,
  checkOutAt: '2026-12-18T13:10:00.000Z',
  reason: 'My phone was off when I left.',
  requestedAt: '2026-12-19T05:00:00.000Z',
  accepted: null,
};
const queueOf = (...rows: AttendanceToDecideDto[]) =>
  ok({
    counts: {
      checkIns: rows.filter((r) => r.kind === 'check_in').length,
      corrections: rows.filter((r) => r.kind === 'correction').length,
    },
    rows,
    nextCursor: null,
  });

beforeEach(() => {
  vi.clearAllMocks();
  as(HR);
  actions.attendance.listAttendanceToDecide.mockReturnValue(queueOf(CHECK_IN, CORRECTION));
  actions.hr.readLeaveAway.mockReturnValue(
    ok({ wholeCompany: true, days: [], peopleCount: 0, people: [] }),
  );
});

describe('Attendance', () => {
  const page = async (query: Record<string, string> = {}) =>
    pageMarkup(await TeamPage(asked(query)));

  it('opens on what waits, with what happened and Accept on each row', async () => {
    const queue = await page();
    expect(queue).toContain('Came in at 09:18, 640 metres from Sikar Road office');
    expect(queue).toContain('That is farther than counts by itself.');
    expect(queue).toContain('Asks to count 18:40 as the time they left');
    expect(queue).toContain('“My phone was off when I left.”');
    expect(queue).toContain(`href="/hr/attendance/team/check-in/${CHECK_IN.id}"`);
    expect(queue).toContain(`href="/hr/attendance/team/correction/${CORRECTION.id}"`);
    expect(queue).toContain('of Vikram Yadav');
    expect(queue).not.toContain('accepted before');
  });

  it('says of a second correction which accepted time goes and which stays', async () => {
    const accepted = {
      checkInAt: '2026-12-18T04:00:00.000Z',
      checkOutAt: '2026-12-18T12:00:00.000Z',
    };
    actions.attendance.listAttendanceToDecide.mockReturnValue(queueOf({ ...CORRECTION, accepted }));
    expect(await page()).toContain(
      'In place of 17:30, accepted before. 09:30, accepted before, stays.',
    );
  });

  it('says that nothing waits, and what a list says that did not load', async () => {
    actions.attendance.listAttendanceToDecide.mockReturnValue(queueOf());
    expect(await page()).toContain('Nothing waits for you');
    actions.attendance.listAttendanceToDecide.mockReturnValue(refused());
    expect(await page()).toContain('What waits for you did not load');
  });

  it('shows a day with where each person came in, from its own address too', async () => {
    const people = (id: string, change: object) => ({
      employeeId: newId(),
      name: id,
      isSelf: false,
      presence: 'in',
      firstInAt: '2026-12-22T03:54:00.000Z',
      lastOutAt: null,
      placeName: null,
      atSite: false,
      ...change,
    });
    actions.attendance.readAttendanceDayCounts.mockReturnValue(
      ok({
        date: '2026-12-22',
        people: 3,
        byPresence: {
          in: 1,
          late: 1,
          waiting: 0,
          away: 0,
          day_off: 0,
          later: 0,
          no_shift: 0,
          not_in: 1,
        },
      }),
    );
    actions.attendance.readTeamAttendanceDay.mockReturnValue(
      ok({
        rows: [
          people('Neha Saini', { placeName: 'Sikar Road office' }),
          people('Vikram Yadav', { presence: 'late', atSite: true }),
          people('Rakesh Choudhary', { presence: 'not_in', firstInAt: null }),
        ],
        nextCursor: null,
      }),
    );
    const day = await page({ date: '2026-12-22' });
    expect(actions.attendance.readTeamAttendanceDay).toHaveBeenCalledWith(
      expect.objectContaining({ entityId: 1, date: '2026-12-22' }),
    );
    expect(day).toContain('Sikar Road office');
    expect(day).toContain('At a site');
    expect(day).toContain('1 person did not check in.');
    expect(day).toContain('No check-in');
    expect(day).not.toContain('No check-in yet');
  });

  it('puts the red mark today only on somebody who should be here', async () => {
    const row = (name: string, presence: string, status = 'not_due') => ({
      employeeId: newId(),
      status,
      name,
      isSelf: false,
      presence,
      firstInAt: null,
      lastOutAt: null,
      placeName: null,
      atSite: false,
    });
    const counts = { in: 0, late: 0, waiting: 0, away: 1, day_off: 1, later: 1, no_shift: 1 };
    actions.attendance.readAttendanceDayCounts.mockReturnValue(
      ok({ date: '2026-12-23', people: 5, byPresence: { ...counts, not_in: 1 } }),
    );
    actions.attendance.readTeamAttendanceDay.mockReturnValue(
      ok({
        rows: [
          row('A', 'away'),
          row('B', 'day_off'),
          row('C', 'later'),
          row('D', 'no_shift'),
          row('E', 'not_in'),
          row('F', 'waiting', 'weekly_off'),
        ],
        nextCursor: null,
      }),
    );
    const day = await page({ view: 'day' });
    expect(day).toContain('1 person has not checked in yet.');
    expect(day).toContain('1 is on leave.');
    expect(day).toContain('1 has the day off.');
    expect(day).toContain('1 starts later.');
    expect(day).toContain('1 has no shift yet.');
    // The page draws the list as a table and, for a phone, as rows.
    const list = day.slice(day.indexOf('The people on'));
    const red = [...list.matchAll(/bg-danger-soft[^>]*>([^<]*)</g)].map(([, words]) => words);
    expect(new Set(red)).toEqual(new Set(['No check-in yet']));
    expect(list.match(/Not yet/g)?.length).toBe(red.length);
    // A check-in on a day off that waits is said beside the day off.
    expect(list).toMatch(/Day off <[^>]*>Waits for a decision</);
  });

  it('shows a month, and says so with nobody in it', async () => {
    actions.attendance.readTeamAttendanceMonth.mockReturnValue(ok({ rows: [], nextCursor: null }));
    const month = await page({ month: '2026-11' });
    expect(actions.attendance.readTeamAttendanceMonth).toHaveBeenCalledWith(
      expect.objectContaining({ month: '2026-11' }),
    );
    expect(month).toContain('Nobody to show in this month');
  });

  it('has no To decide for whoever reads a company and decides nothing in it', async () => {
    as([{ key: 'hr.attendance.read', scope: 'entity' }]);
    actions.attendance.listAttendanceToDecide.mockReturnValue(queueOf());
    actions.attendance.readAttendanceDayCounts.mockReturnValue(refused());
    actions.attendance.readTeamAttendanceDay.mockReturnValue(refused());
    const day = await page();
    expect(day).not.toContain('To decide');
    expect(day).toContain('The day did not load');
    actions.attendance.listAttendanceToDecide.mockReturnValue(queueOf(CORRECTION));
    expect(await page()).toContain('To decide');
  });
});

describe('one check-in or correction', () => {
  const one = async (decision: AttendanceDecisionDto, word = 'check-in') => {
    actions.attendance.readAttendanceDecision.mockReturnValue(ok(decision));
    return pageMarkup(
      await DecisionPage({ params: Promise.resolve({ kind: word, id: decision.id }), ...asked() }),
    );
  };
  const far: AttendanceDecisionDto = { ...CHECK_IN, allowedM: 100, accuracyM: 12 };

  it('says how far the phone was, and has the photo only when it is given', async () => {
    const without = await one(far);
    expect(without).toContain('This check-in waits for you');
    expect(without).toContain('640 metres');
    expect(without).toContain('Sikar Road office, counts within 100 metres');
    expect(without).not.toContain('Seen by HR and the Executive');
    expect(await one({ ...far, selfieFileId: newId() })).toContain('Seen by HR and the Executive');
  });

  it('says so of a phone that sent no place', async () => {
    const page = await one({
      ...far,
      cause: 'no_place',
      distanceM: null,
      allowedM: null,
      accuracyM: null,
      placeName: null,
    });
    expect(page).toContain('The phone sent no place, so there is no distance to show.');
  });

  it('says that a job has no place, and neither that the phone was there nor how far off', async () => {
    const page = await one({
      ...far,
      type: 'site_in',
      cause: 'no_job_site',
      atSite: true,
      distanceM: null,
      allowedM: null,
      placeName: null,
    });
    expect(page).toContain('No place is set for this job, so there is no distance to show.');
    expect(page).toContain(', at a job. No place is set for this job.');
    expect(page).not.toContain(', at the site');
    // Nothing was measured, so nothing is named as what it was measured from.
    expect(page).not.toContain('Measured from');
    expect(page).not.toContain('The site of a visit');
  });

  it('puts the day now beside the day as it would be', async () => {
    const before = {
      status: 'half_day' as const,
      marks: [],
      firstInAt: '2026-12-18T04:01:00.000Z',
      lastOutAt: null,
      minutesWorked: null,
    };
    const page = await one(
      {
        ...CORRECTION,
        before,
        after: {
          ...before,
          status: 'present',
          lastOutAt: '2026-12-18T13:10:00.000Z',
          minutesWorked: 504,
        },
      },
      'correction',
    );
    expect(page).toContain('The day now');
    expect(page).toContain('If you accept');
    expect(page).toContain('<strong class="text-success font-semibold">18:40</strong>');
    expect(page).toContain('My phone was off when I left.');
  });

  it('says that it has been decided, and is not there for any other address', async () => {
    const open = (kind: string) =>
      DecisionPage({ params: Promise.resolve({ kind, id: CHECK_IN.id }), ...asked() }).then(
        pageMarkup,
      );
    actions.attendance.readAttendanceDecision.mockReturnValue(refused('check_in_reviewed'));
    expect(await open('check-in')).toContain('This has been decided already');
    actions.attendance.readAttendanceDecision.mockReturnValue(refused('check_in_missing'));
    await expect(open('check-in')).rejects.toThrow('not found');
    await expect(open('anything')).rejects.toThrow('not found');
  });
});

const WAITS: LeaveToDecideDto = {
  id: newId(),
  entityId: 1,
  employeeId: newId(),
  leaveTypeId: newId(),
  fromDate: '2026-12-28',
  toDate: '2026-12-29',
  days: 2,
  note: 'My sister’s wedding.',
  state: 'requested',
  decidedAt: null,
  decisionNote: null,
  withdrawnAt: null,
  withdrawReason: null,
  approvedToDate: null,
  employeeName: 'Vikram Yadav',
  leaveTypeName: 'Casual leave',
  canTakeBack: false,
  canCancel: false,
  balance: 4,
  leftAfter: 2,
  otherWaitingDays: 0,
  othersAway: { count: 0, names: [] },
  canApprove: true,
  goesTo: ['Asha Devi'],
  yours: true,
};

describe('Leave to decide', () => {
  const queue = async (...toDecide: LeaveToDecideDto[]) => {
    actions.hr.getLeaveScreen.mockReturnValue(
      ok<LeaveScreenDto>({
        own: [],
        left: false,
        leaveTypes: [],
        balances: [],
        requests: [],
        toDecide,
      }),
    );
    return pageMarkup(await LeaveQueuePage(asked()));
  };

  it('says of each request what remains and who else is away, with Approve', async () => {
    const page = await queue(
      { ...WAITS, othersAway: { count: 2, names: ['Neha Saini'] } },
      { ...WAITS, id: newId(), employeeId: newId(), employeeName: 'Pooja Agarwal', leftAfter: -1 },
    );
    expect(page).toContain('2 people wait for an answer.');
    expect(page).toContain('2 of 4');
    // As words that wrap: in a badge a long name made a phone's page wider than its screen.
    expect(page).toMatch(/wrap-anywhere">Neha Saini and 1 more</);
    expect(page).toContain('1 day more than left');
    expect(page).not.toContain('still wait');
    expect(page).toContain('Approve the leave of Vikram Yadav');
    expect(page).toContain(`href="/hr/leave/${WAITS.id}"`);
  });

  it('says that more people are away than the strip can name', async () => {
    const people = [1, 2].map((n) => ({
      employeeId: newId(),
      name: `Person ${String(n)}`,
      fromDate: '2026-12-24',
      toDate: '2026-12-24',
    }));
    const away = (peopleCount: number) => {
      actions.hr.readLeaveAway.mockReturnValue(
        ok({ wholeCompany: true, days: [], peopleCount, people }),
      );
      return queue(WAITS);
    };
    expect(await away(2)).not.toContain('more');
    expect(await away(3)).toContain('1 more person is away.');
    expect(await away(60)).toContain('58 more people are away.');
  });

  it('gives no Approve to whoever asked for the person', async () => {
    const page = await queue({ ...WAITS, canApprove: false });
    expect(page).toContain('You asked for them, so somebody else approves it.');
    expect(page).not.toContain('Approve the leave of');
  });

  it('shows who is away as a sentence, and never what leave it is', async () => {
    actions.hr.readLeaveAway.mockReturnValue(
      ok({
        wholeCompany: false,
        days: [],
        peopleCount: 1,
        people: [
          {
            employeeId: newId(),
            name: 'Neha Saini',
            fromDate: '2026-12-24',
            toDate: '2026-12-24',
          },
        ],
      }),
    );
    const page = await queue(WAITS);
    expect(actions.hr.readLeaveAway).toHaveBeenCalledWith({
      entityId: 1,
      fromDate: '2026-12-21',
      toDate: '2027-01-03',
    });
    expect(page).toContain('Neha Saini, approved leave, Thu 24-12-2026');
    expect(page).toContain('Vikram Yadav, waits for an answer, Mon 28-12-2026 to Tue 29-12-2026');
    expect(page).toContain('Only the people you manage show here.');
  });

  it('keeps the queue when who is away did not load, and the strip when the queue did not', async () => {
    actions.hr.readLeaveAway.mockReturnValue(refused());
    const page = await queue(WAITS);
    expect(page).toContain('Who is away did not load');
    expect(page).toContain('Vikram Yadav');
    actions.hr.getLeaveScreen.mockReturnValue(refused());
    expect(await pageMarkup(await LeaveQueuePage(asked()))).toContain(
      'The leave to decide did not load',
    );
    actions.hr.readLeaveAway.mockReturnValue(
      ok({ wholeCompany: true, days: [], peopleCount: 0, people: [] }),
    );
    expect(await queue()).toContain('No leave waits for an answer');
  });
});

describe('one person’s leave', () => {
  const one = async (change: Partial<LeaveDecisionDto> = {}) => {
    actions.hr.readLeaveRequest.mockReturnValue(
      ok({ ...WAITS, mine: false, canDecide: true, ...change }),
    );
    return pageMarkup(await LeavePage({ params: Promise.resolve({ id: WAITS.id }) }));
  };

  it('has the days, the balance and the reason, with Approve and Turn down', async () => {
    const page = await one();
    expect(page).toContain('Mon 28-12-2026 to Tue 29-12-2026');
    expect(page).toContain('Nobody else is away on these days.');
    expect(page).toContain('Then remains');
    expect(page).toContain('My sister’s wedding.');
    expect(page).toContain('Approve 2 days');
    expect(page).toContain('Turn down');
    expect(page).not.toContain('still wait');
  });

  it('says what else the person asked for that waits, there and on the list', async () => {
    expect(await one({ otherWaitingDays: 3 })).toContain(
      '3 other days they asked for still wait for an answer.',
    );
    actions.hr.getLeaveScreen.mockReturnValue(
      ok<LeaveScreenDto>({
        own: [],
        left: false,
        leaveTypes: [],
        balances: [],
        requests: [],
        toDecide: [{ ...WAITS, otherWaitingDays: 1 }],
      }),
    );
    expect(await pageMarkup(await LeaveQueuePage(asked()))).toContain(
      '1 other day they asked for still waits for an answer.',
    );
  });

  it('decides nothing on the reader’s own leave, nor on leave they asked for', async () => {
    const own = await one({ mine: true, canDecide: false, canApprove: false });
    expect(own).toContain('This is your own leave');
    expect(own).not.toContain('Turn down');
    const theirs = await one({ canApprove: false });
    expect(theirs).toContain('You asked for them, so somebody else approves it.');
    expect(theirs).not.toContain('Approve 2 days');
    expect(theirs).toContain('Turn down');
  });

  it('says what was answered, and that approved leave was cancelled and why', async () => {
    const answered = { canDecide: false, canApprove: false };
    const down = await one({
      ...answered,
      state: 'rejected',
      decidedAt: '2026-12-20T05:00:00.000Z',
      decisionNote: 'Dealer meeting that day.',
    });
    expect(down).toContain('Turned down');
    expect(down).toContain(
      'On <span class="whitespace-nowrap">20-12-2026</span>. Dealer meeting that day.',
    );
    const cancelled = await one({
      ...answered,
      state: 'cancelled',
      decidedAt: '2026-12-20T05:00:00.000Z',
      withdrawnAt: '2026-12-22T05:00:00.000Z',
      withdrawReason: 'He was at work on both days.',
      approvedToDate: '2026-12-29',
    });
    expect(cancelled).toContain('Cancelled');
    expect(cancelled).toContain(
      'On <span class="whitespace-nowrap">22-12-2026</span>. He was at work on both days.',
    );
    expect(await one({ ...answered, state: 'cancelled' })).toContain('Taken back');
  });

  it('is not there when it is not the reader’s to see', async () => {
    actions.hr.readLeaveRequest.mockReturnValue(refused('leave_request_missing'));
    await expect(
      LeavePage({ params: Promise.resolve({ id: WAITS.id }) }).then(pageMarkup),
    ).rejects.toThrow('not found');
  });
});

describe('a person’s own addresses of before', () => {
  it('Leave leads whoever decides none to their own, and nobody else', async () => {
    as([{ key: 'hr.leave.request', scope: 'own' }]);
    await expect(LeaveQueuePage(asked())).rejects.toThrow('to /my-work/leave');
    as([{ key: 'crm.lead.read', scope: 'own' }]);
    await expect(LeaveQueuePage(asked())).rejects.toThrow('not found');
    as(MANAGER);
    actions.hr.getLeaveScreen.mockReturnValue(refused());
    expect(await pageMarkup(await LeaveQueuePage(asked()))).toContain('Leave to decide');
  });

  it('Incentives leads whoever reads only their own to the same month and company', async () => {
    as([{ key: 'hr.incentive.read', scope: 'own' }], [1, 3]);
    await expect(IncentivesPage(asked())).rejects.toThrow('to /my-work/incentives');
    await expect(IncentivesPage(asked({ month: '2026-11', company: '3' }))).rejects.toThrow(
      'to /my-work/incentives?month=2026-11&company=3',
    );
    as([{ key: 'crm.lead.read', scope: 'own' }]);
    await expect(IncentivesPage(asked())).rejects.toThrow('not found');
  });
});
