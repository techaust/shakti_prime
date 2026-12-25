import {
  newId,
  type LeaveRequestDto,
  type LeaveWithdrawnDto,
  type Principal,
  type RoleKey,
  type SalarySheetCheckDto,
  type SalarySheetContentDto,
  SYSTEM_WORKERS_PRINCIPAL_ID,
} from '@shakti/contracts';
import {
  ALL_ENTITY_IDS,
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  principalFor,
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand } from '../../src/command/execute';
import { runCommand } from '../../src/command/run-command';
import { createEmployee } from '../../src/commands/hr/employees';
import {
  adjustLeave,
  approveLeave,
  requestLeave,
  withdrawLeave,
} from '../../src/commands/hr/leave';
import { issueSalarySheet } from '../../src/commands/hr/salary-sheets';
import { setHoliday, setLeaveType, setShift } from '../../src/commands/hr/settings';
import { recordLeaveUnavailability } from '../../src/commands/projects/leave-unavailability';
import { loadAttendanceDays } from '../../src/hr/attendance-load';
import { countLeaveDays, datesBetween, isoWeekday } from '../../src/hr/leave-days';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { getEmployee, getLeaveWithdrawal } from '../../src/queries/hr/hr';
import { checkSalarySheetMonth } from '../../src/queries/hr/salary-sheets';

// Leave cut short says one number everywhere (docs/03-roadmap-appendix/phase5.md §6.4): the
// question HR confirms, the request, the balance, the visit board, attendance and the salary sheet,
// also when a holiday or the shift changed after the approval. The people, shifts, holidays and
// leave are this file's own, in company 3 and in a random year of 1990 to 2017, so a second run
// meets none of its people or leave. Every figure is a synthetic test value.

const E = 3;
const TAG = testTag(6);
const YEAR = 1990 + Math.floor(Math.random() * 28);
const JOINED = `${String(YEAR)}-01-01`;

/** The Monday of the week that holds a day of the test year. */
const mondayOf = (month: number, day: number, year = YEAR): Date => {
  const t = Date.UTC(year, month - 1, day);
  return new Date(t - ((new Date(t).getUTCDay() + 6) % 7) * 86_400_000);
};
/** The calendar date `n` days after a Monday. */
const on = (monday: Date, n: number): string =>
  new Date(monday.getTime() + n * 86_400_000).toISOString().slice(0, 10);

let hr: Principal;
let gm: Principal;
let casual: string;
const shifts = { six: '', five: '' };

function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ) as Promise<T>;
}

async function person(role: RoleKey, entityIds: number[] = [E]): Promise<Principal> {
  const user = await createTestUser(
    entityIds.map((entityId) => ({ entityId, roleKey: role })),
    { name: `Leave days ${role}` },
  );
  return createTestPrincipal(role, entityIds, { id: user.id });
}

async function staff(shiftId: string | null) {
  const engineer = await person('field_engineer');
  const { id } = await run<{ id: string }>(hr, createEmployee, {
    entityId: E,
    userId: engineer.id,
    shiftId,
    name: `Leave days ${TAG}`,
    joinedOn: JOINED,
  });
  return id;
}

const setShiftOf = (employeeId: string, shiftId: string | null) =>
  asMigrator((m) => m`update employees set shift_id = ${shiftId} where id = ${employeeId}`);

const holiday = (date: string) =>
  run(hr, setHoliday, {
    entityId: E,
    date,
    name: `Leave days holiday ${date} ${TAG}`,
    expectedUpdatedAt: null,
  });

async function approved(employeeId: string, fromDate: string, toDate: string) {
  const { id } = await run<LeaveRequestDto>(hr, requestLeave, {
    employeeId,
    leaveTypeId: casual,
    fromDate,
    toDate,
  });
  return run<LeaveRequestDto>(gm, approveLeave, { id });
}

const shown = (id: string, lastDayKept: string | null) =>
  asPrincipal(hr, (ctx) => getLeaveWithdrawal(ctx, { id, lastDayKept }));

const cut = (
  leave: Pick<LeaveRequestDto, 'id' | 'toDate'>,
  lastDayKept: string | null,
  more = {},
) =>
  run<LeaveWithdrawnDto>(hr, withdrawLeave, {
    id: leave.id,
    lastDayKept,
    seenToDate: leave.toDate,
    reason: 'The plans changed',
    ...more,
  });

/** The days on leave attendance shows for the person, whatever the day is besides. */
async function onLeave(employeeId: string, from: string, to: string): Promise<string[]> {
  return asPrincipal(hr, async ({ tx }) => {
    const rows = await asMigrator(
      (m) => m<{ shift: string | null }[]>`
        select shift_id::text as shift from employees where id = ${employeeId}`,
    );
    const who = {
      id: employeeId,
      entityId: E,
      shiftId: rows[0]?.shift ?? null,
      joinedOn: JOINED,
      leftOn: null,
    };
    const { days } = await loadAttendanceDays(tx, [who], from, to, new Date());
    return (days.get(employeeId) ?? []).filter((d) => d.status === 'on_leave').map((d) => d.date);
  });
}

const balanceOf = async (employeeId: string): Promise<number> => {
  const sheet = await asPrincipal(hr, (ctx) => getEmployee(ctx, { id: employeeId }));
  return sheet.balances.find((b) => b.leaveTypeId === casual)?.days ?? 0;
};

beforeAll(async () => {
  hr = await person('hr_admin', [...ALL_ENTITY_IDS]);
  gm = await person('general_manager');
  const shift = async (name: string, weeklyOffDays: number[]) =>
    (
      await run<{ id: string }>(hr, setShift, {
        entityId: E,
        name: `Leave days ${name} ${TAG}`,
        startTime: '09:30',
        endTime: '18:00',
        lunchMinutes: 30,
        graceMinutes: 10,
        weeklyOffDays,
      })
    ).id;
  shifts.six = await shift('six', [7]);
  shifts.five = await shift('five', [6, 7]);
  casual = (
    await run<{ id: string }>(hr, setLeaveType, {
      entityId: E,
      name: `Leave days casual ${TAG}`,
      daysPerYear: 12,
      carriesForward: false,
      paid: true,
    })
  ).id;
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`delete from unavailability where leave_request_id in (
                 select id from leave_requests where leave_type_id = ${casual})`;
      // Nobody of this file is on the staff of a month another suite reads.
      await tx`update employees set active = false, left_on = ${`${String(YEAR + 1)}-12-31`}
                where entity_id = ${E} and name like ${`Leave days%${TAG}`}`;
      await tx`delete from holidays where entity_id = ${E} and name like ${`%${TAG}`}`;
    }),
  );
  await closeDb();
});

describe('leave cut short after a holiday or the shift changed', () => {
  it('a holiday added inside the part that is given back: the days that stay are the ones kept', async () => {
    const week = mondayOf(3, 12);
    const employee = await staff(shifts.six);
    const leave = await approved(employee, on(week, 0), on(week, 4));
    expect(leave.days).toBe(5);
    await holiday(on(week, 2));
    // Kept to Tuesday: two days stay, and the other three all go back.
    expect(await shown(leave.id, on(week, 1))).toMatchObject({
      daysKept: 2,
      daysReturned: 3,
      balanceAfter: -2,
    });
    const answer = await cut(leave, on(week, 1));
    expect(answer).toMatchObject({ daysKept: 2, daysReturned: 3, balanceAfter: -2 });
    expect(answer.request).toMatchObject({ days: 2, toDate: on(week, 1) });
    expect(await balanceOf(employee)).toBe(-2);
    expect(await onLeave(employee, on(week, 0), on(week, 6))).toEqual([on(week, 0), on(week, 1)]);
  });

  it('a holiday added inside the part that is kept goes back as well', async () => {
    const week = mondayOf(4, 16);
    const employee = await staff(shifts.six);
    const leave = await approved(employee, on(week, 0), on(week, 4));
    await holiday(on(week, 2));
    // Kept to Thursday: Monday, Tuesday and Thursday are leave; the holiday and Friday go back.
    const answer = await cut(leave, on(week, 3));
    expect(answer).toMatchObject({ daysKept: 3, daysReturned: 2, balanceAfter: -3 });
    expect(answer.request.days).toBe(3);
    expect(await balanceOf(employee)).toBe(-3);
  });

  it('a shift given after the approval, and one taken away', async () => {
    const week = mondayOf(5, 14);
    const given = await staff(null);
    const seven = await approved(given, on(week, 0), on(week, 6));
    expect(seven.days).toBe(7);
    await setShiftOf(given, shifts.five);
    expect(await cut(seven, on(week, 0))).toMatchObject({ daysKept: 1, daysReturned: 6 });
    expect(await balanceOf(given)).toBe(-1);

    const taken = await staff(shifts.five);
    const five = await approved(taken, on(week, 0), on(week, 6));
    expect(five.days).toBe(5);
    await setShiftOf(taken, null);
    const two = await cut(five, on(week, 1));
    expect(two).toMatchObject({ daysKept: 2, daysReturned: 3 });
    // Monday alone was refused with "no working day would be left"; it is one.
    expect(await cut(two.request, on(week, 0))).toMatchObject({ daysKept: 1, daysReturned: 1 });
    expect(await balanceOf(taken)).toBe(-1);
    expect(await onLeave(taken, on(week, 0), on(week, 6))).toEqual([on(week, 0)]);
  });

  it('never takes more days than the leave had', async () => {
    const week = mondayOf(6, 11);
    const employee = await staff(shifts.five);
    const leave = await approved(employee, on(week, 0), on(week, 6));
    await setShiftOf(employee, null);
    // With no shift, six days are kept as working days now; the leave took five.
    const answer = await cut(leave, on(week, 5));
    expect(answer).toMatchObject({ daysKept: 5, daysReturned: 0, balanceAfter: -5 });
    expect(await balanceOf(employee)).toBe(-5);
    // Cancelled whole, exactly what was taken goes back.
    expect(await cut(answer.request, null)).toMatchObject({ daysReturned: 5, balanceAfter: 0 });
    expect(await balanceOf(employee)).toBe(0);
  });

  it('refuses only when no working day is kept', async () => {
    const week = mondayOf(7, 16);
    const employee = await staff(shifts.six);
    const leave = await approved(employee, on(week, 0), on(week, 2));
    await holiday(on(week, 0));
    await expect(cut(leave, on(week, 0))).rejects.toMatchObject({
      details: { reason: 'leave_nothing_left' },
    });
    expect(await cut(leave, on(week, 1))).toMatchObject({ daysKept: 1, daysReturned: 2 });
  });

  it('is refused when the days that stay are no longer those the person saw', async () => {
    const week = mondayOf(8, 13);
    const employee = await staff(shifts.six);
    const leave = await approved(employee, on(week, 0), on(week, 4));
    const seen = await shown(leave.id, on(week, 2));
    expect(seen.daysKept).toBe(3);
    // A holiday is added between the question and the answer.
    await holiday(on(week, 1));
    await expect(cut(leave, on(week, 2), { seenDaysKept: seen.daysKept })).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'leave_changed' },
    });
    expect(await balanceOf(employee)).toBe(-5);
    const again = await shown(leave.id, on(week, 2));
    expect(await cut(leave, on(week, 2), { seenDaysKept: again.daysKept })).toMatchObject({
      daysKept: 2,
      daysReturned: 3,
    });
  });
});

describe('one number everywhere', () => {
  it('across a year’s end with the December sheet made: the question, balance, attendance and sheet', async () => {
    const employee = await staff(shifts.six);
    // Half a day over, so the balance is no whole number.
    await run(hr, adjustLeave, {
      employeeId: employee,
      leaveTypeId: casual,
      kind: 'grant',
      days: 10.5,
      reason: 'Test grant',
    });
    const week = mondayOf(12, 31);
    // From the Thursday before the year's last Monday, ten working days or so.
    const [first, last] = [on(week, -4), on(week, 8)];
    const leave = await approved(employee, first, last);
    const month = first.slice(0, 7);
    const issue = async (seenVersion: number, reason?: string) => {
      const { figures } = await asPrincipal(hr, (ctx) =>
        checkSalarySheetMonth(ctx, { entityId: E, month }),
      );
      return run<SalarySheetContentDto>(hr, issueSalarySheet, {
        entityId: E,
        month,
        seenVersion,
        seen: { figures },
        ...(reason === undefined ? {} : { reason }),
      });
    };
    // A sheet is never deleted, so a database used before may hold this December's already.
    const [standing] = await asMigrator(
      (m) => m<{ version: number }[]>`
        select coalesce(max(version), 0)::int as version from salary_sheets
         where entity_id = ${E} and to_char(month_end, 'YYYY-MM') = ${month}`,
    );
    const version = standing?.version ?? 0;
    const made = await issue(version, version === 0 ? undefined : 'Another run of this test');
    // A holiday on the Friday, after the approval and the sheet.
    await holiday(on(week, -3));
    // Kept to the Saturday: the Thursday and the Saturday are leave.
    const kept = on(week, -2);
    const question = await shown(leave.id, kept);
    const answer = await cut(leave, kept, { seenDaysKept: question.daysKept });
    expect(question).toMatchObject({ daysKept: 2, daysReturned: leave.days - 2 });
    expect(answer).toMatchObject({
      daysKept: question.daysKept,
      daysReturned: question.daysReturned,
      balanceAfter: question.balanceAfter,
    });
    expect(answer.request.days).toBe(2);
    expect(answer.balanceAfter).toBe(8.5);
    expect(await balanceOf(employee)).toBe(8.5);
    // Attendance marks every calendar day of the leave (§7.4), the holiday among them; the working
    // days among those are the number the balance took.
    const days = await onLeave(employee, first, last);
    expect(days).toEqual(datesBetween(first, kept));
    expect(days.filter((d) => d !== on(week, -3) && isoWeekday(d) !== 7)).toHaveLength(
      answer.daysKept,
    );
    // The sheet counts attendance's own days; the version made before stays as it was.
    const line = (content: SalarySheetContentDto) =>
      content.lines.find((l) => l.employeeId === employee);
    const before = line(made)?.paidLeaveDays ?? 0;
    let checked: SalarySheetCheckDto['lines'][number] | undefined;
    for (let cursor: string | null = null, more = true; more;) {
      const page: SalarySheetCheckDto = await asPrincipal(hr, (ctx) =>
        checkSalarySheetMonth(ctx, { entityId: E, month, cursor }),
      );
      checked ??= page.lines.find((l) => l.employeeId === employee);
      cursor = page.nextCursor;
      more = cursor !== null;
    }
    expect(checked).toMatchObject({
      changed: true,
      paidLeaveDays: days.length,
    });
    const next = await issue(version + 1, 'Leave cut short after the first sheet');
    expect(line(next)?.paidLeaveDays).toBe(days.length);
    expect(line(next)?.paidLeaveDays).toBeLessThan(before);
  });

  it('for leave to come: the board’s stretch holds exactly the days kept', async () => {
    const week = mondayOf(3, 12, 2061);
    const employee = await staff(shifts.five);
    const leave = await approved(employee, on(week, 0), on(week, 11));
    await holiday(on(week, 7));
    const answer = await cut(leave, on(week, 8));
    await run(
      { ...principalFor('system:workers', [E]), id: SYSTEM_WORKERS_PRINCIPAL_ID },
      recordLeaveUnavailability,
      { entityId: E, leaveRequestId: leave.id },
    );
    const [row] = await asMigrator(
      (m) => m<{ first: string; last: string }[]>`
        select to_char(starts_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as first,
               to_char(ends_at at time zone 'Asia/Kolkata' - interval '1 day', 'YYYY-MM-DD') as last
          from unavailability where leave_request_id = ${leave.id}`,
    );
    expect(row).toEqual({ first: on(week, 0), last: on(week, 8) });
    // Monday to Friday, then Tuesday: the second Monday is the holiday.
    expect(answer.daysKept).toBe(6);
    expect(
      countLeaveDays({
        fromDate: row?.first ?? '',
        toDate: row?.last ?? '',
        weeklyOffDays: [6, 7],
        holidays: new Set([on(week, 7)]),
      }),
    ).toBe(answer.daysKept);
  });
});

describe('the days cancelled, as the question names them', () => {
  const asked = (id: string, lastDayKept: string | null, now: Date) =>
    asPrincipal(hr, (ctx) => getLeaveWithdrawal(ctx, { id, lastDayKept }, now));
  const noon = (date: string) => new Date(`${date}T06:30:00.000Z`);

  it('says the first and last of them, and which are gone or today without a check-in', async () => {
    const week = mondayOf(2, 12);
    const employee = await staff(shifts.six);
    // Monday to the Sunday after next, a day off.
    const leave = await approved(employee, on(week, 0), on(week, 13));
    const all = { leaveToDate: on(week, 13), cancelledTo: on(week, 13) };
    expect(await asked(leave.id, null, noon(on(week, -1)))).toMatchObject({
      ...all,
      cancelledFrom: on(week, 0),
      daysAbsent: 'none',
    });
    const absent = async (lastDayKept: string | null, now: Date) =>
      (await asked(leave.id, lastDayKept, now)).daysAbsent;
    expect(await absent(null, noon(on(week, 0)))).toBe('today');
    expect(await absent(null, noon(on(week, 2)))).toBe('gone_and_today');
    expect(await asked(leave.id, on(week, 2), noon(on(week, 2)))).toMatchObject({
      ...all,
      cancelledFrom: on(week, 3),
      daysAbsent: 'none',
    });
    expect(await absent(on(week, 1), noon(on(week, 2)))).toBe('today');
    // The Sunday is a day off, which is never Absent, today or gone.
    expect(await absent(null, noon(on(week, 6)))).toBe('gone');
    expect(await absent(on(week, 5), noon(on(week, 6)))).toBe('none');
    expect(await absent(null, noon(on(week, 20)))).toBe('gone');
    // Midnight in India, not in UTC, begins the day.
    expect(await absent(null, new Date(`${on(week, -1)}T18:29:59.000Z`))).toBe('none');
    expect(await absent(null, new Date(`${on(week, -1)}T18:30:00.000Z`))).toBe('today');
    // Nobody without a shift is Absent.
    await setShiftOf(employee, null);
    expect(await absent(null, noon(on(week, 2)))).toBe('none');
  });

  it('says whether the leave stands on the visit schedule', async () => {
    const week = mondayOf(5, 14, 2061);
    const engineer = await person('field_engineer');
    const clerk = await person('tele_caller_cc');
    const answers = [];
    for (const who of [engineer, clerk]) {
      const { id } = await run<{ id: string }>(hr, createEmployee, {
        entityId: E,
        userId: who.id,
        name: `Leave days ${TAG}`,
        joinedOn: JOINED,
      });
      const [coming, gone] = [
        await approved(id, on(week, 0), on(week, 2)),
        await approved(id, on(mondayOf(6, 11), 0), on(mondayOf(6, 11), 1)),
      ];
      answers.push([
        (await shown(coming.id, null)).onSchedule,
        (await shown(gone.id, null)).onSchedule,
      ]);
    }
    expect(answers).toEqual([
      [true, false],
      [false, false],
    ]);
  });
});

describe('why HR cancelled leave', () => {
  it('stands on the leave and its movement alone: not on the trail, an event or a notice', async () => {
    const week = mondayOf(9, 10);
    const employee = await staff(shifts.six);
    const leave = await approved(employee, on(week, 0), on(week, 4));
    const reason = `A private reason ${newId()}`;
    await cut(leave, on(week, 1), { reason });
    const holding = await asMigrator(
      (m) => m<{ place: string }[]>`
        select 'audit' as place from audit_logs
         where created_at > now() - interval '10 minutes' and strpos(audit_logs::text, ${reason}) > 0
        union all select 'outbox' from outbox_events
         where created_at > now() - interval '10 minutes' and strpos(outbox_events::text, ${reason}) > 0
        union all select 'notice' from notifications
         where created_at > now() - interval '10 minutes' and strpos(notifications::text, ${reason}) > 0
        union all select 'idempotency' from idempotency_keys
         where strpos(idempotency_keys::text, ${reason}) > 0
        union all select 'request' from leave_requests where withdraw_reason = ${reason}
        union all select 'movement' from leave_balances where reason = ${reason}`,
    );
    expect(holding.map((r) => r.place).sort()).toEqual(['movement', 'request']);
    // The trail says that a reason was given.
    const [row] = await asMigrator(
      (m) => m<{ after: Record<string, unknown> }[]>`
        select after_json as after from audit_logs
         where command = 'hr.leave.withdraw' and outcome = 'ok' and aggregate_id = ${leave.id}`,
    );
    expect(row?.after).toEqual({
      state: 'approved',
      toDate: on(week, 1),
      leaveDays: 2,
      cancelReasonGiven: true,
    });
  });

  it('is left out of the answer kept for a repeated press, which still answers the same', async () => {
    const week = mondayOf(11, 12);
    const employee = await staff(shifts.six);
    const leave = await approved(employee, on(week, 0), on(week, 4));
    const reason = `A private reason ${newId()}`;
    const pressId = newId();
    // As a press in the browser runs it: with a key, so its answer is kept.
    const press = (words: string) =>
      executeCommand(
        hr,
        { entityIds: [E] },
        withdrawLeave,
        {
          id: leave.id,
          lastDayKept: on(week, 1),
          seenToDate: leave.toDate,
          seenDaysKept: 2,
          reason: words,
        },
        { idempotencyKey: pressId },
      );
    const first = await press(reason);
    expect(first).toMatchObject({
      daysReturned: 3,
      daysKept: 2,
      request: { id: leave.id, state: 'approved', toDate: on(week, 1), days: 2 },
    });
    const kept = await asMigrator(
      (m) => m<{ answer: Record<string, unknown> | null; holds: boolean }[]>`
        select response_json as answer, strpos(k::text, ${reason}) > 0 as holds
          from idempotency_keys k where key = ${pressId} and principal_id = ${hr.id}`,
    );
    expect(kept).toHaveLength(1);
    expect(kept[0]?.answer).toEqual(first);
    expect(kept[0]?.holds).toBe(false);

    // The same press again: the same answer, and the days go back once.
    expect(await press(reason)).toEqual(first);
    const [written] = await asMigrator(
      (m) => m<{ reason: string; returns: number }[]>`
        select r.withdraw_reason as reason,
               (select count(*)::int from leave_balances b
                 where b.leave_request_id = r.id and b.kind = 'return') as returns
          from leave_requests r where r.id = ${leave.id}`,
    );
    expect(written).toEqual({ reason, returns: 1 });
    // The same press with other words is another request, and is refused.
    await expect(press(`${reason} and more`)).rejects.toMatchObject({
      details: { reason: 'idempotency_mismatch' },
    });
  });

  it('is read by the person, their manager, the General Manager, HR and the Executive, and nobody else', async () => {
    const week = mondayOf(10, 15);
    const lead = await person('sales_team_lead');
    const { id: leadEmployee } = await run<{ id: string }>(hr, createEmployee, {
      entityId: E,
      userId: lead.id,
      name: `Leave days lead ${TAG}`,
      joinedOn: JOINED,
    });
    const own = await person('field_engineer');
    const { id: employee } = await run<{ id: string }>(hr, createEmployee, {
      entityId: E,
      userId: own.id,
      managerId: leadEmployee,
      shiftId: shifts.six,
      name: `Leave days ${TAG}`,
      joinedOn: JOINED,
    });
    const leave = await approved(employee, on(week, 0), on(week, 4));
    const reason = `A private reason ${newId()}`;
    await cut(leave, null, { reason });
    const roles: RoleKey[] = [
      'executive',
      'general_manager',
      'hr_admin',
      'sales_team_lead',
      'project_manager',
      'accounts',
      'store_manager',
      'tele_caller_cc',
      'field_engineer',
    ];
    const reads = async (who: Principal) =>
      (
        (await asPrincipal(who, async ({ tx }) => {
          const { sql } = await import('drizzle-orm');
          return tx.execute(sql`
            select 1 from leave_requests where withdraw_reason = ${reason}
            union all select 1 from leave_balances where reason = ${reason}
            union all select 1 from audit_logs
             where created_at > now() - interval '10 minutes'
               and strpos(audit_logs::text, ${reason}) > 0`);
        })) as unknown as unknown[]
      ).length > 0;
    const readers: string[] = [];
    for (const role of roles) if (await reads(await person(role))) readers.push(role);
    expect(readers).toEqual(['executive', 'general_manager', 'hr_admin']);
    expect([await reads(own), await reads(lead)]).toEqual([true, true]);
  });
});
