import {
  AGENT_PRINCIPAL_IDS,
  AsReadChange,
  EmployeeFormFacts,
  type DomainError,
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
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestExecutive,
  createTestMobileDevice,
  createTestTeam,
  createTestUser,
  inLetters,
  principalFor,
  testPhone,
  testTag,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { resolvePrincipalFromGrants } from '../../src/auth/resolve-principal';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { inviteUser } from '../../src/commands/admin/invite-user';
import { setUserRoles } from '../../src/commands/admin/set-user-roles';
import { archiveTeam } from '../../src/commands/admin/teams';
import { reactivateUser, suspendUser } from '../../src/commands/admin/user-status';
import { createLead } from '../../src/commands/crm/create-lead';
import { closeLeftSignIns } from '../../src/commands/hr/close-left-sign-ins';
import {
  cancelLeaving,
  createEmployee,
  deactivateEmployee,
  reinstateEmployee,
  updateEmployee,
} from '../../src/commands/hr/employees';
import { notifyEvent, scanNotices } from '../../src/commands/notifications/notify';
import { ownEmployee } from '../../src/hr/own-employee';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { listEmployees } from '../../src/queries/hr/hr';
import {
  listLeftSignIns,
  listNightClosed,
  readEmployeeLeaving,
  readPersonStanding,
} from '../../src/queries/hr/leaving';
import { countUsers, listUsers, readUser } from '../../src/queries/admin/list-users';
import { listNotices } from '../../src/queries/notifications/notices';
import { WORKSHOP_DEFAULTS } from '../../src/workshop-defaults';
import { heldCommand, meets, waitUntilOneWaitsOn } from '../held-command';

// What happens to somebody's sign-in when they leave (docs/03-roadmap-appendix/phase5.md §6.4). The
// suites never clean staff records, so every check reads the people it made itself.

afterAll(closeDb);

const settings = WORKSHOP_DEFAULTS.hr as { signInAfterLeaving: 'tell' | 'close' };
const before = settings.signInAfterLeaving;
afterEach(() => {
  settings.signInAfterLeaving = before;
});
/** For a test of the other setting: the platform closes nothing, and the Executives are told. */
const tellOnly = () => {
  settings.signInAfterLeaving = 'tell';
};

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

/** Back on the staff list: a last day not over is taken back, a past one put right from the day after. */
const takenBack = async (employeeId: string, who: Principal = hr) => {
  const [row] = await asMigrator(
    (m) => m<{ back: string }[]>`
      select (left_on + 1)::text as back from employees where id = ${employeeId}`,
  );
  if (row !== undefined && row.back > day(0)) {
    return run<EmployeeDto>(who, cancelLeaving, { id: employeeId });
  }
  return run<EmployeeDto>(who, reinstateEmployee, {
    id: employeeId,
    backFrom: row?.back,
    reason: 'marked by mistake',
  });
};

/** The staff record as HR's form showed it, which the press sends back. */
const formOf = async (employeeId: string) => {
  const [row] = await asMigrator(
    (m) => m<{ facts: unknown }[]>`
      select json_build_object('userId', user_id, 'name', name, 'phone', phone, 'office', office,
               'managerId', manager_id, 'shiftId', shift_id, 'joinedOn', joined_on) as facts
        from employees where id = ${employeeId}`,
  );
  return EmployeeFormFacts.parse(row?.facts);
};

/** The staff record as HR's form sends it, with another sign-in or none. */
const linked = async (employeeId: string, userId: string | null, who: Principal = hr) => {
  const seen = await formOf(employeeId);
  return run<EmployeeDto>(who, updateEmployee, {
    id: employeeId,
    seen,
    userId,
    name: seen.name,
    phone: null,
    managerId: null,
    shiftId: null,
    office: null,
    joinedOn: '2024-04-01',
  });
};

/** Taken off the record so many days ago. */
const unlinkedDaysAgo = (employeeId: string, days: number) =>
  asMigrator(
    (m) => m`update employees set former_user_on = ${day(-days)} where id = ${employeeId}`,
  );

const inCompany = (...entityIds: number[]): { entityId: number; roleKey: 'store_manager' }[] =>
  entityIds.map((entityId) => ({ entityId, roleKey: 'store_manager' as const }));

const statusOf = async (userId: string) => {
  const [row] = await asMigrator(
    (m) => m<{ status: string }[]>`select status from users where id = ${userId}`,
  );
  return row?.status;
};

/** Whom the Executives are asked about, on the morning after today's leavings were written down. */
const waiting = async (who: Principal, userId: string, now = morning(1)) =>
  (await asPrincipal(who, (ctx) => listLeftSignIns(ctx, now))).people.find(
    (p) => p.userId === userId,
  );

beforeAll(async () => {
  // People earlier runs on this database left open: the list holds only its first page.
  await asMigrator(
    (m) => m`update users set status = 'offboarded'
              where id in (select user_id from app.left_staff(
                ${day(1)}::date, array['active', 'invited'], null))`,
  );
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
  it('names a person from their last day in India until their sign-in is closed, and again once it is opened, where nobody but an Executive closes it', async () => {
    tellOnly();
    const p = await staff();
    expect(await waiting(exec, p.id)).toBeUndefined();
    await leaves(p.employeeId, day(1));
    expect(await waiting(exec, p.id, new Date())).toBeUndefined();
    // Midnight in India is 18:30 UTC.
    const midnight = new Date(`${day(0)}T18:30:00Z`);
    expect(await waiting(exec, p.id, new Date(midnight.getTime() - 1000))).toBeUndefined();
    const named = {
      userId: p.id,
      name: p.name,
      companies: [
        { entityId: E, roleKey: 'store_manager', employeeId: p.employeeId, leftOn: day(1) },
      ],
      onStaffElsewhere: false,
      takenOff: false,
      canChangeAccess: true,
    };
    expect(await waiting(exec, p.id, midnight)).toEqual(named);
    expect(await waiting(single, p.id, morning(9))).toEqual(named);

    await run(exec, suspendUser, { userId: p.id });
    expect(await waiting(exec, p.id, morning(9))).toBeUndefined();
    await run(exec, reactivateUser, { userId: p.id });
    expect(await waiting(exec, p.id, morning(9))).toEqual(named);
  });

  it('names an Executive, whom no night closes, from their last day on, as soon as it is written down', async () => {
    const roles = [{ entityId: E, roleKey: 'executive' as const }];
    const p = await staff(roles);
    await leaves(p.employeeId, day(1));
    // Midnight in India at the start of the last day.
    const midnight = new Date(`${day(0)}T18:30:00Z`);
    for (const early of [new Date(), new Date(midnight.getTime() - 1000)]) {
      expect(await waiting(exec, p.id, early)).toBeUndefined();
    }
    const named = {
      companies: [{ entityId: E, roleKey: 'executive', employeeId: p.employeeId, leftOn: day(1) }],
      onStaffElsewhere: false,
      canChangeAccess: true,
    };
    expect(await waiting(exec, p.id, midnight)).toMatchObject(named);
    await run(exec, suspendUser, { userId: p.id });
    expect(await waiting(exec, p.id, midnight)).toBeUndefined();
    await run(exec, reactivateUser, { userId: p.id });
    expect(await waiting(exec, p.id, midnight)).toMatchObject(named);
    // Sent away today, for a day gone by.
    const late = await staff(roles);
    await leaves(late.employeeId, day(-1));
    expect(await waiting(exec, late.id, new Date())).toBeDefined();
  });

  it('names at once whoever another company still has at work, and whose sign-in was taken off the record', async () => {
    const elsewhere = await staff(inCompany(E, OTHER));
    const second = await onStaff(elsewhere.id, elsewhere.name, OTHER);
    const takenOff = await staff();
    await linked(takenOff.employeeId, null);
    for (const p of [elsewhere, takenOff]) await leaves(p.employeeId, day(-1));
    expect(await waiting(exec, elsewhere.id, new Date())).toMatchObject({ onStaffElsewhere: true });
    expect(await waiting(exec, takenOff.id, new Date())).toMatchObject({ takenOff: true });
    // On their last day at the other company they are the coming night's.
    await leaves(second, day(1));
    expect(await waiting(exec, elsewhere.id, new Date())).toBeDefined();
    expect(await waiting(exec, elsewhere.id, morning(1))).toBeUndefined();
    expect(await waiting(exec, elsewhere.id, morning(2))).toMatchObject({
      onStaffElsewhere: false,
    });
  });

  it('leaves out whoever a night still has its turn at, and names them the morning after one that did not come', async () => {
    const p = await staff();
    await leaves(p.employeeId, day(1));
    // Midnight in India at the end of the last day.
    const midnight = new Date(`${day(1)}T18:30:00Z`);
    for (const early of [new Date(), morning(1), new Date(midnight.getTime() - 1000)]) {
      expect(await waiting(exec, p.id, early)).toBeUndefined();
    }
    expect(await waiting(exec, p.id, midnight)).toBeDefined();
    // Written down today for a day gone by: the coming night has its turn first.
    const late = await staff();
    await leaves(late.employeeId, day(-3));
    expect(await waiting(exec, late.id, new Date())).toBeUndefined();
    expect(await waiting(exec, late.id, morning(1))).toBeDefined();
  });

  it('leaves out whoever became the night’s since its last run, and names them again if the next does not come', async () => {
    // Left long ago, as every night so far has known.
    const longGone = async (roles?: Parameters<typeof staff>[0]) => {
      const p = await staff(roles);
      await leaves(p.employeeId, day(-9));
      await asMigrator(async (m) => {
        // Every change of a staff record is stamped; this one is of nine days ago.
        await m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`update employees set updated_at = now() - interval '9 days'
                    where id = ${p.employeeId}`;
        });
      });
      return p;
    };
    const now = new Date();
    const failed = await longGone();
    expect(await waiting(exec, failed.id, now)).toBeDefined();
    // Roles saved again that never were an Executive's change nothing of it.
    await run(exec, setUserRoles, { userId: failed.id, entityRoles: inCompany(E) });
    expect(await waiting(exec, failed.id, now)).toBeDefined();

    const opened = await longGone();
    await run(exec, suspendUser, { userId: opened.id });
    await run(exec, reactivateUser, { userId: opened.id });
    const demoted = await longGone([{ entityId: E, roleKey: 'executive' }]);
    expect(await waiting(exec, demoted.id, now)).toBeDefined();
    await run(exec, setUserRoles, { userId: demoted.id, entityRoles: inCompany(E) });
    const unlinked = await longGone(inCompany(E, OTHER));
    const second = await onStaff(unlinked.id, unlinked.name, OTHER);
    expect(await waiting(exec, unlinked.id, now)).toMatchObject({ onStaffElsewhere: true });
    await linked(second, null);
    for (const p of [opened, demoted, unlinked]) {
      expect(await waiting(exec, p.id, now)).toBeUndefined();
      expect(await waiting(exec, p.id, morning(1))).toBeDefined();
    }
    // Made an Executive, they are nobody's but another Executive's.
    await run(exec, setUserRoles, {
      userId: opened.id,
      entityRoles: [{ entityId: E, roleKey: 'executive' }],
    });
    expect(await waiting(exec, opened.id, now)).toBeDefined();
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
      { entityId: OTHER, roleKey: 'store_manager', employeeId: second, leftOn: day(-2) },
      { entityId: E, roleKey: 'store_manager', employeeId: p.employeeId, leftOn: day(-1) },
    ]);
    expect((await waiting(single, p.id))?.companies).toHaveLength(1);
  });

  it('names somebody on no staff list any more wherever a role remains, though none does in the company they left', async () => {
    const third = 2;
    const p = await staff(inCompany(E, OTHER, third));
    await leaves(p.employeeId, day(-1));
    // Their role in the company they left goes first: the other two still open.
    await run(exec, setUserRoles, { userId: p.id, entityRoles: inCompany(OTHER, third) });
    expect(await waiting(exec, p.id)).toMatchObject({
      companies: [
        { entityId: third, employeeId: null, leftOn: null },
        { entityId: OTHER, employeeId: null, leftOn: null },
      ],
      onStaffElsewhere: false,
      canChangeAccess: true,
    });
    // An Executive of a company that has no staff record of theirs reads of its own role, no day.
    const elsewhere = await createTestExecutive([OTHER]);
    expect(await waiting(elsewhere, p.id)).toMatchObject({
      companies: [{ entityId: OTHER, leftOn: null }],
      canChangeAccess: false,
    });
    expect(await waiting(single, p.id)).toBeUndefined();
    await run(exec, suspendUser, { userId: p.id });
    expect(await statusOf(p.id)).toBe('offboarded');
    expect(await waiting(exec, p.id)).toBeUndefined();
  });

  it('never names somebody who was on no staff list, whatever roles they hold', async () => {
    const adviser = await createTestUser(inCompany(E, OTHER));
    expect(await waiting(exec, adviser.id, morning(9))).toBeUndefined();
  });

  it('counts a staff list of a company put away for nobody', async () => {
    const p = await staff(inCompany(E, OTHER));
    await onStaff(p.id, p.name, OTHER);
    await leaves(p.employeeId, day(-1));
    const undo = new Error('rolled back');
    // In a transaction that is rolled back: the suites share the companies.
    await expect(
      asMigrator((m) =>
        m.begin(async (tx) => {
          const elsewhere = async () => {
            const [row] = await tx<{ elsewhere: boolean }[]>`
              select on_staff_elsewhere as elsewhere
                from app.left_staff(${day(0)}::date, array['active'], ${p.id}::uuid)
               where entity_id = ${E}`;
            return row?.elsewhere;
          };
          expect(await elsewhere()).toBe(true);
          await tx`update entities set archived_at = now() where id = ${OTHER}`;
          expect(await elsewhere()).toBe(false);
          await tx`select set_config('app.user_id', ${exec.id}, true),
                          set_config('app.entity_ids', ${`{${exec.entityIds.join(',')}}`}, true),
                          set_config('app.permissions', ${serializeGrants(exec.permissions)}, true)`;
          const [left] = await tx<{ left: boolean }[]>`
            select app.person_has_left(${p.id}::uuid, ${day(0)}::date) as left`;
          expect(left?.left).toBe(true);
          throw undo;
        }),
      ),
    ).rejects.toBe(undo);
  });

  it('names somebody whose sign-in was taken off a record that ended within 30 days, as such', async () => {
    const soon = await staff();
    const late = await staff();
    const moved = await staff();
    for (const p of [soon, late, moved]) await linked(p.employeeId, null);
    await unlinkedDaysAgo(soon.employeeId, 31);
    await unlinkedDaysAgo(late.employeeId, 32);
    expect(await waiting(exec, soon.id)).toBeUndefined();
    for (const p of [soon, late, moved]) await leaves(p.employeeId, day(-1));
    expect(await waiting(exec, soon.id)).toMatchObject({
      companies: [{ entityId: E, employeeId: soon.employeeId, leftOn: day(-1) }],
      takenOff: true,
    });
    expect(await waiting(exec, late.id)).toBeUndefined();
    // On a staff record of their own again, they are no longer taken for the one who left.
    expect(await waiting(exec, moved.id)).toBeDefined();
    await onStaff(moved.id, moved.name, E);
    expect(await waiting(exec, moved.id)).toBeUndefined();
  });

  it('forgets whose sign-in was taken off once it is linked again', async () => {
    const p = await staff();
    await linked(p.employeeId, null);
    await linked(p.employeeId, p.id);
    const other = await createTestUser(inCompany(E));
    await linked(p.employeeId, other.id);
    await linked(p.employeeId, p.id);
    await leaves(p.employeeId, day(-1));
    expect(await waiting(exec, p.id)).toMatchObject({ takenOff: false });
    expect(await waiting(exec, other.id)).toMatchObject({ takenOff: true });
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
  const ask = (who: Principal, id: string) =>
    asPrincipal(who, (ctx) => readEmployeeLeaving(ctx, { id }));

  it("says how the person's sign-in stands, and that a record has none linked", async () => {
    const p = await staff();
    const invited = await staff(undefined, { status: 'invited', password: false });
    const closed = await staff(undefined, { status: 'suspended' });
    expect(await ask(hr, p.employeeId)).toEqual({ signIn: 'open', someoneTold: true });
    expect(await ask(hr, invited.employeeId)).toMatchObject({ signIn: 'open' });
    expect(await ask(hr, closed.employeeId)).toMatchObject({ signIn: 'closed' });
    // The link taken off: HR is told so, not that the person cannot sign in.
    await linked(p.employeeId, null);
    expect(await ask(hr, p.employeeId)).toMatchObject({ signIn: 'none' });
    // From another company the person is not there to ask about.
    await expect(ask({ ...hr, entityIds: [OTHER] }, invited.employeeId)).rejects.toMatchObject({
      details: { reason: 'employee_missing' },
    });
  });

  it('says so when nobody would hear of it: they are the only Executive where they work', async () => {
    const p = await staff([{ entityId: E, roleKey: 'executive' }]);
    expect(await ask(hr, p.employeeId)).toEqual({ signIn: 'open', someoneTold: true });
    const undo = new Error('rolled back');
    await expect(
      asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`update users set status = 'suspended' where id <> ${p.id} and id in (
                     select r.user_id from user_entity_roles r join roles o on o.id = r.role_id
                      where o.key = 'executive' and r.entity_id = ${E})`;
          await tx`select set_config('app.user_id', ${hr.id}, true),
                          set_config('app.entity_ids', ${`{${hr.entityIds.join(',')}}`}, true),
                          set_config('app.permissions', ${serializeGrants(hr.permissions)}, true)`;
          const [row] = await tx`select * from app.employee_leaving(${p.employeeId}::uuid)`;
          expect(row).toEqual({ sign_in: 'open', someone_told: false });
          throw undo;
        }),
      ),
    ).rejects.toBe(undo);
  });

  it('is refused to a General Manager and to an agent', async () => {
    const p = await staff();
    for (const who of [
      gm,
      principalFor('agent:chief', [E], { id: AGENT_PRINCIPAL_IDS['agent:chief'] }),
    ]) {
      await expect(ask(who, p.employeeId)).rejects.toMatchObject({ code: 'forbidden' });
    }
  });
});

describe('the notice to the Executives (left_can_sign_in)', () => {
  /** The event's own notice, asked for again once the night has had its turn at the person. */
  const tell = async (employeeId: string, now = morning(1)) => {
    const batch = await run<NoticeBatchDto>(
      workers(),
      notifyEvent,
      { event: 'hr.employee.left', entityId: E, eventId: newId(), employeeId },
      now,
    );
    return batch.notices.map((n) => n.userId);
  };
  /** Everybody the scan told of the person; it hands on what does not fit one batch. */
  const scan = async (userId: string, now: Date, entityId = E) => {
    const told: string[] = [];
    for (let i = 0; i < 20; i += 1) {
      const batch = await run<NoticeBatchDto>(workers([entityId]), scanNotices, { entityId }, now);
      told.push(...batch.notices.filter((n) => n.subjectId === userId).map((n) => n.userId));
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

  it('reaches every Executive of the company at once when the last day has passed, and nobody twice, where nobody but they close it', async () => {
    tellOnly();
    const p = await staff();
    await leaves(p.employeeId, day(-4));
    const elsewhere = await createTestExecutive([OTHER]);
    const told = await tell(p.employeeId, new Date());
    expect(told).toEqual(expect.arrayContaining([exec.id, single.id]));
    for (const other of [p.id, hr.id, gm.id, elsewhere.id]) expect(told).not.toContain(other);
    expect(new Set(told).size).toBe(told.length);
    // The delivery repeated, and the scan after it.
    expect(await tell(p.employeeId, new Date())).toEqual([]);
    expect(await scan(p.id, morning(0))).toEqual([]);
  });

  it('asks the others for an Executive who left on the last day, or at once for one gone by, once, and never the person', async () => {
    const roles = [{ entityId: E, roleKey: 'executive' as const }];
    const p = await staff(roles);
    await leaves(p.employeeId, day(2));
    // On the day it is written down, the day before the last, and at one in the night to it.
    expect(await tell(p.employeeId, new Date())).toEqual([]);
    expect(await scan(p.id, morning(1))).toEqual([]);
    expect(await scan(p.id, new Date(`${day(1)}T19:30:00Z`))).toEqual([]);
    const asksOnce = (told: string[], who: Person) => {
      expect(told).toEqual(expect.arrayContaining([exec.id, single.id]));
      for (const other of [who.id, hr.id, gm.id]) expect(told).not.toContain(other);
      expect(new Set(told).size).toBe(told.length);
    };
    asksOnce(await scan(p.id, morning(2)), p);
    for (const later of [morning(2), morning(3), morning(9)]) {
      expect(await scan(p.id, later)).toEqual([]);
    }
    expect(await tell(p.employeeId, morning(4))).toEqual([]);

    // Sent away today with yesterday as the last day: by the event, or by the scan where it is late.
    const byEvent = await staff(roles);
    const byScan = await staff(roles);
    for (const x of [byEvent, byScan]) await leaves(x.employeeId, day(-1));
    asksOnce(await tell(byEvent.employeeId, new Date()), byEvent);
    asksOnce(await scan(byScan.id, morning(0)), byScan);
    for (const x of [byEvent, byScan]) expect(await scan(x.id, morning(1))).toEqual([]);
  });

  it('tells nobody of whoever the coming night closes, and everybody once where it did not come', async () => {
    const p = await staff();
    await leaves(p.employeeId, day(-1));
    expect(await tell(p.employeeId, new Date())).toEqual([]);
    expect(await scan(p.id, morning(0))).toEqual([]);
    expect(await scan(p.id, morning(1))).toEqual(expect.arrayContaining([exec.id, single.id]));
    expect(await scan(p.id, morning(2))).toEqual([]);
  });

  it('tells nobody of somebody let in again whom the night closes again', async () => {
    const p = await staff();
    await leaves(p.employeeId, day(-1));
    await run(workers(), closeLeftSignIns, { entityId: E });
    await run(exec, reactivateUser, { userId: p.id });
    expect(await scan(p.id, morning(0))).toEqual([]);
    // Home names them once, as closed by the night and open again until tonight.
    const lists = async (now: Date) => ({
      asked: (await waiting(exec, p.id, now)) !== undefined,
      closed: (await asPrincipal(exec, (ctx) => listNightClosed(ctx, now))).some(
        (x) => x.userId === p.id,
      ),
    });
    expect(await lists(new Date())).toEqual({ asked: false, closed: true });
    // Where the next night did not come they are asked about, and still named once.
    expect(await lists(morning(1))).toEqual({ asked: true, closed: false });
    expect(await scan(p.id, morning(1))).toEqual(expect.arrayContaining([exec.id, single.id]));
    // HR, who is asked about nobody, reads them all the while.
    const byHr = await asPrincipal(hr, (ctx) => listNightClosed(ctx, morning(1)));
    expect(byHr.filter((x) => x.userId === p.id)).toHaveLength(1);
  });

  it('tells nobody twice when somebody told of becomes the night’s, and tells when the night’s becomes an Executive', async () => {
    const executive = [{ entityId: E, roleKey: 'executive' as const }];
    const demoted = await staff(executive);
    const promoted = await staff();
    for (const p of [demoted, promoted]) await leaves(p.employeeId, day(-1));
    expect(await scan(demoted.id, morning(0))).toContain(exec.id);
    expect(await scan(promoted.id, morning(0))).toEqual([]);
    await run(exec, setUserRoles, { userId: demoted.id, entityRoles: inCompany(E) });
    await run(exec, setUserRoles, { userId: promoted.id, entityRoles: executive });
    // A scan tells of everybody at once, and answers here of one: the first is the second person's.
    const told = await scan(promoted.id, morning(0));
    expect(told).toEqual(expect.arrayContaining([exec.id, single.id]));
    expect(told).not.toContain(promoted.id);
    // The first is the coming night's: named no more, and whoever was told is not told again even if
    // it does not come. The new Executive alone had not been told.
    expect(await waiting(exec, demoted.id, new Date())).toBeUndefined();
    expect(await scan(demoted.id, morning(0))).toEqual([]);
    expect(await scan(demoted.id, morning(1))).toEqual([promoted.id]);
    expect(await waiting(exec, demoted.id, morning(1))).toBeDefined();
    expect(await scan(promoted.id, morning(1))).toEqual([]);
  });

  it('never tells the person who left, an Executive themselves', async () => {
    const p = await staff([{ entityId: E, roleKey: 'executive' }]);
    await leaves(p.employeeId, day(0));
    const told = await tell(p.employeeId);
    expect(told).toContain(exec.id);
    expect(told).not.toContain(p.id);
    const own = principalFor('executive', [E], { id: p.id });
    const page = await asPrincipal(own, (ctx) => listNotices(ctx, { limit: 50 }));
    expect(page.items.filter((n) => n.subjectId === p.id)).toEqual([]);
  });

  it('asks nobody where the person who left is the only Executive, and names them to the next one', async () => {
    const p = await staff([{ entityId: E, roleKey: 'executive' }]);
    await leaves(p.employeeId, day(-1));
    const undo = new Error('rolled back');
    let told: { recipient_id: string }[] | undefined;
    await expect(
      asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`update users set status = 'suspended' where id <> ${p.id} and id in (
                     select r.user_id from user_entity_roles r join roles o on o.id = r.role_id
                      where o.key = 'executive' and r.entity_id = ${E})`;
          const who = workers();
          await tx`select set_config('app.user_id', ${who.id}, true),
                          set_config('app.entity_ids', ${`{${E}}`}, true),
                          set_config('app.permissions', ${serializeGrants(who.permissions)}, true)`;
          told = await tx<
            { recipient_id: string }[]
          >`select recipient_id from app.notice_left_sign_ins(
                            ${E}::smallint, ${day(0)}::date, now(), null, 1000)
                           where user_id = ${p.id}`;
          throw undo;
        }),
      ),
    ).rejects.toBe(undo);
    expect(told).toHaveLength(0);
    expect(await tell(p.employeeId, new Date())).toContain(exec.id);
  });

  it('waits for a last day still to come: the scan tells it that morning, once, or days later when it did not run, where nobody but they close it', async () => {
    tellOnly();
    const p = await staff();
    const late = await staff();
    await leaves(p.employeeId, day(2));
    await leaves(late.employeeId, day(2));
    expect(await tell(p.employeeId, new Date())).toEqual([]);
    expect(await scan(p.id, morning(1))).toEqual([]);
    // One in the morning in India on the day: it has come, and nobody is woken for it.
    expect(await scan(p.id, new Date(`${day(1)}T19:30:00Z`))).toEqual([]);
    const told = await scan(p.id, morning(2));
    expect(told).toEqual(expect.arrayContaining([exec.id, single.id]));
    expect(await scan(p.id, morning(2))).toEqual([]);
    // No run for two days: whoever was not told yet is told then.
    await asMigrator((m) => m`delete from notifications where subject_id = ${late.id}`);
    expect(await scan(late.id, morning(4))).toContain(exec.id);
  });

  it('tells nobody of a person taken back before the day, or whose sign-in is closed already', async () => {
    const back = await staff();
    const closed = await staff();
    await leaves(back.employeeId, day(1));
    await leaves(closed.employeeId, day(1));
    await takenBack(back.employeeId);
    await run(exec, suspendUser, { userId: closed.id });
    expect(await scan(back.id, morning(2))).toEqual([]);
    expect(await scan(closed.id, morning(2))).toEqual([]);
    // Taken back and gone again on another day: that is news.
    await leaves(back.employeeId, day(3));
    expect(await scan(back.id, morning(4))).toContain(exec.id);
  });

  it('reaches the Executives of another company where a role remains, by its own scan, once', async () => {
    const p = await staff(inCompany(E, OTHER));
    const elsewhere = await createTestExecutive([OTHER]);
    await leaves(p.employeeId, day(-1));
    await run(exec, setUserRoles, { userId: p.id, entityRoles: inCompany(OTHER) });
    // No role is left in the company the event is of.
    expect(await tell(p.employeeId)).toEqual([]);
    const told = await scan(p.id, morning(1), OTHER);
    expect(told).toEqual(expect.arrayContaining([exec.id, elsewhere.id]));
    expect(told).not.toContain(single.id);
    expect(await scan(p.id, morning(1), OTHER)).toEqual([]);
    const page = await asPrincipal(elsewhere, (ctx) => listNotices(ctx, { limit: 50 }));
    expect(page.items.find((n) => n.subjectId === p.id)?.left).toEqual({
      userId: p.id,
      name: p.name,
      leftOn: null,
      takenOff: false,
      canSignIn: true,
    });
  });

  it('tells of a sign-in taken off a record that then ended as of a leaving', async () => {
    const p = await staff();
    await linked(p.employeeId, null);
    await leaves(p.employeeId, day(-1));
    expect(await tell(p.employeeId)).toEqual(expect.arrayContaining([exec.id, single.id]));
  });

  it('names the person to whoever manages people, and says so no longer once the sign-in is closed', async () => {
    const p = await staff();
    await leaves(p.employeeId, day(-1));
    await tell(p.employeeId);
    const notice = async (who: Principal) =>
      (await asPrincipal(who, (ctx) => listNotices(ctx, { limit: 50 }))).items.find(
        (n) => n.subjectId === p.id,
      );
    expect(await notice(exec)).toMatchObject({
      type: 'left_can_sign_in',
      subjectType: 'user',
      left: { userId: p.id, name: p.name, leftOn: day(-1), takenOff: false, canSignIn: true },
    });
    // The same row read by somebody who manages nobody any more names nobody.
    expect(
      (await notice(principalFor('general_manager', [E], { id: single.id })))?.left,
    ).toBeNull();
    await run(exec, suspendUser, { userId: p.id });
    expect((await notice(exec))?.left).toMatchObject({ canSignIn: false });
    // The row itself holds no name.
    const rows = await asMigrator(
      (m) => m`select distinct payload_json from notifications where subject_id = ${p.id}`,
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
    // Their role changes while the sign-in is closed, so they come back in the new one alone.
    const changed = await run<UserDto>(exec, setUserRoles, {
      userId: left.id,
      entityRoles: [{ entityId: E, roleKey: 'accounts' }],
    });
    expect(changed).toMatchObject({ status: 'offboarded', entityRoles: [{ roleKey: 'accounts' }] });
    expect((await run<UserDto>(exec, reactivateUser, { userId: left.id })).status).toBe('active');
  });

  it('says Left only while no staff list has them back', async () => {
    const p = await staff();
    await leaves(p.employeeId, day(-1));
    const suspended = await run<UserDto>(exec, suspendUser, { userId: p.id });
    expect(suspended).toMatchObject({ status: 'offboarded', left: true });
    const listed = async (who: Principal) =>
      (await asPrincipal(who, (ctx) => listUsers(ctx, { userId: p.id }))).items[0];
    expect(await listed(exec)).toMatchObject({ status: 'offboarded', left: true });
    await takenBack(p.employeeId);
    expect(await listed(exec)).toMatchObject({ status: 'offboarded', left: false });
    expect(await listed(single)).toMatchObject({ status: 'offboarded', left: false });
    expect(await run<UserDto>(exec, reactivateUser, { userId: p.id })).toMatchObject({
      status: 'active',
      left: false,
    });
  });

  describe('suspended from the list of who left', () => {
    /** What the Executive's list shows of the person, as its *Suspend* sends it. */
    const shown = async (p: Person) => {
      const row = await waiting(exec, p.id);
      return { onStaffElsewhere: row?.onStaffElsewhere };
    };

    it('is refused once the person is back on a staff list, and says so; a second press is of that', async () => {
      const p = await staff();
      await leaves(p.employeeId, day(-1));
      const seen = await shown(p);
      expect(seen).toEqual({ onStaffElsewhere: false });
      await takenBack(p.employeeId);
      const refused = await run(exec, suspendUser, { userId: p.id, seen }).then(
        () => undefined,
        (e: unknown) => e as DomainError,
      );
      expect(refused).toMatchObject({
        code: 'conflict',
        details: {
          reason: 'changed_since_read',
          asRead: {
            changed: ['onStaffElsewhere'],
            by: null,
            at: null,
            now: { onStaffElsewhere: true },
          },
        },
      });
      expect(await statusOf(p.id)).toBe('active');
      const asRead = AsReadChange.parse(refused?.details?.asRead);
      expect(
        await run<UserDto>(exec, suspendUser, { userId: p.id, seen: asRead.now }),
      ).toMatchObject({ status: 'suspended' });
    });

    it('is refused when they are being put back as it is pressed, and passes while nobody has them', async () => {
      const p = await staff();
      const other = await staff();
      for (const x of [p, other]) await leaves(x.employeeId, day(-1));
      const seen = await shown(p);
      const held = await heldCommand(hr, reinstateEmployee, {
        id: p.employeeId,
        backFrom: day(0),
        reason: 'marked by mistake',
      });
      const met = await meets(held, () => run(exec, suspendUser, { userId: p.id, seen }));
      expect(met).toMatchObject({ waited: true, refused: 'changed_since_read' });
      expect(await statusOf(p.id)).toBe('active');
      expect(
        await run<UserDto>(exec, suspendUser, { userId: other.id, seen: await shown(other) }),
      ).toMatchObject({ status: 'offboarded' });
    });
  });

  it('says in the trail that the person left, never the day, which HR reads in its own row', async () => {
    const p = await staff();
    await leaves(p.employeeId, day(-1));
    await run(exec, suspendUser, { userId: p.id });
    const rows = await asMigrator(
      (m) => m`select entity_id, after_json from audit_logs
                where aggregate_id = ${p.id} and command = 'admin.user.suspend' and outcome = 'ok'`,
    );
    expect(rows).toEqual([
      {
        entity_id: null,
        after_json: { status: 'offboarded', revokedSessions: 0, personLeft: true },
      },
    ]);
  });

  it('ends a sign-in left open behind the suspension before it opens the person again', async () => {
    const p = await staff();
    await run(exec, suspendUser, { userId: p.id });
    // A website sign-in that was under way while the suspension was saved.
    const session = newId();
    await asMigrator(
      (m) => m`insert into sessions (id, user_id, token, expires_at)
               values (${session}, ${p.id}, ${`leaving-${session}`}, now() + interval '1 day')`,
    );
    const phone = await createTestMobileDevice(p.id);
    await run(exec, reactivateUser, { userId: p.id });
    const ended = await asMigrator(
      (m) => m`select s.revoked_at is not null as session, d.revoked_at is not null as phone
                 from sessions s, mobile_devices d where s.id = ${session} and d.id = ${phone}`,
    );
    expect(ended).toEqual([{ session: true, phone: true }]);
    expect(await statusOf(p.id)).toBe('active');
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
    // People reads each so too: Invited, and not among the people who work.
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

// As it stands on the morning after: until the night had its turn, People names nobody.
describe('whoever left, in People', () => {
  const counts = (q: string, who: Principal = exec) =>
    asPrincipal(who, (ctx) => countUsers(ctx, { q }, morning(1)));
  const listed = async (view: string, q: string, who: Principal = exec) =>
    (await asPrincipal(who, (ctx) => listUsers(ctx, { view, q }, morning(1)))).items.map((x) => [
      x.id,
      x.left,
    ]);
  const page = (userId: string, who: Principal = exec) =>
    asPrincipal(who, (ctx) => readUser(ctx, { userId }, morning(1)));

  it('names them among who needs somebody, then has them under Left, then under Suspended once back', async () => {
    const p = await staff();
    expect(await counts(p.name)).toMatchObject({ needsYou: 0, working: 1, left: 0 });
    await leaves(p.employeeId, day(-1));
    const open = await counts(p.name);
    expect(open).toMatchObject({ needsYou: 1, working: 1, left: 0 });
    expect(open.leftSignIns.people).toEqual([await waiting(exec, p.id)]);
    expect((await page(p.id)).leftSignIn).toEqual(await waiting(exec, p.id));
    // Named above the list, they are not said a second time in it.
    expect(await listed('needs_you', p.name)).toEqual([]);

    await run(exec, suspendUser, { userId: p.id, seen: { onStaffElsewhere: false } });
    expect(await counts(p.name)).toMatchObject({ needsYou: 0, working: 0, left: 1, suspended: 0 });
    expect(await listed('left', p.name)).toEqual([[p.id, true]]);
    expect(await listed('suspended', p.name)).toEqual([]);
    expect((await page(p.id)).leftSignIn).toBeNull();

    await takenBack(p.employeeId);
    expect(await counts(p.name)).toMatchObject({ left: 0, suspended: 1 });
    expect(await listed('left', p.name)).toEqual([]);
    expect(await listed('suspended', p.name)).toEqual([[p.id, false]]);
  });

  it('asks no team and no way in for somebody gone for good, and both for anybody who may still work here', async () => {
    const caller = { entityId: E, roleKey: 'tele_caller_cc' as const };
    const invited = { status: 'invited', password: false };
    const gone = await staff([caller], invited);
    const takenOff = await staff([caller], invited);
    const elsewhere = await staff(
      [caller, { entityId: OTHER, roleKey: 'tele_caller_cc' }],
      invited,
    );
    await onStaff(elsewhere.id, elsewhere.name, OTHER);
    const kinds = async (userId: string) => (await page(userId)).needs.map((n) => n.kind);
    for (const p of [gone, takenOff]) {
      expect(await kinds(p.id)).toEqual(['never_signed_in', 'needs_team']);
    }
    await leaves(gone.employeeId, day(-1));
    await linked(takenOff.employeeId, null);
    await leaves(takenOff.employeeId, day(-1));
    await leaves(elsewhere.employeeId, day(-1));
    expect(await kinds(gone.id)).toEqual([]);
    expect(await counts(gone.name)).toMatchObject({ needsYou: 1 });
    expect((await page(takenOff.id)).leftSignIn).toMatchObject({ takenOff: true });
    expect(await kinds(takenOff.id)).toEqual(['never_signed_in', 'needs_team']);
    expect(await kinds(elsewhere.id)).toEqual(['never_signed_in', 'needs_team', 'needs_team']);
    expect(await counts(elsewhere.name)).toMatchObject({ needsYou: 1 });
  });

  it('is refused to every other role, and names nobody of a company that is not viewed', async () => {
    const p = await staff();
    await leaves(p.employeeId, day(-1));
    const others = (['accounts', 'sales_team_lead', 'agent:chief'] as const).map((role) =>
      principalFor(role, [E]),
    );
    for (const who of [hr, gm, workers(), ...others]) {
      const refused = { code: 'forbidden' };
      await expect(counts(p.name, who)).rejects.toMatchObject(refused);
      await expect(listed('left', p.name, who)).rejects.toMatchObject(refused);
      await expect(page(p.id, who)).rejects.toMatchObject(refused);
    }
    const stranger = await createTestExecutive([OTHER]);
    expect(await counts(p.name, stranger)).toMatchObject({
      needsYou: 0,
      all: 0,
      leftSignIns: { people: [] },
      nightClosed: [],
    });
    const all = await asPrincipal(stranger, (ctx) => countUsers(ctx, {}, morning(1)));
    expect(all.leftSignIns.people.map((x) => x.userId)).not.toContain(p.id);
    await expect(page(p.id, stranger)).rejects.toMatchObject({ code: 'not_found' });
    // A company as the filter names its own people alone.
    const inCompanies = async (entityId: number) =>
      (
        await asPrincipal(exec, (ctx) => countUsers(ctx, { q: p.name, entityId }, morning(1)))
      ).leftSignIns.people.map((x) => x.userId);
    expect(await inCompanies(E)).toEqual([p.id]);
    expect(await inCompanies(OTHER)).toEqual([]);
  });
});

describe('hr.sign_in.close_left: the platform closes it itself', () => {
  const close = (entityId = E, who = workers([entityId])) =>
    run<CloseLeftSignInsDto>(who, closeLeftSignIns, { entityId });

  it('closes nothing where the setting is that the Executives are only told', async () => {
    tellOnly();
    const p = await staff();
    await leaves(p.employeeId, day(-2));
    expect(await close()).toMatchObject({ closedUserIds: [], keptUserIds: [] });
    expect(await statusOf(p.id)).toBe('active');
  });

  it('closes it the day after the last day, as a suspension does, and says what closed it and why', async () => {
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
      after_json: { status: 'offboarded', revokedSessions: 1, personLeft: true },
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

  it('closes on the first moment of the day after in India and not on the last of the day itself', async () => {
    const both = inCompany(E, OTHER);
    const one = await staff();
    const two = await staff(both);
    const later = await staff(both);
    const lead = await staff([{ entityId: E, roleKey: 'executive' }]);
    // Their sign-in taken off the record: of the one they have, and of a second one alone.
    const takenOff = await staff();
    await linked(takenOff.employeeId, null);
    const mixed = await staff(both);
    const second = await onStaff(mixed.id, mixed.name, OTHER);
    await linked(second, null);
    await leaves(second, day(0));
    for (const p of [one, two, later, lead, takenOff, mixed]) await leaves(p.employeeId, day(0));
    await leaves(await onStaff(two.id, two.name, OTHER), day(-2));
    await leaves(await onStaff(later.id, later.name, OTHER), day(1));
    const phone = await createTestMobileDevice(one.id);
    const people = {
      one: one.id,
      two: two.id,
      later: later.id,
      lead: lead.id,
      takenOff: takenOff.id,
      mixed: mixed.id,
    };
    /** Whom the night would close at that moment, by the function as it stands but for its clock. */
    const nightAt = async (instant: string) => {
      const undo = new Error('rolled back');
      let answer: Record<string, boolean | undefined> = {};
      let after: unknown;
      await expect(
        asMigrator((m) =>
          m.begin(async (tx) => {
            const [fn] = await tx<{ body: string }[]>`
              select pg_get_functiondef('app.close_left_sign_ins(smallint,integer)'::regprocedure)
                     as body`;
            const clock = 'v_yesterday date := (now() at time zone';
            expect(fn?.body).toContain(clock);
            await tx.unsafe(
              (fn?.body ?? '').replace(
                clock,
                `v_yesterday date := ('${instant}'::timestamptz at time zone`,
              ),
            );
            const who = workers();
            await tx`select set_config('app.user_id', ${who.id}, true),
                            set_config('app.entity_ids', ${`{${E}}`}, true),
                            set_config('app.permissions', ${serializeGrants(who.permissions)}, true)`;
            const rows = await tx<{ user_id: string; closed: boolean }[]>`
              select user_id, closed from app.close_left_sign_ins(${E}::smallint, 1000)`;
            answer = Object.fromEntries(
              Object.entries(people).map(([k, id]) => [
                k,
                rows.find((x) => x.user_id === id)?.closed,
              ]),
            );
            [after] = await tx`select u.status, d.revoked_reason as phone
                                 from users u join mobile_devices d on d.user_id = u.id
                                where d.id = ${phone}`;
            throw undo;
          }),
        ),
      ).rejects.toBe(undo);
      return { answer, after };
    };
    expect(await nightAt(`${day(0)} 23:59:59.999+05:30`)).toEqual({
      answer: {},
      after: { status: 'active', phone: null },
    });
    // An Executive is answered as left open (false); a last day still to come at the other company
    // leaves the person out.
    const closing = await nightAt(`${day(1)} 00:00:00+05:30`);
    expect(closing).toEqual({
      answer: { one: true, two: true, lead: false, mixed: true },
      after: { status: 'offboarded', phone: 'suspended' },
    });
    // The day before, the Executives are asked about whoever that night leaves, and nobody else.
    for (const [who, id] of Object.entries(people)) {
      const asked = (await waiting(exec, id, morning(0))) !== undefined;
      expect({ who, asked }).toEqual({ who, asked: closing.answer[who] !== true });
    }
    expect((await nightAt(`${day(1)} 23:59:59.999+05:30`)).answer).toMatchObject({
      later: undefined,
    });
    expect((await nightAt(`${day(2)} 00:00:00+05:30`)).answer).toMatchObject({ later: true });
  });

  it('never closes an Executive of a company in use, whoever else is one: another Executive does', async () => {
    // HR of one company alone says they left; the widest Executive and one of a single company.
    const wide = await createTestExecutive(undefined, { name: `Wide ${TAG}` });
    const wideRecord = await onStaff(wide.id, `Wide ${TAG}`, E);
    const narrow = await staff([
      { entityId: E, roleKey: 'store_manager' },
      { entityId: OTHER, roleKey: 'executive' },
    ]);
    await leaves(wideRecord, day(-1));
    await leaves(narrow.employeeId, day(-1));
    const out = await close();
    expect(out.keptUserIds).toEqual(expect.arrayContaining([wide.id, narrow.id]));
    for (const id of [wide.id, narrow.id]) {
      expect(out.closedUserIds).not.toContain(id);
      expect(await statusOf(id)).toBe('active');
      expect(await waiting(exec, id, new Date())).toBeDefined();
    }
    // By hand, an Executive does.
    await run(exec, suspendUser, { userId: narrow.id });
    await run(exec, suspendUser, { userId: wide.id });
    expect(await statusOf(wide.id)).toBe('offboarded');
  });

  it('leaves the only Executive of two companies whom a count of the widest would let go', async () => {
    const undo = new Error('rolled back');
    const left = await createTestExecutive([E, OTHER]);
    const stays = await createTestExecutive([1, 2]);
    const record = await onStaff(left.id, 'Only one', E);
    await leaves(record, day(-1));
    let kept: unknown;
    await expect(
      asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`update users set status = 'suspended'
                    where id <> all (${[left.id, stays.id]}::uuid[]) and id in (
                     select r.user_id from user_entity_roles r join roles o on o.id = r.role_id
                      where o.key = 'executive')`;
          const who = workers();
          await tx`select set_config('app.user_id', ${who.id}, true),
                          set_config('app.entity_ids', ${`{${E}}`}, true),
                          set_config('app.permissions', ${serializeGrants(who.permissions)}, true)`;
          [kept] = await tx`select closed from app.close_left_sign_ins(${E}::smallint, 1000)
                             where user_id = ${left.id}`;
          throw undo;
        }),
      ),
    ).rejects.toBe(undo);
    expect(kept).toEqual({ closed: false });
  });

  it('leaves somebody HR put back while the run waited on the lock', async () => {
    const p = await staff();
    await leaves(p.employeeId, day(-1));
    const held = await heldCommand(hr, reinstateEmployee, {
      id: p.employeeId,
      backFrom: day(0),
      reason: 'marked by mistake',
    });
    const met = await meets(held, () => close());
    expect(met.waited).toBe(true);
    expect(met.other?.closedUserIds).not.toContain(p.id);
    expect(await statusOf(p.id)).toBe('active');
  });

  it('waits for a record made or linked at another company while it runs, and leaves whoever has one', async () => {
    const made = await staff(inCompany(E, OTHER));
    await leaves(made.employeeId, day(-1));
    const record = { entityId: OTHER, name: made.name, joinedOn: '2024-04-01', userId: made.id };
    const making = await meets(await heldCommand(hr, createEmployee, record), () => close());
    expect(making.waited).toBe(true);
    expect(making.other?.closedUserIds).not.toContain(made.id);
    expect(await statusOf(made.id)).toBe('active');

    const tied = await staff(inCompany(E, OTHER));
    await leaves(tied.employeeId, day(-1));
    const { id } = await run<EmployeeDto>(hr, createEmployee, { ...record, userId: null });
    const seen = await formOf(id);
    const linking = await meets(
      await heldCommand(hr, updateEmployee, { id, ...seen, userId: tied.id, seen }),
      () => close(),
    );
    expect(linking.waited).toBe(true);
    expect(linking.other?.closedUserIds).not.toContain(tied.id);
    expect(await statusOf(tied.id)).toBe('active');
  });

  it('holds back no change of a staff record that links no sign-in', async () => {
    const p = await staff();
    const none = { entityId: OTHER, name: `No sign-in ${testTag(8)}`, joinedOn: '2024-04-01' };
    const seen = await formOf(p.employeeId);
    for (const [command, input] of [
      [createEmployee, none],
      [updateEmployee, { id: p.employeeId, ...seen, office: 'Second floor', seen }],
    ] as const) {
      expect((await meets(await heldCommand(hr, command, input), () => close())).waited).toBe(
        false,
      );
    }
  });

  it('reads the staff record again before each one it closes', async () => {
    const p = await staff();
    await leaves(p.employeeId, day(-1));
    // Put back by a change that takes no part in the lock, saved while the run waits on its row.
    let commit!: () => void;
    const open = new Promise<void>((resolve) => (commit = resolve));
    let pid!: (n: number) => void;
    const started = new Promise<number>((resolve) => (pid = resolve));
    const change = asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`update employees set active = true, left_on = null where id = ${p.employeeId}`;
        const [me] = await tx<{ pid: number }[]>`select pg_backend_pid() as pid`;
        pid(me?.pid ?? 0);
        await open;
      }),
    );
    const holder = await started;
    const run2 = close();
    await waitUntilOneWaitsOn(holder);
    commit();
    await change;
    expect((await run2).closedUserIds).not.toContain(p.id);
    expect(await statusOf(p.id)).toBe('active');
  });

  it('waits for a change of an Executive under way, and reads the Executives again after it', async () => {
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

  it('closes whoever no staff list has any more, whatever roles remain, and leaves whoever one still has', async () => {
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
    expect(people.map((p) => out.closedUserIds.includes(p.id))).toEqual([false, true, false, true]);
    for (const p of [elsewhere, lastDayToCome]) {
      expect(await statusOf(p.id)).toBe('active');
      expect(await waiting(exec, p.id, morning(1))).toBeDefined();
    }
  });

  it('never closes a sign-in for a record it was merely taken off: the Executives judge that', async () => {
    const p = await staff();
    await linked(p.employeeId, null);
    await leaves(p.employeeId, day(-1));
    expect((await close()).closedUserIds).not.toContain(p.id);
    expect(await statusOf(p.id)).toBe('active');
  });

  it.each(['close', 'tell'] as const)(
    'makes somebody suspended before they left read Left, and opens nothing, where the setting is %s',
    async (setting) => {
      settings.signInAfterLeaving = setting;
      const p = await staff();
      const ahead = await staff();
      const working = await staff();
      for (const x of [p, ahead, working]) await run(exec, suspendUser, { userId: x.id });
      await leaves(p.employeeId, day(0));
      await leaves(ahead.employeeId, day(2));
      expect(await statusOf(p.id)).toBe('suspended');
      const out = await close();
      expect(out.settledUserIds).toContain(p.id);
      expect(await statusOf(p.id)).toBe('offboarded');
      expect(await statusOf(ahead.id)).toBe('suspended');
      expect(await statusOf(working.id)).toBe('suspended');
      const rows = await asMigrator(
        (m) => m`select before_json, after_json from audit_logs
                where aggregate_id = ${p.id} and command = 'hr.sign_in.close_left'`,
      );
      expect(rows).toEqual([
        {
          before_json: { status: 'suspended' },
          // It was closed before, and for another reason.
          after_json: { status: 'offboarded' },
        },
      ]);
      expect((await close()).settledUserIds).not.toContain(p.id);
      // Nobody reads in the morning that the night closed them: it did not.
      const morningList = await asPrincipal(exec, (ctx) => listNightClosed(ctx));
      expect(morningList.map((x) => x.userId)).not.toContain(p.id);
    },
  );

  it('has the Executives and HR read in the morning whom the night closed, until they are back', async () => {
    const p = await staff(inCompany(E, OTHER));
    await leaves(p.employeeId, day(-1));
    await close();
    const read = async (who: Principal) =>
      (await asPrincipal(who, (ctx) => listNightClosed(ctx))).filter((x) => x.userId === p.id);
    const inE = {
      entityId: E,
      userId: p.id,
      name: p.name,
      employeeId: p.employeeId,
      backOnStaff: false,
      stillClosed: true,
      canChangeAccess: false,
    };
    const opens = { ...inE, canChangeAccess: true };
    expect(await read(hr)).toEqual([inE]);
    expect(await read(exec)).toEqual([opens, { ...opens, entityId: OTHER, employeeId: null }]);
    for (const who of [gm, workers()]) {
      await expect(read(who)).rejects.toMatchObject({ code: 'forbidden' });
    }
    // For seven days, the day of the night the first, and no longer.
    const on = async (when: Date) =>
      (await asPrincipal(hr, (ctx) => listNightClosed(ctx, when))).filter((x) => x.userId === p.id);
    expect(await on(morning(6))).toEqual([inE]);
    expect(await on(morning(7))).toEqual([]);
    await takenBack(p.employeeId);
    expect(await read(hr)).toEqual([{ ...inE, backOnStaff: true }]);
    expect(await statusOf(p.id)).toBe('offboarded');
    await run(exec, reactivateUser, { userId: p.id });
    expect(await read(hr)).toEqual([]);
    expect(await read(exec)).toEqual([]);
    expect((await close()).closedUserIds).not.toContain(p.id);
  });

  it('says whether the reader may open the sign-in again as the command decides it, and names no company they do not view', async () => {
    const p = await staff(inCompany(E, OTHER));
    const here = await staff();
    for (const x of [p, here]) await leaves(x.employeeId, day(-1));
    await close();
    const rows = async (who: Principal, userId: string) => {
      const listed = await asPrincipal(who, (ctx) => listNightClosed(ctx));
      const counted = await asPrincipal(who, (ctx) => countUsers(ctx, {}));
      // Home and People read the same rows.
      expect(counted.nightClosed).toEqual(listed);
      return listed
        .filter((x) => x.userId === userId)
        .map((x) => ({ entityId: x.entityId, may: x.canChangeAccess }));
    };
    const refused = { details: { reason: 'user_roles_outside_scope' } };
    // An Executive of the one company, and one of every company with that one chosen.
    for (const who of [single, { ...exec, entityIds: [E] }]) {
      expect(await rows(who, p.id)).toEqual([{ entityId: E, may: false }]);
      expect(await rows(who, here.id)).toEqual([{ entityId: E, may: true }]);
      expect((await asPrincipal(who, (ctx) => readUser(ctx, { userId: p.id }))).user).toMatchObject(
        { canChangeAccess: false },
      );
      await expect(run(who, reactivateUser, { userId: p.id })).rejects.toMatchObject(refused);
    }
    // From all their companies it is theirs, in either company's row.
    expect(await rows(exec, p.id)).toEqual([
      { entityId: E, may: true },
      { entityId: OTHER, may: true },
    ]);
    // HR reads the same people, opens no sign-in, and learns of no other company from the row.
    const oneHr = { ...hr, entityIds: [E] };
    const byHr = await asPrincipal(oneHr, (ctx) => listNightClosed(ctx));
    for (const x of [p, here]) {
      expect(byHr.filter((r) => r.userId === x.id)).toMatchObject([
        { entityId: E, canChangeAccess: false },
      ]);
      await expect(run(oneHr, reactivateUser, { userId: x.id })).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
    // Their role in the other company taken away: the Executive of the one company may.
    await run(exec, setUserRoles, { userId: p.id, entityRoles: inCompany(E) });
    expect(await rows(single, p.id)).toEqual([{ entityId: E, may: true }]);
    expect((await run<UserDto>(single, reactivateUser, { userId: p.id })).status).toBe('active');
  });

  it('counts whom it closed once among who needs somebody in People, whatever the companies', async () => {
    const p = await staff(inCompany(E, OTHER));
    await leaves(p.employeeId, day(-1));
    await close();
    const counts = () => asPrincipal(exec, (ctx) => countUsers(ctx, { q: p.name }));
    const named = await counts();
    expect(named).toMatchObject({
      needsYou: 1,
      left: 1,
      suspended: 0,
      leftSignIns: { people: [] },
    });
    expect(named.nightClosed.map((x) => [x.userId, x.entityId])).toEqual([
      [p.id, E],
      [p.id, OTHER],
    ]);
    // Without a filter the same people are named, and nobody else is lost.
    const all = await asPrincipal(exec, (ctx) => countUsers(ctx, {}));
    expect(all.nightClosed).toEqual(await asPrincipal(exec, (ctx) => listNightClosed(ctx)));
    expect(all.leftSignIns).toEqual(await asPrincipal(exec, (ctx) => listLeftSignIns(ctx)));
    await takenBack(p.employeeId);
    expect(await counts()).toMatchObject({
      needsYou: 1,
      left: 0,
      suspended: 1,
      nightClosed: [{ backOnStaff: true }, {}],
    });
    await run(exec, reactivateUser, { userId: p.id });
    expect(await counts()).toMatchObject({ needsYou: 0, suspended: 0, nightClosed: [] });
  });

  /** The night's closing of a person, as its row of the trail has it at that moment. */
  const closedAt = async (userId: string, at: string) => {
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`update users set status = 'offboarded' where id = ${userId}`;
        await tx`insert into audit_logs (id, actor_principal_id, actor_kind, command,
                                         aggregate_type, aggregate_id, outcome, before_json,
                                         after_json, created_at)
                 values (${newId()}, ${SYSTEM_WORKERS_PRINCIPAL_ID}, 'system',
                         'hr.sign_in.close_left', 'user', ${userId}, 'ok',
                         ${tx.json({ status: 'active' })},
                         ${tx.json({ status: 'offboarded', personLeft: true })}, ${at})`;
      }),
    );
  };

  it('names whoever was closed in the night to a Sunday or a holiday on the next working day', async () => {
    const readOn = async (when: string, userId: string) =>
      (await asPrincipal(hr, (ctx) => listNightClosed(ctx, new Date(when)))).filter(
        (x) => x.userId === userId,
      ).length;
    // Half past midnight in India on Sunday 25-01-2026, with Republic Day on the Monday.
    const sunday = await staff();
    await leaves(sunday.employeeId, '2026-01-24');
    await closedAt(sunday.id, '2026-01-24T19:00:00Z');
    expect(await readOn('2026-01-27T04:00:00Z', sunday.id)).toBe(1);
    // To the last minute of the Saturday after, and not from midnight in India on.
    expect(await readOn('2026-01-31T18:29:59Z', sunday.id)).toBe(1);
    expect(await readOn('2026-01-31T18:30:00Z', sunday.id)).toBe(0);
    // In the night to the holiday itself.
    const holiday = await staff();
    await leaves(holiday.employeeId, '2026-01-25');
    await closedAt(holiday.id, '2026-01-25T19:00:00Z');
    expect(await readOn('2026-01-27T04:00:00Z', holiday.id)).toBe(1);
  });

  it('names them until they are back and open at once, and never again after that', async () => {
    const read = async (p: Person, when?: Date) =>
      (await asPrincipal(hr, (ctx) => listNightClosed(ctx, when)))
        .filter((x) => x.userId === p.id)
        .map(({ entityId, backOnStaff, stillClosed }) => ({ entityId, backOnStaff, stillClosed }));
    const people = [await staff(), await staff(), await staff(inCompany(E, OTHER))] as const;
    const [slip, opened, two] = people;
    const second = await onStaff(two.id, two.name, OTHER);
    await leaves(second, day(-1));
    for (const p of people) await leaves(p.employeeId, day(-1));
    await close();

    // Put back, and opened by an Executive days later: named until then.
    await takenBack(slip.employeeId);
    expect(await read(slip, morning(5))).toEqual([
      { entityId: E, backOnStaff: true, stillClosed: true },
    ]);
    await run(exec, reactivateUser, { userId: slip.id });
    expect(await read(slip)).toEqual([]);
    // What an Executive closes afterwards is not the night's, nor is a new leaving.
    await run(exec, suspendUser, { userId: slip.id });
    expect(await read(slip)).toEqual([]);
    await leaves(slip.employeeId, day(-1));
    expect(await read(slip)).toEqual([]);

    // Opened while the staff list still says they left: named until HR puts them back.
    await run(exec, reactivateUser, { userId: opened.id });
    expect(await read(opened)).toEqual([{ entityId: E, backOnStaff: false, stillClosed: false }]);
    // Closed again by hand before that: back on the list, they still cannot sign in.
    await run(exec, suspendUser, { userId: opened.id });
    await takenBack(opened.employeeId);
    expect(await read(opened)).toEqual([{ entityId: E, backOnStaff: true, stillClosed: true }]);
    await run(exec, reactivateUser, { userId: opened.id });
    expect(await read(opened)).toEqual([]);

    // Back in one of the two companies they left, and open: the other says nothing more of them.
    await takenBack(two.employeeId);
    expect(await read(two)).toEqual([
      { entityId: E, backOnStaff: true, stillClosed: true },
      { entityId: OTHER, backOnStaff: false, stillClosed: true },
    ]);
    await run(exec, reactivateUser, { userId: two.id });
    expect(await read(two)).toEqual([]);
  });

  it('is refused to every person and agent, and for a company outside the run', async () => {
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

describe('hr.employee.reinstate: back on the staff list', () => {
  const back = (who: Principal, id: string, backFrom: string) =>
    run<EmployeeDto>(who, reinstateEmployee, { id, backFrom, reason: 'marked by mistake' });

  it('puts the same record back, with the day and the reason in the trail', async () => {
    const p = await staff();
    await leaves(p.employeeId, day(-5));
    expect(await waiting(exec, p.id)).toBeDefined();
    expect(await back(hr, p.employeeId, day(-2))).toMatchObject({
      id: p.employeeId,
      active: true,
      leftOn: null,
      joinedOn: '2024-04-01',
      userId: p.id,
    });
    expect(await waiting(exec, p.id)).toBeUndefined();
    const [row] = await asMigrator(
      (m) => m`select entity_id, before_json, after_json from audit_logs
                where aggregate_id = ${p.employeeId} and command = 'hr.employee.reinstate'
                  and outcome = 'ok'`,
    );
    expect(row).toMatchObject({
      entity_id: E,
      before_json: { active: false, leftOn: day(-5) },
      after_json: { active: true, leftOn: null, backFrom: day(-2), reason: 'marked by mistake' },
    });
    const events = await asOutboxPublisher(
      (o) =>
        o<{ type: string }[]>`
          select type from outbox_events where aggregate_id = ${p.employeeId} order by id`,
    );
    expect(events.map((x) => x.type)).toEqual(['hr.employee.left', 'hr.employee.reinstated']);
  });

  it('takes a day after the last one and not still to come', async () => {
    const p = await staff();
    await expect(back(hr, p.employeeId, day(0))).rejects.toMatchObject({
      details: { reason: 'employee_on_staff' },
    });
    await leaves(p.employeeId, day(-3));
    await expect(back(hr, p.employeeId, day(-3))).rejects.toMatchObject({
      details: { reason: 'employee_back_before_leaving' },
    });
    await expect(back(hr, p.employeeId, day(1))).rejects.toMatchObject({
      details: { reason: 'employee_back_ahead' },
    });
    await back(hr, p.employeeId, day(0));
  });

  it('is no way back for oneself: not their record, nor another one with their sign-in', async () => {
    const person = await createTestUser([
      { entityId: E, roleKey: 'hr_admin' },
      { entityId: OTHER, roleKey: 'hr_admin' },
    ]);
    const self = principalFor('hr_admin', [E, OTHER], { id: person.id });
    const record = await onStaff(person.id, 'HR who left', E);
    const nobody = await run<EmployeeDto>(hr, createEmployee, {
      entityId: OTHER,
      name: 'Nobody yet',
      joinedOn: '2024-04-01',
    });
    await leaves(record, day(-1));
    const refused = { code: 'forbidden', details: { reason: 'employee_own_return' } };
    await expect(back(self, record, day(0))).rejects.toMatchObject(refused);
    await expect(linked(nobody.id, person.id, self)).rejects.toMatchObject(refused);
    await expect(
      run(self, createEmployee, {
        entityId: OTHER,
        name: 'HR again',
        joinedOn: '2024-04-01',
        userId: person.id,
      }),
    ).rejects.toMatchObject(refused);
    expect(await waiting(exec, person.id)).toBeDefined();
    // Somebody else in HR may.
    await back(hr, record, day(0));
    expect(await waiting(exec, person.id)).toBeUndefined();
  });

  it('is no way back for oneself from a request that leaves the record out, nor once their sign-in was taken off it', async () => {
    const refused = { code: 'forbidden', details: { reason: 'employee_own_return' } };
    const person = () =>
      createTestUser([
        { entityId: E, roleKey: 'hr_admin' },
        { entityId: OTHER, roleKey: 'hr_admin' },
      ]);
    const as = (id: string, entityIds: number[]) => principalFor('hr_admin', entityIds, { id });
    const again = (who: Principal, id: string) =>
      run<EmployeeDto>(who, createEmployee, {
        entityId: OTHER,
        name: 'HR again',
        joinedOn: '2024-04-01',
        userId: id,
      });
    const empty = await run<EmployeeDto>(hr, createEmployee, {
      entityId: OTHER,
      name: 'Nobody yet',
      joinedOn: '2024-04-01',
    });
    // Their record ended in company 3, and they act for company 4 alone.
    const left = await person();
    await leaves(await onStaff(left.id, 'HR who left', E), day(-1));
    // Their sign-in was taken off the record before it ended, longer ago than anybody is told of.
    const takenOff = await person();
    const record = await onStaff(takenOff.id, 'HR taken off', E);
    await linked(record, null);
    await unlinkedDaysAgo(record, 90);
    await leaves(record, day(-1));
    for (const { id } of [left, takenOff]) {
      for (const companies of [[OTHER], [E, OTHER]]) {
        const self = as(id, companies);
        await expect(again(self, id)).rejects.toMatchObject(refused);
        await expect(linked(empty.id, id, self)).rejects.toMatchObject(refused);
      }
    }
    expect(await waiting(exec, left.id)).toMatchObject({ onStaffElsewhere: false });
    // Whoever has no such record links their own, and another person in HR does it for them.
    const joins = await person();
    expect(await again(as(joins.id, [OTHER]), joins.id)).toMatchObject({ userId: joins.id });
    expect(await again(hr, left.id)).toMatchObject({ userId: left.id });
  });

  it('is refused to whoever does not keep the staff list, and for another company', async () => {
    const p = await staff();
    await leaves(p.employeeId, day(-1));
    for (const who of [
      gm,
      workers(),
      principalFor('agent:chief', [E], { id: AGENT_PRINCIPAL_IDS['agent:chief'] }),
    ]) {
      await expect(back(who, p.employeeId, day(0))).rejects.toMatchObject({ code: 'forbidden' });
    }
    const elsewhere = { ...hr, entityIds: [OTHER] };
    await expect(back(elsewhere, p.employeeId, day(0))).rejects.toMatchObject({
      details: { reason: 'employee_missing' },
    });
    expect(await waiting(exec, p.id)).toBeDefined();
  });
});

describe('a last day that is not over yet', () => {
  /** The day goes by: today is the day after the last one. */
  const passes = (employeeId: string) =>
    asMigrator((m) => m`update employees set left_on = ${day(-1)} where id = ${employeeId}`);
  const listed = async (name: string) => {
    const page = await asPrincipal(hr, (ctx) => listEmployees(ctx, { q: name, limit: 50 }));
    return page.items.find((i) => i.name === name);
  };

  it('leaves the person on the staff list and at work until it is over, by the date alone', async () => {
    const boss = await staff([{ entityId: E, roleKey: 'sales_team_lead' }]);
    const p = await staff();
    const answered = await run<EmployeeDto>(hr, deactivateEmployee, {
      id: p.employeeId,
      leftOn: day(30),
    });
    expect(answered).toMatchObject({ active: true, leftOn: day(30) });
    expect(await listed(p.name)).toMatchObject({ active: true, leftOn: day(30) });
    const own = principalFor('store_manager', [E], { id: p.id });
    const mine = () => asPrincipal(own, (ctx) => ownEmployee(ctx, E));
    expect((await mine()).id).toBe(p.employeeId);
    // HR still changes their record, and they may be somebody's manager.
    await expect(linked(p.employeeId, p.id)).resolves.toMatchObject({ active: true });
    await run(hr, deactivateEmployee, { id: boss.employeeId, leftOn: day(0) });
    await expect(
      run(hr, updateEmployee, {
        id: p.employeeId,
        seen: await formOf(p.employeeId),
        userId: p.id,
        name: p.name,
        phone: null,
        managerId: boss.employeeId,
        shiftId: null,
        office: null,
        joinedOn: '2024-04-01',
      }),
    ).resolves.toMatchObject({ managerId: boss.employeeId });
    const reads = () =>
      asPrincipal(principalFor('sales_team_lead', [E], { id: boss.id }), async ({ tx }) => {
        const [row] = (await tx.execute(
          sql`select app.hr_manages(${boss.employeeId}::uuid) as manages`,
        )) as unknown as { manages: boolean }[];
        return row?.manages;
      });
    expect(await reads()).toBe(true);
    // Nobody ran a job.
    await passes(p.employeeId);
    await passes(boss.employeeId);
    expect(await listed(p.name)).toBeUndefined();
    await expect(mine()).rejects.toMatchObject({ details: { reason: 'own_employee_missing' } });
    expect(await reads()).toBe(false);
    await expect(linked(p.employeeId, p.id)).rejects.toMatchObject({
      details: { reason: 'employee_inactive' },
    });
  });

  it('is given another day or taken back until then, and neither once it is over', async () => {
    const p = await staff();
    await leaves(p.employeeId, day(5));
    expect(
      await run<EmployeeDto>(hr, deactivateEmployee, { id: p.employeeId, leftOn: day(9) }),
    ).toMatchObject({ active: true, leftOn: day(9) });
    await expect(
      run(hr, updateEmployee, {
        id: p.employeeId,
        seen: await formOf(p.employeeId),
        userId: p.id,
        name: p.name,
        phone: null,
        managerId: null,
        shiftId: null,
        office: null,
        joinedOn: day(10),
      }),
    ).rejects.toMatchObject({ details: { reason: 'employee_left_before_joining' } });
    expect(await run<EmployeeDto>(hr, cancelLeaving, { id: p.employeeId })).toMatchObject({
      active: true,
      leftOn: null,
    });
    await expect(run(hr, cancelLeaving, { id: p.employeeId })).rejects.toMatchObject({
      details: { reason: 'employee_on_staff' },
    });
    await leaves(p.employeeId, day(0));
    await passes(p.employeeId);
    await expect(run(hr, cancelLeaving, { id: p.employeeId })).rejects.toMatchObject({
      details: { reason: 'employee_leaving_over' },
    });
    await expect(
      run(hr, deactivateEmployee, { id: p.employeeId, leftOn: day(9) }),
    ).rejects.toMatchObject({ details: { reason: 'employee_inactive' } });
    expect(await waiting(exec, p.id)).toBeDefined();
  });

  it('is never put off or taken back by the person themselves', async () => {
    const person = await createTestUser([{ entityId: E, roleKey: 'hr_admin' }]);
    const self = principalFor('hr_admin', [E], { id: person.id });
    const record = await onStaff(person.id, 'HR who leaves', E);
    // HR may write down its own last day once; after that another person in HR changes it.
    await run(self, deactivateEmployee, { id: record, leftOn: day(3) });
    const refused = { code: 'forbidden', details: { reason: 'employee_own_return' } };
    await expect(run(self, cancelLeaving, { id: record })).rejects.toMatchObject(refused);
    await expect(
      run(self, deactivateEmployee, { id: record, leftOn: day(300) }),
    ).rejects.toMatchObject(refused);
    await expect(run(hr, cancelLeaving, { id: record })).resolves.toMatchObject({ leftOn: null });
  });

  it('is taken back only by whoever keeps the staff list, in a company of theirs', async () => {
    const p = await staff();
    await leaves(p.employeeId, day(3));
    for (const who of [
      gm,
      workers(),
      principalFor('agent:chief', [E], { id: AGENT_PRINCIPAL_IDS['agent:chief'] }),
    ]) {
      await expect(run(who, cancelLeaving, { id: p.employeeId })).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
    await expect(
      run({ ...hr, entityIds: [OTHER] }, cancelLeaving, { id: p.employeeId }),
    ).rejects.toMatchObject({ details: { reason: 'employee_missing' } });
  });
});

describe("what still stands in a person's name", () => {
  const standing = (who: Principal, userId: string) =>
    asPrincipal(who, (ctx) => readPersonStanding(ctx, { userId }));

  it('counts it by company, each part only for whoever reads all of it', async () => {
    const teamId = await createTestTeam(E, `led ${TAG}`);
    const p = await staff([{ entityId: E, roleKey: 'sales_team_lead', teamId }]);
    expect(await standing(exec, p.id)).toEqual({
      openLeads: [],
      visits: [],
      leaveToDecide: [],
      correctionsToDecide: [],
      claimsToDecide: [],
      teams: [{ teamId, entityId: E, name: expect.stringContaining(`led ${TAG}`) as string }],
    });
    // Another lead who can sign in, and the team is no longer theirs alone.
    const second = await createTestUser([{ entityId: E, roleKey: 'sales_team_lead', teamId }]);
    expect((await standing(exec, p.id)).teams).toEqual([]);
    await asMigrator((m) => m`update users set status = 'invited' where id = ${second.id}`);
    expect((await standing(exec, p.id)).teams).toHaveLength(1);

    // Somebody who works under them asks for leave.
    const under = await staff();
    const [type] = await asMigrator(
      (m) => m<{ id: string }[]>`select id from leave_types where entity_id is null limit 1`,
    );
    const typeId = type?.id ?? newId();
    if (type === undefined) {
      await asMigrator(
        (
          m,
        ) => m`insert into leave_types (id, name, days_per_year, carries_forward, is_paid, created_by)
                 values (${typeId}, ${`Leaving ${TAG}`}, 12, false, true, ${hr.id})`,
      );
    }
    await asMigrator(async (m) => {
      await m`update employees set manager_id = ${p.employeeId} where id = ${under.employeeId}`;
      await m`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date,
                                          to_date, days, requested_by)
              values (${newId()}, ${E}, ${under.employeeId}, ${typeId}, ${day(5)}, ${day(5)}, 1,
                      ${under.id})`;
    });
    expect((await standing(exec, p.id)).leaveToDecide).toEqual([{ entityId: E, count: 1 }]);
    // HR reads what it keeps, and is told of nothing else.
    expect(await standing(hr, p.id)).toEqual({
      openLeads: null,
      visits: null,
      leaveToDecide: [{ entityId: E, count: 1 }],
      correctionsToDecide: [],
      claimsToDecide: null,
      teams: null,
    });
    // An Executive of another company is told of nothing in this one.
    const elsewhere = await createTestExecutive([OTHER]);
    expect(await standing(elsewhere, p.id)).toMatchObject({ leaveToDecide: [], teams: [] });
  });

  it('counts their open leads and the visits still to come, those of their crew included', async () => {
    const p = await staff([{ entityId: E, roleKey: 'tele_caller_cc' }]);
    const caller = principalFor('tele_caller_cc', [E], { id: p.id });
    await run(caller, createLead, {
      entityId: E,
      pipelineKey: 'farmer_pumps',
      contact: { name: `Lead ${testTag(4)}`, phone: testPhone() },
      account: { type: 'farm' },
      site: { type: 'borewell', village: `Village ${testTag(6)}`, pin: '303338' },
    });
    const crew = newId();
    const slots: string[] = [];
    const slot = async (
      who: { engineer?: string; crew?: string },
      ahead: number,
      state: string,
    ) => {
      const id = newId();
      slots.push(id);
      await asMigrator((m) =>
        m.begin(async (tx) => {
          // Visits of a project that is not there: only whose they are is asked of them.
          await tx`set local session_replication_role = replica`;
          await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id,
                                               crew_id, starts_at, ends_at, state, cancel_reason, proposed_by, created_by)
                   values (${id}, ${E}, ${newId()}, ${newId()}, ${who.engineer ?? null}, ${who.crew ?? null},
                           now() + ${ahead}::int * interval '1 day',
                           now() + ${ahead}::int * interval '1 day' + interval '1 hour',
                           ${state}, ${state === 'cancelled' ? 'other' : null}, ${exec.id}, ${exec.id})`;
        }),
      );
    };
    try {
      await asMigrator(async (m) => {
        await m`insert into crews (id, entity_id, name, lead_id, created_by)
                values (${crew}, ${E}, ${`Crew ${inLetters(crew.slice(-6))}`}, ${p.id}, ${exec.id})`;
        await m`insert into crew_members (id, crew_id, person_id, entity_id, created_by)
                values (${newId()}, ${crew}, ${p.id}, ${E}, ${exec.id})`;
      });
      await slot({ engineer: p.id }, 3, 'proposed');
      await slot({ crew }, 4, 'proposed');
      await slot({ engineer: p.id }, -3, 'proposed');
      await slot({ engineer: p.id }, 5, 'cancelled');
      const parts = await standing(exec, p.id);
      expect(parts.openLeads).toEqual([{ entityId: E, count: 1 }]);
      expect(parts.visits).toEqual([{ entityId: E, count: 2 }]);
    } finally {
      await asMigrator(async (m) => {
        await m`delete from schedule_slots where id = any (${slots}::uuid[])`;
        await m`delete from crew_members where crew_id = ${crew}`;
        await m`delete from crews where id = ${crew}`;
      });
    }
  });

  it('is refused to everybody else', async () => {
    const p = await staff();
    for (const who of [gm, workers()]) {
      await expect(standing(who, p.id)).rejects.toMatchObject({ code: 'forbidden' });
    }
  });
});
