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
  person_left_on: {
    sql: () => sql`select app.person_left_on(${gone.id}::uuid, '2026-01-01'::date)`,
    holder: () => principalFor('executive', [E]),
  },
  left_sign_ins: {
    sql: () => sql`select * from app.left_sign_ins('2026-01-01'::date, null)`,
    holder: () => principalFor('executive', [E]),
  },
  employee_sign_in: {
    sql: () => sql`select * from app.employee_sign_in(${gone.employeeId}::uuid)`,
    holder: () => principalFor('hr_admin', [E]),
  },
  notice_left_sign_ins: {
    sql: () =>
      sql`select * from app.notice_left_sign_ins(${E}::smallint, '2026-01-01'::date, null, null, 1)`,
    holder: () => workers(),
  },
  closed_sign_ins: {
    sql: () => sql`select * from app.closed_sign_ins(now() - interval '1 day')`,
    holder: () => principalFor('hr_admin', [E]),
  },
  notice_closed_sign_ins: {
    sql: () => sql`select * from app.notice_closed_sign_ins(${E}::smallint, now(), 1)`,
    holder: () => workers(),
  },
  close_left_sign_ins: {
    sql: () => sql`select * from app.close_left_sign_ins(${E}::smallint, 0, true)`,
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
          // Both are the Executive's too, who may mark a person as left and take them back.
          !(['employee_sign_in', 'closed_sign_ins'].includes(name) && p.roleKey === 'executive'),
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
         where p.proname = any (${[...Object.keys(ASKED), 'left_staff', 'left_people', 'executive_in_use', 'on_staff', 'widest_executive', 'entities_archive_guard', 'notice_person', 'attendance_away_days']})
         order by p.proname`,
    );
    expect(Object.fromEntries(rows.map((r) => [r.name, r.roles]))).toEqual({
      attendance_away_days: ['app_user', 'app_reader'],
      close_left_sign_ins: ['app_user'],
      closed_sign_ins: ['app_user', 'app_reader'],
      employee_sign_in: ['app_user', 'app_reader'],
      entities_archive_guard: [],
      executive_in_use: [],
      executive_reach: ['app_user'],
      left_people: [],
      left_sign_ins: ['app_user', 'app_reader'],
      left_staff: [],
      notice_closed_sign_ins: ['app_user'],
      notice_left_sign_ins: ['app_user'],
      notice_person: ['app_user', 'app_reader'],
      on_staff: [],
      person_left_on: ['app_user'],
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
    const question = sql`select linked, can_sign_in from app.employee_sign_in(${gone.employeeId}::uuid)`;
    expect(await ask(principalFor('hr_admin', [E]), question)).toEqual([
      { linked: true, can_sign_in: true },
    ]);
    expect(await ask(principalFor('hr_admin', [OTHER]), question)).toEqual([
      { linked: false, can_sign_in: false },
    ]);
    const elsewhere = principalFor('executive', [OTHER]);
    await expect(ask(elsewhere, ASKED.user_has_password.sql())).rejects.toMatchObject(refused);
    await expect(ask(elsewhere, ASKED.person_left_on.sql())).rejects.toMatchObject(refused);
    for (const { sql: statement } of [ASKED.close_left_sign_ins, ASKED.notice_left_sign_ins]) {
      await expect(ask(workers([OTHER]), statement())).rejects.toMatchObject(refused);
    }
  });

  it('says of the person a notice is about whether they can still sign in, to whoever manages people or the staff list there alone', async () => {
    const about = (employeeId: string, userId: string) =>
      sql`select user_id, left_on::text, can_sign_in
            from app.notice_person(${employeeId}::uuid, ${userId}::uuid)`;
    const answer = [{ user_id: gone.id, left_on: '2025-03-31', can_sign_in: true }];
    for (const who of [principalFor('executive', [E]), principalFor('hr_admin', [E])]) {
      expect(await ask(who, about(gone.employeeId, gone.id)), who.roleKey).toEqual(answer);
      // A sign-in the record never named is not answered for.
      expect(await ask(who, about(gone.employeeId, who.id)), who.roleKey).toEqual([]);
    }
    for (const who of [
      principalFor('executive', [OTHER]),
      principalFor('hr_admin', [OTHER]),
      principalFor('general_manager', [E]),
      workers(),
    ]) {
      expect(await ask(who, about(gone.employeeId, gone.id)), who.roleKey).toEqual([]);
    }
  });

  it('answers the days between leaving and coming back to whoever reads the person’s attendance', async () => {
    const employeeId = newId();
    const user = await createTestUser([{ entityId: E, roleKey: 'store_manager' }]);
    await asMigrator(
      (
        m,
      ) => m`insert into employees (id, entity_id, user_id, name, joined_on, away_days, created_by)
               values (${employeeId}, ${E}, ${user.id}, 'Back', '2024-04-01',
                       '{[2026-01-10,2026-01-20)}', ${user.id})`,
    );
    const days = sql`select from_date::text, to_date::text
                       from app.attendance_away_days(array[${employeeId}]::uuid[],
                                                     '2026-01-15'::date, '2026-01-31'::date)`;
    const cut = [{ from_date: '2026-01-15', to_date: '2026-01-19' }];
    expect(await ask(principalFor('hr_admin', [E]), days)).toEqual(cut);
    expect(await ask(principalFor('store_manager', [E], { id: user.id }), days)).toEqual(cut);
    expect(await ask(principalFor('store_manager', [E]), days)).toEqual([]);
    expect(await ask(principalFor('hr_admin', [OTHER]), days)).toEqual([]);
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
