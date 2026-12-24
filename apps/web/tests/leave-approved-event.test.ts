import { newId, SYSTEM_WORKERS_PRINCIPAL_ID, type DeliveredEvent } from '@shakti/contracts';
import { asMigrator, closeDb, createTestUser, testTag } from '@shakti/db/testing';
import { memoryKeyValue, type KeyValue } from '@shakti/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deliverEvent } from '../src/workers/events/deliver';

// The delivery of hr.leave.approved (docs/03-roadmap-appendix/phase5.md §6.4) through the worker
// registry, on real Postgres: the approved leave becomes the person's time away once, in the
// event's company alone. The person and the leave are this file's own, in company 4 and in 2034,
// and are removed at the end.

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
