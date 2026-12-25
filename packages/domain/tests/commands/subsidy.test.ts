import {
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type DraftProjectDto,
  type Principal,
  type ProjectDto,
  type ScheduleSlotDto,
  type SubsidyDetailsAsRead,
  type SubsidyFlowDto,
} from '@shakti/contracts';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestTeam,
  createTestUser,
  dcrDispatch,
  inLetters,
  PIPELINE_SEED,
  principalFor,
  removeDcrDispatches,
  stageId,
  testTag,
  tierId,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand } from '../../src/command/execute';
import { failureOf, runCommand } from '../../src/command/run-command';
import { assignProject } from '../../src/commands/projects/assign-project';
import { createProject, draftProject } from '../../src/commands/projects/create-project';
import { cancelProject } from '../../src/commands/projects/move-project';
import {
  cancelSlot,
  confirmSlot,
  doneSlot,
  moveSlot,
  proposeSlot,
} from '../../src/commands/projects/schedule-slots';
import { bookVisit } from '../../src/commands/projects/visit-book';
import {
  approveSubsidyFeasibility,
  approveSubsidyRegistration,
  cancelSubsidy,
  completeSubsidyInstallation,
  completeSubsidySurvey,
  creditSubsidy,
  deliverSubsidyMaterial,
  enhanceSubsidyLoad,
  installSubsidyNetMeter,
  openSubsidy,
  sanctionSubsidyLoad,
  signoffSubsidyQc,
  signSubsidyAgreement,
  updateSubsidyApplication,
} from '../../src/commands/projects/subsidy-flow';
import {
  approveSubsidyGate,
  rejectSubsidyGate,
  resubmitSubsidyGate,
  submitSubsidyGate,
} from '../../src/commands/projects/subsidy-gates';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { heldCommand, meets } from '../held-command';
import { readProject } from '../../src/queries/projects/project-dto';
import { projectVisits } from '../../src/queries/projects/project-visits';
import { scheduleBoard, scheduleQueue } from '../../src/queries/projects/schedule-board';
import { getSubsidyFlow, readSubsidyFlow } from '../../src/queries/projects/subsidy';
import { asShown } from '../as-shown';
import { expectHeldToPage } from '../held-to-page';
import { asShownNow } from '../schedule-shown';

// J4 PM Surya Ghar and subsidy gates (docs/03-roadmap-appendix/phase4.md §7.1, PRD PRJ-02): the
// flow opened with its project, every stage and gate through its command, rejection and
// resubmission, the sanctioned-load lock, the documents each gate and stage needs, four eyes on an
// approval, the order's DCR panels at delivery, and cancellation. Projects are made in company 2;
// company 1 is the wrong one. The orders, customers, items and papers are written with the
// migrator connection, with synthetic values.
const E = 2;
const OTHER = 1;
const P = '01990000-0000-7000-8000-000000e4';
const fixed = (n: number) => `${P}${n.toString(16).padStart(4, '0')}`;
const PRICE_LIST = fixed(0x0001);
let serial = 0x0100;
const nextId = () => fixed((serial += 1));

let teamId: string;
let manager: Principal;
let gm: Principal;
let engineer: Principal;
let strangerEngineer: Principal;
let accounts: Principal;
let otherManager: Principal;
const workers = (): Principal => ({
  ...principalFor('system:workers', [E]),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
});

/** Removes this file's flows, projects, orders, items, papers and customers. */
async function removeRows(): Promise<void> {
  // J8: the dispatches that took this file's panels out.
  const ordersOf = await asMigrator(
    (m) => m<{ id: string }[]>`select id from sales_orders where price_list_id = ${PRICE_LIST}`,
  );
  await removeDcrDispatches(ordersOf.map((o) => o.id));
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      // The scheduling board and the slot finder read a company's first 200 engineers, so this file's
      // leave the company, and are never removed themselves: the audit trail names them.
      await tx`delete from user_entity_roles where entity_id = ${E} and user_id in
                 (select id from users where name in ('subsidy field_engineer',
                   'subsidy visit engineer'))`;
      const orders = tx`select id from sales_orders where price_list_id = ${PRICE_LIST}`;
      const projects = tx`select id from projects where sales_order_id in (${orders})`;
      await tx`delete from schedule_slots where project_id in (${projects})`;
      await tx`delete from subsidy_gate_events where project_id in (${projects})`;
      await tx`delete from subsidy_gates where project_id in (${projects})`;
      await tx`delete from subsidy_applications where project_id in (${projects})`;
      await tx`delete from project_assignments where project_id in (${projects})`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from projects where sales_order_id in (${orders})`;
      await tx`delete from sales_order_lines where sales_order_id in (${orders})`;
      await tx`delete from sales_orders where price_list_id = ${PRICE_LIST}`;
      await tx`delete from quotes where price_list_id = ${PRICE_LIST}`;
      await tx`delete from tax_rates where id::text like ${`${P}%`}`;
      await tx`delete from items where id::text like ${`${P}%`}`;
      await tx`delete from opportunities where id::text like ${`${P}%`}`;
      await tx`delete from customer_sites where id::text like ${`${P}%`}`;
      await tx`delete from documents where account_id::text like ${`${P}%`}`;
      await tx`delete from files where account_id::text like ${`${P}%`}`;
      await tx`delete from account_entities where account_id::text like ${`${P}%`}`;
      await tx`delete from accounts where id::text like ${`${P}%`}`;
      await tx`delete from price_lists where id = ${PRICE_LIST}`;
    }),
  );
}

beforeAll(async () => {
  await removeRows();
  teamId = await createTestTeam(E, 'subsidy suite team');
  const person = async (
    role: 'project_manager' | 'field_engineer' | 'general_manager' | 'accounts',
    entityId = E,
  ) => {
    const user = await createTestUser([{ entityId, roleKey: role }], { name: `subsidy ${role}` });
    return principalFor(role, [entityId], { id: user.id });
  };
  manager = await person('project_manager');
  gm = await person('general_manager');
  engineer = await person('field_engineer');
  strangerEngineer = await person('field_engineer');
  accounts = await person('accounts');
  otherManager = await person('project_manager', OTHER);
  await asMigrator(
    (m) => m`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
      values (${PRICE_LIST}, ${tierId('dealer')}, ${E}, 9201, '2090-01-01', now())`,
  );
});

afterAll(async () => {
  await removeRows();
  await closeDb();
});

interface Order {
  id: string;
  account: string;
}

/**
 * A confirmed rooftop order of company `entityId` under PM Surya Ghar (or `scheme`), with its
 * lead, quote and site, written as the migrator.
 */
async function makeOrder(
  options: { scheme?: 'pm_surya_ghar' | 'none'; entityId?: number } = {},
): Promise<Order> {
  const entityId = options.entityId ?? E;
  const account = nextId();
  const site = nextId();
  const order = nextId();
  const lead = nextId();
  const quote = nextId();
  const owner = manager.id;
  const index = PIPELINE_SEED.findIndex((p) => p.segment === 'residential_rooftop');
  const pipeline = PIPELINE_SEED[index];
  if (!pipeline) throw new Error('no pipeline');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'farm', 'subsidy suite customer', ${owner})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${nextId()}, ${account}, ${entityId}, ${owner}, ${teamId}, ${owner})`;
      await tx`insert into customer_sites (id, account_id, type, village, created_by)
        values (${site}, ${account}, 'borewell', 'subsidy suite village', ${owner})`;
      await tx`insert into opportunities (id, entity_id, account_id, site_id, pipeline_id, stage_id, owner_id, team_id, created_by)
        values (${lead}, ${entityId}, ${account}, ${site}, ${pipeline.id}, ${stageId(index + 1, 1)}, ${owner}, ${teamId}, ${owner})`;
      await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, site_id, tier_id,
                 price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, subtotal, cgst,
                 sgst, igst, tax_total, round_off, grand_total, created_by)
        values (${quote}, ${entityId}, ${`SS/Q/2098-99/${inLetters(quote.slice(-8))}`}, '2098-99', ${lead}, ${account},
                ${site}, ${tierId('dealer')}, ${PRICE_LIST}, ${options.scheme ?? 'pm_surya_ghar'}, '08', 'intra',
                now() + interval '15 days', 0, 0, 0, 0, 0, 0, 0, ${owner})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, account_type,
                 site_id, tier_id, price_list_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst,
                 igst, tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${order}, ${entityId}, ${`SS/SO/2098-99/${inLetters(order.slice(-8))}`}, '2098-99', ${quote}, ${lead},
                ${account}, 'farm', ${site}, ${tierId('dealer')}, ${PRICE_LIST}, '08', 'intra', 'confirmed',
                0, 0, 0, 0, 0, 0, 0, now(), ${owner}, ${owner})`;
    }),
  );
  return { id: order, account };
}

/** A solar module on the order: a new item, DCR or not, `qty` of it. */
async function addModule(order: Order, isDcr: boolean, qty = 6): Promise<string> {
  const item = nextId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into items (id, sku, name, category, hsn, unit, is_dcr)
        values (${item}, ${`SS-${inLetters(item.slice(-6))}`}, 'subsidy suite panel', 'solar_module', '8541', 'nos', ${isDcr})`;
      const rate = nextId();
      await tx`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref)
        values (${rate}, ${item}, 0.00, '2090-01-01', 'subsidy suite')`;
      await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku, description,
                 unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value, cgst, sgst, igst,
                 line_total)
        values (${nextId()}, ${E}, ${order.id}, ${serial}, ${item}, ${`SS-${inLetters(item.slice(-6))}`},
                'subsidy suite panel', 'nos', ${qty}, 0, '8541', ${rate}, 0.00, 0, 0, 0, 0, 0)`;
    }),
  );
  return item;
}

/** Files a paper of the order's customer against a requirement, as the migrator. */
async function file(order: Order, requirementKey: string, kind = requirementKey): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const fileId = nextId();
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                  sha256, status, account_id, created_by)
        values (${fileId}, ${E}, 'customer_document', 'subsidy', ${`subsidy/${fileId}`},
                'subsidy suite paper', 'image/png', 1, ${'f'.repeat(64)}, 'ready', ${order.account},
                ${manager.id})`;
      await tx`insert into documents (id, entity_id, account_id, requirement_key, kind, file_id,
                                      sensitive, filed_by_kind, filed_by)
        values (${nextId()}, ${E}, ${order.account}, ${requirementKey}, ${kind}, ${fileId},
                ${kind === 'identity_proof'}, 'person', ${manager.id})`;
    }),
  );
}

/** The survey's mandatory papers of the PM Surya Ghar flow (the workshop's defaults). */
async function fileSurvey(order: Order): Promise<void> {
  await file(order, 'electricity_bill');
  await file(order, 'identity_proof');
  await file(order, 'site_photos', 'site_photo');
  await file(order, 'property_papers');
}

function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asShown(principal, command, input).then((sent) =>
    asPrincipal(
      principal,
      async (context) =>
        (await runCommand(
          command,
          { context, audit, outbox },
          await asShownNow(command, sent),
        )) as T,
    ),
  );
}

async function failure(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
): Promise<{
  code?: string | undefined;
  reason?: unknown;
  asRead?: unknown;
  stage?: string | undefined;
}> {
  const error: unknown = await run(principal, command, input).then(
    () => undefined,
    (e: unknown) => e,
  );
  const e = error as
    { code?: string; details?: { reason?: unknown; asRead?: unknown } } | undefined;
  return {
    code: e?.code,
    reason: e?.details?.reason,
    asRead: e?.details?.asRead,
    stage: failureOf(error)?.stage,
  };
}

/** The platform drafts the order's project; its id. */
async function drafted(order: Order): Promise<string> {
  const result = await run<DraftProjectDto>(workers(), draftProject, {
    entityId: E,
    orderId: order.id,
  });
  if (result.outcome !== 'drafted') throw new Error(`not drafted: ${result.because}`);
  return result.projectId;
}

/** What the details' form is opened on: the details as they stand. */
async function openedOn(projectId: string): Promise<SubsidyDetailsAsRead> {
  return detailsOf(await flowOf(manager, projectId));
}

/** What the form of the details shows of the flow. */
function detailsOf(f: SubsidyFlowDto): SubsidyDetailsAsRead {
  return {
    portalApplicationNo: f.portalApplicationNo,
    consumerNo: f.consumerNo,
    discom: f.discom,
    sanctionedLoadKw: f.sanctionedLoadKw,
    loadEnhancementRequired: f.loadEnhancementRequired,
    registeredOn: f.registeredOn,
    feasibilityApprovedOn: f.feasibilityApprovedOn,
    netMeterInstalledOn: f.netMeterInstalledOn,
    inspectedOn: f.inspectedOn,
  };
}

const flowOf = (who: Principal, projectId: string) =>
  asPrincipal(who, (context) => readSubsidyFlow(context.tx, E, projectId));

const gateOf = (flow: SubsidyFlowDto, gate: string): string => {
  const found = flow.gates.find((g) => g.gate === gate)?.id;
  if (found === undefined) throw new Error(`no ${gate} gate`);
  return found;
};

/** The audit rows of a project's own changes (aggregate `project`). */
async function projectAudit(projectId: string): Promise<{ before: unknown; after: unknown }[]> {
  return asMigrator(
    (m) =>
      m<{ before: unknown; after: unknown }[]>`
        select before_json as before, after_json as after from audit_logs
         where aggregate_type = 'project' and aggregate_id = ${projectId} order by created_at`,
  );
}

async function eventsOf(projectId: string): Promise<string[]> {
  const rows = await asOutboxPublisher(
    (p) => p<{ type: string }[]>`
      select type from outbox_events where aggregate_id = ${projectId} order by sequence`,
  );
  return rows.map((r) => r.type);
}

const APPLICATION = {
  portalApplicationNo: 'NP-RJ-2098-123456789012',
  consumerNo: '210987654321',
  discom: 'Jaipur Vidyut Vitran Nigam',
  sanctionedLoadKw: null,
  loadEnhancementRequired: false,
  registeredOn: null,
  feasibilityApprovedOn: null,
  netMeterInstalledOn: null,
  inspectedOn: null,
};

describe('a PM Surya Ghar project opens its subsidy flow', () => {
  it('when the platform drafts it: at the survey, with its three gates waiting', async () => {
    const order = await makeOrder();
    const projectId = await drafted(order);
    const flow = await flowOf(manager, projectId);
    expect(flow).toMatchObject({ projectId, stage: 'survey', sanctionedLoadKw: null });
    expect(flow.gates.map((g) => [g.gate, g.state])).toEqual([
      ['portal_registration', 'pending'],
      ['feasibility', 'pending'],
      ['net_metering', 'pending'],
    ]);
    expect(flow.stageMissingDocuments).toEqual([
      'electricity_bill',
      'identity_proof',
      'site_photos',
      'property_papers',
    ]);
    expect(await eventsOf(projectId)).toEqual([
      'projects.project.drafted',
      'projects.subsidy.opened',
    ]);
  });

  it('when a Project Manager makes it by hand', async () => {
    const order = await makeOrder();
    const project = await run<ProjectDto>(manager, createProject, {
      entityId: E,
      orderId: order.id,
    });
    expect((await flowOf(manager, project.id)).stage).toBe('survey');
  });

  it('by hand for a project drafted before the subsidy flow, once; never for a standard project', async () => {
    const order = await makeOrder();
    const projectId = await drafted(order);
    // A project drafted before J4 had no flow.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`delete from subsidy_gates where project_id = ${projectId}`;
        await tx`delete from subsidy_applications where project_id = ${projectId}`;
      }),
    );
    await expect(flowOf(manager, projectId)).rejects.toMatchObject({
      details: { reason: 'subsidy_flow_missing' },
    });
    expect(await failure(manager, completeSubsidySurvey, { entityId: E, projectId })).toMatchObject(
      { code: 'not_found', reason: 'subsidy_flow_missing' },
    );
    const opened = await run<SubsidyFlowDto>(manager, openSubsidy, { entityId: E, projectId });
    expect(opened.stage).toBe('survey');
    expect(await failure(manager, openSubsidy, { entityId: E, projectId })).toMatchObject({
      code: 'conflict',
      reason: 'subsidy_flow_open',
    });
    const standard = await drafted(await makeOrder({ scheme: 'none' }));
    expect(await failure(manager, openSubsidy, { entityId: E, projectId: standard })).toMatchObject(
      {
        code: 'conflict',
        reason: 'subsidy_flow_standard',
      },
    );
    // A standard project's steps are J1's; the subsidy commands refuse it.
    expect(
      await failure(manager, completeSubsidySurvey, { entityId: E, projectId: standard }),
    ).toMatchObject({ reason: 'subsidy_flow_standard' });
  });
});

describe('the PM Surya Ghar flow, gate by gate (PRJ-02)', () => {
  let order: Order;
  let projectId: string;
  const ref = () => ({ entityId: E, projectId });

  beforeAll(async () => {
    order = await makeOrder();
    projectId = await drafted(order);
    await run(manager, assignProject, {
      entityId: E,
      projectId,
      ownerId: manager.id,
      assigneeIds: [engineer.id],
    });
  });

  it('leaves the survey only with its papers filed and no load increase needed', async () => {
    expect(await failure(engineer, completeSubsidySurvey, ref())).toMatchObject({
      code: 'validation_failed',
      reason: 'documents_missing',
    });
    expect(await failure(engineer, enhanceSubsidyLoad, ref())).toMatchObject({
      code: 'conflict',
      reason: 'load_enhancement_not_needed',
    });
    await fileSurvey(order);
    // The engineer on the project records the bill's facts and finishes the survey.
    await run(engineer, updateSubsidyApplication, {
      ...ref(),
      ...APPLICATION,
    });
    const flow = await run<SubsidyFlowDto>(engineer, completeSubsidySurvey, ref());
    expect(flow).toMatchObject({
      stage: 'portal_registration',
      portalApplicationNo: APPLICATION.portalApplicationNo,
      consumerNo: APPLICATION.consumerNo,
    });
    // An engineer on no project of theirs finds none.
    expect(await failure(strangerEngineer, signSubsidyAgreement, ref())).toMatchObject({
      reason: 'project_missing',
    });
  });

  it('a gate is rejected with its reason, resubmitted, and approved by someone other than its submitter', async () => {
    let flow = await flowOf(manager, projectId);
    const registration = gateOf(flow, 'portal_registration');
    const gate = { entityId: E, gateId: registration };
    // Another gate waits for its own stage.
    expect(
      await failure(manager, submitSubsidyGate, {
        entityId: E,
        gateId: gateOf(flow, 'feasibility'),
      }),
    ).toMatchObject({ code: 'conflict', reason: 'subsidy_gate_not_at_stage' });
    await run(manager, submitSubsidyGate, gate);
    // The engineer holds no projects.gate.approve; the submitter may not approve their own.
    expect(await failure(engineer, approveSubsidyGate, gate)).toMatchObject({
      code: 'forbidden',
      stage: 'guard',
    });
    expect(await failure(manager, approveSubsidyGate, gate)).toMatchObject({
      code: 'forbidden',
      reason: 'subsidy_gate_own_submission',
    });
    expect(await failure(gm, rejectSubsidyGate, { ...gate, reason: '' })).toMatchObject({
      code: 'validation_failed',
    });
    flow = await run<SubsidyFlowDto>(gm, rejectSubsidyGate, {
      ...gate,
      reason: 'The consumer number on the portal does not match the bill',
    });
    expect(flow.gates[0]).toMatchObject({
      state: 'rejected',
      rejectionReason: 'The consumer number on the portal does not match the bill',
    });
    // The project waits at its stage while the gate is open.
    expect(flow.stage).toBe('portal_registration');
    expect(await failure(gm, approveSubsidyRegistration, ref())).toMatchObject({
      code: 'conflict',
      reason: 'subsidy_gate_open',
    });
    expect(await failure(manager, submitSubsidyGate, gate)).toMatchObject({
      reason: 'subsidy_gate_transition_not_allowed',
    });
    await run(manager, resubmitSubsidyGate, gate);
    flow = await run<SubsidyFlowDto>(gm, approveSubsidyGate, gate);
    // The approval moved the project past the registration.
    expect(flow.stage).toBe('feasibility');
    const history = flow.gates[0]?.history.map((h) => [h.event, h.reason, h.actorId]);
    expect(history).toEqual([
      ['submit', null, manager.id],
      ['reject', 'The consumer number on the portal does not match the bill', gm.id],
      ['resubmit', null, manager.id],
      ['approve', null, gm.id],
    ]);
  });

  it('feasibility needs its letter and the sanctioned load, and locks the load for good', async () => {
    let flow = await flowOf(manager, projectId);
    const feasibility = { entityId: E, gateId: gateOf(flow, 'feasibility') };
    expect(await failure(manager, submitSubsidyGate, feasibility)).toMatchObject({
      code: 'validation_failed',
      reason: 'documents_missing',
    });
    await file(order, 'sanctioned_load_letter');
    await run(manager, submitSubsidyGate, feasibility);
    // Approved with no load recorded: nothing is approved.
    expect(await failure(gm, approveSubsidyGate, feasibility)).toMatchObject({
      reason: 'sanctioned_load_missing',
    });
    expect((await flowOf(manager, projectId)).gates[1]?.state).toBe('submitted');
    // While the approval waits for its decision, the load the gate went with is frozen.
    expect(
      await failure(manager, updateSubsidyApplication, {
        ...ref(),
        ...APPLICATION,
        sanctionedLoadKw: '4',
      }),
    ).toMatchObject({ code: 'conflict', reason: 'sanctioned_load_under_review' });
    // A return opens it again; the gate then goes with the load recorded.
    await run(gm, rejectSubsidyGate, { ...feasibility, reason: 'The sanctioned load is missing' });
    await run(manager, updateSubsidyApplication, {
      ...ref(),
      ...APPLICATION,
      sanctionedLoadKw: '4',
    });
    // No portal date after today in India.
    expect(
      await failure(manager, updateSubsidyApplication, {
        ...ref(),
        ...APPLICATION,
        sanctionedLoadKw: '5.5',
        registeredOn: '2099-04-02',
      }),
    ).toMatchObject({ code: 'validation_failed', reason: 'subsidy_date_in_future' });
    await run(manager, updateSubsidyApplication, {
      ...ref(),
      ...APPLICATION,
      sanctionedLoadKw: '5.5',
      registeredOn: '2026-04-02',
    });
    await run(manager, resubmitSubsidyGate, feasibility);
    expect(
      await failure(engineer, updateSubsidyApplication, {
        ...ref(),
        ...APPLICATION,
        sanctionedLoadKw: '50',
      }),
    ).toMatchObject({ reason: 'sanctioned_load_under_review' });
    flow = await run<SubsidyFlowDto>(gm, approveSubsidyGate, feasibility);
    expect(flow).toMatchObject({ stage: 'agreement', sanctionedLoadKw: '5.50' });
    expect(flow.sanctionedLoadLockedAt).not.toBeNull();
    for (const load of ['6', null]) {
      expect(
        await failure(gm, updateSubsidyApplication, {
          ...ref(),
          ...APPLICATION,
          sanctionedLoadKw: load,
        }),
      ).toMatchObject({ code: 'conflict', reason: 'sanctioned_load_locked' });
    }
    // The same load written again, with the portal's dates, is taken.
    flow = await run<SubsidyFlowDto>(manager, updateSubsidyApplication, {
      ...ref(),
      ...APPLICATION,
      sanctionedLoadKw: '5.50',
      feasibilityApprovedOn: '2026-04-20',
    });
    expect(flow).toMatchObject({ sanctionedLoadKw: '5.50', feasibilityApprovedOn: '2026-04-20' });
    // The load increase was decided at the survey.
    expect(
      await failure(manager, updateSubsidyApplication, {
        ...ref(),
        ...APPLICATION,
        sanctionedLoadKw: '5.50',
        loadEnhancementRequired: true,
      }),
    ).toMatchObject({ reason: 'subsidy_load_decided' });
  });

  it('the material is delivered only when every solar panel on the order is DCR', async () => {
    expect(await failure(engineer, signSubsidyAgreement, ref())).toMatchObject({
      reason: 'documents_missing',
    });
    await file(order, 'agreement');
    await run(engineer, signSubsidyAgreement, ref());
    expect(await failure(engineer, deliverSubsidyMaterial, ref())).toMatchObject({
      code: 'conflict',
      reason: 'subsidy_modules_missing',
    });
    const panel = await addModule(order, false);
    expect(await failure(engineer, deliverSubsidyMaterial, ref())).toMatchObject({
      code: 'conflict',
      reason: 'subsidy_modules_not_dcr',
    });
    await asMigrator((m) => m`update items set is_dcr = true where id = ${panel}`);
    // J8: then each solar module serial that went out must be DCR-valid, at least one; none gone
    // out has its own reason.
    expect(await failure(engineer, deliverSubsidyMaterial, ref())).toMatchObject({
      code: 'conflict',
      reason: 'dcr_serials_none',
    });
    await dcrDispatch({
      entityId: E,
      salesOrderId: order.id,
      state: 'delivered',
      createdBy: manager.id,
      tag: `J4${testTag(4)}`,
      modules: [
        {
          isDcr: true,
          almmRef: 'ALMM-J4-SUITE',
          tracked: true,
          serials: [{ serialNo: `J4-${testTag(8)}`, certificateNo: 'DCR/J4/0001' }],
        },
      ],
    });
    const flow = await run<SubsidyFlowDto>(engineer, deliverSubsidyMaterial, ref());
    expect(flow.stage).toBe('installation');
  });

  it('installation, QC by its permission, the net meter gate and the subsidy credit complete the project', async () => {
    expect(await failure(engineer, completeSubsidyInstallation, ref())).toMatchObject({
      reason: 'documents_missing',
    });
    await file(order, 'commissioning_report');
    await run(engineer, completeSubsidyInstallation, ref());
    // J6's inspection is not built: projects.qc.signoff signs off.
    expect(await failure(engineer, signoffSubsidyQc, ref())).toMatchObject({
      code: 'forbidden',
      stage: 'guard',
    });
    let flow = await run<SubsidyFlowDto>(manager, signoffSubsidyQc, ref());
    expect(flow.stage).toBe('net_metering');
    const netMeter = { entityId: E, gateId: gateOf(flow, 'net_metering') };
    expect(await failure(engineer, submitSubsidyGate, netMeter)).toMatchObject({
      reason: 'documents_missing',
    });
    await file(order, 'net_meter_certificate');
    await run(engineer, submitSubsidyGate, netMeter);
    // The certificate unfiled after the gate was sent stops the approval.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update documents set unfiled_at = now(), unfiled_by = ${manager.id},
                       unfiled_reason = 'subsidy suite: filed in error'
                 where account_id = ${order.account} and requirement_key = 'net_meter_certificate'
                   and unfiled_at is null`;
      }),
    );
    expect(await failure(manager, approveSubsidyGate, netMeter)).toMatchObject({
      code: 'validation_failed',
      reason: 'documents_missing',
    });
    await file(order, 'net_meter_certificate');
    flow = await run<SubsidyFlowDto>(manager, approveSubsidyGate, netMeter);
    expect(flow.stage).toBe('dbt_tracking');
    expect(
      await failure(engineer, creditSubsidy, { ...ref(), creditedOn: '2026-11-29' }),
    ).toMatchObject({
      code: 'forbidden',
    });
    // Not a day after today in India.
    expect(
      await failure(manager, creditSubsidy, { ...ref(), creditedOn: '2099-07-01' }),
    ).toMatchObject({ code: 'validation_failed', reason: 'subsidy_date_in_future' });
    flow = await run<SubsidyFlowDto>(manager, creditSubsidy, {
      ...ref(),
      creditedOn: '2026-11-29',
    });
    expect(flow).toMatchObject({ stage: 'completed', subsidyCreditedOn: '2026-11-29' });
    const project = await asPrincipal(manager, (context) => readProject(context.tx, E, projectId));
    expect(project.state).toBe('completed');
    // The project's own change is recorded and announced, as J1's moves do.
    expect(await eventsOf(projectId)).toContain('projects.project.completed');
    expect(await projectAudit(projectId)).toContainEqual({
      before: expect.objectContaining({ projectState: 'active' }) as unknown,
      after: expect.objectContaining({ projectState: 'completed' }) as unknown,
    });
    expect(
      await failure(manager, updateSubsidyApplication, {
        ...ref(),
        ...APPLICATION,
      }),
    ).toMatchObject({ reason: 'subsidy_flow_closed' });
    const moves = (await eventsOf(projectId)).filter((t) => t.startsWith('projects.subsidy.'));
    // An approval's stage move is its inner command's, whose events are stored first.
    expect(moves).toEqual([
      'projects.subsidy.opened',
      'projects.subsidy.stage_moved',
      'projects.subsidy.gate_submitted',
      'projects.subsidy.gate_rejected',
      'projects.subsidy.gate_submitted',
      'projects.subsidy.stage_moved',
      'projects.subsidy.gate_approved',
      'projects.subsidy.gate_submitted',
      'projects.subsidy.gate_rejected',
      'projects.subsidy.gate_submitted',
      'projects.subsidy.stage_moved',
      'projects.subsidy.gate_approved',
      'projects.subsidy.stage_moved',
      'projects.subsidy.stage_moved',
      'projects.subsidy.stage_moved',
      'projects.subsidy.stage_moved',
      'projects.subsidy.gate_submitted',
      'projects.subsidy.stage_moved',
      'projects.subsidy.gate_approved',
      'projects.subsidy.stage_moved',
    ]);
  });
});

describe('the day the papers went in, and the answer in one change', () => {
  let order: Order;
  let projectId: string;
  const ref = () => ({ entityId: E, projectId });
  const today = () =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const tomorrow = () =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
      new Date(Date.now() + 86_400_000),
    );
  const gateNow = async (key: string) => {
    const flow = await flowOf(manager, projectId);
    const gate = flow.gates.find((g) => g.gate === key);
    if (!gate) throw new Error(`no ${key} gate`);
    return { flow, gate, ref: { entityId: E, gateId: gate.id } };
  };
  const auditOf = (aggregateId: string) =>
    asMigrator(
      (m) => m<{ command: string; after: Record<string, unknown> }[]>`
        select command, after_json as after from audit_logs
         where aggregate_id = ${aggregateId} order by created_at`,
    );

  beforeAll(async () => {
    order = await makeOrder();
    projectId = await drafted(order);
    await fileSurvey(order);
    await run(manager, updateSubsidyApplication, {
      ...ref(),
      ...APPLICATION,
    });
    await run(manager, completeSubsidySurvey, ref());
  });

  it('keeps the day a gate’s papers were handed in, asks it again after an answer', async () => {
    const { gate, ref: registration } = await gateNow('portal_registration');
    expect(gate.handedInOn).toBeNull();
    // Not tomorrow, by the command and by the database.
    expect(
      await failure(manager, submitSubsidyGate, { ...registration, handedInOn: tomorrow() }),
    ).toMatchObject({ code: 'validation_failed', reason: 'subsidy_date_in_future' });
    expect(
      await failure(manager, submitSubsidyGate, { ...registration, handedInOn: '23-12-2026' }),
    ).toMatchObject({ code: 'validation_failed' });
    // Nor before the scheme began, a year mistyped.
    for (const handedInOn of ['0001-01-01', '2024-02-12']) {
      expect(
        await failure(manager, submitSubsidyGate, { ...registration, handedInOn }),
      ).toMatchObject({ code: 'validation_failed', reason: 'subsidy_date_too_early' });
    }
    expect((await gateNow('portal_registration')).gate.state).toBe('pending');

    await run(manager, submitSubsidyGate, { ...registration, handedInOn: today() });
    expect((await gateNow('portal_registration')).gate).toMatchObject({
      state: 'submitted',
      handedInOn: today(),
    });
    expect((await auditOf(gate.id)).at(-1)).toMatchObject({
      command: 'projects.subsidy.gate.submit',
      after: { subsidyGateState: 'submitted', handedInOn: today() },
    });
    // The answer keeps the day; sending again without one leaves none, as the old input does.
    await run(gm, rejectSubsidyGate, { ...registration, reason: 'The bill is not readable' });
    expect((await gateNow('portal_registration')).gate.handedInOn).toBe(today());
    await run(manager, resubmitSubsidyGate, registration);
    expect((await gateNow('portal_registration')).gate.handedInOn).toBeNull();
    await run(gm, rejectSubsidyGate, { ...registration, reason: 'The bill is not readable' });
    await run(manager, resubmitSubsidyGate, { ...registration, handedInOn: '2026-04-01' });
    expect((await gateNow('portal_registration')).gate.handedInOn).toBe('2026-04-01');
  });

  it('an approval takes its day: the gate, the application and the stage, or none of them', async () => {
    const { flow, ref: registration } = await gateNow('portal_registration');
    // Never by whoever sent it, whatever else it carries.
    expect(
      await failure(manager, approveSubsidyGate, { ...registration, answeredOn: today() }),
    ).toMatchObject({ code: 'forbidden', reason: 'subsidy_gate_own_submission' });
    expect(
      await failure(engineer, approveSubsidyGate, { ...registration, answeredOn: today() }),
    ).toMatchObject({ code: 'forbidden', stage: 'guard' });
    expect(
      await failure(otherManager, approveSubsidyGate, { ...registration, answeredOn: today() }),
    ).toMatchObject({ code: 'forbidden' });
    for (const extra of [{ answeredOn: tomorrow() }, { sanctionedLoadKw: '5' }]) {
      expect(await failure(gm, approveSubsidyGate, { ...registration, ...extra })).toMatchObject({
        code: 'validation_failed',
      });
    }
    // An answer never comes before the papers were handed in, on 01-04-2026.
    expect(
      await failure(gm, approveSubsidyGate, { ...registration, answeredOn: '2026-03-31' }),
    ).toMatchObject({ code: 'validation_failed', reason: 'subsidy_answer_before_sent' });
    expect(
      await failure(gm, approveSubsidyGate, { ...registration, answeredOn: '0001-01-01' }),
    ).toMatchObject({ code: 'validation_failed', reason: 'subsidy_date_too_early' });
    // A refused second half leaves the first undone.
    expect((await gateNow('portal_registration')).gate.state).toBe('submitted');
    expect((await flowOf(manager, projectId)).registeredOn).toBeNull();

    const approved = await run<SubsidyFlowDto>(gm, approveSubsidyGate, {
      ...registration,
      answeredOn: '2026-04-05',
    });
    expect(approved).toMatchObject({
      stage: 'feasibility',
      registeredOn: '2026-04-05',
      // Everything else on the application as it stood.
      portalApplicationNo: APPLICATION.portalApplicationNo,
      consumerNo: APPLICATION.consumerNo,
      discom: APPLICATION.discom,
      feasibilityApprovedOn: null,
    });
    expect(approved.gates[0]).toMatchObject({ state: 'approved', handedInOn: '2026-04-01' });
    expect((await auditOf(registration.gateId)).at(-1)).toMatchObject({
      command: 'projects.subsidy.gate.approve',
      after: { subsidyGateState: 'approved' },
    });
    expect((await auditOf(flow.id)).map((a) => [a.command, a.after])).toEqual(
      expect.arrayContaining([
        [
          // Its own field alone, by the approval itself.
          'projects.subsidy.gate.approve',
          { registeredOn: '2026-04-05' },
        ],
      ]),
    );
  });

  it('an approval waits for a save of the details at the same moment and puts nothing back', async () => {
    const other = await makeOrder();
    const id = await drafted(other);
    const here = { entityId: E, projectId: id };
    await fileSurvey(other);
    await run(manager, updateSubsidyApplication, {
      ...here,
      ...APPLICATION,
    });
    await run(manager, completeSubsidySurvey, here);
    const gate = (await flowOf(manager, id)).gates.find((g) => g.gate === 'portal_registration');
    const registration = { entityId: E, gateId: gate?.id ?? '' };
    await run(manager, submitSubsidyGate, registration);
    const save = await heldCommand<SubsidyFlowDto>(manager, updateSubsidyApplication, {
      ...here,
      ...APPLICATION,
      consumerNo: 'C/NEW',
      seen: await openedOn(id),
    });
    // The approval starts while the save is not finished, and has to wait for it.
    const met = await meets(save, () =>
      run<SubsidyFlowDto>(gm, approveSubsidyGate, { ...registration, answeredOn: '2026-04-05' }),
    );
    expect(met).toMatchObject({ waited: true, refused: undefined });
    expect(met.other).toMatchObject({
      stage: 'feasibility',
      registeredOn: '2026-04-05',
      consumerNo: 'C/NEW',
    });
  });

  it('puts back no detail another person saved since, and says which, by whom and how it is now', async () => {
    const change = { by: gm, command: updateSubsidyApplication };
    const others = { consumerNo: 'C/99', discom: 'AVVNL' };
    const start = await openedOn(projectId);
    const record = () =>
      asMigrator(
        (m) => m`select a.*, (select count(*)::int from outbox_events e
                                where e.aggregate_id = a.project_id::text) as events
                   from subsidy_applications a where a.project_id = ${projectId}`,
      );
    const { seen, told, answer } = await expectHeldToPage({
      reader: manager,
      page: async ({ tx }) => detailsOf(await readSubsidyFlow(tx, E, projectId)),
      first: { ...change, input: { ...ref(), ...start, ...others, seen: start } },
      second: async () => {
        const now = await openedOn(projectId);
        return { ...change, input: { ...ref(), ...now, inspectedOn: '2026-04-02', seen: now } };
      },
      press: (shown) =>
        run<SubsidyFlowDto>(manager, updateSubsidyApplication, {
          ...ref(),
          ...shown,
          portalApplicationNo: 'NP-77',
          seen: shown,
        }),
      record,
    });
    expect(seen).toEqual(start);
    expect(told).toMatchObject({
      changed: ['consumerNo', 'discom'],
      by: { kind: 'person', name: 'subsidy general_manager' },
      now: others,
    });
    expect(answer).toMatchObject({ ...others, portalApplicationNo: 'NP-77' });
    // The person's own save on another page is said to be theirs.
    expect(
      await failure(manager, updateSubsidyApplication, { ...ref(), ...start, seen: start }),
    ).toMatchObject({ reason: 'changed_since_read' });
    const now = await openedOn(projectId);
    expect(
      await failure(manager, updateSubsidyApplication, {
        ...ref(),
        ...now,
        seen: { ...now, portalApplicationNo: null },
      }),
    ).toMatchObject({ asRead: { changed: ['portalApplicationNo'], by: { kind: 'self' } } });
    // The same load written another way is no change.
    await run(manager, updateSubsidyApplication, {
      ...ref(),
      ...start,
      seen: { ...now, sanctionedLoadKw: now.sanctionedLoadKw === null ? null : '5' },
    });
    expect(await openedOn(projectId)).toEqual(start);
  });

  it('tells who may not write the project nothing of its details', async () => {
    const stale = { ...(await openedOn(projectId)), consumerNo: 'C/0' };
    const press = { ...ref(), ...stale, seen: stale };
    const elsewhere = principalFor('project_manager', [1]);
    for (const who of [strangerEngineer, elsewhere]) {
      const refused = await failure(who, updateSubsidyApplication, press);
      expect(refused.code).toMatch(/^(forbidden|not_found)$/);
      expect(refused.asRead).toBeUndefined();
    }
  });

  it('names nobody where more than one person changed what the page showed', async () => {
    await run(manager, assignProject, { ...ref(), ownerId: null, assigneeIds: [engineer.id] });
    const seen = await openedOn(projectId);
    await run(gm, updateSubsidyApplication, { ...ref(), ...seen, consumerNo: 'C/81', seen });
    const between = await openedOn(projectId);
    const stale = { ...ref(), ...seen, portalApplicationNo: 'NP-81', seen };
    // One of them is named while they are the only one.
    expect(await failure(engineer, updateSubsidyApplication, stale)).toMatchObject({
      asRead: { changed: ['consumerNo'], by: { kind: 'person', name: 'subsidy general_manager' } },
    });
    await run(manager, updateSubsidyApplication, {
      ...ref(),
      ...between,
      discom: 'JdVVNL',
      seen: between,
    });
    expect(await failure(engineer, updateSubsidyApplication, stale)).toMatchObject({
      reason: 'changed_since_read',
      asRead: {
        changed: ['consumerNo', 'discom'],
        by: null,
        at: null,
        now: { consumerNo: 'C/81', discom: 'JdVVNL' },
      },
    });
  });

  it('a feasibility answer carries the load the gate was sent with, and no other', async () => {
    await file(order, 'sanctioned_load_letter');
    const { flow, ref: feasibility } = await gateNow('feasibility');
    const { registeredOn } = flow;
    await run(manager, updateSubsidyApplication, {
      ...ref(),
      ...APPLICATION,
      registeredOn,
      sanctionedLoadKw: '5',
    });
    await run(manager, submitSubsidyGate, feasibility);
    expect(
      await failure(gm, approveSubsidyGate, {
        ...feasibility,
        answeredOn: '2026-04-20',
        sanctionedLoadKw: '6',
      }),
    ).toMatchObject({ code: 'conflict', reason: 'sanctioned_load_under_review' });
    expect(await gateNow('feasibility')).toMatchObject({
      flow: { stage: 'feasibility', feasibilityApprovedOn: null, sanctionedLoadKw: '5.00' },
      gate: { state: 'submitted', decidedBy: null },
    });
    const approved = await run<SubsidyFlowDto>(gm, approveSubsidyGate, {
      ...feasibility,
      answeredOn: '2026-04-20',
      sanctionedLoadKw: '5.00',
    });
    expect(approved).toMatchObject({
      stage: 'agreement',
      registeredOn,
      feasibilityApprovedOn: '2026-04-20',
      sanctionedLoadKw: '5.00',
    });
    expect(approved.sanctionedLoadLockedAt).not.toBeNull();
  });
});

describe('the last mends of the details and the answers (the check of the fix round)', () => {
  /** A rooftop at its feasibility, the letter filed, with a load; nothing sent. */
  async function atFeasibility(load: string | null = '5') {
    const order = await makeOrder();
    const id = await drafted(order);
    const here = { entityId: E, projectId: id };
    await fileSurvey(order);
    await file(order, 'sanctioned_load_letter');
    await run(manager, updateSubsidyApplication, {
      ...here,
      ...APPLICATION,
      sanctionedLoadKw: load,
    });
    await run(manager, completeSubsidySurvey, here);
    const gateId = async (gate: 'portal_registration' | 'feasibility') => ({
      entityId: E,
      gateId: gateOf(await flowOf(manager, id), gate),
    });
    const registration = await gateId('portal_registration');
    await run(manager, submitSubsidyGate, { ...registration, handedInOn: '2026-04-01' });
    await run(gm, approveSubsidyGate, { ...registration, answeredOn: '2026-04-05' });
    return { id, here, feasibility: await gateId('feasibility') };
  }

  /** A consumer number that reads as an identity number, which the runner masks elsewhere. */
  const LONG = '234567890124';

  it('a day stored before a rule of it stops no other change, and is not taken anew', async () => {
    const { id, here } = await atFeasibility();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update subsidy_applications set registered_on = '2023-12-01' where project_id = ${id}`;
      }),
    );
    const now = await openedOn(id);
    const saved = await run<SubsidyFlowDto>(manager, updateSubsidyApplication, {
      ...here,
      ...now,
      consumerNo: LONG,
      seen: now,
    });
    expect(saved).toMatchObject({ consumerNo: LONG, registeredOn: '2023-12-01' });
    // The form opened on such a number is held against it whole, so it saves again.
    const again = await openedOn(id);
    await run(manager, updateSubsidyApplication, { ...here, ...again, seen: again });
    expect(
      await failure(manager, updateSubsidyApplication, {
        ...here,
        ...again,
        registeredOn: '2023-12-02',
        seen: again,
      }),
    ).toMatchObject({ code: 'validation_failed', reason: 'subsidy_date_too_early' });
  });

  it('the details take no answer dated before its papers were handed in', async () => {
    const { id, here } = await atFeasibility();
    const now = await openedOn(id);
    const refused = await failure(manager, updateSubsidyApplication, {
      ...here,
      ...now,
      registeredOn: '2026-03-31',
      seen: now,
    });
    expect(refused).toMatchObject({
      code: 'validation_failed',
      reason: 'subsidy_answer_before_sent',
    });
    const saved = await run<SubsidyFlowDto>(manager, updateSubsidyApplication, {
      ...here,
      ...now,
      registeredOn: '2026-04-01',
      seen: now,
    });
    expect(saved.registeredOn).toBe('2026-04-01');
  });

  it('whoever records an approval gives its day, though they do not write the project', async () => {
    const { id, here, feasibility } = await atFeasibility();
    await run(manager, submitSubsidyGate, { ...feasibility, handedInOn: '2026-04-10' });
    const approver: Principal = {
      ...gm,
      permissions: gm.permissions.filter((g) => g.key !== 'projects.write'),
    };
    const now = await openedOn(id);
    expect(
      await failure(approver, updateSubsidyApplication, { ...here, ...now, seen: now }),
    ).toMatchObject({ code: 'forbidden' });
    // Only the day of the approval being recorded, and only with it: never by itself.
    for (const change of [
      sql`feasibility_approved_on = '2026-04-20'`,
      sql`registered_on = '2026-04-20'`,
      sql`consumer_no = 'C/1'`,
    ]) {
      await expect(
        asPrincipal(approver, (ctx) =>
          ctx.tx.execute(
            sql`update subsidy_applications set ${change} where project_id = ${id}::uuid`,
          ),
        ),
      ).rejects.toMatchObject({ cause: { code: '42501' } });
    }
    const approved = await run<SubsidyFlowDto>(approver, approveSubsidyGate, {
      ...feasibility,
      answeredOn: '2026-04-20',
      sanctionedLoadKw: '5',
    });
    expect(approved).toMatchObject({ stage: 'agreement', feasibilityApprovedOn: '2026-04-20' });
  });

  it('the load stands still while its papers are sent, whichever comes first', async () => {
    const first = await atFeasibility();
    const opened = await openedOn(first.id);
    const sending = await heldCommand<SubsidyFlowDto>(
      manager,
      submitSubsidyGate,
      first.feasibility,
    );
    expect(
      await meets(sending, () =>
        run(gm, updateSubsidyApplication, {
          ...first.here,
          ...opened,
          sanctionedLoadKw: null,
          seen: opened,
        }),
      ),
    ).toMatchObject({ waited: true, refused: 'sanctioned_load_under_review' });
    expect((await flowOf(manager, first.id)).sanctionedLoadKw).toBe('5.00');

    const second = await atFeasibility();
    const now = await openedOn(second.id);
    const saving = await heldCommand<SubsidyFlowDto>(manager, updateSubsidyApplication, {
      ...second.here,
      ...now,
      sanctionedLoadKw: '7',
      seen: now,
    });
    const met = await meets(saving, () =>
      run<SubsidyFlowDto>(manager, submitSubsidyGate, second.feasibility),
    );
    expect(met).toMatchObject({ waited: true, refused: undefined });
    expect(met.other).toMatchObject({ sanctionedLoadKw: '7.00' });
  });
});

describe('papers sent again since they were read (AGENTS.md §5)', () => {
  /** A registration gate whose papers were sent and came back once. */
  async function returnedOnce() {
    const order = await makeOrder();
    const projectId = await drafted(order);
    await run(manager, assignProject, {
      entityId: E,
      projectId,
      ownerId: manager.id,
      assigneeIds: [engineer.id],
    });
    await fileSurvey(order);
    await run(engineer, updateSubsidyApplication, {
      entityId: E,
      projectId,
      ...APPLICATION,
      seen: await openedOn(projectId),
    });
    await run(engineer, completeSubsidySurvey, { entityId: E, projectId });
    const gateId = gateOf(await flowOf(manager, projectId), 'portal_registration');
    const gate = { entityId: E, gateId };
    const returned = () =>
      run(gm, rejectSubsidyGate, { ...gate, reason: 'The bill is of another meter' });
    await run(manager, submitSubsidyGate, gate);
    await returned();
    return {
      gate,
      returned,
      again: { by: manager, command: resubmitSubsidyGate, input: gate },
      /** Which sending the page shows. */
      page: async ({ tx }: { tx: Parameters<typeof readSubsidyFlow>[0] }) => {
        const flow = await readSubsidyFlow(tx, E, projectId);
        return { submittedAt: flow.gates.find((g) => g.id === gateId)?.submittedAt ?? null };
      },
      record: () =>
        asMigrator(
          (m) => m`
            select g.*, (select count(*)::int from subsidy_gate_events e where e.gate_id = g.id) as moves,
                   (select count(*)::int from outbox_events o
                     where o.aggregate_id = g.project_id::text) as events
              from subsidy_gates g where g.id = ${gateId}`,
        ),
    };
  }

  it.each([
    ['approved', approveSubsidyGate, {}, 'approved'],
    ['returned', rejectSubsidyGate, { reason: 'The roof plan is missing' }, 'rejected'],
  ] as const)(
    'are not %s unread: the answer is of the sending the page showed',
    async (_, command, answered, state) => {
      const { gate, returned, again, page, record } = await returnedOnce();
      const { told, answer } = await expectHeldToPage({
        reader: gm,
        page,
        first: again,
        second: async () => {
          await returned();
          return again;
        },
        press: (seen) => run<SubsidyFlowDto>(gm, command, { ...gate, ...answered, seen }),
        record,
      });
      expect(told).toMatchObject({
        changed: ['submittedAt'],
        by: { kind: 'person', name: 'subsidy project_manager' },
      });
      expect(answer.gates.find((g) => g.id === gate.gateId)?.state).toBe(state);
    },
  );

  it('are returned once, by whichever of two who read them presses first', async () => {
    const { gate, page, record } = await returnedOnce();
    await run(manager, resubmitSubsidyGate, gate);
    const seen = await asPrincipal(gm, page);
    const input = { ...gate, reason: 'The roof plan is missing', seen };
    const first = await heldCommand<SubsidyFlowDto>(gm, rejectSubsidyGate, input);
    const met = await meets(first, () => executeCommand(manager, {}, rejectSubsidyGate, input));
    expect(met).toMatchObject({
      waited: true,
      refused: 'subsidy_gate_transition_not_allowed',
    });
    // Asked again with what stands now, it is still the state that refuses: it came back already.
    const stood = await record();
    expect(await failure(manager, rejectSubsidyGate, input)).toMatchObject({
      reason: 'subsidy_gate_transition_not_allowed',
    });
    expect(await record()).toEqual(stood);
  });

  it('a return of an older sending tells who may not answer nothing of it', async () => {
    const { gate } = await returnedOnce();
    await run(manager, resubmitSubsidyGate, gate);
    const press = { ...gate, reason: 'The roof plan is missing', seen: { submittedAt: null } };
    for (const who of [engineer, otherManager, principalFor('project_manager', [OTHER])]) {
      const refused = await failure(who, rejectSubsidyGate, press);
      expect(refused.code).toMatch(/^(forbidden|not_found)$/);
      expect(refused.asRead).toBeUndefined();
    }
    expect(await failure(gm, rejectSubsidyGate, press)).toMatchObject({
      reason: 'changed_since_read',
    });
  });
});

describe('the load increase and cancellation', () => {
  it('a survey that finds the load too low goes through the load increase, then the portal', async () => {
    const order = await makeOrder();
    const projectId = await drafted(order);
    const ref = { entityId: E, projectId };
    await fileSurvey(order);
    await run(manager, updateSubsidyApplication, {
      ...ref,
      ...APPLICATION,
      loadEnhancementRequired: true,
    });
    expect(await failure(manager, completeSubsidySurvey, ref)).toMatchObject({
      code: 'conflict',
      reason: 'load_enhancement_required',
    });
    expect((await run<SubsidyFlowDto>(manager, enhanceSubsidyLoad, ref)).stage).toBe(
      'load_enhancement',
    );
    expect((await run<SubsidyFlowDto>(manager, sanctionSubsidyLoad, ref)).stage).toBe(
      'portal_registration',
    );
  });

  it('a manager cancels the flow with the reason, and the project with it; J1’s cancel refuses it', async () => {
    const order = await makeOrder();
    const projectId = await drafted(order);
    const ref = { entityId: E, projectId };
    expect(await failure(manager, cancelProject, { ...ref, reason: 'withdrew' })).toMatchObject({
      reason: 'project_subsidy_flow',
    });
    expect(await failure(engineer, cancelSubsidy, { ...ref, reason: 'withdrew' })).toMatchObject({
      code: 'forbidden',
    });
    const flow = await run<SubsidyFlowDto>(manager, cancelSubsidy, {
      ...ref,
      reason: 'The customer chose another installer',
    });
    expect(flow).toMatchObject({
      stage: 'cancelled',
      cancelReason: 'The customer chose another installer',
    });
    const project = await asPrincipal(manager, (context) => readProject(context.tx, E, projectId));
    expect(project).toMatchObject({
      state: 'cancelled',
      cancelReason: 'The customer chose another installer',
    });
    expect(await failure(manager, completeSubsidySurvey, ref)).toMatchObject({
      reason: 'project_surya_ghar_transition_not_allowed',
    });
    // The project's own change is recorded and announced, as J1's cancel does.
    expect(await eventsOf(projectId)).toContain('projects.project.cancelled');
    expect(await projectAudit(projectId)).toContainEqual({
      before: expect.objectContaining({ projectState: 'active' }) as unknown,
      after: expect.objectContaining({
        projectState: 'cancelled',
        cancelReason: 'The customer chose another installer',
      }) as unknown,
    });
  });
});

describe('every subsidy command is refused without its grant, and for another company', () => {
  it("refuses a role without the command's grant, and a request naming another company", async () => {
    const order = await makeOrder();
    const projectId = await drafted(order);
    const flow = await flowOf(manager, projectId);
    const ref = { entityId: E, projectId };
    const gate = { entityId: E, gateId: gateOf(flow, 'portal_registration') };
    const cases: [AnyCommand, unknown, Principal, Principal][] = [
      // [command, input, a role without its grant, a role holding it]
      [openSubsidy, ref, engineer, manager],
      [updateSubsidyApplication, { ...ref, ...APPLICATION }, accounts, manager],
      [enhanceSubsidyLoad, ref, accounts, manager],
      [completeSubsidySurvey, ref, accounts, manager],
      [sanctionSubsidyLoad, ref, accounts, manager],
      [approveSubsidyRegistration, ref, engineer, gm],
      [approveSubsidyFeasibility, ref, engineer, gm],
      [signSubsidyAgreement, ref, accounts, manager],
      [deliverSubsidyMaterial, ref, accounts, manager],
      [completeSubsidyInstallation, ref, accounts, manager],
      [signoffSubsidyQc, ref, engineer, manager],
      [installSubsidyNetMeter, ref, engineer, gm],
      [creditSubsidy, { ...ref, creditedOn: '2026-11-29' }, engineer, manager],
      [cancelSubsidy, { ...ref, reason: 'withdrew' }, engineer, manager],
      [submitSubsidyGate, gate, accounts, manager],
      [resubmitSubsidyGate, gate, accounts, manager],
      [approveSubsidyGate, gate, engineer, gm],
      [rejectSubsidyGate, { ...gate, reason: 'blurred bill' }, engineer, gm],
    ];
    for (const [command, input, without, holder] of cases) {
      expect({
        command: command.name,
        refused: await failure(without, command, input),
      }).toMatchObject({
        command: command.name,
        refused: { code: 'forbidden', stage: 'guard' },
      });
      // The same input naming another company, from a holder acting in this one.
      const elsewhere = { ...(input as object), entityId: OTHER };
      expect({
        command: command.name,
        refused: await failure(holder, command, elsewhere),
      }).toMatchObject({
        command: command.name,
        refused: { code: 'forbidden' },
      });
    }
    // A manager of another company finds none of company 2's flow.
    const other = { ...ref, entityId: OTHER };
    expect(await failure(otherManager, completeSubsidySurvey, other)).toMatchObject({
      reason: 'project_missing',
    });
    expect((await flowOf(manager, projectId)).stage).toBe('survey');
  });
});

describe('the Subsidy tab and the approvals waiting', () => {
  it('the tab reads the flow, the stages’ requirements and the people its gates name', async () => {
    const order = await makeOrder();
    const projectId = await drafted(order);
    const flow = await flowOf(manager, projectId);
    await fileSurvey(order);
    await run(manager, completeSubsidySurvey, { entityId: E, projectId });
    await run(manager, submitSubsidyGate, {
      entityId: E,
      gateId: gateOf(flow, 'portal_registration'),
    });
    const view = await asPrincipal(gm, (context) =>
      getSubsidyFlow(context, { entityId: E, projectId }),
    );
    expect(view.flow?.stage).toBe('portal_registration');
    expect(view.requirements).toContainEqual({
      stepKey: 'feasibility',
      requirementKey: 'sanctioned_load_letter',
    });
    expect(view.people).toContainEqual({ id: manager.id, name: 'subsidy project_manager' });
    // A standard project has no subsidy tab; another company is refused.
    const standard = await drafted(await makeOrder({ scheme: 'none' }));
    await expect(
      asPrincipal(gm, (context) => getSubsidyFlow(context, { entityId: E, projectId: standard })),
    ).rejects.toMatchObject({ details: { reason: 'subsidy_flow_standard' } });
    await expect(
      asPrincipal(gm, (context) => getSubsidyFlow(context, { entityId: OTHER, projectId })),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('a project drafted before the flow existed reads as not opened', async () => {
    const projectId = await drafted(await makeOrder());
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`delete from subsidy_gates where project_id = ${projectId}`;
        await tx`delete from subsidy_applications where project_id = ${projectId}`;
      }),
    );
    const view = await asPrincipal(manager, (context) =>
      getSubsidyFlow(context, { entityId: E, projectId }),
    );
    expect(view.flow).toBeNull();
  });
});

describe('visits to a PM Surya Ghar project, which has stages in place of steps', () => {
  // A day far ahead, in IST; each test books its own engineer, so no visit meets another's.
  const DAY = '2097-05-13';
  const at = (time: string) => new Date(`${DAY}T${time}:00+05:30`).toISOString();
  const visit = (
    projectId: string,
    engineerId: string,
    subsidyStage: string | null,
    from = '10:00',
    to = '12:00',
  ) => ({
    entityId: E,
    projectId,
    subsidyStage,
    engineerId,
    startsAt: at(from),
    endsAt: at(to),
  });
  const newEngineer = async (): Promise<Principal> => {
    const user = await createTestUser([{ entityId: E, roleKey: 'field_engineer' }], {
      name: 'subsidy visit engineer',
    });
    return principalFor('field_engineer', [E], { id: user.id });
  };
  /**
   * The project's rows of the queue, which shows a company's 100 longest unchanged: the project's
   * stage changed long ago first, so that it comes before every project other suites left waiting.
   */
  const waiting = async (projectId: string) => {
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update subsidy_applications set state_changed_at = '2000-01-01'
                  where project_id = ${projectId}`;
      }),
    );
    const queue = await asPrincipal(manager, (context) => scheduleQueue(context, { entityId: E }));
    return queue.items.filter((i) => i.projectId === projectId);
  };
  /** Puts a flow at a stage, as the migrator: the flow's own moves are tested above. */
  const stageAt = (projectId: string, stage: string) =>
    asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update subsidy_applications set state = ${stage}, state_changed_at = now()
                  where project_id = ${projectId}`;
      }),
    );

  it('waits for its survey visit, is booked with the customer told, shows on the board and leaves the queue', async () => {
    const projectId = await drafted(await makeOrder());
    const surveyor = await newEngineer();
    expect(await waiting(projectId)).toMatchObject([
      { milestoneId: null, subsidyStage: 'survey', stepKey: 'survey', stepTitle: null },
    ]);

    const booked = await run<ScheduleSlotDto>(
      manager,
      bookVisit,
      visit(projectId, surveyor.id, 'survey'),
    );
    expect(booked).toMatchObject({
      state: 'confirmed',
      milestoneId: null,
      subsidyStage: 'survey',
      engineerId: surveyor.id,
    });
    expect(await eventsOf(booked.id)).toEqual(['projects.visit.booked']);
    expect(await waiting(projectId)).toEqual([]);

    const board = await asPrincipal(manager, (context) =>
      scheduleBoard(context, { entityId: E, firstDay: DAY, days: 1 }),
    );
    expect(board.slots.filter((s) => s.projectId === projectId)).toMatchObject([
      { id: booked.id, milestoneId: null, subsidyStage: 'survey', stepKey: 'survey' },
    ]);
    // The engineer on it is put on the project, as for any visit.
    expect(await flowOf(surveyor, projectId)).toMatchObject({ stage: 'survey' });
    // The audit row of the proposal says which stage it is for.
    const audits = await asMigrator(
      (m) => m<{ after: Record<string, unknown> }[]>`
        select after_json as after from audit_logs
         where aggregate_type = 'schedule_slot' and aggregate_id = ${booked.id}
           and command = 'projects.slot.propose'`,
    );
    expect(audits).toMatchObject([{ after: { projectId, subsidyStage: 'survey' } }]);
  });

  it('its booking reaches the workers any visit does: the same event, the engineer told, the customer reminded', async () => {
    const projectId = await drafted(await makeOrder());
    const surveyor = await newEngineer();
    // Tomorrow at 10:00 in India, the day the reminder run reads.
    const tomorrow = new Date(Date.now() + 5.5 * 3_600_000 + 86_400_000).toISOString().slice(0, 10);
    const startsAt = new Date(`${tomorrow}T10:00:00+05:30`).toISOString();
    const booked = await run<ScheduleSlotDto>(manager, bookVisit, {
      ...visit(projectId, surveyor.id, 'survey'),
      startsAt,
      endsAt: new Date(`${tomorrow}T11:00:00+05:30`).toISOString(),
    });
    const events = await asOutboxPublisher(
      (p) => p<{ type: string; payload: unknown }[]>`
        select type, payload_json as payload from outbox_events where aggregate_id = ${booked.id}`,
    );
    expect(events).toEqual([
      { type: 'projects.visit.booked', payload: { v: 1, projectId, startsAt } },
    ]);
    const { told, reminded } = await asPrincipal(workers(), async ({ tx }) => ({
      told: (await tx.execute(
        sql`select user_id::text as id, state from app.notice_visit_people(${E}::smallint, ${booked.id}::uuid)`,
      )) as unknown as { id: string; state: string }[],
      reminded: (await tx.execute(
        sql`select slot_id::text as id from app.visit_reminders_due(${E}::smallint, null, null, 200)`,
      )) as unknown as { id: string }[],
    }));
    expect(told.map((x) => ({ ...x }))).toEqual([{ id: surveyor.id, state: 'confirmed' }]);
    expect(reminded.map((r) => r.id)).toContain(booked.id);
  });

  it('never books a person twice: a clash with their visit to another project needs a reason', async () => {
    const first = await drafted(await makeOrder());
    const second = await drafted(await makeOrder());
    const busy = await newEngineer();
    await run(manager, bookVisit, visit(first, busy.id, 'survey'));
    expect(
      await failure(manager, bookVisit, visit(second, busy.id, 'survey', '11:00', '13:00')),
    ).toMatchObject({ code: 'conflict', reason: 'schedule_conflict' });
  });

  it('the installation, the quality check and the net meter wait in turn; a paper stage waits for no visit', async () => {
    const projectId = await drafted(await makeOrder());
    for (const [stage, waits] of [
      ['load_enhancement', false],
      ['portal_registration', false],
      ['feasibility', false],
      ['agreement', false],
      ['material', false],
      ['installation', true],
      ['qc', true],
      ['net_metering', true],
      ['dbt_tracking', false],
    ] as const) {
      await stageAt(projectId, stage);
      expect({ stage, waiting: (await waiting(projectId)).map((w) => w.subsidyStage) }).toEqual({
        stage,
        waiting: waits ? [stage] : [],
      });
    }
  });

  it('a visit is proposed, moved, confirmed, done and cancelled as any other, by the right people', async () => {
    const projectId = await drafted(await makeOrder());
    const fitter = await newEngineer();
    const proposed = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(projectId, fitter.id, 'installation'),
    );
    expect(proposed).toMatchObject({ state: 'proposed', subsidyStage: 'installation' });
    const slot = { entityId: E, slotId: proposed.id };
    await run(manager, moveSlot, {
      ...slot,
      engineerId: fitter.id,
      startsAt: at('14:00'),
      endsAt: at('16:00'),
    });
    await run(manager, confirmSlot, slot);
    // It has started: only the engineer on it, never a stranger, records it done.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update schedule_slots set starts_at = now() - interval '1 hour', ends_at = now()
                  where id = ${proposed.id}`;
      }),
    );
    expect(await failure(strangerEngineer, doneSlot, slot)).toMatchObject({ code: 'not_found' });
    expect(await run<ScheduleSlotDto>(fitter, doneSlot, slot)).toMatchObject({
      state: 'done',
      subsidyStage: 'installation',
      doneBy: fitter.id,
    });
    // Done, it moved no stage: the flow's own commands do.
    expect((await flowOf(manager, projectId)).stage).toBe('survey');

    const off = await run<ScheduleSlotDto>(manager, bookVisit, visit(projectId, fitter.id, 'qc'));
    await run(manager, cancelSlot, { entityId: E, slotId: off.id, reason: 'subsidy suite' });
    expect(await eventsOf(off.id)).toEqual(['projects.visit.booked', 'projects.visit.cancelled']);
  });

  it('refuses a stage already passed, a flow ended or on a standard project, no stage, and both', async () => {
    const projectId = await drafted(await makeOrder());
    const standard = await drafted(await makeOrder({ scheme: 'none' }));
    const surveyor = await newEngineer();
    const survey = await run<ScheduleSlotDto>(
      manager,
      proposeSlot,
      visit(projectId, surveyor.id, 'survey'),
    );
    await stageAt(projectId, 'portal_registration');
    for (const refused of [
      await failure(
        manager,
        proposeSlot,
        visit(projectId, surveyor.id, 'survey', '15:00', '16:00'),
      ),
      // Proposed while the survey was open, confirmed after it was finished.
      await failure(manager, confirmSlot, { entityId: E, slotId: survey.id }),
    ]) {
      expect(refused).toMatchObject({ code: 'conflict', reason: 'slot_step_closed' });
    }
    expect(
      await failure(manager, proposeSlot, visit(standard, surveyor.id, 'survey')),
    ).toMatchObject({ code: 'not_found', reason: 'milestone_missing' });
    expect(await failure(manager, proposeSlot, visit(projectId, surveyor.id, null))).toMatchObject({
      code: 'validation_failed',
    });
    expect(
      await failure(manager, proposeSlot, {
        ...visit(projectId, surveyor.id, 'qc'),
        milestoneId: projectId,
      }),
    ).toMatchObject({ code: 'validation_failed' });
    expect(
      await failure(manager, proposeSlot, visit(projectId, surveyor.id, 'feasibility')),
    ).toMatchObject({ code: 'validation_failed' });

    await run(manager, cancelSubsidy, { entityId: E, projectId, reason: 'subsidy suite' });
    expect(await waiting(projectId)).toEqual([]);
    expect(await failure(manager, proposeSlot, visit(projectId, surveyor.id, 'qc'))).toMatchObject({
      code: 'conflict',
      reason: 'slot_project_not_active',
    });
  });

  it('its page books a visit for its stage, a second one too, or for the next stage with work at the site', async () => {
    const projectId = await drafted(await makeOrder());
    const surveyor = await newEngineer();
    const page = () =>
      asPrincipal(manager, (context) => projectVisits(context, { entityId: E, projectId }));
    const survey = {
      milestoneId: null,
      subsidyStage: 'survey',
      stepKey: 'survey',
      stepTitle: null,
    } as const;
    expect(await page()).toMatchObject({ next: survey, open: [], lastDone: null });

    const booked = await run<ScheduleSlotDto>(
      manager,
      bookVisit,
      visit(projectId, surveyor.id, 'survey'),
    );
    // The queue holds it no longer; its page says who comes, and still books the same stage.
    expect(await waiting(projectId)).toEqual([]);
    const one = await page();
    expect(one.next).toEqual(survey);
    expect(one.open).toEqual([
      {
        id: booked.id,
        subsidyStage: 'survey',
        stepKey: 'survey',
        stepTitle: null,
        who: 'subsidy visit engineer',
        startsAt: at('10:00'),
        endsAt: at('12:00'),
        state: 'confirmed',
      },
    ]);
    const { next } = one;
    const second = await run<ScheduleSlotDto>(manager, proposeSlot, {
      ...visit(projectId, surveyor.id, next?.subsidyStage ?? null, '14:00', '15:00'),
      milestoneId: next?.milestoneId ?? null,
    });
    expect((await page()).open.map((v) => [v.id, v.state])).toEqual([
      [booked.id, 'confirmed'],
      [second.id, 'proposed'],
    ]);

    for (const [stage, books] of [
      ['feasibility', 'installation'],
      ['qc', 'qc'],
      ['net_metering', 'net_metering'],
      ['dbt_tracking', undefined],
    ] as const) {
      await stageAt(projectId, stage);
      expect({ stage, books: (await page()).next?.subsidyStage }).toEqual({ stage, books });
    }
    // The cancelled project takes no new visit, and its end cancelled the two on the schedule.
    await run(manager, cancelSubsidy, { entityId: E, projectId, reason: 'subsidy suite' });
    const ended = await page();
    expect(ended.next).toBeNull();
    expect(ended.open).toEqual([]);
  });

  it('is refused to an engineer and for a request of another company, whose queue never shows it', async () => {
    const projectId = await drafted(await makeOrder());
    const input = visit(projectId, engineer.id, 'survey');
    expect(await failure(engineer, bookVisit, input)).toMatchObject({ code: 'forbidden' });
    expect(await failure(otherManager, bookVisit, input)).toMatchObject({ code: 'forbidden' });
    expect(await failure(otherManager, bookVisit, { ...input, entityId: OTHER })).toMatchObject({
      code: 'not_found',
      reason: 'milestone_missing',
    });
    const theirs = await asPrincipal(otherManager, (context) =>
      scheduleQueue(context, { entityId: OTHER }),
    );
    expect(theirs.items.map((i) => i.projectId)).not.toContain(projectId);
  });
});
