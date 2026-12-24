// J5 scheduling board (docs/03-roadmap-appendix/phase4.md §7.2, PRD PRJ-04): a visit is read with
// projects.read for the company or by a scheduler, and at `own` scope by the person on it (its
// engineer or a member of its crew); time away by the schedulers and the person themselves. A
// scheduler or the Orchestrator proposes; only a person changes a visit afterwards, and the person
// on a confirmed visit only records it done. app.schedule_busy() tells a scheduler when the people
// of the request's companies are busy in every company, never where another company's visit is.
// The time away of an approved leave is written by the platform alone, through
// app.record_leave_unavailability(), for the leave's own company.
// The visits use the role × company fixture's project and step of companies 1 and 2.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  AGENT_PRINCIPAL_IDS,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type Principal,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withRequestContext } from '../../src/context';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestUser,
  ENTITY_MATRIX_FIXTURE_PREFIX,
  entityMatrixFixture,
  principalFor,
  removeEntityMatrixFixture,
  withoutContext,
} from '../../src/testing/index';

const MIGRATIONS = fileURLToPath(new URL('../../migrations/', import.meta.url));

const P = '01990000-0000-7000-8000-0000000c';
const id = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;
const like = `${P}%`;
const fixture = (e: number, offset: number): string =>
  `${ENTITY_MATRIX_FIXTURE_PREFIX}${((e << 8) | offset).toString(16).padStart(4, '0')}`;
/** The matrix fixture's project of a company, and its one step. */
const project = (e: number) => fixture(e, 0x90);
const step = (e: number) => fixture(e, 0x92);

/** Engineer A's visit in company 1, engineer B's crew's visit, and a visit of company 2. */
const SLOT_A = id(0x0001);
const SLOT_CREW = id(0x0002);
const SLOT_OTHER_COMPANY = id(0x0003);
const CREW = id(0x0010);
const CREW_MEMBER = id(0x0011);
const AWAY_A = id(0x0020);
const AWAY_B = id(0x0021);
/** Engineer A's record on the staff of company 1, and a leave of theirs a manager approved. */
const EMPLOYEE_A = id(0x0030);
const LEAVE_TYPE = id(0x0031);
const LEAVE_A = id(0x0032);

let manager: Principal;
let engineerA: Principal;
let engineerB: Principal;
/** An engineer of both companies: their company 2 visit is busy time for company 1. */
let bothEngineer: Principal;
const orchestrator = principalFor('agent:orchestrator', [1], {
  id: AGENT_PRINCIPAL_IDS['agent:orchestrator'],
});

async function removeRows(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`delete from schedule_slots where id::text like ${like}
                 or project_id in (${project(1)}, ${project(2)})`;
      await tx`delete from crew_members where crew_id::text like ${like}`;
      await tx`delete from crews where id::text like ${like}`;
      await tx`delete from unavailability where id::text like ${like}
                 or leave_request_id::text like ${like}`;
      await tx`delete from leave_requests where id::text like ${like}`;
      await tx`delete from employees where id::text like ${like}`;
      await tx`delete from leave_types where id::text like ${like}`;
    }),
  );
}

beforeAll(async () => {
  await removeRows();
  await entityMatrixFixture();
  const person = async (role: 'project_manager' | 'field_engineer', entities: number[]) => {
    const user = await createTestUser(
      entities.map((entityId) => ({ entityId, roleKey: role })),
      { name: `schedule suite ${role}` },
    );
    return principalFor(role, [entities[0] ?? 1], { id: user.id });
  };
  manager = await person('project_manager', [1]);
  engineerA = await person('field_engineer', [1]);
  engineerB = await person('field_engineer', [1]);
  bothEngineer = await person('field_engineer', [1, 2]);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into crews (id, entity_id, name, lead_id, created_by)
        values (${CREW}, 1, 'schedule suite crew', ${engineerB.id}, ${manager.id})`;
      await tx`insert into crew_members (id, entity_id, crew_id, person_id, created_by)
        values (${CREW_MEMBER}, 1, ${CREW}, ${engineerB.id}, ${manager.id})`;
      await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, crew_id,
                 starts_at, ends_at, state, confirmed_at, confirmed_by, proposed_by, created_by) values
        (${SLOT_A}, 1, ${project(1)}, ${step(1)}, ${engineerA.id}, null, now() - interval '1 hour',
         now() + interval '1 hour', 'confirmed', now(), ${manager.id}, ${manager.id}, ${manager.id}),
        (${SLOT_CREW}, 1, ${project(1)}, ${step(1)}, null, ${CREW}, now() - interval '1 hour',
         now() + interval '1 hour', 'confirmed', now(), ${manager.id}, ${manager.id}, ${manager.id}),
        (${SLOT_OTHER_COMPANY}, 2, ${project(2)}, ${step(2)}, ${bothEngineer.id}, null,
         '2098-07-01T04:00:00Z', '2098-07-01T06:00:00Z', 'proposed', null, null, ${manager.id}, ${manager.id})`;
      await tx`insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind, created_by) values
        (${AWAY_A}, 1, ${engineerA.id}, '2098-07-01T00:00:00Z', '2098-07-02T00:00:00Z', 'leave', ${manager.id}),
        (${AWAY_B}, 1, ${engineerB.id}, '2098-07-01T00:00:00Z', '2098-07-02T00:00:00Z', 'training', ${manager.id})`;
      await tx`insert into employees (id, entity_id, user_id, name, joined_on, created_by)
        values (${EMPLOYEE_A}, 1, ${engineerA.id}, 'schedule suite engineer', '2090-01-01', ${manager.id})`;
      await tx`insert into leave_types (id, entity_id, name, days_per_year, carries_forward, is_paid, created_by)
        values (${LEAVE_TYPE}, 1, 'schedule suite leave', 12, false, true, ${manager.id})`;
      await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date, to_date, days,
                 state, requested_by, decided_by, decided_at)
        values (${LEAVE_A}, 1, ${EMPLOYEE_A}, ${LEAVE_TYPE}, '2098-09-01', '2098-09-02', 2, 'approved',
          ${engineerA.id}, ${manager.id}, now())`;
    }),
  );
});

afterAll(async () => {
  await removeRows();
  await removeEntityMatrixFixture();
  await closeDb();
});

type Pool = 'app_user' | 'app_reader';
const POOLS: Pool[] = ['app_user', 'app_reader'];

/** This suite's ids of `table` that `principal` reads, on the given pool. */
async function visible(
  principal: Principal,
  table: 'schedule_slots' | 'unavailability' | 'crews',
  pool: Pool,
): Promise<string[]> {
  return withRequestContext(
    principal,
    {},
    async ({ tx }) => {
      const rows = (await tx.execute(
        sql`select id::text as id from ${sql.identifier(table)} where id::text like ${like} order by id`,
      )) as unknown as { id: string }[];
      return rows.map((r) => r.id);
    },
    { reader: pool === 'app_reader' },
  );
}

/** Thrown to roll a trial back once its statements ran. */
class RolledBack extends Error {
  constructor(readonly rows: number) {
    super('rolled back');
  }
}

/**
 * Runs the statements as `principal` on app_user in one transaction and rolls it back: the rows
 * the last one touched, or the error that refused one.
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

const causeOf = (e: number | Error): Error & { code?: string; constraint_name?: string } =>
  (e instanceof Error && e.cause instanceof Error ? e.cause : e) as Error & {
    code?: string;
    constraint_name?: string;
  };

describe('reads', () => {
  it('a Field Engineer reads the visits they are on, as engineer or crew member, on both pools', async () => {
    for (const pool of POOLS) {
      expect(await visible(engineerA, 'schedule_slots', pool)).toEqual([SLOT_A]);
      expect(await visible(engineerB, 'schedule_slots', pool)).toEqual([SLOT_CREW]);
      // Their company 2 visit, acting in company 1, is out of the request.
      expect(await visible(bothEngineer, 'schedule_slots', pool)).toEqual([]);
    }
  });

  it("a scheduler reads the company's visits, crews and time away; nobody reads without a context", async () => {
    for (const pool of POOLS) {
      expect(await visible(manager, 'schedule_slots', pool)).toEqual([SLOT_A, SLOT_CREW]);
      expect(await visible(manager, 'unavailability', pool)).toEqual([AWAY_A, AWAY_B]);
      expect(await visible(manager, 'crews', pool)).toEqual([CREW]);
    }
    for (const table of ['schedule_slots', 'unavailability', 'crews', 'crew_members']) {
      const rows = await withoutContext<{ n: number }>(
        sql`select count(*)::int as n from ${sql.identifier(table)}`,
      );
      expect({ table, n: rows[0]?.n }).toEqual({ table, n: 0 });
    }
  });

  it('a person reads their own time away, never a colleague’s', async () => {
    for (const pool of POOLS) {
      expect(await visible(engineerA, 'unavailability', pool)).toEqual([AWAY_A]);
      expect(await visible(engineerB, 'unavailability', pool)).toEqual([AWAY_B]);
    }
  });
});

describe('writes', () => {
  const slot = (state: string, extra: SQL = sql``) => sql`
    insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at, ends_at,
      state, proposed_by, created_by ${extra})
    values (${newId()}, 1, ${project(1)}, ${step(1)}, ${engineerA.id}, '2098-08-01T04:00:00Z',
      '2098-08-01T05:00:00Z', ${state}, (select app.user_id()), (select app.user_id()))
    returning id`;

  it('a scheduler and the Orchestrator propose; neither books straight away; an engineer proposes nothing', async () => {
    expect(await trial(manager, [slot('proposed')])).toBe(1);
    expect(await trial(orchestrator, [slot('proposed')])).toBe(1);
    expect(causeOf(await trial(manager, [slot('confirmed')])).message).toContain(
      'row-level security',
    );
    expect(causeOf(await trial(engineerA, [slot('proposed')])).message).toContain(
      'row-level security',
    );
  });

  it('only a person changes a visit after its proposal, so an agent never confirms', async () => {
    const confirm = sql`update schedule_slots set state = 'confirmed', confirmed_at = now(),
      confirmed_by = (select app.user_id()) where id = ${SLOT_OTHER_COMPANY} returning id`;
    const agentIn2 = principalFor('agent:orchestrator', [2], {
      id: AGENT_PRINCIPAL_IDS['agent:orchestrator'],
    });
    expect(causeOf(await trial(agentIn2, [confirm])).code).toBe('42501');
    const managerIn2 = await createTestUser([{ entityId: 2, roleKey: 'project_manager' }]);
    const person = principalFor('project_manager', [2], { id: managerIn2.id });
    expect(await trial(person, [confirm])).toBe(1);
    // A confirmation names the person confirming it.
    expect(
      causeOf(
        await trial(person, [
          sql`update schedule_slots set state = 'confirmed', confirmed_at = now(),
                confirmed_by = ${manager.id} where id = ${SLOT_OTHER_COMPANY}`,
        ]),
      ).code,
    ).toBe('42501');
  });

  it('the person on a confirmed visit records it done as themselves, and changes nothing else', async () => {
    const done = (slotId: string, by: string) => sql`
      update schedule_slots set state = 'done', done_at = now(), done_by = ${by}, done_note = 'schedule suite'
       where id = ${slotId} returning id`;
    expect(await trial(engineerA, [done(SLOT_A, engineerA.id)])).toBe(1);
    expect(await trial(engineerB, [done(SLOT_CREW, engineerB.id)])).toBe(1);
    // Not a visit they are on.
    expect(await trial(engineerA, [done(SLOT_CREW, engineerA.id)])).toBe(0);
    for (const refused of [
      done(SLOT_A, manager.id),
      sql`update schedule_slots set starts_at = starts_at + interval '1 hour' where id = ${SLOT_A}`,
      sql`update schedule_slots set state = 'cancelled', cancel_reason = 'schedule suite' where id = ${SLOT_A}`,
      sql`update schedule_slots set state = 'done', done_at = now(), done_by = ${engineerA.id},
            ends_at = ends_at + interval '1 hour' where id = ${SLOT_A}`,
    ]) {
      expect(causeOf(await trial(engineerA, [refused])).code).toBe('42501');
    }
  });

  it("holds a visit's step to its project, its engineer and a crew's people to the company", async () => {
    const outside = await createTestUser([{ entityId: 2, roleKey: 'field_engineer' }]);
    const refusals: [SQL, string][] = [
      [
        sql`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at, ends_at,
              proposed_by, created_by)
            values (${newId()}, 1, ${project(1)}, ${step(2)}, ${engineerA.id}, '2098-08-01T04:00:00Z',
              '2098-08-01T05:00:00Z', ${manager.id}, ${manager.id})`,
        'schedule_slot_milestone_outside',
      ],
      [
        sql`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at, ends_at,
              proposed_by, created_by)
            values (${newId()}, 1, ${project(1)}, ${step(1)}, ${outside.id}, '2098-08-01T04:00:00Z',
              '2098-08-01T05:00:00Z', ${manager.id}, ${manager.id})`,
        'schedule_slot_person_outside',
      ],
      [
        sql`insert into crew_members (id, entity_id, crew_id, person_id, created_by)
            values (${newId()}, 1, ${CREW}, ${outside.id}, ${manager.id})`,
        'crew_person_outside',
      ],
      [
        sql`insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind, created_by)
            values (${newId()}, 1, ${outside.id}, '2098-08-01T00:00:00Z', '2098-08-02T00:00:00Z', 'leave',
              ${manager.id})`,
        'unavailability_person_outside',
      ],
    ];
    for (const [statement, constraint] of refusals) {
      expect({
        constraint,
        got: causeOf(await trial(manager, [statement])).constraint_name,
      }).toEqual({
        constraint,
        got: constraint,
      });
    }
  });

  it('a visit is for one step or one stage, and only a PM Surya Ghar project has stages', async () => {
    const visit = (at: { project: string; step: string | null; stage: string | null }) => sql`
      insert into schedule_slots (id, entity_id, project_id, milestone_id, subsidy_stage, engineer_id,
        starts_at, ends_at, proposed_by, created_by)
      values (${newId()}, 1, ${at.project}, ${at.step}, ${at.stage}, ${engineerA.id},
        '2098-08-01T04:00:00Z', '2098-08-01T05:00:00Z', ${manager.id}, ${manager.id}) returning id`;
    // The matrix fixture's subsidy project of company 1, and company 2's.
    const [subsidy, otherCompany] = await Promise.all(
      [1, 2].map(async (e) => {
        const [row] = await asMigrator(
          (m) => m<{ id: string }[]>`select project_id as id from subsidy_applications
                   where entity_id = ${e} and project_id::text like ${`${ENTITY_MATRIX_FIXTURE_PREFIX}%`}`,
        );
        if (!row) throw new Error('no subsidy project in the fixture');
        return row.id;
      }),
    );
    if (subsidy === undefined || otherCompany === undefined) throw new Error('unreachable');
    expect(await trial(manager, [visit({ project: subsidy, step: null, stage: 'survey' })])).toBe(
      1,
    );
    const refusals: [SQL, string][] = [
      [visit({ project: subsidy, step: null, stage: null }), 'schedule_slots_purpose_check'],
      [
        visit({ project: project(1), step: step(1), stage: 'survey' }),
        // The guard runs before the checks: the project has a step, not a stage.
        'schedule_slot_stage_outside',
      ],
      [
        visit({ project: subsidy, step: null, stage: 'feasibility' }),
        'schedule_slots_subsidy_stage_check',
      ],
      [visit({ project: project(1), step: null, stage: 'survey' }), 'schedule_slot_stage_outside'],
      // Another company's subsidy project.
      [
        visit({ project: otherCompany, step: null, stage: 'survey' }),
        'schedule_slot_stage_outside',
      ],
    ];
    for (const [statement, constraint] of refusals) {
      expect({
        constraint,
        got: causeOf(await trial(manager, [statement])).constraint_name,
      }).toEqual({ constraint, got: constraint });
    }
  });

  it('an engineer records no time away and no crew', async () => {
    for (const statement of [
      sql`insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind, created_by)
          values (${newId()}, 1, ${engineerA.id}, '2098-08-01T00:00:00Z', '2098-08-02T00:00:00Z', 'leave',
            ${engineerA.id})`,
      sql`insert into crews (id, entity_id, name, lead_id, created_by)
          values (${newId()}, 1, 'schedule suite', ${engineerA.id}, ${engineerA.id})`,
      sql`delete from unavailability where id = ${AWAY_A} returning id`,
    ]) {
      const result = await trial(engineerA, [statement]);
      expect(result === 0 || causeOf(result).message.includes('row-level security')).toBe(true);
    }
  });
});

describe('an agent writes no crew and no time away (J5 review M1)', () => {
  it('refuses the Orchestrator every write of crews, their members and time away', async () => {
    const removeMember = sql`delete from crew_members where id = ${CREW_MEMBER} returning id`;
    const removeAway = sql`delete from unavailability where id = ${AWAY_A} returning id`;
    const statements = [
      sql`insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind, created_by)
          values (${newId()}, 1, ${engineerA.id}, '2098-08-01T00:00:00Z', '2098-08-02T00:00:00Z', 'leave',
            (select app.user_id()))`,
      sql`insert into crews (id, entity_id, name, lead_id, created_by)
          values (${newId()}, 1, 'schedule suite agent crew', ${engineerA.id}, (select app.user_id()))`,
      sql`insert into crew_members (id, entity_id, crew_id, person_id, created_by)
          values (${newId()}, 1, ${CREW}, ${engineerA.id}, (select app.user_id()))`,
      sql`update crews set name = 'schedule suite renamed' where id = ${CREW} returning id`,
      removeMember,
      removeAway,
    ];
    // Refused by the guard (42501) before the policy is asked, by the policy, or no row found.
    for (const [i, statement] of statements.entries()) {
      const result = await trial(orchestrator, [statement]);
      const refused =
        result === 0 ||
        (result instanceof Error &&
          (causeOf(result).code === '42501' ||
            causeOf(result).message.includes('row-level security')));
      expect({ i, refused }).toEqual({ i, refused: true });
    }
    // The same writes from a scheduler go through (rolled back).
    expect(await trial(manager, [removeAway])).toBe(1);
    expect(await trial(manager, [removeMember])).toBe(1);
  });
});

describe("the time away of an approved leave is the platform's alone", () => {
  const workers = (entityIds: number[] = [1]) =>
    principalFor('system:workers', entityIds, { id: SYSTEM_WORKERS_PRINCIPAL_ID });
  const record = (entityId: number, leave = LEAVE_A) =>
    sql`select away_id from app.record_leave_unavailability(${entityId}::smallint, ${leave}::uuid)`;
  /** A row naming a leave, written straight into the table. */
  const linked = (entityId: number, personId: string) => sql`
    insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind, leave_request_id, created_by)
    values (${newId()}, ${entityId}, ${personId}, '2098-09-01T00:00:00Z', '2098-09-02T00:00:00Z', 'leave',
      ${LEAVE_A}, (select app.user_id())) returning id`;

  it('writes it once through its definer, refused to every person, agent and other company', async () => {
    expect(await trial(workers(), [record(1)])).toBe(1);
    expect(await trial(workers(), [record(1), record(1)])).toBe(0);
    // Another company's schedule never takes it, whichever companies the platform acts for.
    expect(await trial(workers([1, 2]), [record(2)])).toBe(0);
    for (const [who, company] of [
      [workers([2]), 1],
      [manager, 1],
      [engineerA, 1],
      [orchestrator, 1],
      [principalFor('executive', [1]), 1],
      [principalFor('hr_admin', [1]), 1],
    ] as const) {
      const code = causeOf(await trial(who, [record(company)])).code;
      expect({ who: who.roleKey, code }).toEqual({ who: who.roleKey, code: '42501' });
    }
  });

  it('refuses a row that names a leave to a scheduler and to the platform itself', async () => {
    // The table's own policies refuse the platform; it writes through its definer alone.
    for (const who of [manager, workers(), orchestrator]) {
      const refused = causeOf(await trial(who, [linked(1, engineerA.id)])).code;
      expect({ who: who.roleKey, refused }).toEqual({ who: who.roleKey, refused: '42501' });
    }
    // The platform records no other time away, and removes none.
    const plain = sql`
      insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind, created_by)
      values (${newId()}, 1, ${engineerA.id}, '2098-09-01T00:00:00Z', '2098-09-02T00:00:00Z', 'leave',
        (select app.user_id())) returning id`;
    expect(causeOf(await trial(workers(), [plain])).code).toBe('42501');
    expect(
      await trial(workers(), [
        record(1),
        sql`delete from unavailability where leave_request_id = ${LEAVE_A} returning id`,
      ]),
    ).toBe(0);
  });

  it('refuses its removal to a scheduler, whose own rows still go', async () => {
    await asMigrator(
      (m) => m`
        insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind, leave_request_id, created_by)
        values (${id(0x0041)}, 1, ${engineerA.id}, '2098-09-01T00:00:00Z', '2098-09-02T00:00:00Z',
          'leave', ${LEAVE_A}, ${SYSTEM_WORKERS_PRINCIPAL_ID})`,
    );
    const remove = (row: string) => sql`delete from unavailability where id = ${row} returning id`;
    const refused = causeOf(await trial(manager, [remove(id(0x0041))]));
    expect({ code: refused.code, constraint: refused.constraint_name }).toEqual({
      code: '23514',
      constraint: 'unavailability_approved_leave',
    });
    expect(await trial(manager, [remove(AWAY_A)])).toBe(1);
    await asMigrator((m) => m`delete from unavailability where id = ${id(0x0041)}`);
  });

  it('the platform takes a leave off the schedule through its definer, and no row a person recorded', async () => {
    const wrongPerson = () =>
      asMigrator(
        (m) => m`
          insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind, leave_request_id, created_by)
          values (${id(0x0042)}, 1, ${bothEngineer.id}, '2098-08-31T18:30:00Z', '2098-09-02T18:30:00Z',
            'leave', ${LEAVE_A}, ${SYSTEM_WORKERS_PRINCIPAL_ID})`,
      );
    await wrongPerson();
    try {
      // The row on the wrong person goes and the right one comes.
      const changes = await asPrincipal(workers(), async ({ tx }) => {
        const rows = (await tx.execute(
          sql`select change, away_person::text as person
                from app.record_leave_unavailability(1::smallint, ${LEAVE_A}::uuid) order by change`,
        )) as unknown as { change: string; person: string }[];
        return rows.map((r) => [r.change, r.person]);
      });
      expect(changes).toEqual([
        ['added', engineerA.id],
        ['removed', bothEngineer.id],
      ]);
      // By name too: exactly one of the staff record and the person.
      const byPerson = (employee: string | null, person: string | null) =>
        sql`select away_id from app.record_person_leave_unavailability(1::smallint, ${employee}::uuid, ${person}::uuid)`;
      expect(await trial(workers(), [byPerson(EMPLOYEE_A, null)])).toBe(0);
      expect(await trial(workers(), [byPerson(null, engineerA.id)])).toBe(0);
      for (const [employee, person] of [
        [null, null],
        [EMPLOYEE_A, engineerA.id],
      ] as const) {
        expect(causeOf(await trial(workers(), [byPerson(employee, person)])).code).toBe('22023');
      }
      expect(causeOf(await trial(manager, [byPerson(EMPLOYEE_A, null)])).code).toBe('42501');
      expect(causeOf(await trial(workers([2]), [byPerson(EMPLOYEE_A, null)])).code).toBe('42501');
      // The daily run takes no person of the company's visits off, and is the platform's alone.
      const settle = sql`select away_id from app.settle_leave_unavailability(1::smallint)`;
      expect(
        (
          (await asPrincipal(workers(), ({ tx }) =>
            tx.execute(
              sql`select away_leave::text as leave from app.settle_leave_unavailability(1::smallint)`,
            ),
          )) as unknown as { leave: string }[]
        ).filter((r) => r.leave === LEAVE_A),
      ).toEqual([]);
      expect(causeOf(await trial(manager, [settle])).code).toBe('42501');
      expect(causeOf(await trial(workers([2]), [settle])).code).toBe('42501');
      // A row recorded by hand stays, whatever the platform tries.
      expect(
        await trial(workers(), [sql`delete from unavailability where id = ${AWAY_A} returning id`]),
      ).toBe(0);
    } finally {
      await asMigrator((m) => m`delete from unavailability where leave_request_id = ${LEAVE_A}`);
    }
  });

  it('the inner functions answer nobody', async () => {
    for (const who of [workers(), manager, principalFor('executive', [1])]) {
      for (const call of [
        sql`select app.goes_on_visits(${engineerA.id}::uuid)`,
        sql`select app.on_visit_board(${engineerA.id}::uuid)`,
        sql`select * from app.leave_stretches(1::smallint, array[${LEAVE_A}::uuid])`,
        sql`select * from app.sync_leave_unavailability(1::smallint, array[${LEAVE_A}::uuid])`,
      ]) {
        expect(causeOf(await trial(who, [call])).code).toBe('42501');
      }
    }
  });

  it("the migration's own steps take off leave that is over or of people who go on no visits, and add what is missing", async () => {
    const file = readdirSync(MIGRATIONS).find((f) => f.endsWith('_fu_leave_cancel_fixes.sql'));
    const statements = readFileSync(`${MIGRATIONS}${file ?? ''}`, 'utf8').split(
      '--> statement-breakpoint',
    );
    const step = (starts: string) => {
      const found = statements.find((s) => s.replace(/^\s*(--.*\n)*/, '').startsWith(starts));
      if (found === undefined) throw new Error(`no step: ${starts}`);
      return found;
    };
    /** What stands of the leave after `steps`, from three rows of it, in a transaction undone. */
    const after = (...steps: string[]) =>
      asMigrator(async (m) => {
        await m`begin`;
        try {
          // The manager's row, as the earlier definer wrote it for every person with a sign-in, and
          // two of the engineer's: one long over, one to come.
          await m`insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind, leave_request_id, created_by)
            values (${id(0x0043)}, 1, ${manager.id}, '2098-08-31T18:30:00Z', '2098-09-01T18:30:00Z', 'leave', ${LEAVE_A}, ${manager.id}),
                   (${id(0x0045)}, 1, ${engineerA.id}, '2021-08-31T18:30:00Z', '2021-09-01T18:30:00Z', 'leave', ${LEAVE_A}, ${manager.id}),
                   (${id(0x0044)}, 1, ${engineerA.id}, '2098-09-01T18:30:00Z', '2098-09-02T18:30:00Z', 'leave', ${LEAVE_A}, ${manager.id})`;
          for (const statement of steps) await m.unsafe(statement);
          return await m<{ id: string; person: string }[]>`
            select id::text as id, person_id::text as person
              from unavailability where leave_request_id = ${LEAVE_A}`;
        } finally {
          await m`rollback`;
        }
      });
    const remove = step(
      'delete from public.unavailability u\n where u.leave_request_id is not null\n',
    );
    const add = step('insert into public.unavailability\n');
    expect((await after(remove, add)).map((r) => r.id)).toEqual([id(0x0044)]);
    // With none of the leave's rows there, the second step writes the engineer's.
    const none = `delete from public.unavailability where leave_request_id = '${LEAVE_A}'`;
    expect((await after(none, add)).map((r) => r.person)).toEqual([engineerA.id]);
  });

  it("holds the link to the leave's own company, and to time away of kind leave", async () => {
    const write = (entityId: number, kind: string) =>
      asMigrator(
        (m) => m`
          insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind, leave_request_id, created_by)
          values (${id(0x0040)}, ${entityId}, ${bothEngineer.id}, '2098-09-01T00:00:00Z',
            '2098-09-02T00:00:00Z', ${kind}, ${LEAVE_A}, ${manager.id})`,
      );
    await expect(write(2, 'leave')).rejects.toMatchObject({
      constraint_name: 'unavailability_leave_request_fk',
    });
    await expect(write(1, 'training')).rejects.toMatchObject({
      constraint_name: 'unavailability_leave_check',
    });
  });

  it('is a permission no person or agent role holds or may hold', async () => {
    const rows = await asMigrator(
      (m) => m<{ holders: string[]; staff: boolean; platform: boolean }[]>`
        select (select array_agg(r.key order by r.key) from role_permissions rp
                  join roles r on r.id = rp.role_id
                 where rp.permission_key = 'projects.unavailability.process') as holders,
               app.role_may_hold('project_manager', 'projects.unavailability.process') as staff,
               app.role_may_hold('system:workers', 'projects.unavailability.process') as platform`,
    );
    expect(rows).toEqual([{ holders: ['system:workers'], staff: false, platform: true }]);
  });
});

describe('app.schedule_busy()', () => {
  interface Busy {
    person_id: string;
    kind: string;
    item_id: string;
    entity_id: number;
    lat: string | null;
  }
  const busy = (who: Principal, people: string[], from: string, to: string) =>
    withRequestContext(
      who,
      {},
      async ({ tx }) =>
        (await tx.execute(
          sql`select person_id::text as person_id, kind, item_id::text as item_id, entity_id, lat::text as lat
              from app.schedule_busy(${`{${people.join(',')}}`}::uuid[], ${from}::timestamptz, ${to}::timestamptz)
             order by item_id`,
        )) as unknown as Busy[],
    );

  it("tells a scheduler another company's visit of their person, when and never where", async () => {
    expect(
      await busy(
        manager,
        [bothEngineer.id, engineerA.id],
        '2098-06-30T00:00:00Z',
        '2098-07-03T00:00:00Z',
      ),
    ).toEqual([
      {
        person_id: bothEngineer.id,
        kind: 'slot',
        item_id: SLOT_OTHER_COMPANY,
        entity_id: 2,
        lat: null,
      },
      { person_id: engineerA.id, kind: 'away', item_id: AWAY_A, entity_id: 1, lat: null },
    ]);
  });

  it("answers another company's time away without its kind (J5 review M2)", async () => {
    const theirs = id(0x0030);
    await asMigrator(
      (
        m,
      ) => m`insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind, created_by)
        values (${theirs}, 2, ${bothEngineer.id}, '2098-07-01T00:00:00Z', '2098-07-02T00:00:00Z', 'leave',
          ${manager.id})`,
    );
    const rows = await withRequestContext(
      manager,
      {},
      async ({ tx }) =>
        (await tx.execute(
          sql`select item_id::text as item_id, entity_id, away_kind
              from app.schedule_busy(${`{${bothEngineer.id},${engineerA.id}}`}::uuid[],
                                     '2098-06-30T00:00:00Z'::timestamptz, '2098-07-03T00:00:00Z'::timestamptz)
             where kind = 'away' order by item_id`,
        )) as unknown as { item_id: string; entity_id: number; away_kind: string | null }[],
    );
    expect(rows).toEqual([
      { item_id: AWAY_A, entity_id: 1, away_kind: 'leave' },
      { item_id: theirs, entity_id: 2, away_kind: null },
    ]);
  });

  it('answers each crew member for a crew visit, and nothing for a person outside the companies', async () => {
    const now = new Date();
    const from = new Date(now.getTime() - 86_400_000).toISOString();
    const to = new Date(now.getTime() + 86_400_000).toISOString();
    const outside = await createTestUser([{ entityId: 3, roleKey: 'field_engineer' }]);
    expect(
      (await busy(manager, [engineerB.id, outside.id], from, to)).map((r) => [
        r.person_id,
        r.item_id,
      ]),
    ).toEqual([[engineerB.id, SLOT_CREW]]);
  });

  it('is refused to an engineer, and to a window over 15 days', async () => {
    const refused = (who: Principal, to: string) =>
      busy(who, [engineerA.id], '2098-07-01T00:00:00Z', to).then(
        () => 'answered',
        (e: unknown) => causeOf(e as Error).code,
      );
    expect(await refused(engineerA, '2098-07-02T00:00:00Z')).toBe('42501');
    expect(await refused(manager, '2098-07-17T00:00:00Z')).toBe('22023');
  });
});
