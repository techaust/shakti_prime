// Nobody is booked who cannot come (docs/runs/phase7/fu-booked-and-away.md), at the database: the
// definers in front of the one rule of who cannot come and of who decides a request. Each checks its
// caller and the companies of the request, is granted to the two request pools alone and has an empty
// search path; the rule itself is a plain function no request role may call. What the rule says of
// each state is in packages/domain (booked-and-away.test.ts, who-decides.test.ts). The visits use
// the role × company fixture's projects of companies 1 and 2.
import { newId, type Principal, type RoleKey } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withRequestContext } from '../../src/context';
import {
  asMigrator,
  closeDb,
  createTestUser,
  ENTITY_MATRIX_FIXTURE_PREFIX,
  entityMatrixFixture,
  principalFor,
  removeEntityMatrixFixture,
  withoutContext,
} from '../../src/testing/index';

const like = '01990000-0000-7000-8000-0000004b%';
const id = (n: number): string => `${like.slice(0, -1)}${n.toString(16).padStart(4, '0')}`;
const fixture = (e: number, offset: number): string =>
  `${ENTITY_MATRIX_FIXTURE_PREFIX}${((e << 8) | offset).toString(16).padStart(4, '0')}`;

const VISIT = { here: id(1), there: id(2), leftBehind: id(3) };
const STAFF = { lead: id(0x10), engineer: id(0x11), other: id(0x12) };
const TYPE = id(0x20);
const LEAVE = id(0x21);
const DAY = '2094-03-03';

let exec: Principal;
let hr: Principal;
let gm: Principal;
let gmThere: Principal;
let manager: Principal;
let lead: Principal;
let otherLead: Principal;
let engineer: Principal;
/** Their role in company 1 opens no project any more, and a booked visit stands in their name. */
let moved: Principal;

async function person(role: RoleKey, entities: number[], acting = entities): Promise<Principal> {
  const user = await createTestUser(
    entities.map((entityId) => ({ entityId, roleKey: role })),
    { name: `away suite ${role}` },
  );
  return principalFor(role, acting, { id: user.id });
}

async function removeRows(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from schedule_slots where id::text like ${like}`;
      await tx`delete from project_assignments where id::text like ${like}`;
      await tx`delete from leave_requests where id::text like ${like}`;
      await tx`update employees set manager_id = null where id::text like ${like}`;
      await tx`delete from employees where id::text like ${like}`;
      await tx`delete from leave_types where id::text like ${like}`;
    }),
  );
}

beforeAll(async () => {
  await removeRows();
  await entityMatrixFixture();
  exec = await person('executive', [1, 2, 3, 4]);
  hr = await person('hr_admin', [1, 2, 3, 4]);
  gm = await person('general_manager', [1]);
  gmThere = await person('general_manager', [2]);
  manager = await person('project_manager', [1]);
  lead = await person('sales_team_lead', [1]);
  otherLead = await person('sales_team_lead', [1]);
  engineer = await person('field_engineer', [1, 2], [1]);
  moved = await person('store_manager', [1]);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into employees (id, entity_id, user_id, name, joined_on, manager_id, created_by)
        values (${STAFF.lead}, 1, ${lead.id}, 'away suite lead', '2020-01-01', null, ${hr.id}),
               (${STAFF.other}, 1, ${otherLead.id}, 'away suite other lead', '2020-01-01', null, ${hr.id})`;
      await tx`insert into employees (id, entity_id, user_id, name, joined_on, manager_id, created_by)
        values (${STAFF.engineer}, 1, ${engineer.id}, 'away suite engineer', '2020-01-01',
                ${STAFF.lead}, ${hr.id})`;
      await tx`insert into leave_types (id, entity_id, name, days_per_year, carries_forward, is_paid, created_by)
        values (${TYPE}, 1, 'away suite leave', 12, false, true, ${hr.id})`;
      await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date, to_date,
                 days, state, note, requested_by)
        values (${LEAVE}, 1, ${STAFF.engineer}, ${TYPE}, ${DAY}, ${DAY}, 1, 'requested',
                'away suite reason', ${engineer.id})`;
      const visit = (slot: string, e: number, who: string, from: string) => tx`
        insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at,
                                    ends_at, state, confirmed_at, confirmed_by, proposed_by, created_by)
        values (${slot}, ${e}, ${fixture(e, 0x90)}, ${fixture(e, 0x92)}, ${who},
                ${`${DAY}T${from}:00+05:30`}, ${`${DAY}T${from}:00+05:30`}::timestamptz + interval '1 hour',
                'confirmed', now(), ${manager.id}, ${manager.id}, ${manager.id})`;
      // On the project of company 1, so the visit there is theirs to go on.
      await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        values (${id(0x30)}, 1, ${fixture(1, 0x90)}, ${engineer.id}, ${manager.id})`;
      await visit(VISIT.here, 1, engineer.id, '10:00');
      await visit(VISIT.there, 2, engineer.id, '15:00');
      await visit(VISIT.leftBehind, 1, moved.id, '10:00');
    }),
  );
});

afterAll(async () => {
  await removeRows();
  await removeEntityMatrixFixture();
  await closeDb();
});

/** This suite's visits, people or names a definer answers, or the code it refuses with, by pool. */
async function asked(principal: Principal, query: SQL): Promise<string[] | string> {
  const answers = await Promise.all(
    [false, true].map((reader) =>
      withRequestContext(
        principal,
        {},
        async ({ tx }) =>
          ((await tx.execute(query)) as unknown as { a: string }[]).map((r) => r.a).sort(),
        { reader },
      ).catch((e: unknown) => {
        const cause = (e instanceof Error && e.cause instanceof Error ? e.cause : e) as {
          code?: string;
        };
        return cause.code ?? 'no code';
      }),
    ),
  );
  expect(answers[1]).toEqual(answers[0]);
  return answers[0] ?? 'no answer';
}
const REFUSED = '42501';

describe('app.visits_in_leave(): the visits in days asked for, to whoever may decide them', () => {
  const q = sql`select slot_id::text as a from app.visits_in_leave(${LEAVE}::uuid)`;

  it('HR, an Executive, the General Manager and the person’s own manager; in every company', async () => {
    const both = [VISIT.here, VISIT.there].sort();
    for (const who of [hr, exec, gm, lead]) expect(await asked(who, q)).toEqual(both);
  });

  it('nothing to another team’s lead or another company; refused without the right', async () => {
    expect(await asked(otherLead, q)).toEqual([]);
    expect(await asked(gmThere, q)).toEqual([]);
    for (const who of [manager, engineer, moved]) expect(await asked(who, q)).toBe(REFUSED);
  });
});

describe('app.visits_after_last_day(): the visits after a day, to HR', () => {
  const q = (day: string) =>
    sql`select slot_id::text as a from app.visits_after_last_day(${STAFF.engineer}::uuid, ${day}::date)`;

  it('answers HR and an Executive, from the day after it', async () => {
    const both = [VISIT.here, VISIT.there].sort();
    for (const who of [hr, exec]) expect(await asked(who, q('2094-03-02'))).toEqual(both);
    expect(await asked(hr, q(DAY))).toEqual([]);
  });

  it('refuses everybody else, and answers nothing of a company outside the request', async () => {
    for (const who of [gm, lead, manager, engineer]) {
      expect(await asked(who, q('2094-03-02'))).toBe(REFUSED);
    }
    const hrThere = principalFor('hr_admin', [2], { id: hr.id });
    expect(await asked(hrThere, q('2094-03-02'))).toEqual([]);
  });
});

describe('app.visits_of_role(): the visits a role leaves behind, to whoever changes roles', () => {
  const q = (...companies: number[]) =>
    sql`select slot_id::text as a
          from app.visits_of_role(${engineer.id}::uuid, ${`{${companies.join(',')}}`}::smallint[])`;

  it('answers an Executive, of the companies named; none of none', async () => {
    expect(await asked(exec, q(1))).toEqual([VISIT.here]);
    expect(await asked(exec, q(1, 2))).toEqual([VISIT.here, VISIT.there].sort());
    expect(await asked(exec, q())).toEqual([]);
  });

  it('refuses everybody else, and a company outside the request', async () => {
    for (const who of [hr, gm, manager, engineer]) expect(await asked(who, q(1))).toBe(REFUSED);
    expect(await asked(principalFor('executive', [2], { id: exec.id }), q(1))).toBe(REFUSED);
  });
});

describe('app.visits_needing_somebody() and app.schedule_people(): to whoever reads the company’s projects', () => {
  const needing = (e: number) =>
    sql`select slot_id::text as a from app.visits_needing_somebody(${e}::smallint)
         where slot_id::text like ${like}`;
  const people = (e: number, days = 1, count = 0) =>
    sql`select why as a from app.schedule_people(${e}::smallint,
          ${`{${[engineer.id, moved.id, ...Array.from({ length: count }, newId)].join(',')}}`}::uuid[],
          ${`${DAY}T00:00:00+05:30`}::timestamptz,
          ${`${DAY}T00:00:00+05:30`}::timestamptz + make_interval(days => ${days}))`;

  it('names the visit left behind, and says each state in one word', async () => {
    for (const who of [manager, gm, exec]) {
      expect(await asked(who, needing(1))).toEqual([VISIT.leftBehind]);
      expect(await asked(who, people(1))).toEqual(['asked', 'no_role']);
    }
  });

  it('refuses who reads no company’s projects, and another company', async () => {
    for (const who of [hr, engineer, moved, lead]) {
      for (const q of [needing(1), people(1)]) expect(await asked(who, q)).toBe(REFUSED);
    }
    for (const q of [needing(2), people(2)]) expect(await asked(manager, q)).toBe(REFUSED);
  });

  it('answers at most 15 days and 200 people', async () => {
    expect(await asked(manager, people(1, 16))).toBe('22023');
    expect(await asked(manager, people(1, 1, 200))).toBe('22023');
    expect(await asked(manager, people(1, 0))).toBe('22023');
  });
});

describe('app.deciders_of(), app.managers_who_decide() and app.decides_in_place(): who decides, by name', () => {
  const of = (permission: string, employee = STAFF.engineer) =>
    sql`select user_id::text as a
          from app.deciders_of(${permission}, array[${employee}]::uuid[])`;

  it('answers the person, their manager and whoever decides for the company or keeps its staff', async () => {
    for (const who of [engineer, lead, gm, hr, exec]) {
      expect(await asked(who, of('hr.leave.approve'))).toEqual([lead.id]);
      expect(await asked(who, of('finance.expense.approve'))).toEqual([lead.id]);
    }
    // Who decides claims of the company, and no leave.
    expect(await asked(manager, of('finance.expense.approve'))).toEqual([lead.id]);
    expect(await asked(manager, of('hr.leave.approve'))).toEqual([]);
  });

  it('answers nothing of a colleague or another company, and of no other right', async () => {
    for (const who of [otherLead, moved, gmThere]) {
      expect(await asked(who, of('hr.leave.approve'))).toEqual([]);
    }
    expect(await asked(engineer, of('hr.leave.approve', STAFF.lead))).toEqual([]);
    expect(await asked(exec, of('finance.cost.read'))).toBe('22023');
  });

  it('tells HR which of the staff may decide and who does in their place, and nobody else', async () => {
    const may = (e: number) =>
      sql`select employee_id::text || ' ' || leave || ' ' || claims as a
            from app.managers_who_decide(${e}::smallint) where employee_id::text like ${like}`;
    const place = (e: number) =>
      sql`select user_id::text as a from app.decides_in_place(${e}::smallint)`;
    for (const who of [hr, exec]) {
      expect(await asked(who, may(1))).toEqual([
        `${STAFF.lead} true true`,
        `${STAFF.other} true true`,
      ]);
      expect(await asked(who, place(1))).toContain(gm.id);
    }
    for (const who of [gm, lead, manager, engineer]) {
      for (const q of [may(1), place(1)]) expect(await asked(who, q)).toBe(REFUSED);
    }
    const hrThere = principalFor('hr_admin', [2], { id: hr.id });
    for (const q of [may(1), place(1)]) expect(await asked(hrThere, q)).toBe(REFUSED);
  });
});

describe('who may call them', () => {
  const RULES = [
    'not_at_work',
    'visits_to_come_of',
    'visits_without_their_person',
    'who_cannot_come',
    'who_decides',
  ];
  const DOORS = [
    'deciders_of',
    'decides_in_place',
    'managers_who_decide',
    'schedule_people',
    'visits_after_last_day',
    'visits_in_leave',
    'visits_needing_somebody',
    'visits_of_role',
  ];

  it('the rules are closed to every login role, the doors open to the two request pools', async () => {
    const rows = await asMigrator(
      (m) => m<{ name: string; definer: boolean; path: string[]; roles: string[] }[]>`
        select p.proname as name, p.prosecdef as definer, p.proconfig as path,
               array(select r.rolname::text from pg_roles r
                      where r.rolname in ('app_user', 'app_reader', 'readonly_reporter',
                                          'auth_service', 'outbox_publisher', 'webhook_receiver')
                        and has_function_privilege(r.rolname, p.oid, 'EXECUTE') order by 1) as roles
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'app' and p.proname = any(${[...RULES, ...DOORS]}) order by p.proname`,
    );
    expect(rows.map((r) => r.name)).toEqual([...RULES, ...DOORS].sort());
    for (const { name, definer, path, roles } of rows) {
      const door = DOORS.includes(name);
      expect({ name, definer, path, roles }).toEqual({
        name,
        definer: door,
        path: ['search_path=""'],
        roles: door ? ['app_reader', 'app_user'] : [],
      });
    }
  });

  it('nobody without a request', async () => {
    for (const q of [
      sql`select * from app.visits_in_leave(${LEAVE}::uuid)`,
      sql`select * from app.visits_after_last_day(${STAFF.engineer}::uuid, ${DAY}::date)`,
      sql`select * from app.visits_of_role(${engineer.id}::uuid, '{1}'::smallint[])`,
      sql`select * from app.visits_needing_somebody(1::smallint)`,
      sql`select * from app.deciders_of('hr.leave.approve', array[${STAFF.engineer}]::uuid[])`,
      sql`select * from app.managers_who_decide(1::smallint)`,
      sql`select * from app.decides_in_place(1::smallint)`,
    ]) {
      await expect(withoutContext(q)).rejects.toMatchObject({ cause: { code: REFUSED } });
    }
  });
});
