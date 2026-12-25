import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type EmployeeDto,
  type LeaveRequestDto,
  type LeaveTypeDto,
  type Principal,
  type RoleKey,
  type ScheduleConflictDto,
  type ScheduleSlotDto,
  type VisitsInTheWayDto,
} from '@shakti/contracts';
import {
  ALL_ENTITY_IDS,
  asMigrator,
  closeDb,
  createTestPrincipal,
  createTestUser,
  ENTITY_MATRIX_FIXTURE_PREFIX,
  entityMatrixFixture,
  principalFor,
  removeEntityMatrixFixture,
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand, executeQuery } from '../../src/command/execute';
import { setUserRoles } from '../../src/commands/admin/set-user-roles';
import {
  cancelLeaving,
  createEmployee,
  deactivateEmployee,
  reinstateEmployee,
} from '../../src/commands/hr/employees';
import { approveLeave, requestLeave } from '../../src/commands/hr/leave';
import { setLeaveType } from '../../src/commands/hr/settings';
import { assignProject } from '../../src/commands/projects/assign-project';
import { recordLeaveUnavailability } from '../../src/commands/projects/leave-unavailability';
import { saveCrew } from '../../src/commands/projects/schedule-crews';
import { confirmSlot, moveSlot, proposeSlot } from '../../src/commands/projects/schedule-slots';
import { readRoleChange } from '../../src/queries/admin/role-change';
import { projectVisits } from '../../src/queries/projects/project-visits';
import {
  checkScheduleVisit,
  listVisitsWithoutPerson,
  scheduleBoard,
  scheduleVisit,
  suggestScheduleSlots,
} from '../../src/queries/projects/schedule-board';
import {
  readLastDayVisits,
  readLeaveVisits,
  readProjectLeaversVisits,
} from '../../src/queries/projects/visits-in-the-way';
import { heldCommand, meets } from '../held-command';
import { asShownNow } from '../schedule-shown';

// Nobody is booked who cannot come, and nobody goes with a customer waiting
// (docs/runs/phase7/fu-booked-and-away.md): the one rule of who cannot come, what the board, the
// check, a booking and a crew say of it, the four questions that name the visits first, and each pair
// of them at once in both orders. The projects are the role × company fixture's of companies 1 and 2;
// the people, leave and visits are this file's own, in March 2093.

const E = 2;
const OTHER = 1;
const TAG = testTag(6);
/** What nobody but a reader of the leave may ever be sent. */
const REASON = `family wedding ${TAG}`;
const TYPE = `Marriage ${TAG}`;

const fixture = (e: number, offset: number): string =>
  `${ENTITY_MATRIX_FIXTURE_PREFIX}${((e << 8) | offset).toString(16).padStart(4, '0')}`;
const projectOf = (e: number) => fixture(e, 0x90);
const stepOf = (e: number) => fixture(e, 0x92);

let exec: Principal;
let hr: Principal;
let gm: Principal;
let planner: Principal;
let leaveType: LeaveTypeDto;
const people: string[] = [];

const at = (day: number, time: string) =>
  new Date(`2093-03-${String(day).padStart(2, '0')}T${time}:00+05:30`).toISOString();
const dayOf = (day: number) => `2093-03-${String(day).padStart(2, '0')}`;
/** Each test has a day of its own, so that nobody's visits meet another test's. */
let nextDay = 1;
const ownDay = () => (nextDay += 1);

async function press<T>(who: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return (await executeCommand(who, {}, command, await asShownNow(command, input))) as T;
}

interface Refusal {
  code?: string;
  details?: {
    reason?: string;
    conflicts?: ScheduleConflictDto[];
    asRead?: { now: Record<string, unknown> };
  };
}
async function refusal(who: Principal, command: AnyCommand, input: unknown): Promise<Refusal> {
  const error: unknown = await press(who, command, input).then(
    () => undefined,
    (e: unknown) => e,
  );
  if (error === undefined) throw new Error('it was not refused');
  return error as Refusal;
}

type Page<T> = Parameters<typeof executeQuery<T>>[2];
const read = <T>(who: Principal, page: Page<T>): Promise<T> => executeQuery(who, {}, page);

async function person(role: RoleKey, companies: number[] = [E]): Promise<Principal> {
  const user = await createTestUser(
    companies.map((entityId) => ({ entityId, roleKey: role })),
    { name: `Away suite ${role} ${TAG}` },
  );
  people.push(user.id);
  return createTestPrincipal(role, companies, { id: user.id });
}

interface Staffed {
  who: Principal;
  employeeId: string;
}
async function onStaff(who: Principal, entityId = E): Promise<Staffed> {
  const made = await press<EmployeeDto>(hr, createEmployee, {
    entityId,
    name: `Away suite ${TAG}`,
    userId: who.id,
    joinedOn: '2020-01-01',
  });
  return { who, employeeId: made.id };
}
const engineer = async (companies: number[] = [E]) =>
  onStaff(await person('field_engineer', companies));

const ask = async (employeeId: string, from: number, to = from): Promise<string> =>
  (
    await press<LeaveRequestDto>(hr, requestLeave, {
      employeeId,
      leaveTypeId: leaveType.id,
      fromDate: dayOf(from),
      toDate: dayOf(to),
      note: REASON,
    })
  ).id;

const visit = (engineerId: string, day: number, over: Record<string, unknown> = {}) => ({
  entityId: E,
  projectId: projectOf(E),
  milestoneId: stepOf(E),
  engineerId,
  startsAt: at(day, '10:00'),
  endsAt: at(day, '11:00'),
  ...over,
});
const book = (engineerId: string, day: number, over: Record<string, unknown> = {}) =>
  press<ScheduleSlotDto>(planner, proposeSlot, visit(engineerId, day, over));
const confirm = (slotId: string) =>
  press<ScheduleSlotDto>(planner, confirmSlot, { entityId: E, slotId });

const waiting = async (who = planner) =>
  (await read(who, (ctx) => listVisitsWithoutPerson(ctx, { entityId: E }))).visits;
const needs = async (slotId: string) => (await waiting()).some((v) => v.id === slotId);

const leaveVisits = (who: Principal, id: string) =>
  read<VisitsInTheWayDto>(who, (ctx) => readLeaveVisits(ctx, { id }));
const dayAway = (day: number) => ({
  roles: [{ entityId: E, roleKey: 'store_manager' as const }],
  leftOn: dayOf(day - 1),
});

beforeAll(async () => {
  await entityMatrixFixture();
  exec = await createTestPrincipal('executive', [...ALL_ENTITY_IDS], {
    id: (
      await createTestUser(
        ALL_ENTITY_IDS.map((entityId) => ({ entityId, roleKey: 'executive' as const })),
        { name: `Away suite executive ${TAG}` },
      )
    ).id,
  });
  hr = await person('hr_admin', [...ALL_ENTITY_IDS]);
  gm = await person('general_manager');
  planner = await person('project_manager');
  leaveType = await press<LeaveTypeDto>(hr, setLeaveType, {
    entityId: null,
    name: TYPE,
    daysPerYear: 12,
    carriesForward: false,
    paid: true,
  });
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from schedule_slots where project_id in (${projectOf(E)}, ${projectOf(OTHER)})
                 and starts_at >= '2092-12-31' and starts_at < '2094-01-01'`;
      await tx`delete from crew_members where person_id = any (${people}::uuid[])`;
      await tx`delete from crews where name like ${`Away crew ${TAG}%`}`;
      await tx`delete from project_assignments where person_id = any (${people}::uuid[])`;
      await tx`delete from unavailability where person_id = any (${people}::uuid[])`;
      await tx`delete from user_entity_roles where user_id = any (${people}::uuid[])`;
    }),
  );
  await removeEntityMatrixFixture();
  await closeDb();
});

describe('who cannot come, and why (app.who_cannot_come())', () => {
  const why = (id: string, day: number, entityId = E) =>
    asMigrator(async (m) =>
      (
        await m<{ why: string; starts_at: Date; ends_at: Date }[]>`
          select why, starts_at, ends_at
            from app.who_cannot_come(${entityId}::smallint, array[${id}]::uuid[],
                                     ${at(day, '00:00')}::timestamptz, ${at(day + 1, '00:00')}::timestamptz)
           order by why`
      ).map((r) => [r.why, r.starts_at.toISOString(), r.ends_at.toISOString()]),
    );
  const whole = (kind: string, day: number) => [kind, at(day, '00:00'), at(day + 1, '00:00')];

  it('says nothing of somebody free, and one word of each other state', async () => {
    const day = ownDay();
    const free = await engineer();
    expect(await why(free.who.id, day)).toEqual([]);
    // Nobody of the company, and a role there that opens no project.
    expect(await why(free.who.id, day, OTHER)).toEqual([whole('no_role', day)]);
    const store = await person('store_manager');
    expect(await why(store.id, day)).toEqual([whole('no_role', day)]);
    expect(await why(newId(), day)).toEqual([whole('no_role', day)]);

    const invited = await person('field_engineer');
    await asMigrator((m) => m`update users set status = 'invited' where id = ${invited.id}`);
    expect(await why(invited.id, day)).toEqual([whole('no_sign_in', day)]);
    await asMigrator((m) => m`update users set status = 'offboarded' where id = ${invited.id}`);
    expect(await why(invited.id, day)).toEqual([whole('left', day)]);
  });

  it('leave asked for is told as asked, and approved as away', async () => {
    const day = ownDay();
    const { who, employeeId } = await engineer();
    const id = await ask(employeeId, day);
    expect(await why(who.id, day)).toEqual([whole('asked', day)]);
    expect(await why(who.id, day - 1)).toEqual([]);
    await press(gm, approveLeave, { id });
    expect(await why(who.id, day)).toEqual([whole('away', day)]);
  });

  it('a last day counts from the day after it, for the company it is of', async () => {
    const day = ownDay();
    const both = await engineer([E, OTHER]);
    await onStaff(both.who, OTHER);
    await press(hr, deactivateEmployee, { id: both.employeeId, leftOn: dayOf(day) });
    expect(await why(both.who.id, day)).toEqual([]);
    expect(await why(both.who.id, day + 1)).toEqual([whole('left', day + 1)]);
    // They still work for the other company, and go on its visits.
    expect(await why(both.who.id, day + 1, OTHER)).toEqual([]);

    // A company that keeps no record of theirs goes by the last of all their records.
    const single = await engineer([E, OTHER]);
    await press(hr, deactivateEmployee, { id: single.employeeId, leftOn: dayOf(day) });
    expect(await why(single.who.id, day + 1, OTHER)).toEqual([whole('left', day + 1)]);
    // Somebody on no staff list at all is not told as left.
    expect(await why((await person('field_engineer')).id, day)).toEqual([]);
  });
});

describe('leave asked for, before it is decided', () => {
  it('is said on the board, beside the form and by the check, with no kind and no reason; it warns, and does not refuse', async () => {
    const day = ownDay();
    const { who, employeeId } = await engineer();
    await ask(employeeId, day);
    const board = await read(planner, (ctx) =>
      scheduleBoard(ctx, { entityId: E, firstDay: dayOf(day), days: 1 }),
    );
    expect(board.away.filter((a) => a.personId === who.id)).toEqual([
      {
        id: null,
        personId: who.id,
        startsAt: at(day, '00:00'),
        endsAt: at(day + 1, '00:00'),
        kind: null,
        ownCompany: false,
        asked: true,
      },
    ]);
    const plan = visit(who.id, day);
    const check = await read(planner, (ctx) =>
      checkScheduleVisit(ctx, {
        entityId: E,
        projectId: plan.projectId,
        engineerId: who.id,
        startsAt: plan.startsAt,
        endsAt: plan.endsAt,
      }),
    );
    expect(check.conflicts).toMatchObject([
      { kind: 'asked_away', personId: who.id, unavailabilityKind: null },
    ]);
    // Not among the free times.
    const free = await read(planner, (ctx) =>
      suggestScheduleSlots(ctx, {
        entityId: E,
        projectId: plan.projectId,
        firstDay: dayOf(day),
        days: 1,
        durationMin: 60,
      }),
    );
    expect(free.suggestions.filter((s) => s.engineerId === who.id)).toEqual([]);

    // Told once at the save; seen, it is saved with no reason asked.
    const told = await refusal(planner, proposeSlot, plan);
    expect(told).toMatchObject({ code: 'conflict', details: { reason: 'schedule_asked_away' } });
    const clash = told.details?.conflicts?.[0];
    const seenClashes = [
      {
        kind: clash?.kind,
        personId: clash?.personId,
        slotId: null,
        unavailabilityKind: null,
        neededMin: null,
        gapMin: null,
      },
    ];
    const saved = await press<ScheduleSlotDto>(planner, proposeSlot, { ...plan, seenClashes });
    expect(saved).toMatchObject({ state: 'proposed', overrideReason: null });
    // Nobody is away yet: the visit waits for nobody else.
    expect(await needs(saved.id)).toBe(false);
    const page = await read(planner, (ctx) =>
      scheduleVisit(ctx, { entityId: E, slotId: saved.id }),
    );
    expect(page.visit.conflicts).toMatchObject([{ kind: 'asked_away' }]);
    expect(page.moveTo).toBeNull();

    const everything = JSON.stringify([board, check, free, told.details, saved, page]);
    expect(everything).toContain('asked_away');
    for (const secret of [REASON, TYPE, leaveType.id, employeeId]) {
      expect(everything).not.toContain(secret);
    }
  });

  it('a person booked there whose leave is asked for in another company is said the same', async () => {
    const day = ownDay();
    const both = await engineer([E, OTHER]);
    const other = await onStaff(both.who, OTHER);
    await ask(other.employeeId, day);
    const told = await refusal(planner, proposeSlot, visit(both.who.id, day));
    expect(told.details).toMatchObject({
      reason: 'schedule_asked_away',
      conflicts: [{ kind: 'asked_away', unavailabilityKind: null }],
    });
    // Beside a real clash the reason is asked, and both are named.
    await book((await engineer()).who.id, day);
    await press(planner, proposeSlot, {
      ...visit(both.who.id, day),
      seenClashes: [
        {
          kind: 'asked_away',
          personId: both.who.id,
          slotId: null,
          unavailabilityKind: null,
          neededMin: null,
          gapMin: null,
        },
      ],
    });
    const twice = await refusal(planner, proposeSlot, visit(both.who.id, day));
    expect(twice.details?.reason).toBe('schedule_conflict');
    expect(twice.details?.conflicts?.map((c) => c.kind)).toEqual(['double_booking', 'asked_away']);
  });
});

describe('leave with visits in its days', () => {
  it('names them to whoever decides, as far as they may read a visit, and asks once', async () => {
    const day = ownDay();
    const { who, employeeId } = await engineer();
    const slot = await book(who.id, day);
    await confirm(slot.id);
    await book(who.id, day + 1);
    nextDay += 1;
    const id = await ask(employeeId, day, day + 1);

    // The General Manager reads the company's visits: each by its customer and hour.
    const named = await leaveVisits(gm, id);
    expect(named).toMatchObject({
      others: 0,
      visits: [
        { id: slot.id, startsAt: at(day, '10:00'), state: 'confirmed' },
        { startsAt: at(day + 1, '10:00'), state: 'proposed' },
      ],
    });
    expect(named.visits[0]?.customerName).toEqual(expect.any(String));
    // HR reads none: how many, and nothing else.
    expect(await leaveVisits(hr, id)).toEqual({ visits: [], others: 2 });
    // Whoever books visits decides no leave, and the engineer none of their own.
    for (const nobody of [planner, who]) {
      await expect(leaveVisits(nobody, id)).rejects.toMatchObject({ code: 'forbidden' });
    }

    const told = await refusal(gm, approveLeave, { id });
    expect(told).toMatchObject({ code: 'conflict', details: { reason: 'visits_in_the_leave' } });
    expect(told.details?.asRead?.now).toEqual({
      visits: named.visits.map((v) => ({ id: v.id, startsAt: v.startsAt })),
      others: 0,
    });
    // HR's refusal names no visit; another of them, since whoever typed a request approves none.
    const colleague = await person('hr_admin', [...ALL_ENTITY_IDS]);
    const untold = await refusal(colleague, approveLeave, { id });
    expect(untold.details?.asRead?.now).toEqual({ visits: [], others: 2 });
    expect(JSON.stringify(untold.details)).not.toContain(slot.id);

    await press(gm, approveLeave, { id, seen: told.details?.asRead?.now });
    // It moved nothing: the visits stand, and wait for somebody else.
    expect(await needs(slot.id)).toBe(true);
    const list = await waiting();
    expect(list.find((v) => v.id === slot.id)).toMatchObject({ state: 'confirmed', ofCrew: false });
    const project = await read(gm, (ctx) =>
      projectVisits(ctx, { entityId: E, projectId: projectOf(E) }),
    );
    expect(project.open.find((v) => v.id === slot.id)?.needsSomebody).toBe(true);
    // Not why, anywhere.
    for (const secret of [REASON, TYPE, leaveType.id, employeeId, 'leave', 'away']) {
      expect(JSON.stringify([list, project])).not.toContain(secret);
    }

    // Given to somebody else, it waits no more.
    const second = await engineer();
    await press(planner, moveSlot, {
      entityId: E,
      slotId: slot.id,
      engineerId: second.who.id,
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
    });
    expect(await needs(slot.id)).toBe(false);
  });

  it('a visit booked over the leave with a reason is its planner’s own choice, and waits for nobody', async () => {
    const day = ownDay();
    const { who, employeeId } = await engineer();
    const id = await ask(employeeId, day);
    await press(gm, approveLeave, { id });
    await press(
      { ...principalFor('system:workers', [E]), id: SYSTEM_WORKERS_PRINCIPAL_ID },
      recordLeaveUnavailability,
      { entityId: E, leaveRequestId: id },
    );
    const told = await refusal(planner, proposeSlot, visit(who.id, day));
    expect(told.details?.reason).toBe('schedule_conflict');
    const saved = await book(who.id, day, {
      overrideReason: 'they come back for it',
      seenClashes: [
        {
          kind: 'unavailable',
          personId: who.id,
          slotId: null,
          unavailabilityKind: 'leave',
          neededMin: null,
          gapMin: null,
        },
      ],
    });
    expect(await needs(saved.id)).toBe(false);
  });
});

describe('another role', () => {
  it('names what the new role cannot open, then leaves the visits for somebody else', async () => {
    const day = ownDay();
    const { who } = await engineer();
    const slot = await book(who.id, day);
    await confirm(slot.id);
    const to = (roleKey: RoleKey) => [{ entityId: E, roleKey }];
    const change = await read(exec, (ctx) =>
      readRoleChange(ctx, { userId: who.id, entityRoles: to('store_manager') }),
    );
    expect(change.visits.visits.map((v) => v.id)).toEqual([slot.id]);
    // Confirming put them on the project, which a Store Manager cannot open.
    expect(change.standing.projects).toEqual([{ entityId: E, count: 1 }]);
    // A role that opens projects keeps them all.
    const kept = await read(exec, (ctx) =>
      readRoleChange(ctx, { userId: who.id, entityRoles: to('project_manager') }),
    );
    expect(kept.visits).toEqual({ visits: [], others: 0 });
    expect(kept.standing.projects).toEqual([]);

    const input = { userId: who.id, entityRoles: to('store_manager') };
    const told = await refusal(exec, setUserRoles, input);
    expect(told.details?.reason).toBe('visits_without_role');
    await press(exec, setUserRoles, { ...input, seen: told.details?.asRead?.now });
    expect(await needs(slot.id)).toBe(true);
    // The role given back, the visit is theirs again.
    await press(exec, setUserRoles, { userId: who.id, entityRoles: to('field_engineer') });
    expect(await needs(slot.id)).toBe(false);
  });

  it('is asked only by whoever changes roles', async () => {
    const { who } = await engineer();
    const input = { userId: who.id, entityRoles: [{ entityId: E, roleKey: 'store_manager' }] };
    for (const nobody of [hr, gm, planner, who]) {
      await expect(read(nobody, (ctx) => readRoleChange(ctx, input))).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
  });
});

describe('a last day', () => {
  it('names the visits after it, counts them for HR, and gives them back when it is taken back', async () => {
    const day = ownDay();
    nextDay += 1;
    const { who, employeeId } = await engineer();
    const before = await book(who.id, day);
    const after = await book(who.id, day + 1);
    const input = { id: employeeId, leftOn: dayOf(day) };
    expect(await read(hr, (ctx) => readLastDayVisits(ctx, input))).toEqual({
      visits: [],
      others: 1,
    });
    const named = await read(exec, (ctx) => readLastDayVisits(ctx, input));
    expect(named.visits.map((v) => v.id)).toEqual([after.id]);
    await expect(read(gm, (ctx) => readLastDayVisits(ctx, input))).rejects.toMatchObject({
      code: 'forbidden',
    });

    const told = await refusal(hr, deactivateEmployee, input);
    expect(told.details).toMatchObject({
      reason: 'visits_after_last_day',
      asRead: { now: { visits: [], others: 1 } },
    });
    await press(hr, deactivateEmployee, { ...input, seen: { visits: [], others: 1 } });
    expect([await needs(before.id), await needs(after.id)]).toEqual([false, true]);
    // No visit after it is booked for them; one before it is.
    const refused = await refusal(planner, proposeSlot, {
      ...visit(who.id, day + 1),
      startsAt: at(day + 1, '15:00'),
      endsAt: at(day + 1, '16:00'),
    });
    expect(refused.details?.reason).toBe('schedule_slot_person_outside');
    await expect(
      book(who.id, day, { startsAt: at(day, '15:00'), endsAt: at(day, '16:00') }),
    ).resolves.toBeDefined();

    await press(hr, cancelLeaving, { id: employeeId });
    expect(await needs(after.id)).toBe(false);
  });

  it('raises the event of each company whose visits it concerns, both ways', async () => {
    const day = ownDay();
    const { who, employeeId } = await engineer();
    await book(who.id, day);
    const events = () =>
      asMigrator(async (m) =>
        (
          await m<{ n: number }[]>`
            select count(*)::int as n from outbox_events
             where type = 'projects.visit_people.changed' and aggregate_id = ${who.id}`
        ).map((r) => r.n),
      );
    const [start = 0] = await events();
    await press(hr, deactivateEmployee, {
      id: employeeId,
      leftOn: '2026-01-01',
      seen: { visits: [], others: 1 },
    });
    expect(await events()).toEqual([start + 1]);
    await press(hr, reinstateEmployee, {
      id: employeeId,
      backFrom: '2026-01-02',
      reason: 'marked by mistake',
    });
    expect(await events()).toEqual([start + 2]);
  });
});

describe('a person taken off a project', () => {
  it('has their visits to it named first; they then wait for somebody else', async () => {
    const day = ownDay();
    const { who } = await engineer();
    const slot = await book(who.id, day);
    await confirm(slot.id);
    const shown = await asMigrator(async (m) => {
      const [row] = await m<{ ownerId: string | null; assigneeIds: string[] }[]>`
        select p.owner_id::text as "ownerId",
               array(select a.person_id::text from project_assignments a where a.project_id = p.id
                      order by 1) as "assigneeIds"
          from projects p where p.id = ${projectOf(E)}`;
      if (row === undefined) throw new Error('no project');
      return row;
    });
    expect(shown.assigneeIds).toContain(who.id);
    const input = {
      entityId: E,
      projectId: projectOf(E),
      ownerId: shown.ownerId,
      assigneeIds: shown.assigneeIds.filter((id) => id !== who.id),
      shown,
    };
    const of = { entityId: E, projectId: projectOf(E), personIds: [who.id] };
    const named = await read(planner, (ctx) => readProjectLeaversVisits(ctx, of));
    expect(named.visits.map((v) => v.id)).toEqual([slot.id]);
    await expect(read(who, (ctx) => readProjectLeaversVisits(ctx, of))).rejects.toMatchObject({
      code: 'forbidden',
    });
    const told = await refusal(planner, assignProject, input);
    expect(told.details?.reason).toBe('visits_of_project');
    await press(planner, assignProject, { ...input, seen: told.details?.asRead?.now });
    expect(await needs(slot.id)).toBe(true);
    const page = await read(planner, (ctx) =>
      scheduleVisit(ctx, { entityId: E, slotId: slot.id }),
    );
    expect(page.visit.conflicts).toMatchObject([{ kind: 'cannot_go', personId: who.id }]);
  });
});

describe('two at once: whoever comes second is told', () => {
  /** A person, their day, a visit that day and the questions that meet it. */
  async function meeting() {
    const day = ownDay();
    const one = await engineer();
    return { ...one, day, booking: visit(one.who.id, day) };
  }
  /** The conflict kinds and the reason a refused press was given. */
  const toldBy = async (press: Promise<unknown>) => {
    const error = (await press.then(
      () => undefined,
      (e: unknown) => e,
    )) as Refusal | undefined;
    return [error?.details?.reason, error?.details?.conflicts?.map((c) => c.kind)];
  };
  const second = (who: Principal, command: AnyCommand, input: unknown) => () =>
    toldBy(press(who, command, input));

  it('a booking and leave asked for', async () => {
    const first = await meeting();
    const booking = await heldCommand<ScheduleSlotDto>(planner, proposeSlot, first.booking);
    const asking = await meets(booking, () => ask(first.employeeId, first.day));
    expect(asking).toMatchObject({ waited: true, refused: undefined });
    // The visit stands in the question of whoever decides.
    expect((await leaveVisits(gm, asking.other ?? '')).visits.map((v) => v.id)).toEqual([
      asking.held.id,
    ]);

    const other = await meeting();
    const asked = await heldCommand(hr, requestLeave, {
      employeeId: other.employeeId,
      leaveTypeId: leaveType.id,
      fromDate: dayOf(other.day),
      toDate: dayOf(other.day),
    });
    expect(await meets(asked, second(planner, proposeSlot, other.booking))).toMatchObject({
      waited: true,
      other: ['schedule_asked_away', ['asked_away']],
    });
  });

  it('a booking and leave approved', async () => {
    const first = await meeting();
    const id = await ask(first.employeeId, first.day);
    const seenClashes = [
      {
        kind: 'asked_away',
        personId: first.who.id,
        slotId: null,
        unavailabilityKind: null,
        neededMin: null,
        gapMin: null,
      },
    ];
    const booking = await heldCommand(planner, proposeSlot, { ...first.booking, seenClashes });
    expect(await meets(booking, second(gm, approveLeave, { id }))).toMatchObject({
      waited: true,
      other: ['visits_in_the_leave', undefined],
    });

    const other = await meeting();
    const approving = await heldCommand(gm, approveLeave, {
      id: await ask(other.employeeId, other.day),
    });
    // What the form showed before, asked for, is now away: named again, and a reason asked.
    expect(
      await meets(
        approving,
        second(planner, proposeSlot, {
          ...other.booking,
          seenClashes: [{ ...seenClashes[0], personId: other.who.id }],
        }),
      ),
    ).toMatchObject({ waited: true, other: ['schedule_conflict', ['unavailable']] });
  });

  it('a booking and another role', async () => {
    const first = await meeting();
    const booking = await heldCommand(planner, proposeSlot, first.booking);
    const roles = (m: Staffed & { day: number }) => ({
      userId: m.who.id,
      entityRoles: dayAway(m.day).roles,
    });
    expect(await meets(booking, second(exec, setUserRoles, roles(first)))).toMatchObject({
      waited: true,
      other: ['visits_without_role', undefined],
    });

    const other = await meeting();
    const changing = await heldCommand(exec, setUserRoles, roles(other));
    expect(await meets(changing, second(planner, proposeSlot, other.booking))).toMatchObject({
      waited: true,
      other: ['schedule_slot_person_outside', undefined],
    });
  });

  it('a booking and the last day', async () => {
    const first = await meeting();
    const booking = await heldCommand(planner, proposeSlot, first.booking);
    const leaving = (m: Staffed & { day: number }) => ({
      id: m.employeeId,
      leftOn: dayAway(m.day).leftOn,
    });
    expect(await meets(booking, second(hr, deactivateEmployee, leaving(first)))).toMatchObject({
      waited: true,
      other: ['visits_after_last_day', undefined],
    });

    const other = await meeting();
    const last = await heldCommand(hr, deactivateEmployee, leaving(other));
    expect(await meets(last, second(planner, proposeSlot, other.booking))).toMatchObject({
      waited: true,
      other: ['schedule_slot_person_outside', undefined],
    });
  });

  it('a visit moved to them, and leave approved or the last day', async () => {
    for (const kind of ['leave', 'last day'] as const) {
      const from = await engineer();
      for (const moveFirst of [true, false]) {
        const to = await meeting();
        const slot = await book(from.who.id, to.day);
        const move = await asShownNow(moveSlot, {
          entityId: E,
          slotId: slot.id,
          engineerId: to.who.id,
          startsAt: slot.startsAt,
          endsAt: slot.endsAt,
          seenClashes: [
            {
              kind: 'asked_away',
              personId: to.who.id,
              slotId: null,
              unavailabilityKind: null,
              neededMin: null,
              gapMin: null,
            },
          ],
        });
        const [who, command, input, afterMove, beforeMove] =
          kind === 'leave'
            ? ([
                gm,
                approveLeave,
                { id: await ask(to.employeeId, to.day) },
                'visits_in_the_leave',
                'schedule_conflict',
              ] as const)
            : ([
                hr,
                deactivateEmployee,
                { id: to.employeeId, leftOn: dayAway(to.day).leftOn },
                'visits_after_last_day',
                'schedule_slot_person_outside',
              ] as const);
        const met = moveFirst
          ? await meets(await heldCommand(planner, moveSlot, move), second(who, command, input))
          : await meets(await heldCommand(who, command, input), second(planner, moveSlot, move));
        expect([met.waited, met.other?.[0]], `${kind}, the move first: ${String(moveFirst)}`).toEqual(
          [true, moveFirst ? afterMove : beforeMove],
        );
      }
    }
  });

  it('leave approved and the last day never wait for each other in a circle', async () => {
    const { employeeId, day } = await meeting();
    const id = await ask(employeeId, day);
    const last = await heldCommand(hr, deactivateEmployee, {
      id: employeeId,
      leftOn: dayOf(day + 1),
    });
    expect(await meets(last, () => press(gm, approveLeave, { id }))).toMatchObject({
      waited: true,
      refused: undefined,
    });
  });

  it('joining a crew with visits to come, and another role', async () => {
    const lead = await engineer();
    const crew = {
      entityId: E,
      name: `Away crew ${TAG}`,
      leadId: lead.who.id,
      memberIds: [lead.who.id],
    };
    const { id: crewId } = await press<{ id: string }>(planner, saveCrew, crew);
    const joiner = await meeting();
    await press(planner, proposeSlot, visit('', joiner.day, { engineerId: null, crewId }));
    const changing = await heldCommand(exec, setUserRoles, {
      userId: joiner.who.id,
      entityRoles: dayAway(joiner.day).roles,
    });
    expect(
      await meets(
        changing,
        second(planner, saveCrew, {
          ...crew,
          crewId,
          memberIds: [lead.who.id, joiner.who.id],
        }),
      ),
    ).toMatchObject({ waited: true, other: ['crew_person_outside', undefined] });
  });
});
