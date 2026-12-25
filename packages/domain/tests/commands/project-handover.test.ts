import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type CmcRegisterPageDto,
  type CmcRemindersDto,
  type CmcRenewedDto,
  type HandoverKitDto,
  type HandoverKitRequestDto,
  type Principal,
  type ProjectDto,
  type SubsidyFlowDto,
} from '@shakti/contracts';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestTeam,
  createTestUser,
  inLetters,
  principalFor,
  tierId,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { failureOf, runCommand } from '../../src/command/run-command';
import { remindCmc } from '../../src/commands/projects/cmc-remind';
import { renewCmc } from '../../src/commands/projects/cmc-renew';
import { attachHandoverKit, prepareHandoverKit } from '../../src/commands/projects/handover-kit';
import { completeProject } from '../../src/commands/projects/move-project';
import { openSubsidy } from '../../src/commands/projects/subsidy-flow';
import { approveSubsidyGate } from '../../src/commands/projects/subsidy-gates';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { cmcEndsOn, cmcRunStep, type CmcTerm } from '../../src/projects/cmc';
import { istDay } from '../../src/projects/schedule';
import { cmcNextReminderOn, getProjectHandover } from '../../src/queries/projects/handover';
import { listContracts, readProjectBoard } from '../../src/queries/projects/project-board';
import { companyPaperGaps } from '../../src/queries/org/paper-gaps';
import { handoverKitGaps } from '../../src/queries/projects/paper-gaps';
import { WORKSHOP_DEFAULTS } from '../../src/workshop-defaults';
import { asShown } from '../as-shown';

// J11 Handover, warranty and the CMC register (docs/03-roadmap-appendix/phase4.md §9.1, PRD PRJ-06
// and PRJ-07): the handover recorded inside J1's completion and J4's net meter approval, the kit
// asked for again and attached, the CMC renewed and reminded. Projects are made in company 2;
// company 1 is the wrong one. Customers, orders and projects are written with the migrator
// connection, with synthetic values. (`handover.test.ts` is the CRM lead handover's.)
const E = 2;
const OTHER = 1;
const P = '01990000-0000-7000-8000-000000e2';
const fixed = (n: number) => `${P}${n.toString(16).padStart(4, '0')}`;
let serial = 0x0100;
const nextId = () => fixed((serial += 1));
const like = `${P}%`;

let teamId: string;
let manager: Principal;
let gm: Principal;
let engineer: Principal;
let otherManager: Principal;
const workers = (entityId = E): Principal => ({
  ...principalFor('system:workers', [entityId]),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
});
const DAYS = WORKSHOP_DEFAULTS.projects.handover.cmc.reminderDaysBefore;
const YEARS = WORKSHOP_DEFAULTS.projects.handover.cmc.termYears;

async function removeRows(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const projects = tx`select id from projects where id::text like ${like}`;
      await tx`delete from cmc_register where project_id in (${projects})`;
      await tx`delete from project_handovers where project_id in (${projects})`;
      await tx`delete from subsidy_gate_events where project_id in (${projects})`;
      await tx`delete from subsidy_gates where project_id in (${projects})`;
      await tx`delete from subsidy_applications where project_id in (${projects})`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from documents where account_id::text like ${like}`;
      await tx`delete from projects where id::text like ${like}`;
      await tx`delete from sales_orders where id::text like ${like}`;
      await tx`delete from files where id::text like ${like}`;
      await tx`delete from customer_sites where id::text like ${like}`;
      await tx`delete from account_entities where account_id::text like ${like}`;
      await tx`delete from accounts where id::text like ${like}`;
    }),
  );
}

beforeAll(async () => {
  await removeRows();
  teamId = await createTestTeam(E, 'handover suite team');
  const person = async (
    role: 'project_manager' | 'field_engineer' | 'general_manager',
    entityId = E,
  ) => {
    const user = await createTestUser([{ entityId, roleKey: role }], { name: `handover ${role}` });
    return principalFor(role, [entityId], { id: user.id });
  };
  manager = await person('project_manager');
  gm = await person('general_manager');
  engineer = await person('field_engineer');
  otherManager = await person('project_manager', OTHER);
});

afterAll(async () => {
  await removeRows();
  await closeDb();
});

/**
 * A customer of company 2 with a site, a confirmed order, and its project in progress with no step
 * left (standard), or with its subsidy flow opened (PM Surya Ghar).
 */
async function makeProject(flow: 'standard' | 'surya_ghar'): Promise<string> {
  const account = nextId();
  const site = nextId();
  const order = nextId();
  const project = nextId();
  const owner = manager.id;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'household', 'handover suite customer', ${owner})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${nextId()}, ${account}, ${E}, ${owner}, ${teamId}, ${owner})`;
      await tx`insert into customer_sites (id, account_id, type, village, created_by)
        values (${site}, ${account}, 'rooftop', 'handover suite village', ${owner})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total, round_off,
                 grand_total, confirmed_at, confirmed_by, created_by)
        values (${order}, ${E}, ${`HD/SO/2098-99/${inLetters(order.slice(-8))}`}, '2098-99', ${account},
                'household', ${site}, ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(), ${owner}, ${owner})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                 segment, scheme, flow, owner_id, created_by)
        values (${project}, ${E}, ${`HD/PRJ/2098-99/${inLetters(project.slice(-8))}`}, '2098-99', ${order},
                ${account}, ${site}, 'residential_rooftop',
                ${flow === 'surya_ghar' ? 'pm_surya_ghar' : 'none'}, ${flow}, ${owner}, ${owner})`;
    }),
  );
  if (flow === 'surya_ghar') {
    await run<SubsidyFlowDto>(manager, openSubsidy, { entityId: E, projectId: project });
  }
  return project;
}

/**
 * Puts a PM Surya Ghar project at its net metering stage with the earlier gates approved, the net
 * meter gate sent by the manager and its certificate filed; the gate's id.
 */
async function atNetMeter(project: string): Promise<string> {
  return asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update subsidy_applications set state = 'net_metering' where project_id = ${project}`;
      await tx`update subsidy_gates
                  set state = 'approved', submitted_at = now(), submitted_by = ${manager.id},
                      decided_at = now(), decided_by = ${gm.id}
                where project_id = ${project} and gate <> 'net_metering'`;
      await tx`update subsidy_gates
                  set state = 'submitted', submitted_at = now(), submitted_by = ${manager.id}
                where project_id = ${project} and gate = 'net_metering'`;
      const [row] = await tx<{ account: string; gate: string }[]>`
        select p.account_id::text as account, g.id::text as gate
          from projects p join subsidy_gates g on g.project_id = p.id and g.gate = 'net_metering'
         where p.id = ${project}`;
      if (row === undefined) throw new Error('no net meter gate');
      const fileId = nextId();
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                  sha256, status, account_id, created_by)
        values (${fileId}, ${E}, 'customer_document', 'handover', ${`handover/${fileId}`},
                'handover suite certificate', 'image/png', 1, ${'f'.repeat(64)}, 'ready', ${row.account},
                ${manager.id})`;
      await tx`insert into documents (id, entity_id, account_id, project_id, requirement_key, kind, file_id,
                                      sensitive, filed_by_kind, filed_by)
        values (${nextId()}, ${E}, ${row.account}, ${project}, 'net_meter_certificate',
                'net_meter_certificate', ${fileId}, false, 'person', ${manager.id})`;
      return row.gate;
    }),
  );
}

function run<T>(principal: Principal, command: AnyCommand, input: unknown, now?: Date): Promise<T> {
  return asShown(principal, command, input).then((shown) =>
    asPrincipal(principal, (context) =>
      runCommand(command, { context, audit, outbox, ...(now === undefined ? {} : { now }) }, shown),
    ),
  ) as Promise<T>;
}

async function failure(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
): Promise<{ code?: string | undefined; reason?: unknown; stage?: string | undefined }> {
  const error: unknown = await run(principal, command, input).then(
    () => undefined,
    (e: unknown) => e,
  );
  const e = error as { code?: string; details?: { reason?: unknown } } | undefined;
  return { code: e?.code, reason: e?.details?.reason, stage: failureOf(error)?.stage };
}

/** The events of an aggregate, in order, with their payloads (without the version). */
async function eventsOf(aggregateId: string): Promise<{ type: string; payload: unknown }[]> {
  return asOutboxPublisher(
    (p) => p<{ type: string; payload: unknown }[]>`
      select type, payload_json - 'v' as payload from outbox_events where aggregate_id = ${aggregateId} order by sequence`,
  );
}

interface HandoverRow {
  id: string;
  handedOverAt: Date;
  basis: string;
  cmc: string | null;
}

async function handoversOf(project: string): Promise<HandoverRow[]> {
  return asMigrator(
    (m) => m<HandoverRow[]>`
      select h.id::text as id, h.handed_over_at as "handedOverAt", h.warranty_basis as basis,
             (select c.id::text from cmc_register c where c.project_id = h.project_id
               and c.renewed_from_id is null) as cmc
        from project_handovers h where h.project_id = ${project}`,
  );
}

interface TermRow extends CmcTerm {
  id: string;
}

async function termsOf(project: string): Promise<TermRow[]> {
  return asMigrator(
    (m) => m<TermRow[]>`
      select id::text as id, state, starts_on::text as "startsOn", ends_on::text as "endsOn",
             term_years as "termYears", reminded_year as "remindedYear"
        from cmc_register where project_id = ${project} order by starts_on`,
  );
}

/** Sets a term, as the migrator. */
async function setTerm(
  cmc: string,
  term: Pick<CmcTerm, 'state' | 'startsOn' | 'endsOn' | 'remindedYear'>,
): Promise<void> {
  await asMigrator(
    (m) => m`update cmc_register
                set state = ${term.state}, starts_on = ${term.startsOn}, ends_on = ${term.endsOn},
                    reminded_year = ${term.remindedYear}
              where id = ${cmc}`,
  );
}

describe('the handover is recorded with the move that reaches it', () => {
  it('a standard project at its completion: once, with the kit asked for and no CMC', async () => {
    const project = await makeProject('standard');
    const completed = await run<ProjectDto>(manager, completeProject, {
      entityId: E,
      projectId: project,
    });
    expect(completed.state).toBe('completed');
    const handovers = await handoversOf(project);
    expect(handovers).toHaveLength(1);
    const [handover] = handovers;
    if (handover === undefined) throw new Error('no handover');
    expect(handover).toMatchObject({
      basis: WORKSHOP_DEFAULTS.projects.handover.warrantyStartsAt,
      cmc: null,
    });
    expect(await termsOf(project)).toEqual([]);
    expect(await eventsOf(handover.id)).toEqual([
      {
        type: 'projects.project.handed_over',
        payload: expect.objectContaining({
          projectId: project,
          serialsRegistered: 0,
          cmcId: null,
        }) as unknown,
      },
      {
        type: 'print.document.requested',
        payload: { documentType: 'handover_kit', documentId: handover.id, version: 1 },
      },
    ]);
    // J1's own events on the project end as they did.
    expect((await eventsOf(project)).map((e) => e.type).slice(-1)).toEqual([
      'projects.project.completed',
    ]);
  });

  it('a PM Surya Ghar project at its net meter’s approval: once, with its first CMC term', async () => {
    const project = await makeProject('surya_ghar');
    const gate = await atNetMeter(project);
    const flow = await run<SubsidyFlowDto>(gm, approveSubsidyGate, { entityId: E, gateId: gate });
    expect(flow.stage).toBe('dbt_tracking');
    const [handover, ...more] = await handoversOf(project);
    expect(more).toEqual([]);
    if (handover === undefined) throw new Error('no handover');
    const day = istDay(handover.handedOverAt);
    expect(await termsOf(project)).toEqual([
      {
        id: handover.cmc,
        state: 'active',
        startsOn: day,
        endsOn: cmcEndsOn(day, YEARS),
        termYears: YEARS,
        remindedYear: 0,
      },
    ]);
    expect((await eventsOf(handover.id)).map((e) => e.type)).toEqual([
      'projects.project.handed_over',
      'print.document.requested',
    ]);
    // The project is still in progress: J4's credit completes it.
    const [row] = await asMigrator(
      (m) => m<{ state: string }[]>`select state from projects where id = ${project}`,
    );
    expect(row?.state).toBe('active');
  });
});

describe('the kit', () => {
  let project: string;
  let handoverId: string;

  beforeAll(async () => {
    project = await makeProject('standard');
    await run(manager, completeProject, { entityId: E, projectId: project });
    const [handover] = await handoversOf(project);
    if (handover === undefined) throw new Error('no handover');
    handoverId = handover.id;
  });

  const kitFile = async (entityId = E, purpose = 'handover_kit_pdf'): Promise<string> => {
    const fileId = nextId();
    await asMigrator(
      (m) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                  sha256, status, created_by)
        values (${fileId}, ${entityId}, ${purpose}, 'handover', ${`handover/${fileId}`},
                'handover suite kit', 'application/pdf', 1, ${'e'.repeat(64)}, 'ready',
                ${SYSTEM_WORKERS_PRINCIPAL_ID})`,
    );
    return fileId;
  };

  it('is asked for again by a manager of the company, never by an engineer or another company', async () => {
    expect(
      await failure(engineer, prepareHandoverKit, { entityId: E, projectId: project }),
    ).toMatchObject({ code: 'forbidden', stage: 'guard' });
    expect(
      await failure(otherManager, prepareHandoverKit, { entityId: E, projectId: project }),
    ).toMatchObject({ code: 'forbidden' });
    const unhanded = await makeProject('standard');
    expect(
      await failure(manager, prepareHandoverKit, { entityId: E, projectId: unhanded }),
    ).toMatchObject({ reason: 'project_handover_missing' });
    const asked = await run<HandoverKitRequestDto>(manager, prepareHandoverKit, {
      entityId: E,
      projectId: project,
    });
    expect(asked).toMatchObject({ handoverId, projectId: project });
    expect((await eventsOf(handoverId)).map((e) => e.type)).toEqual([
      'projects.project.handed_over',
      'print.document.requested',
      'print.document.requested',
    ]);
  });

  it('is attached by the render worker of its own company alone, never another company, once per file', async () => {
    const first = await kitFile();
    const input = (fileId: string) => ({ entityId: E, handoverId, fileId });
    expect(await failure(manager, attachHandoverKit, input(first))).toMatchObject({
      code: 'forbidden',
      stage: 'guard',
    });
    expect(await failure(workers(OTHER), attachHandoverKit, input(first))).toMatchObject({
      code: 'forbidden',
    });
    expect(
      await failure(workers(), attachHandoverKit, input(await kitFile(E, 'challan_pdf'))),
    ).toMatchObject({ code: 'conflict', reason: 'handover_kit_mismatch' });
    expect(await run<HandoverKitDto>(workers(), attachHandoverKit, input(first))).toEqual({
      handoverId,
      projectId: project,
      kitFileId: first,
      changed: true,
    });
    expect(await run<HandoverKitDto>(workers(), attachHandoverKit, input(first))).toMatchObject({
      changed: false,
    });
    const second = await kitFile();
    expect(await run<HandoverKitDto>(workers(), attachHandoverKit, input(second))).toMatchObject({
      changed: true,
    });
    const ready = (await eventsOf(handoverId)).filter(
      (e) => e.type === 'projects.handover.kit_ready',
    );
    expect(ready.map((e) => e.payload)).toEqual([
      { projectId: project, fileId: first },
      { projectId: project, fileId: second },
    ]);
  });
});

describe('what a paper would lack, read before it is made', () => {
  const gaps = (who: Principal, project: string) =>
    asPrincipal(who, (context) => handoverKitGaps(context, project));

  it('names the certificates with no copy filed, and drops one once it is', async () => {
    const project = await makeProject('surya_ghar');
    expect(await gaps(manager, project)).toEqual({
      handedOver: false,
      warranties: [],
      certificates: ['commissioning_report', 'net_meter_certificate'],
    });
    const gateId = await atNetMeter(project);
    expect((await gaps(manager, project)).certificates).toEqual(['commissioning_report']);
    await run(gm, approveSubsidyGate, { entityId: E, gateId });
    expect(await gaps(gm, project)).toMatchObject({ handedOver: true });
  });

  it('asks a standard project for no net meter certificate', async () => {
    const project = await makeProject('standard');
    expect((await gaps(manager, project)).certificates).toEqual(['commissioning_report']);
  });

  it('is refused to an engineer not on the project, the platform and another company', async () => {
    const project = await makeProject('standard');
    for (const who of [engineer, workers(), otherManager]) {
      await expect(gaps(who, project)).rejects.toMatchObject({ code: 'forbidden' });
    }
  });

  it('names a company’s missing details, never their values, and hides another company', async () => {
    const own = await asPrincipal(manager, (context) => companyPaperGaps(context, E));
    const [row] = await asMigrator(
      (m) => m<{ gstin: string | null; bank: boolean }[]>`
        select gstin, bank_details_set as bank from entities where id = ${E}`,
    );
    expect(own.missing.includes('gstin')).toBe(row?.gstin === null);
    expect(own.missing.includes('bank')).toBe(row?.bank === false);
    expect(Object.keys(own).sort()).toEqual(['legalName', 'missing']);
    await expect(
      asPrincipal(manager, (context) => companyPaperGaps(context, OTHER)),
    ).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('the CMC register', () => {
  let project: string;
  let cmc: string;

  beforeAll(async () => {
    project = await makeProject('surya_ghar');
    await run(gm, approveSubsidyGate, { entityId: E, gateId: await atNetMeter(project) });
    const [handover] = await handoversOf(project);
    if (handover?.cmc == null) throw new Error('no CMC');
    cmc = handover.cmc;
  });

  /** Runs the daily reminders of company 2 at `now`, batch after batch. */
  const remindAll = async (now: Date): Promise<CmcRemindersDto> => {
    let after: string | null = null;
    const total: CmcRemindersDto = { moved: 0, reminded: 0, next: null };
    for (;;) {
      const batch: CmcRemindersDto = await run(workers(), remindCmc, { entityId: E, after }, now);
      total.moved += batch.moved;
      total.reminded += batch.reminded;
      if (batch.next === null) return total;
      after = batch.next;
    }
  };

  const reminders = async (): Promise<unknown[]> =>
    (await eventsOf(project))
      .filter((e) => e.type === 'projects.cmc.reminder_due')
      .map((e) => e.payload)
      // Only this run's term: the project's id is fixed, and a run before this one kept its events.
      .filter((p) => (p as { cmcId?: unknown }).cmcId === cmc);

  /** Runs the day, and checks the database moved the term as `cmcRunStep()` says. */
  const day = async (now: Date): Promise<TermRow> => {
    const [before] = await termsOf(project);
    if (before === undefined) throw new Error('no term');
    const expected = cmcRunStep(before, istDay(now), DAYS);
    await remindAll(now);
    const [after] = await termsOf(project);
    if (after === undefined) throw new Error('no term');
    expect({ state: after.state, remindedYear: after.remindedYear }).toEqual({
      state: expected.to,
      remindedYear: expected.remindYear ?? before.remindedYear,
    });
    return after;
  };

  it('the daily run is the platform’s alone, never for another company', async () => {
    expect(await failure(manager, remindCmc, { entityId: E, after: null })).toMatchObject({
      code: 'forbidden',
      stage: 'guard',
    });
    expect(await failure(workers(OTHER), remindCmc, { entityId: E, after: null })).toMatchObject({
      code: 'forbidden',
    });
  });

  it('reminds each year once, moves on the boundary days in India, and catches up after missed days', async () => {
    // A five-year term from 15-01-2020 to 14-01-2025, reminded of nothing yet.
    await setTerm(cmc, {
      state: 'active',
      startsOn: '2020-01-15',
      endsOn: '2025-01-14',
      remindedYear: 0,
    });
    // 23:59 on 14-12-2024 in India, after years of missed runs: the fourth year is reminded, once,
    // and the term is not yet due.
    expect(await day(new Date('2024-12-14T18:29:00Z'))).toMatchObject({
      state: 'active',
      remindedYear: 4,
    });
    expect(await day(new Date('2024-12-14T18:29:30Z'))).toMatchObject({
      state: 'active',
      remindedYear: 4,
    });
    expect(await reminders()).toEqual([{ cmcId: cmc, year: 4, last: false }]);
    // 00:01 on 15-12-2024, 30 days before the end: the term falls due.
    expect(await day(new Date('2024-12-14T18:31:00Z'))).toMatchObject({
      state: 'due',
      remindedYear: 4,
    });
    // 00:01 on 16-12-2024: the last year's reminder.
    expect(await day(new Date('2024-12-15T18:31:00Z'))).toMatchObject({
      state: 'due',
      remindedYear: 5,
    });
    expect(await reminders()).toEqual([
      { cmcId: cmc, year: 4, last: false },
      { cmcId: cmc, year: 5, last: true },
    ]);
    // 23:59 on 14-01-2025, its last day: still due; 00:01 on 15-01-2025: expired.
    expect(await day(new Date('2025-01-14T18:29:00Z'))).toMatchObject({ state: 'due' });
    expect(await day(new Date('2025-01-14T18:31:00Z'))).toMatchObject({ state: 'expired' });
    // An expired term is looked at no more.
    await remindAll(new Date('2025-02-01T06:00:00Z'));
    expect((await termsOf(project)).map((t) => t.state)).toEqual(['expired']);
    expect(await reminders()).toHaveLength(2);
  });

  it('a manager of the company renews a term due or expired, never another company, and opens the next', async () => {
    const term = { startsOn: '2020-01-15', endsOn: '2025-01-14', remindedYear: 5 };
    await setTerm(cmc, { ...term, state: 'active' });
    expect(await failure(manager, renewCmc, { entityId: E, cmcId: cmc, years: 2 })).toMatchObject({
      code: 'conflict',
      reason: 'cmc_transition_not_allowed',
    });
    await setTerm(cmc, { ...term, state: 'due' });
    expect(await failure(engineer, renewCmc, { entityId: E, cmcId: cmc, years: 2 })).toMatchObject({
      code: 'forbidden',
      stage: 'guard',
    });
    expect(
      await failure(otherManager, renewCmc, { entityId: E, cmcId: cmc, years: 2 }),
    ).toMatchObject({ code: 'forbidden' });
    expect(
      await failure(manager, renewCmc, { entityId: E, cmcId: newId(), years: 2 }),
    ).toMatchObject({ code: 'not_found', reason: 'cmc_missing' });
    expect(await failure(manager, renewCmc, { entityId: E, cmcId: cmc, years: 6 })).toMatchObject({
      code: 'validation_failed',
    });
    const renewed = await run<CmcRenewedDto>(manager, renewCmc, {
      entityId: E,
      cmcId: cmc,
      years: 2,
    });
    expect(renewed.renewed).toMatchObject({ id: cmc, state: 'renewed' });
    expect(renewed.next).toMatchObject({
      state: 'active',
      startsOn: '2025-01-15',
      endsOn: '2027-01-14',
      termYears: 2,
      renewedFromId: cmc,
      remindedYear: 0,
    });
    // An expired term's next starts on the renewal day in India.
    await setTerm(renewed.next.id, {
      state: 'expired',
      startsOn: '2025-01-15',
      endsOn: '2025-06-30',
      remindedYear: 0,
    });
    const again = await run<CmcRenewedDto>(manager, renewCmc, {
      entityId: E,
      cmcId: renewed.next.id,
      years: 1,
    });
    expect(again.next).toMatchObject({
      startsOn: istDay(new Date()),
      termYears: 1,
      renewedFromId: renewed.next.id,
    });
    expect((await termsOf(project)).map((t) => t.state)).toEqual(['renewed', 'renewed', 'active']);
  });
});

describe('the reads (point 9)', () => {
  const read = <T>(principal: Principal, query: (ctx: never) => Promise<T>) =>
    asPrincipal(principal, (ctx) => query(ctx as never));

  it('the Handover tab: nothing before the handover, then the handover, its kit and the CMC', async () => {
    const standard = await makeProject('standard');
    const before = await read(manager, (ctx) =>
      getProjectHandover(ctx, { entityId: E, projectId: standard }),
    );
    expect(before).toEqual({
      projectId: standard,
      entityId: E,
      flow: 'standard',
      handover: null,
      serials: [],
      sends: [],
      cmc: null,
    });
    await run(manager, completeProject, { entityId: E, projectId: standard });
    const after = await read(manager, (ctx) =>
      getProjectHandover(ctx, { entityId: E, projectId: standard }),
    );
    expect(after.handover).toMatchObject({
      warrantyBasis: WORKSHOP_DEFAULTS.projects.handover.warrantyStartsAt,
      serialsRegistered: 0,
      kitFileId: null,
      kitReadyAt: null,
    });
    expect(after.cmc).toBeNull();

    const surya = await makeProject('surya_ghar');
    await run(gm, approveSubsidyGate, { entityId: E, gateId: await atNetMeter(surya) });
    const tab = await read(engineer, (ctx) =>
      getProjectHandover(ctx, { entityId: E, projectId: surya }),
    ).then(
      () => 'read',
      (e: unknown) => (e as { code?: string }).code,
    );
    // An engineer who is not on the project reads no handover.
    expect(tab).toBe('not_found');
    const suryaTab = await read(gm, (ctx) =>
      getProjectHandover(ctx, { entityId: E, projectId: surya }),
    );
    expect(suryaTab.cmc).toMatchObject({ state: 'active', termYears: YEARS, remindedYear: 0 });
  });

  it('is refused in another company', async () => {
    const project = await makeProject('standard');
    const refused = await read(otherManager, (ctx) =>
      getProjectHandover(ctx, { entityId: E, projectId: project }),
    ).then(
      () => 'read',
      (e: unknown) => (e as { code?: string }).code,
    );
    expect(refused).toBe('forbidden');
    const listed = await read(otherManager, (ctx) =>
      listContracts(ctx, { entityId: E, state: 'active' }),
    ).then(
      () => 'read',
      (e: unknown) => (e as { code?: string }).code,
    );
    expect(listed).toBe('forbidden');
  });

  it('the register: a state’s terms by end date, a page at a time, with the tab’s count', async () => {
    const pages = async (input: Record<string, unknown>) => {
      const lines: CmcRegisterPageDto['items'] = [];
      let cursor: string | undefined;
      for (let n = 0; n < 500; n += 1) {
        const page: CmcRegisterPageDto = await read(gm, (ctx) =>
          listContracts(ctx, {
            entityId: E,
            limit: 1,
            ...input,
            ...(cursor === undefined ? {} : { cursor }),
          }),
        );
        for (const line of page.items) {
          expect(line.customerName).not.toBe('');
          expect(line.nextReminderOn).toBe(cmcNextReminderOn(line));
          lines.push(line);
        }
        if (page.nextCursor === null) break;
        cursor = page.nextCursor;
      }
      const order = lines.map((l) => `${l.endsOn}|${l.id}`);
      expect(order).toEqual([...order].sort());
      expect(new Set(order).size).toBe(order.length);
      return lines;
    };
    // Other suites open terms in this company as they run (J4's net meter approval), so the lists
    // are checked against this suite's own terms, each listed once, and the count against them.
    const own = (states: readonly string[]) =>
      asMigrator(
        (m) => m<{ id: string }[]>`
          select c.id::text from cmc_register c
           where c.entity_id = ${E} and c.state in ${m([...states])} and c.project_id::text like ${like}`,
      ).then((rows) => rows.map((r) => r.id));
    const active = await pages({ state: 'active' });
    expect(active.every((l) => l.state === 'active')).toBe(true);
    const running = await own(['active']);
    expect(running.length).toBeGreaterThan(1);
    expect(active.map((l) => l.id)).toEqual(expect.arrayContaining(running));
    // Opened on nothing chosen it holds those due and those ended, which the tab counts.
    const [due, ended] = running;
    for (const [id, state] of [
      [due, 'due'],
      [ended, 'expired'],
    ] as const) {
      const line = active.find((l) => l.id === id);
      if (line === undefined) throw new Error('two of this suite’s contracts are needed');
      await setTerm(line.id, { ...line, state });
    }
    const open = await pages({});
    expect(open.every((l) => l.state === 'due' || l.state === 'expired')).toBe(true);
    const ours = await own(['due', 'expired']);
    expect(ours).toEqual(expect.arrayContaining([due, ended]));
    expect(open.map((l) => l.id)).toEqual(expect.arrayContaining(ours));
    const board = await read(gm, (ctx) =>
      readProjectBoard(ctx, { view: 'going', entityId: E, limit: 1 }),
    );
    expect(board.counts.contracts).toBeGreaterThanOrEqual(ours.length);
  });
});
