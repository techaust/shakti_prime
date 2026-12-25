import { readFileSync } from 'node:fs';
import {
  AsReadChange,
  newId,
  PROJECT_ORDER_CANCELLED_REASON,
  STAFF_ROLE_KEYS,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type CancelForOrderDto,
  type DraftProjectDto,
  type Principal,
  type ProjectDto,
  type ProjectTemplateDto,
} from '@shakti/contracts';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  asPrincipalOn,
  closeDb,
  createTestTeam,
  createTestUser,
  inLetters,
  PIPELINE_SEED,
  principalFor,
  stageId,
  tierId,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { failureOf, runCommand } from '../../src/command/run-command';
import { notifyEvent } from '../../src/commands/notifications/notify';
import { assignProject } from '../../src/commands/projects/assign-project';
import { cancelForOrder } from '../../src/commands/projects/cancel-for-order';
import { createProject, draftProject } from '../../src/commands/projects/create-project';
import {
  cancelProject,
  completeMilestone,
  completeProject,
  holdProject,
  resumeProject,
} from '../../src/commands/projects/move-project';
import { publishProjectTemplate } from '../../src/commands/projects/publish-template';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import {
  accountProjects,
  getProject,
  listProjectPeople,
  listProjectTemplates,
  orderProject,
  ownProjectIds,
} from '../../src/queries/projects/list-projects';
import { listProjectBoardPeople, readProjectBoard } from '../../src/queries/projects/project-board';
import { readProject } from '../../src/queries/projects/project-dto';
import { listProjectStaff } from '../../src/queries/projects/project-staff';
import { readOrderCancelEnds } from '../../src/queries/sales/order-cancel-ends';
import { WORKSHOP_DEFAULTS } from '../../src/workshop-defaults';
import { asShown } from '../as-shown';
import { openedVersion } from '../fixtures/opened';
import { expectHeldToPage } from '../held-to-page';

// J1 projects (docs/03-roadmap-appendix/phase4.md §6.1): drafting from a confirmed order per
// segment and once per order, a project made by hand, the standard flow's moves, the people on a
// project and versioned checklists. Projects are made in company 2; company 1 is the wrong one.
// The orders, customers and leads are written with the migrator connection, with synthetic values.
const E = 2;
const OTHER = 1;
const P = '01990000-0000-7000-8000-000000b8';
const fixed = (n: number) => `${P}${n.toString(16).padStart(4, '0')}`;
const PRICE_LIST = fixed(0x0001);
let serial = 0x0100;
const nextId = () => fixed((serial += 1));

let teamId: string;
let manager: Principal;
let otherManager: Principal;
let engineer: Principal;
let strangerEngineer: Principal;
let executive: Principal;
let gm: Principal;
const workers = (entityIds: number[] = [E]): Principal => ({
  ...principalFor('system:workers', entityIds),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
});

/** The people of a project nobody was named on, as its page shows them. */
/** The list of people a manager may name holds the company's first 300 by name: this comes first. */
const ENGINEER_NAME = '00 projects field_engineer';

/** Removes this file's projects, checklists of company 2, orders, quotes, leads and customers. */
async function removeRows(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      // The scheduling board and the slot finder read a company's first 200 engineers, so this file's
      // leave the company, and are never removed themselves: the audit trail names them.
      await tx`delete from user_entity_roles where entity_id = ${E} and user_id in
                 (select id from users
                   where name in (${ENGINEER_NAME}, 'projects field_engineer'))`;
      const orders = tx`select id from sales_orders where price_list_id = ${PRICE_LIST}`;
      const projects = tx`select id from projects where sales_order_id in (${orders})`;
      await tx`delete from project_assignments where project_id in (${projects})`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from projects where sales_order_id in (${orders})`;
      // Checklists are never removed by a request; this file starts company 2 with none.
      await tx`delete from project_flow_templates where entity_id = ${E}
                 and id not in (select template_version_id from projects where template_version_id is not null)`;
      await tx`delete from sales_orders where price_list_id = ${PRICE_LIST}`;
      await tx`delete from quotes where price_list_id = ${PRICE_LIST}`;
      await tx`delete from opportunities where id::text like ${`${P}%`}`;
      await tx`delete from customer_sites where id::text like ${`${P}%`}`;
      // J3: the papers filed for the standard flow's customers (fileRequiredDocuments).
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
  teamId = await createTestTeam(E, 'projects suite team');
  const person = async (
    role: 'project_manager' | 'field_engineer' | 'executive' | 'general_manager',
    entityId = E,
  ) => {
    const name = role === 'field_engineer' ? ENGINEER_NAME : `projects ${role}`;
    const user = await createTestUser([{ entityId, roleKey: role }], { name });
    return principalFor(role, [entityId], { id: user.id });
  };
  manager = await person('project_manager');
  otherManager = await person('project_manager', OTHER);
  engineer = await person('field_engineer');
  strangerEngineer = await person('field_engineer');
  executive = await person('executive');
  gm = await person('general_manager');
  await asMigrator(
    (m) => m`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
      values (${PRICE_LIST}, ${tierId('dealer')}, ${E}, 9200, '2090-01-01', now())`,
  );
});

afterAll(async () => {
  await removeRows();
  await closeDb();
});

interface OrderOptions {
  /** The lead's pipeline segment; null for a dealer's order, which has no lead or quote. */
  segment: 'farmer_pumps' | 'residential_rooftop' | 'commercial_epc' | 'dealer_wholesale' | null;
  site?: boolean;
  scheme?: 'none' | 'pm_surya_ghar' | 'pm_kusum';
  state?: 'draft' | 'confirmed' | 'cancelled';
  entityId?: number;
}

/** A customer's order of company `entityId`, written as the migrator, with its lead and quote. */
async function makeOrder(options: OrderOptions): Promise<string> {
  const entityId = options.entityId ?? E;
  const account = nextId();
  const site = options.site === false ? null : nextId();
  const order = nextId();
  const state = options.state ?? 'confirmed';
  const owner = manager.id;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'farm', 'projects suite customer', ${owner})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${nextId()}, ${account}, ${entityId}, ${owner}, ${teamId}, ${owner})`;
      if (site !== null) {
        await tx`insert into customer_sites (id, account_id, type, village, created_by)
          values (${site}, ${account}, 'borewell', 'projects suite village', ${owner})`;
      }
      let quote: string | null = null;
      let lead: string | null = null;
      if (options.segment !== null) {
        const index = PIPELINE_SEED.findIndex((p) => p.segment === options.segment);
        const pipeline = PIPELINE_SEED[index];
        if (!pipeline) throw new Error('no pipeline');
        lead = nextId();
        quote = nextId();
        await tx`insert into opportunities (id, entity_id, account_id, site_id, pipeline_id, stage_id, owner_id, team_id, created_by)
          values (${lead}, ${entityId}, ${account}, ${site}, ${pipeline.id}, ${stageId(index + 1, 1)}, ${owner}, ${teamId}, ${owner})`;
        await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, site_id, tier_id,
                   price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, subtotal, cgst,
                   sgst, igst, tax_total, round_off, grand_total, created_by)
          values (${quote}, ${entityId}, ${`PS/Q/2098-99/${inLetters(quote.slice(-8))}`}, '2098-99', ${lead}, ${account},
                  ${site}, ${tierId('dealer')}, ${PRICE_LIST}, ${options.scheme ?? 'none'}, '08', 'intra',
                  now() + interval '15 days', 0, 0, 0, 0, 0, 0, 0, ${owner})`;
      }
      const confirmed = state === 'confirmed';
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, account_type,
                 site_id, tier_id, price_list_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst,
                 igst, tax_total, round_off, grand_total, confirmed_at, confirmed_by, cancel_reason, created_by)
        values (${order}, ${entityId}, ${`PS/SO/2098-99/${inLetters(order.slice(-8))}`}, '2098-99', ${quote}, ${lead},
                ${account}, 'farm', ${site}, ${tierId('dealer')}, ${PRICE_LIST}, '08', 'intra', ${state},
                0, 0, 0, 0, 0, 0, 0, ${confirmed ? new Date() : null}, ${confirmed ? owner : null},
                ${state === 'cancelled' ? 'projects suite' : null}, ${owner})`;
    }),
  );
  return order;
}

function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asShown(principal, command, input).then((sent) =>
    asPrincipal(principal, (context) => runCommand(command, { context, audit, outbox }, sent)),
  ) as Promise<T>;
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

const draft = (orderId: string, who: Principal = workers()) =>
  run<DraftProjectDto>(who, draftProject, { entityId: E, orderId });

async function projectsOf(orderId: string): Promise<{ id: string; state: string }[]> {
  return asMigrator(
    (m) =>
      m<{ id: string; state: string }[]>`
      select id::text as id, state from projects where sales_order_id = ${orderId} order by created_at`,
  );
}

const read = (who: Principal, projectId: string) =>
  asPrincipal(who, (context) => readProject(context.tx, E, projectId));

async function eventsOf(aggregateId: string): Promise<string[]> {
  const rows = await asOutboxPublisher(
    (p) => p<{ type: string }[]>`
      select type from outbox_events where aggregate_id = ${aggregateId} order by sequence`,
  );
  return rows.map((r) => r.type);
}

/**
 * J3: files each mandatory paper of the standard flow's steps in company E for the order's
 * customer, as the migrator, so the guard `documents_missing` lets every step be done.
 */
async function fileRequiredDocuments(orderId: string): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const [order] = await tx<{ account: string; owner: string }[]>`
        select account_id::text as account, created_by::text as owner
          from sales_orders where id = ${orderId}`;
      if (!order) throw new Error('no order');
      const required = await tx<{ key: string; kind: string }[]>`
        select distinct requirement_key as key, accepted_kinds[1] as kind
          from document_requirements
         where entity_id = ${E} and flow = 'standard' and active and mandatory`;
      for (const r of required) {
        const file = nextId();
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                    sha256, status, account_id, created_by)
          values (${file}, ${E}, 'customer_document', 'projects', ${`projects/${file}`},
                  'projects suite paper', 'image/png', 1, ${'f'.repeat(64)}, 'ready',
                  ${order.account}, ${order.owner})`;
        await tx`insert into documents (id, entity_id, account_id, requirement_key, kind, file_id,
                                        sensitive, filed_by_kind, filed_by)
          values (${nextId()}, ${E}, ${order.account}, ${r.key}, ${r.kind}, ${file},
                  ${r.kind === 'identity_proof' || r.kind === 'bank_proof'}, 'person', ${order.owner})`;
      }
    }),
  );
}

async function draftedId(orderId: string): Promise<string> {
  const result = await draft(orderId);
  if (result.outcome !== 'drafted') throw new Error(`not drafted: ${result.because}`);
  return result.projectId;
}

describe('projects.project.draft: the platform drafts a project from a confirmed order', () => {
  it('drafts each install segment with a site, copying the default steps when no checklist is published', async () => {
    for (const segment of ['farmer_pumps', 'commercial_epc'] as const) {
      const order = await makeOrder({ segment });
      const projectId = await draftedId(order);
      const project = await read(manager, projectId);
      expect(project).toMatchObject({
        salesOrderId: order,
        segment,
        scheme: 'none',
        flow: 'standard',
        state: 'active',
        ownerId: null,
        templateVersionId: null,
      });
      expect(project.projectNo).toMatch(/\/PRJ\/\d{4}-\d{2}\/\d{4}$/);
      expect(project.milestones.map((m) => [m.position, m.key, m.title, m.state])).toEqual(
        WORKSHOP_DEFAULTS.projects.standardSteps.map((key, i) => [i + 1, key, null, 'open']),
      );
      expect(await eventsOf(projectId)).toEqual(['projects.project.drafted']);
    }
  });

  it('drafts nothing for a dealer, an order without a site, an unconfirmed or a cancelled order', async () => {
    const cases = [
      [{ segment: 'dealer_wholesale' }, 'not_install_segment'],
      [{ segment: null }, 'not_install_segment'],
      [{ segment: 'farmer_pumps', site: false }, 'no_site'],
      [{ segment: 'farmer_pumps', state: 'draft' }, 'order_not_confirmed'],
      [{ segment: 'farmer_pumps', state: 'cancelled' }, 'order_not_confirmed'],
    ] as const;
    for (const [options, because] of cases) {
      const order = await makeOrder(options);
      expect({ options, result: await draft(order) }).toEqual({
        options,
        result: { outcome: 'skipped', because },
      });
      expect(await projectsOf(order)).toEqual([]);
    }
  });

  it('drafts once per order: a replay, a delivery beside it, or one after the project was cancelled drafts nothing', async () => {
    const order = await makeOrder({ segment: 'farmer_pumps' });
    const [first, second] = await Promise.all([draft(order), draft(order)]);
    expect([first.outcome, second.outcome].sort()).toEqual(['drafted', 'skipped']);
    expect(await draft(order)).toEqual({ outcome: 'skipped', because: 'already_drafted' });
    const [project] = await projectsOf(order);
    if (!project) throw new Error('no project');
    await run(manager, cancelProject, {
      entityId: E,
      projectId: project.id,
      reason: 'customer withdrew',
    });
    expect(await draft(order)).toEqual({ outcome: 'skipped', because: 'already_drafted' });
    expect((await projectsOf(order)).map((p) => p.state)).toEqual(['cancelled']);
    expect(await eventsOf(project.id)).toEqual([
      'projects.project.drafted',
      'projects.project.cancelled',
    ]);
  });

  it('records the Surya Ghar flow for a PM Surya Ghar sale, with its steps left to the subsidy flow', async () => {
    const order = await makeOrder({ segment: 'residential_rooftop', scheme: 'pm_surya_ghar' });
    const project = await read(manager, await draftedId(order));
    expect(project).toMatchObject({ scheme: 'pm_surya_ghar', flow: 'surya_ghar', milestones: [] });
    expect(
      await failure(manager, completeProject, { entityId: E, projectId: project.id }),
    ).toMatchObject({ code: 'conflict', reason: 'project_subsidy_flow' });
  });

  it('is refused to every person and agent, and to the platform acting in another company', async () => {
    const order = await makeOrder({ segment: 'farmer_pumps' });
    for (const who of [manager, executive, principalFor('agent:orchestrator', [E])]) {
      expect(await failure(who, draftProject, { entityId: E, orderId: order })).toMatchObject({
        code: 'forbidden',
      });
    }
    expect(
      await failure(workers([OTHER]), draftProject, { entityId: E, orderId: order }),
    ).toMatchObject({ code: 'forbidden' });
    expect(await projectsOf(order)).toEqual([]);
  });
});

describe('projects.template.publish: versioned checklists per company and segment', () => {
  const steps = (keys: string[]) =>
    keys.map((key) => ({ key, title: `Step ${key}`, requires: [] }));

  it('a new project copies the newest version, and a running project keeps the one it copied', async () => {
    const v1 = await run<ProjectTemplateDto>(executive, publishProjectTemplate, {
      entityId: E,
      segment: 'residential_rooftop',
      openedVersion: await openedVersion({ entityId: E, segment: 'residential_rooftop' }),
      steps: steps(['survey', 'install']),
    });
    const before = await read(
      manager,
      await draftedId(await makeOrder({ segment: 'residential_rooftop' })),
    );
    expect(before.templateVersionId).toBe(v1.id);
    expect(before.milestones.map((m) => [m.key, m.title])).toEqual([
      ['survey', 'Step survey'],
      ['install', 'Step install'],
    ]);
    const v2 = await run<ProjectTemplateDto>(executive, publishProjectTemplate, {
      entityId: E,
      segment: 'residential_rooftop',
      openedVersion: await openedVersion({ entityId: E, segment: 'residential_rooftop' }),
      steps: steps(['survey', 'net_meter', 'install']),
    });
    expect(v2.version).toBe(v1.version + 1);
    const after = await read(
      manager,
      await draftedId(await makeOrder({ segment: 'residential_rooftop' })),
    );
    expect(after.templateVersionId).toBe(v2.id);
    expect(after.milestones.map((m) => m.key)).toEqual(['survey', 'net_meter', 'install']);
    // The project drafted before keeps its two steps.
    expect((await read(manager, before.id)).milestones.map((m) => m.key)).toEqual([
      'survey',
      'install',
    ]);
  });

  it('is for the Executive alone, in the companies of the request', async () => {
    const input = {
      entityId: E,
      segment: 'farmer_pumps',
      openedVersion: 0,
      steps: steps(['survey']),
    };
    for (const who of [gm, manager]) {
      expect(await failure(who, publishProjectTemplate, input)).toMatchObject({
        code: 'forbidden',
      });
    }
    const elsewhere = principalFor('executive', [OTHER], { id: executive.id });
    expect(await failure(elsewhere, publishProjectTemplate, input)).toMatchObject({
      code: 'forbidden',
    });
    expect(
      await failure(executive, publishProjectTemplate, {
        ...input,
        steps: [...steps(['survey']), ...steps(['survey'])],
      }),
    ).toMatchObject({ code: 'validation_failed' });
  });
});

describe('projects.project.create: a Project Manager makes a project by hand', () => {
  it("makes one for a dealer's confirmed order with the segment named, owned by its maker", async () => {
    const order = await makeOrder({ segment: null, site: false });
    expect(await failure(manager, createProject, { entityId: E, orderId: order })).toMatchObject({
      code: 'validation_failed',
      reason: 'project_segment_missing',
    });
    const project = await run<ProjectDto>(manager, createProject, {
      entityId: E,
      orderId: order,
      segment: 'commercial_epc',
    });
    expect(project).toMatchObject({ segment: 'commercial_epc', ownerId: manager.id, siteId: null });
    expect(
      await failure(manager, createProject, {
        entityId: E,
        orderId: order,
        segment: 'farmer_pumps',
      }),
    ).toMatchObject({ code: 'conflict', reason: 'project_exists' });
  });

  it("honours the business line the manager chooses over the lead's, and takes the lead's without one", async () => {
    const chosen = await run<ProjectDto>(manager, createProject, {
      entityId: E,
      orderId: await makeOrder({ segment: 'farmer_pumps' }),
      segment: 'commercial_epc',
    });
    expect(chosen.segment).toBe('commercial_epc');
    const fromLead = await run<ProjectDto>(manager, createProject, {
      entityId: E,
      orderId: await makeOrder({ segment: 'farmer_pumps' }),
    });
    expect(fromLead.segment).toBe('farmer_pumps');
  });

  it('refuses an unconfirmed order, and allows a new project once the last was cancelled', async () => {
    const unconfirmed = await makeOrder({ segment: 'farmer_pumps', state: 'draft' });
    expect(
      await failure(manager, createProject, { entityId: E, orderId: unconfirmed }),
    ).toMatchObject({ code: 'validation_failed', reason: 'project_order_not_confirmed' });
    const order = await makeOrder({ segment: 'farmer_pumps' });
    const first = await draftedId(order);
    await run(manager, cancelProject, { entityId: E, projectId: first, reason: 'wrong site' });
    const second = await run<ProjectDto>(manager, createProject, { entityId: E, orderId: order });
    expect(second.id).not.toBe(first);
  });

  it('is refused to a Field Engineer, an agent and a manager of another company', async () => {
    const order = await makeOrder({ segment: 'farmer_pumps' });
    for (const who of [engineer, principalFor('agent:orchestrator', [E])]) {
      expect(await failure(who, createProject, { entityId: E, orderId: order })).toMatchObject({
        code: 'forbidden',
      });
    }
    expect(
      await failure(otherManager, createProject, { entityId: E, orderId: order }),
    ).toMatchObject({ code: 'forbidden' });
    expect(await projectsOf(order)).toEqual([]);
  });
});

describe('the standard flow: steps in order, hold and resume, complete and cancel', () => {
  let projectId: string;

  beforeAll(async () => {
    const order = await makeOrder({ segment: 'farmer_pumps' });
    projectId = await draftedId(order);
    await fileRequiredDocuments(order);
  });

  const ref = () => ({ entityId: E, projectId });

  it('people are named by a manager of the company, and an engineer then reads only that project', async () => {
    expect(
      await failure(engineer, assignProject, {
        ...ref(),
        ownerId: null,
        assigneeIds: [engineer.id],
      }),
    ).toMatchObject({ code: 'forbidden' });
    expect(
      await failure(manager, assignProject, {
        ...ref(),
        ownerId: manager.id,
        assigneeIds: [otherManager.id],
      }),
    ).toMatchObject({ code: 'validation_failed', reason: 'project_person_outside' });
    const assigned = await run<ProjectDto>(manager, assignProject, {
      ...ref(),
      ownerId: manager.id,
      assigneeIds: [engineer.id],
    });
    expect(assigned).toMatchObject({ ownerId: manager.id, assigneeIds: [engineer.id] });
    expect((await read(engineer, projectId)).id).toBe(projectId);
    await expect(read(strangerEngineer, projectId)).rejects.toMatchObject({ code: 'not_found' });
  });

  /** What the page of the people opens with. */
  const peoplePage = (id: string) => async (ctx: Parameters<typeof listProjectStaff>[0]) =>
    (await listProjectStaff(ctx, { entityId: E, projectId: id })).now;

  it('people another manager changed meanwhile are never put back: who, and whom, is said', async () => {
    const mine = { ownerId: manager.id, assigneeIds: [engineer.id] };
    const theirs = { ownerId: null, assigneeIds: [strangerEngineer.id] };
    const change = async (input: object) => ({
      by: gm,
      command: assignProject,
      input: await asShown(gm, assignProject, { ...ref(), ...input }),
    });
    const { seen, told, answer } = await expectHeldToPage({
      reader: manager,
      page: peoplePage(projectId),
      first: await change(theirs),
      second: () => change({ ownerId: manager.id, assigneeIds: [] }),
      press: (shown) => run<ProjectDto>(manager, assignProject, { ...ref(), ...mine, seen: shown }),
      record: () =>
        asMigrator(async (m) => ({
          project: await m`select * from projects where id = ${projectId}`,
          on: await m`select * from project_assignments where project_id = ${projectId} order by id`,
          events:
            await m`select id from outbox_events where aggregate_id = ${projectId} order by id`,
        })),
    });
    const stranger = { id: strangerEngineer.id, name: ENGINEER_NAME };
    expect(seen).toEqual({
      owner: { id: manager.id, name: 'projects project_manager' },
      people: [{ id: engineer.id, name: ENGINEER_NAME }],
    });
    expect(told).toMatchObject({
      changed: ['owner', 'people'],
      by: { kind: 'person', name: 'projects general_manager' },
      now: { owner: null, people: [stranger] },
    });
    expect(answer).toMatchObject(mine);
    // The trail keeps whom the page showed by their ids alone.
    const kept = await asMigrator(
      (m) => m`select input_json -> 'seen' as seen from audit_logs
                where command = 'projects.project.assign' and aggregate_id = ${projectId}
                  and input_json ? 'seen'`,
    );
    expect(kept.length).toBeGreaterThan(0);
    expect(JSON.stringify(kept)).toContain(engineer.id);
    expect(JSON.stringify(kept)).not.toContain(ENGINEER_NAME);
  });

  it('names nobody the company has nothing to do with: whoever changed it, and whom', async () => {
    const id = await draftedId(await makeOrder({ segment: 'farmer_pumps' }));
    const here = { entityId: E, projectId: id };
    const left = await createTestUser([{ entityId: E, roleKey: 'project_manager' }], {
      name: 'projects who left',
    });
    const moved = await createTestUser([{ entityId: E, roleKey: 'general_manager' }], {
      name: 'projects who moved',
    });
    const off = await createTestUser([{ entityId: E, roleKey: 'project_manager' }], {
      name: 'projects turned off',
    });
    /** Each puts themselves on the project, the one before off, and is then what `now` makes them. */
    const putSelfOn = async (
      roleKey: 'project_manager' | 'general_manager',
      personId: string,
      now: () => Promise<unknown>,
    ) => {
      const seen = await asPrincipal(manager, peoplePage(id));
      const input = { ...here, ownerId: null, assigneeIds: [personId] };
      await run(principalFor(roleKey, [E], { id: personId }), assignProject, input);
      await now();
      const press = { ...here, ownerId: null, assigneeIds: [], seen };
      const { asRead } = await failure(manager, assignProject, press);
      return AsReadChange.parse(asRead);
    };
    const gone = await putSelfOn('project_manager', left.id, () =>
      asMigrator((m) => m`delete from user_entity_roles where user_id = ${left.id}`),
    );
    const elsewhere = await putSelfOn('general_manager', moved.id, () =>
      asMigrator(
        (m) => m`update user_entity_roles set entity_id = ${OTHER} where user_id = ${moved.id}`,
      ),
    );
    const known = await putSelfOn('project_manager', off.id, () =>
      asMigrator((m) => m`update users set status = 'offboarded' where id = ${off.id}`),
    );
    expect([gone, elsewhere, known].map(({ by, now }) => ({ by, people: now.people }))).toEqual([
      { by: null, people: [{ id: left.id, name: null }] },
      { by: null, people: [{ id: moved.id, name: null }] },
      {
        by: { kind: 'person', name: 'projects turned off' },
        people: [{ id: off.id, name: 'projects turned off' }],
      },
    ]);
    // Nor does the page, whose save then passes.
    const { people } = await asPrincipal(manager, peoplePage(id));
    expect(people).toEqual(known.now.people);
  });

  it('tells who may not name them nothing of the people', async () => {
    const seen = { owner: null, people: [] };
    const press = { ...ref(), ownerId: null, assigneeIds: [], seen };
    for (const who of [engineer, otherManager, principalFor('agent:orchestrator', [E])]) {
      const refused = await failure(who, assignProject, press);
      expect(refused.code).toMatch(/^(forbidden|not_found)$/);
      expect(refused.asRead).toBeUndefined();
    }
  });

  it('a step is done only in order, by a manager or the engineer on the project', async () => {
    const [first, second] = WORKSHOP_DEFAULTS.projects.standardSteps;
    expect(
      await failure(manager, completeMilestone, { ...ref(), milestoneKey: second }),
    ).toMatchObject({ code: 'conflict', reason: 'milestone_out_of_order' });
    expect(
      await failure(strangerEngineer, completeMilestone, { ...ref(), milestoneKey: first }),
    ).toMatchObject({ code: 'not_found', reason: 'project_missing' });
    const done = await run<ProjectDto>(engineer, completeMilestone, {
      ...ref(),
      milestoneKey: first,
    });
    expect(done.milestones[0]).toMatchObject({ key: first, state: 'done', doneBy: engineer.id });
    expect(
      await failure(manager, completeMilestone, { ...ref(), milestoneKey: 'no_such_step' }),
    ).toMatchObject({ code: 'not_found', reason: 'milestone_missing' });
    // The second of two people who press at once is told that it is done, not to do another first.
    expect(
      await failure(manager, completeMilestone, { ...ref(), milestoneKey: first }),
    ).toMatchObject({ code: 'conflict', reason: 'milestone_already_done' });
    const otherCompany = principalFor('project_manager', [OTHER], { id: manager.id });
    expect(
      await failure(otherCompany, completeMilestone, { ...ref(), milestoneKey: second }),
    ).toMatchObject({ code: 'forbidden' });
  });

  it('a manager holds with a reason and resumes; an engineer may do neither', async () => {
    expect(await failure(engineer, holdProject, { ...ref(), reason: 'rain' })).toMatchObject({
      code: 'forbidden',
    });
    expect(await failure(manager, holdProject, { ...ref(), reason: ' ' })).toMatchObject({
      code: 'validation_failed',
    });
    const held = await run<ProjectDto>(manager, holdProject, {
      ...ref(),
      reason: 'waiting for rain to stop',
    });
    expect(held).toMatchObject({ state: 'on_hold', holdReason: 'waiting for rain to stop' });
    expect(
      await failure(engineer, completeMilestone, {
        ...ref(),
        milestoneKey: WORKSHOP_DEFAULTS.projects.standardSteps[1],
      }),
    ).toMatchObject({ code: 'conflict', reason: 'project_standard_transition_not_allowed' });
    const resumed = await run<ProjectDto>(manager, resumeProject, ref());
    expect(resumed).toMatchObject({ state: 'active', holdReason: null });
  });

  it('completes only with every step done, then refuses any further move', async () => {
    expect(await failure(manager, completeProject, ref())).toMatchObject({
      code: 'conflict',
      reason: 'milestones_open',
    });
    for (const key of WORKSHOP_DEFAULTS.projects.standardSteps.slice(1)) {
      await run(manager, completeMilestone, { ...ref(), milestoneKey: key });
    }
    const completed = await run<ProjectDto>(manager, completeProject, ref());
    expect(completed.state).toBe('completed');
    expect(await failure(manager, cancelProject, { ...ref(), reason: 'late' })).toMatchObject({
      code: 'conflict',
      reason: 'project_standard_transition_not_allowed',
    });
    const events = await eventsOf(projectId);
    expect(events[0]).toBe('projects.project.drafted');
    expect(events.filter((t) => t === 'projects.project.milestone_completed')).toHaveLength(
      WORKSHOP_DEFAULTS.projects.standardSteps.length,
    );
    expect(events.slice(-1)).toEqual(['projects.project.completed']);
    expect(events).toContain('projects.project.held');
  });

  it('a project of another company is not found, and a request for another company is refused', async () => {
    const elsewhere = await makeOrder({ segment: 'farmer_pumps', entityId: OTHER });
    const theirs = await run<DraftProjectDto>(workers([OTHER]), draftProject, {
      entityId: OTHER,
      orderId: elsewhere,
    });
    if (theirs.outcome !== 'drafted') throw new Error('not drafted');
    expect(
      await failure(manager, holdProject, {
        entityId: OTHER,
        projectId: theirs.projectId,
        reason: 'x',
      }),
    ).toMatchObject({ code: 'forbidden' });
    expect(
      await failure(manager, holdProject, {
        entityId: E,
        projectId: theirs.projectId,
        reason: 'x',
      }),
    ).toMatchObject({ code: 'not_found', reason: 'project_missing' });
  });
});

describe('a step waits for its mandatory papers (J3, the guard documents_missing)', () => {
  it('refuses the survey naming the papers missing, and does it once they are filed', async () => {
    const order = await makeOrder({ segment: 'farmer_pumps' });
    const projectId = await draftedId(order);
    const step = { entityId: E, projectId, milestoneKey: 'survey' };
    const expected = (
      await asMigrator(
        (m) => m<{ key: string }[]>`
          select requirement_key as key from document_requirements
           where entity_id = ${E} and flow = 'standard' and step_key = 'survey'
             and active and mandatory
           order by position, requirement_key`,
      )
    ).map((r) => r.key);
    expect(expected.length).toBeGreaterThan(0);
    const refused = (await run(manager, completeMilestone, step).then(
      () => undefined,
      (e: unknown) => e,
    )) as { code?: string; details?: { reason?: unknown; missing?: unknown } } | undefined;
    expect(refused).toMatchObject({
      code: 'validation_failed',
      details: { reason: 'documents_missing', missing: expected },
    });
    await fileRequiredDocuments(order);
    const done = await run<ProjectDto>(manager, completeMilestone, step);
    expect(done.milestones[0]).toMatchObject({ key: 'survey', state: 'done' });
  });
});

describe('every project command is refused without its grant, and for another company', () => {
  it("refuses a role without the command's grant, and a request naming another company", async () => {
    const order = await makeOrder({ segment: 'farmer_pumps' });
    const projectId = await draftedId(order);
    const ref = { entityId: E, projectId };
    const steps = [{ key: 'survey', title: 'Survey', requires: [] }];
    const cases: [AnyCommand, unknown, Principal, Principal][] = [
      // [command, input, a role without its grant, a role holding it]
      [draftProject, { entityId: E, orderId: order }, manager, workers()],
      [createProject, { entityId: E, orderId: order }, engineer, manager],
      [
        completeMilestone,
        { ...ref, milestoneKey: 'survey' },
        principalFor('accounts', [E]),
        manager,
      ],
      [holdProject, { ...ref, reason: 'rain' }, engineer, manager],
      [resumeProject, ref, engineer, manager],
      [completeProject, ref, engineer, manager],
      [cancelProject, { ...ref, reason: 'withdrawn' }, engineer, manager],
      [assignProject, { ...ref, ownerId: null, assigneeIds: [] }, engineer, manager],
      [
        publishProjectTemplate,
        { entityId: E, segment: 'commercial_epc', openedVersion: 0, steps },
        gm,
        executive,
      ],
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
    expect((await projectsOf(order)).map((p) => p.state)).toEqual(['active']);
  });
});

describe('the project reads: the list, the page, Account 360, the order link, checklists and people', () => {
  let held: string;
  let mine: string;
  let mineOrder: string;

  beforeAll(async () => {
    held = await draftedId(await makeOrder({ segment: 'commercial_epc' }));
    await run(manager, holdProject, { entityId: E, projectId: held, reason: 'roof repair' });
    mineOrder = await makeOrder({ segment: 'farmer_pumps' });
    mine = await draftedId(mineOrder);
    await run(manager, assignProject, {
      entityId: E,
      projectId: mine,
      ownerId: manager.id,
      assigneeIds: [strangerEngineer.id],
    });
  });

  const list = (who: Principal, input: Record<string, unknown> = {}) =>
    asPrincipal(who, (ctx) =>
      readProjectBoard(ctx, { view: 'going', entityId: E, limit: 100, ...input }),
    );
  const every = async (who: Principal, input: Record<string, unknown> = {}) => {
    const rows: Awaited<ReturnType<typeof list>>['rows'] = [];
    let cursor: string | null | undefined;
    do {
      const page = await list(who, { ...input, ...(cursor ? { cursor } : {}) });
      rows.push(...page.rows);
      cursor = page.nextCursor;
    } while (cursor !== null);
    return rows;
  };

  it('a manager lists the company by state, segment, person and current step', async () => {
    const all = await every(manager);
    expect(all.map((r) => r.id)).toContain(mine);
    expect(all.every((r) => r.state === 'active' && r.entityId === E)).toBe(true);
    const onHold = await every(manager, { view: 'held' });
    expect(onHold.map((r) => r.id)).toContain(held);
    expect(onHold.every((r) => r.state === 'on_hold')).toBe(true);
    const epc = await every(manager, { view: 'held', segment: 'commercial_epc' });
    expect(epc.map((r) => r.id)).toContain(held);
    expect(epc.every((r) => r.segment === 'commercial_epc')).toBe(true);
    expect((await every(manager, { personId: manager.id })).map((r) => r.id)).toContain(mine);
    expect((await every(manager, { personId: gm.id })).map((r) => r.id)).not.toContain(mine);
    const atSurvey = await every(manager, { step: 'survey' });
    expect(atSurvey.map((r) => r.id)).toContain(mine);
    expect(atSurvey.every((r) => r.step.key === 'survey')).toBe(true);
    expect(all.find((r) => r.id === mine)).toMatchObject({
      customerName: 'projects suite customer',
      village: 'projects suite village',
      step: { key: 'survey', title: null },
      ownerName: 'projects project_manager',
    });
  });

  it('pages by its cursor without repeating a project', async () => {
    const seen = (await every(manager, { limit: 2 })).map((r) => r.id);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.length).toBeGreaterThan(2);
    expect(seen).toEqual((await every(manager)).map((r) => r.id));
  });

  it('an engineer lists and opens only the project they are on, with its customer and village', async () => {
    const page = await list(strangerEngineer);
    expect(page.rows.map((r) => r.id)).toEqual([mine]);
    expect(page.held).toEqual([]);
    expect(page.rows[0]).toMatchObject({ customerName: 'projects suite customer' });
    const view = await asPrincipal(strangerEngineer, (ctx) =>
      getProject(ctx, { entityId: E, projectId: mine }),
    );
    expect(view).toMatchObject({
      customerName: 'projects suite customer',
      village: 'projects suite village',
    });
    expect(view.people.map((p) => p.id).sort()).toEqual([manager.id, strangerEngineer.id].sort());
    await expect(
      asPrincipal(strangerEngineer, (ctx) => getProject(ctx, { entityId: E, projectId: held })),
    ).rejects.toMatchObject({ code: 'not_found' });
    // A list of another company is refused.
    await expect(list(strangerEngineer, { entityId: OTHER })).rejects.toMatchObject({
      code: 'forbidden',
    });
  });

  it('gives whoever opens the project its place on the map, once one is saved, and nobody else', async () => {
    const point = async (who: Principal) =>
      (await asPrincipal(who, (ctx) => getProject(ctx, { entityId: E, projectId: mine }))).mapPoint;
    expect(await point(strangerEngineer)).toBeNull();
    await asMigrator(
      (m) => m`update customer_sites set lat = 26.9124, lng = 75.7873
                where id = (select site_id from projects where id = ${mine})`,
    );
    // The engineer reads the place to go to it, not the customer's record.
    expect(await point(strangerEngineer)).toEqual({ lat: 26.9124, lng: 75.7873 });
    expect(await point(manager)).toEqual({ lat: 26.9124, lng: 75.7873 });
    await expect(point(engineer)).rejects.toMatchObject({ code: 'not_found' });
  });

  it("Account 360 lists the customer's projects, and the order page links its project", async () => {
    const view = await asPrincipal(manager, (ctx) =>
      getProject(ctx, { entityId: E, projectId: mine }),
    );
    expect(view.soNo).toMatch(/^PS\/SO\//);
    const rows = await asPrincipal(manager, (ctx) =>
      accountProjects(ctx, { entityId: E, accountId: view.project.accountId }),
    );
    expect(rows.map((r) => r.id)).toEqual([mine]);
    expect(
      await asPrincipal(manager, (ctx) => orderProject(ctx, { entityId: E, orderId: mineOrder })),
    ).toMatchObject({ id: mine, state: 'active' });
    // A seller without projects.read sees no link; an order without a project has none.
    expect(
      await asPrincipal(principalFor('tele_caller_cc', [E]), (ctx) =>
        orderProject(ctx, { entityId: E, orderId: mineOrder }),
      ),
    ).toBeNull();
    const bare = await makeOrder({ segment: 'farmer_pumps', state: 'draft' });
    expect(
      await asPrincipal(manager, (ctx) => orderProject(ctx, { entityId: E, orderId: bare })),
    ).toBeNull();
  });

  it('an own-scope caller’s projects come open ones first, then the newest change (J1 review 8)', async () => {
    const open = await draftedId(await makeOrder({ segment: 'farmer_pumps' }));
    const finishedOrder = await makeOrder({ segment: 'farmer_pumps' });
    const finished = await draftedId(finishedOrder);
    await fileRequiredDocuments(finishedOrder);
    for (const projectId of [open, finished]) {
      await run(manager, assignProject, {
        entityId: E,
        projectId,
        ownerId: null,
        assigneeIds: [engineer.id],
      });
    }
    for (const key of WORKSHOP_DEFAULTS.projects.standardSteps) {
      await run(manager, completeMilestone, {
        entityId: E,
        projectId: finished,
        milestoneKey: key,
      });
    }
    await run(manager, completeProject, { entityId: E, projectId: finished });
    // The finished project is the newest change, and still comes after the open one.
    await asMigrator((m) => m`update projects set updated_at = now() where id = ${finished}`);
    const ids = await asPrincipal(engineer, (ctx) => ownProjectIds(ctx, E));
    expect(ids).toEqual(expect.arrayContaining([open, finished]));
    expect(ids.indexOf(open)).toBeLessThan(ids.indexOf(finished));
  });

  it('reads the checklists, the people a list narrows to and the people a manager may name', async () => {
    const templates = await asPrincipal(engineer, (ctx) =>
      listProjectTemplates(ctx, { entityId: E }),
    );
    expect(templates.segments.map((s) => s.segment)).toEqual([
      'farmer_pumps',
      'residential_rooftop',
      'commercial_epc',
    ]);
    const rooftop = templates.segments.find((s) => s.segment === 'residential_rooftop');
    expect(rooftop?.versions).toBeGreaterThanOrEqual(2);
    expect(rooftop?.current?.steps.map((s) => s.key)).toEqual(['survey', 'net_meter', 'install']);
    // The people the list narrows to: of the company's projects for a manager, and of their own
    // projects alone for an engineer, the one who runs them among them.
    const named = async (who: Principal) =>
      (await asPrincipal(who, (ctx) => listProjectBoardPeople(ctx))).people.map((p) => p.id);
    expect(await named(manager)).toEqual(expect.arrayContaining([manager.id, strangerEngineer.id]));
    expect((await named(strangerEngineer)).sort()).toEqual(
      [manager.id, strangerEngineer.id].sort(),
    );
    expect(await named(engineer)).not.toContain(strangerEngineer.id);
    // A step carries the title its project's own checklist gives it; a default step has none, and
    // the screen names it from the catalogue.
    const titled = await draftedId(await makeOrder({ segment: 'residential_rooftop' }));
    const rows = await every(manager, { step: 'survey' });
    expect(rows.find((r) => r.id === titled)?.step.title).toBe('Step survey');
    expect(rows.find((r) => r.id === mine)?.step.title).toBeNull();
    const people = await asPrincipal(manager, (ctx) => listProjectPeople(ctx, { entityId: E }));
    expect(people.people.map((p) => p.id)).toEqual(
      expect.arrayContaining([engineer.id, strangerEngineer.id]),
    );
    await expect(
      asPrincipal(engineer, (ctx) => listProjectPeople(ctx, { entityId: E })),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  for (const pool of ['app_user', 'app_reader'] as const) {
    it(`names the people of a company to whoever runs its projects or books its visits (${pool})`, async () => {
      const people = async (who: Principal, entityId = E) =>
        (await asPrincipalOn(who, pool, (ctx) => listProjectPeople(ctx, { entityId }))).people;
      const books = principalFor('hr_admin', [E], {
        id: manager.id,
        permissions: [{ key: 'projects.schedule.write', scope: 'entity' }],
      });
      const all = await people(manager);
      const role = new Map(all.map((p) => [p.id, p.roleKey]));
      expect(role.get(manager.id)).toBe('project_manager');
      const named = await people(books);
      // Names, who goes on visits, and whether each can be sent on one now (`standing`: a save refuses
      // the others, so the forms offer them to nobody); no other role, and nothing else of a person.
      expect(named).toEqual(
        all.map(({ id, name, roleKey, standing }) => ({
          id,
          name,
          roleKey: roleKey === 'field_engineer' ? roleKey : null,
          standing,
        })),
      );
      expect(named.find((p) => p.id === engineer.id)?.standing).toBe('goes');
      expect(named.find((p) => p.id === engineer.id)?.roleKey).toBe('field_engineer');
      expect(named.find((p) => p.id === manager.id)).toMatchObject({ roleKey: null });

      const allowed = ['executive', 'general_manager', 'project_manager'];
      for (const roleKey of STAFF_ROLE_KEYS) {
        const who = principalFor(roleKey, [E], { id: manager.id });
        if (allowed.includes(roleKey)) expect(await people(who)).toEqual(all);
        else await expect(people(who)).rejects.toMatchObject({ code: 'forbidden' });
      }
      for (const agent of ['agent:orchestrator', 'system:workers'] as const) {
        await expect(people(principalFor(agent, [E]))).rejects.toMatchObject({ code: 'forbidden' });
      }
      for (const who of [manager, books]) {
        await expect(people(who, OTHER)).rejects.toMatchObject({ code: 'forbidden' });
      }
    });
  }
});

describe('projects.project.cancel_for_order: the project of a cancelled order (J1 review 2)', () => {
  /** Cancels the order as the sales flow does, leaving its lines and commission to their own suites. */
  async function cancelOrder(orderId: string): Promise<void> {
    await asMigrator(
      (m) => m`update sales_orders set state = 'cancelled', cancel_reason = 'projects suite'
                where id = ${orderId}`,
    );
  }
  const close = (orderId: string, who: Principal = workers()) =>
    run<CancelForOrderDto>(who, cancelForOrder, { entityId: E, orderId });

  async function noticesOf(projectId: string): Promise<string[]> {
    const rows = await asMigrator(
      (m) =>
        m<{ user_id: string }[]>`
        select user_id::text as user_id from notifications
         where type = 'project_order_cancelled' and subject_id = ${projectId} order by user_id`,
    );
    return rows.map((r) => r.user_id);
  }

  async function notify(projectId: string): Promise<void> {
    await run(workers(), notifyEvent, {
      event: 'projects.project.order_cancelled',
      entityId: E,
      eventId: newId(),
      projectId,
    });
  }

  it('cancels a project none of whose steps is done, with the order as its reason, once', async () => {
    const order = await makeOrder({ segment: 'farmer_pumps' });
    const projectId = await draftedId(order);
    await run(manager, holdProject, { entityId: E, projectId, reason: 'waiting for the order' });
    await cancelOrder(order);
    expect(await close(order)).toEqual({ outcome: 'cancelled', projectId });
    expect(await read(manager, projectId)).toMatchObject({
      state: 'cancelled',
      cancelReason: PROJECT_ORDER_CANCELLED_REASON,
      holdReason: null,
    });
    expect(await eventsOf(projectId)).toEqual([
      'projects.project.drafted',
      'projects.project.held',
      'projects.project.cancelled',
    ]);
    // A repeat delivery finds nothing to close and emits nothing.
    expect(await close(order)).toEqual({ outcome: 'none' });
    expect((await eventsOf(projectId)).length).toBe(3);
  });

  it('keeps a project with a step done and tells its owner, or the company’s managers when it has none', async () => {
    const owned = await makeOrder({ segment: 'farmer_pumps' });
    const ownedId = await draftedId(owned);
    await fileRequiredDocuments(owned);
    await run(manager, assignProject, {
      entityId: E,
      projectId: ownedId,
      ownerId: manager.id,
      assigneeIds: [engineer.id],
    });
    const [first] = WORKSHOP_DEFAULTS.projects.standardSteps;
    await run(engineer, completeMilestone, {
      entityId: E,
      projectId: ownedId,
      milestoneKey: first,
    });
    await cancelOrder(owned);
    expect(await close(owned)).toEqual({ outcome: 'kept', projectId: ownedId });
    expect((await read(manager, ownedId)).state).toBe('active');
    expect(await eventsOf(ownedId)).toContain('projects.project.order_cancelled');
    await notify(ownedId);
    await notify(ownedId);
    expect(await noticesOf(ownedId)).toEqual([manager.id]);

    // Nobody runs it: the company's Project Managers and General Managers, not the Executive.
    const unowned = await makeOrder({ segment: 'farmer_pumps' });
    const unownedId = await draftedId(unowned);
    await fileRequiredDocuments(unowned);
    await run(manager, completeMilestone, {
      entityId: E,
      projectId: unownedId,
      milestoneKey: first,
    });
    await cancelOrder(unowned);
    expect(await close(unowned)).toEqual({ outcome: 'kept', projectId: unownedId });
    await notify(unownedId);
    const told = await noticesOf(unownedId);
    expect(told).toEqual(expect.arrayContaining([manager.id, gm.id]));
    expect(told).not.toContain(executive.id);
    expect(told).not.toContain(engineer.id);
  });

  it('keeps a PM Surya Ghar project for the subsidy flow, and leaves a live order’s project alone', async () => {
    const surya = await makeOrder({ segment: 'residential_rooftop', scheme: 'pm_surya_ghar' });
    const suryaId = await draftedId(surya);
    await cancelOrder(surya);
    expect(await close(surya)).toEqual({ outcome: 'kept', projectId: suryaId });
    expect((await read(manager, suryaId)).state).toBe('active');
    const live = await makeOrder({ segment: 'farmer_pumps' });
    const liveId = await draftedId(live);
    expect(await close(live)).toEqual({ outcome: 'none' });
    expect((await read(manager, liveId)).state).toBe('active');
  });

  it('does what the question before the cancellation says, whatever project the order has', async () => {
    // The sentence of the question for each thing it can say of the project.
    const { project: words } = (
      JSON.parse(
        readFileSync(new URL('../../../../apps/web/messages/en.json', import.meta.url), 'utf8'),
      ) as { orders: { cancel: { project: Record<string, string> } } }
    ).orders.cancel;
    expect(words).toEqual({
      cancelled: expect.stringContaining('is cancelled with it') as string,
      kept: expect.stringContaining(
        'is not cancelled with it. Its Project Manager is told',
      ) as string,
      finished: expect.stringContaining('is finished and stays') as string,
    });
    /** What the question says of the order's project, to whoever cancels the order. */
    const told = async (orderId: string) => {
      const { project } = await asPrincipal(executive, (ctx) =>
        readOrderCancelEnds(ctx, { entityId: E, orderId }),
      );
      return project === null || project === 'none' ? project : project.becomes;
    };

    const steps = WORKSHOP_DEFAULTS.projects.standardSteps;
    const started = async (order: string, done: readonly string[]) => {
      const projectId = await draftedId(order);
      if (done.length > 0) await fileRequiredDocuments(order);
      for (const milestoneKey of done) {
        await run(manager, completeMilestone, { entityId: E, projectId, milestoneKey });
      }
      return projectId;
    };
    const cases: [string, OrderOptions, (order: string) => Promise<string | undefined>][] = [
      ['no project', { segment: 'farmer_pumps' }, () => Promise.resolve(undefined)],
      ['none done, in progress', { segment: 'farmer_pumps' }, (o) => started(o, [])],
      [
        'none done, on hold',
        { segment: 'farmer_pumps' },
        async (o) => {
          const projectId = await started(o, []);
          await run(manager, holdProject, { entityId: E, projectId, reason: 'waiting for rain' });
          return projectId;
        },
      ],
      [
        'PM-KUSUM, none done',
        { segment: 'farmer_pumps', scheme: 'pm_kusum' },
        (o) => started(o, []),
      ],
      ['a step done', { segment: 'farmer_pumps' }, (o) => started(o, steps.slice(0, 1))],
      [
        'finished',
        { segment: 'farmer_pumps' },
        async (o) => {
          const projectId = await started(o, steps);
          await run(manager, completeProject, { entityId: E, projectId });
          return projectId;
        },
      ],
      [
        'PM Surya Ghar, none done',
        { segment: 'residential_rooftop', scheme: 'pm_surya_ghar' },
        (o) => started(o, []),
      ],
    ];
    const outcomes: Record<string, string> = {};
    const questions: Record<string, string | null> = {};
    for (const [name, options, start] of cases) {
      const order = await makeOrder(options);
      const projectId = await start(order);
      const before = projectId === undefined ? undefined : await read(manager, projectId);
      const question = await told(order);
      questions[name] = question;
      await cancelOrder(order);
      const { outcome } = await close(order);
      outcomes[name] = outcome;
      // Word for word what then happens: a finished project is kept too.
      expect({ name, question: question === 'finished' ? 'kept' : question }).toEqual({
        name,
        question: outcome,
      });
      const named =
        before?.scheme === 'pm_surya_ghar' ||
        before?.milestones.some((step) => step.state === 'done') === true;
      const said = before === undefined ? 'none' : named ? 'kept' : 'cancelled';
      expect({ name, outcome }).toEqual({ name, outcome: said });
      if (projectId === undefined) continue;
      expect((await read(manager, projectId)).state).toBe(
        said === 'cancelled' ? 'cancelled' : before?.state,
      );
      // Its Project Manager is told of one that is kept, and only then.
      expect((await eventsOf(projectId)).includes('projects.project.order_cancelled')).toBe(
        said === 'kept',
      );
    }
    expect(outcomes).toEqual({
      'no project': 'none',
      'none done, in progress': 'cancelled',
      'none done, on hold': 'cancelled',
      'PM-KUSUM, none done': 'cancelled',
      'a step done': 'kept',
      finished: 'kept',
      'PM Surya Ghar, none done': 'kept',
    });
    expect(questions).toEqual({ ...outcomes, finished: 'finished' });
  });

  it('is refused to every person and agent, and to the platform acting in another company', async () => {
    const order = await makeOrder({ segment: 'farmer_pumps' });
    await draftedId(order);
    await cancelOrder(order);
    for (const who of [manager, executive, principalFor('agent:orchestrator', [E])]) {
      expect(await failure(who, cancelForOrder, { entityId: E, orderId: order })).toMatchObject({
        code: 'forbidden',
      });
    }
    expect(
      await failure(workers([OTHER]), cancelForOrder, { entityId: E, orderId: order }),
    ).toMatchObject({ code: 'forbidden' });
    // The platform of the other company finds no order of this one.
    expect(
      await run(workers([OTHER]), cancelForOrder, { entityId: OTHER, orderId: order }),
    ).toEqual({ outcome: 'none' });
  });
});
