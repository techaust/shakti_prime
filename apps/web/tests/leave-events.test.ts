import { newId, SYSTEM_WORKERS_PRINCIPAL_ID, type DeliveredEvent } from '@shakti/contracts';
import { asMigrator, closeDb, createTestUser, principalFor, testTag } from '@shakti/db/testing';
import { executeCommand, memoryKeyValue, withdrawLeave, type KeyValue } from '@shakti/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deliverEvent } from '../src/workers/events/deliver';

// The delivery of the four events the schedule's leave follows (docs/03-roadmap-appendix/phase5.md
// §6.4) through the worker registry, on real Postgres: the person's time away equals the leave as
// it stands, in the leave's company alone, once or twice delivered and in any order. The people and
// the leave are this file's own, in company 4 and in 2034, and are removed at the end.

const E = 4;
const OTHER = 3;
const employee = newId();
const leaveType = newId();
const leave = newId();
let userId = '';

const removeRows = () =>
  asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`delete from unavailability where leave_request_id = ${leave}`;
      await tx`delete from leave_requests where id = ${leave}`;
      await tx`delete from employees where id = ${employee}`;
      await tx`delete from leave_types where id = ${leaveType}`;
    }),
  );

beforeAll(async () => {
  const user = await createTestUser([{ entityId: E, roleKey: 'field_engineer' }], {
    name: 'Leave event engineer',
  });
  userId = user.id;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into employees (id, entity_id, user_id, name, joined_on, created_by)
        values (${employee}, ${E}, ${userId}, 'Leave event engineer', '2030-01-01', ${userId})`;
      await tx`insert into leave_types (id, entity_id, name, days_per_year, carries_forward, is_paid, created_by)
        values (${leaveType}, ${E}, ${`Leave event ${testTag(6)}`}, 12, false, true, ${userId})`;
      await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date, to_date, days,
                 state, requested_by, decided_by, decided_at)
        values (${leave}, ${E}, ${employee}, ${leaveType}, '2034-03-06', '2034-03-07', 2, 'approved',
                ${userId}, ${SYSTEM_WORKERS_PRINCIPAL_ID}, now())`;
    }),
  );
});

afterAll(async () => {
  await removeRows();
  await closeDb();
});

const approved = (entityId = E): DeliveredEvent => ({
  id: newId(),
  sequence: '1',
  type: 'hr.leave.approved',
  entityId,
  aggregateType: 'leave_request',
  aggregateId: leave,
  payload: {
    v: 1,
    leaveRequestId: leave,
    employeeId: employee,
    fromDate: '2034-03-06',
    toDate: '2034-03-07',
  },
});
const changed = (): DeliveredEvent => ({
  ...approved(),
  id: newId(),
  type: 'hr.leave.changed',
  payload: { v: 1, leaveRequestId: leave, employeeId: employee },
});
const signInChanged = (entityId = E): DeliveredEvent => ({
  ...approved(entityId),
  type: 'hr.employee.sign_in_changed',
  aggregateType: 'employee',
  aggregateId: employee,
  payload: { v: 1, employeeId: employee },
});
const visitPeopleChanged = (personId: string, entityId = E): DeliveredEvent => ({
  ...approved(entityId),
  type: 'projects.visit_people.changed',
  aggregateType: 'user',
  aggregateId: personId,
  payload: { v: 1, personId },
});

const deliver = (event: DeliveredEvent, keyValue: KeyValue) =>
  deliverEvent(event, { keyValue, requestId: newId() });

const away = () =>
  asMigrator(
    (m) => m<{ entity: number; person: string; starts: Date; ends: Date }[]>`
      select entity_id as entity, person_id::text as person, starts_at as starts, ends_at as ends
        from unavailability where leave_request_id = ${leave}`,
  );

describe('an approved leave delivered to the schedule', () => {
  it('named under another company, writes nothing on that company’s schedule', async () => {
    expect(await deliver(approved(OTHER), memoryKeyValue())).toMatchObject({ outcome: 'done' });
    expect(await away()).toEqual([]);
  });

  it('writes the time away once, even when the same event comes again after its id is forgotten', async () => {
    const event = approved();
    const store = memoryKeyValue();
    const written = [
      {
        entity: E,
        person: userId,
        starts: new Date('2034-03-05T18:30:00Z'),
        ends: new Date('2034-03-07T18:30:00Z'),
      },
    ];
    expect(await deliver(event, store)).toMatchObject({ outcome: 'done' });
    expect(await away()).toEqual(written);
    // The same delivery again is a duplicate; one whose id is no longer kept runs the worker again.
    expect(await deliver(event, store)).toMatchObject({ outcome: 'duplicate' });
    expect(await deliver(event, memoryKeyValue())).toMatchObject({ outcome: 'done' });
    expect(await away()).toEqual(written);
  });
});

describe('the events that change the leave on the schedule', () => {
  const people = async () => (await away()).map((a) => a.person);
  /** Delivered twice, each time to a store that keeps no earlier id: the worker itself runs twice. */
  const twice = async (event: DeliveredEvent) => {
    for (let i = 0; i < 2; i += 1)
      expect(await deliver(event, memoryKeyValue())).toMatchObject({ outcome: 'done' });
  };
  const signIn = (person: string | null) =>
    asMigrator((m) => m`update employees set user_id = ${person} where id = ${employee}`);

  it('a sign-in corrected and taken away moves the row, in its own company alone', async () => {
    await twice(approved());
    const second = await createTestUser([{ entityId: E, roleKey: 'field_engineer' }], {
      name: 'Leave event second',
    });
    await signIn(second.id);
    await twice(signInChanged(OTHER));
    expect(await people()).toEqual([userId]);
    await twice(signInChanged());
    expect(await people()).toEqual([second.id]);
    await signIn(null);
    await twice(signInChanged());
    expect(await people()).toEqual([]);
    await signIn(userId);
    await twice(signInChanged());
    expect(await people()).toEqual([userId]);
  });

  it('a person who stops going on visits comes off the schedule, and back with the role', async () => {
    const setRole = (key: string) =>
      asMigrator(
        (m) => m`update user_entity_roles
                    set role_id = (select id from roles where key = ${key})
                  where user_id = ${userId} and entity_id = ${E}`,
      );
    await setRole('accounts');
    await twice(visitPeopleChanged(userId));
    expect(await people()).toEqual([]);
    await setRole('field_engineer');
    await twice(visitPeopleChanged(userId));
    expect(await people()).toEqual([userId]);
  });

  it('a person who goes on visits in another company brings the leave of this one, and takes it off', async () => {
    const setRole = (key: string, entityId: number) =>
      asMigrator(async (m) => {
        await m`delete from user_entity_roles where user_id = ${userId} and entity_id = ${entityId}`;
        await m`insert into user_entity_roles (id, user_id, entity_id, role_id, created_by)
                select ${newId()}, ${userId}, ${entityId}, id, ${userId} from roles where key = ${key}`;
      });
    await setRole('accounts', E);
    await setRole('field_engineer', OTHER);
    await twice(visitPeopleChanged(userId, OTHER));
    expect(await away()).toMatchObject([{ entity: E, person: userId }]);
    await setRole('accounts', OTHER);
    await twice(visitPeopleChanged(userId, OTHER));
    expect(await away()).toEqual([]);
    await setRole('field_engineer', E);
    await twice(visitPeopleChanged(userId));
    expect(await people()).toEqual([userId]);
  });

  it('leave cancelled takes the time away off, and a late approval event does not bring it back', async () => {
    const hr = await createTestUser([{ entityId: E, roleKey: 'hr_admin' }]);
    await executeCommand(
      principalFor('hr_admin', [E], { id: hr.id }),
      { entityIds: [E], requestId: newId() },
      withdrawLeave,
      { id: leave, lastDayKept: null, seenToDate: '2034-03-07', reason: 'The plans changed' },
    );
    await twice(changed());
    expect(await away()).toEqual([]);
    await twice(approved());
    expect(await away()).toEqual([]);
  });
});
