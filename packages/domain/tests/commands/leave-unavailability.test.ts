import {
  AGENT_PRINCIPAL_IDS,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type EmployeeDto,
  type LeaveRequestDto,
  type LeaveTypeDto,
  type Principal,
  type RecordLeaveUnavailabilityDto,
  type RoleKey,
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
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { failureOf, runCommand } from '../../src/command/run-command';
import { createEmployee } from '../../src/commands/hr/employees';
import { approveLeave, rejectLeave, requestLeave } from '../../src/commands/hr/leave';
import { setLeaveType } from '../../src/commands/hr/settings';
import { recordLeaveUnavailability } from '../../src/commands/projects/leave-unavailability';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';

// Approved leave on the visit schedule (docs/03-roadmap-appendix/phase5.md §6.4): what
// projects.unavailability.record_leave writes for a leave asked for and approved through HR1's own
// commands, once per leave, in the leave's company alone. The people and requests are this file's
// own, in company 3, with dates in 2032; its time away is removed at the end. The board's clash
// with a visit already booked, and the edges of the day in India, are in schedule.test.ts.

const E = 3;
const OTHER = 4;
const TAG = testTag(6);

let hr: Principal;
let gm: Principal;
let manager: Principal;
let casual: LeaveTypeDto;
const requests: string[] = [];

const workers = (entityIds: number[] = [E]): Principal => ({
  ...principalFor('system:workers', entityIds),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
});

function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ) as Promise<T>;
}

async function failure(principal: Principal, command: AnyCommand, input: unknown) {
  const error: unknown = await run(principal, command, input).then(
    () => undefined,
    (e: unknown) => e,
  );
  const e = error as { code?: string; details?: { reason?: unknown } } | undefined;
  return { code: e?.code, reason: e?.details?.reason, stage: failureOf(error)?.stage };
}

async function person(role: RoleKey, entityIds: number[] = [E]): Promise<Principal> {
  const user = await createTestUser([{ entityId: E, roleKey: role }], {
    name: `Leave suite ${role}`,
  });
  return createTestPrincipal(role, entityIds, { id: user.id });
}

/** A Field Engineer of company 3 with their record on the staff. */
async function engineerOnStaff(): Promise<{ principal: Principal; employeeId: string }> {
  const principal = await person('field_engineer');
  const employee = await run<EmployeeDto>(hr, createEmployee, {
    entityId: E,
    name: `Leave engineer ${TAG}`,
    userId: principal.id,
    joinedOn: '2030-01-01',
  });
  return { principal, employeeId: employee.id };
}

async function ask(employeeId: string, fromDate: string, toDate: string): Promise<string> {
  const asked = await run<LeaveRequestDto>(hr, requestLeave, {
    employeeId,
    leaveTypeId: casual.id,
    fromDate,
    toDate,
  });
  requests.push(asked.id);
  return asked.id;
}

async function approved(employeeId: string, fromDate: string, toDate: string): Promise<string> {
  const id = await ask(employeeId, fromDate, toDate);
  await run(gm, approveLeave, { id });
  return id;
}

const record = (leaveRequestId: string, who = workers(), entityId = E) =>
  run<RecordLeaveUnavailabilityDto>(who, recordLeaveUnavailability, { entityId, leaveRequestId });

interface Away {
  id: string;
  entityId: number;
  personId: string;
  startsAt: Date;
  endsAt: Date;
  kind: string;
  createdBy: string;
}
const awayOf = (leaveRequestId: string): Promise<Away[]> =>
  asMigrator(
    (m) => m<Away[]>`
      select id::text as id, entity_id as "entityId", person_id::text as "personId",
             starts_at as "startsAt", ends_at as "endsAt", kind, created_by::text as "createdBy"
        from unavailability where leave_request_id = ${leaveRequestId} order by starts_at`,
  );

const auditsOf = (ids: string[]): Promise<{ after: Record<string, unknown> }[]> =>
  asMigrator(
    (m) => m<{ after: Record<string, unknown> }[]>`
      select after_json as after from audit_logs
       where command = 'projects.unavailability.record_leave' and aggregate_id = any (${ids})`,
  );

beforeAll(async () => {
  hr = await person('hr_admin', [...ALL_ENTITY_IDS]);
  gm = await person('general_manager');
  manager = await person('project_manager');
  casual = await run<LeaveTypeDto>(hr, setLeaveType, {
    entityId: E,
    name: `Schedule leave ${TAG}`,
    daysPerYear: 12,
    carriesForward: false,
    paid: true,
  });
});

afterAll(async () => {
  await asMigrator((m) => m`delete from unavailability where leave_request_id = any (${requests})`);
  await closeDb();
});

describe('projects.unavailability.record_leave: approved leave on the schedule', () => {
  it('writes the days of the leave its event names, first and last included, midnight to midnight in India', async () => {
    const { principal, employeeId } = await engineerOnStaff();
    // Friday to Monday: the Sunday between is part of the time away.
    const leave = await approved(employeeId, '2032-03-05', '2032-03-08');
    const [event] = await asOutboxPublisher(
      (p) => p<{ entity: number; aggregate: string }[]>`
        select entity_id as entity, aggregate_id::text as aggregate from outbox_events
         where type = 'hr.leave.approved' and payload_json->>'leaveRequestId' = ${leave}`,
    );
    expect(event).toEqual({ entity: E, aggregate: leave });

    expect(await record(leave)).toEqual({ recorded: 1, removed: 0 });
    const rows = await awayOf(leave);
    expect(rows).toEqual([
      {
        id: rows[0]?.id,
        entityId: E,
        personId: principal.id,
        startsAt: new Date('2032-03-04T18:30:00Z'),
        endsAt: new Date('2032-03-08T18:30:00Z'),
        kind: 'leave',
        createdBy: SYSTEM_WORKERS_PRINCIPAL_ID,
      },
    ]);
    expect(await auditsOf(rows.map((r) => r.id))).toEqual([
      {
        after: {
          personId: principal.id,
          leaveRequestId: leave,
          awayKind: 'leave',
          startsAt: '2032-03-04T18:30:00.000Z',
          endsAt: '2032-03-08T18:30:00.000Z',
        },
      },
    ]);
  });

  it('writes once however often it is delivered, one after another or at once', async () => {
    const { employeeId } = await engineerOnStaff();
    const first = await approved(employeeId, '2032-04-05', '2032-04-05');
    expect(await record(first)).toEqual({ recorded: 1, removed: 0 });
    expect(await record(first)).toEqual({ recorded: 0, removed: 0 });
    const rows = await awayOf(first);
    expect(rows).toHaveLength(1);
    expect(await auditsOf(rows.map((r) => r.id))).toHaveLength(1);

    const second = await approved(employeeId, '2032-04-12', '2032-04-13');
    const answers = await Promise.all([record(second), record(second), record(second)]);
    expect(answers.map((a) => a.recorded).sort()).toEqual([0, 0, 1]);
    expect(await awayOf(second)).toHaveLength(1);
  });

  it('writes a leave longer than 90 days in stretches that follow each other without a gap', async () => {
    const { employeeId } = await engineerOnStaff();
    // 1 May to 28 October 2032 is 181 days: 90, 90 and 1.
    const leave = await approved(employeeId, '2032-05-01', '2032-10-28');
    expect(await record(leave)).toEqual({ recorded: 3, removed: 0 });
    expect(
      (await awayOf(leave)).map((r) => [r.startsAt.toISOString(), r.endsAt.toISOString()]),
    ).toEqual([
      ['2032-04-30T18:30:00.000Z', '2032-07-29T18:30:00.000Z'],
      ['2032-07-29T18:30:00.000Z', '2032-10-27T18:30:00.000Z'],
      ['2032-10-27T18:30:00.000Z', '2032-10-28T18:30:00.000Z'],
    ]);
    // Exactly 90 days is one stretch.
    const quarter = await approved(employeeId, '2032-11-01', '2033-01-29');
    expect(await record(quarter)).toEqual({ recorded: 1, removed: 0 });
  });

  it('writes nothing for a person with no sign-in, or with no role in the company', async () => {
    const helper = await run<EmployeeDto>(hr, createEmployee, {
      entityId: E,
      name: `Leave helper ${TAG}`,
      joinedOn: '2030-01-01',
    });
    const unsigned = await approved(helper.id, '2032-06-07', '2032-06-08');
    expect(await record(unsigned)).toEqual({ recorded: 0, removed: 0 });
    expect(await awayOf(unsigned)).toEqual([]);

    const { principal, employeeId } = await engineerOnStaff();
    const leave = await approved(employeeId, '2032-06-07', '2032-06-08');
    await asMigrator((m) => m`delete from user_entity_roles where user_id = ${principal.id}`);
    expect(await record(leave)).toEqual({ recorded: 0, removed: 0 });
    expect(await awayOf(leave)).toEqual([]);
  });

  it('writes nothing for leave still waiting or turned down', async () => {
    const { employeeId } = await engineerOnStaff();
    const leave = await ask(employeeId, '2032-07-05', '2032-07-06');
    expect(await record(leave)).toEqual({ recorded: 0, removed: 0 });
    await run(gm, rejectLeave, { id: leave });
    expect(await record(leave)).toEqual({ recorded: 0, removed: 0 });
    expect(await awayOf(leave)).toEqual([]);
  });

  it("never puts another company's leave on a company's schedule", async () => {
    const { employeeId } = await engineerOnStaff();
    const leave = await approved(employeeId, '2032-08-02', '2032-08-03');
    // The platform acting for company 4 finds no such leave there, and may not act for company 3.
    expect(await record(leave, workers([OTHER]), OTHER)).toEqual({ recorded: 0, removed: 0 });
    expect(await record(leave, workers([E, OTHER]), OTHER)).toEqual({ recorded: 0, removed: 0 });
    expect(
      await failure(workers([OTHER]), recordLeaveUnavailability, {
        entityId: E,
        leaveRequestId: leave,
      }),
    ).toMatchObject({ code: 'forbidden' });
    expect(await awayOf(leave)).toEqual([]);
  });

  it('is refused to every person and agent at the guard', async () => {
    const input = { entityId: E, leaveRequestId: newId() };
    const orchestrator = principalFor('agent:orchestrator', [E], {
      id: AGENT_PRINCIPAL_IDS['agent:orchestrator'],
    });
    for (const who of [hr, gm, manager, principalFor('executive', [E]), orchestrator]) {
      expect(await failure(who, recordLeaveUnavailability, input)).toMatchObject({
        code: 'forbidden',
        stage: 'guard',
      });
    }
  });
});
