import {
  AGENT_PRINCIPAL_IDS,
  newId,
  serializeGrants,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type CloseLeftSignInsDto,
  type EmployeeDto,
  type NoticeBatchDto,
  type Principal,
  type ReinstateEmployeeDto,
  type RoleKey,
  type UserDto,
} from '@shakti/contracts';
import { loadUserGrants } from '@shakti/db/grants';
import {
  ALL_ENTITY_IDS,
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestExecutive,
  createTestMobileDevice,
  createTestTeam,
  createTestUser,
  principalFor,
  testTag,
  type MigratorTx,
} from '@shakti/db/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { resolvePrincipalFromGrants } from '../../src/auth/resolve-principal';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { inviteUser } from '../../src/commands/admin/invite-user';
import { setUserRoles } from '../../src/commands/admin/set-user-roles';
import { archiveTeam } from '../../src/commands/admin/teams';
import { reactivateUser, suspendUser } from '../../src/commands/admin/user-status';
import { closeLeftSignIns } from '../../src/commands/hr/close-left-sign-ins';
import {
  createEmployee,
  deactivateEmployee,
  reinstateEmployee,
  updateEmployee,
} from '../../src/commands/hr/employees';
import { approveLeave, requestLeave, withdrawLeave } from '../../src/commands/hr/leave';
import { requestRegularisation } from '../../src/commands/hr/regularisations';
import { notifyEvent, scanNotices } from '../../src/commands/notifications/notify';
import { attendancePerson, loadAttendanceDays } from '../../src/hr/attendance-load';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import {
  listClosedSignIns,
  listLeftSignIns,
  readEmployeeSignIn,
} from '../../src/queries/hr/leaving';
import { salarySheetMonth } from '../../src/queries/hr/salary-sheets';
import { listUsers } from '../../src/queries/admin/list-users';
import { listNotices } from '../../src/queries/notifications/notices';
import { WORKSHOP_DEFAULTS } from '../../src/workshop-defaults';
import { heldCommand, meets } from '../held-command';

// What happens to somebody's sign-in when they leave (docs/03-roadmap-appendix/phase5.md §6.4). The
// suites never clean staff records, so every check reads the people it made itself.

afterAll(closeDb);

const E = 3;
const OTHER = 4;
const TAG = testTag(6);
const DAY_MS = 86_400_000;

/** The calendar day in India, so many days from today. */
const day = (offset: number) => istCalendarDate(new Date(Date.now() + offset * DAY_MS));
/** Eleven in the morning in India on that day: inside the hours the scan tells people in. */
const morning = (offset: number) => new Date(`${day(offset)}T05:30:00Z`);

let hr: Principal;
let exec: Principal;
let single: Principal;
let gm: Principal;

const workers = (entityIds = [E]) =>
  principalFor('system:workers', entityIds, { id: SYSTEM_WORKERS_PRINCIPAL_ID });

function run<T = unknown>(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
  now?: Date,
): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox, ...(now === undefined ? {} : { now }) }, input),
  ) as Promise<T>;
}

interface Person {
  id: string;
  email: string;
  name: string;
  employeeId: string;
}

/** A person with a sign-in and a staff record in the company. */
async function staff(
  roles: { entityId: number; roleKey: RoleKey; teamId?: string }[] = [
    { entityId: E, roleKey: 'store_manager' },
  ],
  options: { status?: string; password?: boolean } = {},
): Promise<Person> {
  const name = `Leaving ${testTag(8)}`;
  const user = await createTestUser(roles, { name, password: true, ...options });
  return { id: user.id, email: user.email, name, employeeId: await onStaff(user.id, name, E) };
}

async function onStaff(userId: string, name: string, entityId: number): Promise<string> {
  const { id } = await run<EmployeeDto>(hr, createEmployee, {
    entityId,
    name,
    joinedOn: '2024-04-01',
    userId,
    phone: null,
    managerId: null,
    shiftId: null,
    office: null,
  });
  return id;
}

const leaves = (employeeId: string, leftOn: string) =>
  run<EmployeeDto>(hr, deactivateEmployee, { id: employeeId, leftOn });

const back = (employeeId: string, backOn: string, who = hr) =>
  run<ReinstateEmployeeDto>(who, reinstateEmployee, {
    id: employeeId,
    backOn,
    reason: 'Marked as left by mistake',
  });
const takenBack = (employeeId: string, lastDay: number) => back(employeeId, day(lastDay + 1));

const statusOf = async (userId: string) => {
  const [row] = await asMigrator(
    (m) => m<{ status: string }[]>`select status from users where id = ${userId}`,
  );
  return row?.status;
};

/**
 * Work on the database that is undone, for what no test may leave behind in it: a company in the
 * archive, or one Executive alone. `as` says who asks from then on.
 */
async function undone(
  fn: (tx: MigratorTx, as: (who: Principal) => Promise<void>) => Promise<void>,
): Promise<void> {
  const rollback = new Error('undone');
  await expect(
    asMigrator((m) =>
      m.begin(async (tx) => {
        await fn(tx, async (who) => {
          await tx`select set_config('app.user_id', ${who.id}, true),
                          set_config('app.entity_ids', ${`{${who.entityIds.join(',')}}`}, true),
                          set_config('app.permissions', ${serializeGrants(who.permissions)}, true)`;
        });
        throw rollback;
      }),
    ),
  ).rejects.toBe(rollback);
}

const waiting = async (who: Principal, userId: string, now?: Date) =>
  (await asPrincipal(who, (ctx) => listLeftSignIns(ctx, now))).people.find(
    (p) => p.userId === userId,
  );

beforeAll(async () => {
  exec = await createTestExecutive(undefined, { name: `Every company ${TAG}` });
  single = await createTestExecutive([E], { name: `One company ${TAG}` });
  const h = await createTestUser([
    { entityId: E, roleKey: 'hr_admin' },
    { entityId: OTHER, roleKey: 'hr_admin' },
  ]);
  hr = principalFor('hr_admin', [E, OTHER], { id: h.id });
  const g = await createTestUser([{ entityId: E, roleKey: 'general_manager' }]);
  gm = principalFor('general_manager', [E], { id: g.id });
});

describe('what waits: who left and can still sign in', () => {
  it('names a person from their last day in India until their sign-in is closed, and again once it is opened', async () => {
    const p = await staff();
    expect(await waiting(exec, p.id)).toBeUndefined();
    await leaves(p.employeeId, day(1));
    expect(await waiting(exec, p.id)).toBeUndefined();
    // Midnight in India is 18:30 UTC.
    const midnight = new Date(`${day(0)}T18:30:00Z`);
    expect(await waiting(exec, p.id, new Date(midnight.getTime() - 1000))).toBeUndefined();
    const named = {
      userId: p.id,
      name: p.name,
      companies: [{ entityId: E, employeeId: p.employeeId, leftOn: day(1) }],
      onStaffElsewhere: false,
      roles: [{ entityId: E, roleKey: 'store_manager' }],
      lastExecutive: false,
      canChangeAccess: true,
    };
    expect(await waiting(exec, p.id, midnight)).toEqual(named);
    expect(await waiting(single, p.id, morning(9))).toEqual(named);

    await run(exec, suspendUser, { userId: p.id });
    expect(await waiting(exec, p.id, morning(9))).toBeUndefined();
    await run(exec, reactivateUser, { userId: p.id });
    expect(await waiting(exec, p.id, morning(9))).toEqual(named);
  });

  it('goes whatever closed it: a sign-in closed outside the commands, or the person taken back', async () => {
    const closed = await staff();
    const again = await staff();
    for (const p of [closed, again]) {
      await leaves(p.employeeId, day(-3));
      expect(await waiting(exec, p.id)).toBeDefined();
    }
    await asMigrator((m) => m`update users set status = 'suspended' where id = ${closed.id}`);
    await takenBack(again.employeeId, -3);
    expect(await waiting(exec, closed.id)).toBeUndefined();
    expect(await waiting(exec, again.id)).toBeUndefined();
  });

  it('names somebody still on the staff of another company as such, until their role in the company they left is taken away', async () => {
    const p = await staff([
      { entityId: E, roleKey: 'store_manager' },
      { entityId: OTHER, roleKey: 'store_manager' },
    ]);
    await onStaff(p.id, p.name, OTHER);
    await leaves(p.employeeId, day(-1));
    expect(await waiting(exec, p.id)).toMatchObject({
      companies: [{ entityId: E }],
      onStaffElsewhere: true,
      // Which roles remain where, for whoever takes the one of the company they left away.
      roles: [
        { entityId: E, roleKey: 'store_manager' },
        { entityId: OTHER, roleKey: 'store_manager' },
      ],
      canChangeAccess: true,
    });
    // An Executive of the one company reads it, and is told that closing it is not theirs.
    expect(await waiting(single, p.id)).toMatchObject({ canChangeAccess: false });
    await run(exec, setUserRoles, {
      userId: p.id,
      entityRoles: [{ entityId: OTHER, roleKey: 'store_manager' }],
    });
    expect(await waiting(exec, p.id)).toBeUndefined();
    expect(await statusOf(p.id)).toBe('active');
  });

  it('names whoever is on no staff list any more, whatever roles they still hold and wherever', async () => {
    const p = await staff([
      { entityId: E, roleKey: 'store_manager' },
      { entityId: OTHER, roleKey: 'store_manager' },
    ]);
    await leaves(p.employeeId, day(-1));
    expect(await waiting(exec, p.id)).toMatchObject({ onStaffElsewhere: false });
    // The role in the company they left goes, the other stays: they still can open that one.
    await run(exec, setUserRoles, {
      userId: p.id,
      entityRoles: [{ entityId: OTHER, roleKey: 'store_manager' }],
    });
    expect(await waiting(exec, p.id)).toMatchObject({
      companies: [{ entityId: E }],
      onStaffElsewhere: false,
      roles: [{ entityId: OTHER, roleKey: 'store_manager' }],
    });
  });

  it('counts a last day still to come elsewhere as a staff list they are on, until it has come', async () => {
    const p = await staff([
      { entityId: E, roleKey: 'store_manager' },
      { entityId: OTHER, roleKey: 'store_manager' },
    ]);
    await leaves(await onStaff(p.id, p.name, OTHER), day(3));
    await leaves(p.employeeId, day(-1));
    expect(await waiting(exec, p.id)).toMatchObject({ onStaffElsewhere: true });
    expect(await waiting(exec, p.id, morning(2))).toMatchObject({ onStaffElsewhere: true });
    expect(await waiting(exec, p.id, morning(3))).toMatchObject({
      companies: [{ entityId: E }, { entityId: OTHER }],
      onStaffElsewhere: false,
    });
  });

  it('never names somebody who was on no staff list, an adviser or an owner', async () => {
    const adviser = await createTestUser([{ entityId: E, roleKey: 'general_manager' }]);
    expect(await waiting(exec, adviser.id)).toBeUndefined();
  });

  it('keeps nobody by a staff list in the archive, and still names whoever was on that one alone', async () => {
    const both = [
      { entityId: E, roleKey: 'store_manager' as const },
      { entityId: OTHER, roleKey: 'store_manager' as const },
    ];
    // Left this company, still running on the list of the company that goes into the archive.
    const running = await staff(both);
    await onStaff(running.id, running.name, OTHER);
    await leaves(running.employeeId, day(-1));
    // Left the company that goes into the archive, and was on no other list.
    const onlyThere = await createTestUser(both, { name: 'Only there', password: true });
    const record = await onStaff(onlyThere.id, 'Only there', OTHER);
    await leaves(record, day(-2));
    // On its list and never marked as left: there is no last day to go by.
    const never = await createTestUser(both, { name: 'Never left', password: true });
    await onStaff(never.id, 'Never left', OTHER);
    const people = [running.id, onlyThere.id, never.id];
    await undone(async (tx, as) => {
      await tx`update entities set archived_at = now() where id = ${OTHER}`;
      await as(single);
      const rows = await tx`select entity_id, employee_id, user_id, on_staff_elsewhere
                              from app.left_sign_ins(${day(0)}::date, null)
                             where user_id = any (${people}::uuid[]) order by entity_id`;
      expect(rows).toEqual([
        {
          entity_id: E,
          employee_id: running.employeeId,
          user_id: running.id,
          on_staff_elsewhere: false,
        },
        {
          // A company in the archive is in nobody's request.
          entity_id: null,
          employee_id: record,
          user_id: onlyThere.id,
          on_staff_elsewhere: false,
        },
      ]);
      await as(workers());
      const closed = await tx<{ user_id: string }[]>`
        select user_id from app.close_left_sign_ins(${E}::smallint, 1000, true)
         where status_after <> status_before`;
      const ids = closed.map((c) => c.user_id);
      expect(people.map((id) => ids.includes(id))).toEqual([true, true, false]);
    });
  });

  it('names a person who left two companies once, with both days', async () => {
    const p = await staff([
      { entityId: E, roleKey: 'store_manager' },
      { entityId: OTHER, roleKey: 'store_manager' },
    ]);
    const second = await onStaff(p.id, p.name, OTHER);
    await leaves(p.employeeId, day(-1));
    await leaves(second, day(-2));
    expect((await waiting(exec, p.id))?.companies).toEqual([
      { entityId: OTHER, employeeId: second, leftOn: day(-2) },
      { entityId: E, employeeId: p.employeeId, leftOn: day(-1) },
    ]);
    expect((await waiting(single, p.id))?.companies).toHaveLength(1);
  });

  it('names an invited person too, whose invitation still opens a sign-in', async () => {
    const p = await staff(undefined, { status: 'invited', password: false });
    await leaves(p.employeeId, day(-1));
    expect(await waiting(exec, p.id)).toBeDefined();
  });

  it('is refused to everybody who does not manage people, and shows another company nothing', async () => {
    for (const who of [
      hr,
      gm,
      principalFor('agent:chief', [E], { id: AGENT_PRINCIPAL_IDS['agent:chief'] }),
      workers(),
    ]) {
      await expect(asPrincipal(who, (ctx) => listLeftSignIns(ctx))).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
    const p = await staff();
    await leaves(p.employeeId, day(-1));
    const elsewhere = await createTestExecutive([OTHER]);
    expect(await waiting(elsewhere, p.id)).toBeUndefined();
  });
});

describe("HR's question before Mark as left", () => {
  const answer = (who: Principal, id: string) =>
    asPrincipal(who, (ctx) => readEmployeeSignIn(ctx, { id }));
  const canSignIn = async (who: Principal, id: string) => (await answer(who, id)).canSignIn;

  it('says whether the person can sign in to this company', async () => {
    const p = await staff();
    const invited = await staff(undefined, { status: 'invited', password: false });
    const closed = await staff(undefined, { status: 'suspended' });
    const { id: noSignIn } = await run<EmployeeDto>(hr, createEmployee, {
      entityId: E,
      name: `No sign-in ${TAG}`,
      joinedOn: '2024-04-01',
      userId: null,
      phone: null,
      managerId: null,
      shiftId: null,
      office: null,
    });
    expect(await canSignIn(hr, p.employeeId)).toBe(true);
    expect(await canSignIn(hr, invited.employeeId)).toBe(true);
    expect(await canSignIn(hr, closed.employeeId)).toBe(false);
    // No sign-in on the record is not the same as one that is closed.
    expect(await answer(hr, closed.employeeId)).toEqual({
      linked: true,
      canSignIn: false,
      executiveToClose: true,
    });
    expect(await answer(hr, noSignIn)).toMatchObject({ linked: false, canSignIn: false });
    // From another company the person is not there to ask about.
    expect(await canSignIn({ ...hr, entityIds: [OTHER] }, p.employeeId)).toBe(false);
  });

  it('says when no Executive but the person themselves could close it', async () => {
    const plain = await staff();
    const p = await staff([{ entityId: E, roleKey: 'executive' }]);
    let alone: readonly unknown[] = [];
    await undone(async (tx, as) => {
      // The one Executive of the company leaves; the others hold every company but this one.
      await tx`delete from user_entity_roles r using roles o
                where o.id = r.role_id and o.key = 'executive' and r.entity_id = ${E}
                  and r.user_id <> ${p.id}`;
      await as(hr);
      alone = await tx`select e.id, s.executive_to_close from employees e
                        cross join lateral app.employee_sign_in(e.id) s
                        where e.id = any (${[p.employeeId, plain.employeeId]}::uuid[])`;
    });
    expect(alone).toHaveLength(2);
    expect(alone).toEqual(
      expect.arrayContaining([
        { id: p.employeeId, executive_to_close: false },
        { id: plain.employeeId, executive_to_close: true },
      ]),
    );
  });

  it('is refused to a General Manager and to an agent', async () => {
    const p = await staff();
    for (const who of [
      gm,
      principalFor('agent:chief', [E], { id: AGENT_PRINCIPAL_IDS['agent:chief'] }),
    ]) {
      await expect(canSignIn(who, p.employeeId)).rejects.toMatchObject({ code: 'forbidden' });
    }
  });
});

describe('the notice to the Executives (left_can_sign_in)', () => {
  const tell = async (employeeId: string, now?: Date) => {
    const batch = await run<NoticeBatchDto>(
      workers(),
      notifyEvent,
      { event: 'hr.employee.left', entityId: E, eventId: newId(), employeeId },
      now,
    );
    return batch.notices.map((n) => n.userId);
  };
  /** Everybody the scan told of the staff record; it hands on what does not fit one batch. */
  const scan = async (employeeId: string, now: Date) => {
    const told: string[] = [];
    for (let i = 0; i < 20; i += 1) {
      const batch = await run<NoticeBatchDto>(workers(), scanNotices, { entityId: E }, now);
      told.push(...batch.notices.filter((n) => n.subjectId === employeeId).map((n) => n.userId));
      if (batch.notices.length === 0) break;
    }
    return told;
  };

  it('is asked for in the same transaction as the change, naming the staff record alone', async () => {
    const p = await staff();
    await leaves(p.employeeId, day(-1));
    const events = await asOutboxPublisher(
      (o) => o`select type, entity_id, payload_json as payload from outbox_events
                where aggregate_id = ${p.employeeId}`,
    );
    expect(events).toEqual([
      { type: 'hr.employee.left', entity_id: E, payload: { v: 1, employeeId: p.employeeId } },
    ]);
    // A refused change asks for none.
    await expect(leaves(p.employeeId, day(-1))).rejects.toMatchObject({ code: 'conflict' });
    const again = await asOutboxPublisher(
      (o) => o`select 1 from outbox_events where aggregate_id = ${p.employeeId}`,
    );
    expect(again).toHaveLength(1);
  });

  it('reaches every Executive of the company at once when the last day has passed, and nobody twice', async () => {
    const p = await staff();
    await leaves(p.employeeId, day(-4));
    const elsewhere = await createTestExecutive([OTHER]);
    const told = await tell(p.employeeId);
    expect(told).toEqual(expect.arrayContaining([exec.id, single.id]));
    for (const other of [p.id, hr.id, gm.id, elsewhere.id]) expect(told).not.toContain(other);
    expect(new Set(told).size).toBe(told.length);
    // The delivery repeated, and the scan after it.
    expect(await tell(p.employeeId)).toEqual([]);
    expect(await scan(p.employeeId, morning(0))).toEqual([]);
  });

  it('tells the Executives of every company where a role remains, though the role in the company they left is gone', async () => {
    const p = await staff([
      { entityId: E, roleKey: 'store_manager' },
      { entityId: OTHER, roleKey: 'store_manager' },
    ]);
    await run(exec, setUserRoles, {
      userId: p.id,
      entityRoles: [{ entityId: OTHER, roleKey: 'store_manager' }],
    });
    await leaves(p.employeeId, day(-1));
    const there = await createTestExecutive([OTHER]);
    // Nothing of the company they left is open to them, so its own Executives have nothing to do.
    const here = await tell(p.employeeId);
    expect(here).not.toContain(single.id);
    const batches: NoticeBatchDto['notices'] = [];
    for (let i = 0; i < 20; i += 1) {
      const batch = await run<NoticeBatchDto>(
        workers([OTHER]),
        scanNotices,
        { entityId: OTHER },
        morning(0),
      );
      batches.push(...batch.notices.filter((n) => n.subjectId === p.employeeId));
      if (batch.notices.length === 0) break;
    }
    const told = batches.map((n) => n.userId);
    expect(told).toEqual(expect.arrayContaining([exec.id, there.id]));
    expect(new Set(told).size).toBe(told.length);
    // The Executive of the other company alone reads the person, not which company they left.
    expect(await waiting(there, p.id)).toMatchObject({
      companies: [{ entityId: null, leftOn: day(-1) }],
      roles: [{ entityId: OTHER, roleKey: 'store_manager' }],
      canChangeAccess: true,
    });
    const page = await asPrincipal(there, (ctx) => listNotices(ctx, { limit: 50 }));
    expect(page.items.find((n) => n.subjectId === p.employeeId)?.person).toEqual({
      userId: p.id,
      name: p.name,
      leftOn: day(-1),
      canSignIn: true,
    });
  });

  it('tells of a sign-in taken off the staff record as of any other, when the person leaves within 30 days', async () => {
    const link = (p: Person, userId: string | null) =>
      run<EmployeeDto>(hr, updateEmployee, {
        id: p.employeeId,
        userId,
        name: p.name,
        phone: null,
        managerId: null,
        shiftId: null,
        office: null,
        joinedOn: '2024-04-01',
      });
    const p = await staff();
    await link(p, null);
    // Taking it off is no leaving: nobody is told and nobody waits.
    expect(await waiting(exec, p.id)).toBeUndefined();
    await leaves(p.employeeId, day(-1));
    expect(await tell(p.employeeId)).toEqual(expect.arrayContaining([exec.id, single.id]));
    expect(await tell(p.employeeId)).toEqual([]);
    expect(await waiting(exec, p.id)).toMatchObject({
      companies: [{ entityId: E, employeeId: p.employeeId, leftOn: day(-1) }],
    });
    const notice = async () =>
      (await asPrincipal(exec, (ctx) => listNotices(ctx, { limit: 50 }))).items.find(
        (n) => n.subjectId === p.employeeId,
      )?.person;
    expect(await notice()).toEqual({
      userId: p.id,
      name: p.name,
      leftOn: day(-1),
      canSignIn: true,
    });
    // Suspended, they read Left like anybody who left.
    expect((await run<UserDto>(exec, suspendUser, { userId: p.id })).status).toBe('offboarded');
    expect(await notice()).toMatchObject({ canSignIn: false });

    // Taken off longer before: the record no longer speaks of that sign-in.
    const long = await staff();
    await link(long, null);
    await asMigrator(
      (m) => m`update employees set unlinked_on = ${day(-31)} where id = ${long.employeeId}`,
    );
    await leaves(long.employeeId, day(0));
    expect(await waiting(exec, long.id)).toBeUndefined();
    await asMigrator(
      (m) => m`update employees set unlinked_on = ${day(-30)} where id = ${long.employeeId}`,
    );
    expect(await waiting(exec, long.id)).toBeDefined();

    // Put back on the record, or moved to the person's own record in the company, it is nobody's
    // leaving.
    const slip = await staff();
    await link(slip, null);
    await link(slip, slip.id);
    await link(slip, null);
    await leaves(slip.employeeId, day(-1));
    expect(await waiting(exec, slip.id)).toBeDefined();
    await onStaff(slip.id, slip.name, E);
    expect(await waiting(exec, slip.id)).toBeUndefined();
    expect(await tell(slip.employeeId)).toEqual([]);
    expect((await run<UserDto>(exec, suspendUser, { userId: slip.id })).status).toBe('suspended');
  });

  it('never tells the person who left, an Executive themselves', async () => {
    const p = await staff([{ entityId: E, roleKey: 'executive' }]);
    await leaves(p.employeeId, day(0));
    const told = await tell(p.employeeId);
    expect(told).toContain(exec.id);
    expect(told).not.toContain(p.id);
    const own = principalFor('executive', [E], { id: p.id });
    const page = await asPrincipal(own, (ctx) => listNotices(ctx, { limit: 50 }));
    expect(page.items.filter((n) => n.subjectId === p.employeeId)).toEqual([]);
  });

  it('waits for a last day still to come: the scan tells it that morning, once, or days later when it did not run', async () => {
    const p = await staff();
    const late = await staff();
    await leaves(p.employeeId, day(2));
    await leaves(late.employeeId, day(2));
    expect(await tell(p.employeeId)).toEqual([]);
    expect(await scan(p.employeeId, morning(1))).toEqual([]);
    // One in the morning in India on the day: it has come, and nobody is woken for it.
    expect(await scan(p.employeeId, new Date(`${day(1)}T19:30:00Z`))).toEqual([]);
    const told = await scan(p.employeeId, morning(2));
    expect(told).toEqual(expect.arrayContaining([exec.id, single.id]));
    expect(await scan(p.employeeId, morning(2))).toEqual([]);
    // No run for two days: whoever was not told yet is told then.
    await asMigrator((m) => m`delete from notifications where subject_id = ${late.employeeId}`);
    expect(await scan(late.employeeId, morning(4))).toContain(exec.id);
  });

  it('tells nobody of a person taken back before the day, or whose sign-in is closed already', async () => {
    const again = await staff();
    const closed = await staff();
    await leaves(again.employeeId, day(1));
    await leaves(closed.employeeId, day(1));
    await takenBack(again.employeeId, 1);
    await run(exec, suspendUser, { userId: closed.id });
    expect(await scan(again.employeeId, morning(1))).toEqual([]);
    expect(await scan(closed.employeeId, morning(1))).toEqual([]);
    // Taken back and gone again on another day: that is news.
    await leaves(again.employeeId, day(3));
    expect(await scan(again.employeeId, morning(3))).toContain(exec.id);
  });

  it('names the person to whoever manages people, and says so no longer once the sign-in is closed', async () => {
    const p = await staff();
    await leaves(p.employeeId, day(-1));
    await tell(p.employeeId);
    const notice = async (who: Principal) =>
      (await asPrincipal(who, (ctx) => listNotices(ctx, { limit: 50 }))).items.find(
        (n) => n.subjectId === p.employeeId,
      );
    expect(await notice(exec)).toMatchObject({
      type: 'left_can_sign_in',
      subjectType: 'employee',
      person: { userId: p.id, name: p.name, leftOn: day(-1), canSignIn: true },
    });
    // The same row read by somebody who manages nobody any more names nobody.
    expect(
      (await notice(principalFor('general_manager', [E], { id: single.id })))?.person,
    ).toBeNull();
    await run(exec, suspendUser, { userId: p.id });
    expect((await notice(exec))?.person).toMatchObject({ canSignIn: false });
    // The row itself holds no name.
    const rows = await asMigrator(
      (m) => m`select distinct payload_json from notifications where subject_id = ${p.employeeId}`,
    );
    expect(rows).toEqual([{ payload_json: { personId: p.id } }]);
  });
});

describe('suspend and reactivate give the true status', () => {
  it('reads Left for a person on no staff list any more, and Suspended for anybody else', async () => {
    const left = await staff();
    await leaves(left.employeeId, day(0));
    const ahead = await staff();
    await leaves(ahead.employeeId, day(5));
    const elsewhere = await staff([
      { entityId: E, roleKey: 'store_manager' },
      { entityId: OTHER, roleKey: 'store_manager' },
    ]);
    await onStaff(elsewhere.id, elsewhere.name, OTHER);
    await leaves(elsewhere.employeeId, day(-1));
    const never = await createTestUser([{ entityId: E, roleKey: 'store_manager' }]);
    const suspended = async (userId: string) =>
      (await run<UserDto>(exec, suspendUser, { userId })).status;
    expect(await suspended(left.id)).toBe('offboarded');
    expect(await suspended(ahead.id)).toBe('suspended');
    expect(await suspended(elsewhere.id)).toBe('suspended');
    expect(await suspended(never.id)).toBe('suspended');
    // Pressed twice, nothing changes.
    expect(await suspended(left.id)).toBe('offboarded');
    expect(resolvePrincipalFromGrants(left.id, await loadUserGrants(left.id))).toMatchObject({
      kind: 'inactive',
    });
    expect((await run<UserDto>(exec, reactivateUser, { userId: left.id })).status).toBe('active');
  });

  it('lets the roles of a closed sign-in be changed for either reason, and leaves it closed', async () => {
    const left = await staff([{ entityId: E, roleKey: 'executive' }]);
    await leaves(left.employeeId, day(0));
    const suspended = await staff([{ entityId: E, roleKey: 'executive' }]);
    for (const [p, status] of [
      [left, 'offboarded'],
      [suspended, 'suspended'],
    ] as const) {
      await run(exec, suspendUser, { userId: p.id });
      const changed = await run<UserDto>(exec, setUserRoles, {
        userId: p.id,
        entityRoles: [{ entityId: E, roleKey: 'accounts' }],
      });
      expect(changed).toMatchObject({ status, entityRoles: [{ roleKey: 'accounts' }] });
      expect(await statusOf(p.id)).toBe(status);
      // They come back in the smaller role, never for a moment in the one they had.
      expect(await run<UserDto>(exec, reactivateUser, { userId: p.id })).toMatchObject({
        status: 'active',
        entityRoles: [{ roleKey: 'accounts' }],
      });
    }
  });

  it('ends what was still signed in when a closed sign-in is opened again', async () => {
    const p = await staff();
    await run(exec, suspendUser, { userId: p.id });
    // A sign-in under way while the suspension was saved left its session and its phone behind.
    const session = newId();
    await asMigrator(
      (m) => m`insert into sessions (id, user_id, token, expires_at)
               values (${session}, ${p.id}, ${`late-${session}`}, now() + interval '1 day')`,
    );
    const phone = await createTestMobileDevice(p.id);
    await run(exec, reactivateUser, { userId: p.id });
    const left = await asMigrator(
      (m) => m`select s.revoked_at is not null as session, d.revoked_at is not null as phone
                 from sessions s, mobile_devices d where s.id = ${session} and d.id = ${phone}`,
    );
    expect(left).toEqual([{ session: true, phone: true }]);
  });

  it('keeps the last day off the row every company reads, which says only that they left', async () => {
    const p = await staff();
    await leaves(p.employeeId, day(-1));
    await run(exec, suspendUser, { userId: p.id });
    const rows = await asMigrator(
      (m) => m`select command, entity_id, after_json from audit_logs
                where aggregate_id in (${p.id}, ${p.employeeId}) and outcome = 'ok'
                  and command in ('admin.user.suspend', 'hr.employee.deactivate')
                order by command`,
    );
    expect(rows).toEqual([
      {
        command: 'admin.user.suspend',
        entity_id: null,
        after_json: { status: 'offboarded', revokedSessions: 0, left: true },
      },
      {
        command: 'hr.employee.deactivate',
        entity_id: E,
        after_json: expect.objectContaining({ leftOn: day(-1) }) as unknown,
      },
    ]);
  });

  it('makes Suspended into Left the night after the last day, and Left into Suspended once they are back', async () => {
    const night = () => run<CloseLeftSignInsDto>(workers(), closeLeftSignIns, { entityId: E });
    const before = await staff();
    const running = await staff();
    for (const p of [before, running]) await run(exec, suspendUser, { userId: p.id });
    await leaves(before.employeeId, day(-1));
    await night();
    expect(await statusOf(before.id)).toBe('offboarded');
    expect(await statusOf(running.id)).toBe('suspended');
    await back(before.employeeId, day(0));
    await night();
    expect(await statusOf(before.id)).toBe('suspended');
    const rows = await asMigrator(
      (m) => m`select before_json ->> 'status' as was, after_json as became from audit_logs
                where aggregate_id = ${before.id} and command = 'hr.sign_in.close_left'
                order by created_at`,
    );
    expect(rows).toEqual([
      { was: 'suspended', became: { status: 'offboarded', left: true } },
      { was: 'offboarded', became: { status: 'suspended' } },
    ]);
  });

  it('gives an invited person back their invitation, and an active person their sign-in', async () => {
    const roles = [{ entityId: E, roleKey: 'executive' as const }];
    const invited = await createTestUser(roles, { status: 'invited' });
    const active = await createTestUser(roles, { password: true });
    for (const p of [invited, active]) await run(exec, suspendUser, { userId: p.id });
    expect((await run<UserDto>(exec, reactivateUser, { userId: invited.id })).status).toBe(
      'invited',
    );
    expect((await run<UserDto>(exec, reactivateUser, { userId: active.id })).status).toBe('active');
    // Team members reads each so too: Invited, and not among the people who work.
    for (const [person, status] of [
      [invited, 'invited'],
      [active, 'active'],
    ] as const) {
      const page = await asPrincipal(exec, (ctx) => listUsers(ctx, { userId: person.id }));
      expect(page.items.map((u) => [u.id, u.status])).toEqual([[person.id, status]]);
    }
    // The invitation is sent again as to anybody invited: the same person, unchanged.
    const again = await run<UserDto>(exec, inviteUser, {
      email: invited.email,
      displayName: 'Somebody else',
      entityRoles: roles,
    });
    expect(again).toMatchObject({ id: invited.id, status: 'invited' });
  });

  it('brings a person back in no team when theirs was archived while they were gone', async () => {
    const teamId = await createTestTeam(E, 'leaving team');
    const p = await staff([{ entityId: E, roleKey: 'store_manager', teamId }]);
    await leaves(p.employeeId, day(-1));
    await expect(run(exec, archiveTeam, { teamId })).rejects.toMatchObject({
      details: { reason: 'team_has_people' },
    });
    await run(exec, suspendUser, { userId: p.id });
    // Somebody who left holds no team back.
    await run(exec, archiveTeam, { teamId });
    const opened = await run<UserDto>(exec, reactivateUser, { userId: p.id });
    expect(opened.entityRoles).toEqual([{ entityId: E, roleKey: 'store_manager', teamId: null }]);
  });
});

describe('hr.employee.reinstate: back on the staff list', () => {
  const failure = async (promise: Promise<unknown>) =>
    promise.then(
      () => 'done',
      (e: unknown) => (e as { details?: { reason?: string } }).details?.reason ?? e,
    );
  const recordOf = async (employeeId: string) => {
    const [row] = await asMigrator(
      (m) => m<{ active: boolean; left_on: string | null; away: string }[]>`
        select active, left_on::text, away_days::text as away from employees where id = ${employeeId}`,
    );
    return row;
  };

  it('puts the same record back from a day, keeps the days between, and says why in the trail', async () => {
    const p = await staff();
    await leaves(p.employeeId, day(-10));
    const answer = await back(p.employeeId, day(-2));
    expect(answer).toMatchObject({
      employee: { id: p.employeeId, active: true, leftOn: null, joinedOn: '2024-04-01' },
      canSignIn: true,
      leaveStillCancelled: [],
    });
    expect(await recordOf(p.employeeId)).toEqual({
      active: true,
      left_on: null,
      away: `{[${day(-9)},${day(-2)})}`,
    });
    const rows = await asMigrator(
      (m) => m`select actor_principal_id, entity_id, before_json ->> 'leftOn' as left_on,
                      after_json ->> 'backOn' as back_on, after_json ->> 'reason' as reason
                 from audit_logs where aggregate_id = ${p.employeeId} and outcome = 'ok'
                  and command = 'hr.employee.reinstate'`,
    );
    expect(rows).toEqual([
      {
        actor_principal_id: hr.id,
        entity_id: E,
        left_on: day(-10),
        back_on: day(-2),
        reason: 'Marked as left by mistake',
      },
    ]);
    // The list and the notice name them no longer.
    expect(await waiting(exec, p.id)).toBeUndefined();
  });

  it('leaves no day between after a slip of the hand, and takes back a last day still to come', async () => {
    const slip = await staff();
    await leaves(slip.employeeId, day(-1));
    await back(slip.employeeId, day(0));
    expect(await recordOf(slip.employeeId)).toMatchObject({ active: true, away: '{}' });
    const ahead = await staff();
    await leaves(ahead.employeeId, day(5));
    expect(await failure(back(ahead.employeeId, day(7)))).toBe('employee_back_ahead');
    await back(ahead.employeeId, day(6));
    expect(await recordOf(ahead.employeeId)).toMatchObject({ active: true, away: '{}' });
  });

  it('is refused on a wrong day, for somebody on the staff list, and to the person themselves', async () => {
    const p = await staff();
    expect(await failure(back(p.employeeId, day(0)))).toBe('employee_on_staff');
    await leaves(p.employeeId, day(-3));
    expect(await failure(back(p.employeeId, day(-3)))).toBe('employee_back_before_left');
    expect(await failure(back(p.employeeId, day(1)))).toBe('employee_back_ahead');
    const own = await staff([{ entityId: E, roleKey: 'hr_admin' }]);
    await leaves(own.employeeId, day(-3));
    const themselves = principalFor('hr_admin', [E], { id: own.id });
    expect(await failure(back(own.employeeId, day(0), themselves))).toBe('employee_own_reinstate');
    expect(await waiting(exec, own.id)).toBeDefined();
  });

  it('is refused to everybody but HR and an Executive, and to HR of another company', async () => {
    const p = await staff();
    await leaves(p.employeeId, day(-3));
    for (const who of [
      gm,
      principalFor('accounts', [E]),
      principalFor('agent:chief', [E], { id: AGENT_PRINCIPAL_IDS['agent:chief'] }),
      workers(),
    ]) {
      await expect(back(p.employeeId, day(0), who)).rejects.toMatchObject({ code: 'forbidden' });
    }
    expect(await failure(back(p.employeeId, day(0), { ...hr, entityIds: [OTHER] }))).toBe(
      'employee_missing',
    );
    expect(await recordOf(p.employeeId)).toMatchObject({ active: false });
    await back(p.employeeId, day(0), single);
    expect(await recordOf(p.employeeId)).toMatchObject({ active: true });
  });

  it('does not open a closed sign-in, and says so; only an Executive does', async () => {
    const p = await staff();
    await leaves(p.employeeId, day(-1));
    await run(exec, suspendUser, { userId: p.id });
    expect((await back(p.employeeId, day(0))).canSignIn).toBe(false);
    expect(await statusOf(p.id)).toBe('offboarded');
    expect((await run<UserDto>(exec, reactivateUser, { userId: p.id })).status).toBe('active');
    expect(await waiting(exec, p.id)).toBeUndefined();
    const { id: noSignIn } = await run<EmployeeDto>(hr, createEmployee, {
      entityId: E,
      name: `No sign-in back ${TAG}`,
      joinedOn: '2024-04-01',
    });
    await leaves(noSignIn, day(-1));
    expect((await back(noSignIn, day(0))).canSignIn).toBeNull();
  });

  it('names the leave after the last day that was cancelled, and gives none of it back', async () => {
    const p = await staff();
    const leaveTypeId = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into leave_types (id, entity_id, name, days_per_year, carries_forward, is_paid,
                                        created_by)
               values (${leaveTypeId}, ${E}, ${`Yearly ${TAG}`}, 20, false, true, ${hr.id})`,
    );
    const approved = async (from: number, to: number) => {
      const { id } = await run<{ id: string }>(hr, requestLeave, {
        employeeId: p.employeeId,
        leaveTypeId,
        fromDate: day(from),
        toDate: day(to),
        note: null,
      });
      await run(exec, approveLeave, { id });
      return id;
    };
    const cancel = (id: string, seen: number, lastDayKept: number | null) =>
      run(hr, withdrawLeave, {
        id,
        lastDayKept: lastDayKept === null ? null : day(lastDayKept),
        seenToDate: day(seen),
        reason: 'They are leaving',
      });
    await cancel(await approved(-20, -14), -14, null);
    await cancel(await approved(-12, 2), 2, -11);
    await cancel(await approved(10, 16), 16, null);
    await leaves(p.employeeId, day(-10));
    const movements = () =>
      asMigrator(
        (m) => m`select count(*)::int as n, sum(days)::text as days from leave_balances
                  where employee_id = ${p.employeeId}`,
      );
    const before = await movements();
    expect((await back(p.employeeId, day(-1))).leaveStillCancelled).toEqual([
      { leaveTypeName: `Yearly ${TAG}`, fromDate: day(-9), toDate: day(2) },
      { leaveTypeName: `Yearly ${TAG}`, fromDate: day(10), toDate: day(16) },
    ]);
    expect(await movements()).toEqual(before);
  });

  it('counts the days between as days off the staff: never absent, never due on the salary sheet', async () => {
    const shiftId = newId();
    await asMigrator(
      (m) => m`insert into shifts (id, entity_id, name, start_time, end_time, lunch_min, grace_min,
                                   weekly_off_days, created_by)
               values (${shiftId}, ${E}, ${`Every day ${TAG}`}, '09:30', '18:00', 30, 10, '{}', ${hr.id})`,
    );
    const p = await staff();
    await asMigrator(
      (m) => m`update employees set shift_id = ${shiftId} where id = ${p.employeeId}`,
    );
    await leaves(p.employeeId, '2026-01-20');
    await back(p.employeeId, '2026-04-11');
    const [person] = await asPrincipal(hr, async ({ tx }) => {
      const found = await attendancePerson(tx, p.employeeId);
      return found === undefined ? [] : [found];
    });
    if (person === undefined) throw new Error('not read');
    const month = async (from: string, to: string) => {
      const { days } = await asPrincipal(hr, ({ tx }) =>
        loadAttendanceDays(tx, [person], from, to, new Date()),
      );
      return (days.get(p.employeeId) ?? []).filter((d) => d.status === 'absent').length;
    };
    expect(await month('2026-01-01', '2026-01-31')).toBe(20);
    expect(await month('2026-02-01', '2026-02-28')).toBe(0);
    expect(await month('2026-04-01', '2026-04-30')).toBe(20);
    const line = async (monthName: string) =>
      (
        await asPrincipal(hr, ({ tx }) => salarySheetMonth(tx, E, monthName, new Date()))
      ).lines.find((l) => l.employeeId === p.employeeId);
    expect(await line('2026-01')).toMatchObject({ scheduledDays: 20, absentDays: 20 });
    expect(await line('2026-02')).toBeUndefined();
    expect(await line('2026-04')).toMatchObject({ scheduledDays: 20, absentDays: 20 });
    // Nor may a day between be corrected as if they had worked it.
    await expect(
      run(hr, requestRegularisation, {
        employeeId: p.employeeId,
        onDate: '2026-02-10',
        checkInAt: '2026-02-10T04:00:00.000Z',
        checkOutAt: null,
        reason: 'Forgot',
      }),
    ).rejects.toMatchObject({ details: { reason: 'regularisation_outside_staff_days' } });
  });

  it('may be followed by a second leaving: not on a day they were away, and an earlier day forgets the days away', async () => {
    const p = await staff();
    await leaves(p.employeeId, day(-10));
    await back(p.employeeId, day(-5));
    expect(await failure(leaves(p.employeeId, day(-7)))).toBe('employee_left_while_away');
    await leaves(p.employeeId, day(-2));
    expect(await recordOf(p.employeeId)).toMatchObject({ away: `{[${day(-9)},${day(-5)})}` });
    await back(p.employeeId, day(0));
    expect(await recordOf(p.employeeId)).toMatchObject({
      away: `{[${day(-9)},${day(-5)}),[${day(-1)},${day(0)})}`,
    });
    // Taken back in error: they did leave on the first day.
    await leaves(p.employeeId, day(-10));
    expect(await recordOf(p.employeeId)).toMatchObject({ left_on: day(-10), away: '{}' });
  });

  it('stands on the record: whoever changes their details after it finds them on the staff list', async () => {
    const p = await staff();
    await leaves(p.employeeId, day(-1));
    await back(p.employeeId, day(0));
    const { id } = await run<EmployeeDto>(hr, updateEmployee, {
      id: p.employeeId,
      userId: p.id,
      name: p.name,
      phone: null,
      managerId: null,
      shiftId: null,
      office: 'Head office',
      joinedOn: '2024-04-01',
    });
    expect(id).toBe(p.employeeId);
  });

  describe('two at once', () => {
    const settings = WORKSHOP_DEFAULTS.hr as { signInAfterLeaving: 'tell' | 'close' };
    const setting = settings.signInAfterLeaving;
    afterEach(() => {
      settings.signInAfterLeaving = setting;
    });
    const input = (employeeId: string) => ({ id: employeeId, backOn: day(0), reason: 'Back' });

    it('beside the night’s closing: first, it is waited for and their sign-in stays open', async () => {
      settings.signInAfterLeaving = 'close';
      const p = await staff();
      await leaves(p.employeeId, day(-1));
      const held = await heldCommand<ReinstateEmployeeDto>(
        hr,
        reinstateEmployee,
        input(p.employeeId),
      );
      const met = await meets(held, () =>
        run<CloseLeftSignInsDto>(workers(), closeLeftSignIns, { entityId: E }),
      );
      expect(met.waited).toBe(true);
      expect(met.held.canSignIn).toBe(true);
      expect(met.refused).toBeUndefined();
      expect(met.other?.closedUserIds).not.toContain(p.id);
      expect(await statusOf(p.id)).toBe('active');
    });

    it('beside the night’s closing: second, it waits and says that the sign-in is closed', async () => {
      settings.signInAfterLeaving = 'close';
      const p = await staff();
      await leaves(p.employeeId, day(-1));
      const held = await heldCommand<CloseLeftSignInsDto>(workers(), closeLeftSignIns, {
        entityId: E,
      });
      const met = await meets(held, () => back(p.employeeId, day(0)));
      expect(met.waited).toBe(true);
      expect(met.held.closedUserIds).toContain(p.id);
      expect(met.other).toMatchObject({ canSignIn: false, employee: { active: true } });
      expect(await statusOf(p.id)).toBe('offboarded');
    });

    it('beside a second leaving: whichever is first decides, and the other finds it so', async () => {
      const p = await staff();
      await leaves(p.employeeId, day(-3));
      const first = await meets(
        await heldCommand<ReinstateEmployeeDto>(hr, reinstateEmployee, input(p.employeeId)),
        () => leaves(p.employeeId, day(0)),
      );
      expect(first.waited).toBe(true);
      expect(first.other).toMatchObject({ active: false, leftOn: day(0) });
      const second = await meets(
        await heldCommand<EmployeeDto>(hr, deactivateEmployee, {
          id: (await staff()).employeeId,
          leftOn: day(-1),
        }),
        () => back(p.employeeId, day(1)),
      );
      expect(second.waited).toBe(false);
      const q = await staff();
      const third = await meets(
        await heldCommand<EmployeeDto>(hr, deactivateEmployee, {
          id: q.employeeId,
          leftOn: day(-1),
        }),
        () => back(q.employeeId, day(0)),
      );
      expect(third.waited).toBe(true);
      expect(third.other).toMatchObject({ employee: { active: true, leftOn: null } });
    });

    it('twice: the second is told they are on the staff list already', async () => {
      const p = await staff();
      await leaves(p.employeeId, day(-1));
      const met = await meets(
        await heldCommand<ReinstateEmployeeDto>(hr, reinstateEmployee, input(p.employeeId)),
        () => back(p.employeeId, day(0), exec),
      );
      expect(met.waited).toBe(true);
      expect(met.refused).toBe('employee_on_staff');
    });
  });
});

describe('hr.sign_in.close_left: the platform closes it itself, where the setting says so', () => {
  const settings = WORKSHOP_DEFAULTS.hr as { signInAfterLeaving: 'tell' | 'close' };
  const before = settings.signInAfterLeaving;
  afterEach(() => {
    settings.signInAfterLeaving = before;
  });
  const close = (entityId = E, who = workers([entityId])) =>
    run<CloseLeftSignInsDto>(who, closeLeftSignIns, { entityId });

  it('closes nothing while the Executives are only told, which is the setting', async () => {
    expect(before).toBe('tell');
    const p = await staff();
    await leaves(p.employeeId, day(-2));
    expect(await close()).toMatchObject({ closedUserIds: [], keptUserIds: [] });
    expect(await statusOf(p.id)).toBe('active');
  });

  it('closes it the day after the last day, as a suspension does, and says what closed it and why', async () => {
    settings.signInAfterLeaving = 'close';
    const today = await staff();
    await leaves(today.employeeId, day(0));
    const p = await staff();
    await leaves(p.employeeId, day(-1));
    const phone = await createTestMobileDevice(p.id);
    const session = newId();
    await asMigrator(
      (m) => m`insert into sessions (id, user_id, token, expires_at)
               values (${session}, ${p.id}, ${`leaving-${session}`}, now() + interval '1 day')`,
    );
    const out = await close();
    expect(out.closedUserIds).toContain(p.id);
    expect(out.closedUserIds).not.toContain(today.id);
    expect(await statusOf(today.id)).toBe('active');
    expect(await statusOf(p.id)).toBe('offboarded');
    const ended = await asMigrator(
      (m) => m`select s.revoked_reason as session, d.revoked_reason as phone, d.revoked_by
                 from sessions s, mobile_devices d where s.id = ${session} and d.id = ${phone}`,
    );
    expect(ended).toEqual([
      { session: 'suspended', phone: 'suspended', revoked_by: SYSTEM_WORKERS_PRINCIPAL_ID },
    ]);
    const rows = () =>
      asMigrator(
        (m) => m`select command, actor_principal_id, entity_id, before_json, after_json
                   from audit_logs where aggregate_id = ${p.id} and outcome = 'ok'`,
      );
    const row = {
      command: 'hr.sign_in.close_left',
      actor_principal_id: SYSTEM_WORKERS_PRINCIPAL_ID,
      entity_id: null,
      before_json: { status: 'active' },
      after_json: { status: 'offboarded', revokedSessions: 1, left: true },
    };
    expect(await rows()).toEqual([row]);
    const events = await asOutboxPublisher(
      (o) => o`select type, entity_id, payload_json as payload from outbox_events
                where aggregate_id = ${p.id}`,
    );
    expect(events).toEqual([
      { type: 'admin.user.suspended', entity_id: E, payload: { v: 1, revokedSessions: 1 } },
    ]);
    // The run came twice.
    expect((await close()).closedUserIds).not.toContain(p.id);
    expect(await rows()).toEqual([row]);
    expect(await waiting(exec, p.id)).toBeUndefined();
    // An Executive may still open it again.
    expect((await run<UserDto>(exec, reactivateUser, { userId: p.id })).status).toBe('active');
  });

  it('never closes the last Executive of as many companies, whom the others are told of instead', async () => {
    settings.signInAfterLeaving = 'close';
    const last = await createTestExecutive(undefined, { name: `Last ${TAG}` });
    let answer: CloseLeftSignInsDto | undefined;
    let named: string[] = [];
    let shown: readonly unknown[] = [];
    // Somebody of three companies stays active, and a plain count of Executives would let the last
    // one go.
    await undone(async (tx, as) => {
      await tx`update users set status = 'suspended' where id <> ${last.id} and id in (
                 select r.user_id from user_entity_roles r join roles o on o.id = r.role_id
                  where o.key = 'executive')`;
      await tx`update users set status = 'active' where id = ${single.id}`;
      for (const entityId of ALL_ENTITY_IDS) {
        await tx`insert into employees (id, entity_id, user_id, name, joined_on, active, left_on,
                                        created_by)
                 values (${newId()}, ${entityId}, ${last.id}, 'Last', '2024-04-01', false,
                         ${day(-1)}, ${hr.id})`;
      }
      await as(workers());
      const rows = await tx<{ user_id: string; closed: boolean }[]>`
        select user_id, status_after <> status_before as closed
          from app.close_left_sign_ins(${E}::smallint, 1000, true)`;
      answer = {
        closedUserIds: rows.filter((r) => r.closed).map((r) => r.user_id),
        keptUserIds: rows.filter((r) => !r.closed).map((r) => r.user_id),
      };
      const told = await tx<{ recipient_id: string }[]>`
        select n.recipient_id from app.notice_left_sign_ins(${E}::smallint, ${day(-1)}::date,
                                                            null, null, 1000) n
          join employees e on e.id = n.employee_id where e.user_id = ${last.id}`;
      named = told.map((r) => r.recipient_id);
      await as(single);
      shown =
        await tx`select user_id from app.left_sign_ins(${day(0)}::date, null) where last_executive`;
    });
    expect(answer?.keptUserIds).toEqual([last.id]);
    expect(answer?.closedUserIds).not.toContain(last.id);
    expect(named).toEqual([single.id]);
    // And whoever reads the list is told why closing it would be refused.
    expect(shown).toEqual([{ user_id: last.id }]);
  });

  it('never closes anybody who holds the Executive role in a company in use, and has them told of', async () => {
    settings.signInAfterLeaving = 'close';
    // The staff list of one company says so of an Executive of that company alone, and of another
    // role there who is an Executive elsewhere; each with others left who hold as many companies.
    const here = await staff([{ entityId: E, roleKey: 'executive' }]);
    const elsewhere = await staff([
      { entityId: E, roleKey: 'store_manager' },
      { entityId: OTHER, roleKey: 'executive' },
    ]);
    const people = [here, elsewhere];
    for (const p of people) await leaves(p.employeeId, day(-1));
    const out = await close();
    for (const p of people) {
      expect(out.closedUserIds).not.toContain(p.id);
      expect(out.keptUserIds).toContain(p.id);
      expect(await statusOf(p.id)).toBe('active');
      expect(await waiting(exec, p.id, morning(1))).toMatchObject({ onStaffElsewhere: false });
    }
  });

  it('waits for a change of an Executive under way, and reads the Executives again after it', async () => {
    settings.signInAfterLeaving = 'close';
    const p = await staff();
    await leaves(p.employeeId, day(-1));
    // An Executive closes it first: the night's run then finds nothing left to close.
    const held = await heldCommand(exec, suspendUser, { userId: p.id });
    const met = await meets(held, () => close());
    expect(met.waited).toBe(true);
    expect(met.refused).toBeUndefined();
    expect(met.other?.closedUserIds).not.toContain(p.id);
    expect(await statusOf(p.id)).toBe('offboarded');

    // A change of anybody else's sign-in or role is waited for too, so the Executives are counted
    // only once it is done.
    const q = await staff();
    await leaves(q.employeeId, day(-1));
    const another = await staff();
    const second = await meets(await heldCommand(exec, suspendUser, { userId: another.id }), () =>
      close(),
    );
    expect(second.waited).toBe(true);
    expect(second.other?.closedUserIds).toContain(q.id);
  });

  it('takes whoever is on no staff list any more, whatever roles remain, and leaves whoever is on one', async () => {
    settings.signInAfterLeaving = 'close';
    const both = [
      { entityId: E, roleKey: 'store_manager' as const },
      { entityId: OTHER, roleKey: 'store_manager' as const },
    ];
    const elsewhere = await staff(both);
    await onStaff(elsewhere.id, elsewhere.name, OTHER);
    const lastDayToCome = await staff(both);
    await leaves(await onStaff(lastDayToCome.id, lastDayToCome.name, OTHER), day(0));
    // A role in another company that never had them on its list keeps nobody.
    const roleElsewhere = await staff(both);
    const gone = await staff(both);
    await leaves(await onStaff(gone.id, gone.name, OTHER), day(-3));
    const adviser = await createTestUser([{ entityId: E, roleKey: 'general_manager' }]);
    const people = [elsewhere, lastDayToCome, roleElsewhere, gone];
    for (const p of people) await leaves(p.employeeId, day(-1));
    const out = await close();
    expect([...people, adviser].map((p) => out.closedUserIds.includes(p.id))).toEqual([
      false,
      false,
      true,
      true,
      false,
    ]);
    expect(await statusOf(adviser.id)).toBe('active');
    for (const p of [elsewhere, lastDayToCome]) {
      expect(await statusOf(p.id)).toBe('active');
      expect(await waiting(exec, p.id, morning(1))).toBeDefined();
    }
  });

  it('tells the Executives of whom it could not close only once its turn has come and gone', async () => {
    settings.signInAfterLeaving = 'close';
    const told = async (p: Person, now: Date) => {
      const event = {
        event: 'hr.employee.left',
        entityId: E,
        eventId: newId(),
        employeeId: p.employeeId,
      };
      const batch = await run<NoticeBatchDto>(workers(), notifyEvent, event, now);
      return batch.notices.map((n) => n.userId);
    };
    // An Executive, whom the night leaves; one marked on their last day, one three days late.
    for (const lastDay of [0, -3]) {
      const p = await staff([{ entityId: E, roleKey: 'executive' }]);
      await leaves(p.employeeId, day(lastDay));
      expect(await told(p, new Date())).toEqual([]);
      expect(await waiting(exec, p.id)).toBeUndefined();
      // Just past midnight in India the night's run has not had its turn yet.
      expect(await told(p, new Date(`${day(0)}T18:45:00Z`))).toEqual([]);
      expect(await waiting(exec, p.id, morning(1))).toBeDefined();
      expect(await told(p, morning(1))).toContain(exec.id);
    }
  });

  it('names each morning whom it closed to the Executives and HR of the company, who may put them back', async () => {
    settings.signInAfterLeaving = 'close';
    const p = await staff();
    await leaves(p.employeeId, day(-1));
    const byHand = await staff();
    await leaves(byHand.employeeId, day(-1));
    await run(exec, suspendUser, { userId: byHand.id });
    await close();
    const named = async (who: Principal, of: Person) =>
      (await asPrincipal(who, (ctx) => listClosedSignIns(ctx))).people.find(
        (c) => c.userId === of.id,
      );
    for (const who of [exec, single, hr]) {
      expect(await named(who, p)).toMatchObject({
        entityId: E,
        employeeId: p.employeeId,
        name: p.name,
        leftOn: day(-1),
      });
      // Closed by an Executive's own hand, it is nobody's news.
      expect(await named(who, byHand)).toBeUndefined();
    }
    expect(await named({ ...hr, entityIds: [OTHER] }, p)).toBeUndefined();
    await expect(named(gm, p)).rejects.toMatchObject({ code: 'forbidden' });

    const told: string[] = [];
    for (let i = 0; i < 20; i += 1) {
      const batch = await run<NoticeBatchDto>(workers(), scanNotices, { entityId: E }, morning(1));
      told.push(
        ...batch.notices
          .filter((n) => n.type === 'left_sign_in_closed' && n.subjectId === p.employeeId)
          .map((n) => n.userId),
      );
      if (batch.notices.length === 0) break;
    }
    expect(told).toEqual(expect.arrayContaining([exec.id, single.id, hr.id]));
    expect(told).not.toContain(gm.id);
    expect(new Set(told).size).toBe(told.length);
    const notice = async (who: Principal) =>
      (await asPrincipal(who, (ctx) => listNotices(ctx, { limit: 50 }))).items.find(
        (n) => n.type === 'left_sign_in_closed' && n.subjectId === p.employeeId,
      );
    expect((await notice(hr))?.person).toEqual({
      userId: p.id,
      name: p.name,
      leftOn: day(-1),
      canSignIn: false,
    });
    // Put back: nobody is named any more. HR does not open the sign-in, and is told so.
    expect((await back(p.employeeId, day(0))).canSignIn).toBe(false);
    expect(await named(exec, p)).toBeUndefined();
    expect((await notice(exec))?.person).toBeNull();
  });

  it('is refused to every person and agent, and for a company outside the run', async () => {
    settings.signInAfterLeaving = 'close';
    for (const who of [
      exec,
      hr,
      gm,
      principalFor('agent:chief', [E], { id: AGENT_PRINCIPAL_IDS['agent:chief'] }),
    ]) {
      await expect(close(E, who)).rejects.toMatchObject({ code: 'forbidden' });
    }
    await expect(close(E, workers([OTHER]))).rejects.toMatchObject({ code: 'forbidden' });
    // Nor may the platform's principal suspend anybody by the Executives' own command.
    const p = await staff();
    await expect(run(workers(), suspendUser, { userId: p.id })).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(await statusOf(p.id)).toBe('active');
  });
});
