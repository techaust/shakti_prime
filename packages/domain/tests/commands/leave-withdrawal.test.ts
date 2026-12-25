import {
  AGENT_PRINCIPAL_IDS,
  EmployeeFormFacts,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type EmployeeDto,
  type LeaveRequestDto,
  type LeaveTypeDto,
  type LeaveWithdrawnDto,
  type Principal,
  type RecordLeaveUnavailabilityDto,
  type RoleKey,
  type ShiftDto,
} from '@shakti/contracts';
import {
  ALL_ENTITY_IDS,
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  principalFor,
  testTag,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { failureOf, runCommand } from '../../src/command/run-command';
import { setUserRoles } from '../../src/commands/admin/set-user-roles';
import {
  createEmployee,
  deactivateEmployee,
  updateEmployee,
} from '../../src/commands/hr/employees';
import {
  adjustLeave,
  approveLeave,
  cancelLeave,
  rejectLeave,
  requestLeave,
  withdrawLeave,
} from '../../src/commands/hr/leave';
import { setHoliday, setLeaveType, setShift } from '../../src/commands/hr/settings';
import {
  recordLeaveUnavailability,
  recordPersonLeaveUnavailability,
  settleLeaveUnavailability,
} from '../../src/commands/projects/leave-unavailability';
import { saveCrew } from '../../src/commands/projects/schedule-crews';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { getEmployee, getLeaveScreen, getLeaveWithdrawal } from '../../src/queries/hr/hr';
import { checkSalarySheetMonth } from '../../src/queries/hr/salary-sheets';
import { listUnavailability, scheduleBoard } from '../../src/queries/projects/schedule-board';
import { asShownNow } from '../schedule-shown';

// Cancelling approved leave, taking back a waiting request, the second approver, and the time away
// that follows (docs/03-roadmap-appendix/phase5.md §6.4). The people, shift, leave types and
// requests are this file's own, in company 3 and in 2035, whose 5 March and 2 April are Mondays;
// the shift's day off is Sunday. The figures are synthetic test values, never a client's leave rule.

const E = 3;
const OTHER = 4;
const TAG = testTag(6);

let hr: Principal;
let otherHr: Principal;
let exec: Principal;
let gm: Principal;
let lead: Principal;
let caller: Principal;
let accounts: Principal;
let manager: Principal;
let leadEmployee: EmployeeDto;
let callerEmployee: EmployeeDto;
let hrEmployee: EmployeeDto;
let shift: ShiftDto;
let casual: LeaveTypeDto;
const requests: string[] = [];
const crews: string[] = [];

const workers = (entityIds: number[] = [E]): Principal => ({
  ...principalFor('system:workers', entityIds),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
});

function run<T>(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
  now = new Date(),
): Promise<T> {
  return asPrincipal(
    principal,
    async (context) =>
      (await runCommand(
        command,
        { context, audit, outbox, now },
        await asShownNow(command, input),
      )) as T,
  );
}

const reasonOf = (error: unknown) => {
  const e = error as { code?: string; details?: { reason?: unknown } } | undefined;
  return { code: e?.code, reason: e?.details?.reason, stage: failureOf(error)?.stage };
};

async function failure(principal: Principal, command: AnyCommand, input: unknown) {
  return reasonOf(
    await run(principal, command, input).then(
      () => undefined,
      (e: unknown) => e,
    ),
  );
}

async function person(
  role: RoleKey,
  entityIds: number[] = [E],
  name = `Withdraw suite ${role}`,
): Promise<Principal> {
  const user = await createTestUser(
    entityIds.map((entityId) => ({ entityId, roleKey: role })),
    { name },
  );
  return createTestPrincipal(role, entityIds, { id: user.id });
}

const onStaff = (name: string, more: Record<string, unknown> = {}) =>
  run<EmployeeDto>(hr, createEmployee, {
    entityId: E,
    name: `${name} ${TAG}`,
    joinedOn: '2030-01-01',
    ...more,
  });

/** A person of a role with their record on the staff, on the day shift. */
async function staff(role: RoleKey, more: Record<string, unknown> = {}) {
  const principal = await person(role);
  const employee = await onStaff(role, { userId: principal.id, shiftId: shift.id, ...more });
  return { principal, employee };
}

async function ask(
  who: Principal,
  employeeId: string,
  fromDate: string,
  toDate = fromDate,
): Promise<LeaveRequestDto> {
  const asked = await run<LeaveRequestDto>(who, requestLeave, {
    employeeId,
    leaveTypeId: casual.id,
    fromDate,
    toDate,
  });
  requests.push(asked.id);
  return asked;
}

/** Leave HR asked for and the General Manager approved. */
async function approved(employeeId: string, fromDate: string, toDate = fromDate) {
  const { id } = await ask(hr, employeeId, fromDate, toDate);
  return run<LeaveRequestDto>(gm, approveLeave, { id, note: 'Enjoy it' });
}

const withdrawal = (
  leave: Pick<LeaveRequestDto, 'id' | 'toDate'>,
  lastDayKept: string | null = null,
) => ({
  id: leave.id,
  lastDayKept,
  seenToDate: leave.toDate,
  reason: 'The plans changed',
});

const balanceOf = async (employeeId: string): Promise<number> => {
  const [row] = await asMigrator(
    (m) => m<{ n: number }[]>`
      select coalesce(sum(days), 0)::float8 as n from leave_balances
       where employee_id = ${employeeId} and leave_type_id = ${casual.id}`,
  );
  return row?.n ?? 0;
};

const movementsOf = (leaveRequestId: string) =>
  asMigrator(
    (m) => m<{ kind: string; days: number; reason: string | null; by: string }[]>`
      select kind, days::float8 as days, reason, created_by::text as by from leave_balances
       where leave_request_id = ${leaveRequestId} order by created_at, id`,
  );

const eventsOf = (type: string, aggregateId: string) =>
  asOutboxPublisher(
    (p) => p<{ entity: number; payload: Record<string, unknown> }[]>`
      select entity_id as entity, payload_json as payload from outbox_events
       where type = ${type} and aggregate_id = ${aggregateId} order by created_at`,
  );

const awayOf = async (leaveRequestId: string): Promise<[string, string, string][]> =>
  (
    await asMigrator(
      (m) => m<{ person: string; from: Date; to: Date }[]>`
        select person_id::text as person, starts_at as "from", ends_at as "to"
          from unavailability where leave_request_id = ${leaveRequestId} order by starts_at`,
    )
  ).map((r) => [r.person, r.from.toISOString(), r.to.toISOString()]);

const follow = (leaveRequestId: string, who = workers(), entityId = E) =>
  run<RecordLeaveUnavailabilityDto>(who, recordLeaveUnavailability, { entityId, leaveRequestId });
const followEmployee = (employeeId: string) =>
  run<RecordLeaveUnavailabilityDto>(workers(), recordPersonLeaveUnavailability, {
    entityId: E,
    employeeId,
  });
const followPerson = (personId: string) =>
  run<RecordLeaveUnavailabilityDto>(workers(), recordPersonLeaveUnavailability, {
    entityId: E,
    personId,
  });

type Migrator = Parameters<Parameters<typeof asMigrator>[0]>[0];

/**
 * Runs `actions` at one moment: `hold` keeps what they all need in a transaction of its own until
 * every one of them waits for it, so none can finish before the others have begun. They are served
 * in the order given.
 */
async function atOnce(
  hold: (m: Migrator) => Promise<unknown>,
  actions: (() => Promise<unknown>)[],
): Promise<PromiseSettledResult<unknown>[]> {
  return asMigrator(async (m) => {
    const waiting = async () => {
      // The view is kept as first read for the length of a transaction.
      await m`select pg_stat_clear_snapshot()`;
      const [row] = await m<{ n: number }[]>`
        select count(*)::int as n from pg_stat_activity
         where datname = current_database() and wait_event_type = 'Lock'`;
      return row?.n ?? 0;
    };
    const started: Promise<unknown>[] = [];
    let held = 0;
    await m`begin`;
    try {
      await hold(m);
      for (const action of actions) {
        const next = action();
        // A failure is read once all have settled.
        next.catch(() => undefined);
        started.push(next);
        for (let i = 0; i < 150 && held < started.length; i += 1) {
          await new Promise((done) => setTimeout(done, 20));
          held = await waiting();
        }
      }
    } finally {
      await m`commit`;
    }
    const results = await Promise.allSettled(started);
    expect(held).toBe(actions.length);
    return results;
  });
}

const holdLeave = (id: string) => (m: Migrator) =>
  m`select 1 from leave_requests where id = ${id} for update`;

const settled = (results: PromiseSettledResult<unknown>[]) =>
  results.map((r) => (r.status === 'fulfilled' ? 'done' : reasonOf(r.reason).reason));

beforeAll(async () => {
  hr = await person('hr_admin', [...ALL_ENTITY_IDS]);
  otherHr = await person('hr_admin', [...ALL_ENTITY_IDS]);
  exec = await person('executive', [...ALL_ENTITY_IDS]);
  gm = await person('general_manager');
  lead = await person('sales_team_lead');
  caller = await person('tele_caller_cc');
  accounts = await person('accounts');
  manager = await person('project_manager');
  shift = await run<ShiftDto>(hr, setShift, {
    entityId: E,
    name: `Withdraw day ${TAG}`,
    startTime: '09:30',
    endTime: '18:00',
    lunchMinutes: 30,
    graceMinutes: 10,
    weeklyOffDays: [7],
  });
  casual = await run<LeaveTypeDto>(hr, setLeaveType, {
    entityId: E,
    name: `Withdraw casual ${TAG}`,
    daysPerYear: 12,
    carriesForward: false,
    paid: true,
  });
  leadEmployee = await onStaff('Lead', { userId: lead.id, shiftId: shift.id });
  callerEmployee = await onStaff('Caller', {
    userId: caller.id,
    shiftId: shift.id,
    managerId: leadEmployee.id,
  });
  hrEmployee = await onStaff('HR', { userId: hr.id, shiftId: shift.id });
  // The leave screen shows the 50 requests that have waited longest, of all the reader's companies,
  // and nothing answers those of a file that has ended: they would keep this file's off it.
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update leave_requests
                  set state = 'cancelled', decided_by = ${hr.id}, decided_at = now()
                where state = 'requested'`;
    }),
  );
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`delete from unavailability where leave_request_id = any (${requests})`;
      await tx`delete from crew_members where crew_id = any (${crews})`;
      await tx`delete from crews where id = any (${crews})`;
      // A holiday left behind would change the days of the next run's leave.
      await tx`delete from holidays where entity_id = ${E} and name like 'Withdraw holiday%'`;
    }),
  );
  await closeDb();
});

describe('hr.leave.withdraw: HR cancels approved leave', () => {
  it('cancelled whole, every day goes back and the approval stays as it was made', async () => {
    const { employee } = await staff('tele_caller_lc');
    await run(hr, adjustLeave, {
      employeeId: employee.id,
      leaveTypeId: casual.id,
      kind: 'grant',
      days: 10,
      reason: 'Test grant',
    });
    // Monday to the Tuesday after: eight days, the Sunday off.
    const leave = await approved(employee.id, '2035-03-05', '2035-03-13');
    expect(leave.days).toBe(8);
    expect(await balanceOf(employee.id)).toBe(2);

    const answer = await run<LeaveWithdrawnDto>(otherHr, withdrawLeave, withdrawal(leave));
    expect(answer).toMatchObject({
      daysReturned: 8,
      daysKept: 0,
      balanceAfter: 10,
      sheetMonths: [],
      request: {
        state: 'cancelled',
        fromDate: '2035-03-05',
        toDate: '2035-03-13',
        approvedToDate: '2035-03-13',
        days: 8,
        decidedAt: leave.decidedAt,
      },
    });
    // The answer is kept for a repeated press, so neither the reason nor the approver's note is in it.
    expect(answer.request).not.toHaveProperty('withdrawReason');
    expect(answer.request).not.toHaveProperty('decisionNote');
    expect(await balanceOf(employee.id)).toBe(10);
    expect(await movementsOf(leave.id)).toEqual([
      { kind: 'use', days: -8, reason: null, by: gm.id },
      { kind: 'return', days: 8, reason: 'The plans changed', by: otherHr.id },
    ]);
    const [row] = await asMigrator(
      (m) => m`select decided_by::text as decided, withdrawn_by::text as withdrawn,
                      withdraw_reason as reason, decision_note as note
                 from leave_requests where id = ${leave.id}`,
    );
    expect(row).toEqual({
      decided: gm.id,
      withdrawn: otherHr.id,
      reason: 'The plans changed',
      note: 'Enjoy it',
    });
    expect(await eventsOf('hr.leave.changed', leave.id)).toEqual([
      { entity: E, payload: { v: 1, leaveRequestId: leave.id, employeeId: employee.id } },
    ]);
    const trail = await asMigrator(
      (m) => m`select aggregate_type as type, before_json as before, after_json as after
                 from audit_logs where command = 'hr.leave.withdraw' and outcome = 'ok'
                  and (aggregate_id = ${leave.id} or aggregate_id in (
                        select id::text from leave_balances where leave_request_id = ${leave.id}))
                order by aggregate_type desc`,
    );
    expect(trail).toEqual([
      {
        type: 'leave_request',
        before: { state: 'approved', toDate: '2035-03-13', leaveDays: 8 },
        after: {
          state: 'cancelled',
          toDate: '2035-03-13',
          leaveDays: 8,
          cancelReasonGiven: true,
        },
      },
      {
        type: 'leave_balance',
        before: null,
        after: {
          employeeId: employee.id,
          leaveTypeId: casual.id,
          movementKind: 'return',
          leaveDays: 8,
        },
      },
    ]);
    // The days are free for a new request.
    await expect(ask(hr, employee.id, '2035-03-05')).resolves.toMatchObject({ days: 1 });
  });

  it('shortened twice, then cancelled, the balance ends where it began', async () => {
    const { employee } = await staff('tele_caller_lc');
    const leave = await approved(employee.id, '2035-04-02', '2035-04-14');
    expect(await balanceOf(employee.id)).toBe(-12);
    const first = await run<LeaveWithdrawnDto>(hr, withdrawLeave, withdrawal(leave, '2035-04-10'));
    expect(first).toMatchObject({ daysReturned: 4, daysKept: 8, balanceAfter: -8 });
    expect(first.request).toMatchObject({
      state: 'approved',
      toDate: '2035-04-10',
      approvedToDate: '2035-04-14',
      days: 8,
    });
    const second = await run<LeaveWithdrawnDto>(
      exec,
      withdrawLeave,
      withdrawal(first.request, '2035-04-04'),
    );
    expect(second).toMatchObject({ daysReturned: 5, daysKept: 3, balanceAfter: -3 });
    expect(second.request.approvedToDate).toBe('2035-04-14');
    const last = await run<LeaveWithdrawnDto>(hr, withdrawLeave, withdrawal(second.request));
    expect(last).toMatchObject({ daysReturned: 3, daysKept: 0, balanceAfter: 0 });
    expect(last.request).toMatchObject({ state: 'cancelled', approvedToDate: '2035-04-14' });
    expect(await balanceOf(employee.id)).toBe(0);
    expect((await movementsOf(leave.id)).map((m) => m.days)).toEqual([-12, 4, 5, 3]);
  });

  it('only days off cut off: the leave is shorter and no movement is written', async () => {
    const { employee } = await staff('tele_caller_lc');
    // Friday to Sunday.
    const leave = await approved(employee.id, '2035-03-09', '2035-03-11');
    const answer = await run<LeaveWithdrawnDto>(hr, withdrawLeave, withdrawal(leave, '2035-03-10'));
    expect(answer).toMatchObject({ daysReturned: 0, daysKept: 2, request: { days: 2 } });
    expect(await movementsOf(leave.id)).toHaveLength(1);
  });

  it('a holiday and a shift changed since the approval leave no day behind', async () => {
    const { employee } = await staff('tele_caller_lc');
    const whole = await approved(employee.id, '2035-05-07', '2035-05-09');
    const part = await approved(employee.id, '2035-05-14', '2035-05-19');
    expect([whole.days, part.days]).toEqual([3, 6]);
    // A holiday in each, and a shift that is off on Saturday too.
    for (const date of ['2035-05-08', '2035-05-17'])
      await run(hr, setHoliday, {
        entityId: E,
        date,
        name: `Withdraw holiday ${date} ${TAG}`,
        expectedUpdatedAt: null,
      });
    const fiveDays = await run<ShiftDto>(hr, setShift, {
      entityId: E,
      name: `Withdraw five days ${TAG}`,
      startTime: '09:30',
      endTime: '18:00',
      lunchMinutes: 30,
      graceMinutes: 10,
      weeklyOffDays: [6, 7],
    });
    await asMigrator(
      (m) => m`update employees set shift_id = ${fiveDays.id} where id = ${employee.id}`,
    );
    // Whole: the three days taken go back, though only two are working days now.
    expect(await run<LeaveWithdrawnDto>(hr, withdrawLeave, withdrawal(whole))).toMatchObject({
      daysReturned: 3,
      daysKept: 0,
    });
    // After Wednesday: Monday to Wednesday are the working days kept; the other three go back.
    const cut = await run<LeaveWithdrawnDto>(hr, withdrawLeave, withdrawal(part, '2035-05-16'));
    expect(cut).toMatchObject({ daysReturned: 3, daysKept: 3 });
    expect(await balanceOf(employee.id)).toBe(-3);
    // And the whole of what stood goes back at the end.
    await run(hr, withdrawLeave, withdrawal(cut.request));
    expect(await balanceOf(employee.id)).toBe(0);
  });

  it('refuses a last day before the leave, one not earlier, a date that is none, and nothing left', async () => {
    const { employee } = await staff('tele_caller_lc');
    // Sunday to Tuesday.
    const leave = await approved(employee.id, '2035-03-11', '2035-03-13');
    const reason = async (lastDayKept: string) =>
      (await failure(hr, withdrawLeave, withdrawal(leave, lastDayKept))).reason;
    expect(await reason('2035-03-10')).toBe('leave_last_day_before_first');
    expect(await reason('2035-03-13')).toBe('leave_last_day_not_earlier');
    expect(await reason('2035-03-14')).toBe('leave_last_day_not_earlier');
    expect(await reason('2035-02-30')).toBe('leave_dates_invalid');
    // Only the Sunday would stay.
    expect(await reason('2035-03-11')).toBe('leave_nothing_left');
    expect((await failure(hr, withdrawLeave, { ...withdrawal(leave), reason: '  ' })).code).toBe(
      'validation_failed',
    );
    expect(await movementsOf(leave.id)).toHaveLength(1);
    expect(await eventsOf('hr.leave.changed', leave.id)).toEqual([]);
  });

  it('is refused for leave that waits, was turned down, taken back or already cancelled', async () => {
    const { employee, principal } = await staff('tele_caller_lc');
    const waiting = await ask(principal, employee.id, '2035-06-04');
    const turnedDown = await ask(principal, employee.id, '2035-06-05');
    await run(gm, rejectLeave, { id: turnedDown.id });
    const takenBack = await ask(principal, employee.id, '2035-06-06');
    await run(principal, cancelLeave, { id: takenBack.id });
    const cancelled = await approved(employee.id, '2035-06-07');
    await run(hr, withdrawLeave, withdrawal(cancelled));
    for (const leave of [waiting, turnedDown, takenBack, cancelled]) {
      expect(await failure(hr, withdrawLeave, withdrawal(leave))).toMatchObject({
        code: 'conflict',
        reason: 'leave_request_transition_not_allowed',
      });
    }
    expect(await balanceOf(employee.id)).toBe(0);
  });

  it('is forbidden to every role but HR Admin and Executive, and to agents', async () => {
    const leave = await approved(callerEmployee.id, '2035-07-02', '2035-07-03');
    const roles: RoleKey[] = [
      'general_manager',
      'sales_team_lead',
      'project_manager',
      'accounts',
      'store_manager',
      'field_engineer',
      'tele_caller_cc',
    ];
    for (const role of roles) {
      const refused = await failure(principalFor(role, [E]), withdrawLeave, withdrawal(leave));
      expect({ role, ...refused }).toMatchObject({ role, code: 'forbidden', stage: 'guard' });
    }
    // The approver, the person's manager and the person themselves, by name.
    for (const who of [gm, lead, caller]) {
      expect((await failure(who, withdrawLeave, withdrawal(leave))).code).toBe('forbidden');
    }
    const agent = principalFor('agent:orchestrator', [E], {
      id: AGENT_PRINCIPAL_IDS['agent:orchestrator'],
    });
    expect((await failure(agent, withdrawLeave, withdrawal(leave))).code).toBe('forbidden');
    for (const who of [gm, caller, accounts]) {
      const asked = asPrincipal(who, (ctx) =>
        getLeaveWithdrawal(ctx, { id: leave.id, lastDayKept: null }),
      );
      await expect(asked).rejects.toMatchObject({ code: 'forbidden' });
    }
    await expect(run(exec, withdrawLeave, withdrawal(leave))).resolves.toMatchObject({
      daysReturned: 2,
    });
  });

  it('is not found in another company', async () => {
    const leave = await approved(callerEmployee.id, '2035-07-09');
    const elsewhere = principalFor('hr_admin', [OTHER], { id: hr.id });
    expect(await failure(elsewhere, withdrawLeave, withdrawal(leave))).toMatchObject({
      code: 'not_found',
      reason: 'leave_request_missing',
    });
    expect(await failure(elsewhere, cancelLeave, { id: leave.id })).toMatchObject({
      code: 'not_found',
    });
    const read = asPrincipal(elsewhere, (ctx) =>
      getLeaveWithdrawal(ctx, { id: leave.id, lastDayKept: null }),
    );
    await expect(read).rejects.toMatchObject({ code: 'not_found' });
  });

  it("refuses one's own approved leave; another HR Admin or an Executive cancels it", async () => {
    const leave = await approved(hrEmployee.id, '2035-07-02', '2035-07-04');
    expect(await failure(hr, withdrawLeave, withdrawal(leave))).toMatchObject({
      code: 'forbidden',
      reason: 'leave_own_cancel',
    });
    const part = await run<LeaveWithdrawnDto>(
      otherHr,
      withdrawLeave,
      withdrawal(leave, '2035-07-03'),
    );
    await expect(run(exec, withdrawLeave, withdrawal(part.request))).resolves.toMatchObject({
      balanceAfter: 0,
    });
  });

  it('works for a person who has left', async () => {
    const { employee, principal } = await staff('field_engineer', { joinedOn: '2024-01-01' });
    const leave = await approved(employee.id, '2035-07-16', '2035-07-20');
    await follow(leave.id);
    await run(hr, deactivateEmployee, { id: employee.id, leftOn: '2025-07-17' });
    const answer = await run<LeaveWithdrawnDto>(hr, withdrawLeave, withdrawal(leave, '2035-07-17'));
    expect(answer).toMatchObject({ daysReturned: 3, daysKept: 2 });
    await follow(leave.id);
    expect(await awayOf(leave.id)).toEqual([
      [principal.id, '2035-07-15T18:30:00.000Z', '2035-07-17T18:30:00.000Z'],
    ]);
  });

  it('answers the same on both sides of midnight in India, for a leave part gone by', async () => {
    const { employee } = await staff('tele_caller_lc');
    // Monday to Friday, cancelled on the Wednesday at 23:59 and on the Thursday at 00:00 in India,
    // which are both the 8th of August in UTC.
    const at2359 = new Date('2035-08-08T18:29:59Z');
    const at0000 = new Date('2035-08-08T18:30:00Z');
    const one = await approved(employee.id, '2035-08-06', '2035-08-10');
    const wednesday = await run<LeaveWithdrawnDto>(
      hr,
      withdrawLeave,
      withdrawal(one, '2035-08-08'),
      at2359,
    );
    expect(wednesday).toMatchObject({ daysReturned: 2, daysKept: 3 });
    expect(wednesday.request.withdrawnAt).toBe(at2359.toISOString());
    // Days gone by are cancelled as well: the leave now ends on the Monday.
    const thursday = await run<LeaveWithdrawnDto>(
      hr,
      withdrawLeave,
      withdrawal(wednesday.request, '2035-08-06'),
      at0000,
    );
    expect(thursday).toMatchObject({ daysReturned: 2, daysKept: 1, balanceAfter: -1 });
    expect(thursday.request.withdrawnAt).toBe(at0000.toISOString());
  });

  it('the read before it answers what the command then does', async () => {
    const { employee } = await staff('tele_caller_lc');
    const leave = await approved(employee.id, '2035-08-13', '2035-08-24');
    const shown = (lastDayKept: string | null) =>
      asPrincipal(hr, (ctx) => getLeaveWithdrawal(ctx, { id: leave.id, lastDayKept }));
    expect(await shown(null)).toEqual({
      leaveToDate: '2035-08-24',
      cancelledFrom: '2035-08-13',
      cancelledTo: '2035-08-24',
      daysAbsent: 'none',
      onSchedule: false,
      daysReturned: 11,
      daysKept: 0,
      balanceAfter: 0,
      sheetMonths: [],
    });
    const part = await shown('2035-08-15');
    const { request, ...done } = await run<LeaveWithdrawnDto>(
      hr,
      withdrawLeave,
      withdrawal(leave, '2035-08-15'),
    );
    expect(done).toEqual(part);
    await run(hr, withdrawLeave, withdrawal(request));
    await expect(shown(null)).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'leave_request_transition_not_allowed' },
    });
  });
});

describe('two people at once', () => {
  it('the same cancellation twice gives the days back once', async () => {
    const { employee } = await staff('tele_caller_lc');
    const leave = await approved(employee.id, '2035-09-03', '2035-09-05');
    const results = await atOnce(holdLeave(leave.id), [
      () => run(hr, withdrawLeave, withdrawal(leave)),
      () => run(otherHr, withdrawLeave, withdrawal(leave)),
    ]);
    expect(settled(results)).toEqual(['done', 'leave_request_transition_not_allowed']);
    expect((await movementsOf(leave.id)).map((m) => m.days)).toEqual([-3, 3]);
    expect(await eventsOf('hr.leave.changed', leave.id)).toHaveLength(1);
  });

  it('two shortenings from one view: the second is told the days have changed', async () => {
    const { employee } = await staff('tele_caller_lc');
    const leave = await approved(employee.id, '2035-09-10', '2035-09-14');
    const results = await atOnce(holdLeave(leave.id), [
      () => run(hr, withdrawLeave, withdrawal(leave, '2035-09-13')),
      () => run(otherHr, withdrawLeave, withdrawal(leave, '2035-09-11')),
    ]);
    expect(settled(results)).toEqual(['done', 'leave_changed']);
    expect((await movementsOf(leave.id)).map((m) => m.days)).toEqual([-5, 1]);
  });

  it('a cancellation beside the approval: it works once the leave is approved, and not before', async () => {
    const { employee, principal } = await staff('tele_caller_lc');
    const first = await ask(principal, employee.id, '2035-09-17');
    expect(
      settled(
        await atOnce(holdLeave(first.id), [
          () => run(gm, approveLeave, { id: first.id }),
          () => run(hr, withdrawLeave, withdrawal(first)),
        ]),
      ),
    ).toEqual(['done', 'done']);
    expect((await movementsOf(first.id)).map((m) => m.days)).toEqual([-1, 1]);

    const second = await ask(principal, employee.id, '2035-09-18');
    expect(
      settled(
        await atOnce(holdLeave(second.id), [
          () => run(hr, withdrawLeave, withdrawal(second)),
          () => run(gm, approveLeave, { id: second.id }),
        ]),
      ),
    ).toEqual(['leave_request_transition_not_allowed', 'done']);
    expect((await movementsOf(second.id)).map((m) => m.days)).toEqual([-1]);
  });

  it('taking back beside the approval: one wins, and the other is told', async () => {
    const { employee, principal } = await staff('tele_caller_lc');
    const first = await ask(principal, employee.id, '2035-09-24');
    expect(
      settled(
        await atOnce(holdLeave(first.id), [
          () => run(principal, cancelLeave, { id: first.id }),
          () => run(gm, approveLeave, { id: first.id }),
        ]),
      ),
    ).toEqual(['done', 'leave_request_transition_not_allowed']);
    expect(await movementsOf(first.id)).toEqual([]);

    const second = await ask(hr, employee.id, '2035-09-25');
    expect(
      settled(
        await atOnce(holdLeave(second.id), [
          () => run(gm, approveLeave, { id: second.id }),
          () => run(otherHr, cancelLeave, { id: second.id }),
        ]),
      ),
    ).toEqual(['done', 'leave_request_transition_not_allowed']);
    expect((await movementsOf(second.id)).map((m) => m.days)).toEqual([-1]);
  });
});

describe('hr.leave.cancel: taking back a waiting request', () => {
  it('one HR made is taken back by any HR Admin or Executive; never by a Team Lead or the GM', async () => {
    const { employee } = await staff('tele_caller_lc', { managerId: leadEmployee.id });
    for (const [i, who] of [hr, otherHr, exec].entries()) {
      const asked = await ask(hr, employee.id, `2035-10-0${String(i + 1)}`);
      for (const refused of [lead, gm]) {
        expect(await failure(refused, cancelLeave, { id: asked.id })).toMatchObject({
          code: 'forbidden',
          reason: 'leave_cancel_not_yours',
        });
      }
      await expect(run(who, cancelLeave, { id: asked.id })).resolves.toMatchObject({
        state: 'cancelled',
        withdrawnAt: null,
      });
    }
  });

  it('one the person made stays theirs, and one HR made for them is theirs to take back too', async () => {
    const { employee, principal } = await staff('tele_caller_lc');
    const theirs = await ask(principal, employee.id, '2035-10-08');
    for (const who of [hr, exec]) {
      expect(await failure(who, cancelLeave, { id: theirs.id })).toMatchObject({
        code: 'forbidden',
        reason: 'leave_cancel_not_yours',
      });
    }
    await run(principal, cancelLeave, { id: theirs.id });
    const forThem = await ask(hr, employee.id, '2035-10-09');
    await expect(run(principal, cancelLeave, { id: forThem.id })).resolves.toMatchObject({
      state: 'cancelled',
    });
  });

  it("the person's page offers each action only where the command passes, and never says who asked", async () => {
    const { employee, principal } = await staff('tele_caller_lc', { managerId: leadEmployee.id });
    const byHr = await ask(hr, employee.id, '2035-10-15');
    const byPerson = await ask(principal, employee.id, '2035-10-16');
    const standing = await approved(employee.id, '2035-10-17');
    const offered = async (who: Principal) => {
      const { requests: rows } = await asPrincipal(who, (ctx) =>
        getEmployee(ctx, { id: employee.id }),
      );
      expect(JSON.stringify(rows)).not.toContain('requestedBy');
      const of = (id: string) => {
        const row = rows.find((r) => r.id === id);
        return [row?.canTakeBack, row?.canCancel];
      };
      return [of(byHr.id), of(byPerson.id), of(standing.id)];
    };
    const [no, takeBack, cancel] = [
      [false, false],
      [true, false],
      [false, true],
    ];
    expect(await offered(hr)).toEqual([takeBack, no, cancel]);
    expect(await offered(otherHr)).toEqual([takeBack, no, cancel]);
    expect(await offered(exec)).toEqual([takeBack, no, cancel]);
    expect(await offered(lead)).toEqual([no, no, no]);
    expect(await offered(gm)).toEqual([no, no, no]);
    expect(await offered(principal)).toEqual([takeBack, takeBack, no]);
  });
});

describe('hr.leave.approve: leave HR asked for needs a second person', () => {
  /** Leaves `keep` as the only active people of company 3 who approve for all of it. */
  async function withOnlyApprovers(keep: Principal[], body: () => Promise<void>): Promise<void> {
    const ids = keep.map((p) => p.id);
    const suspended = await asMigrator(
      (m) => m<{ id: string }[]>`
        update users u set status = 'suspended'
         where u.status = 'active' and u.id <> all (${ids}::uuid[])
           and exists (select 1 from user_entity_roles uer
                         join role_permissions rp on rp.role_id = uer.role_id
                        where uer.user_id = u.id and uer.entity_id = ${E}
                          and rp.permission_key = 'hr.leave.approve'
                          and rp.scope in ('entity', 'all'))
        returning u.id::text as id`,
    );
    try {
      await body();
    } finally {
      await asMigrator(
        (m) =>
          m`update users set status = 'active' where id = any (${suspended.map((r) => r.id)}::uuid[])`,
      );
    }
  }

  const approvalTrail = async (id: string) => {
    const [row] = await asMigrator(
      (m) => m<{ after: Record<string, unknown> }[]>`
        select after_json as after from audit_logs
         where command = 'hr.leave.approve' and outcome = 'ok' and aggregate_id = ${id}`,
    );
    return row?.after;
  };

  it('refuses whoever typed it, HR Admin and Executive alike, and says who can', async () => {
    const { employee } = await staff('tele_caller_lc', { managerId: leadEmployee.id });
    for (const [who, day] of [
      [hr, '2035-11-05'],
      [exec, '2035-11-06'],
    ] as const) {
      const asked = await ask(who, employee.id, day);
      expect(await failure(who, approveLeave, { id: asked.id })).toMatchObject({
        code: 'forbidden',
        reason: 'leave_second_approver',
      });
      expect(await movementsOf(asked.id)).toEqual([]);
      const { toDecide } = await asPrincipal(who, (ctx) => getLeaveScreen(ctx));
      expect(toDecide.find((r) => r.id === asked.id)?.canApprove).toBe(false);
      const others = await asPrincipal(gm, (ctx) => getLeaveScreen(ctx));
      expect(others.toDecide.find((r) => r.id === asked.id)?.canApprove).toBe(true);
      // Turning down one's own request for someone takes nothing from anyone.
      await expect(run(who, rejectLeave, { id: asked.id })).resolves.toMatchObject({
        state: 'rejected',
      });
    }
  });

  it('is approved by another HR Admin, the Team Lead they report to, the GM or an Executive', async () => {
    const { employee } = await staff('tele_caller_lc', { managerId: leadEmployee.id });
    for (const [i, who] of [otherHr, lead, gm, exec].entries()) {
      const asked = await ask(hr, employee.id, `2035-11-1${String(i + 2)}`);
      await expect(run(who, approveLeave, { id: asked.id })).resolves.toMatchObject({
        state: 'approved',
      });
      expect(await approvalTrail(asked.id)).not.toHaveProperty('onlyApprover');
    }
  });

  it('lets an Executive approve what they typed only where nobody else can, and the trail says so', async () => {
    const free = await staff('tele_caller_lc');
    const managed = await staff('tele_caller_lc', { managerId: leadEmployee.id });
    const alone = await ask(exec, free.employee.id, '2035-11-19');
    const withLead = await ask(exec, managed.employee.id, '2035-11-19');
    const byHr = await ask(hr, free.employee.id, '2035-11-20');
    // The month's salary sheet says of such leave what Leave to decide does.
    const third = await staff('tele_caller_lc');
    await ask(exec, third.employee.id, '2035-11-21');
    const forOthersOnSheet = async () => {
      const { warnings } = await asPrincipal(exec, (ctx) =>
        checkSalarySheetMonth(ctx, { entityId: E, month: '2035-11' }),
      );
      return warnings.leaveAsked.find((p) => p.employeeId === third.employee.id)?.forOthers;
    };
    // One other approver is enough to be asked.
    await withOnlyApprovers([exec, gm], async () => {
      expect(await forOthersOnSheet()).toBe(true);
      expect((await failure(exec, approveLeave, { id: alone.id })).reason).toBe(
        'leave_second_approver',
      );
    });
    // The person's own manager may decide it too.
    await withOnlyApprovers([exec], async () => {
      expect((await failure(exec, approveLeave, { id: withLead.id })).reason).toBe(
        'leave_second_approver',
      );
      const { toDecide } = await asPrincipal(exec, (ctx) => getLeaveScreen(ctx));
      expect(toDecide.find((r) => r.id === alone.id)?.canApprove).toBe(true);
      expect(await forOthersOnSheet()).toBe(false);
      await expect(run(exec, approveLeave, { id: alone.id })).resolves.toMatchObject({
        state: 'approved',
      });
    });
    expect(await approvalTrail(alone.id)).toMatchObject({ onlyApprover: true });
    // The exception is the Executive's: an HR Admin alone still needs a second person.
    await withOnlyApprovers([hr], async () => {
      expect((await failure(hr, approveLeave, { id: byHr.id })).reason).toBe(
        'leave_second_approver',
      );
    });
  });
});

describe('the time away follows the leave', () => {
  it('goes with a cancellation, shrinks with a shortening, and leaves days recorded by hand', async () => {
    const { principal, employee } = await staff('field_engineer');
    const byHand = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind, note, created_by)
               values (${byHand}, ${E}, ${principal.id}, '2035-03-04T18:30:00Z', '2035-03-06T18:30:00Z',
                       'leave', ${`withdraw suite ${TAG}`}, ${manager.id})`,
    );
    const leave = await approved(employee.id, '2035-03-05', '2035-03-09');
    expect(await follow(leave.id)).toEqual({ recorded: 1, removed: 0 });
    const cut = await run<LeaveWithdrawnDto>(hr, withdrawLeave, withdrawal(leave, '2035-03-06'));
    // The stretch is replaced: the days as they stand, midnight to midnight in India.
    expect(await follow(leave.id)).toEqual({ recorded: 1, removed: 1 });
    expect(await awayOf(leave.id)).toEqual([
      [principal.id, '2035-03-04T18:30:00.000Z', '2035-03-06T18:30:00.000Z'],
    ]);
    expect(await follow(leave.id)).toEqual({ recorded: 0, removed: 0 });
    await run(hr, withdrawLeave, withdrawal(cut.request));
    expect(await follow(leave.id)).toEqual({ recorded: 0, removed: 1 });
    expect(await awayOf(leave.id)).toEqual([]);
    const kept = await asMigrator((m) => m`select id from unavailability where id = ${byHand}`);
    expect(kept).toHaveLength(1);
    await asMigrator((m) => m`delete from unavailability where id = ${byHand}`);
    // Each row added and removed is on the trail.
    const trail = await asMigrator(
      (m) => m<{ added: boolean }[]>`
        select after_json is not null as added from audit_logs
         where command = 'projects.unavailability.record_leave'
           and coalesce(after_json, before_json)->>'leaveRequestId' = ${leave.id}
         order by created_at, id`,
    );
    expect(trail.map((t) => t.added).sort()).toEqual([false, false, true, true]);
  });

  it('shortens a leave longer than 90 days across its stretches', async () => {
    const { principal, employee } = await staff('field_engineer');
    const leave = await approved(employee.id, '2035-05-01', '2035-10-28');
    expect(await follow(leave.id)).toEqual({ recorded: 3, removed: 0 });
    // The 100th day: the first stretch stays, the second ends early, the third goes.
    await run(hr, withdrawLeave, withdrawal(leave, '2035-08-08'));
    expect(await follow(leave.id)).toEqual({ recorded: 1, removed: 2 });
    expect(await awayOf(leave.id)).toEqual([
      [principal.id, '2035-04-30T18:30:00.000Z', '2035-07-29T18:30:00.000Z'],
      [principal.id, '2035-07-29T18:30:00.000Z', '2035-08-08T18:30:00.000Z'],
    ]);
  });

  it('ends the same whichever event comes first, once or twice, or at one moment', async () => {
    const { employee } = await staff('field_engineer');
    const early = await approved(employee.id, '2035-03-12', '2035-03-13');
    // The cancellation's event arrives before the approval's: the command reads the leave itself.
    await run(hr, withdrawLeave, withdrawal(early));
    expect(await follow(early.id)).toEqual({ recorded: 0, removed: 0 });
    expect(await follow(early.id)).toEqual({ recorded: 0, removed: 0 });
    expect(await awayOf(early.id)).toEqual([]);

    const leave = await approved(employee.id, '2035-03-19', '2035-03-21');
    await follow(leave.id);
    await run(hr, withdrawLeave, withdrawal(leave, '2035-03-19'));
    const results = await atOnce(holdLeave(leave.id), [
      () => follow(leave.id),
      () => followEmployee(employee.id),
    ]);
    expect(
      results.map((r) => (r.status === 'fulfilled' ? r.value : (r.reason as unknown))),
    ).toEqual([
      { recorded: 1, removed: 1 },
      { recorded: 0, removed: 0 },
    ]);
    expect(await awayOf(leave.id)).toHaveLength(1);
  });

  it('a cancellation while the worker writes the approval leaves nothing once its own event runs', async () => {
    const { employee } = await staff('field_engineer');
    const leave = await approved(employee.id, '2035-03-26', '2035-03-27');
    const results = await atOnce(holdLeave(leave.id), [
      () => follow(leave.id),
      () => run(hr, withdrawLeave, withdrawal(leave)),
    ]);
    expect(settled(results)).toEqual(['done', 'done']);
    expect(await follow(leave.id)).toEqual({ recorded: 0, removed: 1 });
    expect(await awayOf(leave.id)).toEqual([]);
  });
});

describe('hr.employee.sign_in_changed: the leave follows the person', () => {
  const update = (employee: EmployeeDto, more: Record<string, unknown>) =>
    run<EmployeeDto>(hr, updateEmployee, {
      id: employee.id,
      userId: employee.userId,
      name: employee.name,
      phone: employee.phone,
      office: employee.office,
      managerId: employee.managerId,
      shiftId: employee.shiftId,
      joinedOn: employee.joinedOn,
      seen: EmployeeFormFacts.parse(employee),
      ...more,
    });
  const signInEvents = (employeeId: string) => eventsOf('hr.employee.sign_in_changed', employeeId);

  it('linked late, corrected to another person, and taken away; leave gone by stays off', async () => {
    // The board shows 200 engineers by name, and every suite's people stay in the company: names
    // that come first keep these two on it.
    const onBoard = () => person('field_engineer', [E], '0 Withdraw suite engineer');
    const [first, second] = [await onBoard(), await onBoard()];
    const helper = await onStaff('Linked late', { joinedOn: '2020-01-01' });
    // A leave long over, and one to come.
    const past = await approved(helper.id, '2021-03-01', '2021-03-02');
    const coming = await approved(helper.id, '2035-04-03', '2035-04-04');
    await follow(past.id);
    await follow(coming.id);
    expect([await awayOf(past.id), await awayOf(coming.id)]).toEqual([[], []]);

    const linked = await update(helper, { userId: first.id });
    expect(await signInEvents(helper.id)).toEqual([
      { entity: E, payload: { v: 1, employeeId: helper.id } },
    ]);
    expect(await followEmployee(helper.id)).toEqual({ recorded: 1, removed: 0 });
    const comingDays = ['2035-04-02T18:30:00.000Z', '2035-04-04T18:30:00.000Z'];
    expect(await awayOf(past.id)).toEqual([]);
    expect(await awayOf(coming.id)).toEqual([[first.id, ...comingDays]]);

    const corrected = await update(linked, { userId: second.id });
    expect(await followEmployee(helper.id)).toEqual({ recorded: 1, removed: 1 });
    expect(await awayOf(past.id)).toEqual([]);
    expect(await awayOf(coming.id)).toEqual([[second.id, ...comingDays]]);
    // The board shows it on the second person alone.
    const { away } = await asPrincipal(manager, (ctx) =>
      scheduleBoard(ctx, { entityId: E, firstDay: '2035-04-02', days: 7 }),
    );
    expect(
      away.filter((a) => [first.id, second.id].includes(a.personId)).map((a) => a.personId),
    ).toEqual([second.id]);

    await update(corrected, { userId: null });
    expect(await followEmployee(helper.id)).toEqual({ recorded: 0, removed: 1 });
    expect([await awayOf(past.id), await awayOf(coming.id)]).toEqual([[], []]);
    expect(await signInEvents(helper.id)).toHaveLength(3);
  });

  it('an update of another field emits nothing', async () => {
    const { employee } = await staff('field_engineer');
    await update(employee, { office: 'Jaipur', managerId: leadEmployee.id });
    expect(await signInEvents(employee.id)).toEqual([]);
  });

  it('approval and link at one moment end the same, in both orders', async () => {
    for (const approvalFirst of [true, false]) {
      const engineer = await person('field_engineer');
      const helper = await onStaff('Linked meanwhile');
      const asked = await ask(hr, helper.id, '2035-04-10');
      const approve = () => run(gm, approveLeave, { id: asked.id });
      const link = () => update(helper, { userId: engineer.id });
      await Promise.all(approvalFirst ? [approve(), link()] : [link(), approve()]);
      const events = [() => follow(asked.id), () => followEmployee(helper.id)];
      for (const event of approvalFirst ? events : events.reverse()) await event();
      expect(await awayOf(asked.id)).toEqual([
        [engineer.id, '2035-04-09T18:30:00.000Z', '2035-04-10T18:30:00.000Z'],
      ]);
    }
  });

  it('the worker waits for a sign-in being changed, and writes for the person it ends on', async () => {
    const [before, after] = [await person('field_engineer'), await person('field_engineer')];
    const helper = await onStaff('Changed meanwhile', { userId: before.id });
    const leave = await approved(helper.id, '2035-04-11');
    const results = await atOnce(
      (m) => m`update employees set user_id = ${after.id} where id = ${helper.id}`,
      [() => follow(leave.id)],
    );
    expect(settled(results)).toEqual(['done']);
    expect((await awayOf(leave.id)).map(([who]) => who)).toEqual([after.id]);
  });
});

describe('the schedule holds the leave only of people who go on visits', () => {
  it('for each role: a Field Engineer’s leave is written, everybody else’s is not', async () => {
    const roles: RoleKey[] = [
      'executive',
      'general_manager',
      'sales_team_lead',
      'project_manager',
      'accounts',
      'hr_admin',
      'store_manager',
      'tele_caller_cc',
      'tele_caller_lc',
      'field_engineer',
    ];
    const written: string[] = [];
    for (const role of roles) {
      const { employee } = await staff(role);
      const leave = await approved(employee.id, '2035-04-16', '2035-04-17');
      await follow(leave.id);
      if ((await awayOf(leave.id)).length > 0) written.push(role);
    }
    expect(written).toEqual(['field_engineer']);
  });

  it('no scheduler reads a leave date of an Accounts person, by any read', async () => {
    const { principal: clerk, employee } = await staff('accounts');
    const leave = await approved(employee.id, '2035-04-23', '2035-04-25');
    await follow(leave.id);
    await followEmployee(employee.id);
    await followPerson(clerk.id);
    for (const who of [manager, gm, exec]) {
      const seen = await asPrincipal(who, async (ctx) => {
        const board = await scheduleBoard(ctx, { entityId: E, firstDay: '2035-04-22', days: 7 });
        const list = await listUnavailability(ctx, { entityId: E });
        const rows = (await ctx.tx.execute(
          sql`select id from unavailability where person_id = ${clerk.id}`,
        )) as unknown as unknown[];
        const busy = (await ctx.tx.execute(
          sql`select * from app.schedule_busy(${`{${clerk.id}}`}::uuid[],
                                              '2035-04-20T00:00:00Z', '2035-04-30T00:00:00Z')`,
        )) as unknown as unknown[];
        return {
          board: board.away.filter((a) => a.personId === clerk.id).length,
          list: list.items.filter((a) => a.personId === clerk.id).length,
          rows: rows.length,
          busy: busy.length,
        };
      });
      expect({ who: who.roleKey, ...seen }).toEqual({
        who: who.roleKey,
        board: 0,
        list: 0,
        rows: 0,
        busy: 0,
      });
    }
    // The Project Manager, whose board it is, reads neither the leave nor the staff record.
    const direct = await asPrincipal(manager, async ({ tx }) => {
      const count = async (table: string, id: string) =>
        (
          (await tx.execute(
            sql`select id from ${sql.identifier(table)} where id = ${id}`,
          )) as unknown as unknown[]
        ).length;
      return [await count('leave_requests', leave.id), await count('employees', employee.id)];
    });
    expect(direct).toEqual([0, 0]);
  });

  it('a Field Engineer who changes role: the leave goes from the schedule, and comes back with the role', async () => {
    const { principal: engineer, employee } = await staff('field_engineer');
    const leave = await approved(employee.id, '2035-05-02', '2035-05-03');
    await follow(leave.id);
    expect(await awayOf(leave.id)).toHaveLength(1);
    const setRole = (roleKey: RoleKey) =>
      run(exec, setUserRoles, { userId: engineer.id, entityRoles: [{ entityId: E, roleKey }] });
    await setRole('accounts');
    const changed = () => eventsOf('projects.visit_people.changed', engineer.id);
    expect(await changed()).toEqual([{ entity: E, payload: { v: 1, personId: engineer.id } }]);
    expect(await followPerson(engineer.id)).toEqual({ recorded: 0, removed: 1 });
    expect(await awayOf(leave.id)).toEqual([]);
    // The same role again changes nothing.
    await setRole('accounts');
    expect(await changed()).toHaveLength(1);
    await setRole('field_engineer');
    expect(await changed()).toHaveLength(2);
    expect(await followPerson(engineer.id)).toEqual({ recorded: 1, removed: 0 });
  });

  it('a crew member’s leave is on the schedule while the crew is, though their role alone puts none there', async () => {
    const { principal: engineer } = await staff('field_engineer');
    const { principal: helper, employee } = await staff('project_manager');
    const leave = await approved(employee.id, '2035-05-09', '2035-05-10');
    await follow(leave.id);
    expect(await awayOf(leave.id)).toEqual([]);
    const crew = {
      entityId: E,
      name: `Withdraw crew ${TAG}`,
      leadId: engineer.id,
      memberIds: [engineer.id, helper.id],
    };
    const { id } = await run<{ id: string }>(manager, saveCrew, crew);
    crews.push(id);
    const events = () => eventsOf('projects.visit_people.changed', helper.id);
    expect(await events()).toHaveLength(1);
    expect(await followPerson(helper.id)).toEqual({ recorded: 1, removed: 0 });
    // Renamed only: nobody joined or left.
    await run(manager, saveCrew, { ...crew, crewId: id, name: `Withdraw team ${TAG}` });
    expect(await events()).toHaveLength(1);
    await run(manager, saveCrew, { ...crew, crewId: id, archived: true });
    expect(await events()).toHaveLength(2);
    expect(await followPerson(helper.id)).toEqual({ recorded: 0, removed: 1 });
  });
});

describe('projects.unavailability.record_person_leave: who may run it', () => {
  it("is refused to every person and agent, and never reaches another company's leave", async () => {
    const { principal: engineer, employee } = await staff('field_engineer');
    const leave = await approved(employee.id, '2035-05-23');
    const input = { entityId: E, employeeId: employee.id };
    for (const who of [
      hr,
      exec,
      gm,
      manager,
      principalFor('agent:orchestrator', [E], { id: AGENT_PRINCIPAL_IDS['agent:orchestrator'] }),
    ]) {
      expect(await failure(who, recordPersonLeaveUnavailability, input)).toMatchObject({
        code: 'forbidden',
        stage: 'guard',
      });
    }
    expect(await failure(workers([OTHER]), recordPersonLeaveUnavailability, input)).toMatchObject({
      code: 'forbidden',
    });
    for (const named of [{ employeeId: employee.id }, { personId: engineer.id }]) {
      expect(
        await run(workers([E, OTHER]), recordPersonLeaveUnavailability, {
          entityId: OTHER,
          ...named,
        }),
      ).toEqual({ recorded: 0, removed: 0 });
    }
    expect(await awayOf(leave.id)).toEqual([]);
    expect((await failure(workers(), recordPersonLeaveUnavailability, { entityId: E })).code).toBe(
      'validation_failed',
    );
  });
});

describe('projects.unavailability.settle_leave: who may run it', () => {
  it("is refused to every person and agent, and for a company outside the platform's run", async () => {
    for (const who of [
      hr,
      exec,
      gm,
      manager,
      principalFor('agent:orchestrator', [E], { id: AGENT_PRINCIPAL_IDS['agent:orchestrator'] }),
    ]) {
      expect(await failure(who, settleLeaveUnavailability, { entityId: E })).toMatchObject({
        code: 'forbidden',
        stage: 'guard',
      });
    }
    expect(
      await failure(workers([OTHER]), settleLeaveUnavailability, { entityId: E }),
    ).toMatchObject({ code: 'forbidden' });
  });

  it('takes off the leave of whoever goes on no visits any more, with an audit row, in its company alone', async () => {
    const { principal: person, employee } = await staff('field_engineer');
    const leave = await approved(employee.id, '2035-05-28');
    await followPerson(person.id);
    expect(await awayOf(leave.id)).toHaveLength(1);
    await asMigrator(
      (m) => m`update user_entity_roles
                  set role_id = (select id from roles where key = 'accounts')
                where user_id = ${person.id} and entity_id = ${E}`,
    );
    await run(workers([E, OTHER]), settleLeaveUnavailability, { entityId: OTHER });
    expect(await awayOf(leave.id)).toHaveLength(1);
    await run(workers(), settleLeaveUnavailability, { entityId: E });
    expect(await awayOf(leave.id)).toEqual([]);
    const rows = await asMigrator(
      (m) => m<{ before: { leaveRequestId: string } }[]>`
        select before_json as before from audit_logs
         where command = 'projects.unavailability.settle_leave' and entity_id = ${E}
           and before_json->>'leaveRequestId' = ${leave.id}`,
    );
    expect(rows).toHaveLength(1);
  });
});
