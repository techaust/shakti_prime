import {
  DISCOM_PACK_LIST_LIMIT,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type DiscomPackDto,
  type DiscomPackForPrint,
  type DiscomPackListDto,
  type DraftProjectDto,
  type Principal,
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
  PIPELINE_SEED,
  principalFor,
  stageId,
  tierId,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { failureOf, runCommand } from '../../src/command/run-command';
import { assignProject } from '../../src/commands/projects/assign-project';
import { draftProject } from '../../src/commands/projects/create-project';
import { attachDiscomPack, prepareDiscomPack } from '../../src/commands/projects/discom-packs';
import {
  cancelSubsidy,
  completeSubsidySurvey,
  updateSubsidyApplication,
} from '../../src/commands/projects/subsidy-flow';
import {
  rejectSubsidyGate,
  resubmitSubsidyGate,
  submitSubsidyGate,
} from '../../src/commands/projects/subsidy-gates';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { loadDiscomPackForPrint } from '../../src/queries/projects/discom-pack-print';
import { listDiscomPacks } from '../../src/queries/projects/discom-packs';
import { loadDiscomPackPreview } from '../../src/queries/projects/paper-gaps';
import { readSubsidyFlow } from '../../src/queries/projects/subsidy';

// J10 DISCOM packs (docs/03-roadmap-appendix/phase4.md §8.3, PRD PRJ-03): the gate's `build_pack`
// through every path. Sending a gate and sending it again each ask for one pack in the same
// change, and a person prepares one by hand; each emits `print.document.requested` of type
// `discom_pack`. The render worker attaches the PDF once. Nothing a pack prints is typed into a
// command: prepare takes the gate's id and nothing else, and a corrected record shows in the next
// pack's print, the earlier pack's file staying as it was. Projects are made in company 2; company
// 1 is the wrong one. The orders, customers, items and papers are written with the migrator
// connection, with synthetic values.
const E = 2;
const OTHER = 1;
const P = '01990000-0000-7000-8000-000000a2';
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
const workers = (entityId = E): Principal => ({
  ...principalFor('system:workers', [entityId]),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
});

/** Removes this file's packs, flows, projects, orders, items, papers and customers. */
async function removeRows(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const orders = tx`select id from sales_orders where price_list_id = ${PRICE_LIST}`;
      const projects = tx`select id from projects where sales_order_id in (${orders})`;
      await tx`delete from discom_packs where project_id in (${projects})`;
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
      await tx`delete from documents where account_id::text like ${`${P}%`}`;
      await tx`delete from files where id::text like ${`${P}%`} or account_id::text like ${`${P}%`}`;
      await tx`delete from customer_sites where id::text like ${`${P}%`}`;
      await tx`delete from account_entities where account_id::text like ${`${P}%`}`;
      await tx`delete from accounts where id::text like ${`${P}%`}`;
      await tx`delete from price_lists where id = ${PRICE_LIST}`;
    }),
  );
}

beforeAll(async () => {
  await removeRows();
  teamId = await createTestTeam(E, 'pack suite team');
  const person = async (
    role: 'project_manager' | 'field_engineer' | 'general_manager' | 'accounts',
    entityId = E,
  ) => {
    const user = await createTestUser([{ entityId, roleKey: role }], { name: `pack ${role}` });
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
      values (${PRICE_LIST}, ${tierId('dealer')}, ${E}, 9210, '2090-01-01', now())`,
  );
});

afterAll(async () => {
  await removeRows();
  await closeDb();
});

interface Order {
  id: string;
  account: string;
  site: string;
}

/** A confirmed PM Surya Ghar rooftop order of company `E` with its lead, quote and site. */
async function makeOrder(): Promise<Order> {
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
        values (${account}, 'farm', 'pack suite customer', ${owner})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${nextId()}, ${account}, ${E}, ${owner}, ${teamId}, ${owner})`;
      await tx`insert into customer_sites (id, account_id, type, village, district, created_by)
        values (${site}, ${account}, 'rooftop', 'pack suite village', 'pack suite district', ${owner})`;
      await tx`insert into opportunities (id, entity_id, account_id, site_id, pipeline_id, stage_id, owner_id, team_id, created_by)
        values (${lead}, ${E}, ${account}, ${site}, ${pipeline.id}, ${stageId(index + 1, 1)}, ${owner}, ${teamId}, ${owner})`;
      await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, site_id, tier_id,
                 price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, subtotal, cgst,
                 sgst, igst, tax_total, round_off, grand_total, created_by)
        values (${quote}, ${E}, ${`DP/Q/2098-99/${inLetters(quote.slice(-4))}`}, '2098-99', ${lead}, ${account},
                ${site}, ${tierId('dealer')}, ${PRICE_LIST}, 'pm_surya_ghar', '08', 'intra',
                now() + interval '15 days', 0, 0, 0, 0, 0, 0, 0, ${owner})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, account_type,
                 site_id, tier_id, price_list_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst,
                 igst, tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${order}, ${E}, ${`DP/SO/2098-99/${inLetters(order.slice(-4))}`}, '2098-99', ${quote}, ${lead},
                ${account}, 'farm', ${site}, ${tierId('dealer')}, ${PRICE_LIST}, '08', 'intra', 'confirmed',
                0, 0, 0, 0, 0, 0, 0, now(), ${owner}, ${owner})`;
    }),
  );
  return { id: order, account, site };
}

/** Files a paper of the order's customer against a requirement, as the migrator. */
async function file(order: Order, requirementKey: string, kind = requirementKey): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const fileId = nextId();
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                  sha256, status, account_id, created_by)
        values (${fileId}, ${E}, 'customer_document', 'packs', ${`packs/${fileId}`},
                'pack suite paper', 'image/png', 1, ${'f'.repeat(64)}, 'ready', ${order.account},
                ${manager.id})`;
      await tx`insert into documents (id, entity_id, account_id, requirement_key, kind, file_id,
                                      sensitive, filed_by_kind, filed_by)
        values (${nextId()}, ${E}, ${order.account}, ${requirementKey}, ${kind}, ${fileId},
                ${kind === 'identity_proof'}, 'person', ${manager.id})`;
    }),
  );
}

function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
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

/** The details of a flow just opened, as their form shows them. */
const NOTHING_YET = { ...APPLICATION, portalApplicationNo: null, consumerNo: null, discom: null };

interface Flow {
  order: Order;
  projectId: string;
  gateId: string;
}

/** A drafted PM Surya Ghar project at the portal registration, the engineer on it. */
async function atRegistration(): Promise<Flow> {
  const order = await makeOrder();
  const drafted = await run<DraftProjectDto>(workers(), draftProject, {
    entityId: E,
    orderId: order.id,
  });
  if (drafted.outcome !== 'drafted') throw new Error(`not drafted: ${drafted.because}`);
  const projectId = drafted.projectId;
  await run(manager, assignProject, {
    entityId: E,
    projectId,
    ownerId: manager.id,
    assigneeIds: [engineer.id],
    shown: { ownerId: null, assigneeIds: [] },
  });
  for (const [requirement, kind] of [
    ['electricity_bill', 'electricity_bill'],
    ['identity_proof', 'identity_proof'],
    ['site_photos', 'site_photo'],
    ['property_papers', 'property_papers'],
  ] as const) {
    await file(order, requirement, kind);
  }
  const ref = { entityId: E, projectId };
  await run(engineer, updateSubsidyApplication, { ...ref, ...APPLICATION, shown: NOTHING_YET });
  const flow = await run<SubsidyFlowDto>(engineer, completeSubsidySurvey, ref);
  const gateId = flow.gates.find((g) => g.gate === 'portal_registration')?.id;
  if (flow.stage !== 'portal_registration' || gateId === undefined) throw new Error('no gate');
  return { order, projectId, gateId };
}

const packsOf = (who: Principal, projectId: string) =>
  asPrincipal<DiscomPackListDto>(who, (context) =>
    listDiscomPacks(context, { entityId: E, projectId }),
  );

/** The print requests the pack emitted, as the outbox holds them. */
async function printRequests(packId: string): Promise<unknown[]> {
  const rows = await asOutboxPublisher(
    (p) => p<{ type: string; payload: unknown }[]>`
      select type, payload_json as payload from outbox_events
       where aggregate_type = 'discom_pack' and aggregate_id = ${packId} order by sequence`,
  );
  return rows.map((r) => ({ type: r.type, payload: r.payload }));
}

const printOf = (packId: string) =>
  asPrincipal<DiscomPackForPrint>(workers(), (context) => loadDiscomPackForPrint(context, packId));

/** A ready pack PDF of company `E`, as the worker records it. */
async function packFile(): Promise<string> {
  const id = nextId();
  await asMigrator(
    (
      m,
    ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                status, created_by)
      values (${id}, ${E}, 'discom_pack_pdf', 'packs', ${`packs/${id}`}, 'pack suite pack',
              'application/pdf', 1, ${'d'.repeat(64)}, 'ready', ${SYSTEM_WORKERS_PRINCIPAL_ID})`,
  );
  return id;
}

describe('a gate’s packs, through every path (PRJ-03)', () => {
  it('prepared before sending, sent, returned and sent again: three packs, each printed once', async () => {
    const { projectId, gateId } = await atRegistration();
    const gate = { entityId: E, gateId };
    // Prepared by hand before the gate is sent.
    const prepared = await run<DiscomPackDto>(manager, prepareDiscomPack, gate);
    expect(prepared).toMatchObject({
      gateId,
      gate: 'portal_registration',
      reason: 'prepared',
      state: 'preparing',
      fileId: null,
      readyAt: null,
    });
    // Sending the gate asks for one more, in the same change.
    await run(manager, submitSubsidyGate, gate);
    let packs = (await packsOf(manager, projectId)).packs;
    expect(packs.map((p) => p.reason)).toEqual(['submitted', 'prepared']);
    // Returned and sent again: a fresh pack.
    await run(gm, rejectSubsidyGate, { ...gate, reason: 'The bill is not readable' });
    await run(engineer, resubmitSubsidyGate, gate);
    packs = (await packsOf(engineer, projectId)).packs;
    expect(packs.map((p) => [p.reason, p.state])).toEqual([
      ['resubmitted', 'preparing'],
      ['submitted', 'preparing'],
      ['prepared', 'preparing'],
    ]);
    expect(packs.map((p) => p.requestedBy)).toEqual([
      'pack field_engineer',
      'pack project_manager',
      'pack project_manager',
    ]);
    // Each pack asked the render worker for itself, once, by its id.
    for (const pack of packs) {
      const requests = await printRequests(pack.id);
      expect(requests).toHaveLength(1);
      expect(requests[0]).toMatchObject({
        type: 'print.document.requested',
        payload: { documentType: 'discom_pack', documentId: pack.id, version: 1 },
      });
    }
    // The gate's move stands while its packs are being prepared.
    const flow = await asPrincipal(manager, (c) => readSubsidyFlow(c.tx, E, projectId));
    expect(flow.gates[0]?.state).toBe('submitted');
    // Read by the project's readers only.
    expect((await packsOf(strangerEngineer, projectId)).packs).toEqual([]);
    expect((await packsOf(accounts, projectId)).packs).toHaveLength(3);
  });

  it('the worker attaches each pack’s PDF once, never for another company; another file is refused', async () => {
    const { gateId, projectId } = await atRegistration();
    const pack = await run<DiscomPackDto>(manager, prepareDiscomPack, { entityId: E, gateId });
    const fileId = await packFile();
    const input = { entityId: E, packId: pack.id, fileId };
    expect(await failure(manager, attachDiscomPack, input)).toMatchObject({
      code: 'forbidden',
      stage: 'guard',
    });
    expect(await failure(workers(OTHER), attachDiscomPack, input)).toMatchObject({
      code: 'forbidden',
    });
    expect(await run(workers(), attachDiscomPack, input)).toEqual({ packId: pack.id, fileId });
    expect(await run(workers(), attachDiscomPack, input)).toEqual({ packId: pack.id, fileId });
    expect(
      await failure(workers(), attachDiscomPack, { ...input, fileId: await packFile() }),
    ).toMatchObject({ code: 'conflict', reason: 'discom_pack_mismatch' });
    const [ready] = (await packsOf(manager, projectId)).packs;
    expect(ready).toMatchObject({ id: pack.id, state: 'ready', fileId });
  });
});

describe('the Subsidy tab’s one read of the packs', () => {
  it('lists every gate’s packs at once, newest first, at most the limit of each gate', async () => {
    const { projectId, gateId } = await atRegistration();
    const [feasibility] = await asMigrator(
      (m) => m<{ id: string }[]>`select id::text as id from subsidy_gates
        where project_id = ${projectId} and gate = 'feasibility'`,
    );
    if (!feasibility) throw new Error('no feasibility gate');
    // One feasibility pack, older than every one of the portal registration's, which outnumber
    // the limit: a cap across the gates would push the feasibility pack out of its card.
    const over = DISCOM_PACK_LIST_LIMIT + 1;
    await asMigrator(
      (m) => m`insert into discom_packs (id, entity_id, project_id, gate_id, gate, reason, state,
                                         requested_by, requested_at)
        select app.uuid_v7(), ${E}::smallint, ${projectId}::uuid, ${feasibility.id}::uuid,
               'feasibility', 'prepared', 'preparing', ${manager.id}::uuid, now() - interval '1 day'
        union all
        select app.uuid_v7(), ${E}::smallint, ${projectId}::uuid, ${gateId}::uuid,
               'portal_registration', 'prepared', 'preparing', ${manager.id}::uuid,
               now() - make_interval(secs => n)
          from generate_series(1, ${over}::int) as n`,
    );
    const { packs } = await packsOf(engineer, projectId);
    const ofGate = (id: string) => packs.filter((p) => p.gateId === id);
    expect(ofGate(gateId)).toHaveLength(DISCOM_PACK_LIST_LIMIT);
    expect(ofGate(feasibility.id)).toHaveLength(1);
    expect(packs).toHaveLength(DISCOM_PACK_LIST_LIMIT + 1);
    // Newest first, the oldest of the portal registration's left out.
    const times = packs.map((p) => Date.parse(p.requestedAt));
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(packs.at(-1)?.gateId).toBe(feasibility.id);
  });
});

describe('no field typed again (PRJ-03)', () => {
  it('prepare takes the gate and nothing else', async () => {
    const { gateId } = await atRegistration();
    for (const extra of [
      { consumerNo: '999999999999' },
      { village: 'typed by hand' },
      { reason: 'submitted' },
    ]) {
      expect(
        await failure(manager, prepareDiscomPack, { entityId: E, gateId, ...extra }),
      ).toMatchObject({ code: 'validation_failed' });
    }
  });

  it('a corrected record shows in the next pack’s print; the earlier pack keeps its file', async () => {
    const { order, projectId, gateId } = await atRegistration();
    const first = await run<DiscomPackDto>(manager, prepareDiscomPack, { entityId: E, gateId });
    const firstPrint = await printOf(first.id);
    expect(firstPrint).toMatchObject({
      projectId,
      gate: 'portal_registration',
      reason: 'prepared',
      customerName: 'pack suite customer',
      site: { village: 'pack suite village', district: 'pack suite district' },
      connection: {
        consumerNo: APPLICATION.consumerNo,
        discom: APPLICATION.discom,
        portalApplicationNo: APPLICATION.portalApplicationNo,
        sanctionedLoadKw: null,
        sanctionedLoadLocked: false,
      },
      lines: [],
      sizing: null,
      delivered: false,
      serials: [],
    });
    const fileId = await packFile();
    await run(workers(), attachDiscomPack, { entityId: E, packId: first.id, fileId });
    // The consumer number corrected on the application, the village on the customer's site.
    await run(manager, updateSubsidyApplication, {
      entityId: E,
      projectId,
      ...APPLICATION,
      consumerNo: '210987650000',
      shown: APPLICATION,
    });
    await asMigrator(
      (m) =>
        m`update customer_sites set village = 'pack suite corrected village' where id = ${order.site}`,
    );
    const second = await run<DiscomPackDto>(engineer, prepareDiscomPack, { entityId: E, gateId });
    expect(await printOf(second.id)).toMatchObject({
      connection: { consumerNo: '210987650000' },
      site: { village: 'pack suite corrected village' },
    });
    // The earlier pack keeps its file as it was.
    const packs = (await packsOf(manager, projectId)).packs;
    expect(packs.find((p) => p.id === first.id)).toMatchObject({ state: 'ready', fileId });
    const [stored] = await asMigrator(
      (m) => m<{ sha: string; status: string }[]>`
        select sha256 as sha, status from files where id = ${fileId}`,
    );
    expect(stored).toEqual({ sha: 'd'.repeat(64), status: 'ready' });
  });
});

describe('what a pack would print, read before it is made', () => {
  const preview = (who: Principal, gateId: string) =>
    asPrincipal(who, (context) => loadDiscomPackPreview(context, gateId));

  it('is exactly what the next pack prints, for the people who could open it', async () => {
    const { gateId } = await atRegistration();
    const before = await preview(manager, gateId);
    expect(before).toMatchObject({
      connection: { consumerNo: APPLICATION.consumerNo, sanctionedLoadKw: null },
      site: { address: null, village: 'pack suite village' },
      sizing: null,
    });
    expect(await preview(engineer, gateId)).toEqual(before);
    const made = await run<DiscomPackDto>(manager, prepareDiscomPack, { entityId: E, gateId });
    const { id, reason, requestedAt, ...printed } = await printOf(made.id);
    expect({ id, reason }).toEqual({ id: made.id, reason: 'prepared' });
    expect(requestedAt).not.toBe('');
    expect(printed).toEqual(before);
  });

  it('is refused to an engineer not on the project, the platform and another company', async () => {
    const { gateId } = await atRegistration();
    for (const who of [strangerEngineer, workers(), otherManager]) {
      await expect(preview(who, gateId)).rejects.toMatchObject({ code: 'forbidden' });
    }
  });
});

describe('each path is refused without its grant, for another company and outside its stage', () => {
  it('submit, resubmit and prepare: denied, the wrong company, and no pack made', async () => {
    const { projectId, gateId } = await atRegistration();
    const gate = { entityId: E, gateId };
    const agent: Principal = {
      ...principalFor('agent:orchestrator', [E]),
      kind: 'agent',
    };
    for (const command of [submitSubsidyGate, prepareDiscomPack] as AnyCommand[]) {
      expect(await failure(accounts, command, gate)).toMatchObject({
        code: 'forbidden',
        stage: 'guard',
      });
      expect(await failure(agent, command, gate)).toMatchObject({ code: 'forbidden' });
      expect(await failure(manager, command, { ...gate, entityId: OTHER })).toMatchObject({
        code: 'forbidden',
      });
      expect(await failure(otherManager, command, { ...gate, entityId: OTHER })).toMatchObject({
        reason: 'subsidy_gate_missing',
      });
      // An engineer on no project of theirs finds no gate.
      expect(await failure(strangerEngineer, command, gate)).toMatchObject({
        reason: 'subsidy_gate_missing',
      });
    }
    expect((await packsOf(manager, projectId)).packs).toEqual([]);
    await run(manager, submitSubsidyGate, gate);
    await run(gm, rejectSubsidyGate, { ...gate, reason: 'The bill is not readable' });
    expect(await failure(accounts, resubmitSubsidyGate, gate)).toMatchObject({
      code: 'forbidden',
      stage: 'guard',
    });
    expect(await failure(manager, resubmitSubsidyGate, { ...gate, entityId: OTHER })).toMatchObject(
      { code: 'forbidden' },
    );
    expect((await packsOf(manager, projectId)).packs.map((p) => p.reason)).toEqual(['submitted']);
  });

  it('prepare: a gate away from its stage, and a flow that has ended', async () => {
    const { projectId } = await atRegistration();
    const flow = await asPrincipal(manager, (c) => readSubsidyFlow(c.tx, E, projectId));
    const feasibility = flow.gates.find((g) => g.gate === 'feasibility')?.id;
    expect(
      await failure(manager, prepareDiscomPack, { entityId: E, gateId: feasibility }),
    ).toMatchObject({ code: 'conflict', reason: 'subsidy_gate_not_at_stage' });
    await run(manager, cancelSubsidy, { entityId: E, projectId, reason: 'customer withdrew' });
    const registration = flow.gates.find((g) => g.gate === 'portal_registration')?.id;
    expect(
      await failure(manager, prepareDiscomPack, { entityId: E, gateId: registration }),
    ).toMatchObject({ code: 'conflict', reason: 'discom_pack_flow_ended' });
    expect((await packsOf(manager, projectId)).packs).toEqual([]);
  });
});
