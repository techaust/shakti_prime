import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type NoticeBatchDto,
  type NotifyEventInput,
  type Principal,
} from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestMobileDevice,
  createTestTeam,
  createTestUser,
  principalFor,
  tierId,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import type { CommandContext } from '../../src/command/context';
import { runCommand } from '../../src/command/run-command';
import { notifyEvent, recordPush } from '../../src/commands/notifications/notify';
import { setNotificationSettings } from '../../src/commands/notifications/own';
import { pushTargetsOf } from '../../src/commands/notifications/write-notices';
import { istMinute } from '../../src/notifications/push-plan';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';

// F5 the field app's notices (docs/03-roadmap-appendix/phase4.md §9.2, docs/runs/phase4/
// f5-uploads-push.md points 6 and 7): a visit booked or cancelled told to its engineer or each of
// its crew, a turned-down quality check to the person who sent it, material on its way to the
// people on the project, each once; a live phone with a push token as a push target for these
// kinds only; a signed-out phone keeping no token; a token FCM says is gone forgotten, with no
// token in the audit row. Visits, checks and dispatches are written with the migrator connection
// in the states the events name (their own commands are J5's, J6's and D2's suites); company 2,
// company 1 the wrong one.

const E = 2;
const OTHER = 1;
const P = '01990000-0000-7000-8000-0000f5';
const fixed = (n: number) => `${P}${n.toString(16).padStart(6, '0')}`;
const PRICE_LIST = fixed(0x000001);
let serial = 0x000100;
const nextId = () => fixed((serial += 1));
/** A day far ahead, so no other suite's visit meets these. */
const START = '2097-05-12T04:30:00.000Z';
const LATER = '2097-05-13T04:30:00.000Z';

let teamId: string;
let pm: Principal;
let eng: Principal;
let crewA: Principal;
let crewB: Principal;
let stranger: Principal;
const workers = (entityIds: number[] = [E]): Principal => ({
  ...principalFor('system:workers', entityIds),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
});

function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ) as Promise<T>;
}

const notify = (input: NotifyEventInput, principal = workers()) =>
  run<NoticeBatchDto>(principal, notifyEvent, input);

async function removeRows(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      // The scheduling board and the slot finder read a company's first 200 engineers, so this file's
      // leave the company, and are never removed themselves: the audit trail names them.
      await tx`delete from user_entity_roles where entity_id = ${E} and user_id in
                 (select id from users where name in ('field notices field_engineer',
                   'field notices phone person', 'field notices quiet person'))`;
      const projects = tx`select id from projects where id::text like ${`${P}%`}`;
      await tx`delete from notifications where subject_id in (${projects})`;
      await tx`delete from schedule_slots where project_id in (${projects})`;
      await tx`delete from unavailability where id::text like ${`${P}%`}`;
      await tx`delete from qc_inspections where project_id in (${projects})`;
      await tx`delete from dispatches where id::text like ${`${P}%`}`;
      await tx`delete from crew_members where crew_id::text like ${`${P}%`}`;
      await tx`delete from crews where id::text like ${`${P}%`}`;
      await tx`delete from project_assignments where project_id in (${projects})`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from projects where id::text like ${`${P}%`}`;
      await tx`delete from sales_orders where price_list_id = ${PRICE_LIST}`;
      await tx`delete from account_entities where account_id::text like ${`${P}%`}`;
      await tx`delete from accounts where id::text like ${`${P}%`}`;
      await tx`delete from price_lists where id = ${PRICE_LIST}`;
    }),
  );
}

interface Project {
  id: string;
  orderId: string;
  stepId: string;
}

/** A project of company 2 on a confirmed order, with the people given on it. */
async function makeProject(people: Principal[]): Promise<Project> {
  const entityId = E;
  const account = nextId();
  const orderId = nextId();
  const id = nextId();
  const stepId = nextId();
  const owner = pm.id;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'farm', 'field notices suite customer', ${owner})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${nextId()}, ${account}, ${entityId}, ${owner}, ${teamId}, ${owner})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id, price_list_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total, round_off,
                 grand_total, confirmed_at, confirmed_by, created_by)
        values (${orderId}, ${entityId}, ${`F5/SO/2098-99/${orderId.slice(-6)}`}, '2098-99', ${account}, 'farm',
                ${tierId('dealer')}, ${PRICE_LIST}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(),
                ${owner}, ${owner})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme,
                 flow, owner_id, created_by)
        values (${id}, ${entityId}, ${`F5${String(entityId)}/PRJ/2098-99/${id.slice(-6)}`}, '2098-99',
                ${orderId}, ${account}, 'farmer_pumps', 'none', 'standard', ${owner}, ${owner})`;
      await tx`insert into project_milestones (id, entity_id, project_id, position, key)
        values (${stepId}, ${entityId}, ${id}, 1, 'install')`;
      for (const p of people) {
        await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
          values (${nextId()}, ${entityId}, ${id}, ${p.id}, ${owner})`;
      }
    }),
  );
  return { id, orderId, stepId };
}

/** A crew of company 2 with the members given, the first its lead. */
async function makeCrew(members: Principal[]): Promise<string> {
  const id = nextId();
  await asMigrator(async (m) => {
    await m`insert into crews (id, entity_id, name, lead_id, created_by)
      values (${id}, ${E}, ${`field notices suite crew ${id.slice(-8)}`}, ${members[0]?.id ?? ''}, ${pm.id})`;
    for (const p of members) {
      await m`insert into crew_members (id, entity_id, crew_id, person_id, created_by)
        values (${nextId()}, ${E}, ${id}, ${p.id}, ${pm.id})`;
    }
  });
  return id;
}

/** A visit to the project's step in the state given, for an engineer or a crew. */
async function makeSlot(
  project: Project,
  who: { engineerId: string } | { crewId: string },
  state: 'proposed' | 'confirmed' | 'cancelled',
  startsAt = START,
): Promise<string> {
  const id = nextId();
  const engineerId = 'engineerId' in who ? who.engineerId : null;
  const crewId = 'crewId' in who ? who.crewId : null;
  const confirmed = state === 'confirmed';
  await asMigrator(
    (
      m,
    ) => m`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, crew_id,
               starts_at, ends_at, state, proposed_by, confirmed_at, confirmed_by, cancel_reason, created_by)
      values (${id}, ${E}, ${project.id}, ${project.stepId}, ${engineerId}, ${crewId}, ${startsAt},
              ${new Date(new Date(startsAt).getTime() + 3_600_000).toISOString()}, ${state}, ${pm.id},
              ${confirmed ? new Date() : null}, ${confirmed ? pm.id : null},
              ${state === 'cancelled' ? 'customer away' : null}, ${pm.id})`,
  );
  return id;
}

/** A quality check of the project's step sent by `by`, in the state given. */
async function makeInspection(
  project: Project,
  by: Principal,
  state: 'submitted' | 'rejected',
): Promise<string> {
  const id = nextId();
  const decided = state === 'rejected';
  await asMigrator((m) =>
    m.begin(async (tx) => {
      // The checklist is J6's; the check needs only its id here.
      await tx`set local session_replication_role = replica`;
      await tx`insert into qc_inspections (id, entity_id, project_id, milestone_id, checklist_id, answers_json,
                 submitted_at, submitted_by, state, decided_at, decided_by, reject_reason)
        values (${id}, ${E}, ${project.id}, ${project.stepId}, ${nextId()}, '[]'::jsonb, now(), ${by.id},
                ${state}, ${decided ? new Date() : null}, ${decided ? pm.id : null},
                ${decided ? 'The earthing photo is blurred' : null})`;
    }),
  );
  return id;
}

let dispatchNo = 500_000_000 + Math.floor(Math.random() * 90_000_000);

/** A dispatch of the kind given that left its hub, for the order given (none for a transfer). */
async function makeDispatch(
  kind: 'delivery' | 'collect' | 'transfer',
  orderId: string | null,
): Promise<string> {
  const id = nextId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      // The hubs are D1's; the dispatch needs only their ids here.
      await tx`set local session_replication_role = replica`;
      await tx`insert into dispatches (id, entity_id, dispatch_no, kind, from_warehouse_id, to_warehouse_id,
                 sales_order_id, state, departed_at, consignment_value, created_by)
        values (${id}, ${E}, ${(dispatchNo += 1)}, ${kind}, ${nextId()},
                ${kind === 'transfer' ? nextId() : null}, ${orderId}, 'in_transit', now(),
                ${kind === 'transfer' ? null : 9000}, ${pm.id})`;
    }),
  );
  return id;
}

/** Who holds a notice of the kind about the project, by person. */
async function noticesOf(projectId: string, type: string): Promise<string[]> {
  const rows = await asMigrator(
    (m) => m<{ user_id: string }[]>`
      select user_id from notifications where subject_id = ${projectId} and type = ${type}
       order by user_id`,
  );
  return rows.map((r) => r.user_id);
}

async function phoneOf(userId: string, token: string): Promise<string> {
  const id = await createTestMobileDevice(userId);
  await asMigrator((m) => m`update mobile_devices set push_token = ${token} where id = ${id}`);
  return id;
}

async function tokenOf(deviceId: string): Promise<string | null> {
  const [row] = await asMigrator(
    (m) => m<{ push_token: string | null }[]>`
      select push_token from mobile_devices where id = ${deviceId}`,
  );
  return row?.push_token ?? null;
}

const sorted = (...ids: string[]) => [...ids].sort();

beforeAll(async () => {
  await removeRows();
  teamId = await createTestTeam(E, 'field notices suite team');
  const person = async (role: 'project_manager' | 'field_engineer') => {
    const user = await createTestUser([{ entityId: E, roleKey: role }], {
      name: `field notices ${role}`,
    });
    return principalFor(role, [E], { id: user.id });
  };
  pm = await person('project_manager');
  eng = await person('field_engineer');
  crewA = await person('field_engineer');
  crewB = await person('field_engineer');
  stranger = await person('field_engineer');
  await asMigrator(
    (m) => m`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
      values (${PRICE_LIST}, ${tierId('dealer')}, ${E}, 9305, '2090-01-01', now())`,
  );
});

afterAll(async () => {
  await removeRows();
  await closeDb();
});

describe('visit_assigned: a visit booked, told to its engineer or crew', () => {
  it('tells the engineer of a confirmed visit once per event, and again at a new time and back', async () => {
    const project = await makeProject([eng]);
    const slotId = await makeSlot(project, { engineerId: eng.id }, 'confirmed');
    const event = {
      event: 'projects.visit.booked',
      entityId: E,
      eventId: newId(),
      slotId,
      projectId: project.id,
      startsAt: START,
    } as const;
    const batch = await notify(event);
    expect(batch.notices.map((n) => [n.userId, n.type, n.subjectId])).toEqual([
      [eng.id, 'visit_assigned', project.id],
    ]);
    // The visit and its time, by which the notice ends; never a name or a place.
    expect(batch.notices[0]?.payload).toEqual({ slotId, startsAt: START });
    // Delivered again: no second notice.
    expect((await notify(event)).notices).toEqual([]);
    expect(await noticesOf(project.id, 'visit_assigned')).toEqual([eng.id]);
    // Moved to another day: the event of the old time tells nothing, the new one tells again.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        // As J5's move writes it; its guard on who moves a visit is J5's suite's.
        await tx`set local session_replication_role = replica`;
        await tx`update schedule_slots set starts_at = ${LATER},
                   ends_at = ${new Date(new Date(LATER).getTime() + 3_600_000).toISOString()}
                 where id = ${slotId}`;
      }),
    );
    expect((await notify({ ...event, eventId: newId() })).notices).toEqual([]);
    const moved = await notify({ ...event, eventId: newId(), startsAt: LATER });
    expect(moved.notices.map((n) => n.userId)).toEqual([eng.id]);
    expect(await noticesOf(project.id, 'visit_assigned')).toEqual([eng.id, eng.id]);
    // Moved back to the first time: a move of its own, told again.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update schedule_slots set starts_at = ${START},
                   ends_at = ${new Date(new Date(START).getTime() + 3_600_000).toISOString()}
                 where id = ${slotId}`;
      }),
    );
    const back = await notify({ ...event, eventId: newId() });
    expect(back.notices.map((n) => n.userId)).toEqual([eng.id]);
    expect(await noticesOf(project.id, 'visit_assigned')).toEqual([eng.id, eng.id, eng.id]);
  });

  it("tells each member of a crew's visit, and no one else", async () => {
    const project = await makeProject([crewA, crewB]);
    const crewId = await makeCrew([crewA, crewB]);
    const slotId = await makeSlot(project, { crewId }, 'confirmed');
    const batch = await notify({
      event: 'projects.visit.booked',
      entityId: E,
      eventId: newId(),
      slotId,
      projectId: project.id,
      startsAt: START,
    });
    expect(batch.notices.map((n) => n.userId).sort()).toEqual(sorted(crewA.id, crewB.id));
    expect(await noticesOf(project.id, 'visit_assigned')).not.toContain(stranger.id);
  });

  it('tells nothing of a visit only proposed, or of one cancelled since', async () => {
    const project = await makeProject([eng]);
    for (const state of ['proposed', 'cancelled'] as const) {
      const slotId = await makeSlot(project, { engineerId: eng.id }, state);
      const batch = await notify({
        event: 'projects.visit.booked',
        entityId: E,
        eventId: newId(),
        slotId,
        projectId: project.id,
        startsAt: START,
      });
      expect(batch.notices).toEqual([]);
    }
    expect(await noticesOf(project.id, 'visit_assigned')).toEqual([]);
  });
});

describe('visit_cancelled: a confirmed visit cancelled, told to its people', () => {
  it('tells the engineer once; a visit still on tells nothing', async () => {
    const project = await makeProject([eng]);
    const cancelled = await makeSlot(project, { engineerId: eng.id }, 'cancelled');
    const event = {
      event: 'projects.visit.cancelled',
      entityId: E,
      eventId: newId(),
      slotId: cancelled,
      projectId: project.id,
    } as const;
    expect((await notify(event)).notices.map((n) => [n.userId, n.type])).toEqual([
      [eng.id, 'visit_cancelled'],
    ]);
    expect((await notify({ ...event, eventId: newId() })).notices).toEqual([]);
    const on = await makeSlot(project, { engineerId: eng.id }, 'confirmed', LATER);
    expect((await notify({ ...event, eventId: newId(), slotId: on })).notices).toEqual([]);
    expect(await noticesOf(project.id, 'visit_cancelled')).toEqual([eng.id]);
  });
});

describe('people of a booked visit who changed: whoever it was taken from, whoever joined', () => {
  const change = (project: Project, slotId: string, left: Principal[], joined: Principal[] = []) =>
    ({
      event: 'projects.visit.people_changed',
      entityId: E,
      eventId: newId(),
      slotId,
      projectId: project.id,
      startsAt: START,
      left: left.map((p) => p.id),
      joined: joined.map((p) => p.id),
    }) as const;
  const told = (batch: NoticeBatchDto) => batch.notices.map((n) => [n.userId, n.type]).sort();

  it('tells whoever it was taken from in the words of a cancelled visit, once, and nobody still on it', async () => {
    const project = await makeProject([eng, crewA]);
    const slotId = await makeSlot(project, { engineerId: crewA.id }, 'confirmed');
    const event = change(project, slotId, [eng]);
    const batch = await notify(event);
    expect(told(batch)).toEqual([[eng.id, 'visit_cancelled']]);
    // No name, place or hour on the phone's lock screen, and the project is what it opens.
    expect(batch.notices[0]).toMatchObject({ payload: {}, subjectId: project.id });
    expect((await notify(event)).notices).toEqual([]);
    expect((await notify(change(project, slotId, [crewA]))).notices).toEqual([]);
    // Taken away a second time, after it was given back, it is another event and told again.
    expect(told(await notify(change(project, slotId, [eng])))).toEqual([
      [eng.id, 'visit_cancelled'],
    ]);
  });

  it('tells whoever joined with their crew while it stands at that hour, and nobody who left since', async () => {
    const project = await makeProject([crewA, crewB]);
    const crewId = await makeCrew([crewA, crewB]);
    const slotId = await makeSlot(project, { crewId }, 'confirmed');
    expect(told(await notify(change(project, slotId, [], [crewB, stranger])))).toEqual([
      [crewB.id, 'visit_assigned'],
    ]);
    const kept = await makeSlot(project, { crewId }, 'proposed', LATER);
    expect(
      (await notify({ ...change(project, kept, [], [crewB]), startsAt: LATER })).notices,
    ).toEqual([]);
    // Moved since: its own booking tells the crew of the hour it has now.
    expect(
      (await notify({ ...change(project, slotId, [], [crewB]), startsAt: LATER })).notices,
    ).toEqual([]);
  });

  it('tells whoever joined once, when the booking is handled only after they joined', async () => {
    const project = await makeProject([crewA, crewB]);
    const crewId = await makeCrew([crewA, crewB]);
    const slotId = await makeSlot(project, { crewId }, 'confirmed');
    const booked = {
      event: 'projects.visit.booked',
      entityId: E,
      slotId,
      projectId: project.id,
      startsAt: START,
    } as const;
    /** The event of a crew somebody joined, as its command left it for the queue. */
    const joins = async (minutesAgo: number) => {
      const event = change(project, slotId, [], [crewB]);
      await asMigrator(
        (m) => m`insert into outbox_events
                   (id, entity_id, aggregate_type, aggregate_id, type, payload_json, created_at)
                 values (${event.eventId}, ${E}, 'schedule_slot', ${slotId}, ${event.event},
                         ${m.json({ v: 1 })}, now() - ${`${String(minutesAgo)} minutes`}::interval)`,
      );
      return event;
    };
    const joined = await joins(1);
    // The booking told everybody who was on it by then, the one who joined among them.
    expect(told(await notify({ ...booked, eventId: newId() }))).toEqual(
      [crewA.id, crewB.id].sort().map((id) => [id, 'visit_assigned']),
    );
    expect((await notify(joined)).notices).toEqual([]);
    // Taken off and put back later, they are told: what they had heard was before that.
    expect(told(await notify(await joins(-1)))).toEqual([[crewB.id, 'visit_assigned']]);
  });

  it('tells nobody who no longer works here', async () => {
    const user = await createTestUser([{ entityId: OTHER, roleKey: 'field_engineer' }], {
      name: 'field notices phone person',
    });
    const project = await makeProject([]);
    const slotId = await makeSlot(project, { engineerId: eng.id }, 'confirmed');
    const gone = principalFor('field_engineer', [OTHER], { id: user.id });
    expect((await notify(change(project, slotId, [gone]))).notices).toEqual([]);
  });
});

describe('visit_person_away: leave approved over a visit, told to whoever looks after the project', () => {
  it('tells its owner once a visit and leave, and names nobody', async () => {
    const project = await makeProject([eng]);
    const slotId = await makeSlot(project, { engineerId: eng.id }, 'confirmed');
    // The time away the platform writes for a leave, over the visit.
    const away = async () => {
      const id = nextId();
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind, created_by)
            values (${id}, ${E}, ${eng.id}, ${START}, ${LATER}, 'leave', ${pm.id})`;
        }),
      );
      return id;
    };
    const event = {
      event: 'projects.visit.person_away',
      entityId: E,
      eventId: newId(),
      slotId,
      projectId: project.id,
      awayId: await away(),
    } as const;
    const batch = await notify(event);
    expect(batch.notices.map((n) => [n.userId, n.type, n.subjectId, n.payload])).toEqual([
      [pm.id, 'visit_person_away', project.id, {}],
    ]);
    expect((await notify({ ...event, eventId: newId() })).notices).toEqual([]);
    expect((await notify({ ...event, awayId: await away() })).notices).toHaveLength(1);
    expect(await noticesOf(project.id, 'visit_person_away')).toEqual([pm.id, pm.id]);
  });
});

describe('qc_rejected: a turned-down check, told to the person who sent it', () => {
  it('tells the submitter on the project once; not one off the project, nor a check still waiting', async () => {
    const project = await makeProject([eng]);
    const rejected = await makeInspection(project, eng, 'rejected');
    const event = {
      event: 'projects.qc.rejected',
      entityId: E,
      eventId: newId(),
      inspectionId: rejected,
    } as const;
    expect((await notify(event)).notices.map((n) => [n.userId, n.type, n.subjectId])).toEqual([
      [eng.id, 'qc_rejected', project.id],
    ]);
    expect((await notify({ ...event, eventId: newId() })).notices).toEqual([]);
    const offProject = await makeProject([eng]);
    const byStranger = await makeInspection(offProject, stranger, 'rejected');
    expect(
      (await notify({ ...event, eventId: newId(), inspectionId: byStranger })).notices,
    ).toEqual([]);
    const waiting = await makeInspection(offProject, eng, 'submitted');
    expect((await notify({ ...event, eventId: newId(), inspectionId: waiting })).notices).toEqual(
      [],
    );
  });
});

describe('material_dispatched: a delivery left its hub, told to the people on the project', () => {
  it('tells everyone on the project once; a collection, a transfer or an order with no project tell no one', async () => {
    const project = await makeProject([eng, crewA]);
    const delivery = await makeDispatch('delivery', project.orderId);
    const event = {
      event: 'inventory.dispatch.departed',
      entityId: E,
      eventId: newId(),
      dispatchId: delivery,
    } as const;
    expect((await notify(event)).notices.map((n) => n.userId).sort()).toEqual(
      sorted(eng.id, crewA.id),
    );
    expect((await notify({ ...event, eventId: newId() })).notices).toEqual([]);
    for (const other of [
      await makeDispatch('collect', project.orderId),
      await makeDispatch('transfer', null),
      await makeDispatch('delivery', nextId()),
    ]) {
      expect((await notify({ ...event, eventId: newId(), dispatchId: other })).notices).toEqual([]);
    }
    expect(await noticesOf(project.id, 'material_dispatched')).toEqual(sorted(eng.id, crewA.id));
  });
});

describe('material_dispatched: a cancelled project of the order', () => {
  it('is not told; only the people on the live project are', async () => {
    const cancelled = await makeProject([crewB]);
    const account = nextId();
    await asMigrator(async (m) => {
      // Past `projects_guard`, which lets only a command move a project (as dcr-loan-gates does).
      await m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update projects set state = 'cancelled', cancel_reason = 'drafted again'
                 where id = ${cancelled.id}`;
      });
      const [order] = await m<{ account_id: string }[]>`
        select account_id from sales_orders where id = ${cancelled.orderId}`;
      const live = nextId();
      await m`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                 scheme, flow, owner_id, created_by)
        values (${live}, ${E}, ${`F5${String(E)}/PRJ/2098-99/${live.slice(-6)}`}, '2098-99',
                ${cancelled.orderId}, ${order?.account_id ?? account}, 'farmer_pumps', 'none',
                'standard', ${pm.id}, ${pm.id})`;
      await m`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        values (${nextId()}, ${E}, ${live}, ${eng.id}, ${pm.id})`;
    });
    const delivery = await makeDispatch('delivery', cancelled.orderId);
    const told = await notify({
      event: 'inventory.dispatch.departed',
      entityId: E,
      eventId: newId(),
      dispatchId: delivery,
    });
    expect(told.notices.map((n) => n.userId)).toEqual([eng.id]);
    expect(await noticesOf(cancelled.id, 'material_dispatched')).toEqual([]);
  });
});

describe('the other company', () => {
  it("tells nothing of company 2's visit to company 1's worker, and refuses company 2 to it", async () => {
    const project = await makeProject([eng]);
    const slotId = await makeSlot(project, { engineerId: eng.id }, 'confirmed');
    const event = {
      event: 'projects.visit.booked',
      entityId: OTHER,
      eventId: newId(),
      slotId,
      projectId: project.id,
      startsAt: START,
    } as const;
    expect((await notify(event, workers([OTHER]))).notices).toEqual([]);
    await expect(notify({ ...event, entityId: E }, workers([OTHER]))).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(await noticesOf(project.id, 'visit_assigned')).toEqual([]);
  });

  it('refuses the definers to a person, however they are called', async () => {
    const project = await makeProject([eng]);
    const slotId = await makeSlot(project, { engineerId: eng.id }, 'confirmed');
    for (const query of [
      sql`select * from app.notice_phone_targets(${E}::smallint, ${`{${eng.id}}`}::uuid[])`,
      sql`select app.forget_phone_push_tokens(${E}::smallint, '{any}'::text[])`,
      sql`select * from app.notice_visit_people(${E}::smallint, ${slotId}::uuid)`,
      sql`select * from app.notice_qc_submitter(${E}::smallint, ${slotId}::uuid)`,
      sql`select * from app.notice_dispatch_project_people(${E}::smallint, ${slotId}::uuid)`,
    ]) {
      await expect(asPrincipal(pm, ({ tx }) => tx.execute(query))).rejects.toThrow();
    }
  });
});

describe("the phones' push tokens", () => {
  it("are targets for the field app's kinds only, from live phones only", async () => {
    const person = await createTestUser([{ entityId: E, roleKey: 'field_engineer' }], {
      name: 'field notices phone person',
    });
    const live = `field-notices-live-${newId()}`;
    await phoneOf(person.id, live);
    const expired = await phoneOf(person.id, `field-notices-expired-${newId()}`);
    await asMigrator(
      (m) => m`update mobile_devices set refresh_expires_at = now() - interval '1 minute'
                where id = ${expired}`,
    );
    const revoked = await phoneOf(person.id, `field-notices-revoked-${newId()}`);
    await asMigrator(
      (m) => m`update mobile_devices set revoked_at = now(), revoked_reason = 'signed_out'
                where id = ${revoked}`,
    );
    // Signed out, the phone keeps no token, whoever signed it out.
    expect(await tokenOf(revoked)).toBeNull();
    const targets = await asPrincipal(workers(), (ctx) =>
      pushTargetsOf(
        ctx as unknown as CommandContext,
        E,
        [person.id],
        ['visit_assigned', 'lead_assigned'],
      ),
    );
    expect(targets.for(person.id, 'visit_assigned')).toEqual([{ phoneToken: live }]);
    expect(targets.for(person.id, 'lead_assigned')).toEqual([]);
    // A batch of an office kind alone reads no phone at all.
    const office = await asPrincipal(workers(), (ctx) =>
      pushTargetsOf(ctx as unknown as CommandContext, E, [person.id], ['lead_assigned']),
    );
    expect(office.for(person.id, 'visit_assigned')).toEqual([]);
    // Another company's worker reaches no phone of a person outside it.
    const other = await asPrincipal(workers([OTHER]), (ctx) =>
      pushTargetsOf(ctx as unknown as CommandContext, OTHER, [person.id], ['visit_assigned']),
    );
    expect(other.for(person.id, 'visit_assigned')).toEqual([]);
  });

  it("hold the person's quiet hours and the kind's push switch, as browsers do", async () => {
    const user = await createTestUser([{ entityId: E, roleKey: 'field_engineer' }], {
      name: 'field notices quiet person',
    });
    const person = principalFor('field_engineer', [E], { id: user.id });
    await phoneOf(user.id, `field-notices-quiet-${newId()}`);
    const project = await makeProject([person]);
    const booked = async () => {
      const slotId = await makeSlot(project, { engineerId: user.id }, 'confirmed', LATER);
      const batch = await notify({
        event: 'projects.visit.booked',
        entityId: E,
        eventId: newId(),
        slotId,
        projectId: project.id,
        startsAt: LATER,
      });
      return batch.notices[0];
    };
    // Quiet hours around now, in IST: written, held, and no phone named to the sender.
    const minute = istMinute(new Date());
    const at = (m: number) => {
      const v = (m + 1440) % 1440;
      return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
    };
    await run(person, setNotificationSettings, {
      types: [],
      quietFrom: at(minute - 60),
      quietTo: at(minute + 60),
    });
    expect(await booked()).toMatchObject({ push: 'held', targets: [] });
    // The kind's push switched off: written, not pushed.
    await run(person, setNotificationSettings, {
      types: [{ type: 'visit_assigned', inApp: true, push: false }],
      quietFrom: null,
      quietTo: null,
    });
    expect(await booked()).toMatchObject({ push: 'off', targets: [] });
    // Both back: the phone is the target.
    await run(person, setNotificationSettings, {
      types: [{ type: 'visit_assigned', inApp: true, push: true }],
      quietFrom: null,
      quietTo: null,
    });
    const sent = await booked();
    expect(sent?.push).toBe('send');
    expect(sent?.targets).toHaveLength(1);
  });

  it('a notice of a phone kind goes to the live phone; a token FCM says is gone is forgotten, never audited', async () => {
    const project = await makeProject([crewB]);
    const token = `field-notices-gone-${newId()}`;
    const device = await phoneOf(crewB.id, token);
    const otherToken = `field-notices-other-${newId()}`;
    const otherPerson = await createTestUser([{ entityId: OTHER, roleKey: 'field_engineer' }]);
    const otherDevice = await phoneOf(otherPerson.id, otherToken);
    const slotId = await makeSlot(project, { engineerId: crewB.id }, 'confirmed', LATER);
    const batch = await notify({
      event: 'projects.visit.booked',
      entityId: E,
      eventId: newId(),
      slotId,
      projectId: project.id,
      startsAt: LATER,
    });
    const [notice] = batch.notices;
    expect(notice?.push).toBe('send');
    expect(notice?.targets).toEqual([{ phoneToken: token }]);
    const requestId = newId();
    const recorded = await withRequestContext(workers(), { requestId }, (context) =>
      runCommand(
        recordPush,
        { context, audit, outbox },
        {
          entityId: E,
          outcomes: [{ noticeId: notice?.id ?? '', push: 'failed' }],
          gone: [],
          delivered: [],
          // The other company's person's token is not this company's to forget.
          goneTokens: [token, otherToken],
        },
      ),
    );
    expect(recorded).toEqual({ recorded: 1, removed: 1 });
    expect(await tokenOf(device)).toBeNull();
    expect(await tokenOf(otherDevice)).toBe(otherToken);
    const rows = await asMigrator(
      (m) => m<{ text: string }[]>`
        select (coalesce(input_json::text, '') || coalesce(after_json::text, '')) as text
          from audit_logs where request_id = ${requestId}`,
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.text).not.toContain(token);
      expect(row.text).not.toContain(otherToken);
    }
  });
});
