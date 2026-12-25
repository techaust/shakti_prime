import {
  AGENT_PRINCIPAL_IDS,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type Principal,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ALL_ENTITY_IDS,
  asMigrator,
  asPrincipal,
  closeDb,
  createTestExecutive,
  createTestUser,
  principalFor,
  withoutContext,
  type MigratorTx,
} from '../../src/testing/index';

// The definers of a person who leaves (docs/05-database.md §4.1): who may ask each, for which
// companies, and what the database itself refuses whatever a command does. What the notices, the
// list and the closing answer is proved in packages/domain (person-leaves.test.ts).

afterAll(closeDb);

const E = 2;
const OTHER = 3;
let gone: { id: string; employeeId: string };
const workers = (entityIds = [E]) =>
  principalFor('system:workers', entityIds, { id: SYSTEM_WORKERS_PRINCIPAL_ID });

beforeAll(async () => {
  const user = await createTestUser([{ entityId: E, roleKey: 'store_manager' }]);
  gone = { id: user.id, employeeId: newId() };
  await asMigrator(
    (
      m,
    ) => m`insert into employees (id, entity_id, user_id, name, joined_on, active, left_on, created_by)
             values (${gone.employeeId}, ${E}, ${user.id}, 'Gone', '2024-04-01', false, '2025-03-31',
                     ${user.id})`,
  );
});

async function ask(who: Principal, statement: SQL): Promise<Record<string, unknown>[]> {
  return asPrincipal(who, async ({ tx }) =>
    ((await tx.execute(statement)) as unknown as Record<string, unknown>[]).map((r) => ({ ...r })),
  );
}
const refused = { cause: { code: '42501' } };

const ASKED = {
  executive_reach: {
    sql: () => sql`select app.executive_reach()`,
    holder: () => principalFor('executive', [E]),
  },
  still_manages_people: {
    sql: () => sql`select app.still_manages_people()`,
    holder: () => principalFor('executive', [E]),
  },
  user_has_password: {
    sql: () => sql`select app.user_has_password(${gone.id}::uuid)`,
    holder: () => principalFor('executive', [E]),
  },
  person_has_left: {
    sql: () => sql`select app.person_has_left(${gone.id}::uuid, '2026-01-01'::date)`,
    holder: () => principalFor('executive', [E]),
  },
  people_on_staff: {
    sql: () => sql`select app.people_on_staff(array[${gone.id}]::uuid[], '2026-01-01'::date)`,
    holder: () => principalFor('executive', [E]),
  },
  caller_has_left: {
    sql: () => sql`select app.caller_has_left()`,
    holder: () => principalFor('hr_admin', [E]),
  },
  left_sign_ins: {
    sql: () => sql`select * from app.left_sign_ins('2026-01-01'::date, null)`,
    holder: () => principalFor('executive', [E]),
  },
  left_person: {
    sql: () => sql`select * from app.left_person(${gone.id}::uuid, '2026-01-01'::date)`,
    holder: () => principalFor('executive', [E]),
  },
  night_closed_sign_ins: {
    sql: () => sql`select * from app.night_closed_sign_ins(now())`,
    holder: () => principalFor('hr_admin', [E]),
  },
  employee_leaving: {
    sql: () => sql`select * from app.employee_leaving(${gone.employeeId}::uuid)`,
    holder: () => principalFor('hr_admin', [E]),
  },
  notice_left_sign_ins: {
    sql: () =>
      sql`select * from app.notice_left_sign_ins(${E}::smallint, '2026-01-01'::date, null, null, 1)`,
    holder: () => workers(),
  },
  close_left_sign_ins: {
    sql: () => sql`select * from app.close_left_sign_ins(${E}::smallint, 0)`,
    holder: () => workers(),
  },
  settle_left_statuses: {
    sql: () => sql`select app.settle_left_statuses(${E}::smallint, 0)`,
    holder: () => workers(),
  },
} satisfies Record<string, { sql: () => SQL; holder: () => Principal }>;

describe('who may ask', () => {
  it.each(Object.entries(ASKED))(
    '%s answers its holder and refuses everybody else',
    async (name, asked) => {
      const holder = asked.holder();
      await expect(ask(holder, asked.sql())).resolves.toBeDefined();
      const others = [
        principalFor('executive', [E]),
        principalFor('general_manager', [E]),
        principalFor('hr_admin', [E]),
        principalFor('tele_caller_cc', [E]),
        principalFor('agent:chief', [E], { id: AGENT_PRINCIPAL_IDS['agent:chief'] }),
        workers(),
      ].filter(
        (p) =>
          p.roleKey !== holder.roleKey &&
          // What HR reads is the Executive's too, who may mark a person as left and put them back.
          !(
            ['employee_leaving', 'night_closed_sign_ins', 'caller_has_left'].includes(name) &&
            p.roleKey === 'executive'
          ),
      );
      for (const who of others) {
        await expect(ask(who, asked.sql()), who.roleKey).rejects.toMatchObject(refused);
      }
      await expect(withoutContext(asked.sql())).rejects.toMatchObject(refused);
    },
  );

  it('is open to the request roles as each needs, and the inner functions to nobody', async () => {
    const rows = await asMigrator(
      (m) => m<{ name: string; roles: string[] }[]>`
        select p.proname as name,
               array(select r from unnest(array['app_user', 'app_reader', 'readonly_reporter']) r
                      where has_function_privilege(r, p.oid, 'execute')) as roles
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'app'
         where p.proname = any (${[...Object.keys(ASKED), 'left_staff', 'left_to_close', 'night_closes', 'widest_executive', 'entities_archive_guard']})
         order by p.proname`,
    );
    expect(Object.fromEntries(rows.map((r) => [r.name, r.roles]))).toEqual({
      caller_has_left: ['app_user'],
      close_left_sign_ins: ['app_user'],
      employee_leaving: ['app_user', 'app_reader'],
      entities_archive_guard: [],
      executive_reach: ['app_user'],
      left_person: ['app_user', 'app_reader'],
      left_sign_ins: ['app_user', 'app_reader'],
      left_staff: [],
      left_to_close: [],
      night_closes: [],
      night_closed_sign_ins: ['app_user', 'app_reader'],
      notice_left_sign_ins: ['app_user'],
      people_on_staff: ['app_user', 'app_reader'],
      person_has_left: ['app_user'],
      settle_left_statuses: ['app_user'],
      still_manages_people: ['app_user'],
      user_has_password: ['app_user'],
      widest_executive: [],
    });
  });
});

describe('for which companies', () => {
  it('answers for the companies of the request alone', async () => {
    const list = sql`select user_id from app.left_sign_ins('2026-01-01'::date, null) where user_id = ${gone.id}`;
    expect(await ask(principalFor('executive', [E]), list)).toHaveLength(1);
    expect(await ask(principalFor('executive', [OTHER]), list)).toEqual([]);
    const question = sql`select sign_in from app.employee_leaving(${gone.employeeId}::uuid)`;
    expect(await ask(principalFor('hr_admin', [E]), question)).toEqual([{ sign_in: 'open' }]);
    expect(await ask(principalFor('hr_admin', [OTHER]), question)).toEqual([]);
    const person = sql`select * from app.left_person(${gone.id}::uuid, '2026-01-01'::date)`;
    expect(await ask(principalFor('executive', [E]), person)).toEqual([
      { left_on: '2025-03-31', can_sign_in: true, taken_off: false },
    ]);
    expect(await ask(principalFor('executive', [OTHER]), person)).toEqual([]);
    const elsewhere = principalFor('executive', [OTHER]);
    await expect(ask(elsewhere, ASKED.user_has_password.sql())).rejects.toMatchObject(refused);
    await expect(ask(elsewhere, ASKED.person_has_left.sql())).rejects.toMatchObject(refused);
    for (const { sql: statement } of [
      ASKED.close_left_sign_ins,
      ASKED.settle_left_statuses,
      ASKED.notice_left_sign_ins,
    ]) {
      await expect(ask(workers([OTHER]), statement())).rejects.toMatchObject(refused);
    }
  });

  it('leaves out whom the night closes by itself, only of the days since its last run', async () => {
    const asked = async (since: string | null) =>
      ask(
        principalFor('executive', [E]),
        sql`select user_id from app.left_sign_ins('2025-04-01'::date, ${since}::timestamptz)
             where user_id = ${gone.id}`,
      );
    // Written down now: a night before it had no turn, and one after it had.
    expect(await asked('2025-03-31T18:30:00Z')).toEqual([]);
    expect(await asked('2999-03-31T18:30:00Z')).toHaveLength(1);
    expect(await asked(null)).toHaveLength(1);
  });

  it('tells whoever keeps the staff list whether they have left themselves, whatever the company, and nothing else', async () => {
    const answer = async (id: string, entityIds: number[]) =>
      ask(principalFor('hr_admin', entityIds, { id }), sql`select app.caller_has_left() as "left"`);
    const person = async (entityId: number, over: { leftOn?: string; takenOff?: string } = {}) => {
      const user = await createTestUser([{ entityId, roleKey: 'hr_admin' }]);
      await asMigrator(
        (m) => m`insert into employees (id, entity_id, user_id, name, joined_on, active, left_on,
                                        former_user_id, former_user_on, created_by)
                 values (${newId()}, ${entityId}, ${over.takenOff === undefined ? user.id : null},
                         'HR', '2020-04-01', ${over.leftOn === undefined}, ${over.leftOn ?? null},
                         ${over.takenOff === undefined ? null : user.id}, ${over.takenOff ?? null},
                         ${user.id})`,
      );
      return user.id;
    };
    const works = await person(OTHER);
    const left = await person(OTHER, { leftOn: '2025-03-31' });
    const ahead = await person(OTHER, { leftOn: '2999-03-31' });
    const takenOff = await person(OTHER, { leftOn: '2025-03-31', takenOff: '2021-01-01' });
    const runsOn = await person(OTHER, { takenOff: '2021-01-01' });
    // One row with one yes or no, the same for each choice of companies.
    for (const companies of [[E], [OTHER], [E, OTHER]]) {
      expect(await answer(works, companies)).toEqual([{ left: false }]);
      expect(await answer(left, companies)).toEqual([{ left: true }]);
      expect(await answer(ahead, companies)).toEqual([{ left: true }]);
      expect(await answer(takenOff, companies)).toEqual([{ left: true }]);
      expect(await answer(runsOn, companies)).toEqual([{ left: false }]);
    }
  });

  it('says of the people of the request alone whether a company in use has them on its staff list', async () => {
    const back = await createTestUser([{ entityId: E, roleKey: 'store_manager' }]);
    const record = newId();
    await asMigrator(
      (m) => m`insert into employees (id, entity_id, user_id, name, joined_on, created_by)
               values (${record}, ${OTHER}, ${back.id}, 'Back', '2024-04-01', ${back.id})`,
    );
    const listed = sql`select app.people_on_staff(
      array[${back.id}, ${gone.id}, ${newId()}, null]::uuid[], '2026-01-01'::date) as id`;
    // The company that has them may be one the request leaves out: it is not named.
    expect(await ask(principalFor('executive', [E]), listed)).toEqual([{ id: back.id }]);
    expect(await ask(principalFor('executive', [OTHER]), listed)).toEqual([]);
    // From the last day on they are on it no more, and a company in the archive has nobody.
    const has = async (tx: MigratorTx, day: string) => {
      await tx`select set_config('app.user_id', ${back.id}, true),
                      set_config('app.entity_ids', ${`{${String(E)}}`}, true),
                      set_config('app.permissions', 'admin.users.write:all', true)`;
      return (await tx`select app.people_on_staff(array[${back.id}]::uuid[], ${day}::date)`).length;
    };
    const undone = new Error('rolled back');
    await expect(
      asMigrator((m) =>
        m.begin(async (tx) => {
          expect(await has(tx, '2026-01-01')).toBe(1);
          await tx`update employees set active = false, left_on = '2026-01-01' where id = ${record}`;
          expect(await has(tx, '2025-12-31')).toBe(1);
          expect(await has(tx, '2026-01-01')).toBe(0);
          await tx`update entities set archived_at = now() where id = ${OTHER}`;
          expect(await has(tx, '2025-12-31')).toBe(0);
          throw undone;
        }),
      ),
    ).rejects.toBe(undone);
  });

  it('still manages people only while the sign-in is open and the role stands in each company asked for', async () => {
    const still = async (who: Principal) =>
      (await ask(who, sql`select app.still_manages_people() as yes`))[0]?.yes;
    const exec = await createTestExecutive([E, OTHER]);
    expect(await still(exec)).toBe(true);
    expect(await still({ ...exec, entityIds: [OTHER] })).toBe(true);
    expect(await still({ ...exec, entityIds: [...ALL_ENTITY_IDS] })).toBe(false);
    await asMigrator(
      (m) => m`update user_entity_roles set role_id = (select id from roles where key = 'accounts')
                where user_id = ${exec.id} and entity_id = ${E}`,
    );
    expect(await still(exec)).toBe(false);
    expect(await still({ ...exec, entityIds: [OTHER] })).toBe(true);
    await asMigrator((m) => m`update users set status = 'invited' where id = ${exec.id}`);
    expect(await still({ ...exec, entityIds: [OTHER] })).toBe(false);
  });
});

describe('a company in the archive', () => {
  const undo = new Error('rolled back');
  /** Runs in one transaction that is rolled back, where the people given are the only active Executives. */
  async function onlyExecutives(
    people: Principal[],
    fn: (tx: MigratorTx, reach: () => Promise<number>) => Promise<void>,
  ): Promise<void> {
    await expect(
      asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`update users set status = 'suspended'
                    where status = 'active' and id <> all (${people.map((p) => p.id)}::uuid[])
                      and id in (select r.user_id from user_entity_roles r
                                   join roles o on o.id = r.role_id where o.key = 'executive')`;
          await fn(tx, async () => {
            const [row] = await tx<{ n: number }[]>`select app.widest_executive(null) as n`;
            return row?.n ?? -1;
          });
          throw undo;
        }),
      ),
    ).rejects.toBe(undo);
  }
  const archive = (tx: MigratorTx, id: number) =>
    tx`update entities set archived_at = now() where id = ${id}`;

  it('counts for nobody: an Executive of that company alone is not one who remains', async () => {
    const one = await createTestExecutive([OTHER]);
    const two = await createTestExecutive([1, OTHER]);
    await onlyExecutives([one, two], async (tx, reach) => {
      expect(await reach()).toBe(2);
      await archive(tx, OTHER);
      expect(await reach()).toBe(1);
      await tx`update users set status = 'suspended' where id = ${two.id}`;
      expect(await reach()).toBe(0);
    });
  });

  it('is not made of the only company in use of the last Executive', async () => {
    const one = await createTestExecutive([OTHER]);
    await onlyExecutives([one], async (tx) => {
      // Another company goes: the last Executive keeps theirs.
      await archive(tx, E);
      await expect(tx.savepoint((sp) => archive(sp, OTHER))).rejects.toMatchObject({
        code: '23514',
        constraint_name: 'entities_last_executive',
      });
    });
    // One who holds another in use as well is no reason to refuse, and nor is there being nobody.
    const two = await createTestExecutive([1, OTHER]);
    await onlyExecutives([one, two], async (tx, reach) => {
      await archive(tx, OTHER);
      expect(await reach()).toBe(1);
    });
    await onlyExecutives([], async (tx, reach) => {
      await archive(tx, OTHER);
      expect(await reach()).toBe(0);
    });
  });

  it('leaves one who holds every company holding every one in use, and gives theirs back with it', async () => {
    const all = await createTestExecutive();
    const rest = await createTestExecutive(ALL_ENTITY_IDS.filter((id) => id !== OTHER));
    const inUse = ALL_ENTITY_IDS.length;
    await onlyExecutives([all, rest], async (tx, reach) => {
      expect(await reach()).toBe(inUse);
      await archive(tx, OTHER);
      expect(await reach()).toBe(inUse - 1);
      await tx`update entities set archived_at = null where id = ${OTHER}`;
      expect(await reach()).toBe(inUse);
      // While it was away the other Executive held every company in use, so the first might go.
      await archive(tx, OTHER);
      await tx`update users set status = 'suspended' where id = ${all.id}`;
      expect(await reach()).toBe(inUse - 1);
      // Taken back into use with nobody who holds it: not refused, and the widest still counts, so
      // the people of the other companies are managed as before.
      await tx`update entities set archived_at = null where id = ${OTHER}`;
      expect(await reach()).toBe(inUse - 1);
    });
  });
});
