import {
  AGENT_PRINCIPAL_IDS,
  newId,
  serializeGrants,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type CloseLeftSignInsDto,
  type EmployeeDto,
  type NoticeBatchDto,
  type Principal,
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
import { createEmployee, deactivateEmployee } from '../../src/commands/hr/employees';
import { notifyEvent, scanNotices } from '../../src/commands/notifications/notify';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { readEmployeeSignIn, listLeftSignIns } from '../../src/queries/hr/leaving';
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

/** Back on the staff list, as no command does yet. */
const takenBack = (employeeId: string) =>
  asMigrator((m) => m`update employees set active = true, left_on = null where id = ${employeeId}`);

const statusOf = async (userId: string) => {
  const [row] = await asMigrator(
    (m) => m<{ status: string }[]>`select status from users where id = ${userId}`,
  );
  return row?.status;
};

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
    const back = await staff();
    for (const p of [closed, back]) {
      await leaves(p.employeeId, day(-3));
      expect(await waiting(exec, p.id)).toBeDefined();
    }
    await asMigrator((m) => m`update users set status = 'suspended' where id = ${closed.id}`);
    await takenBack(back.employeeId);
    expect(await waiting(exec, closed.id)).toBeUndefined();
    expect(await waiting(exec, back.id)).toBeUndefined();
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
  const canSignIn = async (who: Principal, id: string) =>
    (await asPrincipal(who, (ctx) => readEmployeeSignIn(ctx, { id }))).canSignIn;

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
    expect(await canSignIn(hr, noSignIn)).toBe(false);
    // From another company the person is not there to ask about.
    expect(await canSignIn({ ...hr, entityIds: [OTHER] }, p.employeeId)).toBe(false);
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
    const back = await staff();
    const closed = await staff();
    await leaves(back.employeeId, day(1));
    await leaves(closed.employeeId, day(1));
    await takenBack(back.employeeId);
    await run(exec, suspendUser, { userId: closed.id });
    expect(await scan(back.employeeId, morning(1))).toEqual([]);
    expect(await scan(closed.employeeId, morning(1))).toEqual([]);
    // Taken back and gone again on another day: that is news.
    await leaves(back.employeeId, day(3));
    expect(await scan(back.employeeId, morning(3))).toContain(exec.id);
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
      left: { userId: p.id, name: p.name, leftOn: day(-1), canSignIn: true },
    });
    // The same row read by somebody who manages nobody any more names nobody.
    expect(
      (await notice(principalFor('general_manager', [E], { id: single.id })))?.left,
    ).toBeNull();
    await run(exec, suspendUser, { userId: p.id });
    expect((await notice(exec))?.left).toMatchObject({ canSignIn: false });
    // The row itself holds no name.
    const rows = await asMigrator(
      (m) => m`select distinct payload_json from notifications where subject_id = ${p.employeeId}`,
    );
    expect(rows).toEqual([{ payload_json: {} }]);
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
    // Closed, so no role is given until the sign-in is opened again.
    await expect(
      run(exec, setUserRoles, {
        userId: left.id,
        entityRoles: [{ entityId: E, roleKey: 'accounts' }],
      }),
    ).rejects.toMatchObject({ code: 'conflict', details: { reason: 'user_offboarded' } });
    expect((await run<UserDto>(exec, reactivateUser, { userId: left.id })).status).toBe('active');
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
    const back = await run<UserDto>(exec, reactivateUser, { userId: p.id });
    expect(back.entityRoles).toEqual([{ entityId: E, roleKey: 'store_manager', teamId: null }]);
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
    expect(await close()).toEqual({ closedUserIds: [], keptUserIds: [] });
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
      after_json: { status: 'offboarded', revokedSessions: 1, leftOn: day(-1) },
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
    const rollback = new Error('rollback');
    let answer: CloseLeftSignInsDto | undefined;
    let named: string[] = [];
    // In a transaction that is rolled back, so the shared database keeps its Executives. Somebody
    // of three companies stays active, and a plain count of Executives would let the last one go.
    await expect(
      asMigrator((m) =>
        m.begin(async (tx) => {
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
          const as = async (who: Principal) => {
            await tx`select set_config('app.user_id', ${who.id}, true),
                            set_config('app.entity_ids', ${`{${who.entityIds.join(',')}}`}, true),
                            set_config('app.permissions', ${serializeGrants(who.permissions)}, true)`;
          };
          await as(workers());
          const rows = await tx<{ user_id: string; closed: boolean }[]>`
            select user_id, closed from app.close_left_sign_ins(${E}::smallint, 1000)`;
          answer = {
            closedUserIds: rows.filter((r) => r.closed).map((r) => r.user_id),
            keptUserIds: rows.filter((r) => !r.closed).map((r) => r.user_id),
          };
          const told = await tx<{ recipient_id: string }[]>`
            select n.recipient_id from app.notice_left_sign_ins(${E}::smallint, ${day(-1)}::date,
                                                                null, 1000) n
              join employees e on e.id = n.employee_id where e.user_id = ${last.id}`;
          named = told.map((r) => r.recipient_id);
          throw rollback;
        }),
      ),
    ).rejects.toBe(rollback);
    expect(answer?.keptUserIds).toEqual([last.id]);
    expect(answer?.closedUserIds).not.toContain(last.id);
    expect(named).toEqual([single.id]);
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

  it('leaves whoever another company has, or whose other company says nothing, and has the Executives told', async () => {
    settings.signInAfterLeaving = 'close';
    const both = [
      { entityId: E, roleKey: 'store_manager' as const },
      { entityId: OTHER, roleKey: 'store_manager' as const },
    ];
    const elsewhere = await staff(both);
    await onStaff(elsewhere.id, elsewhere.name, OTHER);
    const unrecorded = await staff(both);
    const lastDayToCome = await staff(both);
    await leaves(await onStaff(lastDayToCome.id, lastDayToCome.name, OTHER), day(0));
    const gone = await staff(both);
    await leaves(await onStaff(gone.id, gone.name, OTHER), day(-3));
    const people = [elsewhere, unrecorded, lastDayToCome, gone];
    for (const p of people) await leaves(p.employeeId, day(-1));
    const out = await close();
    expect(people.map((p) => out.closedUserIds.includes(p.id))).toEqual([
      false,
      false,
      false,
      true,
    ]);
    for (const p of [elsewhere, unrecorded, lastDayToCome]) {
      expect(await statusOf(p.id)).toBe('active');
      expect(await waiting(exec, p.id)).toBeDefined();
    }
    // Told the day after, not on the day itself, when the platform still had its own turn.
    const told = async (p: Person) => {
      const batch = await run<NoticeBatchDto>(workers(), notifyEvent, {
        event: 'hr.employee.left',
        entityId: E,
        eventId: newId(),
        employeeId: p.employeeId,
      });
      return batch.notices.map((n) => n.userId);
    };
    expect(await told(unrecorded)).toContain(exec.id);
    const today = await staff();
    await leaves(today.employeeId, day(0));
    expect(await told(today)).toEqual([]);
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
