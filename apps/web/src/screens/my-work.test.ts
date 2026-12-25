import {
  newId,
  type AttendanceDayDto,
  type ExpenseClaimDto,
  type ExpenseClaimProgressDto,
} from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  claimsToDo,
  copyClaimHref,
  daysToPutRight,
  dayToLookAt,
  monthsToLookAt,
  myAttendanceHref,
} from './my-work';

const TODAY = '2026-12-23';
const day = (date: string, change: Partial<AttendanceDayDto> = {}): AttendanceDayDto => ({
  date,
  status: 'present',
  dayOff: null,
  presence: 'in',
  marks: [],
  firstInAt: null,
  lastOutAt: null,
  minutesWorked: null,
  checkIns: [],
  elsewhere: false,
  waitingRegularisationId: null,
  ...change,
});

describe('the days to look at', () => {
  it('are those with no check-out and the absent ones, until a correction waits', () => {
    const wrong = day('2026-12-18', { status: 'half_day', marks: ['no_check_out'] });
    expect(dayToLookAt(wrong, TODAY)).toBe('noCheckOut');
    expect(dayToLookAt({ ...wrong, waitingRegularisationId: newId() }, TODAY)).toBeNull();
    expect(dayToLookAt(day('2026-12-17', { status: 'absent' }), TODAY)).toBe('absent');
    const elsewhere = day('2026-12-17', { status: 'absent', elsewhere: true });
    expect(dayToLookAt(elsewhere, TODAY)).toBeNull();
    expect(dayToLookAt(day('2026-12-16'), TODAY)).toBeNull();
    expect(dayToLookAt(day('2026-12-24', { status: 'absent' }), TODAY)).toBeNull();
  });

  it('go back into the month before only in the first week', () => {
    expect(monthsToLookAt(TODAY)).toEqual(['2026-12']);
    expect(monthsToLookAt('2027-01-07')).toEqual(['2027-01', '2026-12']);
    expect(monthsToLookAt('2027-01-08')).toEqual(['2027-01']);
  });

  it('come newest first, over the months read', () => {
    const none = { marks: ['no_check_out' as const], status: 'half_day' as const };
    const records = [
      { employeeId: 'a', entityId: 1 },
      { employeeId: 'b', entityId: 3 },
    ];
    const month = (days: AttendanceDayDto[], employeeId: string | null = 'a') => ({
      month: days[0]?.date.slice(0, 7) ?? '',
      records,
      employeeId,
      days,
      totals: null,
      workingDays: null,
      leaveDays: null,
      today: '2027-01-04',
    });
    const absent = { status: 'absent' as const };
    const found = daysToPutRight([
      month([day('2027-01-01', none), day('2027-01-02', none)]),
      month([day('2026-12-31', none), day('2026-12-30'), day('2026-12-28', absent)]),
      // In every company of theirs, each day with the company it is of.
      month([day('2027-01-02', absent), day('2026-12-29', none)], 'b'),
      month([day('2026-12-29', none)], null),
    ]);
    const said = (days: typeof found.absent) => days.map((d) => [d.day.date, d.entityId]);
    expect(said(found.noCheckOut)).toEqual([
      ['2027-01-02', 1],
      ['2027-01-01', 1],
      ['2026-12-31', 1],
      ['2026-12-29', 3],
    ]);
    expect(said(found.absent)).toEqual([
      ['2027-01-02', 3],
      ['2026-12-28', 1],
    ]);
  });
});

describe('the claims that wait for their own person', () => {
  const claim = (state: ExpenseClaimDto['state'], receiptFileId = newId()): ExpenseClaimDto => ({
    id: newId(),
    entityId: 1,
    employeeId: newId(),
    state,
    total: '640.00',
    submittedAt: null,
    createdAt: '2026-12-01T05:00:00.000Z',
    updatedAt: '2026-12-01T05:00:00.000Z',
    lines: [
      {
        id: newId(),
        category: 'fuel',
        spentOn: '2026-11-30',
        amount: '640.00',
        description: 'Petrol',
        receiptFileId,
        projectId: null,
        overLimit: false,
      },
    ],
  });
  const downOn = (c: ExpenseClaimDto, rejectedAt: string): ExpenseClaimProgressDto => ({
    claimId: c.id,
    managerApprovedAt: null,
    approvedAt: null,
    rejectedAt,
    rejectionReason: 'No bill.',
    reimbursedAt: null,
  });

  it('are those not sent, and those turned down in the last 30 days and not copied', () => {
    const [draft, recent, old, waits] = [
      claim('draft'),
      claim('rejected'),
      claim('rejected'),
      claim('submitted'),
    ];
    const progress = [
      downOn(recent, '2026-11-23T05:00:00.000Z'),
      downOn(old, '2026-11-22T05:00:00.000Z'),
    ];
    const kinds = (claims: ExpenseClaimDto[]) =>
      claimsToDo({ claims, progress }, TODAY).map((c) => [c.kind, c.claim.id]);
    expect(kinds([draft, recent, old, waits])).toEqual([
      ['draft', draft.id],
      ['turnedDown', recent.id],
    ]);
    // Copied into another claim, it is that claim's matter.
    const copy = claim('submitted', recent.lines[0]?.receiptFileId ?? '');
    expect(kinds([recent, copy])).toEqual([]);
  });
});

it('the addresses keep the month, the company and the claim copied', () => {
  expect(myAttendanceHref()).toBe('/my-work/attendance');
  expect(myAttendanceHref('2026-11', '3')).toBe('/my-work/attendance?month=2026-11&company=3');
  expect(copyClaimHref('x')).toBe('/my-work/claims/new?copy=x');
});
