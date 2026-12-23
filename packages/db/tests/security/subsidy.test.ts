// J4 PM Surya Ghar and subsidy gates (docs/03-roadmap-appendix/phase4.md §7.1, PRD PRJ-02): a
// project's application, gates and their history are read with the project; no request role
// inserts one (app.open_subsidy_flow() opens a flow); and the guards hold the brief's lines on
// every path, a direct statement as app_user included: the sanctioned load locked after
// feasibility, no gate submitted with a mandatory document missing or away from its stage, an
// approval only with projects.gate.approve and never by the submitter, a rejection's reason kept
// in the history, a gated stage left only once its gate is approved, and no agent moving either.
import { newId, type Principal, type RoleKey } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withRequestContext } from '../../src/context';
import {
  asMigrator,
  closeDb,
  ENTITY_MATRIX_FIXTURE_PREFIX,
  entityMatrixFixture,
  inLetters,
  principalFor,
  dcrDispatch,
  removeDcrDispatches,
  removeEntityMatrixFixture,
  withoutContext,
  INDIA_TODAY,
} from '../../src/testing/index';

const P = '01990000-0000-7000-8000-000000e5';
const id = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;
const like = `${P}%`;

/** The Project Manager who owns both projects and submits their gates. */
const MANAGER = id(0x0001);
/** A General Manager: a second approver. */
const GM = id(0x0002);
/** The Field Engineer on the project of company 1. */
const ENGINEER = id(0x0003);
/** A Field Engineer on no project. */
const STRANGER = id(0x0004);
/** A PM Surya Ghar project of each company, on an order of its own, and its application. */
const order = (e: number): string => id(0x0100 | e);
const project = (e: number): string => id(0x0200 | e);
const application = (e: number): string => id(0x0300 | e);
const assignment = id(0x0401);
let serial = 0x1000;
const nextId = (): string => id((serial += 1));

const SUBSIDY_TABLES = ['subsidy_applications', 'subsidy_gates', 'subsidy_gate_events'] as const;
type SubsidyTable = (typeof SUBSIDY_TABLES)[number];

async function removeFixture(): Promise<void> {
  // J8: the dispatch that took a panel out.
  await removeDcrDispatches([order(1), order(2)]);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from subsidy_gate_events where project_id::text like ${like}`;
      await tx`delete from subsidy_gates where project_id::text like ${like}`;
      await tx`delete from subsidy_applications where project_id::text like ${like}`;
      await tx`delete from documents where id::text like ${like}`;
      await tx`delete from files where id::text like ${like}`;
      await tx`delete from project_assignments where id::text like ${like}`;
      await tx`delete from projects where id::text like ${like}`;
      await tx`delete from sales_order_lines where sales_order_id::text like ${like}`;
      await tx`delete from sales_orders where id::text like ${like}`;
      await tx`delete from tax_rates where id::text like ${like}`;
      await tx`delete from items where id::text like ${like}`;
    }),
  );
}

beforeAll(async () => {
  await removeFixture();
  await entityMatrixFixture();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      for (const [who, name] of [
        [MANAGER, 'subsidy suite manager'],
        [GM, 'subsidy suite general manager'],
        [ENGINEER, 'subsidy suite engineer'],
        [STRANGER, 'subsidy suite other engineer'],
      ] as const) {
        await tx`insert into principals (id, kind, display_name)
          values (${who}, 'user', ${name}) on conflict (id) do nothing`;
      }
      for (const e of [1, 2]) {
        // A copy of the matrix's dealer order of the company, so the project is the order's only one.
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id, tier_id,
                   place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total, round_off,
                   grand_total, confirmed_at, confirmed_by, created_by)
          select ${order(e)}, so.entity_id, ${`SS${e.toString()}/SO/2098-99/0001`}, '2098-99', so.account_id,
                 so.account_type, so.site_id, so.tier_id, so.place_of_supply_state, so.supply_kind, 'confirmed',
                 0, 0, 0, 0, 0, 0, 0, now(), ${MANAGER}, ${MANAGER}
            from sales_orders so
           where so.entity_id = ${e} and so.quote_id is null
             and so.id::text like ${`${ENTITY_MATRIX_FIXTURE_PREFIX}%`}
           limit 1`;
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme,
                   flow, owner_id, created_by)
          select ${project(e)}, ${e}, ${`SS${e.toString()}/PRJ/2098-99/0001`}, '2098-99', so.id, so.account_id,
                 'residential_rooftop', 'pm_surya_ghar', 'surya_ghar', ${MANAGER}, ${MANAGER}
            from sales_orders so where so.id = ${order(e)}`;
      }
      await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        values (${assignment}, 1, ${project(1)}, ${ENGINEER}, ${MANAGER})`;
      // The seeded requirements this file reads: the feasibility gate needs the load letter.
      const [letter] = await tx<{ n: number }[]>`
        select count(*)::int as n from document_requirements
         where entity_id = 1 and flow = 'surya_ghar' and step_key = 'feasibility'
           and requirement_key = 'sanctioned_load_letter' and mandatory and active`;
      if (letter?.n !== 1) throw new Error('the seeded feasibility requirement is missing');
    }),
  );
  // Each flow opened through its definer, as the Project Manager.
  for (const e of [1, 2]) {
    const opened = await open(actingAs('project_manager', e, MANAGER), project(e), application(e));
    if (opened !== true) throw new Error(`flow ${e.toString()} not opened`);
  }
});

afterAll(async () => {
  await removeFixture();
  await removeEntityMatrixFixture();
  await closeDb();
});

const actingAs = (role: RoleKey, e: number, who: string): Principal =>
  principalFor(role, [e], { id: who });
const manager = (e = 1) => actingAs('project_manager', e, MANAGER);
const gm = (e = 1) => actingAs('general_manager', e, GM);
const engineer = (e = 1) => actingAs('field_engineer', e, ENGINEER);

function open(who: Principal, projectId: string, applicationId: string): Promise<unknown> {
  return withRequestContext(who, {}, async ({ tx }) => {
    const [row] = (await tx.execute(
      sql`select app.open_subsidy_flow(${projectId}::uuid, ${applicationId}::uuid) as opened`,
    )) as unknown as { opened: boolean }[];
    return row?.opened;
  });
}

/** Thrown to roll a trial back once its statements ran. */
class RolledBack extends Error {
  constructor(readonly rows: number) {
    super('rolled back');
  }
}

/**
 * Runs the statements as `principal` on app_user in one transaction and rolls it back, so the
 * fixture stays as it was: the rows the last one touched, or the error that refused one.
 */
async function trial(principal: Principal, statements: SQL[]): Promise<number | Error> {
  try {
    await withRequestContext(principal, {}, async ({ tx }) => {
      let rows = 0;
      for (const statement of statements) {
        rows = ((await tx.execute(statement)) as unknown as unknown[]).length;
      }
      throw new RolledBack(rows);
    });
    throw new Error('unreachable');
  } catch (e) {
    if (e instanceof RolledBack) return e.rows;
    if (e instanceof Error && e.cause instanceof RolledBack) return e.cause.rows;
    if (e instanceof Error) return e;
    throw e;
  }
}

/** Runs the statements as `principal` and keeps them. */
async function act(principal: Principal, statements: SQL[]): Promise<number> {
  return withRequestContext(principal, {}, async ({ tx }) => {
    let rows = 0;
    for (const statement of statements) {
      rows = ((await tx.execute(statement)) as unknown as unknown[]).length;
    }
    return rows;
  });
}

type PgError = Error & { code?: string; constraint_name?: string };
const pgOf = (e: number | Error): PgError | undefined =>
  e instanceof Error ? (e.cause instanceof Error ? e.cause : e) : undefined;
const codeOf = (e: number | Error): string | undefined => pgOf(e)?.code;
const constraintOf = (e: number | Error): string | undefined => pgOf(e)?.constraint_name;
const messageOf = (e: number | Error): string => pgOf(e)?.message ?? '';

/** A gate of company `e`'s flow. */
async function gateId(e: number, gate: string): Promise<string> {
  const rows = await asMigrator(
    (m) =>
      m<{ id: string }[]>`select id::text as id from subsidy_gates
        where application_id = ${application(e)} and gate = ${gate}`,
  );
  const found = rows[0]?.id;
  if (found === undefined) throw new Error(`no ${gate} gate`);
  return found;
}

/**
 * Sets company `e`'s flow, as the migrator with the guards set aside, at a stage with its facts:
 * every gate pending (or as `gates` says), the history cleared and no paper filed.
 */
async function setFlow(
  e: number,
  stage: string,
  facts: {
    load?: string | null;
    gates?: Record<string, 'submitted' | 'approved' | 'rejected'>;
  } = {},
): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from subsidy_gate_events where project_id = ${project(e)}`;
      await tx`delete from documents where project_id = ${project(e)}`;
      await tx`update subsidy_applications
                  set state = ${stage}, sanctioned_load_kw = ${facts.load ?? null},
                      sanctioned_load_locked_at = null, load_enhancement_required = false,
                      cancel_reason = null, subsidy_credited_on = null
                where id = ${application(e)}`;
      await tx`update subsidy_gates
                  set state = 'pending', submitted_at = null, submitted_by = null, decided_at = null,
                      decided_by = null, rejection_reason = null
                where application_id = ${application(e)}`;
      for (const [gate, state] of Object.entries(facts.gates ?? {})) {
        await tx`update subsidy_gates
                    set state = ${state}, submitted_at = now(), submitted_by = ${MANAGER},
                        decided_at = ${state === 'submitted' ? null : new Date()},
                        decided_by = ${state === 'submitted' ? null : GM},
                        rejection_reason = ${state === 'rejected' ? 'subsidy suite' : null}
                  where application_id = ${application(e)} and gate = ${gate}`;
      }
    }),
  );
}

/** Files a paper for company `e`'s project against a requirement, as the migrator. */
async function file(e: number, requirementKey: string, kind: string): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const [p] = await tx<{ account: string }[]>`
        select account_id::text as account from projects where id = ${project(e)}`;
      if (!p) throw new Error('no project');
      const fileId = nextId();
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                  status, account_id, created_by)
        values (${fileId}, ${e}, 'customer_document', 'subsidy', ${`subsidy/${fileId}`},
                'subsidy suite paper', 'image/png', 1, ${'f'.repeat(64)}, 'ready', ${p.account}, ${MANAGER})`;
      await tx`insert into documents (id, entity_id, account_id, project_id, requirement_key, kind, file_id,
                                      sensitive, filed_by_kind, filed_by)
        values (${nextId()}, ${e}, ${p.account}, ${project(e)}, ${requirementKey}, ${kind}, ${fileId},
                false, 'person', ${MANAGER})`;
    }),
  );
}

const submit = (gate: string, by = MANAGER): SQL =>
  sql`update subsidy_gates set state = 'submitted', state_changed_at = now(), submitted_at = now(),
             submitted_by = ${by}
       where id = ${gate} returning id`;
const approve = (gate: string, by: string): SQL =>
  sql`update subsidy_gates set state = 'approved', state_changed_at = now(), decided_at = now(),
             decided_by = ${by}
       where id = ${gate} returning id`;
const reject = (gate: string, by: string, reason: string | null): SQL =>
  sql`update subsidy_gates set state = 'rejected', state_changed_at = now(), decided_at = now(),
             decided_by = ${by}, rejection_reason = ${reason}
       where id = ${gate} returning id`;
const resubmit = (gate: string, by = MANAGER): SQL =>
  sql`update subsidy_gates set state = 'submitted', state_changed_at = now(), submitted_at = now(),
             submitted_by = ${by}, decided_at = null, decided_by = null, rejection_reason = null
       where id = ${gate} returning id`;
const moveTo = (e: number, stage: string): SQL =>
  sql`update subsidy_applications set state = ${stage}, state_changed_at = now()
       where id = ${application(e)} returning id`;

/** The suite's rows of a table that `principal` reads on a pool. */
async function visible(
  principal: Principal,
  table: SubsidyTable,
  reader: boolean,
): Promise<number> {
  return withRequestContext(
    principal,
    {},
    async ({ tx }) => {
      const rows = (await tx.execute(
        sql`select 1 from ${sql.identifier(table)} where project_id::text like ${like}`,
      )) as unknown as unknown[];
      return rows.length;
    },
    { reader },
  );
}

describe('reads', () => {
  it('are the project’s: its manager, the engineer on it and the company’s readers, on both pools', async () => {
    await setFlow(1, 'portal_registration', { gates: { portal_registration: 'submitted' } });
    await asMigrator(
      (
        m,
      ) => m`insert into subsidy_gate_events (id, entity_id, gate_id, project_id, event, from_state, to_state, actor_id)
        select ${nextId()}, 1, g.id, g.project_id, 'submit', 'pending', 'submitted', ${MANAGER}
          from subsidy_gates g where g.application_id = ${application(1)} and g.gate = 'portal_registration'`,
    );
    for (const reader of [false, true]) {
      const counts = async (who: Principal) =>
        Promise.all(SUBSIDY_TABLES.map((t) => visible(who, t, reader)));
      // Company 1's flow: one application, three gates, one move.
      expect(await counts(manager(1))).toEqual([1, 3, 1]);
      expect(await counts(engineer(1))).toEqual([1, 3, 1]);
      expect(await counts(actingAs('accounts', 1, STRANGER))).toEqual([1, 3, 1]);
      // An engineer on no project, a role without projects.read, and another company's manager.
      expect(await counts(actingAs('field_engineer', 1, STRANGER))).toEqual([0, 0, 0]);
      expect(await counts(actingAs('tele_caller_cc', 1, STRANGER))).toEqual([0, 0, 0]);
      expect(await counts(manager(2))).toEqual([1, 3, 0]);
    }
    // With no request context, nothing.
    for (const table of SUBSIDY_TABLES) {
      const [row] = await withoutContext<{ n: number }>(
        sql`select count(*)::int as n from ${sql.identifier(table)} where project_id::text like ${like}`,
      );
      expect({ table, n: row?.n }).toEqual({ table, n: 0 });
    }
  });
});

describe('writes', () => {
  it('no request role inserts an application, a gate or a move of the history', async () => {
    const executive = actingAs('executive', 1, MANAGER);
    for (const statement of [
      sql`insert into subsidy_applications (id, entity_id, project_id, created_by)
          values (${newId()}, 1, ${project(1)}, ${MANAGER})`,
      sql`insert into subsidy_gates (id, entity_id, application_id, project_id, gate, position)
          values (${newId()}, 1, ${application(1)}, ${project(1)}, 'feasibility', 9)`,
      sql`insert into subsidy_gate_events (id, entity_id, gate_id, project_id, event, from_state, to_state, actor_id)
          select ${newId()}, 1, g.id, g.project_id, 'approve', 'submitted', 'approved', ${MANAGER}
            from subsidy_gates g where g.application_id = ${application(1)} limit 1`,
    ]) {
      expect(messageOf(await trial(executive, [statement]))).toContain('permission denied');
    }
  });

  it('the history is never changed or removed, even by its owner', async () => {
    await asMigrator(
      (
        m,
      ) => m`insert into subsidy_gate_events (id, entity_id, gate_id, project_id, event, from_state, to_state, actor_id)
        select ${nextId()}, 1, g.id, g.project_id, 'submit', 'pending', 'submitted', ${MANAGER}
          from subsidy_gates g where g.application_id = ${application(1)} and g.gate = 'portal_registration'`,
    );
    const executive = actingAs('executive', 1, MANAGER);
    for (const statement of [
      sql`update subsidy_gate_events set reason = 'changed' where project_id = ${project(1)}`,
      sql`delete from subsidy_gate_events where project_id = ${project(1)}`,
    ]) {
      expect(messageOf(await trial(executive, [statement]))).toContain('permission denied');
    }
    await expect(
      asMigrator((m) => m`delete from subsidy_gate_events where project_id = ${project(1)}`),
    ).rejects.toMatchObject({ message: expect.stringContaining('append-only') as unknown });
  });

  it('opens a flow once, for a PM Surya Ghar project, as a manager of its company; never as an engineer, an agent or another company', async () => {
    // Opened in the set-up: a second call opens nothing.
    expect(await open(manager(1), project(1), newId())).toBe(false);
    const refused = async (who: Principal, projectId = project(1)) =>
      open(who, projectId, newId()).then(
        () => 'opened',
        (e: unknown) => codeOf(e as Error),
      );
    expect(await refused(engineer(1))).toBe('42501');
    expect(await refused(actingAs('accounts', 1, STRANGER))).toBe('42501');
    expect(await refused(actingAs('agent:orchestrator', 1, STRANGER))).toBe('42501');
    // Company 1's project, asked acting in company 2.
    expect(await refused(manager(2))).toBe('42501');
    // A standard project of the matrix has no subsidy flow.
    const [standard] = await asMigrator(
      (m) =>
        m<{ id: string }[]>`select id::text as id from projects
          where entity_id = 1 and flow = 'standard' and id::text like ${`${ENTITY_MATRIX_FIXTURE_PREFIX}%`} limit 1`,
    );
    if (!standard) throw new Error('no standard project');
    const error = await open(manager(1), standard.id, newId()).catch((e: unknown) => e as Error);
    expect(constraintOf(error as Error)).toBe('subsidy_flow_standard');
  });

  it('a gate is submitted at its stage only, with every mandatory document of the stage filed, as the person submitting', async () => {
    await setFlow(1, 'portal_registration');
    const feasibility = await gateId(1, 'feasibility');
    // Away from its stage.
    expect(constraintOf(await trial(manager(), [submit(feasibility)]))).toBe(
      'subsidy_gate_not_at_stage',
    );
    await setFlow(1, 'feasibility');
    // The load letter is not filed.
    expect(constraintOf(await trial(manager(), [submit(feasibility)]))).toBe(
      'subsidy_documents_missing',
    );
    await file(1, 'sanctioned_load_letter', 'sanctioned_load_letter');
    // In someone else's name.
    expect(codeOf(await trial(manager(), [submit(feasibility, GM)]))).toBe('42501');
    // By the engineer on the project, as themselves; never by one on no project.
    expect(await trial(engineer(), [submit(feasibility, ENGINEER)])).toBe(1);
    expect(
      await trial(actingAs('field_engineer', 1, STRANGER), [submit(feasibility, STRANGER)]),
    ).toBe(0);
    expect(await act(manager(), [submit(feasibility)])).toBe(1);
    const history = await asMigrator(
      (m) =>
        m<{ event: string; actor: string }[]>`select event, actor_id::text as actor
          from subsidy_gate_events where gate_id = ${feasibility}`,
    );
    expect(history).toEqual([{ event: 'submit', actor: MANAGER }]);
  });

  it('the day the papers were handed in goes with a submission, is not after today in India, and stays', async () => {
    await setFlow(1, 'portal_registration');
    const registration = await gateId(1, 'portal_registration');
    const handedIn = (day: SQL) => sql`update subsidy_gates set handed_in_on = ${day}
       where id = ${registration} returning id`;
    const submitOn = (day: SQL) => sql`update subsidy_gates
        set state = 'submitted', submitted_at = now(), submitted_by = ${MANAGER}, handed_in_on = ${day}
      where id = ${registration} returning id`;
    // Never by itself, before the submission or after it.
    expect(codeOf(await trial(manager(), [handedIn(INDIA_TODAY)]))).toBe('42501');
    expect(constraintOf(await trial(manager(), [submitOn(sql`${INDIA_TODAY} + 1`)]))).toBe(
      'subsidy_date_in_future',
    );
    expect(await act(manager(), [submitOn(sql`${INDIA_TODAY} - 2`)])).toBe(1);
    expect(codeOf(await trial(manager(), [handedIn(INDIA_TODAY)]))).toBe('42501');
    // The answer changes nothing of it.
    expect(
      codeOf(
        await trial(gm(), [
          sql`update subsidy_gates set state = 'approved', decided_at = now(), decided_by = ${GM},
                handed_in_on = ${INDIA_TODAY} where id = ${registration} returning id`,
        ]),
      ),
    ).toBe('42501');
    expect(await trial(gm(), [approve(registration, GM)])).toBe(1);
    // Another company's manager reads no gate of company 1.
    expect(await trial(manager(2), [submitOn(INDIA_TODAY)])).toBe(0);
  });

  it('a gate is approved only with projects.gate.approve, never by the person who submitted it', async () => {
    await setFlow(1, 'portal_registration', { gates: { portal_registration: 'submitted' } });
    const registration = await gateId(1, 'portal_registration');
    expect(constraintOf(await trial(manager(), [approve(registration, MANAGER)]))).toBe(
      'subsidy_gate_own_submission',
    );
    // The engineer on the project writes it, without projects.gate.approve.
    expect(codeOf(await trial(engineer(), [approve(registration, ENGINEER)]))).toBe('42501');
    // In someone else's name.
    expect(codeOf(await trial(gm(), [approve(registration, MANAGER)]))).toBe('42501');
    // Another company's approver reads no gate of company 1.
    expect(await trial(gm(2), [approve(registration, GM)])).toBe(0);
    expect(await trial(gm(), [approve(registration, GM)])).toBe(1);
  });

  it('a rejection needs its reason, which the history keeps after the gate goes again', async () => {
    await setFlow(1, 'portal_registration', { gates: { portal_registration: 'submitted' } });
    const registration = await gateId(1, 'portal_registration');
    expect(constraintOf(await trial(gm(), [reject(registration, GM, null)]))).toBe(
      'subsidy_gates_rejection_check',
    );
    expect(await act(gm(), [reject(registration, GM, 'the bill is not readable')])).toBe(1);
    // A rejected gate is not approved; it goes again first.
    expect(constraintOf(await trial(gm(), [approve(registration, GM)]))).toBe('subsidy_gate_move');
    expect(await act(manager(), [resubmit(registration)])).toBe(1);
    const history = await asMigrator(
      (m) =>
        m<{ event: string; reason: string | null }[]>`select event, reason
          from subsidy_gate_events where gate_id = ${registration} order by at, id`,
    );
    expect(history).toEqual([
      { event: 'reject', reason: 'the bill is not readable' },
      { event: 'resubmit', reason: null },
    ]);
    const [gate] = await asMigrator(
      (m) =>
        m<{ state: string; reason: string | null }[]>`select state, rejection_reason as reason
          from subsidy_gates where id = ${registration}`,
    );
    expect(gate).toEqual({ state: 'submitted', reason: null });
  });

  it('a gated stage is left only once its gate is approved, by an approver', async () => {
    await setFlow(1, 'portal_registration', { gates: { portal_registration: 'submitted' } });
    expect(constraintOf(await trial(gm(), [moveTo(1, 'feasibility')]))).toBe('subsidy_gate_open');
    await setFlow(1, 'portal_registration', { gates: { portal_registration: 'approved' } });
    expect(codeOf(await trial(engineer(), [moveTo(1, 'feasibility')]))).toBe('42501');
    expect(await trial(gm(), [moveTo(1, 'feasibility')])).toBe(1);
    // A stage is never skipped.
    expect(constraintOf(await trial(gm(), [moveTo(1, 'agreement')]))).toBe('subsidy_stage_move');
  });

  it('the sanctioned load locks when feasibility is approved and never changes afterwards, on every path', async () => {
    await setFlow(1, 'feasibility', { gates: { feasibility: 'approved' } });
    await file(1, 'sanctioned_load_letter', 'sanctioned_load_letter');
    expect(constraintOf(await trial(gm(), [moveTo(1, 'agreement')]))).toBe(
      'sanctioned_load_missing',
    );
    // Recorded and changed freely before feasibility is sent.
    await setFlow(1, 'feasibility');
    await file(1, 'sanctioned_load_letter', 'sanctioned_load_letter');
    expect(
      await act(manager(), [
        sql`update subsidy_applications set sanctioned_load_kw = 4.00 where id = ${application(1)} returning id`,
        sql`update subsidy_applications set sanctioned_load_kw = 5.00 where id = ${application(1)} returning id`,
      ]),
    ).toBe(1);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update subsidy_gates set state = 'approved', submitted_at = now(), submitted_by = ${MANAGER},
                        decided_at = now(), decided_by = ${GM}
                  where application_id = ${application(1)} and gate = 'feasibility'`;
      }),
    );
    expect(await act(gm(), [moveTo(1, 'agreement')])).toBe(1);
    const [locked] = await asMigrator(
      (m) =>
        m<{ load: string; locked: boolean }[]>`select sanctioned_load_kw::text as load,
               sanctioned_load_locked_at is not null as locked
          from subsidy_applications where id = ${application(1)}`,
    );
    expect(locked).toEqual({ load: '5.00', locked: true });
    for (const who of [manager(), gm(), actingAs('executive', 1, GM), engineer()]) {
      for (const value of [sql`6.00`, sql`null`]) {
        expect(
          constraintOf(
            await trial(who, [
              sql`update subsidy_applications set sanctioned_load_kw = ${value} where id = ${application(1)}`,
            ]),
          ),
        ).toBe('sanctioned_load_locked');
      }
    }
    // The lock itself is the guard's: no request role sets or clears it.
    expect(
      messageOf(
        await trial(actingAs('executive', 1, GM), [
          sql`update subsidy_applications set sanctioned_load_locked_at = null where id = ${application(1)}`,
        ]),
      ),
    ).toContain('permission denied');
    // The same load written again changes nothing and passes.
    expect(
      await trial(manager(), [
        sql`update subsidy_applications set sanctioned_load_kw = 5 where id = ${application(1)} returning id`,
      ]),
    ).toBe(1);
  });

  it('the sanctioned load is frozen while the feasibility approval waits for its decision; a return opens it', async () => {
    const setLoad = (value: string) =>
      sql`update subsidy_applications set sanctioned_load_kw = ${value}::numeric
           where id = ${application(1)} returning id`;
    await setFlow(1, 'feasibility', { load: '5.00', gates: { feasibility: 'submitted' } });
    for (const who of [manager(), engineer(), actingAs('executive', 1, GM)]) {
      expect(constraintOf(await trial(who, [setLoad('50.00')]))).toBe(
        'sanctioned_load_under_review',
      );
    }
    // The same load written again changes nothing and passes.
    expect(await trial(manager(), [setLoad('5.00')])).toBe(1);
    await setFlow(1, 'feasibility', { load: '5.00', gates: { feasibility: 'rejected' } });
    expect(await trial(manager(), [setLoad('6.00')])).toBe(1);
  });

  it('a gate is approved and a gated stage left only with the stage’s documents still filed', async () => {
    await setFlow(1, 'feasibility', { load: '5.00', gates: { feasibility: 'submitted' } });
    const feasibility = await gateId(1, 'feasibility');
    // The load letter was unfiled after the gate was sent (setFlow files none).
    expect(constraintOf(await trial(gm(), [approve(feasibility, GM)]))).toBe(
      'subsidy_documents_missing',
    );
    await setFlow(1, 'feasibility', { load: '5.00', gates: { feasibility: 'approved' } });
    expect(constraintOf(await trial(gm(), [moveTo(1, 'agreement')]))).toBe(
      'subsidy_documents_missing',
    );
    await file(1, 'sanctioned_load_letter', 'sanctioned_load_letter');
    expect(await trial(gm(), [moveTo(1, 'agreement')])).toBe(1);
  });

  it('the guard holds the commands’ permissions: the credit for the company, the details for a writer', async () => {
    await setFlow(1, 'dbt_tracking');
    const credit = sql`update subsidy_applications set state = 'completed', subsidy_credited_on = ${INDIA_TODAY}
                        where id = ${application(1)} returning id`;
    // The engineer on the project writes it, but records no subsidy: that is the company's.
    expect(codeOf(await trial(engineer(), [credit]))).toBe('42501');
    expect(await trial(manager(), [credit])).toBe(1);
    // A person holding only projects.gate.approve (a customised role) changes no detail.
    const approverOnly = principalFor('general_manager', [1], {
      id: GM,
      permissions: [
        { key: 'projects.read', scope: 'entity' },
        { key: 'projects.gate.approve', scope: 'entity' },
      ],
    });
    expect(
      codeOf(
        await trial(approverOnly, [
          sql`update subsidy_applications set discom = 'changed' where id = ${application(1)}`,
        ]),
      ),
    ).toBe('42501');
  });

  it('material is delivered only when every solar module on the order is DCR, as the command asks', async () => {
    await setFlow(1, 'material');
    expect(constraintOf(await trial(manager(), [moveTo(1, 'installation')]))).toBe(
      'subsidy_modules_missing',
    );
    const item = nextId();
    const rate = nextId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into items (id, sku, name, category, hsn, unit, is_dcr)
          values (${item}, ${`SS-${inLetters(item.slice(-6))}`}, 'subsidy suite panel', 'solar_module', '8541', 'nos', false)`;
        await tx`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref)
          values (${rate}, ${item}, 0.00, '2090-01-01', 'subsidy suite')`;
        await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku, description,
                   unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value, cgst, sgst, igst, line_total)
          values (${nextId()}, 1, ${order(1)}, 1, ${item}, ${`SS-${inLetters(item.slice(-6))}`}, 'subsidy suite panel',
                  'nos', 6, 0, '8541', ${rate}, 0.00, 0, 0, 0, 0, 0)`;
      }),
    );
    expect(constraintOf(await trial(manager(), [moveTo(1, 'installation')]))).toBe(
      'subsidy_modules_not_dcr',
    );
    await asMigrator((m) => m`update items set is_dcr = true where id = ${item}`);
    // J8: then each solar module serial that went out must be DCR-valid, at least one.
    expect(constraintOf(await trial(manager(), [moveTo(1, 'installation')]))).toBe(
      'dcr_serials_unvalidated',
    );
    await dcrDispatch({
      entityId: 1,
      salesOrderId: order(1),
      state: 'delivered',
      createdBy: MANAGER,
      tag: `J4${inLetters(item.slice(-4))}`,
      modules: [
        {
          isDcr: true,
          almmRef: 'ALMM-J4-SUITE',
          tracked: true,
          serials: [{ serialNo: `J4-${inLetters(item.slice(-6))}`, certificateNo: 'DCR/J4/0001' }],
        },
      ],
    });
    expect(await trial(manager(), [moveTo(1, 'installation')])).toBe(1);
  });

  it('no date of the subsidy is after today in India', async () => {
    await setFlow(1, 'dbt_tracking');
    for (const column of [
      'registered_on',
      'feasibility_approved_on',
      'net_meter_installed_on',
      'inspected_on',
    ]) {
      expect(
        constraintOf(
          await trial(manager(), [
            sql`update subsidy_applications set ${sql.identifier(column)} = ${INDIA_TODAY} + 1
                 where id = ${application(1)}`,
          ]),
        ),
      ).toBe('subsidy_date_in_future');
    }
    expect(
      constraintOf(
        await trial(manager(), [
          sql`update subsidy_applications set state = 'completed', subsidy_credited_on = ${INDIA_TODAY} + 1
               where id = ${application(1)}`,
        ]),
      ),
    ).toBe('subsidy_date_in_future');
    expect(
      await trial(manager(), [
        sql`update subsidy_applications set registered_on = ${INDIA_TODAY} where id = ${application(1)} returning id`,
      ]),
    ).toBe(1);
  });

  it('the load increase is decided at the survey, and the survey leaves by that decision with its papers filed', async () => {
    await setFlow(1, 'survey');
    // The survey's papers are not filed (the customer's identity paper is, by the matrix).
    expect(constraintOf(await trial(manager(), [moveTo(1, 'portal_registration')]))).toBe(
      'subsidy_documents_missing',
    );
    for (const [requirement, kind] of [
      ['electricity_bill', 'electricity_bill'],
      ['site_photos', 'site_photo'],
      ['property_papers', 'property_papers'],
    ] as const) {
      await file(1, requirement, kind);
    }
    // The load increase decided at the survey sends it to the load increase, not the portal.
    expect(
      constraintOf(
        await trial(manager(), [
          sql`update subsidy_applications set load_enhancement_required = true where id = ${application(1)}`,
          moveTo(1, 'portal_registration'),
        ]),
      ),
    ).toBe('subsidy_load_decided');
    expect(
      await trial(manager(), [
        sql`update subsidy_applications set load_enhancement_required = true where id = ${application(1)}`,
        moveTo(1, 'load_enhancement'),
      ]),
    ).toBe(1);
    expect(await act(engineer(), [moveTo(1, 'portal_registration')])).toBe(1);
    // Decided: it no longer changes.
    expect(
      constraintOf(
        await trial(manager(), [
          sql`update subsidy_applications set load_enhancement_required = true where id = ${application(1)}`,
        ]),
      ),
    ).toBe('subsidy_load_decided');
  });

  it('the QC is signed off only with projects.qc.signoff', async () => {
    await setFlow(1, 'qc');
    expect(codeOf(await trial(engineer(), [moveTo(1, 'net_metering')]))).toBe('42501');
    expect(await trial(manager(), [moveTo(1, 'net_metering')])).toBe(1);
  });

  it('only a manager of the company cancels, with the reason; an ended flow changes no more', async () => {
    await setFlow(1, 'agreement');
    const cancel = sql`update subsidy_applications set state = 'cancelled', cancel_reason = 'withdrew'
                        where id = ${application(1)} returning id`;
    expect(codeOf(await trial(engineer(), [cancel]))).toBe('42501');
    expect(
      constraintOf(
        await trial(manager(), [
          sql`update subsidy_applications set state = 'cancelled' where id = ${application(1)}`,
        ]),
      ),
    ).toBe('subsidy_applications_cancel_reason_check');
    expect(
      constraintOf(
        await trial(manager(), [
          cancel,
          sql`update subsidy_applications set discom = 'changed' where id = ${application(1)}`,
        ]),
      ),
    ).toBe('subsidy_flow_closed');
  });

  it('an agent moves no flow and no gate, whatever it holds', async () => {
    await setFlow(1, 'portal_registration', { gates: { portal_registration: 'submitted' } });
    const agent = actingAs('agent:orchestrator', 1, STRANGER);
    for (const statement of [
      sql`update subsidy_applications set discom = 'agent' where id = ${application(1)}`,
      submit(await gateId(1, 'feasibility'), STRANGER),
    ]) {
      expect(codeOf(await trial(agent, [statement]))).toBe('42501');
    }
  });

  it('the order’s solar modules are read only by a reader of the project', async () => {
    const lines = (who: Principal) =>
      withRequestContext(who, {}, async ({ tx }) =>
        tx.execute(sql`select * from app.subsidy_module_lines(${project(1)}::uuid)`),
      ).then(
        (rows) => (rows as unknown as unknown[]).length,
        (e: unknown) => codeOf(e as Error),
      );
    // The panel the DCR case put on the order.
    expect(await lines(manager())).toBe(1);
    expect(await lines(engineer())).toBe(1);
    expect(await lines(actingAs('field_engineer', 1, STRANGER))).toBe('42501');
    expect(await lines(actingAs('tele_caller_cc', 1, STRANGER))).toBe('42501');
    expect(await lines(manager(2))).toBe('42501');
  });
});
