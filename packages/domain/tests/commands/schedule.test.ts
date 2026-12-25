import {
  AGENT_PRINCIPAL_IDS,
  newId,
  ROLE_KEYS,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type CrewDto,
  type DraftProjectDto,
  type Principal,
  type ScheduleConflictDto,
  type ScheduleSlotDto,
  type SeenClash,
  type SyncChange,
  type UnavailabilityDto,
} from '@shakti/contracts';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  asPrincipalOn,
  closeDb,
  createTestTeam,
  createTestUser,
  forbiddenFields,
  inLetters,
  type MigratorTx,
  PIPELINE_SEED,
  principalFor,
  stageId,
  SWEEP_POOLS,
  tierId,
} from '@shakti/db/testing';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand } from '../../src/command/execute';
import { runCommand } from '../../src/command/run-command';
import { draftProject } from '../../src/commands/projects/create-project';
import {
  cancelProject,
  completeMilestone,
  holdProject,
} from '../../src/commands/projects/move-project';
import { saveCrew } from '../../src/commands/projects/schedule-crews';
import {
  cancelSlot,
  confirmSlot,
  doneSlot,
  moveSlot,
  proposeSlot,
} from '../../src/commands/projects/schedule-slots';
import { busyFacts, leaveMeeting } from '../../src/commands/projects/schedule-shared';
import {
  recordUnavailability,
  removeUnavailability,
} from '../../src/commands/projects/schedule-unavailability';
import {
  recordLeaveUnavailability,
  recordPersonLeaveUnavailability,
  settleLeaveUnavailability,
} from '../../src/commands/projects/leave-unavailability';
import { bookVisit } from '../../src/commands/projects/visit-book';
import { withdrawLeave } from '../../src/commands/hr/leave';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { listProjectPeople } from '../../src/queries/projects/list-projects';
import { readProjectBoard, readProjectWait } from '../../src/queries/projects/project-board';
import {
  projectVisits,
  visitBookedCheck,
  visitContact,
  visitsOfStep,
} from '../../src/queries/projects/project-visits';
import {
  checkScheduleVisit,
  listCrews,
  listUnavailability,
  scheduleBoard,
  scheduleCounts,
  scheduleQueue,
  findVisitProjects,
  scheduleVisit,
  suggestScheduleSlots,
} from '../../src/queries/projects/schedule-board';
import { decodeCursor, encodeCursor } from '../../src/sync/cursor';
import { syncPull, type SyncPullOutcome } from '../../src/sync/pull';
import { readBefore, toldOf } from '../as-read-press';
import { expectHeldToPage } from '../held-to-page';
import { heldCommand, meets, waitUntilOneWaitsOn } from '../held-command';
import { asShownNow } from '../schedule-shown';

// J5 scheduling board (docs/03-roadmap-appendix/phase4.md §7.2, §13): the visit, crew and time
// away commands on real Postgres. Conflicts are named by findScheduleConflicts() before every save
// and saved over only by a person with a reason, which the audit row keeps with them; the
// Orchestrator only proposes. Visits are booked in company 2, far ahead, on projects drafted from
// orders written with the migrator connection; each test books its own engineers, so their
// visits never meet another test's. Company 1 is the wrong one.
const E = 2;
const OTHER = 1;
const P = '01990000-0000-7000-8000-000000c5';
const fixed = (n: number) => `${P}${n.toString(16).padStart(4, '0')}`;
/** This suite's price list of company 2, and of company 1. */
const PRICE_LISTS: Record<number, string> = { 2: fixed(0x0001), 1: fixed(0x0002) };
let serial = 0x0100;
const nextId = () => fixed((serial += 1));

/** A day far ahead, in IST, so every visit is in the future and no other suite's. */
const at = (time: string, day = '2097-03-10') => new Date(`${day}T${time}:00+05:30`).toISOString();

/** This suite's team in each company. */
const teams = new Map<number, string>();
let manager: Principal;
let otherManager: Principal;
const orchestrator = (entityIds: number[] = [E]): Principal =>
  principalFor('agent:orchestrator', entityIds, { id: AGENT_PRINCIPAL_IDS['agent:orchestrator'] });
const workers = (entityId = E): Principal => ({
  ...principalFor('system:workers', [entityId]),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
});

/** A site 0.1° of latitude from the other: 32 minutes apart by road, 47 with the buffer. */
const HERE = { lat: 26.9, lng: 75.8 };
const THERE = { lat: 27.0, lng: 75.8 };

async function removeRows(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const orders = tx`select id from sales_orders where price_list_id::text like ${`${P}%`}`;
      const projects = tx`select id from projects where sales_order_id in (${orders})`;
      await tx`delete from schedule_slots where project_id in (${projects})`;
      await tx`delete from crew_members where crew_id in (select id from crews where name like 'schedule suite%')`;
      await tx`delete from crews where name like 'schedule suite%'`;
      await tx`delete from unavailability where note like 'schedule suite%'
                 or leave_request_id::text like ${`${P}%`}`;
      await tx`delete from leave_balances where leave_request_id::text like ${`${P}%`}`;
      await tx`delete from leave_requests where id::text like ${`${P}%`}`;
      await tx`delete from employees where id::text like ${`${P}%`}`;
      await tx`delete from leave_types where id::text like ${`${P}%`}`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from projects where sales_order_id in (${orders})`;
      await tx`delete from sales_orders where price_list_id::text like ${`${P}%`}`;
      await tx`delete from quotes where price_list_id::text like ${`${P}%`}`;
      await tx`delete from opportunities where id::text like ${`${P}%`}`;
      await tx`delete from customer_sites where id::text like ${`${P}%`}`;
      // J3: the papers filed for the customers whose survey step is completed (fileRequiredDocuments).
      await tx`delete from documents where account_id::text like ${`${P}%`}`;
      await tx`delete from files where account_id::text like ${`${P}%`}`;
      await tx`delete from account_contacts where account_id::text like ${`${P}%`}`;
      await tx`delete from contact_phones where contact_id::text like ${`${P}%`}`;
      await tx`delete from contacts where id::text like ${`${P}%`}`;
      await tx`delete from account_entities where account_id::text like ${`${P}%`}`;
      await tx`delete from accounts where id::text like ${`${P}%`}`;
      await tx`delete from price_lists where id::text like ${`${P}%`}`;
    }),
  );
}

/** The people this run made. */
const people: string[] = [];

/**
 * Takes this file's people out of their companies, never the people themselves, whom the audit
 * trail names: the board and the slot finder read the first 200 engineers of a company, so those a
 * run left would crowd the next run's out. At the end the run's own, by id; in the set-up those a
 * stopped run left, whom their name and a role in company 2 alone tell from the people of the
 * security suite of the same name (`packages/db/tests/security/schedule.test.ts`), all of whom
 * hold a role in company 1.
 */
async function removeRoles(): Promise<void> {
  await asMigrator(
    (m) => m`delete from user_entity_roles where user_id = any(${people})
               or user_id in (select u.id from users u
                               where u.name in ('schedule suite project_manager',
                                                'schedule suite field_engineer')
                                 and not exists (select 1 from user_entity_roles o
                                                  where o.user_id = u.id and o.entity_id <> ${E}))`,
  );
}

async function person(
  role: 'project_manager' | 'field_engineer' | 'accounts',
  entities: number[] = [E],
): Promise<Principal> {
  const user = await createTestUser(
    entities.map((entityId) => ({ entityId, roleKey: role })),
    { name: `schedule suite ${role}` },
  );
  people.push(user.id);
  return principalFor(role, [entities[0] ?? E], { id: user.id });
}

beforeAll(async () => {
  await removeRows();
  await removeRoles();
  for (const e of [E, OTHER]) teams.set(e, await createTestTeam(e, 'schedule suite team'));
  manager = await person('project_manager');
  otherManager = await person('project_manager', [OTHER]);
  for (const [e, priceList] of Object.entries(PRICE_LISTS)) {
    await asMigrator(
      (
        m,
      ) => m`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
        values (${priceList}, ${tierId('dealer')}, ${Number(e)}, 9300, '2090-01-01', now())`,
    );
  }
});

afterAll(async () => {
  await removeRows();
  await removeRoles();
  await closeDb();
});

interface ProjectFacts {
  projectId: string;
  /** The first open step's id. */
  stepId: string;
  entityId: number;
}

/**
 * A farmer-pumps project of company `entityId` drafted by the platform from a confirmed order, its
 * site at `point` (none when null), with the default steps.
 */
async function makeProject(
  point: { lat: number; lng: number } | null = HERE,
  entityId = E,
): Promise<ProjectFacts> {
  const account = nextId();
  const site = nextId();
  const order = nextId();
  const lead = nextId();
  const quote = nextId();
  const owner = manager.id;
  const team = teams.get(entityId);
  const priceList = PRICE_LISTS[entityId];
  const index = PIPELINE_SEED.findIndex((p) => p.segment === 'farmer_pumps');
  const pipeline = PIPELINE_SEED[index];
  if (!pipeline || !priceList || !team) throw new Error('no pipeline, price list or team');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'farm', 'schedule suite customer', ${owner})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${nextId()}, ${account}, ${entityId}, ${owner}, ${team}, ${owner})`;
      await tx`insert into customer_sites (id, account_id, type, village, lat, lng, created_by)
        values (${site}, ${account}, 'borewell', 'schedule suite village', ${point?.lat ?? null},
                ${point?.lng ?? null}, ${owner})`;
      await tx`insert into opportunities (id, entity_id, account_id, site_id, pipeline_id, stage_id, owner_id, team_id, created_by)
        values (${lead}, ${entityId}, ${account}, ${site}, ${pipeline.id}, ${stageId(index + 1, 1)}, ${owner}, ${team}, ${owner})`;
      await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, site_id, tier_id,
                 price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, subtotal, cgst,
                 sgst, igst, tax_total, round_off, grand_total, created_by)
        values (${quote}, ${entityId}, ${`SS/Q/2097-98/${inLetters(quote.slice(-8))}`}, '2097-98', ${lead}, ${account},
                ${site}, ${tierId('dealer')}, ${priceList}, 'none', '08', 'intra',
                now() + interval '15 days', 0, 0, 0, 0, 0, 0, 0, ${owner})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, account_type,
                 site_id, tier_id, price_list_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst,
                 igst, tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${order}, ${entityId}, ${`SS/SO/2097-98/${inLetters(order.slice(-8))}`}, '2097-98', ${quote}, ${lead},
                ${account}, 'farm', ${site}, ${tierId('dealer')}, ${priceList}, '08', 'intra', 'confirmed',
                0, 0, 0, 0, 0, 0, 0, now(), ${owner}, ${owner})`;
    }),
  );
  const drafted = await run<DraftProjectDto>(
    { ...workers(), entityIds: [entityId] },
    draftProject,
    { entityId, orderId: order },
  );
  if (drafted.outcome !== 'drafted') throw new Error(`not drafted: ${drafted.because}`);
  const [step] = await asMigrator(
    (m) => m<{ id: string }[]>`select id::text as id from project_milestones
      where project_id = ${drafted.projectId} order by position limit 1`,
  );
  if (!step) throw new Error('no step');
  return { projectId: drafted.projectId, stepId: step.id, entityId };
}

/**
 * Files the papers J3's guard asks for before a step of the standard flow is done (every mandatory
 * requirement of the company), as the project's customer's own documents.
 */
async function fileRequiredDocuments(project: ProjectFacts): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const [row] = await tx<{ account: string }[]>`
        select account_id::text as account from projects where id = ${project.projectId}`;
      if (!row) throw new Error('no project');
      const required = await tx<{ key: string; kind: string }[]>`
        select distinct requirement_key as key, accepted_kinds[1] as kind
          from document_requirements
         where entity_id = ${project.entityId} and flow = 'standard' and active and mandatory`;
      for (const r of required) {
        const file = nextId();
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                    sha256, status, account_id, created_by)
          values (${file}, ${project.entityId}, 'customer_document', 'schedule', ${`schedule/${file}`},
                  'schedule suite paper', 'image/png', 1, ${'f'.repeat(64)}, 'ready',
                  ${row.account}, ${manager.id})`;
        await tx`insert into documents (id, entity_id, account_id, requirement_key, kind, file_id,
                                        sensitive, filed_by_kind, filed_by)
          values (${nextId()}, ${project.entityId}, ${row.account}, ${r.key}, ${r.kind}, ${file},
                  ${r.kind === 'identity_proof' || r.kind === 'bank_proof'}, 'person', ${manager.id})`;
      }
    }),
  );
}

function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(
    principal,
    async (context) =>
      (await runCommand(
        command,
        { context, audit, outbox },
        await asShownNow(command, input),
      )) as T,
  );
}

async function failure(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
): Promise<{
  code: string | undefined;
  reason: unknown;
  details: Record<string, unknown> | undefined;
}> {
  const error: unknown = await run(principal, command, input).then(
    () => undefined,
    (e: unknown) => e,
  );
  const e = error as { code?: string; details?: Record<string, unknown> } | undefined;
  return { code: e?.code, reason: e?.details?.reason, details: e?.details };
}

/** The clashes a refused save named, as the form that showed them sends them with the reason. */
const shownIn = (refused: { details: Record<string, unknown> | undefined }): SeenClash[] =>
  ((refused.details?.conflicts ?? []) as ScheduleConflictDto[]).map(
    ({ kind, personId, slotId, unavailabilityKind, neededMin, gapMin }) => ({
      kind,
      personId,
      slotId,
      unavailabilityKind,
      neededMin,
      gapMin,
    }),
  );
/** Somebody's leave, as a form showed it. */
const leaveShown = (
  personId: string,
  unavailabilityKind: SeenClash['unavailabilityKind'] = 'leave',
): SeenClash => ({
  kind: 'unavailable',
  personId,
  slotId: null,
  unavailabilityKind,
  neededMin: null,
  gapMin: null,
});
/** A save over the clashes it is refused for first, each shown and answered with the reason. */
async function over<T>(command: AnyCommand, input: object, overrideReason: string): Promise<T> {
  const refused = await failure(manager, command, input);
  expect(refused).toMatchObject({ code: 'conflict' });
  return run<T>(manager, command, { ...input, overrideReason, seenClashes: shownIn(refused) });
}

const visit = (
  project: ProjectFacts,
  who: { engineerId?: string; crewId?: string },
  from: string,
  to: string,
  extra: Record<string, unknown> = {},
) => ({
  entityId: project.entityId,
  projectId: project.projectId,
  milestoneId: project.stepId,
  engineerId: who.engineerId ?? null,
  crewId: who.crewId ?? null,
  startsAt: at(from),
  endsAt: at(to),
  ...extra,
});

async function auditOf(
  aggregateId: string,
  command: string,
): Promise<{ outcome: string; after: Record<string, unknown> | null }[]> {
  return asMigrator(
    (m) => m<{ outcome: string; after: Record<string, unknown> | null }[]>`
      select outcome, after_json as after from audit_logs
       where aggregate_id = ${aggregateId} and command = ${command} order by created_at`,
  );
}

describe('projects.slot.propose', () => {
  it('a Project Manager proposes a visit to an open step: nothing is booked until a person confirms', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    const slot = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(project, { engineerId: engineer.id }, '10:00', '11:00'),
    );
    expect(slot).toMatchObject({
      state: 'proposed',
      proposedBy: manager.id,
      confirmedAt: null,
      travelMin: null,
      overrideReason: null,
      conflicts: [],
    });
    expect(await auditOf(slot.id, 'projects.slot.propose')).toEqual([
      expect.objectContaining({
        outcome: 'ok',
        after: expect.objectContaining({ slotState: 'proposed', conflicts: [] }) as unknown,
      }),
    ]);
  });

  it('is refused to an engineer and in another company', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    const input = visit(project, { engineerId: engineer.id }, '10:00', '11:00');
    expect(await failure(engineer, proposeSlot, input)).toMatchObject({ code: 'forbidden' });
    expect(await failure(otherManager, proposeSlot, input)).toMatchObject({ code: 'forbidden' });
    // The other company's manager, naming their own company, does not find the project.
    expect(await failure(otherManager, proposeSlot, { ...input, entityId: OTHER })).toMatchObject({
      code: 'not_found',
      reason: 'milestone_missing',
    });
  });

  it('names a double booking, saves over it only with a reason, and audits the reason with the conflict', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    const first = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(project, { engineerId: engineer.id }, '10:00', '12:00'),
    );
    const clash = visit(project, { engineerId: engineer.id }, '11:00', '13:00');
    const refused = await failure(manager, proposeSlot, clash);
    expect(refused).toMatchObject({ code: 'conflict', reason: 'schedule_conflict' });
    expect(refused.details?.conflicts).toEqual([
      expect.objectContaining({ kind: 'double_booking', personId: engineer.id, slotId: first.id }),
    ]);
    const overrideReason = 'customer asked for this time';
    // A reason for a clash that nobody was shown covers nothing.
    expect(await failure(manager, proposeSlot, { ...clash, overrideReason })).toMatchObject({
      code: 'conflict',
      reason: 'schedule_conflict_unseen',
    });
    const saved = await run<ScheduleSlotDto>(manager, proposeSlot, {
      ...clash,
      overrideReason,
      seenClashes: shownIn(refused),
    });
    expect(saved).toMatchObject({
      overrideReason: 'customer asked for this time',
      conflicts: [expect.objectContaining({ kind: 'double_booking', slotId: first.id })],
    });
    expect(await auditOf(saved.id, 'projects.slot.propose')).toEqual([
      expect.objectContaining({
        after: expect.objectContaining({
          overrideReason: 'customer asked for this time',
          conflicts: [expect.objectContaining({ kind: 'double_booking', slotId: first.id })],
        }) as unknown,
      }),
    ]);
  });

  it('names too little travel time between two sites, and records the trip from the visit before', async () => {
    const engineer = await person('field_engineer');
    const here = await makeProject(HERE);
    const there = await makeProject(THERE);
    const first = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(here, { engineerId: engineer.id }, '09:30', '10:30'),
    );
    expect(
      (
        await failure(
          manager,
          proposeSlot,
          visit(there, { engineerId: engineer.id }, '10:46', '11:30'),
        )
      ).details?.conflicts,
    ).toEqual([
      expect.objectContaining({ kind: 'travel_time', slotId: first.id, neededMin: 47, gapMin: 16 }),
    ]);
    const enough = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(there, { engineerId: engineer.id }, '11:17', '12:00'),
    );
    expect(enough).toMatchObject({ travelMin: 32, conflicts: [] });
  });

  it("names the person's time away, and a visit they have in another company", async () => {
    const engineer = await person('field_engineer', [E, OTHER]);
    const project = await makeProject();
    const away = await run<UnavailabilityDto>(manager, recordUnavailability, {
      entityId: E,
      personId: engineer.id,
      startsAt: at('13:00'),
      endsAt: at('18:00'),
      kind: 'training',
      note: 'schedule suite',
    });
    expect(
      (
        await failure(
          manager,
          proposeSlot,
          visit(project, { engineerId: engineer.id }, '14:00', '15:00'),
        )
      ).details?.conflicts,
    ).toEqual([
      expect.objectContaining({
        kind: 'unavailable',
        unavailabilityId: away.id,
        unavailabilityKind: 'training',
      }),
    ]);
    const elsewhere = await makeProject(HERE, OTHER);
    const theirs = await run<ScheduleSlotDto>(
      otherManager,
      proposeSlot,
      visit(elsewhere, { engineerId: engineer.id }, '09:30', '10:30'),
    );
    expect(
      (
        await failure(
          manager,
          proposeSlot,
          visit(project, { engineerId: engineer.id }, '10:00', '11:00'),
        )
      ).details?.conflicts,
    ).toEqual([expect.objectContaining({ kind: 'double_booking', slotId: theirs.id })]);
  });

  it('refuses a time already past, a closed step and a project not in progress', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    expect(
      await failure(manager, proposeSlot, {
        ...visit(project, { engineerId: engineer.id }, '10:00', '11:00'),
        startsAt: '2020-01-01T04:00:00.000Z',
        endsAt: '2020-01-01T05:00:00.000Z',
      }),
    ).toMatchObject({ code: 'validation_failed', reason: 'slot_in_past' });
    await fileRequiredDocuments(project);
    await run(manager, completeMilestone, {
      entityId: E,
      projectId: project.projectId,
      milestoneKey: 'survey',
    });
    expect(
      await failure(
        manager,
        proposeSlot,
        visit(project, { engineerId: engineer.id }, '10:00', '11:00'),
      ),
    ).toMatchObject({ code: 'conflict', reason: 'slot_step_closed' });
    const held = await makeProject();
    await run(manager, holdProject, {
      entityId: E,
      projectId: held.projectId,
      reason: 'schedule suite',
    });
    expect(
      await failure(
        manager,
        proposeSlot,
        visit(held, { engineerId: engineer.id }, '10:00', '11:00'),
      ),
    ).toMatchObject({ code: 'conflict', reason: 'slot_project_on_hold' });
  });

  it('refuses an engineer outside the company and a visit with neither or both of an engineer and a crew', async () => {
    const project = await makeProject();
    const outsider = await person('field_engineer', [OTHER]);
    expect(
      await failure(
        manager,
        proposeSlot,
        visit(project, { engineerId: outsider.id }, '10:00', '11:00'),
      ),
    ).toMatchObject({ code: 'validation_failed', reason: 'schedule_slot_person_outside' });
    expect(await failure(manager, proposeSlot, visit(project, {}, '10:00', '11:00'))).toMatchObject(
      {
        code: 'validation_failed',
      },
    );
  });
});

describe('the Orchestrator only proposes', () => {
  it('proposes a free time, never over a conflict, and confirms, moves or cancels nothing', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    const proposed = await run<ScheduleSlotDto>(
      orchestrator(),
      proposeSlot,
      visit(project, { engineerId: engineer.id }, '10:00', '11:00'),
    );
    expect(proposed).toMatchObject({
      state: 'proposed',
      proposedBy: AGENT_PRINCIPAL_IDS['agent:orchestrator'],
    });
    const clash = {
      ...visit(await makeProject(), { engineerId: engineer.id }, '10:30', '11:30'),
      overrideReason: 'the agent insists',
    };
    expect(await failure(orchestrator(), proposeSlot, clash)).toMatchObject({
      code: 'conflict',
      reason: 'schedule_conflict',
    });
    // Nor a second visit for a step that has one, at a time that is free.
    expect(
      await failure(
        orchestrator(),
        proposeSlot,
        visit(project, { engineerId: engineer.id }, '16:00', '17:00'),
      ),
    ).toMatchObject({ code: 'conflict', reason: 'slot_step_has_visit' });
    const ref = { entityId: E, slotId: proposed.id };
    for (const [command, input] of [
      [confirmSlot, ref],
      [moveSlot, { ...ref, engineerId: engineer.id, startsAt: at('15:00'), endsAt: at('16:00') }],
      [cancelSlot, { ...ref, reason: 'schedule suite' }],
    ] as const) {
      expect(await failure(orchestrator(), command, input)).toMatchObject({ code: 'forbidden' });
    }
    // A person confirms the Orchestrator's proposal.
    expect(await run<ScheduleSlotDto>(manager, confirmSlot, ref)).toMatchObject({
      state: 'confirmed',
      confirmedBy: manager.id,
    });
  });
});

describe('projects.slot.confirm, .move and .cancel', () => {
  it('checks the conflicts again as it confirms: a clash booked since the proposal needs a reason', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    const first = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(project, { engineerId: engineer.id }, '10:00', '11:00'),
    );
    await over(
      proposeSlot,
      visit(project, { engineerId: engineer.id }, '10:30', '11:30'),
      'schedule suite clash',
    );
    const ref = { entityId: E, slotId: first.id };
    expect(await failure(manager, confirmSlot, ref)).toMatchObject({
      code: 'conflict',
      reason: 'schedule_conflict',
    });
    const confirmed = await over<ScheduleSlotDto>(confirmSlot, ref, 'both are short');
    expect(confirmed).toMatchObject({ state: 'confirmed', overrideReason: 'both are short' });
    expect(await failure(manager, confirmSlot, ref)).toMatchObject({
      code: 'conflict',
      reason: 'schedule_slot_transition_not_allowed',
    });
    expect(await failure(otherManager, confirmSlot, ref)).toMatchObject({ code: 'forbidden' });
  });

  it('moves a visit to a free time, keeping its state and clearing the reason it no longer needs', async () => {
    const engineer = await person('field_engineer');
    const other = await person('field_engineer');
    const project = await makeProject();
    await run(manager, proposeSlot, visit(project, { engineerId: engineer.id }, '10:00', '11:00'));
    const second = await over<ScheduleSlotDto>(
      proposeSlot,
      visit(project, { engineerId: engineer.id }, '10:30', '11:30'),
      'schedule suite clash',
    );
    await over(confirmSlot, { entityId: E, slotId: second.id }, 'schedule suite clash');
    const moved = await run<ScheduleSlotDto>(manager, moveSlot, {
      entityId: E,
      slotId: second.id,
      engineerId: other.id,
      startsAt: at('14:00'),
      endsAt: at('15:00'),
    });
    expect(moved).toMatchObject({
      state: 'confirmed',
      engineerId: other.id,
      startsAt: at('14:00'),
      overrideReason: null,
      conflicts: [],
    });
    expect(
      await failure(engineer, moveSlot, {
        entityId: E,
        slotId: second.id,
        engineerId: engineer.id,
        startsAt: at('16:00'),
        endsAt: at('17:00'),
      }),
    ).toMatchObject({ code: 'forbidden' });
  });

  it('cancels with a reason, and a cancelled visit frees the time', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    const slot = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(project, { engineerId: engineer.id }, '10:00', '11:00'),
    );
    const cancelled = await run<ScheduleSlotDto>(manager, cancelSlot, {
      entityId: E,
      slotId: slot.id,
      reason: 'customer away',
    });
    expect(cancelled).toMatchObject({ state: 'cancelled', cancelReason: 'customer away' });
    expect(
      await run<ScheduleSlotDto>(
        manager,
        proposeSlot,
        visit(project, { engineerId: engineer.id }, '10:00', '11:00'),
      ),
    ).toMatchObject({ conflicts: [] });
    expect(
      await failure(manager, cancelSlot, { entityId: E, slotId: slot.id, reason: 'again' }),
    ).toMatchObject({
      code: 'conflict',
      reason: 'schedule_slot_transition_not_allowed',
    });
  });

  it('cancels a confirmed visit: who confirmed it and when leave the visit for its audit row', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    const slot = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(project, { engineerId: engineer.id }, '10:00', '11:00'),
    );
    const confirmed = await run<ScheduleSlotDto>(manager, confirmSlot, {
      entityId: E,
      slotId: slot.id,
    });
    const cancelled = await run<ScheduleSlotDto>(manager, cancelSlot, {
      entityId: E,
      slotId: slot.id,
      reason: 'customer away',
    });
    expect(cancelled).toMatchObject({
      state: 'cancelled',
      cancelReason: 'customer away',
      confirmedAt: null,
      confirmedBy: null,
    });
    const [row] = await asMigrator(
      (m) => m<{ before: Record<string, unknown> | null; after: Record<string, unknown> | null }[]>`
        select before_json as before, after_json as after from audit_logs
         where aggregate_id = ${slot.id} and command = 'projects.slot.cancel'`,
    );
    expect(row).toEqual({
      before: {
        slotState: 'confirmed',
        confirmedAt: confirmed.confirmedAt,
        confirmedById: manager.id,
      },
      after: { slotState: 'cancelled', cancelReason: 'customer away' },
    });
    // A proposed visit's cancel records no confirmation it never had.
    const proposed = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(project, { engineerId: engineer.id }, '13:00', '14:00'),
    );
    await run(manager, cancelSlot, { entityId: E, slotId: proposed.id, reason: 'customer away' });
    expect(
      await asMigrator(
        (m) => m<{ before: Record<string, unknown> | null }[]>`
          select before_json as before from audit_logs
           where aggregate_id = ${proposed.id} and command = 'projects.slot.cancel'`,
      ),
    ).toEqual([{ before: { slotState: 'proposed' } }]);
    // F5: the confirmed visit's people are told it is off (ids only); a proposed one tells no one.
    const cancels = (id: string) =>
      asOutboxPublisher(
        (p) => p<{ payload: unknown }[]>`select payload_json as payload from outbox_events
          where aggregate_id = ${id} and type = 'projects.visit.cancelled'`,
      );
    // With who cancelled it and, while it is still to come, its time, for the customer's message.
    expect(await cancels(slot.id)).toEqual([
      {
        payload: {
          projectId: project.projectId,
          cancelledBy: manager.id,
          visits: [{ slotId: slot.id, startsAt: confirmed.startsAt }],
          v: 1,
        },
      },
    ]);
    expect(await cancels(proposed.id)).toEqual([]);
  });
});

describe('what the board showed of a visit (AGENTS.md §5)', () => {
  it('a visit moved to another day and engineer meanwhile is not booked unread', async () => {
    const other = await person('project_manager');
    const [engineer, second] = [await person('field_engineer'), await person('field_engineer')];
    const project = await makeProject();
    const slot = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(project, { engineerId: engineer.id }, '10:00', '12:00'),
    );
    const moved = { startsAt: at('16:00', '2097-03-12'), endsAt: at('18:00', '2097-03-12') };
    const moveTo = (engineerId: string, times: typeof moved) => ({
      entityId: E,
      slotId: slot.id,
      engineerId,
      crewId: null,
      ...times,
      overrideReason: null,
    });
    const seen = await readBefore(
      manager,
      async (ctx) => {
        const board = await scheduleBoard(ctx, {
          entityId: E,
          firstDay: '2097-03-10',
          days: 1,
        });
        const shown = board.slots.find((v) => v.id === slot.id);
        if (!shown) throw new Error('the visit is not on the board');
        const { startsAt, endsAt, engineerId, crewId } = shown;
        return { startsAt, endsAt, engineerId, crewId };
      },
      { by: other, command: moveSlot, input: moveTo(second.id, moved) },
    );
    expect(seen).toMatchObject({ startsAt: at('10:00'), engineerId: engineer.id });
    const press = (shown: unknown) =>
      executeCommand(manager, {}, confirmSlot, {
        entityId: E,
        slotId: slot.id,
        overrideReason: null,
        seen: shown as typeof seen,
      });
    const stands = () =>
      asMigrator(async (m) => {
        const [row] = await m`
          select s.state, s.confirmed_by,
                 (select count(*)::int from outbox_events o
                   where o.aggregate_id = s.id::text and o.type = 'projects.visit.booked') as told
            from schedule_slots s where s.id = ${slot.id}`;
        return row;
      });

    const told = await toldOf(press(seen));
    expect(told).toMatchObject({
      changed: ['startsAt', 'endsAt', 'engineerId'],
      by: { kind: 'person', name: 'schedule suite project_manager' },
      now: { ...moved, engineerId: second.id, crewId: null },
    });
    expect(await stands()).toEqual({ state: 'proposed', confirmed_by: null, told: 0 });
    // Moved once more as it is pressed: the press waits, and is told again.
    const earlier = { ...moved, startsAt: at('15:00', '2097-03-12') };
    const moving = await heldCommand(other, moveSlot, moveTo(second.id, earlier));
    expect(await meets(moving, () => press(told.now))).toMatchObject({
      waited: true,
      refused: 'changed_since_read',
    });
    expect(await press({ ...told.now, ...earlier })).toMatchObject({
      state: 'confirmed',
      engineerId: second.id,
    });
    expect(await stands()).toEqual({ state: 'confirmed', confirmed_by: manager.id, told: 1 });
  });
});

describe('a visit and a crew that a colleague changed meanwhile (AGENTS.md §5)', () => {
  /** A visit booked for 10 March, and what the board of that day shows of it. */
  async function booked() {
    const [engineer, second] = [await person('field_engineer'), await person('field_engineer')];
    const slot = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(await makeProject(), { engineerId: engineer.id }, '10:00', '12:00'),
    );
    const ref = { entityId: E, slotId: slot.id };
    const plan = (engineerId: string, from: string, to: string) => ({
      ...ref,
      engineerId,
      startsAt: at(from),
      endsAt: at(to),
    });
    return {
      engineer,
      second,
      ref,
      plan,
      page: async (ctx: Parameters<typeof scheduleBoard>[0]) => {
        const board = await scheduleBoard(ctx, { entityId: E, firstDay: '2097-03-10', days: 1 });
        const shown = board.slots.find((v) => v.id === slot.id);
        if (!shown) throw new Error('the visit is not on the board');
        const { startsAt, endsAt, engineerId, crewId, state } = shown;
        return { startsAt, endsAt, engineerId, crewId, state };
      },
      record: () =>
        asMigrator(
          (m) => m`select s.*, (select count(*)::int from outbox_events o
                                 where o.aggregate_id = s.id::text) as told
                     from schedule_slots s where s.id = ${slot.id}`,
        ),
    };
  }

  it('an older plan does not undo where a colleague moved the visit', async () => {
    const other = await person('project_manager');
    const { engineer, second, plan, page, record } = await booked();
    const { told, answer } = await expectHeldToPage({
      reader: manager,
      page,
      first: { by: other, command: moveSlot, input: plan(second.id, '14:00', '16:00') },
      second: { by: other, command: moveSlot, input: plan(second.id, '15:00', '17:00') },
      press: (seen) =>
        executeCommand(manager, {}, moveSlot, { ...plan(engineer.id, '11:00', '13:00'), seen }),
      record,
    });
    expect(told).toMatchObject({
      changed: ['startsAt', 'endsAt', 'engineerId'],
      by: { kind: 'person', name: 'schedule suite project_manager' },
      now: { startsAt: at('14:00'), engineerId: second.id, state: 'proposed' },
    });
    expect(answer).toMatchObject({ startsAt: at('11:00'), engineerId: engineer.id });
  });

  it('a visit read as proposed is not cancelled unread once a colleague booked it', async () => {
    const other = await person('project_manager');
    const { engineer, ref, plan, page, record } = await booked();
    const { told, answer } = await expectHeldToPage({
      reader: manager,
      page,
      first: { by: other, command: confirmSlot, input: ref },
      second: { by: other, command: moveSlot, input: plan(engineer.id, '15:00', '17:00') },
      press: (seen) =>
        executeCommand(manager, {}, cancelSlot, { ...ref, reason: 'schedule suite', seen }),
      record,
    });
    expect(told).toMatchObject({ changed: ['state'], now: { state: 'confirmed' } });
    expect(answer).toMatchObject({ state: 'cancelled', startsAt: at('15:00') });
  });

  it('a crew form saves over nobody a colleague put in the crew', async () => {
    const other = await person('project_manager');
    const [lead, helper, third] = [
      await person('field_engineer'),
      await person('field_engineer'),
      await person('field_engineer'),
    ];
    const crew = { entityId: E, name: 'schedule suite read crew', leadId: lead.id };
    const { id: crewId } = await run<CrewDto>(manager, saveCrew, {
      ...crew,
      memberIds: [lead.id, helper.id],
    });
    const { told, answer } = await expectHeldToPage({
      reader: manager,
      page: async (ctx) => {
        const shown = (await listCrews(ctx, { entityId: E })).crews.find((c) => c.id === crewId);
        if (!shown) throw new Error('the crew is not listed');
        const { name, leadId, memberIds } = shown;
        return { name, leadId, memberIds, archived: false };
      },
      first: {
        by: other,
        command: saveCrew,
        input: { ...crew, crewId, memberIds: [lead.id, helper.id, third.id] },
      },
      second: {
        by: other,
        command: saveCrew,
        input: { ...crew, crewId, leadId: third.id, memberIds: [lead.id, helper.id, third.id] },
      },
      press: (seen) =>
        executeCommand(manager, {}, saveCrew, {
          ...crew,
          crewId,
          name: 'schedule suite renamed crew',
          memberIds: [lead.id, helper.id],
          seen,
        }),
      record: () =>
        asMigrator(
          (m) => m`select c.*, (select array_agg(x.person_id order by x.person_id)
                                  from crew_members x where x.crew_id = c.id) as members
                     from crews c where c.id = ${crewId}`,
        ),
    });
    expect(told).toMatchObject({
      changed: ['memberIds'],
      by: { kind: 'person', name: 'schedule suite project_manager' },
      now: { memberIds: [lead.id, helper.id, third.id].sort() },
    });
    expect(answer).toMatchObject({ name: 'schedule suite renamed crew' });
    // One that a colleague archived does not come back by a form that shows it on the board.
    const of = { ...crew, crewId, name: answer.name, memberIds: answer.memberIds };
    const board = {
      name: answer.name,
      leadId: lead.id,
      memberIds: answer.memberIds,
      archived: false,
    };
    await run(other, saveCrew, { ...of, archived: true });
    expect(
      await toldOf(executeCommand(manager, {}, saveCrew, { ...of, seen: board })),
    ).toMatchObject({ changed: ['archived'], now: { archived: true } });
    await run(other, saveCrew, of);
    // The order of the people says nothing, and a crew that is new was never read.
    const now = { name: answer.name, leadId: lead.id, archived: false };
    await executeCommand(manager, {}, saveCrew, {
      ...crew,
      crewId,
      memberIds: [lead.id],
      seen: { ...now, memberIds: [...answer.memberIds].reverse() },
    });
    await expect(
      executeCommand(manager, {}, saveCrew, {
        ...crew,
        memberIds: [lead.id],
        seen: { ...now, memberIds: [lead.id] },
      }),
    ).rejects.toMatchObject({ code: 'conflict' });
  });
});

describe('the refusals of confirm, move, cancel and remove', () => {
  it('confirm, move and cancel are refused to an engineer and in another company', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    const slot = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(project, { engineerId: engineer.id }, '16:00', '17:00'),
    );
    const ref = { entityId: E, slotId: slot.id };
    const cases = [
      [confirmSlot, ref],
      [moveSlot, { ...ref, engineerId: engineer.id, startsAt: at('16:30'), endsAt: at('17:30') }],
      [cancelSlot, { ...ref, reason: 'schedule suite' }],
    ] as const;
    for (const [command, input] of cases) {
      expect(await failure(engineer, command, input)).toMatchObject({ code: 'forbidden' });
      expect(await failure(otherManager, command, input)).toMatchObject({ code: 'forbidden' });
    }
  });

  it('removing a time away is refused to an engineer and in another company', async () => {
    const engineer = await person('field_engineer');
    const away = await run<UnavailabilityDto>(manager, recordUnavailability, {
      entityId: E,
      personId: engineer.id,
      startsAt: at('00:00', '2097-03-20'),
      endsAt: at('00:00', '2097-03-21'),
      kind: 'leave',
      note: 'schedule suite',
    });
    const input = { entityId: E, unavailabilityId: away.id };
    expect(await failure(engineer, removeUnavailability, input)).toMatchObject({
      code: 'forbidden',
    });
    expect(await failure(otherManager, removeUnavailability, input)).toMatchObject({
      code: 'forbidden',
    });
  });
});

describe('projects.slot.done', () => {
  /** A confirmed visit of the engineer that started an hour ago, written as the migrator. */
  async function startedVisit(engineerId: string, project: ProjectFacts, offsetHours = -1) {
    const id = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at,
                 ends_at, state, confirmed_at, confirmed_by, proposed_by, created_by)
        values (${id}, ${E}, ${project.projectId}, ${project.stepId}, ${engineerId},
                now() + ${`${offsetHours} hours`}::interval, now() + ${`${offsetHours + 2} hours`}::interval,
                'confirmed', now(), ${manager.id}, ${manager.id}, ${manager.id})`,
    );
    return id;
  }

  it('the engineer on a visit that has started records it done, with a note; the step stays open', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    const slotId = await startedVisit(engineer.id, project);
    const done = await run<ScheduleSlotDto>(engineer, doneSlot, {
      entityId: E,
      slotId,
      note: 'pump fitted',
    });
    expect(done).toMatchObject({ state: 'done', doneBy: engineer.id, doneNote: 'pump fitted' });
    const [step] = await asMigrator(
      (m) =>
        m<{ state: string }[]>`select state from project_milestones where id = ${project.stepId}`,
    );
    expect(step?.state).toBe('open');
  });

  it('is refused before the visit starts, to another engineer, and in another company', async () => {
    const engineer = await person('field_engineer');
    const stranger = await person('field_engineer');
    const project = await makeProject();
    const later = await startedVisit(engineer.id, project, 3);
    expect(await failure(engineer, doneSlot, { entityId: E, slotId: later })).toMatchObject({
      code: 'conflict',
      reason: 'slot_not_started',
    });
    const started = await startedVisit(engineer.id, project);
    expect(await failure(stranger, doneSlot, { entityId: E, slotId: started })).toMatchObject({
      code: 'not_found',
      reason: 'slot_missing',
    });
    expect(await failure(otherManager, doneSlot, { entityId: E, slotId: started })).toMatchObject({
      code: 'forbidden',
    });
  });
});

describe('projects.crew.save', () => {
  it('makes a crew and changes its members; a crew visit checks every member', async () => {
    const lead = await person('field_engineer');
    const helper = await person('field_engineer');
    const crew = await run<CrewDto>(manager, saveCrew, {
      entityId: E,
      name: `schedule suite crew ${inLetters(lead.id.slice(-8))}`,
      leadId: lead.id,
      memberIds: [lead.id],
    });
    expect(crew).toMatchObject({ leadId: lead.id, memberIds: [lead.id], archivedAt: null });
    const changed = await run<CrewDto>(manager, saveCrew, {
      entityId: E,
      crewId: crew.id,
      name: crew.name,
      leadId: lead.id,
      memberIds: [lead.id, helper.id],
    });
    expect(changed.memberIds).toEqual([lead.id, helper.id].sort());
    const project = await makeProject();
    const own = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(project, { engineerId: helper.id }, '10:00', '11:00'),
    );
    expect(
      (await failure(manager, proposeSlot, visit(project, { crewId: crew.id }, '10:30', '12:00')))
        .details?.conflicts,
    ).toEqual([
      expect.objectContaining({ kind: 'double_booking', personId: helper.id, slotId: own.id }),
    ]);
    // Archived, it takes no new visit.
    await run(manager, saveCrew, {
      entityId: E,
      crewId: crew.id,
      name: crew.name,
      leadId: lead.id,
      memberIds: [lead.id],
      archived: true,
    });
    expect(
      await failure(manager, proposeSlot, visit(project, { crewId: crew.id }, '14:00', '15:00')),
    ).toMatchObject({ code: 'not_found', reason: 'crew_missing' });
  });

  it('refuses a person outside the company, a lead outside the crew, an engineer, and another company', async () => {
    const lead = await person('field_engineer');
    const outsider = await person('field_engineer', [OTHER]);
    const input = {
      entityId: E,
      name: `schedule suite crew ${inLetters(lead.id.slice(-8))}`,
      leadId: lead.id,
      memberIds: [lead.id],
    };
    expect(
      await failure(manager, saveCrew, { ...input, memberIds: [lead.id, outsider.id] }),
    ).toMatchObject({ code: 'validation_failed', reason: 'crew_person_outside' });
    expect(await failure(manager, saveCrew, { ...input, leadId: outsider.id })).toMatchObject({
      code: 'validation_failed',
    });
    expect(await failure(lead, saveCrew, input)).toMatchObject({ code: 'forbidden' });
    expect(await failure(otherManager, saveCrew, input)).toMatchObject({ code: 'forbidden' });
    await run(manager, saveCrew, input);
    expect(await failure(manager, saveCrew, input)).toMatchObject({
      code: 'conflict',
      reason: 'crew_name_taken',
    });
  });
});

describe('projects.unavailability.record and .remove', () => {
  it('records and removes a time away for a person of the company', async () => {
    const engineer = await person('field_engineer');
    const away = await run<UnavailabilityDto>(manager, recordUnavailability, {
      entityId: E,
      personId: engineer.id,
      startsAt: at('00:00', '2097-03-11'),
      endsAt: at('00:00', '2097-03-13'),
      kind: 'leave',
      note: 'schedule suite',
    });
    expect(away).toMatchObject({ personId: engineer.id, kind: 'leave', createdBy: manager.id });
    const removed = await run<UnavailabilityDto>(manager, removeUnavailability, {
      entityId: E,
      unavailabilityId: away.id,
    });
    expect(removed.id).toBe(away.id);
    expect(
      await failure(manager, removeUnavailability, { entityId: E, unavailabilityId: away.id }),
    ).toMatchObject({ code: 'not_found', reason: 'unavailability_missing' });
  });

  it('is refused to an engineer, for a person outside the company, and in another company', async () => {
    const engineer = await person('field_engineer');
    const outsider = await person('field_engineer', [OTHER]);
    const input = {
      entityId: E,
      personId: engineer.id,
      startsAt: at('00:00'),
      endsAt: at('12:00'),
      kind: 'other',
      note: 'schedule suite',
    };
    expect(await failure(engineer, recordUnavailability, input)).toMatchObject({
      code: 'forbidden',
    });
    expect(await failure(otherManager, recordUnavailability, input)).toMatchObject({
      code: 'forbidden',
    });
    expect(
      await failure(manager, recordUnavailability, { ...input, personId: outsider.id }),
    ).toMatchObject({ code: 'validation_failed', reason: 'unavailability_person_outside' });
    expect(
      await failure(manager, recordUnavailability, { ...input, endsAt: at('00:00', '2097-07-10') }),
    ).toMatchObject({ code: 'validation_failed' });
  });
});

describe('approved leave on the board (projects.unavailability.record_leave)', () => {
  /** An approved leave of `who` in company 2, or the one named, as HR1 leaves it, by the migrator. */
  async function approvedLeave(
    who: Principal,
    from: string,
    to: string,
    entityId = E,
  ): Promise<string> {
    const [employee, type, leave] = [nextId(), nextId(), nextId()];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into employees (id, entity_id, user_id, name, joined_on, created_by)
          values (${employee}, ${entityId}, ${who.id}, 'schedule suite engineer', '2090-01-01', ${manager.id})`;
        await tx`insert into leave_types (id, entity_id, name, days_per_year, carries_forward, is_paid, created_by)
          values (${type}, ${entityId}, ${`schedule suite ${inLetters(type.slice(-8))}`}, 12, false, true, ${manager.id})`;
        await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date, to_date,
                   days, state, requested_by, decided_by, decided_at)
          values (${leave}, ${entityId}, ${employee}, ${type}, ${from}, ${to}, 2, 'approved', ${who.id},
                  ${manager.id}, now())`;
        await tx`insert into leave_balances (id, entity_id, employee_id, leave_type_id, kind, days,
                   leave_request_id, created_by)
          values (${nextId()}, ${entityId}, ${employee}, ${type}, 'use', -2, ${leave}, ${manager.id})`;
      }),
    );
    return leave;
  }

  /** HR cancels the leave after `lastDayKept`, or whole, as `hr.leave.withdraw` does. */
  async function cancelLeave(leave: string, lastDayKept: string | null = null): Promise<void> {
    const user = await createTestUser([{ entityId: E, roleKey: 'hr_admin' }], {
      name: 'schedule suite hr',
    });
    await run(principalFor('hr_admin', [E], { id: user.id }), withdrawLeave, {
      id: leave,
      lastDayKept,
      seenToDate: '2097-03-11',
      reason: 'The plans changed',
    });
  }

  it('leave approved over a visit to come is told of once for each visit, kept or booked', async () => {
    const [lead, helper] = [await person('field_engineer'), await person('field_engineer')];
    const { id: crewId } = await run<CrewDto>(manager, saveCrew, {
      entityId: E,
      name: `schedule suite away ${lead.id.slice(-6)}`,
      leadId: lead.id,
      memberIds: [lead.id, helper.id],
    });
    const project = await makeProject();
    const own = await run<ScheduleSlotDto>(
      manager,
      bookVisit,
      visit(project, { engineerId: helper.id }, '10:00', '11:00'),
    );
    const ofCrew = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(await makeProject(), { crewId }, '14:00', '15:00'),
    );
    const after = await run<ScheduleSlotDto>(manager, proposeSlot, {
      ...visit(await makeProject(), { engineerId: helper.id }, '10:00', '11:00'),
      startsAt: at('10:00', '2097-03-14'),
      endsAt: at('11:00', '2097-03-14'),
    });
    const leave = await approvedLeave(helper, '2097-03-10', '2097-03-11');
    const record = () =>
      run(workers(), recordLeaveUnavailability, { entityId: E, leaveRequestId: leave });
    await record();
    const told = () =>
      asMigrator(
        (m) => m<{ id: string; payload: object }[]>`
          select aggregate_id::text as id, payload_json as payload from outbox_events
           where type = 'projects.visit.person_away'
             and aggregate_id = any(${[own.id, ofCrew.id, after.id]}) order by created_at, id`,
      );
    const [first, second, ...more] = await told();
    expect(more).toEqual([]);
    expect([first?.id, second?.id].sort()).toEqual([own.id, ofCrew.id].sort());
    // It says no name and no reason: whoever looks after the project opens it.
    const payload = [first, second].find((x) => x?.id === own.id)?.payload;
    expect(payload).toEqual({
      projectId: project.projectId,
      awayId: expect.any(String) as unknown,
      startsAt: own.startsAt,
      v: 1,
    });
    await record();
    expect(await told()).toHaveLength(2);
  });

  it('shows a visit already booked on those days as a clash and moves nothing', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    const booked = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(project, { engineerId: engineer.id }, '10:00', '11:00'),
    );
    const board = async () =>
      await asPrincipal(manager, (ctx) =>
        scheduleBoard(ctx, { entityId: E, firstDay: '2097-03-08', days: 7 }),
      );
    expect((await board()).slots.find((x) => x.id === booked.id)?.conflicts).toEqual([]);

    const leave = await approvedLeave(engineer, '2097-03-10', '2097-03-11');
    expect(
      await run(workers(), recordLeaveUnavailability, { entityId: E, leaveRequestId: leave }),
    ).toEqual({ recorded: 1, removed: 0 });

    const after = await board();
    const shown = after.slots.find((x) => x.id === booked.id);
    expect(shown).toMatchObject({
      startsAt: booked.startsAt,
      endsAt: booked.endsAt,
      state: 'proposed',
      engineerId: engineer.id,
    });
    expect(shown?.conflicts).toEqual([
      expect.objectContaining({
        kind: 'unavailable',
        personId: engineer.id,
        unavailabilityKind: 'leave',
      }),
    ]);
    expect(after.away.filter((a) => a.personId === engineer.id)).toEqual([
      expect.objectContaining({
        kind: 'leave',
        startsAt: at('00:00', '2097-03-10'),
        endsAt: at('00:00', '2097-03-12'),
        ownCompany: true,
      }),
    ]);
  });

  it('stays while the leave is approved: named in the list, and removed by no scheduler', async () => {
    const engineer = await person('field_engineer');
    const leave = await approvedLeave(engineer, '2097-03-10', '2097-03-11');
    await run(workers(), recordLeaveUnavailability, { entityId: E, leaveRequestId: leave });
    // The person's own row, and one a scheduler recorded by hand for the same days.
    const byHand = await run<UnavailabilityDto>(manager, recordUnavailability, {
      entityId: E,
      personId: engineer.id,
      startsAt: at('00:00', '2097-03-10'),
      endsAt: at('23:59', '2097-03-11'),
      kind: 'leave',
      note: 'schedule suite by hand',
    });
    const listed = async () =>
      (await asPrincipal(manager, (ctx) => listUnavailability(ctx, { entityId: E }))).items.filter(
        (i) => i.personId === engineer.id,
      );
    const before = await listed();
    expect(before).toHaveLength(2);
    const fromLeave = before.find((i) => i.approvedLeave);
    expect(before.filter((i) => !i.approvedLeave).map((i) => i.id)).toEqual([byHand.id]);
    expect(fromLeave).toMatchObject({ kind: 'leave', endsAt: at('00:00', '2097-03-12') });

    // Refused with its own sentence, and the days stay blocked.
    expect(
      await failure(manager, removeUnavailability, {
        entityId: E,
        unavailabilityId: fromLeave?.id,
      }),
    ).toMatchObject({ code: 'validation_failed', reason: 'unavailability_approved_leave' });
    // The one recorded by hand is removed as before.
    await run(manager, removeUnavailability, { entityId: E, unavailabilityId: byHand.id });
    expect((await listed()).map((i) => i.id)).toEqual([fromLeave?.id]);

    // A person still books over it, with a reason.
    const project = await makeProject();
    const input = visit(project, { engineerId: engineer.id }, '10:00', '11:00');
    const refused = await failure(manager, proposeSlot, input);
    expect(refused.reason).toBe('schedule_conflict');
    expect(
      await run<ScheduleSlotDto>(manager, proposeSlot, {
        ...input,
        overrideReason: 'the leave was approved in error',
        seenClashes: shownIn(refused),
      }),
    ).toMatchObject({ conflicts: [expect.objectContaining({ kind: 'unavailable' })] });
  });

  it('names the leave to a scheduler who may read it, and to nobody else that it came from one', async () => {
    const engineer = await person('field_engineer');
    const leave = await approvedLeave(engineer, '2097-03-10', '2097-03-11');
    await run(workers(), recordLeaveUnavailability, { entityId: E, leaveRequestId: leave });
    const answers: Record<string, unknown> = {};
    for (const role of ['executive', 'general_manager', 'project_manager'] as const) {
      const user = await createTestUser([{ entityId: E, roleKey: role }], {
        name: `schedule suite ${role}`,
      });
      const who = principalFor(role, [E], { id: user.id });
      for (const pool of SWEEP_POOLS) {
        const { line, reads } = await asPrincipalOn(who, pool, async (ctx) => ({
          line: (await listUnavailability(ctx, { entityId: E })).items.find(
            (i) => i.personId === engineer.id,
          ),
          reads: (await ctx.tx.execute(
            sql`select id from leave_requests where id = ${leave}::uuid`,
          )) as unknown as unknown[],
        }));
        // The link is there exactly when the leave itself opens for them.
        expect(line).toMatchObject({
          approvedLeave: true,
          leaveRequestId: reads.length === 0 ? null : leave,
        });
      }
      answers[role] = (
        await asPrincipal(who, (ctx) => listUnavailability(ctx, { entityId: E }))
      ).items.find((i) => i.personId === engineer.id)?.leaveRequestId;
    }
    expect(answers).toEqual({ executive: leave, general_manager: leave, project_manager: null });
  });

  it('shows on the board of another company the person works in, by its time alone (SECURITY §3.2)', async () => {
    const engineer = await person('field_engineer', [E, OTHER]);
    const leave = await approvedLeave(engineer, '2097-03-10', '2097-03-11');
    await run(workers(), recordLeaveUnavailability, { entityId: E, leaveRequestId: leave });
    const theirs = await asPrincipal(otherManager, (ctx) =>
      scheduleBoard(ctx, { entityId: OTHER, firstDay: '2097-03-08', days: 7 }),
    );
    expect(theirs.away.filter((a) => a.personId === engineer.id)).toEqual([
      expect.objectContaining({
        kind: null,
        startsAt: at('00:00', '2097-03-10'),
        endsAt: at('00:00', '2097-03-12'),
        ownCompany: false,
      }),
    ]);
    // A visit planned there on those days clashes, without the reason; its own list of time away
    // stays the company's.
    const planned = await makeProject(HERE, OTHER);
    const check = await asPrincipal(otherManager, (ctx) =>
      checkScheduleVisit(ctx, {
        entityId: OTHER,
        projectId: planned.projectId,
        engineerId: engineer.id,
        startsAt: at('10:00'),
        endsAt: at('11:00'),
      }),
    );
    expect(check.conflicts).toEqual([
      expect.objectContaining({ kind: 'unavailable', unavailabilityKind: null }),
    ]);
    const listed = await asPrincipal(otherManager, (ctx) =>
      listUnavailability(ctx, { entityId: OTHER }),
    );
    expect(listed.items.filter((i) => i.personId === engineer.id)).toEqual([]);
  });

  it('the clash and the free times follow a cancelled leave, and a visit stays where it is', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    const booked = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(project, { engineerId: engineer.id }, '10:00', '11:00'),
    );
    const leave = await approvedLeave(engineer, '2097-03-10', '2097-03-11');
    const record = () =>
      run(workers(), recordLeaveUnavailability, { entityId: E, leaveRequestId: leave });
    await record();
    const shown = async () =>
      (
        await asPrincipal(manager, (ctx) =>
          scheduleBoard(ctx, { entityId: E, firstDay: '2097-03-08', days: 7 }),
        )
      ).slots.find((x) => x.id === booked.id);
    /** Whether the 11th, on both sides of its midnight in India, is free for the engineer. */
    const free = async (startsAt: string, endsAt: string) =>
      (
        await asPrincipal(manager, (ctx) =>
          checkScheduleVisit(ctx, {
            entityId: E,
            projectId: project.projectId,
            engineerId: engineer.id,
            startsAt,
            endsAt,
          }),
        )
      ).conflicts.length === 0;
    const lastHourOf10 = ['2097-03-10T17:30:00.000Z', '2097-03-10T18:30:00.000Z'] as const;
    const firstHourOf11 = ['2097-03-10T18:30:00.000Z', '2097-03-10T19:30:00.000Z'] as const;
    expect((await shown())?.conflicts).toHaveLength(1);
    expect([await free(...lastHourOf10), await free(...firstHourOf11)]).toEqual([false, false]);

    // The leave now ends on the 10th: its last hour stays blocked, the 11th's first is free.
    await cancelLeave(leave, '2097-03-10');
    expect(await record()).toEqual({ recorded: 1, removed: 1 });
    expect((await shown())?.conflicts).toHaveLength(1);
    expect([await free(...lastHourOf10), await free(...firstHourOf11)]).toEqual([false, true]);
  });

  /** Gives a person another role in company 2, as `admin.user.role.set` leaves it, or none. */
  const setRole = (who: Principal, roleKey: string | null) =>
    asMigrator((m) =>
      roleKey === null
        ? m`delete from user_entity_roles where user_id = ${who.id} and entity_id = ${E}`
        : m`update user_entity_roles
               set role_id = (select id from roles where key = ${roleKey})
             where user_id = ${who.id} and entity_id = ${E}`,
    );
  const followPerson = (who: Principal) =>
    run<{ recorded: number; removed: number }>(workers(), recordPersonLeaveUnavailability, {
      entityId: E,
      personId: who.id,
    });
  const settle = () =>
    run<{ recorded: number; removed: number }>(workers(), settleLeaveUnavailability, {
      entityId: E,
    });
  const awayRows = async (leave: string) =>
    (
      await asMigrator(
        (m) => m<{ id: string }[]>`select id from unavailability where leave_request_id = ${leave}`,
      )
    ).length;
  /** The people named by the visit-people events the last commands wrote about `who`. */
  const toldOf = async (who: Principal) =>
    (
      await asMigrator(
        (m) => m<{ entity_id: number }[]>`
          select entity_id from outbox_events
           where type = 'projects.visit_people.changed' and aggregate_id = ${who.id}`,
      )
    ).length;

  it('an engineer who changes role keeps the clash until the visit is somebody else’s', async () => {
    const engineer = await person('field_engineer');
    const next = await person('field_engineer');
    const project = await makeProject();
    const booked = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(project, { engineerId: engineer.id }, '10:00', '11:00'),
    );
    const leave = await approvedLeave(engineer, '2097-03-10', '2097-03-11');
    await run(workers(), recordLeaveUnavailability, { entityId: E, leaveRequestId: leave });
    // A Field Engineer's visit raises nothing: the leave is on the board either way.
    expect(await toldOf(engineer)).toBe(0);
    const clash = async () =>
      (
        await asPrincipal(manager, (ctx) =>
          scheduleBoard(ctx, { entityId: E, firstDay: '2097-03-08', days: 7 }),
        )
      ).slots.find((x) => x.id === booked.id)?.conflicts;

    await setRole(engineer, 'accounts');
    expect(await followPerson(engineer)).toEqual({ recorded: 0, removed: 0 });
    expect(await clash()).toEqual([expect.objectContaining({ personId: engineer.id })]);
    // Off the company altogether, the visit is still booked for them, and so is the clash.
    await setRole(engineer, null);
    expect(await followPerson(engineer)).toEqual({ recorded: 0, removed: 0 });
    await settle();
    expect(await awayRows(leave)).toBe(1);

    // Given to somebody else, the visit has no clash, and the leave comes off the board.
    await run(manager, moveSlot, {
      entityId: E,
      slotId: booked.id,
      engineerId: next.id,
      crewId: null,
      startsAt: booked.startsAt,
      endsAt: booked.endsAt,
      overrideReason: null,
    });
    expect(await toldOf(engineer)).toBe(1);
    expect(await toldOf(next)).toBe(0);
    expect(await clash()).toEqual([]);
    expect(await followPerson(engineer)).toEqual({ recorded: 0, removed: 1 });
    expect(await awayRows(leave)).toBe(0);
  });

  it('a visit alone puts a person’s leave on the board, and its cancellation takes it off', async () => {
    const helper = await person('accounts');
    const project = await makeProject();
    const leave = await approvedLeave(helper, '2097-03-10', '2097-03-11');
    expect(await followPerson(helper)).toEqual({ recorded: 0, removed: 0 });
    const first = visit(project, { engineerId: helper.id }, '10:00', '11:00');
    // The save names the leave before the board holds it; the board's own check does not, since it
    // would let whoever books visits look a person's leave up day by day.
    expect(await failure(manager, proposeSlot, first)).toMatchObject({
      reason: 'schedule_conflict',
      details: { conflicts: [{ kind: 'unavailable', personId: helper.id }] },
    });
    const booked = await run<ScheduleSlotDto>(manager, proposeSlot, {
      ...first,
      overrideReason: 'they come back for the visit',
      seenClashes: [leaveShown(helper.id)],
    });
    expect(await toldOf(helper)).toBe(1);
    expect(await followPerson(helper)).toEqual({ recorded: 1, removed: 0 });
    // Another company's schedule holds nothing of it.
    expect(
      await run(workers(OTHER), recordPersonLeaveUnavailability, {
        entityId: OTHER,
        personId: helper.id,
      }),
    ).toEqual({ recorded: 0, removed: 0 });
    await run(manager, cancelSlot, { entityId: E, slotId: booked.id, reason: 'given up' });
    expect(await toldOf(helper)).toBe(2);
    expect(await followPerson(helper)).toEqual({ recorded: 0, removed: 1 });
    expect(await awayRows(leave)).toBe(0);
  });

  it('a visit that has passed holds no leave: the daily run takes it off, and no other', async () => {
    const [past, ahead, engineer] = [
      await person('field_engineer'),
      await person('field_engineer'),
      await person('field_engineer'),
    ];
    const leaves: string[] = [];
    const slots: string[] = [];
    for (const who of [past, ahead, engineer]) {
      const project = await makeProject();
      const slot = await run<ScheduleSlotDto>(
        manager,
        proposeSlot,
        visit(project, { engineerId: who.id }, '10:00', '11:00'),
      );
      slots.push(slot.id);
      const leave = await approvedLeave(who, '2097-03-10', '2097-03-11');
      leaves.push(leave);
      await run(workers(), recordLeaveUnavailability, { entityId: E, leaveRequestId: leave });
    }
    await setRole(past, 'accounts');
    await setRole(ahead, 'accounts');
    // Written past the visit's own guard, which lets no visit begin in the past.
    const endsAt = (slot: string | undefined, end: string) =>
      asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`update schedule_slots
                      set starts_at = now() + ${end}::interval - interval '12 hours',
                          ends_at = now() + ${end}::interval
                    where id = ${slot ?? ''}`;
        }),
      );
    // Twelve hours long, the longest a visit may be: one with a minute left, one just over.
    await endsAt(slots[0], '1 minute');
    await endsAt(slots[1], '1 minute');
    await endsAt(slots[2], '-1 minute');
    await settle();
    expect(await Promise.all(leaves.map(awayRows))).toEqual([1, 1, 1]);
    await endsAt(slots[0], '-1 minute');
    expect(await settle()).toEqual({ recorded: 0, removed: 1 });
    expect(await Promise.all(leaves.map(awayRows))).toEqual([0, 1, 1]);
    expect(await settle()).toEqual({ recorded: 0, removed: 0 });
  });

  it('a person who joins a crew brings their leave to its visits, and it stays while the crew has one', async () => {
    const [lead, helper] = [await person('field_engineer'), await person('accounts')];
    const joining = (members: Principal[], crewId: string | null, archived = false) => ({
      entityId: E,
      crewId,
      name: `schedule suite ${lead.id.slice(-6)}`,
      leadId: lead.id,
      memberIds: members.map((x) => x.id),
      archived,
      overrideReason: null,
    });
    const crewOf = (members: Principal[], crewId: string | null, archived = false) =>
      run<CrewDto>(manager, saveCrew, joining(members, crewId, archived));
    const crew = await crewOf([lead], null);
    const project = await makeProject();
    const booked = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(project, { crewId: crew.id }, '10:00', '11:00'),
    );
    const leave = await approvedLeave(helper, '2097-03-10', '2097-03-11');
    const clash = async () =>
      (
        await asPrincipal(manager, (ctx) =>
          scheduleBoard(ctx, { entityId: E, firstDay: '2097-03-08', days: 7 }),
        )
      ).slots.find((x) => x.id === booked.id)?.conflicts;

    // The save names the leave itself, before its event has put it on the board.
    const refused = await failure(manager, saveCrew, joining([lead, helper], crew.id));
    expect(refused).toMatchObject({ code: 'conflict', reason: 'crew_schedule_conflict' });
    expect(refused.details?.conflicts).toEqual([
      {
        kind: 'unavailable',
        personId: helper.id,
        slotId: null,
        projectNo: null,
        customerName: null,
        unavailabilityId: null,
        unavailabilityKind: 'leave',
        neededMin: null,
        gapMin: null,
      },
    ]);
    expect(await toldOf(helper)).toBe(0);
    await run(manager, saveCrew, {
      ...joining([lead, helper], crew.id),
      overrideReason: 'they come back for the visit',
      seenClashes: shownIn(refused),
    });
    expect((await auditOf(crew.id, 'projects.crew.save')).at(-1)?.after).toMatchObject({
      overrideReason: 'they come back for the visit',
      conflicts: [{ kind: 'unavailable', personId: helper.id }],
    });
    expect(await toldOf(helper)).toBe(1);
    expect(await clash()).toEqual([]);
    expect(await followPerson(helper)).toEqual({ recorded: 1, removed: 0 });
    expect(await clash()).toEqual([
      expect.objectContaining({ kind: 'unavailable', personId: helper.id }),
    ]);

    // The crew is archived once it has no visit to come, and the leave comes off with it.
    expect(await failure(manager, saveCrew, joining([lead, helper], crew.id, true))).toMatchObject({
      code: 'conflict',
      reason: 'crew_has_visits',
    });
    expect(await followPerson(helper)).toEqual({ recorded: 0, removed: 0 });
    await run(manager, cancelSlot, { entityId: E, slotId: booked.id, reason: 'the crew is gone' });
    expect(await followPerson(helper)).toEqual({ recorded: 0, removed: 0 });
    await crewOf([lead, helper], crew.id, true);
    expect(await toldOf(helper)).toBe(2);
    expect(await followPerson(helper)).toEqual({ recorded: 0, removed: 1 });
    expect(await awayRows(leave)).toBe(0);
  });

  it('a person who joins a crew is named for the leave that meets its visits, and for no other', async () => {
    const lead = await person('field_engineer');
    const [near, past, waits, elsewhere, stranger] = [
      await person('accounts'),
      await person('accounts'),
      await person('accounts'),
      await person('accounts', [E, OTHER]),
      await person('accounts'),
    ];
    const crew = {
      entityId: E,
      name: `schedule suite ${lead.id.slice(-6)}`,
      leadId: lead.id,
      memberIds: [lead.id],
    };
    const { id: crewId } = await run<CrewDto>(manager, saveCrew, crew);
    const project = await makeProject();
    await run(manager, proposeSlot, visit(project, { crewId }, '10:00', '11:00'));
    await approvedLeave(near, '2097-03-11', '2097-03-12');
    await approvedLeave(past, '2020-03-02', '2020-03-03');
    const asked = await approvedLeave(waits, '2097-03-10', '2097-03-10');
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update leave_requests set state = 'requested', decided_by = null, decided_at = null
                  where id = ${asked}`;
      }),
    );
    await approvedLeave(stranger, '2097-03-10', '2097-03-10');
    // Leave the day after, leave gone by and leave still waiting say nothing of a visit's day.
    await expect(
      run(manager, saveCrew, {
        ...crew,
        crewId,
        memberIds: [lead.id, near.id, past.id, waits.id],
      }),
    ).resolves.toBeDefined();
    // Leave another company approved is named, without its kind.
    await approvedLeave(elsewhere, '2097-03-10', '2097-03-10', OTHER);
    const refused = await failure(manager, saveCrew, {
      ...crew,
      crewId,
      memberIds: [lead.id, elsewhere.id],
    });
    expect(refused.details?.conflicts).toEqual([
      expect.objectContaining({
        kind: 'unavailable',
        personId: elsewhere.id,
        unavailabilityKind: null,
      }),
    ]);
  });

  it('a visit moved to another day tells of whoever is on it, also after its day has passed', async () => {
    const helper = await person('accounts');
    const project = await makeProject();
    const booked = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(project, { engineerId: helper.id }, '10:00', '11:00'),
    );
    const leave = await approvedLeave(helper, '2097-03-10', '2097-03-11');
    expect(await followPerson(helper)).toEqual({ recorded: 1, removed: 0 });
    // Its day passes, and the daily run takes the leave off.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update schedule_slots
                    set starts_at = now() - interval '26 hours', ends_at = now() - interval '25 hours'
                  where id = ${booked.id}`;
      }),
    );
    await settle();
    expect(await awayRows(leave)).toBe(0);
    const told = await toldOf(helper);
    const move = (from: string, to: string, day?: string) =>
      run(manager, moveSlot, {
        entityId: E,
        slotId: booked.id,
        engineerId: helper.id,
        crewId: null,
        startsAt: at(from, day),
        endsAt: at(to, day),
        overrideReason: 'the customer asked for it',
        seenClashes: [leaveShown(helper.id)],
      });
    // Moved ahead for the same person, onto a day of the leave.
    await move('10:00', '11:00');
    expect(await toldOf(helper)).toBe(told + 1);
    expect(await followPerson(helper)).toEqual({ recorded: 1, removed: 0 });
    const board = await asPrincipal(manager, (ctx) =>
      scheduleBoard(ctx, { entityId: E, firstDay: '2097-03-08', days: 7 }),
    );
    expect(board.slots.find((x) => x.id === booked.id)?.conflicts).toEqual([
      expect.objectContaining({ kind: 'unavailable', personId: helper.id }),
    ]);
    // Later the same day, which the daily run may already have settled, and another day.
    await move('15:00', '16:00');
    await move('15:00', '16:00', '2097-03-12');
    expect(await toldOf(helper)).toBe(told + 3);
    // Saved again where it stands, it tells nothing.
    await move('15:00', '16:00', '2097-03-12');
    expect(await toldOf(helper)).toBe(told + 3);
  });

  it('the end of a project tells of the people on the visits it cancels, by name and in a crew', async () => {
    const [helper, mate, lead] = [
      await person('accounts'),
      await person('accounts'),
      await person('field_engineer'),
    ];
    const crew = await run<CrewDto>(manager, saveCrew, {
      entityId: E,
      name: `schedule suite ${lead.id.slice(-6)}`,
      leadId: lead.id,
      memberIds: [lead.id, mate.id],
    });
    const project = await makeProject();
    await run(manager, proposeSlot, visit(project, { engineerId: helper.id }, '10:00', '11:00'));
    await run(manager, proposeSlot, visit(project, { crewId: crew.id }, '12:00', '13:00'));
    const leaves = [
      await approvedLeave(helper, '2097-03-10', '2097-03-11'),
      await approvedLeave(mate, '2097-03-20', '2097-03-21'),
    ];
    // A crew that left the board while it still could: its visit alone keeps its people there.
    await asMigrator((m) => m`update crews set archived_at = now() where id = ${crew.id}`);
    for (const who of [helper, mate]) await followPerson(who);
    expect(await Promise.all(leaves.map(awayRows))).toEqual([1, 1]);
    const told = [await toldOf(helper), await toldOf(mate), await toldOf(lead)];

    await run(manager, cancelProject, {
      entityId: E,
      projectId: project.projectId,
      reason: 'schedule suite',
      seenVisits: { toCome: 2, told: 0 },
    });
    expect([await toldOf(helper), await toldOf(mate), await toldOf(lead)]).toEqual([
      (told[0] ?? 0) + 1,
      (told[1] ?? 0) + 1,
      told[2],
    ]);
    for (const who of [helper, mate]) await followPerson(who);
    expect(await Promise.all(leaves.map(awayRows))).toEqual([0, 0]);
  });

  it('the end of a project takes its people’s leave off by itself, but not for a visit gone by, one of another company or a second end', async () => {
    const [gone, past, busy] = [
      await person('accounts'),
      await person('accounts'),
      await person('accounts', [E, OTHER]),
    ];
    const project = await makeProject();
    const elsewhere = await makeProject(HERE, OTHER);
    await run(manager, proposeSlot, visit(project, { engineerId: gone.id }, '10:00', '11:00'));
    const over = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(project, { engineerId: past.id }, '12:00', '13:00'),
    );
    await run(manager, proposeSlot, visit(project, { engineerId: busy.id }, '14:00', '15:00'));
    await run(
      otherManager,
      proposeSlot,
      visit(elsewhere, { engineerId: busy.id }, '17:00', '18:00'),
    );
    const people = [gone, past, busy];
    const leaves: string[] = [];
    for (const who of people) {
      leaves.push(await approvedLeave(who, '2097-03-10', '2097-03-11'));
      await followPerson(who);
    }
    const rows = () => Promise.all(leaves.map(awayRows));
    const told = () => Promise.all(people.map(toldOf));
    expect(await rows()).toEqual([1, 1, 1]);
    // Its time comes and goes, and the daily run has not been since.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update schedule_slots
                    set starts_at = now() - interval '2 hours', ends_at = now() - interval '1 hour'
                  where id = ${over.id}`;
      }),
    );
    const before = await told();
    const end = (toCome: number) => ({
      entityId: E,
      projectId: project.projectId,
      reason: 'schedule suite',
      seenVisits: { toCome, told: 0 },
    });
    /** The worker, for each person an event since `from` names, and never the daily run. */
    const work = async (from: number[]) => {
      const now = await told();
      for (const [i, who] of people.entries()) {
        if (now[i] !== from[i]) await followPerson(who);
      }
    };

    await run(manager, cancelProject, end(2));
    expect(await told()).toEqual(before.map((n, i) => (i === 1 ? n : n + 1)));
    await work(before);
    // The visit gone by was not cancelled, and the other company's still holds the leave.
    expect(await rows()).toEqual([0, 1, 1]);

    const after = await told();
    // Refused as a project already ended, not for the visits the question named.
    const again = await failure(manager, cancelProject, end(0));
    expect(again.code).toBe('conflict');
    expect(again.reason).not.toBe('project_visits_changed');
    expect(await told()).toEqual(after);
    expect(await rows()).toEqual([0, 1, 1]);
  });

  it('leave of a company the person goes on no visits for is named where they do go on them', async () => {
    // On the staff of company 1 with an Accounts role there, and a Field Engineer in company 2.
    const user = await createTestUser(
      [
        { entityId: OTHER, roleKey: 'accounts' },
        { entityId: E, roleKey: 'field_engineer' },
      ],
      { name: 'schedule suite two roles' },
    );
    const both = principalFor('field_engineer', [E], { id: user.id });
    const leave = await approvedLeave(both, '2097-03-10', '2097-03-11', OTHER);
    expect(
      await run(workers(OTHER), recordLeaveUnavailability, {
        entityId: OTHER,
        leaveRequestId: leave,
      }),
    ).toEqual({ recorded: 1, removed: 0 });
    const project = await makeProject();
    expect(
      await failure(
        manager,
        proposeSlot,
        visit(project, { engineerId: both.id }, '10:00', '11:00'),
      ),
    ).toMatchObject({
      reason: 'schedule_conflict',
      details: { conflicts: [{ kind: 'unavailable', unavailabilityKind: null }] },
    });
  });

  it('whoever books visits is told leave from today on, never leave gone by', async () => {
    const engineer = await person('field_engineer');
    const [today] = await asMigrator(
      (m) => m<{ day: string; before: string; start: Date }[]>`
        select to_char(d, 'YYYY-MM-DD') as day, to_char(d - 3, 'YYYY-MM-DD') as before,
               d::timestamp at time zone 'Asia/Kolkata' as start
          from (select (now() at time zone 'Asia/Kolkata')::date as d) as x`,
    );
    if (!today) throw new Error('no day');
    const over = await approvedLeave(engineer, '2021-03-01', '2021-03-02');
    // Under way for three days: only today and what follows is told.
    const running = nextId();
    await asMigrator(
      (
        m,
      ) => m`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date, to_date,
                 days, state, requested_by, decided_by, decided_at)
               select ${running}, entity_id, employee_id, leave_type_id, ${today.before}, ${today.day}, 2,
                      'approved', requested_by, decided_by, now()
                 from leave_requests where id = ${over}`,
    );
    for (const leaveRequestId of [over, running])
      await run(workers(), recordLeaveUnavailability, { entityId: E, leaveRequestId });
    const told = async (who: Principal) =>
      (await asPrincipal(who, (ctx) =>
        ctx.tx.execute(
          sql`select leave_request_id::text as leave, starts_at from unavailability
               where person_id = ${engineer.id} and leave_request_id is not null`,
        ),
      )) as unknown as { leave: string; starts_at: Date | string }[];
    expect((await told(manager)).map((r) => [r.leave, new Date(r.starts_at)])).toEqual([
      [running, today.start],
    ]);
    // The day after, before the daily run has come: the row stands, and no scheduler reads it.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update unavailability set starts_at = starts_at - interval '1 day',
                        ends_at = ends_at - interval '1 day'
                  where leave_request_id = ${running}`;
        await tx`update leave_requests set to_date = to_date - 1 where id = ${running}`;
      }),
    );
    expect(await told(manager)).toEqual([]);
    const busy = await asPrincipal(manager, (ctx) =>
      ctx.tx.execute(
        sql`select kind from app.schedule_busy(${`{${engineer.id}}`}::uuid[],
              now() - interval '5 days', now() + interval '5 days')`,
      ),
    );
    expect(busy).toHaveLength(0);
    // The daily run takes it off.
    await settle();
    expect(await awayRows(running)).toBe(0);
  });

  describe('a reason given for another clash', () => {
    /** The clashes a save was refused for, as `kind` alone, or undefined when it was saved. */
    const refusedFor = async (command: AnyCommand, input: unknown) => {
      const refused = await failure(manager, command, input);
      if (refused.code === undefined) return undefined;
      expect(refused).toMatchObject({
        code: 'conflict',
        reason: command === saveCrew ? 'crew_schedule_conflict_unseen' : 'schedule_conflict_unseen',
      });
      return (refused.details?.conflicts as { kind: string; unavailabilityKind: string | null }[])
        .map((c) => c.unavailabilityKind ?? c.kind)
        .sort();
    };

    it('carries no visit over leave nobody was told of: each save asks again, naming it', async () => {
      const helper = await person('accounts');
      const [busy, moving] = [await makeProject(), await makeProject()];
      const reason = { overrideReason: 'both jobs are short' };
      const booked = await run<ScheduleSlotDto>(
        manager,
        proposeSlot,
        visit(moving, { engineerId: helper.id }, '16:00', '17:00'),
      );
      await run(manager, proposeSlot, visit(busy, { engineerId: helper.id }, '10:00', '11:00'));
      await approvedLeave(helper, '2097-03-10', '2097-03-11');
      const both = ['double_booking', 'leave'];

      // Booked anew, proposed or at once.
      const input = visit(await makeProject(), { engineerId: helper.id }, '10:00', '11:00');
      for (const command of [proposeSlot, bookVisit]) {
        expect(await refusedFor(command, { ...input, ...reason })).toEqual(both);
      }
      await expect(over(bookVisit, input, reason.overrideReason)).resolves.toMatchObject({
        state: 'confirmed',
        overrideReason: reason.overrideReason,
      });
      // Moved onto that hour, and booked where it stands.
      const place = {
        entityId: E,
        slotId: booked.id,
        engineerId: helper.id,
        crewId: null,
        startsAt: at('10:00'),
        endsAt: at('11:00'),
      };
      expect(await refusedFor(moveSlot, { ...place, ...reason })).toContain('leave');
      await expect(over(moveSlot, place, reason.overrideReason)).resolves.toBeDefined();
      const ref = { entityId: E, slotId: booked.id };
      expect(await refusedFor(confirmSlot, { ...ref, ...reason })).toContain('leave');
      await expect(over(confirmSlot, ref, reason.overrideReason)).resolves.toMatchObject({
        state: 'confirmed',
      });
      // What was named with it stays on the trail.
      expect((await auditOf(booked.id, 'projects.slot.confirm')).at(-1)?.after).toMatchObject({
        overrideReason: reason.overrideReason,
        conflicts: expect.arrayContaining([
          expect.objectContaining({ personId: helper.id, unavailabilityKind: 'leave' }),
        ]) as unknown,
      });
    });

    it('nor another person, nor leave when training was named, nor another company’s time away', async () => {
      const both = await person('accounts', [E, OTHER]);
      const other = await person('accounts');
      const project = await makeProject();
      await approvedLeave(both, '2097-03-10', '2097-03-10', OTHER);
      const input = {
        ...visit(project, { engineerId: both.id }, '10:00', '11:00'),
        overrideReason: 'they come in for an hour',
      };
      for (const seenClashes of [
        [],
        [leaveShown(other.id, null)],
        [leaveShown(both.id, 'training')],
        // The scheduler is not told that another company's is leave, so the form cannot have been.
        [leaveShown(both.id)],
      ]) {
        expect(await refusedFor(proposeSlot, { ...input, seenClashes })).toEqual(['unavailable']);
      }
      await expect(
        run(manager, proposeSlot, { ...input, seenClashes: [leaveShown(both.id, null)] }),
      ).resolves.toMatchObject({ state: 'proposed' });
    });

    it('brings nobody into a crew over leave nobody was told of', async () => {
      const [lead, busy, away] = [
        await person('field_engineer'),
        await person('field_engineer'),
        await person('accounts'),
      ];
      const crew = {
        entityId: E,
        name: `schedule suite crew ${inLetters(lead.id.slice(-8))}`,
        leadId: lead.id,
        memberIds: [lead.id],
      };
      const { id: crewId } = await run<CrewDto>(manager, saveCrew, crew);
      await run(manager, proposeSlot, visit(await makeProject(), { crewId }, '10:00', '11:00'));
      await run(
        manager,
        proposeSlot,
        visit(await makeProject(), { engineerId: busy.id }, '10:00', '11:00'),
      );
      await approvedLeave(away, '2097-03-10', '2097-03-10');
      const change = {
        ...crew,
        crewId,
        memberIds: [lead.id, busy.id, away.id],
      };
      const overrideReason = 'the first job ends early';
      expect(await refusedFor(saveCrew, { ...change, overrideReason })).toEqual([
        'double_booking',
        'leave',
      ]);
      await expect(over<CrewDto>(saveCrew, change, overrideReason)).resolves.toMatchObject({
        memberIds: [lead.id, busy.id, away.id].sort(),
      });
    });
  });

  describe('leave under way', () => {
    /**
     * Approved leave of `who` from three days ago to `last` days from today, on the schedule since
     * before it began, so that its row holds the first day; with `onSchedule` false, not on it yet.
     */
    async function underWay(who: Principal, last = 2, onSchedule = true) {
      const [days] = await asMigrator(
        (m) => m<
          { first: string; last: string; began: Date; today: Date; over: Date; now: Date }[]
        >`
          select to_char(d - 3, 'YYYY-MM-DD') as first, to_char(d + ${last}::int, 'YYYY-MM-DD') as last,
                 (d - 3)::timestamp at time zone 'Asia/Kolkata' as began,
                 d::timestamp at time zone 'Asia/Kolkata' as today,
                 (d + ${last}::int + 1)::timestamp at time zone 'Asia/Kolkata' as over, now() as now
            from (select (now() at time zone 'Asia/Kolkata')::date as d) as x`,
      );
      if (!days) throw new Error('no day');
      const leave = await approvedLeave(who, days.first, days.last);
      const row = nextId();
      if (onSchedule) {
        await asMigrator(
          (m) => m`insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind,
                   leave_request_id, created_by)
                 values (${row}, ${E}, ${who.id}, ${days.began}, ${days.over}, 'leave', ${leave},
                         ${manager.id})`,
        );
      }
      return { ...days, leave, row };
    }
    const hours = (from: Date, n: number) => new Date(from.getTime() + n * 3_600_000);
    const busy = (who: Principal, from: Date, to: Date, pool: 'app_user' | 'app_reader') =>
      asPrincipalOn(manager, pool, async (ctx) =>
        (await busyFacts(ctx.tx, [who.id], from, to)).away.map((a) => [a.startsAt, a.kind]),
      );
    /** What the save of a visit from `from` to `to` finds that the schedule does not hold. */
    const met = (who: Principal, from: Date, to: Date) =>
      asPrincipal(manager, async (ctx) =>
        (await leaveMeeting(ctx.tx, { entityId: E, startsAt: from, endsAt: to }, [who.id])).map(
          (a) => a.kind,
        ),
      );

    it('its row gives a scheduler no day gone by, on either pool; the person, HR and who approves read its first day', async () => {
      const engineer = await person('field_engineer');
      const { leave, row, first, began, today } = await underWay(engineer);
      const rows = (who: Principal, pool: 'app_user' | 'app_reader') =>
        asPrincipalOn(who, pool, async (ctx) => {
          const found = (await ctx.tx.execute(
            sql`select starts_at from unavailability where id = ${row}`,
          )) as unknown as { starts_at: Date | string }[];
          return found.map((r) => new Date(r.starts_at));
        });
      const firstDay = async (who: Principal) =>
        asPrincipal(who, async (ctx) => {
          const found = (await ctx.tx.execute(
            sql`select from_date::text as first from leave_requests where id = ${leave}`,
          )) as unknown as { first: string }[];
          return found.map((r) => r.first);
        });
      for (const pool of ['app_user', 'app_reader'] as const) {
        const told = await rows(manager, pool);
        expect(told.filter((startsAt) => startsAt < today)).toEqual([]);
        expect(await rows(engineer, pool)).toEqual([began]);
      }
      expect(await firstDay(engineer)).toEqual([first]);
      for (const role of ['hr_admin', 'general_manager', 'executive'] as const) {
        const user = await createTestUser([{ entityId: E, roleKey: role }], {
          name: 'schedule suite reader',
        });
        const who = principalFor(role, [E], { id: user.id });
        expect({ role, first: await firstDay(who) }).toEqual({ role, first: [first] });
      }
      expect(await firstDay(manager)).toEqual([]);
    });

    it('Time away lists it from today, once, also a scheduler’s own, and nobody takes it off', async () => {
      const engineer = await person('field_engineer');
      const both = await person('project_manager');
      for (const who of [engineer, both]) {
        const { row, today, over } = await underWay(who);
        for (const reader of [manager, both]) {
          const { items } = await asPrincipal(reader, (ctx) =>
            listUnavailability(ctx, { entityId: E }),
          );
          expect(items.filter((i) => i.personId === who.id)).toEqual([
            expect.objectContaining({
              id: row,
              startsAt: today.toISOString(),
              endsAt: over.toISOString(),
              kind: 'leave',
              note: null,
              approvedLeave: true,
            }),
          ]);
          const starts = items.map((i) => i.startsAt);
          expect(starts).toEqual([...starts].sort());
        }
        expect(
          await failure(manager, removeUnavailability, { entityId: E, unavailabilityId: row }),
        ).toMatchObject({ code: 'validation_failed', reason: 'unavailability_approved_leave' });
      }
    });

    it('Time away names the leave it came from to whoever reads that leave, on either pool', async () => {
      const engineer = await person('field_engineer');
      const { leave, today } = await underWay(engineer);
      const user = await createTestUser([{ entityId: E, roleKey: 'general_manager' }], {
        name: 'schedule suite reader',
      });
      const approver = principalFor('general_manager', [E], { id: user.id });
      for (const pool of ['app_user', 'app_reader'] as const) {
        for (const [who, leaveRequestId] of [
          [approver, leave],
          [manager, null],
        ] as const) {
          const { items } = await asPrincipalOn(who, pool, (ctx) =>
            listUnavailability(ctx, { entityId: E }),
          );
          expect(items.filter((i) => i.personId === engineer.id)).toEqual([
            expect.objectContaining({ startsAt: today.toISOString(), leaveRequestId }),
          ]);
        }
      }
    });

    it('busy times start it today', async () => {
      const engineer = await person('field_engineer');
      const { today, now } = await underWay(engineer);
      for (const pool of ['app_user', 'app_reader'] as const) {
        expect(await busy(engineer, hours(now, -120), hours(now, 120), pool)).toEqual([
          [today, 'leave'],
        ]);
      }
    });

    it('busy times asked about days gone by say nothing of it, day by day', async () => {
      const engineer = await person('field_engineer');
      const { today } = await underWay(engineer);
      const answers: unknown[] = [];
      for (let day = -5; day < 0; day += 1) {
        const from = hours(today, day * 24);
        answers.push(...(await busy(engineer, from, hours(from, 24), 'app_user')));
      }
      expect(answers).toEqual([]);
      expect(await busy(engineer, today, hours(today, 24), 'app_user')).toEqual([[today, 'leave']]);
      // Time away recorded by hand is told as it stands.
      await asMigrator(
        (
          m,
        ) => m`insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind, note, created_by)
               values (${nextId()}, ${E}, ${engineer.id}, ${hours(today, -48)}, ${hours(today, -24)},
                       'training', 'schedule suite', ${manager.id})`,
      );
      expect(await busy(engineer, hours(today, -48), hours(today, -24), 'app_user')).toEqual([
        [hours(today, -48), 'training'],
      ]);
    });

    it('a save finds it for a visit from today on, never for a time gone by', async () => {
      const helper = await person('accounts');
      const { today } = await underWay(helper, 2, false);
      const answers: unknown[] = [];
      for (let half = -10; half < 0; half += 1) {
        const from = hours(today, half * 12);
        answers.push(...(await met(helper, from, hours(from, 12))));
      }
      expect(answers).toEqual([]);
      expect(await met(helper, today, hours(today, 12))).toEqual(['leave']);
    });

    it('a save over midnight finds no leave that ended the day before', async () => {
      const helper = await person('accounts');
      const { today } = await underWay(helper, -1, false);
      expect(await met(helper, hours(today, -4), hours(today, 2))).toEqual([]);
      // Leave that goes on is met by the same visit.
      const other = await person('accounts');
      await underWay(other, 0, false);
      expect(await met(other, hours(today, -4), hours(today, 2))).toEqual(['leave']);
    });
  });

  it('a cancellation beside a booking: the visit is checked against one truth', async () => {
    for (const cancelledFirst of [true, false]) {
      const engineer = await person('field_engineer');
      const project = await makeProject();
      const leave = await approvedLeave(engineer, '2097-03-10', '2097-03-11');
      const record = () =>
        run(workers(), recordLeaveUnavailability, { entityId: E, leaveRequestId: leave });
      await record();
      await cancelLeave(leave);
      const book = () =>
        run<ScheduleSlotDto>(
          manager,
          proposeSlot,
          visit(project, { engineerId: engineer.id }, '10:00', '11:00'),
        );
      // Both wait for the engineer's schedule, held here, and are served in the order they came.
      const results = await asMigrator(async (m) => {
        await m`begin`;
        const started: Promise<unknown>[] = [];
        try {
          await m`select pg_advisory_xact_lock(hashtextextended(${`schedule:${engineer.id}`}, 0))`;
          for (const action of cancelledFirst ? [record, book] : [book, record]) {
            const next = action();
            next.catch(() => undefined);
            started.push(next);
            let held = 0;
            for (let i = 0; i < 150 && held < started.length; i += 1) {
              await new Promise((done) => setTimeout(done, 20));
              await m`select pg_stat_clear_snapshot()`;
              const [row] = await m<{ n: number }[]>`
                select count(*)::int as n from pg_stat_activity
                 where datname = current_database() and wait_event_type = 'Lock'`;
              held = row?.n ?? 0;
            }
            expect(held).toBe(started.length);
          }
        } finally {
          await m`commit`;
        }
        return Promise.allSettled(started);
      });
      const outcomes = results.map((r) =>
        r.status === 'fulfilled'
          ? 'done'
          : (r.reason as { details?: { reason?: unknown } }).details?.reason,
      );
      // Served first, the booking still meets the leave and is refused for a reason to be given.
      expect(outcomes).toEqual(cancelledFirst ? ['done', 'done'] : ['schedule_conflict', 'done']);
      if (!cancelledFirst) await expect(book()).resolves.toMatchObject({ state: 'proposed' });
    }
  });

  it('blocks from midnight in India, on both sides of 18:30 UTC, and not a minute more', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    const leave = await approvedLeave(engineer, '2097-03-10', '2097-03-11');
    await run(workers(), recordLeaveUnavailability, { entityId: E, leaveRequestId: leave });
    const clashes = async (startsAt: string, endsAt: string) =>
      (
        await asPrincipal(manager, (ctx) =>
          checkScheduleVisit(ctx, {
            entityId: E,
            projectId: project.projectId,
            engineerId: engineer.id,
            startsAt,
            endsAt,
          }),
        )
      ).conflicts.map((c) => c.kind);
    // The night before, up to midnight in India, which is 18:30 UTC.
    expect(await clashes('2097-03-09T17:30:00.000Z', '2097-03-09T18:30:00.000Z')).toEqual([]);
    // The first and the last hour of the leave.
    expect(await clashes('2097-03-09T18:30:00.000Z', '2097-03-09T19:30:00.000Z')).toEqual([
      'unavailable',
    ]);
    expect(await clashes('2097-03-11T17:30:00.000Z', '2097-03-11T18:30:00.000Z')).toEqual([
      'unavailable',
    ]);
    // The day after, from its midnight in India.
    expect(await clashes('2097-03-11T18:30:00.000Z', '2097-03-11T19:30:00.000Z')).toEqual([]);
  });
});

describe('the board, the queue and the slot finder', () => {
  const read = <T>(who: Principal, query: (ctx: never) => Promise<T>) =>
    asPrincipal(who, (context) => query(context as never));

  it("shows a week's visits with their conflicts as they stand, and each engineer's time away", async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    const first = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(project, { engineerId: engineer.id }, '10:00', '11:00'),
    );
    const second = await over<ScheduleSlotDto>(
      proposeSlot,
      visit(project, { engineerId: engineer.id }, '10:30', '11:30'),
      'schedule suite clash',
    );
    await run(manager, recordUnavailability, {
      entityId: E,
      personId: engineer.id,
      startsAt: at('14:00'),
      endsAt: at('18:00'),
      kind: 'training',
      note: 'schedule suite',
    });
    const board = await read(manager, (ctx) =>
      scheduleBoard(ctx, { entityId: E, firstDay: '2097-03-08', days: 7 }),
    );
    expect(board.rows).toContainEqual(
      expect.objectContaining({
        id: engineer.id,
        kind: 'engineer',
        name: 'schedule suite field_engineer',
      }),
    );
    const mine = board.slots.filter((x) => x.engineerId === engineer.id);
    expect(mine.map((x) => [x.id, x.conflicts.map((c) => c.slotId)])).toEqual([
      [first.id, [second.id]],
      [second.id, [first.id]],
    ]);
    expect(mine[0]).toMatchObject({ village: 'schedule suite village', lat: 26.9, lng: 75.8 });
    expect(board.away.filter((a) => a.personId === engineer.id)).toEqual([
      expect.objectContaining({ kind: 'training', ownCompany: true }),
    ]);
    // Another week shows none of them.
    const later = await read(manager, (ctx) =>
      scheduleBoard(ctx, { entityId: E, firstDay: '2097-03-15', days: 1 }),
    );
    expect(later.slots.filter((x) => x.engineerId === engineer.id)).toEqual([]);
  });

  it('lists a project in progress whose current step waits for a visit, until one is proposed', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    // The queue lists the 100 longest unchanged, so the project comes first whatever others wait.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update projects set updated_at = '2000-01-01' where id = ${project.projectId}`;
      }),
    );
    const queued = async () =>
      (await read(manager, (ctx) => scheduleQueue(ctx, { entityId: E }))).items.filter(
        (i) => i.projectId === project.projectId,
      );
    expect(await queued()).toEqual([
      expect.objectContaining({ milestoneId: project.stepId, stepKey: 'survey' }),
    ]);
    await run(manager, proposeSlot, visit(project, { engineerId: engineer.id }, '10:00', '11:00'));
    expect(await queued()).toEqual([]);
  });

  it("names a planned visit's conflicts before it is saved, and offers free times", async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject(THERE);
    const booked = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(await makeProject(HERE), { engineerId: engineer.id }, '09:30', '10:30'),
    );
    const check = await read(manager, (ctx) =>
      checkScheduleVisit(ctx, {
        entityId: E,
        projectId: project.projectId,
        engineerId: engineer.id,
        startsAt: at('10:40'),
        endsAt: at('11:40'),
      }),
    );
    expect(check.conflicts).toEqual([
      expect.objectContaining({ kind: 'travel_time', slotId: booked.id, neededMin: 47 }),
    ]);
    const free = await read(manager, (ctx) =>
      suggestScheduleSlots(
        ctx,
        {
          entityId: E,
          projectId: project.projectId,
          firstDay: '2097-03-10',
          days: 1,
          durationMin: 60,
        },
        new Date('2097-03-01T00:00:00Z'),
      ),
    );
    const theirs = free.suggestions.find((f) => f.engineerId === engineer.id);
    expect(theirs).toEqual({
      engineerId: engineer.id,
      startsAt: at('11:17'),
      endsAt: at('12:17'),
      travelMin: 32,
    });
  });

  it('is refused to an engineer and in another company; crews and time away are listed', async () => {
    const engineer = await person('field_engineer');
    for (const who of [engineer, otherManager]) {
      await expect(
        read(who, (ctx) => scheduleBoard(ctx, { entityId: E, firstDay: '2097-03-08', days: 7 })),
      ).rejects.toMatchObject({ code: 'forbidden' });
      await expect(read(who, (ctx) => scheduleQueue(ctx, { entityId: E }))).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
    const crew = await run<CrewDto>(manager, saveCrew, {
      entityId: E,
      name: `schedule suite crew ${inLetters(engineer.id.slice(-8))}`,
      leadId: engineer.id,
      memberIds: [engineer.id],
    });
    expect((await read(manager, (ctx) => listCrews(ctx, { entityId: E }))).crews).toContainEqual({
      ...crew,
      members: crew.memberIds.map((id) => ({
        id,
        name: 'schedule suite field_engineer',
        standing: 'goes',
      })),
      visitsToCome: 0,
      nextVisit: null,
    });
    const away = await run<UnavailabilityDto>(manager, recordUnavailability, {
      entityId: E,
      personId: engineer.id,
      startsAt: at('00:00', '2097-04-01'),
      endsAt: at('00:00', '2097-04-02'),
      kind: 'other',
      note: 'schedule suite',
    });
    expect(
      (await read(manager, (ctx) => listUnavailability(ctx, { entityId: E }))).items,
    ).toContainEqual({ ...away, leaveRequestId: null });
  });
});

// docs/runs/phase7/vs-visits.md, points 1, 5, 8, 9 and 10.
describe('one visit, what waits in each company, and the times for a move', () => {
  const FROM = new Date('2097-03-01T00:00:00Z');
  const pools = SWEEP_POOLS;
  type Ctx = RequestContext;
  const read = <T>(
    who: Principal,
    query: (ctx: Ctx) => Promise<T>,
    pool: (typeof pools)[number] = 'app_user',
  ) => asPrincipalOn(who, pool, query);
  const booked = (
    project: ProjectFacts,
    who: { engineerId?: string; crewId?: string },
    from: string,
    to: string,
    extra: Record<string, unknown> = {},
  ) => run<ScheduleSlotDto>(manager, proposeSlot, visit(project, who, from, to, extra));
  const one = (
    who: Principal,
    slotId: string,
    pool: (typeof pools)[number] = 'app_user',
    entityId = E,
    now = FROM,
  ) => read(who, (ctx) => scheduleVisit(ctx, { entityId, slotId }, now), pool);
  const crewOf = (name: string, members: Principal[]) =>
    run<CrewDto>(manager, saveCrew, {
      entityId: E,
      name: `schedule suite ${name} ${inLetters(members[0]?.id.slice(-4) ?? '')}`,
      leadId: members[0]?.id,
      memberIds: members.map((m) => m.id),
    });
  const asRaw = (change: (tx: MigratorTx) => Promise<unknown>) =>
    asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await change(tx);
      }),
    );

  for (const pool of pools) {
    it(`names the visit, its project, who comes and the day around it (${pool})`, async () => {
      const engineer = await person('field_engineer');
      const project = await makeProject();
      const slot = await booked(project, { engineerId: engineer.id }, '14:00', '15:00');
      const before = await booked(
        await makeProject(),
        { engineerId: engineer.id },
        '10:00',
        '11:00',
      );
      await booked(await makeProject(), { engineerId: engineer.id }, '10:00', '11:00', {
        startsAt: at('10:00', '2097-03-11'),
        endsAt: at('11:00', '2097-03-11'),
      });
      const found = await one(manager, slot.id, pool);
      expect(found).toMatchObject({
        visit: {
          id: slot.id,
          projectId: project.projectId,
          stepKey: 'survey',
          customerName: 'schedule suite customer',
          village: 'schedule suite village',
          lat: HERE.lat,
          state: 'proposed',
          byAssistant: false,
          byOrchestrator: false,
          conflicts: [],
        },
        who: 'schedule suite field_engineer',
        people: [{ id: engineer.id, name: 'schedule suite field_engineer' }],
        projectState: 'active',
        passed: false,
        confirmedAt: null,
        cancelReason: null,
        away: [],
        // It clashes with nothing, so it is offered no other time.
        moveTo: null,
      });
      // The other visit of that day, not the one of the next.
      expect(found.day.map((d) => [d.visit?.id, d.startsAt, d.visit?.stepKey])).toEqual([
        [before.id, at('10:00'), 'survey'],
      ]);
    });

    it(`is refused without the schedule, in another company and for a visit there is not (${pool})`, async () => {
      const engineer = await person('field_engineer');
      const slot = await booked(await makeProject(), { engineerId: engineer.id }, '14:00', '15:00');
      for (const role of ROLE_KEYS) {
        const may = ['executive', 'general_manager', 'project_manager', 'agent:orchestrator'];
        const answer = await one(principalFor(role, [E], { id: newId() }), slot.id, pool).then(
          () => 'read',
          (e: unknown) => (e as { code?: string }).code,
        );
        expect({ role, answer }).toEqual({
          role,
          answer: may.includes(role) ? 'read' : 'forbidden',
        });
      }
      // The engineer whose visit it is reads it in the app, never on this page.
      await expect(one(engineer, slot.id, pool)).rejects.toMatchObject({ code: 'forbidden' });
      await expect(one(otherManager, slot.id, pool)).rejects.toMatchObject({ code: 'forbidden' });
      await expect(one(otherManager, slot.id, pool, OTHER)).rejects.toMatchObject({
        code: 'not_found',
        details: { reason: 'slot_missing' },
      });
      await expect(one(manager, newId(), pool)).rejects.toMatchObject({ code: 'not_found' });
      const both = principalFor('project_manager', [E, OTHER], { id: manager.id });
      expect((await one(both, slot.id, pool)).visit.id).toBe(slot.id);
      await expect(one(both, slot.id, pool, OTHER)).rejects.toMatchObject({ code: 'not_found' });
    });
  }

  it('a clash is offered the first time everybody on it is free, that day or after it', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject(THERE);
    const other = await booked(
      await makeProject(HERE),
      { engineerId: engineer.id },
      '09:30',
      '12:00',
    );
    const clash = await over<ScheduleSlotDto>(
      proposeSlot,
      visit(project, { engineerId: engineer.id }, '11:00', '13:00'),
      'schedule suite over a clash',
    );
    const found = await one(manager, clash.id);
    expect(found.visit.conflicts).toEqual([
      expect.objectContaining({ kind: 'double_booking', slotId: other.id }),
    ]);
    // Two hours, 47 minutes after the other visit ends.
    expect(found.moveTo).toEqual({ startsAt: at('12:47'), endsAt: at('14:47'), travelMin: 32 });
    // Moved there, it clashes with nothing.
    await run(manager, moveSlot, {
      entityId: E,
      slotId: clash.id,
      engineerId: engineer.id,
      startsAt: found.moveTo?.startsAt,
      endsAt: found.moveTo?.endsAt,
    });
    expect((await one(manager, clash.id)).visit.conflicts).toEqual([]);

    // The day is full for somebody of the crew, so the next one is offered.
    const [lead, mate] = [await person('field_engineer'), await person('field_engineer')];
    const crew = await crewOf('pair', [lead, mate]);
    const theirs = await booked(await makeProject(), { crewId: crew.id }, '10:00', '11:00');
    await run(manager, recordUnavailability, {
      entityId: E,
      personId: mate.id,
      startsAt: at('00:00'),
      endsAt: at('00:00', '2097-03-11'),
      kind: 'training',
      note: 'schedule suite',
    });
    const ofCrew = await one(manager, theirs.id);
    expect(ofCrew).toMatchObject({
      who: crew.name,
      away: [{ personId: mate.id, kind: 'training', ownCompany: true }],
      moveTo: { startsAt: at('09:30', '2097-03-11'), endsAt: at('10:30', '2097-03-11') },
    });
    expect(ofCrew.people.map((x) => x.id).sort()).toEqual([lead.id, mate.id].sort());
  });

  it('a visit gone by, cancelled or of a project on hold is still read, with no time to move to', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    const slot = await booked(project, { engineerId: engineer.id }, '14:00', '15:00');
    await over(
      proposeSlot,
      visit(await makeProject(), { engineerId: engineer.id }, '14:30', '15:30'),
      'schedule suite over a clash',
    );
    const after = new Date(at('15:00'));
    expect(await one(manager, slot.id, 'app_user', E, after)).toMatchObject({
      passed: true,
      moveTo: null,
    });
    expect((await one(manager, slot.id)).moveTo).not.toBeNull();
    await run(manager, holdProject, {
      entityId: E,
      projectId: project.projectId,
      reason: 'schedule suite hold',
    });
    expect(await one(manager, slot.id)).toMatchObject({ projectState: 'on_hold', moveTo: null });
    await run(manager, cancelSlot, { entityId: E, slotId: slot.id, reason: 'The road is closed' });
    expect(await one(manager, slot.id)).toMatchObject({
      visit: { state: 'cancelled', conflicts: [] },
      cancelReason: 'The road is closed',
      passed: false,
      moveTo: null,
    });
  });

  it('another company’s visit holds the engineer’s hours and says no more', async () => {
    const engineer = await person('field_engineer', [E, OTHER]);
    const theirs = await makeProject(HERE, OTHER);
    const away = await run<ScheduleSlotDto>(
      otherManager,
      proposeSlot,
      visit(theirs, { engineerId: engineer.id }, '10:00', '11:00'),
    );
    const slot = await booked(await makeProject(), { engineerId: engineer.id }, '14:00', '15:00');
    const found = await one(manager, slot.id);
    expect(found.day).toEqual([
      { startsAt: at('10:00'), endsAt: at('11:00'), personIds: [engineer.id], visit: null },
    ]);
    expect(forbiddenFields(found, { texts: [away.id, theirs.projectId] })).toEqual([]);
    // Whoever chose both companies reads both visits.
    const both = principalFor('project_manager', [E, OTHER], { id: manager.id });
    expect((await one(both, slot.id)).day[0]?.visit).toMatchObject({ id: away.id });
  });

  it('the day of a visit is its day in India, at both ends', async () => {
    const engineer = await person('field_engineer');
    // Sunday, 10 March 2097 is the board's day; 23:30 the evening before is another day in India.
    const late = await booked(await makeProject(), { engineerId: engineer.id }, '23:30', '23:45', {
      startsAt: at('23:30', '2097-03-09'),
      endsAt: at('23:45', '2097-03-09'),
    });
    const first = await booked(await makeProject(), { engineerId: engineer.id }, '00:15', '01:00');
    const last = await booked(await makeProject(), { engineerId: engineer.id }, '23:00', '23:59');
    const day = await one(manager, first.id);
    expect(day.day.map((d) => d.visit?.id)).toEqual([last.id]);
    expect((await one(manager, late.id)).day).toEqual([]);
  });

  /**
   * A day of this test's own on which the engineer comes from a visit at the same place: the finder
   * offers ten times over every engineer of the company, those with the shortest trip first.
   */
  const early = async (engineer: Principal, day: string) => {
    await booked(await makeProject(), { engineerId: engineer.id }, '07:00', '08:00', {
      startsAt: at('07:00', day),
      endsAt: at('08:00', day),
    });
    return day;
  };

  it('a visit being moved leaves its own time free in the finder', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    const day = await early(engineer, '2097-09-17');
    const slot = await booked(project, { engineerId: engineer.id }, '09:30', '18:00', {
      startsAt: at('09:30', day),
      endsAt: at('18:00', day),
    });
    const times = async (slotId?: string, projectId = project.projectId) =>
      (
        await read(manager, (ctx) =>
          suggestScheduleSlots(
            ctx,
            {
              entityId: E,
              projectId,
              firstDay: day,
              days: 1,
              durationMin: 60,
              ...(slotId === undefined ? {} : { slotId }),
            },
            FROM,
          ),
        )
      ).suggestions.filter((s) => s.engineerId === engineer.id);
    // Its own visit fills the day until the finder knows which one is moved.
    expect(await times()).toEqual([]);
    expect((await times(slot.id)).map((s) => s.startsAt)).toEqual([at('09:30', day)]);
    // Another project's visit, or none, is no visit to move.
    const other = await makeProject();
    for (const [slotId, projectId] of [
      [slot.id, other.projectId],
      [newId(), project.projectId],
    ] as const) {
      await expect(times(slotId, projectId)).rejects.toMatchObject({
        code: 'not_found',
        details: { reason: 'slot_missing' },
      });
    }
  });

  it('offers no time at an odd minute of today', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    const day = await early(engineer, '2097-09-18');
    const { suggestions } = await read(manager, (ctx) =>
      suggestScheduleSlots(
        ctx,
        {
          entityId: E,
          projectId: project.projectId,
          firstDay: day,
          days: 1,
          durationMin: 60,
        },
        new Date(Date.parse(at('10:07', day)) + 32_123),
      ),
    );
    expect(suggestions.find((s) => s.engineerId === engineer.id)?.startsAt).toBe(at('10:15', day));
  });

  it('a kept time that went by is no visit, a dispatch waits for the goods, and the clock is the step’s', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    const slot = await booked(project, { engineerId: engineer.id }, '10:00', '11:00');
    const waits = async () =>
      (await read(manager, (ctx) => scheduleQueue(ctx, { entityId: E }))).items.find(
        (i) => i.projectId === project.projectId,
      );
    const ruled = async () =>
      (
        await read(manager, (ctx) =>
          readProjectWait(ctx, { entityId: E, projectId: project.projectId }),
        )
      )?.waiting;
    // The papers of the survey come first in the rule, so they are filed.
    await fileRequiredDocuments(project);
    expect(await waits()).toBeUndefined();
    expect((await ruled())?.kind).toBe('visit_to_confirm');
    await asRaw(
      (tx) => tx`update schedule_slots set starts_at = now() - interval '3 hours',
                        ends_at = now() - interval '2 hours' where id = ${slot.id}`,
    );
    expect((await ruled())?.kind).toBe('visit_to_book');
    const queued = await waits();
    expect(queued).toMatchObject({ milestoneId: project.stepId, stepKey: 'survey' });
    expect(queued?.waitingSince).toBe((await ruled())?.since);
    // Confirmed, it counts as made.
    await asRaw(
      (tx) => tx`update schedule_slots set state = 'confirmed', confirmed_at = now(),
                        confirmed_by = ${manager.id} where id = ${slot.id}`,
    );
    expect(await waits()).toBeUndefined();
    // The survey done, the project stands at its dispatch.
    await asRaw(
      (tx) => tx`update project_milestones set state = 'done', done_at = now() - interval '1 hour',
                        done_by = ${manager.id} where id = ${project.stepId}`,
    );
    expect((await ruled())?.kind).toBe('goods');
    expect(await waits()).toBeUndefined();
    // And after it, the next step waits since the dispatch was done, whatever else changed since.
    await asRaw(async (tx) => {
      await tx`update project_milestones set state = 'done', done_at = '2026-12-05T10:00:00Z',
                 done_by = ${manager.id}
                where project_id = ${project.projectId} and key in ('survey', 'dispatch')`;
      await tx`update projects set created_at = '2026-12-01T00:00:00Z',
                 state_changed_at = '2026-12-01T00:00:00Z', updated_at = now()
                where id = ${project.projectId}`;
    });
    expect(await waits()).toMatchObject({
      stepKey: 'install',
      waitingSince: '2026-12-05T10:00:00.000Z',
    });
    expect((await ruled())?.since).toBe('2026-12-05T10:00:00.000Z');
    // Seven days in India are allowed, whatever the hour; the eighth is late.
    const on = async (now: string) =>
      (await read(manager, (ctx) => scheduleQueue(ctx, { entityId: E }, new Date(now)))).items.find(
        (i) => i.projectId === project.projectId,
      );
    expect(await on('2026-12-12T23:59:00+05:30')).toMatchObject({ daysWaited: 7, late: false });
    expect(await on('2026-12-13T00:01:00+05:30')).toMatchObject({ daysWaited: 8, late: true });
  });

  for (const pool of pools) {
    it(`every project the rule sends to be booked is in the list, and the counts are the lists' (${pool})`, async () => {
      await makeProject();
      await makeProject(HERE, OTHER);
      const both = principalFor('project_manager', [E, OTHER], { id: manager.id });
      const { companies } = await read(both, (ctx) => scheduleCounts(ctx), pool);
      expect(companies.map((c) => c.entityId)).toEqual([OTHER, E]);
      for (const company of companies) {
        const { entityId } = company;
        const queue = (await read(both, (ctx) => scheduleQueue(ctx, { entityId }), pool)).items;
        const [crews, away] = [
          (await read(both, (ctx) => listCrews(ctx, { entityId }), pool)).crews,
          (await read(both, (ctx) => listUnavailability(ctx, { entityId }), pool)).items,
        ];
        expect(queue.length).toBeLessThan(100);
        expect(company).toEqual({
          entityId,
          waiting: queue.length,
          crews: crews.length,
          away: away.length,
        });
        const board = await read(
          both,
          (ctx) => readProjectBoard(ctx, { view: 'attention', entityId, limit: 100 }),
          pool,
        );
        const toBook = board.rows.filter((r) => r.waiting.kind === 'visit_to_book');
        const listed = new Map(queue.map((i) => [i.projectId, i]));
        for (const row of toBook) {
          expect({ project: row.projectNo, ...listed.get(row.id) }).toMatchObject({
            project: row.projectNo,
            waitingSince: row.waiting.since,
            daysWaited: row.daysWaited,
            late: row.late,
          });
        }
      }
      for (const role of ['field_engineer', 'accounts', 'tele_caller_lc'] as const) {
        await expect(
          read(principalFor(role, [E], { id: newId() }), (ctx) => scheduleCounts(ctx), pool),
        ).rejects.toMatchObject({ code: 'forbidden' });
      }
    });
  }

  it('a crew’s visit stands under whoever is in the crew, an engineer or not', async () => {
    const lead = await person('accounts');
    const crew = await crewOf('office', [lead]);
    const day = '2097-04-02';
    const slot = await run<ScheduleSlotDto>(manager, proposeSlot, {
      ...visit(await makeProject(), { crewId: crew.id }, '10:00', '11:00'),
      startsAt: at('10:00', day),
      endsAt: at('11:00', day),
    });
    const rowsOn = async (firstDay: string) => {
      const board = await read(manager, (ctx) =>
        scheduleBoard(ctx, { entityId: E, firstDay, days: 1 }),
      );
      return {
        rows: board.rows.filter((row) => row.id === lead.id).length,
        members: board.crewMembers.find((one) => one.crewId === crew.id)?.memberIds,
        visits: board.slots.filter((one) => one.id === slot.id).length,
      };
    };
    expect(await rowsOn(day)).toEqual({ rows: 1, members: [lead.id], visits: 1 });
    // On a day without a visit the person has no row: only the company's engineers always do.
    expect(await rowsOn('2097-04-03')).toMatchObject({ rows: 0, visits: 0 });
  });

  for (const pool of pools) {
    it(`finds whom a visit is for, the best match first, in one company and going on (${pool})`, async () => {
      const word = inLetters(newId().slice(-6));
      const named = async (name: string, waitedSince: string, entityId = E, state = 'active') => {
        const project = await makeProject(HERE, entityId);
        await asRaw(async (tx) => {
          await tx`update accounts set name = ${name}
                    where id = (select account_id from projects where id = ${project.projectId})`;
          await tx`update projects set state = ${state},
                          cancel_reason = ${state === 'cancelled' ? 'schedule suite' : null}, state_changed_at = ${waitedSince},
                          created_at = ${waitedSince} where id = ${project.projectId}`;
        });
        return project.projectId;
      };
      // Nine customers with nearly the same name wait longer than the one that is asked for.
      for (let n = 0; n < 9; n += 1) await named(`Finder ${word} pump customer`, '2026-01-01');
      const asked = await named(`Finder ${word} roof customer`, '2026-12-01');
      const q = `Finder ${word} roof customer`;
      await named(q, '2026-01-01', E, 'cancelled');
      const theirs = await named(q, '2026-01-01', OTHER);
      const find = (who: Principal, entityId: number, text = q) =>
        read(who, (ctx) => findVisitProjects(ctx, { entityId, q: text }), pool);
      const { projects } = await find(manager, E);
      expect(projects).toHaveLength(8);
      expect(projects[0]).toMatchObject({
        id: asked,
        customerName: q,
        village: 'schedule suite village',
      });
      expect(projects.slice(1).every((one) => one.customerName !== q)).toBe(true);
      const both = principalFor('project_manager', [E, OTHER], { id: manager.id });
      expect((await find(both, OTHER)).projects[0]?.id).toBe(theirs);
      expect((await find(manager, E, `${word} nobody by that name`)).projects).toEqual([]);
      await expect(find(otherManager, E)).rejects.toMatchObject({ code: 'forbidden' });
      for (const role of ['field_engineer', 'accounts', 'tele_caller_lc'] as const) {
        const who = principalFor(role, [E], { id: newId() });
        await expect(find(who, E)).rejects.toMatchObject({ code: 'forbidden' });
      }
    });
  }

  it('a crew names its next visit: kept or confirmed, never one done, cancelled or over', async () => {
    const lead = await person('field_engineer');
    const crew = await crewOf('next', [lead]);
    const next = async () =>
      (await read(manager, (ctx) => listCrews(ctx, { entityId: E }))).crews.find(
        (c) => c.id === crew.id,
      )?.nextVisit;
    expect(await next()).toBeNull();
    const project = await makeProject();
    const later = await booked(project, { crewId: crew.id }, '14:00', '15:00');
    const sooner = await booked(await makeProject(), { crewId: crew.id }, '10:00', '11:00');
    const over = await booked(await makeProject(), { crewId: crew.id }, '16:00', '17:00');
    await asRaw(
      (tx) => tx`update schedule_slots set starts_at = now() - interval '3 hours',
                        ends_at = now() - interval '2 hours' where id = ${over.id}`,
    );
    expect(await next()).toMatchObject({
      id: sooner.id,
      startsAt: at('10:00'),
      state: 'proposed',
      customerName: 'schedule suite customer',
      village: 'schedule suite village',
    });
    await run(manager, cancelSlot, { entityId: E, slotId: sooner.id, reason: 'schedule suite' });
    expect(await next()).toMatchObject({ id: later.id });
  });
});

describe('review fixes', () => {
  it('confirm and move refuse a visit whose project is on hold or whose step is done', async () => {
    const engineer = await person('field_engineer');
    const held = await makeProject();
    const slot = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(held, { engineerId: engineer.id }, '10:00', '11:00'),
    );
    await run(manager, holdProject, {
      entityId: E,
      projectId: held.projectId,
      reason: 'schedule suite',
    });
    const ref = { entityId: E, slotId: slot.id };
    expect(await failure(manager, confirmSlot, ref)).toMatchObject({
      code: 'conflict',
      reason: 'slot_project_on_hold',
    });
    expect(
      await failure(manager, moveSlot, {
        ...ref,
        engineerId: engineer.id,
        startsAt: at('15:00'),
        endsAt: at('16:00'),
      }),
    ).toMatchObject({ code: 'conflict', reason: 'slot_project_on_hold' });
    // A visit of a step since done.
    const done = await makeProject();
    const second = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(done, { engineerId: engineer.id }, '13:00', '14:00'),
    );
    await fileRequiredDocuments(done);
    await run(manager, completeMilestone, {
      entityId: E,
      projectId: done.projectId,
      milestoneKey: 'survey',
    });
    expect(await failure(manager, confirmSlot, { entityId: E, slotId: second.id })).toMatchObject({
      code: 'conflict',
      reason: 'slot_step_closed',
    });
    // Cancelling it stays possible.
    expect(
      await run<ScheduleSlotDto>(manager, cancelSlot, {
        entityId: E,
        slotId: second.id,
        reason: 'step done',
      }),
    ).toMatchObject({ state: 'cancelled' });
  });

  it('adding a person to a crew names their clash with its visits to come, saved only with a reason', async () => {
    const lead = await person('field_engineer');
    const joining = await person('field_engineer');
    const project = await makeProject();
    const crew = await run<CrewDto>(manager, saveCrew, {
      entityId: E,
      name: `schedule suite crew ${inLetters(lead.id.slice(-8))}`,
      leadId: lead.id,
      memberIds: [lead.id],
    });
    const crewVisit = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(project, { crewId: crew.id }, '10:00', '14:00'),
    );
    const own = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(await makeProject(), { engineerId: joining.id }, '11:00', '12:00'),
    );
    const change = {
      entityId: E,
      crewId: crew.id,
      name: crew.name,
      leadId: lead.id,
      memberIds: [lead.id, joining.id],
    };
    const refused = await failure(manager, saveCrew, change);
    expect(refused).toMatchObject({ code: 'conflict', reason: 'crew_schedule_conflict' });
    expect(refused.details?.conflicts).toEqual([
      expect.objectContaining({ kind: 'double_booking', personId: joining.id, slotId: own.id }),
    ]);
    const saved = await run<CrewDto>(manager, saveCrew, {
      ...change,
      overrideReason: 'the helper leaves the other job early',
      seenClashes: shownIn(refused),
    });
    expect(saved.memberIds).toEqual([lead.id, joining.id].sort());
    const [row] = await auditOf(crew.id, 'projects.crew.save').then((rows) => rows.slice(-1));
    expect(row?.after).toMatchObject({
      overrideReason: 'the helper leaves the other job early',
      conflicts: [expect.objectContaining({ kind: 'double_booking', slotId: own.id })],
    });
    expect(crewVisit.crewId).toBe(crew.id);
  });

  it("names another company's time away without its kind", async () => {
    const engineer = await person('field_engineer', [E, OTHER]);
    const project = await makeProject();
    const theirs = await run<UnavailabilityDto>(otherManager, recordUnavailability, {
      entityId: OTHER,
      personId: engineer.id,
      startsAt: at('13:00'),
      endsAt: at('18:00'),
      kind: 'leave',
      note: 'schedule suite',
    });
    const refused = await failure(
      manager,
      proposeSlot,
      visit(project, { engineerId: engineer.id }, '14:00', '15:00'),
    );
    expect(refused.details?.conflicts).toEqual([
      expect.objectContaining({
        kind: 'unavailable',
        unavailabilityId: theirs.id,
        unavailabilityKind: null,
      }),
    ]);
  });
});

describe('the clash names the other visit’s project (second fix round)', () => {
  it("names a visit of the request's company by its project, and another company's by its time alone", async () => {
    const engineer = await person('field_engineer', [E, OTHER]);
    const mine = await makeProject();
    const booked = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(mine, { engineerId: engineer.id }, '09:30', '10:30'),
    );
    const [project] = await asMigrator(
      (m) =>
        m<{ project_no: string }[]>`select project_no from projects where id = ${mine.projectId}`,
    );
    const elsewhere = await makeProject(HERE, OTHER);
    const theirs = await run<ScheduleSlotDto>(
      otherManager,
      proposeSlot,
      visit(elsewhere, { engineerId: engineer.id }, '15:00', '16:00'),
    );
    const target = await makeProject();
    const sameCompany = await failure(
      manager,
      proposeSlot,
      visit(target, { engineerId: engineer.id }, '10:00', '11:00'),
    );
    expect(sameCompany.details?.conflicts).toEqual([
      expect.objectContaining({
        kind: 'double_booking',
        slotId: booked.id,
        projectNo: project?.project_no,
      }),
    ]);
    const otherCompany = await failure(
      manager,
      proposeSlot,
      visit(target, { engineerId: engineer.id }, '15:30', '16:30'),
    );
    expect(otherCompany.details?.conflicts).toEqual([
      expect.objectContaining({ kind: 'double_booking', slotId: theirs.id, projectNo: null }),
    ]);
    // The check the queue's form asks answers the same.
    const checked = await asPrincipal(manager, (context) =>
      checkScheduleVisit(context, {
        entityId: E,
        projectId: target.projectId,
        engineerId: engineer.id,
        startsAt: at('10:00'),
        endsAt: at('11:00'),
      }),
    );
    expect(checked.conflicts).toEqual([
      expect.objectContaining({ slotId: booked.id, projectNo: project?.project_no }),
    ]);
  });
});

describe('a project’s own visits', () => {
  const visitsOf = (who: Principal, project: ProjectFacts, entityId = E) =>
    asPrincipal(who, (context) =>
      projectVisits(context, { entityId, projectId: project.projectId }),
    );
  const missing = { code: 'not_found', details: { reason: 'project_missing' } };

  it('its page says who comes and when, and books a visit for its current step', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    const step = { milestoneId: project.stepId, subsidyStage: null, stepKey: 'survey' };
    expect(await visitsOf(manager, project)).toMatchObject({
      projectId: project.projectId,
      next: step,
      open: [],
      lastDone: null,
    });
    const slot = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(project, { engineerId: engineer.id }, '10:00', '11:00'),
    );
    const who = 'schedule suite field_engineer';
    expect((await visitsOf(manager, project)).open).toEqual([
      expect.objectContaining({ id: slot.id, state: 'proposed', who, stepKey: 'survey' }),
    ]);
    await run(manager, confirmSlot, { entityId: E, slotId: slot.id });
    // The engineer on it reads it on the project's page too.
    expect((await visitsOf(engineer, project)).open).toEqual([
      expect.objectContaining({ id: slot.id, state: 'confirmed', startsAt: at('10:00'), who }),
    ]);

    // Recorded as done, it is the last visit; the step can still be visited again.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update schedule_slots set starts_at = now() - interval '1 hour', ends_at = now()
                  where id = ${slot.id}`;
      }),
    );
    await run(manager, doneSlot, { entityId: E, slotId: slot.id });
    expect(await visitsOf(manager, project)).toMatchObject({
      next: step,
      open: [],
      lastDone: { id: slot.id, state: 'done', who },
    });
  });

  it('a cancelled visit is not shown, and a project on hold books none', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    const slot = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(project, { engineerId: engineer.id }, '12:00', '13:00'),
    );
    await run(manager, cancelSlot, { entityId: E, slotId: slot.id, reason: 'schedule suite' });
    await run(manager, holdProject, {
      entityId: E,
      projectId: project.projectId,
      reason: 'schedule suite',
    });
    expect(await visitsOf(manager, project)).toMatchObject({
      next: null,
      open: [],
      lastDone: null,
    });
  });

  it('one whose time has passed is not said to be booked, whether it was confirmed or not', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    const book = (from: string, to: string) =>
      run<ScheduleSlotDto>(
        manager,
        proposeSlot,
        visit(project, { engineerId: engineer.id }, from, to),
      );
    const [confirmed, proposed, ahead] = [
      await book('08:00', '09:00'),
      await book('10:00', '11:00'),
      await book('14:00', '15:00'),
    ];
    await run(manager, confirmSlot, { entityId: E, slotId: confirmed.id });
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        for (const [id, days] of [
          [confirmed.id, 20],
          [proposed.id, 2],
        ] as const) {
          await tx`update schedule_slots set starts_at = now() - make_interval(days => ${days}),
                                             ends_at = now() - make_interval(days => ${days}, hours => -1)
                    where id = ${id}`;
        }
      }),
    );
    const read = await visitsOf(manager, project);
    expect(read.open.map((v) => v.id)).toEqual([ahead.id]);
    expect(read.passed.map((v) => [v.id, v.state])).toEqual([
      [confirmed.id, 'confirmed'],
      [proposed.id, 'proposed'],
    ]);
    // One under way is still a booked visit, until its time ends.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update schedule_slots set starts_at = now() - interval '10 minutes',
                                           ends_at = now() + interval '50 minutes'
                  where id = ${confirmed.id}`;
      }),
    );
    expect((await visitsOf(manager, project)).open.map((v) => v.id)).toEqual([
      confirmed.id,
      ahead.id,
    ]);
  });

  it('a project that ends names no visit left booked: its end cancelled them', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    await run(manager, bookVisit, visit(project, { engineerId: engineer.id }, '10:00', '11:00'));
    await run(manager, cancelProject, {
      entityId: E,
      projectId: project.projectId,
      reason: 'schedule suite',
    });
    expect(await visitsOf(manager, project)).toMatchObject({ next: null, open: [] });
  });

  it('a project that ended before its end cancelled visits still names those left booked, and each can then be cancelled', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    const slot = await run<ScheduleSlotDto>(
      manager,
      bookVisit,
      visit(project, { engineerId: engineer.id }, '10:00', '11:00'),
    );
    // As the records of a project cancelled before `cancelVisitsToCome()` stand.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update projects set state = 'cancelled', state_changed_at = now(),
                        cancel_reason = 'schedule suite' where id = ${project.projectId}`;
      }),
    );
    expect(await visitsOf(manager, project)).toMatchObject({
      next: null,
      open: [{ id: slot.id, state: 'confirmed' }],
    });
    await run(manager, cancelSlot, { entityId: E, slotId: slot.id, reason: 'schedule suite' });
    expect((await visitsOf(manager, project)).open).toEqual([]);
  });

  it('are not found by an engineer who is not on it or by another company, and refused without projects.read', async () => {
    const project = await makeProject();
    await expect(visitsOf(await person('field_engineer'), project)).rejects.toMatchObject(missing);
    await expect(visitsOf(otherManager, project, OTHER)).rejects.toMatchObject(missing);
    await expect(visitsOf(otherManager, project)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(visitsOf(principalFor('hr_admin', [E]), project)).rejects.toMatchObject({
      code: 'forbidden',
    });
  });

  it('the customer’s number is for a person who books visits and reads the customer, never for an agent or another company', async () => {
    const project = await makeProject();
    const contactOf = (who: Principal, entityId = E) =>
      asPrincipal(who, (context) =>
        visitContact(context, { entityId, projectId: project.projectId }),
      );
    expect(await contactOf(manager)).toEqual({ phone: null });

    const contact = nextId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        const [row] = await tx<{ account: string }[]>`
          select account_id::text as account from projects where id = ${project.projectId}`;
        if (!row) throw new Error('no project');
        await tx`insert into contacts (id, name, created_by)
          values (${contact}, 'schedule suite contact', ${manager.id})`;
        for (const [e164, primary] of [
          ['+919876540911', false],
          ['+919876540912', true],
        ] as const) {
          await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
            values (${nextId()}, ${contact}, ${e164}, ${primary}, ${manager.id})`;
        }
        await tx`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${row.account}, ${contact}, 'owner', ${manager.id})`;
      }),
    );
    expect(await contactOf(manager)).toEqual({
      phone: { e164: '+919876540912', mayCall: true },
    });
    // On the do-not-disturb list it is shown and never offered for a call.
    await asMigrator(
      (m) => m`update contact_phones set is_dnd = true where contact_id = ${contact}`,
    );
    expect(await contactOf(manager)).toEqual({
      phone: { e164: '+919876540912', mayCall: false },
    });
    // Nor when it is another customer's record that says so.
    const other = nextId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`update contact_phones set is_dnd = false where contact_id = ${contact}`;
        await tx`insert into contacts (id, name, created_by)
          values (${other}, 'schedule suite contact', ${manager.id})`;
        await tx`insert into contact_phones (id, contact_id, e164, is_dnd, created_by)
          values (${nextId()}, ${other}, '+919876540912', true, ${manager.id})`;
      }),
    );
    expect(await contactOf(manager)).toEqual({
      phone: { e164: '+919876540912', mayCall: false },
    });

    // Booking visits without reading customers shows no number.
    const blind: Principal = {
      ...manager,
      permissions: manager.permissions.filter((g) => g.key !== 'crm.account.read'),
    };
    expect(await contactOf(blind)).toBeNull();
    expect(await contactOf(otherManager, OTHER)).toBeNull();
    for (const who of [await person('field_engineer'), orchestrator()]) {
      await expect(contactOf(who)).rejects.toMatchObject({ code: 'forbidden' });
    }
    await expect(contactOf(otherManager)).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('a visit on the engineer’s phone', () => {
  it('is read again by a phone that kept it before it named a stage', async () => {
    const engineer = await person('field_engineer');
    const project = await makeProject();
    const slot = await run<ScheduleSlotDto>(
      manager,
      bookVisit,
      visit(project, { engineerId: engineer.id }, '10:00', '11:00'),
    );
    // Within the days the phone keeps, and unchanged since well before its last round.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update schedule_slots
                    set starts_at = now() + interval '1 day', ends_at = now() + interval '25 hours',
                        created_at = now() - interval '1 day', updated_at = now() - interval '1 day',
                        confirmed_at = now() - interval '1 day'
                  where id = ${slot.id}`;
        await tx`update projects set created_at = now() - interval '2 days'
                  where id = ${project.projectId}`;
      }),
    );
    const cursorKey = new Uint8Array(32);
    // A whole round: the visits come after the company's reference data, every item in use, which on
    // a database used before fills more than one page.
    const pull = async (since?: string): Promise<SyncPullOutcome> => {
      const page = (cursor?: string) =>
        asPrincipal(engineer, syncPull({ limit: 1000, cursorKey, since: cursor }));
      let pulled = await page(since);
      const changes: SyncChange[] = [];
      while (pulled.kind === 'changes') {
        changes.push(...pulled.response.changes);
        if (!pulled.response.hasMore)
          return { ...pulled, response: { ...pulled.response, changes } };
        pulled = await page(pulled.response.nextCursor);
      }
      return pulled;
    };
    const visitsIn = (pulled: SyncPullOutcome) => {
      if (pulled.kind !== 'changes') return pulled.kind;
      return pulled.response.changes
        .filter((c) => c.collection === 'schedule_slots')
        .map((c) => c.id);
    };
    const first = await pull();
    expect(visitsIn(first)).toEqual([slot.id]);
    if (first.kind !== 'changes') throw new Error(first.kind);
    // An up-to-date phone is sent nothing again.
    const { nextCursor } = first.response;
    expect(visitsIn(await pull(nextCursor))).toEqual([]);
    // One that holds the visits in their first shape is told to load everything again.
    const owner = { personId: engineer.id, entityIds: [E] };
    const base = decodeCursor(nextCursor, owner, cursorKey)?.base;
    if (!base) throw new Error('the round did not finish');
    const covered = base.covered.map((code) => code.replace(/^ss\d+$/, 'ss1'));
    const older = encodeCursor({ base: { ...base, covered } }, owner, cursorKey);
    expect(visitsIn(await pull(older))).toBe('cursor_expired');
  });
});

// The review's findings (docs/runs/phase7/vs-visits.md, 25-12-2026), each with what it would miss.
describe('two people at the schedule at once', () => {
  /** What the form of a booking read: the visits that stand for the step. */
  const stepPage = (project: ProjectFacts) => async (ctx: Parameters<typeof visitsOfStep>[0]) => {
    const { visits } = await visitsOfStep(ctx, {
      entityId: E,
      projectId: project.projectId,
      milestoneId: project.stepId,
      subsidyStage: null,
    });
    return {
      visits: visits.map(({ id, startsAt, engineerId, crewId }) => ({
        id,
        startsAt,
        engineerId,
        crewId,
      })),
    };
  };
  const visitsOf = (project: ProjectFacts) =>
    asMigrator(
      (m) => m<{ id: string; state: string }[]>`
        select id::text as id, state from schedule_slots
         where project_id = ${project.projectId} order by starts_at`,
    );

  it.each(['the first', 'the second'])(
    'one step, booked by both at once: %s of them stands, and the other is told of it',
    async (stands) => {
      const other = await person('project_manager');
      const [ann, bob] = [await person('field_engineer'), await person('field_engineer')];
      const project = await makeProject();
      const both = [
        { who: manager, input: visit(project, { engineerId: ann.id }, '10:00', '11:00') },
        { who: other, input: visit(project, { engineerId: bob.id }, '12:00', '13:00') },
      ];
      const [early, late] = stands === 'the first' ? both : both.toReversed();
      if (early === undefined || late === undefined) throw new Error('no two people');
      // Both opened the form before either of them saved.
      const shown = await asPrincipal(late.who, stepPage(project));
      expect(shown).toEqual({ visits: [] });
      const held = await heldCommand<ScheduleSlotDto>(early.who, bookVisit, {
        ...early.input,
        seen: shown,
      });
      const press = (seen: typeof shown) =>
        executeCommand(late.who, {}, bookVisit, { ...late.input, seen });
      const met = await meets(held, () => toldOf(press(shown)));
      expect(met).toMatchObject({ waited: true, refused: undefined });
      expect(met.other).toMatchObject({
        changed: ['visits'],
        by: { kind: 'person', name: 'schedule suite project_manager' },
        now: {
          visits: [
            {
              id: met.held.id,
              startsAt: early.input.startsAt,
              engineerId: early.input.engineerId,
              crewId: null,
            },
          ],
        },
      });
      expect(await visitsOf(project)).toEqual([{ id: met.held.id, state: 'confirmed' }]);
      // Read now, a second visit for the step is theirs to book after all.
      await expect(press(met.other?.now as typeof shown)).resolves.toMatchObject({
        state: 'confirmed',
      });
      expect(await visitsOf(project)).toHaveLength(2);
    },
  );

  /** A clash the form named, the reason given for it, and the second person's visit at that hour. */
  async function shownShort() {
    const engineer = await person('field_engineer');
    // 30 minutes after a visit 47 minutes away: the road is short, and that is what is shown.
    await run(
      manager,
      proposeSlot,
      visit(await makeProject(THERE), { engineerId: engineer.id }, '08:00', '09:30'),
    );
    const theirs = visit(await makeProject(), { engineerId: engineer.id }, '10:00', '11:00');
    return { engineer, theirs, overrideReason: 'He leaves early' };
  }

  it('a reason typed for the road covers no visit booked for that hour meanwhile: a booking', async () => {
    const other = await person('project_manager');
    const { engineer, theirs, overrideReason } = await shownShort();
    const mine = visit(await makeProject(), { engineerId: engineer.id }, '10:00', '11:00');
    const shown = await failure(manager, bookVisit, mine);
    expect(shown).toMatchObject({
      reason: 'schedule_conflict',
      details: { conflicts: [{ kind: 'travel_time' }] },
    });
    const press = { ...mine, overrideReason, seenClashes: shownIn(shown) };
    // The second person saves first: this press waits for the engineer, and is asked again.
    const held = await heldCommand<ScheduleSlotDto>(other, bookVisit, {
      ...theirs,
      overrideReason,
      seenClashes: shownIn(shown),
    });
    const met = await meets(held, () => failure(manager, bookVisit, press));
    expect(met.waited).toBe(true);
    expect(met.other).toMatchObject({
      code: 'conflict',
      reason: 'schedule_conflict_unseen',
      details: {
        conflicts: expect.arrayContaining([
          expect.objectContaining({
            kind: 'double_booking',
            slotId: met.held.id,
            customerName: 'schedule suite customer',
          }),
        ]) as unknown,
      },
    });
    expect(await visitsOf({ ...mine, stepId: '' })).toEqual([]);
    // Shown now, the reason carries it.
    if (met.other === undefined) throw new Error('not refused');
    await expect(
      run(manager, bookVisit, { ...press, seenClashes: shownIn(met.other) }),
    ).resolves.toMatchObject({ state: 'confirmed' });
  });

  it('and the other way round it is the second person who is asked again', async () => {
    const other = await person('project_manager');
    const { engineer, theirs, overrideReason } = await shownShort();
    const mine = visit(await makeProject(), { engineerId: engineer.id }, '10:00', '11:00');
    const shown = await failure(other, bookVisit, theirs);
    const withReason = { overrideReason, seenClashes: shownIn(shown) };
    const held = await heldCommand<ScheduleSlotDto>(manager, bookVisit, { ...mine, ...withReason });
    const met = await meets(held, () => failure(other, bookVisit, { ...theirs, ...withReason }));
    expect(met).toMatchObject({ waited: true, other: { reason: 'schedule_conflict_unseen' } });
    expect(await visitsOf({ ...theirs, stepId: '' })).toEqual([]);
  });

  it.each(['moved', 'booked'])(
    'nor for a visit that is moved there, the other of the two being %s',
    async (what) => {
      const other = await person('project_manager');
      const { engineer, theirs, overrideReason } = await shownShort();
      const slot = await run<ScheduleSlotDto>(
        manager,
        proposeSlot,
        visit(await makeProject(), { engineerId: engineer.id }, '15:00', '16:00'),
      );
      const mine = {
        entityId: E,
        slotId: slot.id,
        engineerId: engineer.id,
        crewId: null,
        startsAt: at('10:00'),
        endsAt: at('11:00'),
      };
      const shown = await failure(manager, moveSlot, mine);
      const withReason = { overrideReason, seenClashes: shownIn(shown) };
      const stands = {
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        engineerId: engineer.id,
        crewId: null,
        state: 'proposed',
      };
      const move = () => failure(manager, moveSlot, { ...mine, ...withReason, seen: stands });
      const record = () =>
        asMigrator((m) => m`select starts_at, state from schedule_slots where id = ${slot.id}`);
      const before = await record();
      if (what === 'booked') {
        // Theirs first: the move is asked again, and the visit stays where it was.
        const held = await heldCommand(other, bookVisit, { ...theirs, ...withReason });
        const met = await meets(held, move);
        expect(met).toMatchObject({ waited: true, other: { reason: 'schedule_conflict_unseen' } });
        expect(await record()).toEqual(before);
        return;
      }
      // The move first: whoever books that hour is asked again, and books nothing.
      const held = await heldCommand(manager, moveSlot, { ...mine, ...withReason, seen: stands });
      const met = await meets(held, () => failure(other, bookVisit, { ...theirs, ...withReason }));
      expect(met).toMatchObject({ waited: true, other: { reason: 'schedule_conflict_unseen' } });
      expect(await visitsOf({ ...theirs, stepId: '' })).toEqual([]);
    },
  );
});

describe('people who no longer work for the company', () => {
  /** Stops a person signing in, as `admin.user.suspend` leaves them. */
  const signIn = (status: string) => (who: Principal) =>
    asMigrator((m) => m`update users set status = ${status} where id = ${who.id}`);
  const leaves = (who: Principal) =>
    asMigrator(
      (m) => m`delete from user_entity_roles where user_id = ${who.id} and entity_id = ${E}`,
    );
  const boardOf = (view: 'engineer' | 'crew' = 'engineer') =>
    asPrincipal(manager, (ctx) =>
      scheduleBoard(ctx, { entityId: E, firstDay: '2097-03-10', days: 1, view }),
    );

  it.each([
    { how: 'suspended', go: signIn('suspended'), standing: 'no_sign_in' },
    { how: 'invited and not in yet', go: signIn('invited'), standing: 'no_sign_in' },
    { how: 'closed because they left', go: signIn('offboarded'), standing: 'left' },
    { how: 'out of the company', go: leaves, standing: 'left' },
  ])('$how: offered no visit, refused one, and the one they have is marked', async (now) => {
    const { go, standing } = now;
    const [engineer, next] = [await person('field_engineer'), await person('field_engineer')];
    const project = await makeProject();
    const slot = await run<ScheduleSlotDto>(
      manager,
      bookVisit,
      visit(project, { engineerId: engineer.id }, '10:00', '11:00'),
    );
    expect((await boardOf()).slots.find((x) => x.id === slot.id)?.conflicts).toEqual([]);
    await go(engineer);

    const board = await boardOf();
    expect(board.slots.find((x) => x.id === slot.id)?.conflicts).toEqual([
      expect.objectContaining({
        kind: standing === 'left' ? 'cannot_go' : 'no_sign_in',
        personId: engineer.id,
      }),
    ]);
    const listed = await asPrincipal(manager, (ctx) => listProjectPeople(ctx, { entityId: E }));
    // Whoever holds no role there any more is not among the company's people at all.
    expect(listed.people.find((x) => x.id === engineer.id)?.standing).toBe(
      go === leaves ? undefined : standing,
    );
    const free = await asPrincipal(manager, (ctx) =>
      suggestScheduleSlots(ctx, {
        entityId: E,
        projectId: project.projectId,
        firstDay: '2097-03-10',
        durationMin: 60,
      }),
    );
    expect(free.suggestions.map((x) => x.engineerId)).not.toContain(engineer.id);
    const refused = {
      code: 'validation_failed',
      reason:
        standing === 'left' ? 'schedule_slot_person_outside' : 'schedule_slot_person_no_sign_in',
    };
    const more = visit(await makeProject(), { engineerId: engineer.id }, '14:00', '15:00');
    for (const command of [proposeSlot, bookVisit]) {
      expect(await failure(manager, command, more)).toMatchObject(refused);
    }
    const move = { entityId: E, slotId: slot.id, startsAt: at('14:00'), endsAt: at('15:00') };
    expect(await failure(manager, moveSlot, { ...move, engineerId: engineer.id })).toMatchObject(
      refused,
    );
    // Given to somebody else it is mended.
    await run(manager, moveSlot, { ...move, engineerId: next.id });
    expect((await boardOf()).slots.find((x) => x.id === slot.id)?.conflicts).toEqual([]);
  });

  it('a crew is saved without a member who left, and archived whoever left it', async () => {
    const [lead, helper, gone] = [
      await person('field_engineer'),
      await person('field_engineer'),
      await person('field_engineer'),
    ];
    const crew = { entityId: E, name: `schedule suite left ${lead.id.slice(-6)}`, leadId: gone.id };
    const all = [lead.id, helper.id, gone.id];
    const { id: crewId } = await run<CrewDto>(manager, saveCrew, { ...crew, memberIds: all });
    await leaves(gone);
    const listed = (
      await asPrincipal(manager, (ctx) => listCrews(ctx, { entityId: E }))
    ).crews.find((c) => c.id === crewId);
    expect(listed?.members).toContainEqual({
      id: gone.id,
      name: 'schedule suite field_engineer',
      standing: 'left',
    });
    expect(listed?.members.filter((x) => x.standing === 'goes')).toHaveLength(2);
    // Whoever left stays in no crew that is saved, and an archive leaves its people alone.
    expect(await failure(manager, saveCrew, { ...crew, crewId, memberIds: all })).toMatchObject({
      reason: 'crew_person_outside',
    });
    const seen = { name: crew.name, leadId: gone.id, memberIds: all, archived: false };
    const archived = await run<CrewDto>(manager, saveCrew, {
      ...crew,
      crewId,
      memberIds: all,
      archived: true,
      seen,
    });
    expect(archived.archivedAt).not.toBeNull();
    const back = await run<CrewDto>(manager, saveCrew, {
      ...crew,
      crewId,
      leadId: lead.id,
      memberIds: [lead.id, helper.id],
    });
    expect(back).toMatchObject({ archivedAt: null, memberIds: [lead.id, helper.id].sort() });
  });

  it.each(['invited', 'suspended'])(
    'a member who is %s stays in their crew until taken off, and is given no other place',
    async (status) => {
      const [lead, helper, waits] = [
        await person('field_engineer'),
        await person('field_engineer'),
        await person('field_engineer'),
      ];
      const crew = { entityId: E, name: `schedule suite wait ${lead.id.slice(-6)}` };
      const all = [lead.id, waits.id];
      const { id: crewId } = await run<CrewDto>(manager, saveCrew, {
        ...crew,
        leadId: lead.id,
        memberIds: all,
      });
      const slot = await run<ScheduleSlotDto>(
        manager,
        bookVisit,
        visit(await makeProject(), { crewId }, '10:00', '11:00'),
      );
      await signIn(status)(waits);
      const listed = async () =>
        (await asPrincipal(manager, (ctx) => listCrews(ctx, { entityId: E }))).crews.find(
          (c) => c.id === crewId,
        );
      expect((await listed())?.members).toContainEqual({
        id: waits.id,
        name: 'schedule suite field_engineer',
        standing: 'no_sign_in',
      });
      // Its visit says why, and not that they left.
      expect((await boardOf('crew')).slots.find((x) => x.id === slot.id)?.conflicts).toEqual([
        expect.objectContaining({ kind: 'no_sign_in', personId: waits.id }),
      ]);
      // Another name and one more person: whoever cannot sign in yet stays.
      const saved = await run<CrewDto>(manager, saveCrew, {
        ...crew,
        crewId,
        name: `${crew.name} b`,
        leadId: lead.id,
        memberIds: [...all, helper.id],
      });
      expect(saved.memberIds).toEqual([...all, helper.id].sort());
      const refused = { code: 'validation_failed', reason: 'crew_person_no_sign_in' };
      // Nor do they come to lead it, though they are in it, or join another.
      expect(
        await failure(manager, saveCrew, { ...crew, crewId, leadId: waits.id, memberIds: all }),
      ).toMatchObject(refused);
      expect(
        await failure(manager, saveCrew, {
          ...crew,
          crewId: null,
          name: `${crew.name} c`,
          leadId: helper.id,
          memberIds: [helper.id, waits.id],
        }),
      ).toMatchObject(refused);
      const without = await run<CrewDto>(manager, saveCrew, {
        ...crew,
        crewId,
        leadId: lead.id,
        memberIds: [lead.id, helper.id],
      });
      expect(without.memberIds).not.toContain(waits.id);
    },
  );
});

describe('who a visit is taken from and given to', () => {
  const changesOf = async (slotId: string) =>
    asMigrator(
      (m) => m<{ payload: { left: string[]; joined: string[]; startsAt: string } }[]>`
        select payload_json as payload from outbox_events
         where type = 'projects.visit.people_changed' and aggregate_id = ${slotId}
         order by created_at, id`,
    ).then((rows) => rows.map((r) => r.payload));
  const onProject = async (project: ProjectFacts) =>
    (
      await asMigrator(
        (m) => m<{ id: string }[]>`select person_id::text as id from project_assignments
                                     where project_id = ${project.projectId}`,
      )
    ).map((r) => r.id);

  it('a booked visit given to somebody else tells of whoever it was taken from; a kept one of nobody', async () => {
    const [engineer, next] = [await person('field_engineer'), await person('field_engineer')];
    for (const command of [bookVisit, proposeSlot]) {
      const slot = await run<ScheduleSlotDto>(
        manager,
        command,
        visit(await makeProject(), { engineerId: engineer.id }, '10:00', '11:00'),
      );
      const move = { entityId: E, slotId: slot.id, endsAt: at('16:00') };
      // Another hour for the same person is a booking told again, and takes it from nobody.
      await run(manager, moveSlot, { ...move, engineerId: engineer.id, startsAt: at('14:30') });
      expect(await changesOf(slot.id)).toEqual([]);
      await run(manager, moveSlot, { ...move, engineerId: next.id, startsAt: at('15:00') });
      expect(await changesOf(slot.id)).toEqual(
        command === bookVisit
          ? [expect.objectContaining({ left: [engineer.id], joined: [], startsAt: at('14:30') })]
          : [],
      );
      await run(manager, cancelSlot, { entityId: E, slotId: slot.id, reason: 'given up' });
    }
  });

  it('a crew: whoever joins is put on its booked visits and told, and whoever leaves is told', async () => {
    const [lead, helper] = [await person('field_engineer'), await person('field_engineer')];
    const crew = { entityId: E, name: `schedule suite join ${lead.id.slice(-6)}`, leadId: lead.id };
    const { id: crewId } = await run<CrewDto>(manager, saveCrew, {
      ...crew,
      memberIds: [lead.id],
    });
    const [booked, kept] = [await makeProject(), await makeProject()];
    const slot = await run<ScheduleSlotDto>(
      manager,
      bookVisit,
      visit(booked, { crewId }, '10:00', '11:00'),
    );
    const waits = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(kept, { crewId }, '14:00', '15:00'),
    );
    expect(await onProject(booked)).not.toContain(helper.id);
    await run(manager, saveCrew, { ...crew, crewId, memberIds: [lead.id, helper.id] });
    expect(await onProject(booked)).toContain(helper.id);
    expect(await onProject(kept)).not.toContain(helper.id);
    expect(await changesOf(slot.id)).toEqual([
      expect.objectContaining({ left: [], joined: [helper.id], startsAt: slot.startsAt }),
    ]);
    // Another name for the crew changes nobody's visit.
    await run(manager, saveCrew, {
      ...crew,
      crewId,
      name: `${crew.name} b`,
      memberIds: [lead.id, helper.id],
    });
    expect(await changesOf(slot.id)).toHaveLength(1);
    await run(manager, saveCrew, { ...crew, crewId, memberIds: [lead.id] });
    expect((await changesOf(slot.id)).at(-1)).toMatchObject({ left: [helper.id], joined: [] });
    // A visit that is only kept was told to nobody.
    expect(await changesOf(waits.id)).toEqual([]);
    // From one crew to a person of it: the others are told, and that person keeps it.
    await run(manager, saveCrew, { ...crew, crewId, memberIds: [lead.id, helper.id] });
    await run(manager, moveSlot, {
      entityId: E,
      slotId: slot.id,
      engineerId: helper.id,
      crewId: null,
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
    });
    expect((await changesOf(slot.id)).at(-1)).toMatchObject({ left: [lead.id], joined: [] });
  });

  it.each(['the booking', 'the crew'])(
    'a crew joined while a visit is booked for it: %s first, and the joiner goes on it, told',
    async (first) => {
      const other = await person('project_manager');
      const [lead, helper] = [await person('field_engineer'), await person('field_engineer')];
      const crew = {
        entityId: E,
        name: `schedule suite beside ${lead.id.slice(-6)}`,
        leadId: lead.id,
      };
      const { id: crewId } = await run<CrewDto>(manager, saveCrew, {
        ...crew,
        memberIds: [lead.id],
      });
      const project = await makeProject();
      const book = visit(project, { crewId }, '10:00', '11:00');
      const join = { ...crew, crewId, memberIds: [lead.id, helper.id] };
      if (first === 'the booking') {
        // The booking is open and not saved: the crew's save waits for it, then finds its visit.
        const held = await heldCommand<ScheduleSlotDto>(other, bookVisit, book);
        const met = await meets(held, () => run<CrewDto>(manager, saveCrew, join));
        expect(met).toMatchObject({ waited: true, refused: undefined });
        expect(await changesOf(met.held.id)).toEqual([
          expect.objectContaining({ left: [], joined: [helper.id] }),
        ]);
      } else {
        // The other way round the booking waits, and is for the crew with whoever joined.
        const held = await heldCommand<CrewDto>(manager, saveCrew, join);
        const met = await meets(held, () => run<ScheduleSlotDto>(other, bookVisit, book));
        expect(met).toMatchObject({ waited: true, refused: undefined });
        expect(met.other === undefined ? [] : await changesOf(met.other.id)).toEqual([]);
      }
      expect(await onProject(project)).toEqual(expect.arrayContaining([lead.id, helper.id]));
    },
  );

  it('a crew joined while a booking has read its people and saved nothing yet: the save waits for it', async () => {
    const other = await person('project_manager');
    const [lead, helper] = [await person('field_engineer'), await person('field_engineer')];
    const crew = { entityId: E, name: `schedule suite read ${lead.id.slice(-6)}`, leadId: lead.id };
    const { id: crewId } = await run<CrewDto>(manager, saveCrew, { ...crew, memberIds: [lead.id] });
    const project = await makeProject();
    // A visit of the lead's own is being saved, which holds their day.
    const own = await heldCommand<ScheduleSlotDto>(
      manager,
      bookVisit,
      visit(await makeProject(), { engineerId: lead.id }, '15:00', '16:00'),
    );
    // The booking for the crew read who is in it, and waits for the lead's day.
    const booking = run<ScheduleSlotDto>(
      other,
      bookVisit,
      visit(project, { crewId }, '10:00', '11:00'),
    );
    await waitUntilOneWaitsOn(own.pid);
    const [waiting] = await asMigrator(
      (m) => m<{ pid: number }[]>`
        select pid from pg_stat_activity where ${own.pid} = any (pg_blocking_pids(pid))`,
    );
    if (waiting === undefined) throw new Error('the booking did not wait');
    // Somebody joins the crew now: only the crew's own lock keeps them from being missed.
    const joining = run<CrewDto>(manager, saveCrew, {
      ...crew,
      crewId,
      memberIds: [lead.id, helper.id],
    });
    await waitUntilOneWaitsOn(waiting.pid);
    await own.commit();
    const [slot] = await Promise.all([booking, joining]);
    expect(await changesOf(slot.id)).toEqual([
      expect.objectContaining({ left: [], joined: [helper.id], startsAt: slot.startsAt }),
    ]);
    expect(await onProject(project)).toEqual(expect.arrayContaining([lead.id, helper.id]));
  });

  it('a crew with visits to come is archived only once they are moved, and says how many', async () => {
    const lead = await person('field_engineer');
    const crew = { entityId: E, name: `schedule suite arch ${lead.id.slice(-6)}`, leadId: lead.id };
    const { id: crewId } = await run<CrewDto>(manager, saveCrew, { ...crew, memberIds: [lead.id] });
    const slots = [];
    for (const from of ['10', '14']) {
      slots.push(
        await run<ScheduleSlotDto>(
          manager,
          proposeSlot,
          visit(await makeProject(), { crewId }, `${from}:00`, `${from}:30`),
        ),
      );
    }
    const listed = async () =>
      (await asPrincipal(manager, (ctx) => listCrews(ctx, { entityId: E }))).crews.find(
        (c) => c.id === crewId,
      );
    expect(await listed()).toMatchObject({ visitsToCome: 2, nextVisit: { id: slots[0]?.id } });
    const archive = { ...crew, crewId, memberIds: [lead.id], archived: true };
    expect(await failure(manager, saveCrew, archive)).toMatchObject({
      code: 'conflict',
      reason: 'crew_has_visits',
      details: { inTheWay: 2 },
    });
    for (const slot of slots) {
      await run(manager, cancelSlot, { entityId: E, slotId: slot.id, reason: 'given up' });
    }
    expect(await listed()).toMatchObject({ visitsToCome: 0, nextVisit: null });
    await expect(run<CrewDto>(manager, saveCrew, archive)).resolves.toMatchObject({ id: crewId });
    // A visit already done or cancelled is still named by its crew, on the day it was.
    const board = await asPrincipal(manager, (ctx) =>
      scheduleBoard(ctx, { entityId: E, firstDay: '2097-03-10', days: 1, view: 'crew' }),
    );
    expect(board.rows.map((r) => r.id)).not.toContain(crewId);
  });

  it('an archive beside a booking for the crew: one of the two waits and is refused', async () => {
    const other = await person('project_manager');
    const lead = await person('field_engineer');
    const crew = { entityId: E, name: `schedule suite race ${lead.id.slice(-6)}`, leadId: lead.id };
    const { id: crewId } = await run<CrewDto>(manager, saveCrew, { ...crew, memberIds: [lead.id] });
    const archive = { ...crew, crewId, memberIds: [lead.id], archived: true };
    const book = visit(await makeProject(), { crewId }, '10:00', '11:00');
    const held = await heldCommand<ScheduleSlotDto>(other, bookVisit, book);
    const met = await meets(held, () => run(manager, saveCrew, archive));
    expect(met).toMatchObject({ waited: true, refused: 'crew_has_visits' });
    await run(manager, cancelSlot, { entityId: E, slotId: met.held.id, reason: 'given up' });
    const archiving = await heldCommand<CrewDto>(manager, saveCrew, archive);
    expect(await meets(archiving, () => run(other, bookVisit, book))).toMatchObject({
      waited: true,
      refused: 'crew_missing',
    });
  });
});

describe('what the board says besides its visits', () => {
  const boardOn = (
    who: Principal,
    entityId: number,
    pool: (typeof SWEEP_POOLS)[number],
    days = 1,
  ) =>
    asPrincipalOn(who, pool, (ctx) =>
      scheduleBoard(ctx, { entityId, firstDay: '2097-03-10', days }),
    );

  it.each([...SWEEP_POOLS])(
    'the hours of a visit in another company, and nothing else of it (%s)',
    async (pool) => {
      const [both, alone] = [
        await person('field_engineer', [E, OTHER]),
        await person('field_engineer', [OTHER]),
      ];
      const theirs = await run<ScheduleSlotDto>(
        otherManager,
        proposeSlot,
        visit(await makeProject(HERE, OTHER), { engineerId: both.id }, '10:00', '13:00'),
      );
      await run(
        otherManager,
        proposeSlot,
        visit(await makeProject(HERE, OTHER), { engineerId: alone.id }, '10:00', '13:00'),
      );
      const board = await boardOn(manager, E, pool);
      expect(board.busy.filter((x) => x.personId === both.id)).toEqual([
        { personId: both.id, startsAt: at('10:00'), endsAt: at('13:00') },
      ]);
      // Nobody of the other company alone, and nothing that names it, its customer or its project.
      const said = JSON.stringify(board);
      expect(said).not.toContain(alone.id);
      expect(said).not.toContain(theirs.id);
      expect(said).not.toContain(theirs.projectId);
      expect(board.busy.every((x) => Object.keys(x).length === 3)).toBe(true);
      // On their own board it is a visit, and no hours of another company.
      const own = await boardOn(otherManager, OTHER, pool);
      expect(own.slots.map((x) => x.id)).toContain(theirs.id);
      expect(own.busy.filter((x) => x.personId === both.id)).toEqual([]);
      for (const who of [both, otherManager]) {
        await expect(boardOn(who, E, pool)).rejects.toMatchObject({ code: 'forbidden' });
      }
    },
  );

  it('those with a visit stand first, then the others by name', async () => {
    const [idle, busy] = [await person('field_engineer'), await person('field_engineer')];
    await asMigrator(
      (m) => m`update principals set display_name = case when id = ${idle.id}
                 then 'schedule suite Aa' else 'schedule suite Zz' end
                where id in (${idle.id}, ${busy.id})`,
    );
    const place = async (id: string) =>
      (await boardOn(manager, E, 'app_user')).rows.findIndex((r) => r.id === id);
    expect(await place(idle.id)).toBeLessThan(await place(busy.id));
    await run(
      manager,
      proposeSlot,
      visit(await makeProject(), { engineerId: busy.id }, '10:00', '11:00'),
    );
    expect(await place(busy.id)).toBeLessThan(await place(idle.id));
  });

  it.each([...SWEEP_POOLS])(
    'the public holidays of its days, which refuse nothing (%s)',
    async (pool) => {
      const id = newId();
      await asMigrator(
        (m) => m`insert into holidays (id, entity_id, on_date, name, created_by)
               values (${id}, ${E}, '2097-03-12', 'schedule suite holiday', ${manager.id})`,
      );
      try {
        const holidays = [{ day: '2097-03-12', name: 'schedule suite holiday' }];
        expect((await boardOn(manager, E, pool, 7)).holidays).toEqual(holidays);
        expect((await boardOn(manager, E, pool)).holidays).toEqual([]);
        const engineer = await person('field_engineer');
        const project = await makeProject();
        const free = await asPrincipalOn(manager, pool, (ctx) =>
          suggestScheduleSlots(ctx, {
            entityId: E,
            projectId: project.projectId,
            firstDay: '2097-03-10',
            durationMin: 60,
          }),
        );
        expect(free.holidays).toEqual(holidays);
        await expect(
          run(manager, bookVisit, {
            ...visit(project, { engineerId: engineer.id }, '10:00', '11:00'),
            startsAt: at('10:00', '2097-03-12'),
            endsAt: at('11:00', '2097-03-12'),
          }),
        ).resolves.toMatchObject({ conflicts: [] });
      } finally {
        await asMigrator((m) => m`delete from holidays where id = ${id}`);
      }
    },
  );

  it.each([...SWEEP_POOLS])(
    'whether the customer would hear of a booking, to whoever books and nobody else (%s)',
    async (pool) => {
      const project = await makeProject();
      const ask = (who: Principal, entityId = E) =>
        asPrincipalOn(who, pool, (ctx) =>
          visitBookedCheck(ctx, { entityId, projectId: project.projectId }),
        );
      // This suite's customers have no chat, and the company may have no template: never told.
      expect((await ask(manager)).answer).not.toBe('queued');
      expect(Object.keys(await ask(manager))).toEqual(['answer']);
      const engineer = await person('field_engineer');
      for (const who of [engineer, otherManager, orchestrator()]) {
        await expect(ask(who)).rejects.toMatchObject({ code: 'forbidden' });
      }
      await expect(ask(otherManager, OTHER)).rejects.toMatchObject({
        code: 'not_found',
        details: { reason: 'project_missing' },
      });
    },
  );
});
