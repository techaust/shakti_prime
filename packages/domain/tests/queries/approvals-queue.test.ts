import {
  type ApprovalsQueueDto,
  type ApprovalsRowDto,
  isStaffRole,
  newId,
  type Principal,
  type RoleKey,
  ROLE_KEYS,
} from '@shakti/contracts';
import {
  ALL_ENTITY_IDS,
  asMigrator,
  asPrincipalOn,
  closeDb,
  createTestUser,
  forbiddenFields,
  principalFor,
  SWEEP_POOLS,
  testTag,
  tierId,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readApprovalsQueue, readPaperToCheck } from '../../src/queries/projects/approvals-queue';
import { readProjectBoard } from '../../src/queries/projects/project-board';

// Papers and approvals (docs/runs/phase7/vs-visits.md, points 11 to 13): the one queue over the
// companies chosen, as every seeded role in its own company, in another and in several, on both
// pools; a paper beside its form. One village names this file's projects, so a search by it finds
// these and no other suite's.
const E = 2;
const VILLAGE = `Queuepur ${testTag(8)}`;
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
type Pool = (typeof SWEEP_POOLS)[number];

let manager: Principal;
let gm: Principal;
let engineer: Principal;
let colleague: Principal;
let executive: Principal;

interface Made {
  id: string;
  account: string;
  entityId: number;
  step: string;
}
const made: Made[] = [];
const orders: string[] = [];

interface Spec {
  entityId?: number;
  state?: 'active' | 'on_hold' | 'completed';
  /** A pump project standing at this step, or a rooftop at this stage. */
  step?: string;
  stage?: string;
  /** Days since the stage was reached. */
  since?: number;
  /** The load is not entered on the application yet. */
  noLoad?: boolean;
  /** Whose customer it is in the company; nobody's when not said. */
  customerOf?: string;
  gate?: { state: 'submitted' | 'rejected'; by?: string; reason?: string; handedInOn?: string };
  on?: string[];
}

/** A project with its order, customer and site, at a step or a stage, written as the migrator. */
async function project(spec: Spec): Promise<Made> {
  const entityId = spec.entityId ?? E;
  const [id, account, site, order, step] = [newId(), newId(), newId(), newId(), newId()];
  const rooftop = spec.stage !== undefined;
  const state = spec.state ?? 'active';
  const since = daysAgo(spec.since ?? 1);
  const by = manager.id;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'farm', ${`Queue customer ${testTag(6)}`}, ${by})`;
      if (spec.customerOf !== undefined) {
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${newId()}, ${account}, ${entityId}, ${spec.customerOf}, ${by})`;
      }
      await tx`insert into customer_sites (id, account_id, type, village, created_by)
        values (${site}, ${account}, 'borewell', ${VILLAGE}, ${by})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total, round_off,
                 grand_total, confirmed_at, confirmed_by, created_by)
        values (${order}, ${entityId}, ${`APQ/SO/${id.slice(-10)}`}, '2098-99', ${account}, 'farm',
                ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(), ${by}, ${by})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id, segment,
                 scheme, flow, state, hold_reason, owner_id, created_by, created_at, state_changed_at)
        values (${id}, ${entityId}, ${`APQ/PRJ/${id.slice(-10)}`}, '2098-99', ${order}, ${account}, ${site},
                ${rooftop ? 'residential_rooftop' : 'farmer_pumps'}, ${rooftop ? 'pm_surya_ghar' : 'none'},
                ${rooftop ? 'surya_ghar' : 'standard'}, ${state}, ${state === 'on_hold' ? 'waits' : null},
                ${by}, ${by}, ${since}, ${since})`;
      for (const person of spec.on ?? []) {
        await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
          values (${newId()}, ${entityId}, ${id}, ${person}, ${by})`;
      }
      if (!rooftop) {
        await tx`insert into project_milestones (id, entity_id, project_id, position, key, title, state, done_at, done_by)
          values (${step}, ${entityId}, ${id}, 1, ${spec.step ?? 'install'}, 'Queue step',
                  ${state === 'completed' ? 'done' : 'open'}, ${state === 'completed' ? since : null},
                  ${state === 'completed' ? by : null})`;
        return;
      }
      const application = newId();
      await tx`insert into subsidy_applications (id, entity_id, project_id, state, state_changed_at,
                 sanctioned_load_kw, created_by)
        values (${application}, ${entityId}, ${id}, ${spec.stage ?? ''}, ${since},
                ${spec.noLoad === true ? null : 5}, ${by})`;
      for (const [i, key] of ['portal_registration', 'feasibility', 'net_metering'].entries()) {
        const g = spec.stage === key ? spec.gate : undefined;
        const rejected = g?.state === 'rejected';
        await tx`insert into subsidy_gates (id, entity_id, application_id, project_id, gate, position, state,
                   state_changed_at, submitted_at, submitted_by, handed_in_on, decided_at, decided_by,
                   rejection_reason)
          values (${newId()}, ${entityId}, ${application}, ${id}, ${key}, ${i + 1}, ${g?.state ?? 'pending'},
                  ${since}, ${g ? since : null}, ${g ? (g.by ?? by) : null}, ${g?.handedInOn ?? null},
                  ${rejected ? since : null}, ${rejected ? gm.id : null}, ${g?.reason ?? null})`;
      }
    }),
  );
  const row = { id, account, entityId, step };
  made.push(row);
  orders.push(order);
  return row;
}

/** A paper of the customer filed for the project. */
const filed = (p: Made, requirement: string) =>
  asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into documents (id, entity_id, account_id, project_id, requirement_key, kind, file_id,
                 sensitive, filed_by_kind, filed_by)
        values (${newId()}, ${p.entityId}, ${p.account}, ${p.id}, ${requirement}, ${requirement}, ${newId()},
                false, 'person', ${manager.id})`;
    }),
  );

/** An ask for a paper of the step, `days` ago; it is closed or never went out when so said. */
async function asked(
  p: Made,
  step: string,
  keys: string[],
  days: number,
  outcome: string | null = 'queued',
): Promise<string> {
  const id = newId();
  const queued = outcome === 'queued';
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into document_requests (id, entity_id, project_id, account_id, step_key, requirement_keys,
                 requested_on, requested_at, requested_by, send_outcome, sent_at, thread_id, message_id)
        values (${id}, ${p.entityId}, ${p.id}, ${p.account}, ${step}, ${keys},
                (now() at time zone 'Asia/Kolkata')::date - ${days}::int, ${daysAgo(days)}, ${manager.id},
                ${outcome}, ${outcome === null ? null : daysAgo(days)}, ${queued ? newId() : null},
                ${queued ? newId() : null})`;
    }),
  );
  return id;
}

/** A paper the customer sent, read by the checks unless it is said to be waiting for them. */
async function sent(
  p: Made,
  days: number,
  more: {
    sensitive?: boolean;
    classified?: boolean;
    step?: string;
    kind?: string;
    askedFor?: string[];
  } = {},
): Promise<string> {
  const id = newId();
  const request = await asked(
    p,
    more.step ?? 'agreement',
    more.askedFor ?? ['agreement'],
    days + 20,
  );
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update document_requests set closed_at = now(), close_reason = 'replaced' where id = ${request}`;
      await tx`insert into document_intakes (id, entity_id, request_id, project_id, account_id, thread_id,
                 message_id, source_file_id, state, sender_is_customer, masked_file_id, classified_at,
                 sensitive, suggested_kind, confidence, review_reason, created_by, created_at)
        values (${id}, ${p.entityId}, ${request}, ${p.id}, ${p.account}, ${newId()}, ${newId()}, ${newId()},
                'masked', true, ${newId()}, ${more.classified === false ? null : daysAgo(days)},
                ${more.sensitive ?? false}, ${more.kind ?? null}, ${more.kind === undefined ? null : 0.91},
                'trial', ${manager.id}, ${daysAgo(days)})`;
    }),
  );
  return id;
}

/** A check of the project's step, filled in by somebody. */
async function checked(p: Made, by: string, days: number): Promise<string> {
  const id = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into qc_inspections (id, entity_id, project_id, milestone_id, checklist_id, answers_json,
                 submitted_at, submitted_by)
        values (${id}, ${p.entityId}, ${p.id}, ${p.step}, ${newId()}, '[]'::jsonb, ${daysAgo(days)}, ${by})`;
    }),
  );
  return id;
}

let p: Record<
  | 'returned'
  | 'sentByManager'
  | 'sentByEngineer'
  | 'toSend'
  | 'toSendElse'
  | 'lacking'
  | 'noLoad'
  | 'oursToFile'
  | 'paper'
  | 'sensitive'
  | 'colleagues'
  | 'ended'
  | 'checkEngineer'
  | 'checkManager'
  | 'checkColleague'
  | 'held'
  | 'askedBefore'
  | 'askedToday'
  | 'notSent'
  | 'answered',
  Made
>;
const elsewhere = new Map<number, Made>();
let paperIds: Record<'paper' | 'sensitive' | 'colleagues' | 'ended' | 'reading', string>;

async function person(role: RoleKey, entityIds: number[] = [E]): Promise<Principal> {
  const user = await createTestUser(
    entityIds.map((entityId) => ({ entityId, roleKey: role })),
    { name: `queue ${role} ${testTag(4)}` },
  );
  return principalFor(role, entityIds, { id: user.id });
}

beforeAll(async () => {
  manager = await person('project_manager');
  gm = await person('general_manager');
  engineer = await person('field_engineer');
  colleague = await person('field_engineer');
  executive = await person('executive', [...ALL_ENTITY_IDS]);
  const on = [engineer.id];
  const rejected = { state: 'rejected', reason: 'The bill is not clear' } as const;
  p = {
    returned: await project({ stage: 'feasibility', since: 40, gate: rejected, on }),
    sentByManager: await project({
      stage: 'feasibility',
      since: 30,
      gate: { state: 'submitted', handedInOn: '2026-11-20' },
      on,
    }),
    sentByEngineer: await project({
      stage: 'net_metering',
      since: 25,
      gate: { state: 'submitted', by: engineer.id },
      on,
    }),
    toSend: await project({ stage: 'feasibility', since: 20, on }),
    // A colleague's, ready to send and never this engineer's.
    toSendElse: await project({ stage: 'feasibility', since: 18, on: [colleague.id] }),
    lacking: await project({ stage: 'feasibility', since: 19 }),
    // Its papers are here, and the load they are sent with is not entered.
    noLoad: await project({ stage: 'feasibility', since: 17, noLoad: true, on }),
    // Asked once for a paper that the electricity company gives: nothing is the customer's to send.
    oursToFile: await project({ stage: 'feasibility', since: 16 }),
    // The engineer's own customer; the papers of the others on the project are not theirs to file.
    paper: await project({ on, customerOf: engineer.id }),
    sensitive: await project({ on, customerOf: engineer.id }),
    colleagues: await project({ on: [colleague.id] }),
    ended: await project({ state: 'completed' }),
    checkEngineer: await project({ step: 'commission', on }),
    checkManager: await project({ step: 'commission' }),
    checkColleague: await project({ step: 'commission', on: [engineer.id, colleague.id] }),
    held: await project({ stage: 'feasibility', since: 50, gate: rejected, state: 'on_hold' }),
    askedBefore: await project({ stage: 'agreement', since: 9, on }),
    askedToday: await project({ stage: 'agreement', since: 8 }),
    notSent: await project({ stage: 'agreement', since: 7 }),
    answered: await project({ stage: 'agreement', since: 6 }),
  };
  await filed(p.toSend, 'sanctioned_load_letter');
  await filed(p.toSendElse, 'sanctioned_load_letter');
  await filed(p.noLoad, 'sanctioned_load_letter');
  paperIds = {
    paper: await sent(p.paper, 10, { kind: 'electricity_bill' }),
    sensitive: await sent(p.sensitive, 9, { sensitive: true }),
    colleagues: await sent(p.colleagues, 8),
    ended: await sent(p.ended, 7),
    reading: await sent(p.paper, 11, { classified: false }),
  };
  await checked(p.checkEngineer, engineer.id, 6);
  await checked(p.checkManager, manager.id, 5);
  await checked(p.checkColleague, colleague.id, 4);
  await asked(p.askedBefore, 'agreement', ['agreement'], 3);
  await asked(p.askedToday, 'agreement', ['agreement'], 0, null);
  await asked(p.notSent, 'agreement', ['agreement'], 2, 'no_consent');
  await asked(p.answered, 'agreement', ['agreement'], 2);
  await asked(p.oursToFile, 'feasibility', ['sanctioned_load_letter'], 2);
  await sent(p.answered, 1);
  for (const entityId of [1, 3, 4]) {
    elsewhere.set(
      entityId,
      await project({ entityId, stage: 'feasibility', since: 60 + entityId, gate: rejected }),
    );
  }
});

afterAll(async () => {
  const ids = made.map((x) => x.id);
  const accounts = made.map((x) => x.account);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      for (const table of [
        'document_intakes',
        'document_requests',
        'qc_inspections',
        'subsidy_gates',
        'subsidy_applications',
        'project_assignments',
        'project_milestones',
      ]) {
        await tx`delete from ${tx(table)} where project_id = any(${ids}::uuid[])`;
      }
      await tx`delete from documents where account_id = any(${accounts}::uuid[])`;
      await tx`delete from projects where id = any(${ids}::uuid[])`;
      await tx`delete from sales_orders where id = any(${orders}::uuid[])`;
      await tx`delete from account_entities where account_id = any(${accounts}::uuid[])`;
      await tx`delete from customer_sites where account_id = any(${accounts}::uuid[])`;
      await tx`delete from accounts where id = any(${accounts}::uuid[])`;
    }),
  );
  await closeDb();
});

const queue = (
  who: Principal,
  input: Record<string, unknown> = {},
  pool: Pool = 'app_user',
): Promise<ApprovalsQueueDto> =>
  asPrincipalOn(who, pool, (ctx) => readApprovalsQueue(ctx, { q: VILLAGE, ...input }));

/** Kind, project and button of each row, in the order of the list. */
const said = (rows: readonly ApprovalsRowDto[]) =>
  rows.map((r) => [
    r.kind,
    Object.entries(p).find(([, x]) => x.id === r.projectId)?.[0] ?? `company ${r.entityId}`,
    r.action,
  ]);

const TODO = [
  ['approval_returned', 'returned', 'put_right'],
  ['approval_to_send', 'toSend', 'send'],
  ['approval_to_send', 'toSendElse', 'send'],
  ['paper_to_check', 'paper', 'file_papers'],
  ['paper_to_check', 'sensitive', 'file_papers'],
  ['paper_to_check', 'colleagues', 'file_papers'],
  ['paper_to_check', 'ended', 'file_papers'],
  ['check_to_sign', 'checkEngineer', 'sign_off'],
  ['check_to_sign', 'checkColleague', 'sign_off'],
  ['paper_to_check', 'answered', 'file_papers'],
];
const OTHERS = [
  ['with_authority', 'sentByManager', null],
  ['with_authority', 'sentByEngineer', 'record_answer'],
  ['check_to_sign', 'checkManager', null],
  ['customer_asked', 'askedBefore', 'ask'],
  ['customer_asked', 'askedToday', null],
];
const elsewhereRows = [4, 3, 1].map((id) => ['approval_returned', `company ${id}`, 'put_right']);

describe('the queue of Papers and approvals', () => {
  for (const pool of SWEEP_POOLS) {
    it(`a Project Manager has what to do, the longest waiting first, and never their own (${pool})`, async () => {
      const todo = await queue(manager, {}, pool);
      expect(said(todo.rows)).toEqual(TODO);
      expect(todo.counts).toEqual({ todo: TODO.length, waiting: OTHERS.length });
      const waiting = await queue(manager, { side: 'waiting' }, pool);
      expect(said(waiting.rows)).toEqual(OTHERS);
      expect(waiting.counts).toEqual(todo.counts);
      // What the manager sent and filled in is a colleague's to decide.
      expect(waiting.rows.filter((r) => 'own' in r && r.own).map((r) => r.projectId)).toEqual([
        p.sentByManager.id,
        p.checkManager.id,
      ]);
    });

    it(`a General Manager decides the manager's own, and does not open an identity paper (${pool})`, async () => {
      const todo = await queue(gm, {}, pool);
      expect(said(todo.rows)).toEqual(
        TODO.filter(([, name]) => name !== 'sensitive').toSpliced(7, 0, [
          'check_to_sign',
          'checkManager',
          'sign_off',
        ]),
      );
      const waiting = await queue(gm, { side: 'waiting' }, pool);
      expect(said(waiting.rows)).toEqual([
        ['with_authority', 'sentByManager', 'record_answer'],
        ['with_authority', 'sentByEngineer', 'record_answer'],
        ['paper_to_check', 'sensitive', null],
        ['customer_asked', 'askedBefore', 'ask'],
        ['customer_asked', 'askedToday', null],
      ]);
      expect(waiting.counts).toEqual({ todo: todo.rows.length, waiting: waiting.rows.length });
    });

    it(`an Executive has every company's, and one company's when it is chosen (${pool})`, async () => {
      const all = await queue(executive, {}, pool);
      expect(said(all.rows)).toEqual([
        ...elsewhereRows,
        ...TODO.toSpliced(8, 0, ['check_to_sign', 'checkManager', 'sign_off']),
      ]);
      const one = await queue(executive, { entityId: 3 }, pool);
      expect(said(one.rows)).toEqual([['approval_returned', 'company 3', 'put_right']]);
      expect(one.counts).toEqual({ todo: 1, waiting: 0 });
      const two = await queue({ ...executive, entityIds: [1, 3] }, {}, pool);
      expect(said(two.rows)).toEqual(elsewhereRows.slice(1));
    });

    it(`a Field Engineer has the papers and approvals of their own projects, and what they sent themselves (${pool})`, async () => {
      const todo = await queue(engineer, {}, pool);
      expect(said(todo.rows)).toEqual([
        ['approval_returned', 'returned', 'put_right'],
        ['approval_to_send', 'toSend', 'send'],
        ['paper_to_check', 'paper', 'file_papers'],
      ]);
      const waiting = await queue(engineer, { side: 'waiting' }, pool);
      expect(said(waiting.rows)).toEqual([
        ['with_authority', 'sentByEngineer', null],
        ['paper_to_check', 'sensitive', null],
        ['check_to_sign', 'checkEngineer', null],
        ['customer_asked', 'askedBefore', 'ask'],
      ]);
      expect(waiting.counts).toEqual({ todo: 3, waiting: 4 });
      // The colleague's own project, and nothing of the engineer's.
      expect(said((await queue(colleague, {}, pool)).rows)).toEqual([
        ['approval_to_send', 'toSendElse', 'send'],
      ]);
      // They are on that project, and its customer is not theirs: somebody else files the paper.
      expect(said((await queue(colleague, { side: 'waiting' }, pool)).rows)).toEqual([
        ['paper_to_check', 'colleagues', null],
        ['check_to_sign', 'checkColleague', null],
      ]);
    });

    it(`whoever reads the company's projects and writes their own is offered their own alone (${pool})`, async () => {
      // A role an Executive changed: the policies then show every project, so the queue narrows.
      const reads = (who: Principal): Principal => ({
        ...who,
        permissions: [
          ...who.permissions.filter((g) => g.key !== 'projects.read'),
          { key: 'projects.read', scope: 'entity' },
        ],
      });
      for (const [who, side] of [
        [engineer, 'todo'],
        [engineer, 'waiting'],
        [colleague, 'todo'],
        [colleague, 'waiting'],
      ] as const) {
        expect(said((await queue(reads(who), { side }, pool)).rows)).toEqual(
          said((await queue(who, { side }, pool)).rows),
        );
      }
      await expect(
        asPrincipalOn(reads(engineer), pool, (ctx) =>
          readPaperToCheck(ctx, { entityId: E, intakeId: paperIds.colleagues }),
        ),
      ).rejects.toMatchObject({ code: 'not_found' });
    });

    it(`every seeded role: whole, one's own, or refused; and another company's is never read (${pool})`, async () => {
      const whole = new Set<RoleKey>(['executive', 'general_manager', 'project_manager']);
      for (const role of ROLE_KEYS) {
        const [mine, theirs] = isStaffRole(role)
          ? [await person(role), await person(role, [1])]
          : [principalFor(role, [E]), principalFor(role, [1])];
        const answer = (who: Principal, input = {}) =>
          queue(who, input, pool).then(
            (r) => r.counts.todo,
            (e: unknown) => (e as { code?: string }).code,
          );
        const here = await answer(mine);
        const there = await answer(theirs);
        const across = await answer(theirs, { entityId: E });
        if (whole.has(role)) {
          expect({ role, here, there }).toEqual({
            role,
            here: role === 'general_manager' ? 10 : 11,
            there: 1,
          });
        } else if (role === 'field_engineer') {
          // On no project, so nothing is theirs.
          expect({ role, here, there }).toEqual({ role, here: 0, there: 0 });
        } else {
          expect({ role, here, there }).toEqual({ role, here: 'forbidden', there: 'forbidden' });
        }
        expect({ role, across }).toEqual({ role, across: 'forbidden' });
      }
    });
  }

  it('each row says what its sentence names', async () => {
    const { rows } = await queue(manager);
    const others = (await queue(manager, { side: 'waiting' })).rows;
    const of = (made: Made, among: readonly ApprovalsRowDto[] = rows) =>
      among.find((r) => r.projectId === made.id);
    expect(of(p.returned)).toMatchObject({
      gate: 'feasibility',
      reason: 'The bill is not clear',
      village: VILLAGE,
      customerName: expect.stringMatching(/^Queue customer/) as unknown,
      projectNo: expect.stringMatching(/^APQ\/PRJ\//) as unknown,
    });
    expect(of(p.paper)).toMatchObject({
      id: paperIds.paper,
      suggestedKind: 'electricity_bill',
      reviewReason: 'trial',
      senderIsCustomer: true,
      sensitive: false,
    });
    expect(of(p.checkEngineer)).toMatchObject({
      stepKey: 'commission',
      stepTitle: 'Queue step',
      own: false,
      by: expect.stringMatching(/^queue field_engineer/) as unknown,
    });
    expect(of(p.sentByManager, others)).toMatchObject({ own: true, handedInOn: '2026-11-20' });
    expect(of(p.askedBefore, others)).toMatchObject({
      stepKey: 'agreement',
      papers: ['agreement'],
      leftOut: [],
    });
  });

  it('a page at a time is the whole list once, whatever two rows share a moment', async () => {
    const whole = (await queue(executive, { limit: 50 })).rows.map((r) => r.id);
    const walked: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await queue(executive, {
        limit: 2,
        ...(cursor === undefined ? {} : { cursor }),
      });
      expect(page.counts.todo).toBe(whole.length);
      walked.push(...page.rows.map((r) => r.id));
      cursor = page.nextCursor ?? undefined;
    } while (cursor !== undefined);
    expect(walked).toEqual(whole);
    await expect(queue(manager, { cursor: 'bm8' })).rejects.toMatchObject({
      code: 'validation_failed',
    });
  });

  it('a kind narrows the rows and both counts together; a strange word finds nothing', async () => {
    const byGroup = { approval: [3, 2], paper: [5, 2], check: [2, 1] } as const;
    for (const [group, [todo, waiting]] of Object.entries(byGroup)) {
      const page = await queue(manager, { group });
      const others = await queue(manager, { group, side: 'waiting' });
      expect({ group, ...page.counts }).toEqual({ group, todo, waiting });
      expect(page.rows).toHaveLength(todo);
      expect(others.rows).toHaveLength(waiting);
    }
    expect(await queue(manager, { q: `Zqxv${testTag(8)}` })).toEqual({
      rows: [],
      nextCursor: null,
      counts: { todo: 0, waiting: 0 },
    });
  });

  it('agrees with what each project waits for: the same turn and the same button', async () => {
    // The other two sent approvals stand at a stage that still lacks a paper, which the rule says first.
    expect(await agreesFor(manager)).toHaveLength(11);
  });

  it('offers a Field Engineer what the pages of their own projects offer, and never a paper with an identity or bank detail', async () => {
    // A colleague's check waits for the sign-off: the page says so, and nobody here acts on it.
    const same = await agreesFor(engineer, [p.checkColleague], [p.sensitive]);
    const whole = [p.returned, p.toSend, p.paper, p.checkEngineer];
    expect(same.sort()).toEqual(whole.map((one) => one.id).sort());
    // Filing such a paper asks `documents.sensitive.read`, which no Field Engineer holds.
    const rows = (await queue(engineer, { side: 'waiting' })).rows;
    expect(rows.find((r) => r.projectId === p.sensitive.id)).toMatchObject({
      kind: 'paper_to_check',
      action: null,
    });
  });

  /**
   * Each project the reader's list names, said the same by the queue; those that were compared.
   * `absent` are those nobody but another person acts on, which the queue leaves out; `apart` are
   * looked at by the test itself.
   */
  async function agreesFor(
    who: Principal,
    absent: readonly Made[] = [],
    apart: readonly Made[] = [],
  ): Promise<string[]> {
    const [without, skipped] = [absent, apart].map((of) => new Set(of.map((one) => one.id)));
    const [todo, waiting] = [await queue(who), await queue(who, { side: 'waiting' })];
    const rows = [...todo.rows, ...waiting.rows];
    const board = await asPrincipalOn(who, 'app_user', (ctx) =>
      readProjectBoard(ctx, { view: 'going', q: VILLAGE, limit: 100 }),
    );
    const kinds: Partial<Record<string, ApprovalsRowDto['kind']>> = {
      approval_returned: 'approval_returned',
      approval_to_send: 'approval_to_send',
      with_authority: 'with_authority',
      check_to_sign: 'check_to_sign',
      papers_to_file: 'paper_to_check',
      customer_asked: 'customer_asked',
    };
    const compared: string[] = [];
    for (const line of board.rows) {
      const kind = kinds[line.waiting.kind];
      if (kind === undefined || skipped?.has(line.id)) continue;
      const row = rows.find((r) => r.projectId === line.id && r.kind === kind);
      if (without?.has(line.id)) {
        expect([row, line.waiting.action]).toEqual([undefined, null]);
        continue;
      }
      compared.push(line.id);
      expect({ project: line.projectNo, kind, action: row?.action }).toEqual({
        project: line.projectNo,
        kind,
        action: line.waiting.action,
      });
      if (kind !== 'paper_to_check') expect(row?.since).toBe(line.waiting.since);
    }
    return compared;
  }
});

describe('a paper beside its form', () => {
  const paper = (who: Principal, intakeId: string, more: object = {}, pool: Pool = 'app_user') =>
    asPrincipalOn(who, pool, (ctx) =>
      readPaperToCheck(ctx, { entityId: E, intakeId, q: VILLAGE, ...more }),
    );

  for (const pool of SWEEP_POOLS) {
    it(`says what is known of it, what the project still needs, and the paper after it (${pool})`, async () => {
      const first = await paper(manager, paperIds.paper, {}, pool);
      expect(first).toMatchObject({
        intakeId: paperIds.paper,
        suggestedKind: 'electricity_bill',
        confidence: 0.91,
        askedFor: ['agreement'],
        // The install step asks for no paper.
        needed: [],
        accepts: [{ requirementKey: 'agreement', kinds: ['agreement'] }],
        mayFile: true,
        mayFileSensitive: true,
        next: { intakeId: paperIds.sensitive, entityId: E },
        left: 5,
      });
      // The last opens the oldest of the others; one the reader may not file is skipped.
      const answered = (await queue(manager)).rows.at(-1)?.id ?? '';
      const last = await paper(manager, answered, {}, pool);
      expect(last).toMatchObject({ needed: ['agreement'], next: { intakeId: paperIds.paper } });
      expect(await paper(gm, paperIds.paper, {}, pool)).toMatchObject({
        mayFileSensitive: false,
        next: { intakeId: paperIds.colleagues },
        left: 4,
      });
    });

    it(`a Field Engineer opens those of their own projects only (${pool})`, async () => {
      expect(await paper(engineer, paperIds.paper, {}, pool)).toMatchObject({
        mayFile: true,
        next: null,
        left: 1,
      });
      expect(await paper(engineer, paperIds.sensitive, {}, pool)).toMatchObject({ mayFile: false });
      // On the project, and not the customer's owner: read, and not theirs to file.
      expect(await paper(colleague, paperIds.colleagues, {}, pool)).toMatchObject({
        mayFile: false,
        mayFileSensitive: false,
        next: null,
        left: 0,
      });
      for (const id of [paperIds.colleagues, paperIds.reading, newId()]) {
        await expect(paper(engineer, id, {}, pool)).rejects.toMatchObject({
          code: 'not_found',
          details: { reason: 'document_intake_missing' },
        });
      }
    });
  }

  it('another company, and a role without the queue, are refused', async () => {
    const outside = await person('project_manager', [1]);
    await expect(paper(outside, paperIds.paper)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(paper(outside, paperIds.paper, { entityId: 1 })).rejects.toMatchObject({
      code: 'not_found',
    });
    for (const role of ['accounts', 'tele_caller_lc', 'store_manager'] as const) {
      await expect(paper(principalFor(role, [E]), paperIds.paper)).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
  });

  // As the project's Papers has it (`closedPapers()`): they offer *File it* on an identity or bank
  // paper to nobody without the permission, so the queue gives them no such paper to file either.
  it.each([
    { askedFor: ['identity_proof'], files: false },
    { askedFor: ['identity_proof', 'bank_proof'], files: false },
    { askedFor: ['identity_proof', 'electricity_bill'], files: true },
  ])('asked for as $askedFor, it is theirs to file without the permission: $files', async (c) => {
    const stood = await project({ customerOf: engineer.id, on: [engineer.id] });
    const intakeId = await sent(stood, 2, { step: 'survey', askedFor: c.askedFor });
    for (const who of [gm, engineer]) {
      const mine = async (side: 'todo' | 'waiting') =>
        (await queue(who, { side })).rows.find((r) => r.projectId === stood.id)?.action;
      expect(await mine('todo')).toBe(c.files ? 'file_papers' : undefined);
      expect(await mine('waiting')).toBe(c.files ? undefined : null);
      expect(await paper(who, intakeId)).toMatchObject({
        mayFile: c.files,
        mayFileSensitive: false,
      });
    }
    // Whoever holds it has the paper to file in every case.
    expect(await paper(manager, intakeId)).toMatchObject({ mayFile: true });
    expect((await queue(manager)).rows.map((r) => r.projectId)).toContain(stood.id);
  });

  it('names no file, digit or phone: opening the copy stays its own recorded command', async () => {
    const answers = [
      await paper(manager, paperIds.sensitive),
      ...(await queue(manager)).rows,
      ...(await queue(manager, { side: 'waiting' })).rows,
    ];
    expect(
      forbiddenFields(answers, { keys: ['fileId', 'maskedFileId', 'lastFour', 'phone', 'rate'] }),
    ).toEqual([]);
  });
});
