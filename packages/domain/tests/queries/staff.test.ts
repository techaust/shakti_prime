import {
  newId,
  type Principal,
  type RoleKey,
  type StaffPageDto,
  type StaffRowDto,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { attendanceMonthTotals } from '../../src/queries/hr/attendance';
import { attendancePerson } from '../../src/hr/attendance-load';
import { readIncentiveStatement } from '../../src/queries/hr/incentives';
import { listStaff, readPersonFigures } from '../../src/queries/hr/staff';

/**
 * Staff and one person's figures (docs/runs/phase7/vs-people.md point 18, read 15): each tab's count
 * is its rows', page after page, under a search; what a record lacks is for HR and the Executive;
 * a figure its reader may not have is left out of the answer, never nought. Company 4's people of
 * this file; every name and amount is a synthetic test value.
 */

const E = 4;
const SECOND = 3;
const TAG = testTag(8);
/** Wednesday 14 October 2026, 11:30 in India. */
const NOW = new Date('2026-10-14T06:00:00Z');
const MONTHS = ['1988-03', '1988-04'] as const;

interface Person {
  principal: Principal;
  id: string;
  name: string;
}

let shift: string;
let leaveType: string;
let hr: Person;
let exec: Person;
let gm: Person;
let lead: Person;
let member: Person;
let ruleId: string;

/** A day in India so many days from now, by the clock the database reads. */
const daysFromNow = (n: number): string => istCalendarDate(new Date(Date.now() + n * 86_400_000));

const insertStaff = async (
  name: string,
  extra: {
    userId?: string;
    managerId?: string | null;
    shiftId?: string | null;
    leftOn?: string;
    joinedOn?: string;
    entityId?: number;
  } = {},
): Promise<string> => {
  const id = newId();
  const entityId = extra.entityId ?? E;
  await asMigrator(
    (m) => m`insert into employees (id, entity_id, user_id, name, manager_id, shift_id, joined_on,
                                    left_on, active, created_by)
             values (${id}, ${entityId}, ${extra.userId ?? null}, ${name},
                     ${extra.managerId ?? null}, ${extra.shiftId ?? null},
                     ${extra.joinedOn ?? '2026-01-01'}, ${extra.leftOn ?? null},
                     ${extra.leftOn === undefined}, ${hr.principal.id})`,
  );
  return id;
};

async function user(role: RoleKey, label: string, entityIds = [E]): Promise<Principal> {
  const u = await createTestUser(
    entityIds.map((entityId) => ({ entityId, roleKey: role })),
    { name: `Staff ${TAG} ${label}` },
  );
  return createTestPrincipal(role, entityIds, { id: u.id });
}

const movement = (employeeId: string, kind: string, days: number) =>
  asMigrator(
    (m) => m`insert into leave_balances (id, entity_id, employee_id, leave_type_id, kind, days,
                                         reason, created_by)
             values (${newId()}, ${E}, ${employeeId}, ${leaveType}, ${kind}, ${days}, 'Test movement',
                     ${hr.principal.id})`,
  );

const list = (who: Principal, input: Record<string, unknown>): Promise<StaffPageDto> =>
  asPrincipal(who, (ctx) => listStaff(ctx, { q: TAG, ...input }, NOW));

async function all(who: Principal, input: Record<string, unknown>): Promise<StaffRowDto[]> {
  const rows: StaffRowDto[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < 50; i += 1) {
    const page: StaffPageDto = await list(who, {
      limit: 3,
      ...input,
      ...(cursor === null ? {} : { cursor }),
    });
    rows.push(...page.rows);
    if (page.nextCursor === null) return rows;
    cursor = page.nextCursor;
  }
  throw new Error('the pages did not end');
}

const figures = (who: Principal, employeeId: string, month?: string) =>
  asPrincipal(who, (ctx) =>
    readPersonFigures(ctx, { employeeId, ...(month === undefined ? {} : { month }) }, NOW),
  );

const refusal = (p: Promise<unknown>) =>
  p.then(
    () => ({ code: 'answered' }),
    (e: unknown) => {
      const err = e as { code?: string; details?: { reason?: unknown } };
      return { code: err.code, reason: err.details?.reason };
    },
  );

/** The incentive rows of this file, removed at the end: a rule left behind would owe months. */
async function removeIncentives(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from incentive_accruals where rule_id = ${ruleId}`;
      await tx`delete from incentive_closes
                where entity_id = ${E} and month = any (${MONTHS.map((x) => `${x}-01`)}::date[])`;
      await tx`delete from incentive_rules where id = ${ruleId}`;
    }),
  );
}

let bare: string;
let noLeave: string;
let taken: string;
let left: string;
let hrOtherCompany: string;

beforeAll(async () => {
  [shift, leaveType, ruleId] = [newId(), newId(), newId()];
  const hrUser = await user('hr_admin', 'HR', [E, SECOND]);
  hr = { principal: hrUser, id: '', name: `Staff ${TAG} HR` };
  await asMigrator(async (m) => {
    await m`insert into shifts (id, entity_id, name, start_time, end_time, lunch_min, grace_min,
                                weekly_off_days, created_by)
            values (${shift}, ${E}, ${`Staff day ${TAG}`}, '09:30', '18:00', 30, 10, '{7}',
                    ${hrUser.id})`;
    await m`insert into leave_types (id, entity_id, name, days_per_year, carries_forward, is_paid,
                                     created_by)
            values (${leaveType}, ${E}, ${`Staff leave ${TAG}`}, 12, false, true, ${hrUser.id})`;
  });
  const staffed = async (role: RoleKey, label: string, managerId: string | null = null) => {
    const principal = role === 'hr_admin' ? hrUser : await user(role, label);
    const name = `Staff ${TAG} ${label}`;
    const id = await insertStaff(name, { userId: principal.id, managerId, shiftId: shift });
    await movement(id, 'grant', 12);
    return { principal, id, name };
  };
  exec = await staffed('executive', 'Exec');
  hr = await staffed('hr_admin', 'HR', exec.id);
  gm = await staffed('general_manager', 'GM', exec.id);
  lead = await staffed('sales_team_lead', 'Lead', gm.id);
  member = await staffed('tele_caller_lc', 'Member', lead.id);
  // Lacks everything; lacks leave alone (days taken and taken off are none given); has left.
  bare = await insertStaff(`Staff ${TAG} Bare`);
  noLeave = await insertStaff(`Staff ${TAG} No leave`, { managerId: lead.id, shiftId: shift });
  taken = await insertStaff(`Staff ${TAG} Taken`, { managerId: lead.id, shiftId: shift });
  await movement(noLeave, 'adjust', -1);
  await movement(taken, 'adjust', 2);
  left = await insertStaff(`Staff ${TAG} Left`, { leftOn: '2026-06-30' });
  await insertStaff(`Staff ${TAG} Later`, {
    managerId: lead.id,
    shiftId: shift,
    joinedOn: '2026-11-01',
  });
  hrOtherCompany = await insertStaff(`Staff ${TAG} Second company`, { entityId: SECOND });

  // One is on approved leave today.
  await asMigrator(
    (m) => m`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date,
                                         to_date, days, state, requested_by, decided_by, decided_at)
             values (${newId()}, ${E}, ${taken}, ${leaveType}, '2026-10-14', '2026-10-15', 2,
                     'approved', ${hrUser.id}, ${hrUser.id}, '2026-10-01T10:00:00+05:30')`,
  );
  // The member came in late today, and has incentives of two closed months.
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat, lng,
                 accuracy_m, distance_m, within_geofence, needs_review, selfie_file_id, created_by)
               values (${newId()}, ${E}, ${member.id}, 'office_in', '2026-10-14T10:15:00+05:30',
                       28.0229, 73.3119, 10, 5, true, false, ${newId()}, ${member.principal.id})`;
      await tx`insert into incentive_rules (id, entity_id, role_key, metric, version, effective_from,
                 mode, release_on, published_by)
               values (${ruleId}, ${E}, 'tele_caller_lc', 'calls',
                       (select coalesce(max(version), 0) + 1 from incentive_rules
                         where entity_id = ${E} and role_key = 'tele_caller_lc' and metric = 'calls'),
                       '1988-01-01', 'flat', 'month_confirmed', ${hrUser.id})`;
      for (const [i, month] of MONTHS.entries()) {
        await tx`insert into incentive_closes (id, entity_id, month, closed_by)
                 values (${newId()}, ${E}, ${`${month}-01`}, ${hrUser.id})`;
        await tx`insert into incentive_accruals (id, entity_id, seq, kind, state, outcome, user_id,
                   rule_id, month, metric, measure, amount, created_by)
                 values (${newId()}, ${E}, 0, 'accrue', 'accrued', 'earned', ${member.principal.id},
                         ${ruleId}, ${`${month}-01`}, 'calls', 10, ${(i + 1) * 100}, ${hrUser.id})`;
      }
    }),
  );
});

afterAll(async () => {
  await removeIncentives();
  await closeDb();
});

const HERE = ['Bare', 'Exec', 'GM', 'HR', 'Later', 'Lead', 'Member', 'No leave', 'Taken'];
const labels = (rows: readonly StaffRowDto[]) =>
  rows.map((r) => r.name.replace(`Staff ${TAG} `, ''));

describe('listStaff', () => {
  it('lists each tab by name, its count its rows’, page after page', async () => {
    expect(labels(await all(gm.principal, { view: 'here' }))).toEqual(HERE);
    expect(labels(await all(gm.principal, { view: 'left' }))).toEqual(['Left']);
    const inCompany = await createTestPrincipal('hr_admin', [E], { id: hr.principal.id });
    expect(labels(await all(inCompany, { view: 'missing' }))).toEqual([
      'Bare',
      'Later',
      'No leave',
    ]);
    expect((await list(inCompany, { view: 'here', limit: 1 })).counts).toEqual({
      here: 9,
      left: 1,
      missing: { any: 3, shift: 1, manager: 1, leave: 3 },
    });
    for (const [lacks, names] of [
      ['shift', ['Bare']],
      ['manager', ['Bare']],
      ['leave', ['Bare', 'Later', 'No leave']],
    ] as const) {
      expect(labels(await all(inCompany, { view: 'missing', lacks }))).toEqual(names);
    }
  });

  it('says of each record what it lacks: no leave given is no grant and no days added', async () => {
    const rows = await all(exec.principal, { view: 'here' });
    const missing = (id: string) => rows.find((r) => r.id === id)?.missing;
    expect(missing(bare)).toEqual(['shift', 'manager', 'leave']);
    expect(missing(noLeave)).toEqual(['leave']);
    expect(missing(taken)).toEqual([]);
    expect(missing(member.id)).toEqual([]);
    const [gone] = await all(exec.principal, { view: 'left' });
    expect(gone).toMatchObject({ id: left, leftOn: '2026-06-30' });
    expect(Object.keys(gone ?? {})).not.toContain('missing');
  });

  it('has somebody whose last day is still to come among who works here, until it is over', async () => {
    const name = `Leaver ${newId().slice(-12)}`;
    // The column of the record says no from the moment a last day is given; the day decides.
    const id = await insertStaff(name, { leftOn: daysFromNow(30), shiftId: shift });
    const under = (view: string) => all(hr.principal, { view, q: name });
    const lastDay = (day: string) =>
      asMigrator((m) => m`update employees set left_on = ${day} where id = ${id}`);
    for (const day of [daysFromNow(30), daysFromNow(0)]) {
      await lastDay(day);
      expect(await under('here')).toMatchObject([{ id, leftOn: day }]);
      expect(await under('missing')).toMatchObject([{ id, missing: ['manager', 'leave'] }]);
      expect(await under('left')).toEqual([]);
      expect((await figures(hr.principal, id)).missing).toEqual(['manager', 'leave']);
    }
    await lastDay(daysFromNow(-1));
    expect(await under('here')).toEqual([]);
    expect(await under('missing')).toEqual([]);
    expect(await under('left')).toMatchObject([{ id, leftOn: daysFromNow(-1) }]);
    expect(await figures(hr.principal, id)).not.toHaveProperty('missing');
  });

  it('asks for no manager of an Executive, in the company they are one of', async () => {
    const [atTop] = await all(exec.principal, { view: 'here', q: exec.name });
    expect(atTop).toMatchObject({ id: exec.id, managerName: null, missing: [] });
    expect((await figures(hr.principal, exec.id)).missing).toEqual([]);
    const abroad = await createTestUser(
      [
        { entityId: SECOND, roleKey: 'executive' },
        { entityId: E, roleKey: 'tele_caller_lc' },
      ],
      { name: 'Staff of two roles' },
    );
    const id = await insertStaff('Staff of two roles', { userId: abroad.id, shiftId: shift });
    await movement(id, 'grant', 12);
    expect((await figures(hr.principal, id)).missing).toEqual(['manager']);
  });

  it('keeps what is missing to HR and the Executive, absent for anyone else', async () => {
    for (const p of [gm, lead, member]) {
      const page = await list(p.principal, { view: 'here' });
      expect(Object.keys(page.counts).sort()).toEqual(['here', 'left']);
      expect(page.rows.filter((r) => 'missing' in r)).toEqual([]);
      expect(await refusal(list(p.principal, { view: 'missing' }))).toMatchObject({
        code: 'forbidden',
      });
    }
  });

  it('gives a team lead their team, and a person themselves with their manager’s name', async () => {
    expect(labels(await all(lead.principal, { view: 'here' }))).toEqual([
      'Later',
      'Lead',
      'Member',
      'No leave',
      'Taken',
    ]);
    const [own, ...rest] = await all(member.principal, { view: 'here' });
    expect(rest).toEqual([]);
    expect(own).toMatchObject({
      id: member.id,
      managerName: lead.name,
      shiftName: `Staff day ${TAG}`,
    });
    // Attendance of others is not theirs to read, and their own is on My attendance.
    expect(Object.keys(own ?? {})).not.toContain('today');
  });

  it('says where each person is today, of those on the staff', async () => {
    const rows = await all(gm.principal, { view: 'here' });
    const today = (id: string) => rows.find((r) => r.id === id)?.today;
    expect(today(member.id)).toBe('late');
    expect(today(lead.id)).toBe('not_in');
    // Leave comes first on the day itself, and nobody is missed whose hours are not known.
    expect(today(taken)).toBe('away');
    expect(today(bare)).toBe('no_shift');
    const later = rows.find((r) => r.name.endsWith('Later'));
    expect(later).toBeDefined();
    expect(Object.keys(later ?? {})).not.toContain('today');
  });

  it('reads the companies of the request, one or two', async () => {
    expect(labels(await all(hr.principal, { view: 'here' }))).toEqual(
      [...HERE, 'Second company'].sort(),
    );
    const one = await createTestPrincipal('hr_admin', [SECOND], { id: hr.principal.id });
    expect(ids(await all(one, { view: 'here' }))).toEqual([hrOtherCompany]);
  });

  it('is of one company when it is asked for, its counts too, and of no other', async () => {
    const second = await list(hr.principal, { view: 'here', entityId: SECOND });
    expect(ids(second.rows)).toEqual([hrOtherCompany]);
    expect(second.counts).toMatchObject({ here: 1, left: 0, missing: { any: 1 } });
    expect(labels(await all(hr.principal, { view: 'here', entityId: E }))).toEqual(HERE);
    expect(await refusal(list(exec.principal, { view: 'here', entityId: SECOND }))).toEqual({
      code: 'forbidden',
      reason: 'config_company_scope',
    });
  });
});

const ids = (rows: readonly { id: string }[]) => rows.map((r) => r.id);

describe('readPersonFigures', () => {
  it('gives HR all of it, each figure the one its own screen shows', async () => {
    const seen = await figures(hr.principal, member.id);
    expect(Object.keys(seen).sort()).toEqual(['attendance', 'incentives', 'missing']);
    const month = await asPrincipal(hr.principal, async (ctx) => {
      const person = await attendancePerson(ctx.tx, member.id);
      if (person === undefined) throw new Error('not covered');
      return (await attendanceMonthTotals(ctx.tx, [person], '2026-10', NOW)).get(member.id);
    });
    // The 1st to the 14th without its two Sundays.
    expect(seen.attendance).toEqual({
      month: '2026-10',
      totals: month,
      workingDays: 12,
      leaveDays: 0,
    });
    expect(seen.attendance?.totals.late).toBe(1);
    const statement = await asPrincipal(hr.principal, (ctx) =>
      readIncentiveStatement(ctx, {
        entityId: E,
        month: '1988-04',
        payeeKind: 'person',
        payeeId: member.principal.id,
      }),
    );
    expect(seen.incentives).toEqual({
      month: '1988-04',
      confirmed: false,
      totals: statement.totals,
    });
    expect(statement.totals.earned).toBe('200.00');
  });

  it('says none, not nothing, to a reader of someone with no incentive', async () => {
    const seen = await figures(hr.principal, bare);
    expect(seen).toMatchObject({ incentives: null, missing: ['shift', 'manager', 'leave'] });
  });

  it('leaves out what its reader may not have, never a nought in its place', async () => {
    // The GM and the lead read the person and their attendance, never their pay or their record.
    for (const p of [gm, lead]) {
      expect(Object.keys(await figures(p.principal, member.id))).toEqual(['attendance']);
    }
    // The person reads their own attendance and incentives.
    expect(Object.keys(await figures(member.principal, member.id)).sort()).toEqual([
      'attendance',
      'incentives',
    ]);
  });

  it('is not there for someone who does not read the person', async () => {
    for (const [p, id] of [
      [member.principal, lead.id],
      [lead.principal, bare],
      [gm.principal, hrOtherCompany],
      [await createTestPrincipal('accounts', [E]), member.id],
      [await createTestPrincipal('project_manager', [E]), member.id],
      [await createTestPrincipal('hr_admin', [SECOND], { id: hr.principal.id }), member.id],
    ] as const) {
      expect(await refusal(figures(p, id))).toEqual({
        code: 'not_found',
        reason: 'employee_missing',
      });
    }
  });
});
