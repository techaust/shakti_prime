import type { LeftSignInDto, NightClosedDto, PersonStandingDto } from '@shakti/contracts';
import type { Route } from 'next';
import { describe, expect, it } from 'vitest';
import {
  handsOver,
  leaveNotBack,
  leftFacts,
  leftStep,
  nightClosedLines,
  standingLines,
  standingLinks,
} from './leaving';

const USER = '01990000-0000-7000-8000-00000000e001';
const READER = '01990000-0000-7000-8000-00000000e009';
const RECORD = '01990000-0000-7000-8000-00000000e002';
const COMPANIES = { 1: 'First', 2: 'Second', 3: 'Third' };

const nothing: PersonStandingDto = {
  openLeads: [],
  visits: [],
  leaveToDecide: [],
  correctionsToDecide: [],
  claimsToDecide: [],
  teams: [],
};

describe('what stands in the name of a person who leaves', () => {
  it('says each kind once with how much and where, and nothing of what stands nowhere', () => {
    const { lines, unread } = standingLines(
      {
        ...nothing,
        openLeads: [
          { entityId: 1, count: 2 },
          { entityId: 3, count: 1 },
        ],
        teams: [{ teamId: RECORD, entityId: 1, name: 'North' }],
      },
      COMPANIES,
    );
    expect(lines).toEqual([
      { kind: 'openLeads', count: 3, where: 'First and Third' },
      { kind: 'teams', count: 1, where: 'North' },
    ]);
    expect(unread).toBe(false);
  });

  it('says that there may be more where the reader may not see a kind', () => {
    expect(standingLines({ ...nothing, claimsToDecide: null }, COMPANIES)).toEqual({
      lines: [],
      unread: true,
    });
  });

  it('leads only to the screens the reader has', () => {
    const menu = [
      { id: 'admin-users', href: '/admin/users' as Route },
      { id: 'hr-leave', href: '/hr/leave' as Route },
    ];
    expect(standingLinks(menu, USER)).toEqual({
      openLeads: `/admin/users/${USER}`,
      leaveToDecide: '/hr/leave',
    });
    expect(standingLinks([], USER)).toEqual({});
  });
});

const left = (over: Partial<LeftSignInDto> = {}): LeftSignInDto => ({
  userId: USER,
  name: 'Mohan Lal',
  companies: [
    { entityId: 2, roleKey: 'store_manager', employeeId: RECORD, leftOn: '2026-12-01' },
    { entityId: 1, roleKey: 'store_manager', employeeId: null, leftOn: null },
  ],
  onStaffElsewhere: false,
  takenOff: false,
  canChangeAccess: true,
  ...over,
});

describe('what an Executive does about somebody who left', () => {
  it('suspends them, or changes their roles where another company has them at work', () => {
    expect(leftStep(left(), READER)).toBe('suspend');
    expect(leftStep(left({ onStaffElsewhere: true }), READER)).toBe('roles');
  });

  it('views every company they work in first', () => {
    expect(leftStep(left({ canChangeAccess: false }), READER)).toBe('every_company');
    expect(leftStep(left({ canChangeAccess: false, onStaffElsewhere: true }), READER)).toBe(
      'every_company',
    );
  });

  it('asks another Executive where it is they who left, whatever companies are viewed', () => {
    for (const over of [{}, { onStaffElsewhere: true }, { canChangeAccess: false }]) {
      expect(leftStep(left(over), USER)).toBe('another_executive');
    }
  });

  it('reads the day only where a record of theirs is read', () => {
    expect(leftFacts(left(), COMPANIES)).toEqual({
      leftOn: '2026-12-01',
      where: 'Second and First',
    });
    const [, elsewhere] = left().companies;
    expect(
      leftFacts(left({ companies: elsewhere === undefined ? [] : [elsewhere] }), COMPANIES),
    ).toEqual({ leftOn: null, where: 'First' });
  });
});

describe('whether their page in People lists what stands in a name', () => {
  const user = { id: USER, status: 'offboarded', left: true } as const;

  it('does of whoever left or is suspended, and no more once a staff list has them back', () => {
    expect(handsOver(user, null)).toBe(true);
    expect(handsOver({ ...user, left: false }, null)).toBe(false);
    expect(handsOver({ ...user, status: 'suspended', left: false }, null)).toBe(true);
  });

  it('does of whoever left and can still sign in, and not of anybody at work', () => {
    const active = { status: 'active', left: false } as const;
    expect(handsOver(active, { userId: USER })).toBe(true);
    expect(handsOver(active, null)).toBe(false);
  });
});

describe('whose sign-in the night closed', () => {
  const row = (entityId: number, employeeId: string | null, userId = USER): NightClosedDto => ({
    entityId,
    userId,
    name: 'Mohan Lal',
    employeeId,
    backOnStaff: false,
    stillClosed: true,
    canChangeAccess: true,
  });

  it('is a line for each staff record, and one line for a person with none here', () => {
    expect(nightClosedLines([row(1, RECORD), row(2, null)])).toEqual([row(1, RECORD)]);
    expect(nightClosedLines([row(1, null), row(2, null)])).toEqual([row(1, null)]);
    expect(nightClosedLines([row(1, RECORD), row(1, null, RECORD)])).toHaveLength(2);
  });
});

describe('the leave that does not come back with a person', () => {
  const leave = {
    state: 'approved' as const,
    withdrawnAt: '2026-12-01T06:00:00.000Z',
    fromDate: '2026-12-10',
    toDate: '2026-12-12',
    approvedToDate: '2026-12-15',
  };
  it('names the days cut off the end, and the whole of leave cancelled whole', () => {
    expect(leaveNotBack([leave], '2026-12-12')).toEqual([{ from: '2026-12-13', to: '2026-12-15' }]);
    expect(
      leaveNotBack(
        [{ ...leave, state: 'cancelled', toDate: '2026-12-15', approvedToDate: null }],
        '2026-12-05',
      ),
    ).toEqual([{ from: '2026-12-10', to: '2026-12-15' }]);
  });

  it('leaves out leave over by the last day, and leave never cancelled', () => {
    expect(leaveNotBack([leave], '2026-12-15')).toEqual([]);
    expect(leaveNotBack([{ ...leave, withdrawnAt: null }], '2026-12-05')).toEqual([]);
  });
});
