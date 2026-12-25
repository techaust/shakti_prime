import {
  AGENT_PRINCIPAL_IDS,
  newId,
  ORCHESTRATOR_ACTION_TYPES,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type AgentRunDto,
  type CancelForOrderDto,
  type NoticeBatchDto,
  type Principal,
  type ScheduleSlotDto,
  type VisitsToComeDto,
} from '@shakti/contracts';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  principalFor,
  tierId,
  whatsappCustomer,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { agentPrincipal } from '../../src/ai/runtime';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { recordAgentRun } from '../../src/commands/agents/record-run';
import { notifyEvent } from '../../src/commands/notifications/notify';
import { cancelForOrder } from '../../src/commands/projects/cancel-for-order';
import {
  cancelProject,
  completeProject,
  holdProject,
} from '../../src/commands/projects/move-project';
import {
  cancelSlot,
  confirmSlot,
  moveSlot,
  proposeSlot,
} from '../../src/commands/projects/schedule-slots';
import { cancelSubsidy, creditSubsidy } from '../../src/commands/projects/subsidy-flow';
import { bookVisit } from '../../src/commands/projects/visit-book';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { visitsToCome } from '../../src/queries/projects/project-visits';
import { heldCommand, meets } from '../held-command';
import { asShownNow } from '../schedule-shown';

// The end of a project cancels its visits still to come (docs/runs/phase7/fu-visits-end.md point
// 1), on real Postgres: each way a project ends, by a person or by the platform, against visits in
// every state, who is told and how often; and a visit saved at the same moment as the end, in both
// orders, with two transactions really open. Projects are made in company 3 with the migrator
// connection, each with a customer of its own; visits are far ahead, each test with its own
// engineer, so no other suite's meet them. Every name and number here is made up.
const E = 3;
const DAY_MS = 86_400_000;

let manager: Principal;
let executive: Principal;
const workers = (): Principal => ({
  ...principalFor('system:workers', [E]),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
  kind: 'system',
});

function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(
    principal,
    async (context) =>
      (await runCommand(
        command,
        { context, audit, outbox, hosted: false },
        await asShownNow(command, input),
      )) as T,
  );
}

async function person(role: 'project_manager' | 'field_engineer'): Promise<Principal> {
  const user = await createTestUser([{ entityId: E, roleKey: role }], {
    name: `project end suite ${role}`,
  });
  return principalFor(role, [E], { id: user.id });
}

interface Project {
  projectId: string;
  orderId: string;
  /** The survey step of a standard project; null for a PM Surya Ghar one. */
  stepId: string | null;
}

/**
 * A project of company 3 for a customer of its own: standard, with its two steps open (or done),
 * or PM Surya Ghar with its subsidy flow at `stage`.
 */
async function makeProject(
  options: { flow?: 'standard' | 'surya_ghar'; stage?: string; stepsDone?: boolean } = {},
): Promise<Project> {
  const flow = options.flow ?? 'standard';
  const c = await whatsappCustomer(E);
  const orderId = newId();
  const projectId = newId();
  const stepId = flow === 'standard' ? newId() : null;
  const done = options.stepsDone === true;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                 round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${orderId}, ${E}, ${`PE/SO/2098-99/${orderId.slice(-8)}`}, '2098-99', ${c.accountId},
                'farm', ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(),
                ${manager.id}, ${manager.id})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                 scheme, flow, state, owner_id, created_at, state_changed_at, created_by)
        values (${projectId}, ${E}, ${`PE/PRJ/2098-99/${projectId.slice(-8)}`}, '2098-99', ${orderId},
                ${c.accountId}, ${flow === 'standard' ? 'farmer_pumps' : 'residential_rooftop'},
                ${flow === 'standard' ? 'none' : 'pm_surya_ghar'}, ${flow}, 'active', ${manager.id},
                now() - interval '20 days', now() - interval '20 days', ${manager.id})`;
      if (stepId !== null) {
        const doneAt = done ? new Date() : null;
        await tx`insert into project_milestones (id, entity_id, project_id, position, key, state, done_at, done_by)
          values (${stepId}, ${E}, ${projectId}, 1, 'survey', ${done ? 'done' : 'open'}, ${doneAt},
                  ${done ? manager.id : null}),
                 (${newId()}, ${E}, ${projectId}, 2, 'install', ${done ? 'done' : 'open'}, ${doneAt},
                  ${done ? manager.id : null})`;
      } else {
        await tx`insert into subsidy_applications (id, entity_id, project_id, state, created_by)
          values (${newId()}, ${E}, ${projectId}, ${options.stage ?? 'survey'}, ${manager.id})`;
      }
    }),
  );
  return { projectId, orderId, stepId };
}

/** A crew of company 3 with two engineers of its own. */
async function makeCrew(): Promise<{ crewId: string; members: Principal[] }> {
  const members = [await person('field_engineer'), await person('field_engineer')];
  const crewId = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into crews (id, entity_id, name, lead_id, created_by)
        values (${crewId}, ${E}, ${`project end ${crewId.slice(-12)}`}, ${members[0]?.id ?? ''}, ${manager.id})`;
      for (const member of members) {
        await tx`insert into crew_members (id, entity_id, crew_id, person_id, created_by)
          values (${newId()}, ${E}, ${crewId}, ${member.id}, ${manager.id})`;
      }
    }),
  );
  return { crewId, members };
}

type SlotState = 'proposed' | 'confirmed' | 'done' | 'cancelled';

/** A visit of the project as it stands in the records, starting `inMs` from now, an hour long. */
async function makeSlot(
  project: Project,
  who: { engineerId: string } | { crewId: string },
  state: SlotState,
  inMs: number,
): Promise<string> {
  const id = newId();
  const startsAt = new Date(Date.now() + inMs);
  const booked = state === 'confirmed' || state === 'done';
  await asMigrator(
    (
      m,
    ) => m`insert into schedule_slots (id, entity_id, project_id, milestone_id, subsidy_stage, engineer_id,
             crew_id, starts_at, ends_at, state, proposed_by, confirmed_at, confirmed_by, done_at, done_by,
             cancel_reason, created_by)
      values (${id}, ${E}, ${project.projectId}, ${project.stepId},
              ${project.stepId === null ? 'survey' : null},
              ${'engineerId' in who ? who.engineerId : null}, ${'crewId' in who ? who.crewId : null},
              ${startsAt}, ${new Date(startsAt.getTime() + 3_600_000)}, ${state}, ${manager.id},
              ${booked ? new Date() : null}, ${booked ? manager.id : null},
              ${state === 'done' ? new Date() : null}, ${state === 'done' ? manager.id : null},
              ${state === 'cancelled' ? 'customer away' : null}, ${manager.id})`,
  );
  return id;
}

interface SlotNow {
  state: string;
  cancel_reason: string | null;
  confirmed_by: string | null;
  updated_by: string | null;
}

async function slotNow(id: string): Promise<SlotNow | undefined> {
  const [row] = await asMigrator(
    (m) => m<SlotNow[]>`select state, cancel_reason, confirmed_by::text as confirmed_by,
                               updated_by::text as updated_by from schedule_slots where id = ${id}`,
  );
  return row && { ...row };
}

/** The project's visits that still send someone to the site. */
async function liveVisits(project: Project): Promise<string[]> {
  const rows = await asMigrator(
    (m) => m<{ id: string }[]>`select id::text as id from schedule_slots
      where project_id = ${project.projectId} and state in ('proposed', 'confirmed')
        and starts_at > now()`,
  );
  return rows.map((r) => r.id);
}

async function projectState(project: Project): Promise<string | undefined> {
  const [row] = await asMigrator(
    (m) => m<{ state: string }[]>`select state from projects where id = ${project.projectId}`,
  );
  return row?.state;
}

async function cancelledEvents(slotIds: readonly string[]) {
  return asOutboxPublisher(
    (p) => p<{ id: string; slot_id: string; payload: Record<string, unknown> }[]>`
      select id::text as id, aggregate_id::text as slot_id, payload_json as payload
        from outbox_events
       where type = 'projects.visit.cancelled' and aggregate_id = any(${[...slotIds]}::text[])`,
  );
}

/** The audit rows the end of a project left on a visit. */
async function endAudits(slotId: string, command: string) {
  const rows = await asMigrator(
    (m) => m<{ actor: string; before: unknown; after: unknown }[]>`
      select actor_principal_id::text as actor, before_json as before, after_json as after
        from audit_logs where aggregate_id = ${slotId} and command = ${command}`,
  );
  return rows.map((r) => ({ ...r }));
}

/** Delivers a visit's cancellation to the notices' worker, as often as asked. */
async function deliver(events: Awaited<ReturnType<typeof cancelledEvents>>, times: number) {
  for (let i = 0; i < times; i += 1) {
    for (const event of events) {
      await run<NoticeBatchDto>(workers(), notifyEvent, {
        event: 'projects.visit.cancelled',
        entityId: E,
        eventId: event.id,
        slotId: event.slot_id,
        projectId: event.payload.projectId,
      });
    }
  }
}

async function toldOf(project: Project): Promise<string[]> {
  const rows = await asMigrator(
    (m) => m<{ user_id: string }[]>`select user_id::text as user_id from notifications
      where type = 'visit_cancelled' and subject_id = ${project.projectId}`,
  );
  return rows.map((r) => r.user_id).sort();
}

async function cancelOrder(project: Project): Promise<void> {
  await asMigrator(
    (m) => m`update sales_orders set state = 'cancelled', cancel_reason = 'project end suite'
              where id = ${project.orderId}`,
  );
}

const ref = (project: Project) => ({ entityId: E, projectId: project.projectId });

/** Every way a project ends, with the project it starts from. */
const WAYS: readonly {
  name: string;
  command: string;
  make: () => Promise<Project>;
  end: (project: Project, seenVisits?: VisitsToComeDto) => Promise<unknown>;
  by: () => Principal;
  state: 'cancelled' | 'completed';
}[] = [
  {
    name: 'a standard project cancelled',
    command: 'projects.project.cancel',
    make: () => makeProject(),
    end: (p, seenVisits) =>
      run(manager, cancelProject, { ...ref(p), reason: 'The customer left', seenVisits }),
    by: () => manager,
    state: 'cancelled',
  },
  {
    name: 'a standard project on hold, then cancelled',
    command: 'projects.project.cancel',
    make: async () => {
      const p = await makeProject();
      await run(manager, holdProject, { ...ref(p), reason: 'Waiting for the roof' });
      return p;
    },
    end: (p, seenVisits) =>
      run(manager, cancelProject, { ...ref(p), reason: 'The customer left', seenVisits }),
    by: () => manager,
    state: 'cancelled',
  },
  {
    name: 'a standard project completed',
    command: 'projects.project.complete',
    make: () => makeProject({ stepsDone: true }),
    end: (p, seenVisits) => run(manager, completeProject, { ...ref(p), seenVisits }),
    by: () => manager,
    state: 'completed',
  },
  {
    name: 'a PM Surya Ghar project cancelled',
    command: 'projects.subsidy.cancel',
    make: () => makeProject({ flow: 'surya_ghar' }),
    end: (p, seenVisits) =>
      run(manager, cancelSubsidy, { ...ref(p), reason: 'The customer left', seenVisits }),
    by: () => manager,
    state: 'cancelled',
  },
  {
    name: 'a PM Surya Ghar project whose subsidy was credited',
    command: 'projects.subsidy.credit',
    make: () => makeProject({ flow: 'surya_ghar', stage: 'dbt_tracking' }),
    end: (p, seenVisits) =>
      run(manager, creditSubsidy, { ...ref(p), creditedOn: '2026-11-29', seenVisits }),
    by: () => manager,
    state: 'completed',
  },
  {
    name: 'a project whose order was cancelled, by the platform',
    command: 'projects.project.cancel_for_order',
    make: () => makeProject(),
    end: async (p) => {
      await cancelOrder(p);
      return run<CancelForOrderDto>(workers(), cancelForOrder, {
        entityId: E,
        orderId: p.orderId,
      });
    },
    by: workers,
    state: 'cancelled',
  },
];

beforeAll(async () => {
  manager = await person('project_manager');
  executive = await createTestPrincipal('executive', [E]);
});

afterAll(async () => {
  await asMigrator(
    (m) => m`delete from agent_configs where agent = 'agent:orchestrator' and entity_id = ${E}`,
  );
  await closeDb();
});

describe('every way a project ends cancels its visits still to come', () => {
  it.each(WAYS)('$name', async (way) => {
    const project = await way.make();
    const other = await makeProject();
    const engineer = await person('field_engineer');
    const proposedTo = await person('field_engineer');
    const crew = await makeCrew();
    const at = { engineerId: engineer.id };
    const proposed = await makeSlot(
      project,
      { engineerId: proposedTo.id },
      'proposed',
      200 * DAY_MS,
    );
    const confirmed = await makeSlot(project, at, 'confirmed', 201 * DAY_MS);
    const crewVisit = await makeSlot(project, { crewId: crew.crewId }, 'confirmed', 202 * DAY_MS);
    const kept: [string, SlotState][] = [
      [await makeSlot(project, at, 'done', -3 * DAY_MS), 'done'],
      [await makeSlot(project, at, 'cancelled', 203 * DAY_MS), 'cancelled'],
      // Its time has come or passed: it can still be recorded done.
      [await makeSlot(project, at, 'confirmed', -2 * DAY_MS), 'confirmed'],
      [await makeSlot(project, at, 'confirmed', -30 * 60_000), 'confirmed'],
      [await makeSlot(project, at, 'proposed', -DAY_MS), 'proposed'],
      [await makeSlot(other, at, 'confirmed', 204 * DAY_MS), 'confirmed'],
    ];
    const before = new Map<string, SlotNow | undefined>();
    for (const [id] of kept) before.set(id, await slotNow(id));

    await way.end(project);
    expect(await projectState(project)).toBe(way.state);

    const actor = way.by().id;
    const reason = way.state === 'cancelled' ? 'project_cancelled' : 'project_completed';
    for (const id of [proposed, confirmed, crewVisit]) {
      expect(await slotNow(id)).toEqual({
        state: 'cancelled',
        cancel_reason: reason,
        confirmed_by: null,
        updated_by: actor,
      });
    }
    for (const [id, state] of kept) {
      expect(await slotNow(id)).toEqual(before.get(id));
      expect((await slotNow(id))?.state).toBe(state);
      expect(await endAudits(id, way.command)).toEqual([]);
    }

    // One audit row each, by whoever ended the project; a confirmed one keeps who confirmed it.
    expect(await endAudits(proposed, way.command)).toEqual([
      { actor, before: { slotState: 'proposed' }, after: { slotState: 'cancelled' } },
    ]);
    for (const id of [confirmed, crewVisit]) {
      expect(await endAudits(id, way.command)).toEqual([
        {
          actor,
          before: {
            slotState: 'confirmed',
            confirmedAt: expect.any(String) as unknown,
            confirmedById: manager.id,
          },
          after: { slotState: 'cancelled' },
        },
      ]);
    }

    // The people of the two confirmed visits are told, once each, however often it is delivered.
    const all = [proposed, confirmed, crewVisit, ...kept.map(([id]) => id)];
    const events = await cancelledEvents(all);
    expect(events.map((e) => e.slot_id).sort()).toEqual([confirmed, crewVisit].sort());
    for (const event of events) {
      expect(event.payload).toMatchObject({ projectId: project.projectId, v: 1 });
    }
    // One of them lists both by start, for the customer's one message.
    expect(
      events.map((e) => (e.payload.visits as { slotId: string }[]).map((v) => v.slotId)).sort(),
    ).toEqual([[], [confirmed, crewVisit]]);
    await deliver(events, 2);
    expect(await toldOf(project)).toEqual([engineer.id, ...crew.members.map((m) => m.id)].sort());
    expect(await toldOf(other)).toEqual([]);
  });

  it('a second delivery of the cancelled order cancels and tells nothing more', async () => {
    const project = await makeProject();
    const engineer = await person('field_engineer');
    const slot = await makeSlot(project, { engineerId: engineer.id }, 'confirmed', 210 * DAY_MS);
    await cancelOrder(project);
    const close = () =>
      run<CancelForOrderDto>(workers(), cancelForOrder, { entityId: E, orderId: project.orderId });
    expect(await close()).toMatchObject({ outcome: 'cancelled' });
    expect(await close()).toEqual({ outcome: 'none' });
    expect(await cancelledEvents([slot])).toHaveLength(1);
    expect(await endAudits(slot, 'projects.project.cancel_for_order')).toHaveLength(1);
  });

  it('a project kept for its cancelled order, or put on hold, keeps its visits', async () => {
    const engineer = await person('field_engineer');
    const kept = await makeProject({ flow: 'surya_ghar' });
    const keptVisit = await makeSlot(kept, { engineerId: engineer.id }, 'confirmed', 211 * DAY_MS);
    await cancelOrder(kept);
    expect(
      await run<CancelForOrderDto>(workers(), cancelForOrder, {
        entityId: E,
        orderId: kept.orderId,
      }),
    ).toMatchObject({ outcome: 'kept' });
    const held = await makeProject();
    const heldVisit = await makeSlot(held, { engineerId: engineer.id }, 'confirmed', 212 * DAY_MS);
    await run(manager, holdProject, { ...ref(held), reason: 'Waiting for the roof' });
    for (const id of [keptVisit, heldVisit]) {
      expect(await slotNow(id)).toMatchObject({ state: 'confirmed', cancel_reason: null });
    }
    expect(await cancelledEvents([keptVisit, heldVisit])).toEqual([]);
  });

  it('is no correction of the Orchestrator, whose proposed visit goes with the project', async () => {
    const visit = ORCHESTRATOR_ACTION_TYPES.visit;
    await asMigrator(async (m) => {
      await m`delete from agent_configs where agent = 'agent:orchestrator' and entity_id = ${E}`;
      await m`insert into agent_configs (id, agent, action_type, entity_id, autonomy, created_by)
              values (${newId()}, 'agent:orchestrator', ${visit}, ${E}, 'automatic', ${executive.id})`;
    });
    const project = await makeProject();
    const engineer = await person('field_engineer');
    const acted = await run<AgentRunDto>(agentPrincipal('agent:orchestrator', E), recordAgentRun, {
      entityId: E,
      agent: 'agent:orchestrator',
      purpose: 'project_orchestration',
      actionType: visit,
      model: null,
      tokensIn: 0,
      tokensOut: 0,
      costPaise: 0,
      durationMs: 10,
      ended: 'completed',
      proposal: {
        input: {
          entityId: E,
          projectId: project.projectId,
          milestoneId: project.stepId,
          engineerId: engineer.id,
          startsAt: '2096-09-01T04:30:00.000Z',
          endsAt: '2096-09-01T06:30:00.000Z',
        },
        subjectType: 'project',
        subjectId: project.projectId,
      },
    });
    expect(acted.outcome).toBe('acted');
    await run(manager, cancelProject, { ...ref(project), reason: 'The customer left' });
    const [slot] = await asMigrator(
      (m) => m<{ state: string; proposed_by: string }[]>`
        select state, proposed_by::text as proposed_by from schedule_slots
         where project_id = ${project.projectId}`,
    );
    expect(slot).toMatchObject({
      state: 'cancelled',
      proposed_by: AGENT_PRINCIPAL_IDS['agent:orchestrator'],
    });
    const [action] = await asMigrator(
      (m) => m<{ reversed: boolean }[]>`select reversed_at is not null as reversed
        from agent_actions where id = ${acted.actionId}`,
    );
    expect(action?.reversed).toBe(false);
    const [setting] = await asMigrator(
      (m) => m<{ autonomy: string }[]>`select autonomy from agent_configs
        where agent = 'agent:orchestrator' and entity_id = ${E} and action_type = ${visit}`,
    );
    expect(setting?.autonomy).toBe('automatic');
  });
});

/** What the question before an end says of the project's visits, as `who` reads it now. */
const question = (project: Project, who: Principal = manager, entityId = E) =>
  asPrincipal(who, (context) => visitsToCome(context, { entityId, projectId: project.projectId }));

describe('the question before an end names the visits it cancels', () => {
  const people = WAYS.filter((way) => way.command !== 'projects.project.cancel_for_order');

  it.each(people)('$name: with none, then with every kind', async (way) => {
    const project = await way.make();
    const engineer = await person('field_engineer');
    const at = { engineerId: engineer.id };
    // Not one of these is still to come.
    await makeSlot(project, at, 'done', -3 * DAY_MS);
    await makeSlot(project, at, 'cancelled', 230 * DAY_MS);
    await makeSlot(project, at, 'confirmed', -30 * 60_000);
    await makeSlot(project, at, 'proposed', -DAY_MS);
    await makeSlot(await makeProject(), at, 'confirmed', 231 * DAY_MS);
    expect(await question(project)).toEqual({ toCome: 0, told: 0 });

    const slots = [
      await makeSlot(project, at, 'proposed', 232 * DAY_MS),
      await makeSlot(project, at, 'confirmed', 233 * DAY_MS),
      await makeSlot(project, { crewId: (await makeCrew()).crewId }, 'confirmed', 234 * DAY_MS),
    ];
    const seen = await question(project);
    expect(seen).toEqual({ toCome: 3, told: 2 });
    await way.end(project, seen);
    expect(await projectState(project)).toBe(way.state);
    for (const id of slots) expect((await slotNow(id))?.state).toBe('cancelled');
    expect(await cancelledEvents(slots)).toHaveLength(seen.told);
  });

  it.each(people)('$name: refused once the visits changed, nothing saved', async (way) => {
    const project = await way.make();
    const engineer = await person('field_engineer');
    const at = { engineerId: engineer.id };
    const first = await makeSlot(project, at, 'proposed', 235 * DAY_MS);
    const before = await projectState(project);
    const refusal = async (seen: VisitsToComeDto) => {
      await expect(way.end(project, seen)).rejects.toMatchObject({
        code: 'conflict',
        details: { reason: 'project_visits_changed' },
      });
      expect(await projectState(project)).toBe(before);
    };
    // The visit is confirmed while the question is open: as many visits, one more person told. It is
    // confirmed in the records, since a project on hold or with its steps done takes no confirmation.
    const proposed = await question(project);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update schedule_slots set state = 'confirmed', confirmed_at = now(),
                        confirmed_by = ${manager.id} where id = ${first}`;
      }),
    );
    await refusal(proposed);
    // One more is proposed.
    const confirmed = await question(project);
    const second = await makeSlot(project, at, 'proposed', 236 * DAY_MS);
    await refusal(confirmed);
    expect((await slotNow(first))?.state).toBe('confirmed');
    expect((await slotNow(second))?.state).toBe('proposed');
    expect(await cancelledEvents([first, second])).toEqual([]);
    expect(await endAudits(first, way.command)).toEqual([]);
    // Read again, the question says what is so, and its answer goes through.
    const now = await question(project);
    expect(now).toEqual({ toCome: 2, told: 1 });
    await way.end(project, now);
    expect(await projectState(project)).toBe(way.state);
  });

  it('is for a person who reads the company’s projects', async () => {
    const project = await makeProject();
    await expect(question(project, await person('field_engineer'))).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(question(project, manager, 2)).rejects.toMatchObject({ code: 'forbidden' });
    const missing = { projectId: newId(), orderId: newId(), stepId: null };
    await expect(question(missing)).rejects.toMatchObject({
      code: 'not_found',
      details: { reason: 'project_missing' },
    });
  });
});

describe('a visit saved at the same moment as the project ends is never left behind', () => {
  const START = '2096-10-06T04:30:00.000Z';
  const END = '2096-10-06T06:30:00.000Z';
  const LATER = '2096-10-07T04:30:00.000Z';
  const LATER_END = '2096-10-07T06:30:00.000Z';

  /** What a scheduler saves, on a project with (when needed) a visit in `state`. */
  const SAVES: readonly {
    name: string;
    existing: 'proposed' | 'confirmed' | null;
    save: (
      project: Project,
      engineerId: string,
      slotId: string | null,
    ) => readonly [AnyCommand, Record<string, unknown>];
  }[] = [
    {
      name: 'proposed',
      existing: null,
      save: (p, engineerId) => [proposeSlot, visit(p, engineerId)],
    },
    { name: 'booked', existing: null, save: (p, engineerId) => [bookVisit, visit(p, engineerId)] },
    {
      name: 'confirmed',
      existing: 'proposed',
      save: (_p, _e, slotId) => [confirmSlot, { entityId: E, slotId }],
    },
    {
      name: 'moved',
      existing: 'confirmed',
      save: (_p, engineerId, slotId) => [
        moveSlot,
        { entityId: E, slotId, engineerId, startsAt: LATER, endsAt: LATER_END },
      ],
    },
  ];

  const visit = (project: Project, engineerId: string) => ({
    ...ref(project),
    milestoneId: project.stepId,
    subsidyStage: project.stepId === null ? 'survey' : null,
    engineerId,
    startsAt: START,
    endsAt: END,
  });

  /** The ends that take each path to the project's row: J1's, the subsidy flow's, the platform's. */
  const ENDS: readonly {
    name: string;
    make: () => Promise<Project>;
    end: (project: Project) => readonly [Principal, AnyCommand, Record<string, unknown>];
  }[] = [
    {
      name: 'cancelled by hand',
      make: () => makeProject(),
      end: (p) => [manager, cancelProject, { ...ref(p), reason: 'The customer left' }],
    },
    {
      name: 'cancelled in its subsidy flow',
      make: () => makeProject({ flow: 'surya_ghar' }),
      end: (p) => [manager, cancelSubsidy, { ...ref(p), reason: 'The customer left' }],
    },
    {
      name: 'cancelled with its order',
      make: async () => {
        const p = await makeProject();
        await cancelOrder(p);
        return p;
      },
      end: (p) => [workers(), cancelForOrder, { entityId: E, orderId: p.orderId }],
    },
  ];
  const PAIRS = SAVES.flatMap((s) =>
    ENDS.map((e) => ({ ...s, ...e, name: `${s.name}, the project ${e.name}` })),
  );

  async function ready(pair: (typeof PAIRS)[number]) {
    const project = await pair.make();
    const engineer = await person('field_engineer');
    let slotId: string | null = null;
    if (pair.existing !== null) {
      const slot = await run<ScheduleSlotDto>(manager, proposeSlot, visit(project, engineer.id));
      slotId = slot.id;
      if (pair.existing === 'confirmed') await run(manager, confirmSlot, { entityId: E, slotId });
    }
    return { project, save: pair.save(project, engineer.id, slotId), end: pair.end(project) };
  }

  it.each(PAIRS)('$name: the visit first, and the end cancels it', async (pair) => {
    const { project, save, end } = await ready(pair);
    const held = await heldCommand<ScheduleSlotDto>(manager, save[0], save[1]);
    const met = await meets(held, () => run(...end));
    expect(met).toMatchObject({ waited: true, refused: undefined });
    expect(await projectState(project)).toBe('cancelled');
    expect(await liveVisits(project)).toEqual([]);
    expect(await slotNow(met.held.id)).toMatchObject({
      state: 'cancelled',
      cancel_reason: 'project_cancelled',
    });
    // Its engineer is told exactly when the visit had been booked.
    expect(await cancelledEvents([met.held.id])).toHaveLength(
      met.held.state === 'confirmed' ? 1 : 0,
    );
  });

  it.each(PAIRS)('$name: the end first, and the visit is refused', async (pair) => {
    const { project, save, end } = await ready(pair);
    const held = await heldCommand(...end);
    const met = await meets(held, () => run(manager, ...save));
    expect(met.waited).toBe(true);
    // A visit that was there is cancelled with the project, which whoever moves it is told, since
    // their page showed it standing; a new one finds the project ended.
    expect(met.refused).toBe(
      pair.existing === null
        ? 'slot_project_not_active'
        : save[0] === moveSlot
          ? 'changed_since_read'
          : 'schedule_slot_transition_not_allowed',
    );
    expect(await projectState(project)).toBe('cancelled');
    expect(await liveVisits(project)).toEqual([]);
  });

  it('a visit cancelled by hand at that moment is cancelled once, for the person’s reason, and told once', async () => {
    const project = await makeProject();
    const engineer = await person('field_engineer');
    const slot = await run<ScheduleSlotDto>(manager, bookVisit, visit(project, engineer.id));
    const held = await heldCommand<ScheduleSlotDto>(manager, cancelSlot, {
      entityId: E,
      slotId: slot.id,
      reason: 'The road is flooded',
    });
    const met = await meets(held, () =>
      run(manager, cancelProject, { ...ref(project), reason: 'The customer left' }),
    );
    expect(met).toMatchObject({ waited: true, refused: undefined });
    expect(await slotNow(slot.id)).toMatchObject({
      state: 'cancelled',
      cancel_reason: 'The road is flooded',
    });
    expect(await cancelledEvents([slot.id])).toHaveLength(1);
    expect(await endAudits(slot.id, 'projects.project.cancel')).toEqual([]);
  });

  it('two schedulers of one project never wait for each other’s hold of it', async () => {
    const project = await makeProject();
    const [one, two] = [await person('field_engineer'), await person('field_engineer')];
    const held = await heldCommand<ScheduleSlotDto>(manager, bookVisit, visit(project, one.id));
    // Both hold the project's row for share; only a pick of the same project waits (`visit-picks`).
    const second = await person('project_manager');
    const slot = await run<ScheduleSlotDto>(second, confirmSlot, {
      entityId: E,
      slotId: await makeSlot(project, { engineerId: two.id }, 'proposed', 220 * DAY_MS),
    });
    expect(slot.state).toBe('confirmed');
    await held.commit();
    expect(await liveVisits(project)).toHaveLength(2);
  });
});
