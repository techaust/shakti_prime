import {
  EmployeeFormFacts,
  LEAVE_AWAY_DAYS_MAX,
  newId,
  type EmployeeDto,
  type LeaveAwayDto,
  type LeavePreviewDto,
  type LeaveRequestDto,
  type LeaveTypeDto,
  type Principal,
  type RoleKey,
  type ShiftDto,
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
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { createEmployee, updateEmployee } from '../../src/commands/hr/employees';
import {
  adjustLeave,
  approveLeave,
  requestLeave,
  withdrawLeave,
} from '../../src/commands/hr/leave';
import { setHoliday, setLeaveType, setShift } from '../../src/commands/hr/settings';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { getLeaveScreen, readLeaveRequest } from '../../src/queries/hr/hr';
import { readDaysOff, readLeaveAway, readLeavePreview } from '../../src/queries/hr/leave-reads';

/**
 * Leave before it is asked for, and who is away (docs/runs/phase7/vs-people.md points 14 and 17,
 * reads 11 and 12): the days shown are the days the command stores; who is away names nobody
 * outside the caller's own reading, and never the kind of leave or its note. The people, shifts and
 * leave types are this file's own, in company 3, their days in 2041 and 2042. Every figure is a
 * synthetic test value, never a client's leave rule.
 */

const E = 3;
const OTHER = 4;
const TAG = testTag(8);
const KIND = 'Leave kind';
const NOTE = `private note ${TAG}`;

let hr: Principal;
let gm: Principal;
let lead: Principal;
let pm: Principal;
let caller: Principal;
let outsider: Principal;
let sixDay: ShiftDto;
let fiveDay: ShiftDto;
let casual: LeaveTypeDto;
let leadStaff: EmployeeDto;
let own: EmployeeDto;
let team: EmployeeDto;
let elsewhere: EmployeeDto;

function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox, now: new Date() }, input),
  ) as Promise<T>;
}

async function person(role: RoleKey, name: string, entityIds = [E]): Promise<Principal> {
  const user = await createTestUser(
    entityIds.map((entityId) => ({ entityId, roleKey: role })),
    { name: `${name} ${TAG}` },
  );
  return createTestPrincipal(role, entityIds, { id: user.id });
}

const staff = (name: string, extra: Record<string, unknown> = {}) =>
  run<EmployeeDto>(hr, createEmployee, {
    entityId: E,
    name: `${name} ${TAG}`,
    joinedOn: '2030-01-01',
    ...extra,
  });

const shift = (name: string, weeklyOffDays: number[]) =>
  run<ShiftDto>(hr, setShift, {
    entityId: E,
    name: `${name} ${TAG}`,
    startTime: '09:30',
    endTime: '18:00',
    lunchMinutes: 30,
    graceMinutes: 10,
    weeklyOffDays,
  });

const hrIn = (entityId: number) => createTestPrincipal('hr_admin', [entityId], { id: hr.id });

const preview = (who: Principal, input: Record<string, unknown>): Promise<LeavePreviewDto> =>
  asPrincipal(who, (ctx) => readLeavePreview(ctx, input));

const away = (who: Principal, fromDate: string, toDate: string): Promise<LeaveAwayDto> =>
  asPrincipal(who, (ctx) => readLeaveAway(ctx, { entityId: E, fromDate, toDate }));

/** Leave written straight, in a state the test names, with a note nobody else may read. */
async function leave(
  who: EmployeeDto,
  fromDate: string,
  toDate: string,
  state: 'approved' | 'requested' | 'cancelled' | 'rejected' = 'approved',
): Promise<string> {
  const id = newId();
  const decided = state === 'requested' ? null : hr.id;
  await asMigrator(
    (m) => m`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date,
                                         to_date, days, state, note, requested_by, decided_by,
                                         decided_at)
             values (${id}, ${E}, ${who.id}, ${casual.id}, ${fromDate}, ${toDate}, 1, ${state},
                     ${NOTE}, ${hr.id}, ${decided}, ${decided === null ? null : new Date()})`,
  );
  return id;
}

const refusal = (p: Promise<unknown>) =>
  p.then(
    () => ({ code: 'answered' }),
    (e: unknown) => {
      const err = e as { code?: string; details?: { reason?: unknown } };
      return { code: err.code, reason: err.details?.reason };
    },
  );

/**
 * Removes the leave and the holidays of this file, an earlier run's too: the days are fixed, and a
 * company's leave of a day is counted whole.
 */
async function removeOwn(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const kinds = tx`select id from leave_types where name like ${`${KIND} %`}`;
      await tx`delete from leave_balances where leave_type_id in (${kinds})`;
      await tx`delete from leave_requests where leave_type_id in (${kinds})`;
      await tx`delete from holidays where name like ${`${KIND} %`}`;
    }),
  );
}

beforeAll(async () => {
  await removeOwn();
  hr = await person('hr_admin', 'Leave HR', [E, OTHER]);
  gm = await person('general_manager', 'Leave GM');
  lead = await person('sales_team_lead', 'Leave Lead');
  pm = await person('project_manager', 'Leave PM');
  caller = await person('tele_caller_cc', 'Leave Caller');
  outsider = await person('tele_caller_lc', 'Leave Outsider');
  sixDay = await shift('Six days', [7]);
  fiveDay = await shift('Five days', [6, 7]);
  casual = await run<LeaveTypeDto>(hr, setLeaveType, {
    entityId: E,
    name: `${KIND} ${TAG}`,
    daysPerYear: 12,
    carriesForward: false,
    paid: true,
  });
  leadStaff = await staff('Lead', { userId: lead.id });
  own = await staff('Own', { userId: caller.id, managerId: leadStaff.id, shiftId: sixDay.id });
  team = await staff('Team', { managerId: leadStaff.id });
  elsewhere = await staff('Elsewhere', { userId: outsider.id });
  await run(hr, adjustLeave, {
    employeeId: own.id,
    leaveTypeId: casual.id,
    kind: 'grant',
    days: 10.5,
    reason: 'Test grant with half a day',
  });
  // Wednesday 25 December 2041 and Wednesday 1 January 2042.
  for (const [date, name] of [
    ['2041-12-25', 'closed'],
    ['2042-01-01', 'new year'],
  ] as const)
    await run(hr, setHoliday, {
      entityId: E,
      date,
      name: `${KIND} ${name} ${TAG}`,
      expectedUpdatedAt: null,
    });
  // Leave in the days asked for below, over February 2041.
  await leave(own, '2041-01-28', '2041-02-05');
  await leave(own, '2041-02-20', '2041-02-20');
  await leave(team, '2041-02-04', '2041-02-05');
  await leave(leadStaff, '2041-02-05', '2041-02-05');
  await leave(elsewhere, '2041-02-05', '2041-03-04');
  // Never away: asked for only, refused, or taken back whole.
  await leave(team, '2041-02-10', '2041-02-10', 'requested');
  await leave(team, '2041-02-11', '2041-02-11', 'rejected');
  await leave(team, '2041-02-12', '2041-02-12', 'cancelled');
});

afterAll(async () => {
  await removeOwn();
  await closeDb();
});

describe('readLeavePreview', () => {
  /** Shows the days, then asks for the leave and compares what the command stored. */
  async function askedAsShown(
    who: Principal,
    fromDate: string,
    toDate: string,
  ): Promise<{ shown: LeavePreviewDto; stored: number }> {
    const input = { employeeId: own.id, leaveTypeId: casual.id, fromDate, toDate };
    const shown = await preview(who, input);
    const stored = await run<LeaveRequestDto>(who, requestLeave, input);
    return { shown, stored: stored.days };
  }

  it.each([
    ['a plain week, its Sunday left out', '2041-06-03', '2041-06-09', 6],
    ['a month’s end', '2041-06-28', '2041-07-02', 4],
    ['a year’s end with two holidays', '2041-12-23', '2042-01-02', 8],
    ['one day', '2041-08-14', '2041-08-14', 1],
  ])('counts the days the command then stores: %s', async (_what, from, to, days) => {
    const { shown, stored } = await askedAsShown(caller, from, to);
    expect({ shown: shown.days, stored }).toEqual({ shown: days, stored: days });
  });

  const onShift = (to: ShiftDto, from: ShiftDto) =>
    run(hr, updateEmployee, {
      id: own.id,
      userId: own.userId,
      name: own.name,
      phone: own.phone,
      managerId: own.managerId,
      shiftId: to.id,
      office: own.office,
      joinedOn: own.joinedOn,
      seen: { ...EmployeeFormFacts.parse(own), shiftId: from.id },
    });

  it('counts by the shift the person has now, after it changed', async () => {
    const week = {
      employeeId: own.id,
      leaveTypeId: casual.id,
      fromDate: '2041-09-02',
      toDate: '2041-09-08',
    };
    expect((await preview(caller, week)).days).toBe(6);
    await onShift(fiveDay, sixDay);
    const { shown, stored } = await askedAsShown(hr, week.fromDate, week.toDate);
    expect({ shown: shown.days, stored }).toEqual({ shown: 5, stored: 5 });
    await onShift(sixDay, fiveDay);
  });

  it('says what is left to the half day, below nothing too, and what waits already', async () => {
    const before = await preview(caller, {
      employeeId: own.id,
      leaveTypeId: casual.id,
      fromDate: '2041-10-07',
      toDate: '2041-10-07',
    });
    expect(before).toMatchObject({ days: 1, balance: 10.5, leftAfter: 9.5 });
    await askedAsShown(caller, '2041-10-07', '2041-10-07');
    const after = await preview(caller, {
      employeeId: own.id,
      leaveTypeId: casual.id,
      fromDate: '2041-11-04',
      toDate: '2041-11-23',
    });
    expect(after).toEqual({
      days: 18,
      balance: 10.5,
      leftAfter: -7.5,
      waitingDays: before.waitingDays + 1,
      overlaps: null,
    });
  });

  it('says which leave has one of the days already, which the command refuses', async () => {
    await leave(own, '2042-03-10', '2042-03-12');
    await leave(own, '2042-03-17', '2042-03-18', 'requested');
    await leave(own, '2042-03-24', '2042-03-25', 'cancelled');
    await leave(own, '2042-03-24', '2042-03-25', 'rejected');
    const cases = [
      ['2042-03-12', '2042-03-14', { fromDate: '2042-03-10', toDate: '2042-03-12' }, 'approved'],
      ['2042-03-18', '2042-03-18', { fromDate: '2042-03-17', toDate: '2042-03-18' }, 'requested'],
      ['2042-03-05', '2042-03-31', { fromDate: '2042-03-10', toDate: '2042-03-12' }, 'approved'],
    ] as const;
    for (const [fromDate, toDate, held, state] of cases) {
      const input = { employeeId: own.id, leaveTypeId: casual.id, fromDate, toDate };
      expect((await preview(caller, input)).overlaps).toEqual({ ...held, state });
      expect(await refusal(run(caller, requestLeave, input))).toMatchObject({
        reason: 'leave_overlaps',
      });
    }
    // The days between, and days taken back or turned down, are free.
    for (const [fromDate, toDate] of [
      ['2042-03-13', '2042-03-15'],
      ['2042-03-24', '2042-03-25'],
    ]) {
      const free = { employeeId: own.id, leaveTypeId: casual.id, fromDate, toDate };
      expect((await preview(caller, free)).overlaps).toBeNull();
    }
  });

  it('answers a span of days off with no day, which the command refuses', async () => {
    const sunday = {
      employeeId: own.id,
      leaveTypeId: casual.id,
      fromDate: '2041-06-16',
      toDate: '2041-06-16',
    };
    expect((await preview(caller, sunday)).days).toBe(0);
    expect(await refusal(run(caller, requestLeave, sunday))).toEqual({
      code: 'validation_failed',
      reason: 'leave_no_working_days',
    });
  });

  it('refuses what the command refuses, with the same reason', async () => {
    const good = {
      employeeId: own.id,
      leaveTypeId: casual.id,
      fromDate: '2041-06-03',
      toDate: '2041-06-04',
    };
    const cases: [string, Principal, Record<string, unknown>][] = [
      ['another person’s', outsider, good],
      ['a report’s, for their manager', lead, good],
      ['another company', await hrIn(OTHER), good],
      ['dates turned round', caller, { ...good, toDate: '2041-06-01' }],
      ['no such date', caller, { ...good, toDate: '2041-06-31' }],
      ['over a year', caller, { ...good, toDate: '2043-06-04' }],
      ['no such kind of leave', caller, { ...good, leaveTypeId: newId() }],
    ];
    for (const [what, who, input] of cases) {
      const shown = await refusal(preview(who, input));
      const asked = await refusal(run(who, requestLeave, input));
      expect({ what, ...shown }).toEqual({ what, ...asked });
      expect(shown.code).not.toBe('answered');
    }
  });
});

describe('readLeaveAway', () => {
  const ours = (a: LeaveAwayDto) => a.people.filter((p) => p.name.endsWith(TAG));

  it('names to a team lead only themselves and their team, and counts nobody else', async () => {
    const seen = await away(lead, '2041-02-01', '2041-02-28');
    expect(seen).toMatchObject({ wholeCompany: false, peopleCount: 3 });
    expect(seen.people).toEqual([
      { employeeId: own.id, name: own.name, fromDate: '2041-02-01', toDate: '2041-02-05' },
      { employeeId: team.id, name: team.name, fromDate: '2041-02-04', toDate: '2041-02-05' },
      {
        employeeId: leadStaff.id,
        name: leadStaff.name,
        fromDate: '2041-02-05',
        toDate: '2041-02-05',
      },
      { employeeId: own.id, name: own.name, fromDate: '2041-02-20', toDate: '2041-02-20' },
    ]);
    const count = (date: string) => seen.days.find((d) => d.date === date)?.people;
    expect(seen.days).toHaveLength(28);
    expect(
      ['2041-02-01', '2041-02-04', '2041-02-05', '2041-02-06', '2041-02-20'].map(count),
    ).toEqual([1, 2, 3, 0, 1]);
    // Asked for, refused and taken back: nobody is away.
    expect(['2041-02-10', '2041-02-11', '2041-02-12'].map(count)).toEqual([0, 0, 0]);
  });

  it('shows the whole company to HR and the GM, and says so', async () => {
    for (const p of [hr, gm]) {
      const seen = await away(p, '2041-02-05', '2041-02-05');
      expect(seen.wholeCompany).toBe(true);
      expect(
        ours(seen)
          .map((x) => x.employeeId)
          .sort(),
      ).toEqual([own.id, team.id, leadStaff.id, elsewhere.id].sort());
      expect(seen.days[0]?.people).toBe(seen.peopleCount);
    }
  });

  it('never says what kind of leave it is, its note or its request', async () => {
    const id = await leave(elsewhere, '2041-04-10', '2041-04-10');
    for (const p of [hr, gm, lead]) {
      const text = JSON.stringify([
        await away(p, '2041-02-01', '2041-02-28'),
        await away(p, '2041-04-10', '2041-04-10'),
      ]);
      expect([NOTE, casual.name, casual.id, id].filter((x) => text.includes(x))).toEqual([]);
    }
  });

  it('leaves out days cut off and days after the person left', async () => {
    const cut = await leave(team, '2041-05-06', '2041-05-10');
    await asMigrator((m) =>
      m.begin(async (tx) => {
        // As `hr.leave.withdraw` leaves it, which the next case runs itself.
        await tx`set local session_replication_role = replica`;
        await tx`update leave_requests set to_date = '2041-05-07' where id = ${cut}`;
      }),
    );
    const gone = await staff('Gone', { managerId: leadStaff.id });
    await leave(gone, '2041-05-06', '2041-05-10');
    await leave(gone, '2041-05-20', '2041-05-21');
    await asMigrator(
      (m) => m`update employees set active = false, left_on = '2041-05-08' where id = ${gone.id}`,
    );
    const seen = await away(lead, '2041-05-01', '2041-05-31');
    expect(seen.people.map((p) => [p.employeeId, p.fromDate, p.toDate])).toEqual([
      [gone.id, '2041-05-06', '2041-05-08'],
      [team.id, '2041-05-06', '2041-05-07'],
    ]);
  });

  it('follows leave cut short, then cancelled whole, and the days that came back', async () => {
    const asked = await run<LeaveRequestDto>(caller, requestLeave, {
      employeeId: own.id,
      leaveTypeId: casual.id,
      fromDate: '2041-07-08',
      toDate: '2041-07-12',
    });
    await run(lead, approveLeave, { id: asked.id });
    const july = async () => {
      const seen = await away(lead, '2041-07-01', '2041-07-31');
      const { balance } = await preview(caller, {
        employeeId: own.id,
        leaveTypeId: casual.id,
        fromDate: '2041-07-22',
        toDate: '2041-07-22',
      });
      return {
        spans: seen.people.map((p) => [p.employeeId, p.fromDate, p.toDate]),
        days: seen.days.filter((d) => d.people > 0).length,
        balance,
      };
    };
    expect(await july()).toEqual({
      spans: [[own.id, '2041-07-08', '2041-07-12']],
      days: 5,
      balance: 5.5,
    });
    const reason = 'Test cancel';
    await run(hr, withdrawLeave, {
      id: asked.id,
      lastDayKept: '2041-07-09',
      seenToDate: '2041-07-12',
      seenDaysKept: 2,
      reason,
    });
    expect(await july()).toEqual({
      spans: [[own.id, '2041-07-08', '2041-07-09']],
      days: 2,
      balance: 8.5,
    });
    await run(hr, withdrawLeave, {
      id: asked.id,
      lastDayKept: null,
      seenToDate: '2041-07-09',
      reason,
    });
    expect(await july()).toEqual({ spans: [], days: 0, balance: 10.5 });
  });

  it('is for whoever decides leave, in a company of theirs, a few weeks at a time', async () => {
    for (const p of [caller, pm]) {
      expect(await refusal(away(p, '2041-02-05', '2041-02-05'))).toMatchObject({
        code: 'forbidden',
      });
    }
    expect(
      await refusal(
        asPrincipal(gm, (ctx) =>
          readLeaveAway(ctx, { entityId: OTHER, fromDate: '2041-02-05', toDate: '2041-02-05' }),
        ),
      ),
    ).toEqual({ code: 'forbidden', reason: 'config_company_scope' });
    const from = Date.parse('2041-01-01T00:00:00Z');
    const last = (days: number) =>
      new Date(from + (days - 1) * 86_400_000).toISOString().slice(0, 10);
    expect((await away(gm, '2041-01-01', last(LEAVE_AWAY_DAYS_MAX))).days).toHaveLength(
      LEAVE_AWAY_DAYS_MAX,
    );
    expect(await refusal(away(gm, '2041-01-01', last(LEAVE_AWAY_DAYS_MAX + 1)))).toMatchObject({
      code: 'validation_failed',
    });
  });
});

describe('the waiting requests of getLeaveScreen', () => {
  it('say what is left and which others the caller reads are away, never the person’s own leave', async () => {
    const asked = await leave(own, '2041-03-03', '2041-03-04', 'requested');
    await leave(own, '2041-03-05', '2041-03-05');
    const names: string[] = [];
    for (const n of ['A', 'B', 'C', 'D']) {
      const other = await staff(`Report ${n}`, { managerId: leadStaff.id });
      await leave(other, '2041-03-04', '2041-03-06');
      names.push(other.name);
    }
    const rowFor = async (p: Principal) =>
      (await asPrincipal(p, (ctx) => getLeaveScreen(ctx))).toDecide.find((r) => r.id === asked);
    expect(await rowFor(lead)).toMatchObject({
      balance: 10.5,
      leftAfter: 9.5,
      othersAway: { count: 4, names: names.slice(0, 3) },
    });
    // The GM reads the person on nobody's team too, whose leave runs into those days.
    expect((await rowFor(gm))?.othersAway).toEqual({
      count: 5,
      names: [elsewhere.name, ...names.slice(0, 2)],
    });
  });
});

describe('readLeaveRequest', () => {
  const one = (p: Principal, id: string) => asPrincipal(p, (ctx) => readLeaveRequest(ctx, { id }));

  it('says of one request what its row on Leave to decide says, and who may decide it', async () => {
    const { id } = await run<LeaveRequestDto>(caller, requestLeave, {
      employeeId: own.id,
      leaveTypeId: casual.id,
      fromDate: '2041-04-09',
      toDate: '2041-04-10',
      note: NOTE,
    });
    await leave(team, '2041-04-10', '2041-04-11');
    const row = (await asPrincipal(lead, (ctx) => getLeaveScreen(ctx))).toDecide.find(
      (r) => r.id === id,
    );
    expect(row).toMatchObject({ days: 2, othersAway: { count: 1, names: [team.name] } });
    expect(await one(lead, id)).toEqual({ ...row, mine: false, canDecide: true, canApprove: true });
    expect(await one(gm, id)).toMatchObject({ canDecide: true, canApprove: true });
    // The person reads their own, with nobody else in it, and never decides it.
    expect(await one(caller, id)).toMatchObject({
      mine: true,
      canDecide: false,
      canApprove: false,
      canTakeBack: true,
      othersAway: { count: 0, names: [] },
    });
    for (const p of [outsider, pm]) {
      expect(await refusal(one(p, id))).toEqual({
        code: 'not_found',
        reason: 'leave_request_missing',
      });
    }
    // What else of the kind waits is said to the decider, on the row and on the page.
    const alone = row?.otherWaitingDays ?? -1;
    await leave(own, '2041-04-16', '2041-04-16', 'requested');
    expect(await one(lead, id)).toMatchObject({ otherWaitingDays: alone + 1 });
    expect(
      (await asPrincipal(lead, (ctx) => getLeaveScreen(ctx))).toDecide.find((r) => r.id === id),
    ).toMatchObject({ days: 2, otherWaitingDays: alone + 1 });

    await run(lead, approveLeave, { id });
    const decided = await one(lead, id);
    expect(decided.otherWaitingDays).toBe(alone + 1);
    expect(decided).toMatchObject({ state: 'approved', canDecide: false, canApprove: false });
    expect(decided.leftAfter).toBe(decided.balance);
  });

  it('lets whoever asked for the person turn it down and somebody else approve it', async () => {
    const { id } = await run<LeaveRequestDto>(hr, requestLeave, {
      employeeId: team.id,
      leaveTypeId: casual.id,
      fromDate: '2041-04-23',
      toDate: '2041-04-23',
    });
    expect(await one(hr, id)).toMatchObject({ canDecide: true, canApprove: false });
    expect(await one(lead, id)).toMatchObject({ canDecide: true, canApprove: true });
  });
});

describe('readDaysOff', () => {
  const off = (p: Principal, employeeId: string, fromDate: string, toDate: string) =>
    asPrincipal(p, (ctx) => readDaysOff(ctx, { employeeId, fromDate, toDate }));

  it('gives exactly the days the preview leaves out, each by why it is one', async () => {
    const span = { fromDate: '2041-12-23', toDate: '2042-01-02' };
    const { days } = await off(caller, own.id, span.fromDate, span.toDate);
    expect(days).toEqual([
      { date: '2041-12-25', kind: 'holiday' },
      { date: '2041-12-29', kind: 'weekly_off' },
      { date: '2042-01-01', kind: 'holiday' },
    ]);
    const taken = await preview(caller, { employeeId: own.id, leaveTypeId: casual.id, ...span });
    expect(taken.days + days.length).toBe(11);
  });

  it('is of oneself, or of anyone for HR, and never of a colleague', async () => {
    expect((await off(hr, team.id, '2041-12-25', '2041-12-25')).days).toHaveLength(1);
    expect(await refusal(off(lead, team.id, '2041-12-25', '2041-12-25'))).toMatchObject({
      code: 'forbidden',
    });
    expect(await refusal(off(caller, team.id, '2041-12-25', '2041-12-25'))).toMatchObject({
      code: 'not_found',
    });
  });
});
