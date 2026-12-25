import {
  hasGrant,
  newId,
  type Principal,
  type ProjectBoardDto,
  type ProjectBoardRowDto,
  type RoleKey,
} from '@shakti/contracts';
import {
  ALL_ENTITY_IDS,
  asMigrator,
  asPrincipal,
  closeDb,
  createTestTeam,
  createTestUser,
  principalFor,
  testTag,
  tierId,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { executeQuery } from '../../src/command/execute';
import {
  listContracts,
  listFinishedProjects,
  readProjectBoard,
  listProjectBoardPeople,
  readProjectWait,
} from '../../src/queries/projects/project-board';
import { soldWord } from '../../src/projects/sold';
import { readSoldProjects } from '../../src/queries/projects/sold';
import { missingDocuments } from '../../src/queries/documents/documents';
import { readProjectPapers } from '../../src/queries/projects/project-papers';
import { listProjectStaff } from '../../src/queries/projects/project-staff';

// The project screens' reads across the companies chosen in the top bar
// (docs/runs/phase7/vs-projects.md, points 1 to 6, 8, 15 and 16): what each project waits for from
// real rows, the views with their counts and lanes, Finished, the contracts, a project's papers and
// its people, as every role that opens Projects, in one company and in four. One village names this
// file's projects, so a search by it finds these and no other suite's.
const E = 2;
const VILLAGE = `Boardpur ${testTag(8)}`;
const NOW = new Date();
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
const inDays = (n: number) => daysAgo(-n);

let manager: Principal;
let gm: Principal;
let engineer: Principal;
let converter: Principal;
let accounts: Principal;
let strangerEngineer: Principal;
let otherManager: Principal;
let executive: Principal;

const made: { projects: string[]; accounts: string[]; orders: string[] } = {
  projects: [],
  accounts: [],
  orders: [],
};

interface Spec {
  entityId?: number;
  flow?: 'standard' | 'surya_ghar';
  state?: 'active' | 'on_hold' | 'completed' | 'cancelled';
  reason?: string;
  /** The keys of the steps, and how many are done. */
  steps?: string[];
  done?: number;
  /** Days since the project was made, and since its last step was done or its stage reached. */
  age?: number;
  since?: number;
  owner?: string;
  /** The customer's owner, when it is not the project's. */
  customer?: string;
  on?: string[];
  stage?: string;
  gate?: { key: string; state: string; submittedBy?: string; reason?: string; handedInOn?: string };
}

interface Made {
  id: string;
  account: string;
  order: string;
  /** The first open step. */
  step: string | undefined;
}

/** A project with its order, customer, site and steps, written as the migrator. */
async function project(spec: Spec = {}): Promise<Made> {
  const entityId = spec.entityId ?? E;
  const [id, account, site, order] = [newId(), newId(), newId(), newId()];
  const flow = spec.flow ?? 'standard';
  const state = spec.state ?? 'active';
  const steps = flow === 'standard' ? (spec.steps ?? ['install', 'handover']) : [];
  const done = spec.done ?? 0;
  const age = daysAgo(spec.age ?? spec.since ?? 1);
  const since = daysAgo(spec.since ?? spec.age ?? 1);
  const owner = spec.owner ?? manager.id;
  made.projects.push(id);
  made.accounts.push(account);
  made.orders.push(order);
  const stepIds = steps.map(() => newId());
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'farm', ${`Board customer ${testTag(6)}`}, ${manager.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${newId()}, ${account}, ${entityId}, ${spec.customer ?? owner}, ${manager.id})`;
      await tx`insert into customer_sites (id, account_id, type, village, created_by)
        values (${site}, ${account}, 'borewell', ${VILLAGE}, ${manager.id})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total, round_off,
                 grand_total, confirmed_at, confirmed_by, created_by)
        values (${order}, ${entityId}, ${`BRD/SO/${id.slice(-10)}`}, '2098-99', ${account}, 'farm',
                ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(), ${manager.id},
                ${manager.id})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id, segment,
                 scheme, flow, state, hold_reason, cancel_reason, owner_id, created_by, created_at,
                 state_changed_at, updated_at)
        values (${id}, ${entityId}, ${`BRD/PRJ/${id.slice(-10)}`}, '2098-99', ${order}, ${account}, ${site},
                ${flow === 'standard' ? 'farmer_pumps' : 'residential_rooftop'},
                ${flow === 'standard' ? 'none' : 'pm_surya_ghar'}, ${flow}, ${state},
                ${state === 'on_hold' ? (spec.reason ?? 'waits') : null},
                ${state === 'cancelled' ? (spec.reason ?? 'ended') : null}, ${owner}, ${manager.id},
                ${age}, ${state === 'active' ? age : since}, ${since})`;
      for (const [i, key] of steps.entries()) {
        await tx`insert into project_milestones (id, entity_id, project_id, position, key, title, state, done_at, done_by)
          values (${stepIds[i] ?? ''}, ${entityId}, ${id}, ${i + 1}, ${key}, ${`Board ${key}`},
                  ${i < done ? 'done' : 'open'}, ${i < done ? since : null}, ${i < done ? manager.id : null})`;
      }
      for (const person of spec.on ?? []) {
        await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
          values (${newId()}, ${entityId}, ${id}, ${person}, ${manager.id})`;
      }
      if (spec.stage !== undefined) {
        const application = newId();
        await tx`insert into subsidy_applications (id, entity_id, project_id, state, state_changed_at, created_by)
          values (${application}, ${entityId}, ${id}, ${spec.stage}, ${since}, ${manager.id})`;
        for (const [i, key] of ['portal_registration', 'feasibility', 'net_metering'].entries()) {
          const g = spec.gate?.key === key ? spec.gate : undefined;
          const answered = g?.state === 'rejected';
          const sent = g !== undefined && g.state !== 'pending';
          await tx`insert into subsidy_gates (id, entity_id, application_id, project_id, gate, position, state,
                     state_changed_at, submitted_at, submitted_by, handed_in_on, decided_at, decided_by,
                     rejection_reason)
            values (${newId()}, ${entityId}, ${application}, ${id}, ${key}, ${i + 1}, ${g?.state ?? 'pending'},
                    ${since}, ${sent ? since : null}, ${sent ? (g.submittedBy ?? manager.id) : null},
                    ${g?.handedInOn ?? null}, ${answered ? since : null}, ${answered ? gm.id : null},
                    ${g?.reason ?? null})`;
        }
      }
    }),
  );
  return { id, account, order, step: stepIds[done] };
}

/** A visit to a project's step or stage. */
async function visitTo(
  p: Made,
  at: Date,
  state: 'proposed' | 'confirmed' | 'done',
  stage: string | null = null,
): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const confirmed = state !== 'proposed';
      await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, subsidy_stage, engineer_id,
                 starts_at, ends_at, state, confirmed_at, confirmed_by, done_at, done_by, proposed_by, created_by)
        values (${newId()}, ${E}, ${p.id}, ${stage === null ? (p.step ?? null) : null}, ${stage},
                ${engineer.id}, ${at}, ${new Date(at.getTime() + 7_200_000)}, ${state},
                ${confirmed ? NOW : null}, ${confirmed ? manager.id : null},
                ${state === 'done' ? NOW : null}, ${state === 'done' ? engineer.id : null}, ${manager.id},
                ${manager.id})`;
    }),
  );
}

/** A paper filed for the project's customer: for the project, or for no single one. */
async function paper(p: Made, requirement: string, kind = requirement, ofProject = true) {
  const id = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into documents (id, entity_id, account_id, project_id, requirement_key, kind, file_id,
                 sensitive, filed_by_kind, filed_by)
        values (${id}, ${E}, ${p.account}, ${ofProject ? p.id : null}, ${requirement}, ${kind}, ${newId()},
                ${kind === 'identity_proof'}, 'person', ${manager.id})`;
    }),
  );
  return id;
}

/** An ask for the papers of a step today, and what came of it. */
async function askFor(p: Made, step: string, keys: string[], outcome: string): Promise<string> {
  const id = newId();
  const queued = outcome === 'queued';
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into document_requests (id, entity_id, project_id, account_id, step_key, requirement_keys,
                 requested_on, requested_by, send_outcome, sent_at, thread_id, message_id)
        values (${id}, ${E}, ${p.id}, ${p.account}, ${step}, ${keys},
                (now() at time zone 'Asia/Kolkata')::date, ${manager.id}, ${outcome}, now(),
                ${queued ? newId() : null}, ${queued ? newId() : null})`;
    }),
  );
  return id;
}

let ours: Record<
  | 'late'
  | 'goods'
  | 'toSign'
  | 'sentBack'
  | 'authority'
  | 'notStarted'
  | 'toFile'
  | 'asked'
  | 'notSent'
  | 'booked'
  | 'proposed'
  | 'fill'
  | 'ready'
  | 'held'
  | 'converters',
  Made
>;
let completed: Made;
let cancelled: Made;
const elsewhere = new Map<number, Made>();
const STEP_WITH_CHECK = 'commission';

beforeAll(async () => {
  const teamId = await createTestTeam(E, 'project board suite team');
  const person = async (role: RoleKey, entityIds: number[] = [E]) => {
    const user = await createTestUser(
      entityIds.map((entityId) => ({ entityId, roleKey: role })),
      { name: `board ${role} ${testTag(4)}` },
    );
    return principalFor(role, entityIds, {
      id: user.id,
      ...(role === 'tele_caller_lc' ? { teamId } : {}),
    });
  };
  manager = await person('project_manager');
  gm = await person('general_manager');
  engineer = await person('field_engineer');
  converter = await person('tele_caller_lc');
  accounts = await person('accounts');
  strangerEngineer = await person('field_engineer');
  otherManager = await person('project_manager', [1]);
  executive = await person('executive', [...ALL_ENTITY_IDS]);

  const on = [engineer.id];
  ours = {
    late: await project({ age: 20, on }),
    goods: await project({ steps: ['dispatch', 'install'], on }),
    toSign: await project({ steps: [STEP_WITH_CHECK], since: 2, on }),
    sentBack: await project({
      flow: 'surya_ghar',
      stage: 'feasibility',
      since: 40,
      gate: { key: 'feasibility', state: 'rejected', reason: 'The bill is not clear' },
    }),
    authority: await project({
      flow: 'surya_ghar',
      stage: 'feasibility',
      since: 30,
      gate: { key: 'feasibility', state: 'submitted', handedInOn: '2026-11-20' },
    }),
    notStarted: await project({ flow: 'surya_ghar' }),
    toFile: await project({}),
    asked: await project({ flow: 'surya_ghar', stage: 'agreement', since: 4 }),
    notSent: await project({ flow: 'surya_ghar', stage: 'agreement', since: 4 }),
    booked: await project({}),
    proposed: await project({}),
    fill: await project({ steps: [STEP_WITH_CHECK], on }),
    ready: await project({ steps: ['survey', 'install'], done: 1, age: 30, since: 3 }),
    held: await project({ state: 'on_hold', reason: 'The customer is travelling', since: 9 }),
    converters: await project({ owner: converter.id }),
  };
  completed = await project({ state: 'completed', done: 2, since: 2 });
  cancelled = await project({ state: 'cancelled', reason: 'The site is not fit', since: 1, on });
  for (const entityId of [1, 3, 4]) elsewhere.set(entityId, await project({ entityId, age: 12 }));

  await paper(ours.authority, 'sanctioned_load_letter');
  await paper(ours.toSign, 'commissioning_report');
  await paper(ours.fill, 'commissioning_report', 'commissioning_report', false);
  await visitTo(ours.toSign, daysAgo(1), 'done');
  await visitTo(ours.fill, daysAgo(1), 'confirmed');
  await visitTo(ours.ready, daysAgo(1), 'done');
  await visitTo(ours.booked, inDays(2), 'confirmed');
  await visitTo(ours.proposed, inDays(3), 'proposed');
  await askFor(ours.asked, 'agreement', ['agreement'], 'queued');
  await askFor(ours.notSent, 'agreement', ['agreement'], 'no_consent');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const checklist = newId();
      await tx`insert into checklists (id, entity_id, segment, step_key, version, items_json, published_by)
        values (${checklist}, ${E}, 'farmer_pumps', ${STEP_WITH_CHECK}, 9400,
                '[{"key": "earthing", "label": "Earthing done", "kind": "yes_no"}]'::jsonb, ${manager.id})`;
      await tx`insert into qc_inspections (id, entity_id, project_id, milestone_id, checklist_id, answers_json,
                 submitted_at, submitted_by)
        values (${newId()}, ${E}, ${ours.toSign.id}, ${ours.toSign.step ?? ''}, ${checklist},
                '[{"key": "earthing", "value": true}]'::jsonb, ${daysAgo(1)}, ${engineer.id})`;
      const request = newId();
      for (const classified of [daysAgo(1), daysAgo(2), null]) {
        await tx`insert into document_intakes (id, entity_id, request_id, project_id, account_id, thread_id,
                   message_id, source_file_id, state, sender_is_customer, masked_file_id, classified_at, created_by)
          values (${newId()}, ${E}, ${request}, ${ours.toFile.id}, ${ours.toFile.account}, ${newId()}, ${newId()},
                  ${newId()}, 'masked', true, ${newId()}, ${classified}, ${manager.id})`;
      }
      for (const [entityId, p, state, ends] of [
        [E, completed, 'due', '2027-01-10'],
        [1, elsewhere.get(1), 'expired', '2026-12-01'],
        [E, cancelled, 'active', '2030-01-01'],
      ] as const) {
        await tx`insert into cmc_register (id, entity_id, project_id, starts_on, ends_on, term_years, state, created_by)
          values (${newId()}, ${entityId}, ${p?.id ?? ''}, '2022-01-10', ${ends}, 5, ${state}, ${manager.id})`;
      }
    }),
  );
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      for (const table of [
        'cmc_register',
        'document_intakes',
        'document_requests',
        'qc_inspections',
        'schedule_slots',
        'subsidy_gates',
        'subsidy_applications',
        'project_assignments',
        'project_milestones',
      ]) {
        await tx`delete from ${tx(table)} where project_id = any(${made.projects}::uuid[])`;
      }
      await tx`delete from unavailability where person_id = ${engineer.id}`;
      await tx`delete from checklists where version = 9400 and entity_id = ${E}`;
      await tx`delete from documents where account_id = any(${made.accounts}::uuid[])`;
      await tx`delete from projects where id = any(${made.projects}::uuid[])`;
      await tx`delete from sales_orders where id = any(${made.orders}::uuid[])`;
      await tx`delete from customer_sites where account_id = any(${made.accounts}::uuid[])`;
      await tx`delete from account_entities where account_id = any(${made.accounts}::uuid[])`;
      await tx`delete from accounts where id = any(${made.accounts}::uuid[])`;
    }),
  );
  await closeDb();
});

const board = (who: Principal, input: Record<string, unknown> = {}): Promise<ProjectBoardDto> =>
  asPrincipal(who, (ctx) => readProjectBoard(ctx, { view: 'going', q: VILLAGE, ...input }));
const waitOf = (who: Principal, p: Made, entityId = E) =>
  asPrincipal(who, (ctx) => readProjectWait(ctx, { entityId, projectId: p.id }));
const idsOf = (rows: readonly { id: string }[]) => rows.map((r) => r.id).sort();
const ids = (...projects: (Made | undefined)[]) => projects.map((p) => p?.id ?? '').sort();

/** Every page of a view, walked by its cursor. */
async function everyPage(who: Principal, input: Record<string, unknown>, limit = 3) {
  const rows: ProjectBoardRowDto[] = [];
  let cursor: string | null = null;
  do {
    const page: ProjectBoardDto = await board(who, {
      ...input,
      limit,
      ...(cursor === null ? {} : { cursor }),
    });
    rows.push(...page.rows);
    cursor = page.nextCursor;
  } while (cursor !== null);
  return rows;
}

describe('what a project waits for, from its rows', () => {
  it('each project says its kind, whose turn it is and what the manager may do', async () => {
    const said = async (p: Made) => {
      const row = await waitOf(manager, p);
      const w = row?.waiting;
      return [w?.kind, w?.turn, w?.action];
    };
    expect(await said(ours.late)).toEqual(['visit_to_book', 'ours', 'book_visit']);
    expect(await said(ours.goods)).toEqual(['goods', 'others', null]);
    expect(await said(ours.toSign)).toEqual(['check_to_sign', 'ours', 'sign_off']);
    expect(await said(ours.sentBack)).toEqual(['approval_returned', 'ours', 'put_right']);
    // The manager sent it, so somebody else records the answer.
    expect(await said(ours.authority)).toEqual(['with_authority', 'others', null]);
    expect(await said(ours.notStarted)).toEqual(['flow_to_start', 'ours', 'start_flow']);
    expect(await said(ours.toFile)).toEqual(['papers_to_file', 'ours', 'file_papers']);
    expect(await said(ours.asked)).toEqual(['customer_asked', 'others', null]);
    expect(await said(ours.notSent)).toEqual(['papers_missing', 'ours', null]);
    expect(await said(ours.booked)).toEqual(['visit_booked', 'others', null]);
    expect(await said(ours.proposed)).toEqual(['visit_to_confirm', 'ours', 'confirm_visit']);
    expect(await said(ours.fill)).toEqual(['check_to_fill', 'ours', 'open']);
    expect(await said(ours.ready)).toEqual(['step_ready', 'ours', 'complete']);
    expect(await said(ours.held)).toEqual(['on_hold', 'held', 'resume']);
    // An ended project waits for nothing.
    expect(await waitOf(manager, completed)).toBeNull();
    expect(await waitOf(manager, cancelled)).toBeNull();
  });

  it('the seller of each hears the same, in one word, with the same step and the same visit', async () => {
    // The dealer's owner is the seller of an order with no lead; the customer of each is the manager's.
    const seller = principalFor('store_manager', [E], { id: manager.id });
    const words: Record<string, string | null | undefined> = {};
    for (const [name, p] of Object.entries(ours)) {
      if (p === ours.converters) continue;
      const wait = await waitOf(manager, p);
      const { projects } = await asPrincipal(seller, (ctx) =>
        readSoldProjects(ctx, { entityId: E, orderId: p.order }),
      );
      expect(projects, name).toHaveLength(1);
      expect(projects[0]?.step, name).toEqual(wait?.step);
      expect(projects[0]?.waitsFor, name).toBe(wait === null ? null : soldWord(wait.waiting));
      words[name] = projects[0]?.waitsFor;
    }
    expect(words).toEqual({
      late: 'visit_to_arrange',
      goods: 'goods',
      toSign: 'check',
      sentBack: 'our_papers',
      authority: 'electricity_company',
      notStarted: 'subsidy_start',
      toFile: 'our_papers',
      asked: 'customer_papers',
      notSent: 'customer_papers',
      booked: 'visit',
      proposed: 'visit_to_arrange',
      fill: 'check',
      ready: 'next_step',
      held: 'held',
    });
    for (const p of [completed, cancelled]) {
      const { projects } = await asPrincipal(seller, (ctx) =>
        readSoldProjects(ctx, { entityId: E, orderId: p.order }),
      );
      expect(projects[0]).toMatchObject({ waitsFor: null, step: null, nextVisitOn: null });
    }
  });

  it('carries what the sentence names', async () => {
    expect((await waitOf(gm, ours.authority))?.waiting).toMatchObject({
      action: 'record_answer',
      own: false,
      gate: 'feasibility',
      handedInOn: '2026-11-20',
      by: expect.stringMatching(/^board project_manager/) as unknown,
    });
    expect((await waitOf(manager, ours.authority))?.waiting.own).toBe(true);
    expect((await waitOf(manager, ours.sentBack))?.waiting.reason).toBe('The bill is not clear');
    expect((await waitOf(manager, ours.toFile))?.waiting.toFile).toBe(2);
    expect((await waitOf(manager, ours.asked))?.waiting.papers).toEqual(['agreement']);
    expect((await waitOf(manager, ours.notSent))?.waiting.askOutcome).toBe('no_consent');
    expect((await waitOf(manager, ours.goods))?.waiting.goods).toBe('waiting');
    expect((await waitOf(manager, ours.held))?.waiting.reason).toBe('The customer is travelling');
    const booked = await waitOf(manager, ours.booked);
    expect(booked?.waiting.visit).toMatchObject({ state: 'confirmed' });
    expect(booked?.waiting.visit?.who).toMatch(/^board field_engineer/);
    expect(booked?.nextVisit).toEqual(booked?.waiting.visit);
    expect(booked).toMatchObject({
      village: VILLAGE,
      customerName: expect.stringMatching(/^Board customer/) as unknown,
    });
  });

  it('where it stands, how long, and late only where a limit exists', async () => {
    expect(await waitOf(manager, ours.ready)).toMatchObject({
      step: { key: 'install', title: 'Board install', number: 2, total: 2 },
      daysWaited: 3,
      late: false,
    });
    expect(await waitOf(manager, ours.late)).toMatchObject({
      step: { key: 'install', number: 1, total: 2 },
      daysWaited: 20,
      late: true,
      daysLate: 13,
    });
    expect(await waitOf(manager, ours.sentBack)).toMatchObject({
      step: { key: 'feasibility', title: null, number: 4, total: 10 },
      daysWaited: 40,
      late: false,
      daysLate: 0,
    });
  });

  it('the engineer on it reads the same with fewer buttons; a stranger and another company nothing', async () => {
    expect((await waitOf(engineer, ours.toSign))?.waiting).toMatchObject({
      kind: 'check_to_sign',
      own: true,
      action: null,
    });
    expect((await waitOf(engineer, ours.fill))?.waiting.action).toBe('open');
    expect((await waitOf(engineer, ours.late))?.waiting.action).toBeNull();
    expect((await waitOf(accounts, ours.toFile))?.waiting).toMatchObject({
      kind: 'papers_to_file',
      action: null,
    });
    for (const [who, p] of [
      [strangerEngineer, ours.late],
      [converter, ours.late],
      [engineer, ours.converters],
      [engineer, completed],
    ] as const) {
      await expect(waitOf(who, p)).rejects.toMatchObject({ code: 'not_found' });
    }
    await expect(waitOf(otherManager, ours.late)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(waitOf(otherManager, ours.late, 1)).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('the views of /projects', () => {
  const ATTENTION = () =>
    ids(
      ours.late,
      ours.toSign,
      ours.sentBack,
      ours.notStarted,
      ours.toFile,
      ours.notSent,
      ours.proposed,
      ours.fill,
      ours.ready,
      ours.converters,
    );
  const GOING = () =>
    [...ATTENTION(), ...ids(ours.goods, ours.authority, ours.asked, ours.booked)].sort();

  it('Needs attention is our turn or late, the most days late first, then the longest waiting', async () => {
    const page = await board(gm, { view: 'attention' });
    expect(idsOf(page.rows)).toEqual(ATTENTION());
    expect(page.rows[0]?.id).toBe(ours.late.id);
    expect(page.rows[1]?.id).toBe(ours.sentBack.id);
    const days = page.rows.slice(1).map((r) => r.daysWaited);
    expect(days).toEqual([...days].sort((a, b) => b - a));
    expect(page.held).toEqual([]);
  });

  it('Going on is every active project, with those on hold beside its first page', async () => {
    const page = await board(gm);
    expect(idsOf(page.rows)).toEqual(GOING());
    expect(idsOf(page.held)).toEqual(ids(ours.held));
    expect(page.heldCursor).toBeNull();
    expect(idsOf((await board(gm, { view: 'held' })).rows)).toEqual(ids(ours.held));
  });

  it('a page at a time is the whole list, once each and in order', async () => {
    for (const view of ['attention', 'going', 'held']) {
      const whole = (await board(executive, { view, limit: 100 })).rows.map((r) => r.id);
      expect((await everyPage(executive, { view })).map((r) => r.id)).toEqual(whole);
    }
  });

  it.each([
    ['an Executive over four companies', () => executive, 4],
    ['a General Manager', () => gm, 1],
    ['a Project Manager', () => manager, 1],
    ['Accounts', () => accounts, 1],
  ] as const)(
    'the counts and the lanes are those of the lists behind them: %s',
    async (_, who, companies) => {
      const all = await board(who(), { limit: 100 });
      const attention = await everyPage(who(), { view: 'attention' });
      const finished = await asPrincipal(who(), (ctx) => listFinishedProjects(ctx, { q: VILLAGE }));
      expect(all.counts).toMatchObject({
        attention: attention.length,
        going: all.rows.length + all.held.length,
        held: all.held.length,
        finished: finished.items.length,
      });
      expect(all.rows).toHaveLength(GOING().length + (companies === 4 ? 3 : 0));
      expect(new Set(all.rows.map((r) => r.entityId)).size).toBe(companies);
      // Every lane opens a list of as many projects, as many of them late.
      expect(all.lanes.reduce((n, l) => n + l.count, 0)).toBe(all.rows.length);
      expect(all.lanes.filter((l) => l.flow === 'surya_ghar' && l.key !== null)).toHaveLength(10);
      for (const lane of all.lanes) {
        const opened = await board(who(), {
          flow: lane.flow,
          ...(lane.key === null ? { noStep: true } : { step: lane.key }),
          limit: 100,
        });
        expect(opened.rows, lane.key ?? 'no step').toHaveLength(lane.count);
        expect(opened.rows.filter((r) => r.late)).toHaveLength(lane.late);
        // The lanes stay whole while the list is of one.
        expect(opened.lanes).toEqual(all.lanes);
        expect(opened.counts.going).toBe(opened.rows.length + opened.held.length);
      }
      // By step names the first of each lane, as its list has them, and counts the rest.
      const steps = await board(who(), { view: 'steps' });
      expect(steps.lanes).toEqual(all.lanes);
      for (const lane of all.lanes) {
        const inLane = (r: ProjectBoardRowDto) => r.flow === lane.flow && r.step.key === lane.key;
        expect(idsOf(steps.rows.filter(inLane)), lane.key ?? 'no step').toEqual(
          idsOf(all.rows.filter(inLane).slice(0, 3)),
        );
      }
      expect(all.lanes.find((l) => l.key === null)).toMatchObject({ flow: 'surya_ghar', count: 1 });
      expect(all.lanes.every((l) => l.flow === 'standard' || l.late === 0)).toBe(true);
      const contracts = await asPrincipal(who(), (ctx) => listContracts(ctx, { limit: 100 }));
      if (contracts.nextCursor === null) {
        expect(all.counts.contracts).toBe(contracts.items.length);
      }
    },
  );

  it('a company chosen narrows every view; one outside the request is refused', async () => {
    const page = await board(executive, { entityId: 3 });
    expect(idsOf(page.rows)).toEqual(ids(elsewhere.get(3)));
    await expect(board(gm, { entityId: 1 })).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      asPrincipal(gm, (ctx) => listFinishedProjects(ctx, { entityId: 1 })),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      asPrincipal(gm, (ctx) => listContracts(ctx, { entityId: 1 })),
    ).rejects.toMatchObject({ code: 'forbidden' });
    expect(idsOf((await board(otherManager)).rows)).toEqual(ids(elsewhere.get(1)));
  });

  it('a person with only their own reads those, with no lanes and no contracts', async () => {
    const mine = await board(engineer);
    expect(idsOf(mine.rows)).toEqual(ids(ours.late, ours.goods, ours.toSign, ours.fill));
    expect(mine.lanes).toEqual([]);
    expect(mine.counts).toEqual({
      attention: 3,
      going: 4,
      held: 0,
      finished: 1,
      contracts: null,
    });
    expect(idsOf((await board(converter)).rows)).toEqual(ids(ours.converters));
    const finished = await asPrincipal(engineer, (ctx) => listFinishedProjects(ctx, {}));
    expect(idsOf(finished.items)).toEqual(ids(cancelled));
    await expect(asPrincipal(engineer, (ctx) => listContracts(ctx, {}))).rejects.toMatchObject({
      code: 'forbidden',
    });
    const nobody = await board(strangerEngineer, { q: undefined });
    expect(nobody).toMatchObject({ rows: [], held: [], counts: { attention: 0, going: 0 } });
    // No row of theirs says anything of money.
    expect(JSON.stringify(mine)).not.toMatch(/cost|margin|rate|profit|revenue/i);
  });

  it('a role that reads no project is refused', async () => {
    const store = principalFor('store_manager', [E], { id: strangerEngineer.id });
    await expect(board(store)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(waitOf(store, ours.late)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(asPrincipal(store, (ctx) => listProjectBoardPeople(ctx))).rejects.toMatchObject({
      code: 'forbidden',
    });
  });

  it('finds by village, by number and by kind, person and step, and nothing for a strange word', async () => {
    const [row] = (await board(gm, { step: 'dispatch' })).rows;
    expect(row?.id).toBe(ours.goods.id);
    expect(idsOf((await board(gm, { q: row?.projectNo })).rows)).toEqual(ids(ours.goods));
    expect(idsOf((await board(gm, { segment: 'residential_rooftop' })).rows)).toEqual(
      ids(ours.sentBack, ours.authority, ours.notStarted, ours.asked, ours.notSent),
    );
    expect(idsOf((await board(gm, { personId: engineer.id })).rows)).toEqual(
      ids(ours.late, ours.goods, ours.toSign, ours.fill),
    );
    expect(idsOf((await board(gm, { personId: converter.id })).rows)).toEqual(ids(ours.converters));
    const none = await board(gm, { q: `zz ${testTag(9)} zz` });
    expect(none).toMatchObject({ rows: [], counts: { attention: 0, going: 0, finished: 0 } });
    await expect(board(gm, { cursor: 'not-a-cursor' })).rejects.toMatchObject({
      code: 'validation_failed',
    });
  });

  it('names the people of the projects going on, of one’s own for an engineer', async () => {
    const all = await asPrincipal(gm, (ctx) => listProjectBoardPeople(ctx));
    expect(all.people.map((p) => p.id)).toEqual(
      expect.arrayContaining([manager.id, engineer.id, converter.id]),
    );
    // Each person once; two people may bear one name.
    const ids = all.people.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    const mine = await asPrincipal(engineer, (ctx) => listProjectBoardPeople(ctx));
    expect(mine.people.map((p) => p.id).sort()).toEqual([engineer.id, manager.id].sort());
    expect(await asPrincipal(strangerEngineer, (ctx) => listProjectBoardPeople(ctx))).toEqual({
      people: [],
    });
  });
});

describe('Finished and Maintenance contracts', () => {
  it('completed and cancelled together, the newest first, with a cancelled one’s reason', async () => {
    const read = (input: Record<string, unknown>) =>
      asPrincipal(gm, (ctx) => listFinishedProjects(ctx, { q: VILLAGE, ...input }));
    const all = await read({});
    expect(all.items.map((r) => [r.id, r.state, r.cancelReason])).toEqual([
      [cancelled.id, 'cancelled', 'The site is not fit'],
      [completed.id, 'completed', null],
    ]);
    const first = await read({ limit: 1 });
    expect(first.items.map((r) => r.id)).toEqual([cancelled.id]);
    const second = await read({ limit: 1, cursor: first.nextCursor });
    expect(second.items.map((r) => r.id)).toEqual([completed.id]);
    expect(second.nextCursor).toBeNull();
  });

  it('contracts open on due or ended, the soonest end first, across the companies', async () => {
    const all: string[] = [];
    const days: string[] = [];
    let cursor: string | undefined;
    do {
      const at = cursor;
      const page = await asPrincipal(executive, (ctx) =>
        listContracts(ctx, { limit: 1, ...(at === undefined ? {} : { cursor: at }) }),
      );
      all.push(...page.items.map((r) => r.projectId));
      days.push(...page.items.map((r) => r.endsOn));
      cursor = page.nextCursor ?? undefined;
    } while (cursor !== undefined);
    expect(days).toEqual([...days].sort());
    expect(new Set(all).size).toBe(all.length);
    expect(all).toEqual(expect.arrayContaining([elsewhere.get(1)?.id, completed.id]));
    expect(all).not.toContain(cancelled.id);
    const live = await asPrincipal(gm, (ctx) => listContracts(ctx, { state: 'active' }));
    expect(live.items.map((r) => r.projectId)).toContain(cancelled.id);
    expect(live.items.every((r) => r.entityId === E)).toBe(true);
  });
});

describe('a project’s papers', () => {
  let p: Made;
  let identity: string;
  const papers = (who: Principal, of: Made = p, entityId = E) =>
    asPrincipal(who, (ctx) => readProjectPapers(ctx, { entityId, projectId: of.id }));

  beforeAll(async () => {
    p = await project({ flow: 'surya_ghar', stage: 'survey', on: [engineer.id] });
    identity = await paper(p, 'identity_proof');
    await paper(p, 'electricity_bill', 'electricity_bill', false);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`insert into identity_documents (id, entity_id, account_id, document_id, kind, last4, masked_file_id, created_by)
          values (${newId()}, ${E}, ${p.account}, ${identity}, 'aadhaar', '4321', ${newId()}, ${manager.id})`;
      }),
    );
  });
  afterAll(async () => {
    await asMigrator((m) => m`delete from identity_documents where document_id = ${identity}`);
  });

  it('what is needed now, what is filed with the customer’s own, and what comes later', async () => {
    const read = await papers(manager);
    expect(read.stepKey).toBe('survey');
    expect(read.neededNow.map((n) => n.requirementKey).sort()).toEqual([
      'property_papers',
      'site_photos',
    ]);
    expect(read.neededLater[0]).toEqual({
      requirementKey: 'sanctioned_load_letter',
      stepKey: 'feasibility',
    });
    expect(read.neededLater.every((n) => n.stepKey !== 'survey')).toBe(true);
    expect([...(read.missingOf.survey ?? [])].sort()).toEqual(['property_papers', 'site_photos']);
    const bill = read.filed.find((f) => f.requirementKey === 'electricity_bill');
    expect(bill).toMatchObject({ ofProject: false, sensitive: false, lastFour: [] });
    expect(bill?.filedBy).toMatch(/^board project_manager/);
    expect(read.filed.find((f) => f.documentId === identity)).toMatchObject({
      ofProject: true,
      sensitive: true,
      lastFour: [{ kind: 'aadhaar', lastFour: '4321' }],
    });
    expect(read).toMatchObject({ filedUnseen: [], asks: {}, toFile: 0 });
  });

  it('an identity paper is said to be filed, and no more, without documents.sensitive.read', async () => {
    // An engineer on the project opens the papers of customers they own only, so of none here.
    for (const [who, seen, unseen] of [
      [gm, ['electricity_bill'], ['identity_proof']],
      [engineer, [], ['electricity_bill', 'identity_proof']],
    ] as const) {
      const read = await papers(who);
      expect(read.filed.map((f) => f.requirementKey)).toEqual(seen);
      expect([...read.filedUnseen].sort()).toEqual(unseen);
      expect(JSON.stringify(read)).not.toContain('4321');
      expect(JSON.stringify(read)).not.toContain(identity);
    }
  });

  it('a paper two steps ask for stands once, and an ask for either names it', async () => {
    const both = await project({ flow: 'surya_ghar', stage: 'survey' });
    const row = newId();
    await asMigrator(
      (m) => m`
        insert into document_requirements (id, entity_id, flow, step_key, requirement_key, mandatory,
                                           accepted_kinds, position, active)
        select ${row}, entity_id, flow, 'agreement', requirement_key, true, accepted_kinds, 90, true
          from document_requirements
         where entity_id = ${E} and flow = 'surya_ghar' and step_key = 'survey'
           and requirement_key = 'electricity_bill'`,
    );
    try {
      const read = await papers(manager, both);
      const listed = [...read.neededNow, ...read.neededLater].filter(
        (n) => n.requirementKey === 'electricity_bill',
      );
      expect(listed.map((n) => n.stepKey)).toEqual(['survey']);
      expect(read.missingOf.survey).toContain('electricity_bill');
      expect(read.missingOf.agreement).toEqual(['agreement', 'electricity_bill']);
    } finally {
      await asMigrator((m) => m`delete from document_requirements where id = ${row}`);
    }
  });

  it('a paper only another kind of project’s step asks for is not said to be filed', async () => {
    const short = await project({ steps: ['install', 'handover'] });
    expect(await papers(manager, short)).toMatchObject({
      neededNow: [],
      neededLater: [],
      filed: [],
      filedUnseen: [],
    });
  });

  it('today’s ask and what waits to be filed; nothing is needed once a project has ended', async () => {
    expect(await papers(manager, ours.asked)).toMatchObject({
      stepKey: 'agreement',
      asks: { agreement: { askedToday: true, outcome: 'queued' } },
    });
    // An ask for the papers of a step to come is kept beside that step, one for a step without
    // missing papers is not.
    const early = await project({ flow: 'surya_ghar', stage: 'survey', since: 4 });
    await askFor(early, 'agreement', ['agreement'], 'no_consent');
    await askFor(early, 'load_enhancement', ['agreement'], 'queued');
    expect((await papers(manager, early)).asks).toEqual({
      agreement: {
        askedAt: expect.any(String) as string,
        askedToday: true,
        outcome: 'no_consent',
      },
    });
    expect((await papers(manager, ours.toFile)).toFile).toBe(2);
    expect(await papers(manager, cancelled)).toMatchObject({
      stepKey: null,
      neededNow: [],
      neededLater: [],
    });
  });

  it('is not found to a stranger, and refused for another company', async () => {
    await expect(papers(strangerEngineer)).rejects.toMatchObject({ code: 'not_found' });
    await expect(papers(converter)).rejects.toMatchObject({ code: 'not_found' });
    await expect(papers(otherManager)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(papers(otherManager, p, 1)).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('who files a project’s papers', () => {
  let theirs: Made;
  let own: Made;

  beforeAll(async () => {
    theirs = await project({ flow: 'surya_ghar', stage: 'survey', on: [engineer.id] });
    own = await project({
      flow: 'surya_ghar',
      stage: 'survey',
      on: [engineer.id],
      customer: engineer.id,
    });
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        for (const p of [theirs, own]) {
          await tx`insert into document_intakes (id, entity_id, request_id, project_id, account_id, thread_id,
                     message_id, source_file_id, state, sender_is_customer, masked_file_id, classified_at, created_by)
            values (${newId()}, ${E}, ${newId()}, ${p.id}, ${p.account}, ${newId()}, ${newId()},
                    ${newId()}, 'masked', true, ${newId()}, now(), ${manager.id})`;
        }
      }),
    );
  });

  it('says so to whoever the filing’s own read answers, and to nobody else', async () => {
    // What the company asks for is its setting: every paper that only identity or bank ones answer.
    const closed = await asMigrator(
      (m) => m<{ key: string }[]>`
        select requirement_key as key from document_requirements
         where entity_id = ${E} and flow = 'surya_ghar' and active and mandatory
         group by requirement_key
        having bool_and(accepted_kinds <@ array['identity_proof', 'bank_proof'])
         order by requirement_key`,
    );
    expect(closed.map((r) => r.key)).toContain('identity_proof');
    for (const [who, p, may] of [
      [manager, theirs, true],
      [gm, theirs, true],
      [accounts, theirs, true],
      [engineer, theirs, false],
      [engineer, own, true],
    ] as const) {
      const read = await asPrincipal(who, (ctx) =>
        readProjectPapers(ctx, { entityId: E, projectId: p.id }),
      );
      expect(read.mayFile, `${who.roleKey} ${String(may)}`).toBe(may);
      // An identity or bank paper is filed by whoever also reads them, as the command has it.
      expect([...read.fileElsewhere].sort(), who.roleKey).toEqual(
        hasGrant(who.permissions, 'documents.sensitive.read', 'own')
          ? []
          : closed.map((r) => r.key),
      );
      const filing = asPrincipal(who, (ctx) =>
        missingDocuments(ctx.tx, {
          entityId: E,
          accountId: p.account,
          projectId: null,
          flow: 'surya_ghar',
          stepKey: 'survey',
        }),
      );
      if (may) await expect(filing).resolves.toContain('site_photos');
      else await expect(filing).rejects.toThrow();
    }
  });

  it('offers the papers that came in to the customer’s owner, not to whoever is on the project', async () => {
    const said = async (who: Principal, p: Made) => {
      const row = await waitOf(who, p);
      return [row?.waiting.kind, row?.waiting.action];
    };
    expect(await said(engineer, theirs)).toEqual(['papers_to_file', null]);
    expect(await said(engineer, own)).toEqual(['papers_to_file', 'file_papers']);
    expect(await said(manager, theirs)).toEqual(['papers_to_file', 'file_papers']);
    const rows = (await board(engineer)).rows;
    expect(rows.find((r) => r.id === theirs.id)?.waiting.action).toBeNull();
    expect(rows.find((r) => r.id === own.id)?.waiting.action).toBe('file_papers');
  });

  it('site photos may come with the survey until it is sent in, or the project stops', async () => {
    const open = async (p: Made) =>
      (
        await asPrincipal(engineer, (ctx) =>
          readProjectPapers(ctx, { entityId: E, projectId: p.id }),
        )
      ).surveyOpen;
    expect(await open(theirs)).toBe(true);
    expect(await open(cancelled)).toBe(false);
    const survey = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`insert into surveys (id, entity_id, project_id, kind, answers_json, state, engineer_id,
                   submitted_at, submitted_by, created_by)
          values (${survey}, ${E}, ${theirs.id}, 'rooftop', '{}'::jsonb, 'submitted', ${engineer.id}, now(),
                  ${engineer.id}, ${engineer.id})`;
      }),
    );
    try {
      expect(await open(theirs)).toBe(false);
    } finally {
      await asMigrator((m) => m`delete from surveys where id = ${survey}`);
    }
  });
});

describe('what is over asks nothing, and what is not here is not said to be', () => {
  it('a visit kept for a step done or a stage passed; one for a step to come still asks', async () => {
    const pump = await project({ steps: ['survey', 'install', 'handover'], done: 1 });
    await visitTo(pump, daysAgo(1), 'done');
    const survey = await asMigrator(
      (m) => m<{ id: string }[]>`
        select id from project_milestones where project_id = ${pump.id} and state = 'done'`,
    );
    await visitTo({ ...pump, step: survey[0]?.id }, inDays(2), 'proposed');
    const rooftop = await project({ flow: 'surya_ghar', stage: 'installation', since: 3 });
    await paper(rooftop, 'commissioning_report');
    await visitTo(rooftop, daysAgo(1), 'done', 'installation');
    await visitTo(rooftop, inDays(2), 'proposed', 'survey');
    for (const p of [pump, rooftop]) {
      const row = await waitOf(manager, p);
      expect(row?.waiting.kind).toBe('step_ready');
      // The visit itself is not hidden.
      expect(row?.nextVisit).toMatchObject({ state: 'proposed' });
    }
    await visitTo(rooftop, inDays(3), 'proposed', 'net_metering');
    expect((await waitOf(manager, rooftop))?.waiting.kind).toBe('visit_to_confirm');
    await visitTo({ ...pump, step: pump.step }, inDays(3), 'proposed');
    expect((await waitOf(manager, pump))?.waiting.kind).toBe('visit_to_confirm');
  });

  it('an order partly delivered still waits for its goods; the whole of it has arrived', async () => {
    const p = await project({ steps: ['dispatch', 'install'] });
    const dispatch = newId();
    const orderIs = (state: string) =>
      asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`update sales_orders set state = ${state} where id = ${p.order}`;
        }),
      );
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`insert into dispatches (id, entity_id, from_warehouse_id, dispatch_no, kind, sales_order_id, state,
                   consignment_value, departed_at, delivered_at, arrival_photo_file_id, created_by)
          values (${dispatch}, ${E}, ${newId()}, 990100, 'delivery', ${p.order}, 'delivered', 1,
                  now(), now(), ${newId()}, ${manager.id})`;
      }),
    );
    try {
      await orderIs('partially_dispatched');
      expect((await waitOf(manager, p))?.waiting).toMatchObject({
        kind: 'goods',
        goods: 'waiting',
      });
      await orderIs('dispatched');
      expect((await waitOf(manager, p))?.waiting.kind).not.toBe('goods');
    } finally {
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`delete from dispatches where id = ${dispatch}`;
        }),
      );
    }
  });

  it('the feasibility asks for the load before its papers are sent', async () => {
    const p = await project({ flow: 'surya_ghar', stage: 'feasibility', since: 3 });
    expect((await waitOf(manager, p))?.waiting).toMatchObject({
      kind: 'papers_missing',
      action: 'file_missing',
      fromCustomer: [],
    });
    await paper(p, 'sanctioned_load_letter');
    expect((await waitOf(manager, p))?.waiting).toMatchObject({
      kind: 'load_missing',
      action: 'enter_load',
    });
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update subsidy_applications set sanctioned_load_kw = 5 where project_id = ${p.id}`;
      }),
    );
    expect((await waitOf(manager, p))?.waiting.kind).toBe('approval_to_send');
  });
});

describe('the people a project can be given to', () => {
  const staff = (who: Principal, p: Made, input: Record<string, unknown> = {}, entityId = E) =>
    asPrincipal(who, (ctx) => listProjectStaff(ctx, { entityId, projectId: p.id, ...input }));

  it('engineers first, then by name, each with the other active projects they run or are on', async () => {
    const read = await staff(manager, ours.late, { q: 'board ' });
    const roles = read.people.map((x) => x.roleKey === 'field_engineer');
    expect(roles).toEqual([...roles].sort((a, b) => Number(b) - Number(a)));
    const count = async (id: string) => {
      const [row] = await asMigrator(
        (m) => m<{ n: number }[]>`
          select count(*)::int as n from projects p
           where p.entity_id = ${E} and p.state = 'active' and p.id <> ${ours.late.id}
             and (p.owner_id = ${id} or exists (select 1 from project_assignments a
                                                  where a.project_id = p.id and a.person_id = ${id}))`,
      );
      return row?.n;
    };
    for (const who of [engineer, manager, converter, strangerEngineer]) {
      expect(read.people.find((x) => x.id === who.id)?.projects).toBe(await count(who.id));
    }
    // The engineer is on this one, which is not one of their others.
    const elsewhere = await staff(manager, ours.fill, { q: 'board ' });
    const other = await staff(manager, ours.booked, { q: 'board ' });
    const of = (from: typeof read) => from.people.find((x) => x.id === engineer.id)?.projects ?? 0;
    expect(of(other)).toBe(of(elsewhere) + 1);
    expect(read.people.some((x) => x.id === otherManager.id)).toBe(false);
    expect(read.visitDay).toBeNull();
    expect(read.people.every((x) => x.away === null)).toBe(true);
  });

  it('marks who is away on the day of the next visit, for a reader of the schedule', async () => {
    const day = (at: Date) =>
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(at);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind, created_by)
          values (${newId()}, ${E}, ${engineer.id}, ${new Date(inDays(2).getTime() - 3_600_000)},
                  ${inDays(2)}, 'leave', ${manager.id})`;
      }),
    );
    const read = await staff(manager, ours.booked, { q: 'board field' });
    expect(read.visitDay).toBe(day(inDays(2)));
    expect(read.people.find((x) => x.id === engineer.id)?.away).toBe(true);
    expect(read.people.find((x) => x.id === strangerEngineer.id)?.away).toBe(false);
    // Not on the day of another visit, and not said to one who does not read the schedule.
    const later = await staff(manager, ours.proposed, { q: 'board field' });
    expect(later.people.find((x) => x.id === engineer.id)?.away).toBe(false);
    const noSchedule: Principal = {
      ...manager,
      permissions: manager.permissions.filter((g) => g.key !== 'projects.schedule.write'),
    };
    const unsaid = await staff(noSchedule, ours.booked, { q: 'board field' });
    expect(unsaid.people.every((x) => x.away === null)).toBe(true);
  });

  it('is for whoever writes the company’s projects, for a project they read', async () => {
    for (const who of [engineer, converter, accounts, otherManager]) {
      await expect(staff(who, ours.late)).rejects.toMatchObject({ code: 'forbidden' });
    }
    await expect(staff(otherManager, ours.late, {}, 1)).rejects.toMatchObject({
      code: 'not_found',
    });
  });
});

describe('through the read pool', () => {
  it('answers as app_user does', async () => {
    const input = { view: 'going', q: VILLAGE, limit: 100 };
    const read = await executeQuery(gm, { entityIds: [E] }, (ctx) =>
      readProjectBoard(ctx, input, NOW),
    );
    expect(idsOf(read.rows)).toEqual(idsOf((await board(gm, { limit: 100 })).rows));
  });
});
