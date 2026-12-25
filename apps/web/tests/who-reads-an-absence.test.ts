import { newId, STAFF_ROLE_KEYS, type Principal, type StaffRoleKey } from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  createTestUser,
  ENTITY_MATRIX_FIXTURE_PREFIX,
  entityMatrixFixture,
  forbiddenFields,
  removeEntityMatrixFixture,
  testTag,
} from '@shakti/db/testing';
import { createTranslator } from 'next-intl';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import en from '../messages/en.json';

// Who is told why somebody is away (docs/runs/phase7/fu-booked-and-away.md): what every server
// action that says a person cannot come, or asks before they cannot, answers each of the eleven
// roles, of the person's company and of another, walked for the kind of the leave and its reason.
// One Field Engineer asked for leave, another has it approved, and each has a visit then. The
// signed-in caller is a stand-in; the actions and the database are real.

const request = vi.hoisted((): { principal: Principal | undefined } => ({ principal: undefined }));

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined }),
}));
vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: 'paletteFound') =>
    Promise.resolve(createTranslator({ locale: 'en', messages: en, namespace })),
}));
vi.mock('../src/auth/current-principal', () => ({
  ACTIVE_ENTITY_COOKIE: 'entity',
  currentPrincipal: () => Promise.resolve(request.principal),
  currentPrincipalQuietly: () => Promise.resolve(request.principal),
  currentSession: () => Promise.resolve(undefined),
  currentPrincipalIn: (entityId: number) =>
    Promise.resolve(
      request.principal?.entityIds.includes(entityId) === true
        ? { ...request.principal, entityIds: [entityId] }
        : undefined,
    ),
}));

const schedule = await import('../src/actions/schedule');
const projects = await import('../src/actions/projects');
const { loadProjectStaff } = await import('../src/actions/project-board');
const hr = await import('../src/actions/hr');
const { readRoleChange } = await import('../src/actions/admin');

const E = 2;
const TAG = testTag(8);
const DAY = '2094-03-09';
const LAST_DAY = '2094-03-08';
/** What stands on the leave alone. */
const KIND = `Mourning ${TAG}`;
const REASON = `Rites at the river ${TAG}`;
const SECRETS = [KIND, REASON];

const fixture = (offset: number) =>
  `${ENTITY_MATRIX_FIXTURE_PREFIX}${((E << 8) | offset).toString(16).padStart(4, '0')}`;
const PROJECT = fixture(0x90);
const STEP = fixture(0x92);
const at = (time: string) => new Date(`${DAY}T${time}:00+05:30`).toISOString();

interface Away {
  userId: string;
  employeeId: string;
  leaveId: string;
  slotId: string;
  hours: [string, string];
}
const people: Away[] = [];
let kindId: string;

async function away(state: 'requested' | 'approved', hours: [string, string], by: string) {
  const { id: userId } = await createTestUser([{ entityId: E, roleKey: 'field_engineer' }]);
  const one: Away = { userId, employeeId: newId(), leaveId: newId(), slotId: newId(), hours };
  people.push(one);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into employees (id, entity_id, user_id, name, joined_on, created_by)
               values (${one.employeeId}, ${E}, ${userId}, ${`Absent ${TAG} ${state}`}, '1986-01-01', ${by})`;
      await tx`set local session_replication_role = replica`;
      await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date, to_date,
                 days, state, note, requested_by, decided_by, decided_at)
               values (${one.leaveId}, ${E}, ${one.employeeId}, ${kindId}, ${DAY}, ${DAY}, 1, ${state},
                       ${REASON}, ${userId}, ${state === 'approved' ? by : null},
                       ${state === 'approved' ? new Date().toISOString() : null})`;
      // On the project, as a visit booked by the command puts them.
      await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
               values (${newId()}, ${E}, ${PROJECT}, ${userId}, ${by})`;
      await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at,
                 ends_at, state, confirmed_at, confirmed_by, proposed_by, created_by)
               values (${one.slotId}, ${E}, ${PROJECT}, ${STEP}, ${userId}, ${at(hours[0])}, ${at(hours[1])},
                       'confirmed', now(), ${by}, ${by}, ${by})`;
    }),
  );
}

beforeAll(async () => {
  await entityMatrixFixture();
  const { id: by } = await createTestUser([{ entityId: E, roleKey: 'hr_admin' }]);
  kindId = newId();
  await asMigrator(
    (
      m,
    ) => m`insert into leave_types (id, entity_id, name, days_per_year, carries_forward, is_paid, created_by)
             values (${kindId}, ${E}, ${KIND}, 6, false, true, ${by})`,
  );
  await away('requested', ['10:00', '11:00'], by);
  await away('approved', ['14:00', '15:00'], by);
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from schedule_slots where id = any (${people.map((p) => p.slotId)})`;
      await tx`delete from project_assignments
                where project_id = ${PROJECT} and person_id = any (${people.map((p) => p.userId)})`;
      await tx`delete from leave_requests where id = any (${people.map((p) => p.leaveId)})`;
      await tx`delete from employees where id = any (${people.map((p) => p.employeeId)})`;
      await tx`update leave_types set archived_at = now() where id = ${kindId}`;
    }),
  );
  await removeEntityMatrixFixture();
  await closeAuthDb();
  await closeOutboxDb();
  await closeDb();
});

/** Everything that says somebody cannot come, or that is asked before they cannot. */
async function answers(): Promise<unknown[]> {
  const company = { entityId: E };
  const given: unknown[] = [
    await schedule.scheduleBoard({ ...company, firstDay: DAY, days: 1, view: 'engineer' }),
    await schedule.scheduleBoard({ ...company, firstDay: DAY, days: 7, view: 'crew' }),
    await schedule.scheduleCounts(),
    await schedule.scheduleQueue(company),
    await schedule.listVisitsWithoutPerson(company),
    await schedule.listUnavailability(company),
    await schedule.listCrews(company),
    await schedule.projectVisits({ ...company, projectId: PROJECT }),
    await schedule.visitsToCome({ ...company, projectId: PROJECT }),
    await schedule.suggestScheduleSlots({
      ...company,
      projectId: PROJECT,
      durationMin: 60,
      from: at('09:00'),
      to: at('18:00'),
    }),
    await projects.listProjectPeople(company),
    await projects.getProject({ ...company, projectId: PROJECT }),
    await projects.readProjectLeaversVisits({
      ...company,
      projectId: PROJECT,
      personIds: people.map((p) => p.userId),
    }),
    await loadProjectStaff({ ...company, projectId: PROJECT }),
  ];
  for (const p of people) {
    const [from, to] = p.hours;
    given.push(
      await schedule.scheduleVisit({ ...company, slotId: p.slotId }),
      await schedule.checkScheduleVisit({
        ...company,
        projectId: PROJECT,
        engineerId: p.userId,
        crewId: null,
        startsAt: at(from),
        endsAt: at(to),
      }),
      await hr.readLeaveVisits({ id: p.leaveId }),
      await hr.readLastDayVisits({ id: p.employeeId, leftOn: LAST_DAY }),
      await hr.readPersonStanding({ userId: p.userId }),
      await readRoleChange({
        userId: p.userId,
        entityRoles: [{ entityId: E, roleKey: 'accounts' }],
      }),
    );
  }
  return given;
}

const carries = (given: unknown) =>
  SECRETS.filter((secret) => forbiddenFields(given, { texts: [secret] }).length > 0);

describe('why somebody is away', () => {
  it.each(STAFF_ROLE_KEYS)(
    'is in no answer of the schedule or of a question to %s',
    async (role) => {
      for (const company of [E, 4]) {
        request.principal = await createTestPrincipal(role, [company]);
        expect(carries(await answers()), `of company ${String(company)}`).toEqual([]);
      }
    },
  );

  it('is found where it may be read, by whoever decides leave and nobody else', async () => {
    const reads: StaffRoleKey[] = [];
    for (const role of STAFF_ROLE_KEYS) {
      request.principal = await createTestPrincipal(role, [E]);
      const given = await Promise.all(people.map((p) => hr.readLeaveRequest({ id: p.leaveId })));
      if (carries(given).length === SECRETS.length) reads.push(role);
      else expect(carries(given), role).toEqual([]);
    }
    expect(reads.toSorted()).toEqual(['executive', 'general_manager', 'hr_admin']);
  });

  it('and the schedule does say that both cannot come, each in its own words', async () => {
    request.principal = await createTestPrincipal('project_manager', [E]);
    const board = await schedule.scheduleBoard({
      entityId: E,
      firstDay: DAY,
      days: 1,
      view: 'engineer',
    });
    if (!board.ok) throw new Error(board.error);
    const said = people.map((p) => {
      const { asked, kind } = board.data.away.find((one) => one.personId === p.userId) ?? {};
      return { asked, kind };
    });
    // Approved leave the schedule does not hold yet is said by the visits it leaves.
    expect(said[0]).toEqual({ asked: true, kind: null });
    const without = await schedule.listVisitsWithoutPerson({ entityId: E });
    if (!without.ok) throw new Error(without.error);
    const waiting = without.data.visits.map((visit) => visit.id);
    expect(waiting).toContain(people[1]?.slotId);
    expect(waiting).not.toContain(people[0]?.slotId);
  });
});
