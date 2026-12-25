import { newId, STAFF_ROLE_KEYS, type Principal } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { requireEnv } from '../../src/env';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestUser,
  principalFor,
  withoutContext,
  type TestUser,
} from '../../src/testing/index';

// F1 (docs/03-roadmap-appendix/phase4.md §6.4): the field app's phones. The auth module owns the
// rows through auth_service; app_user and app_reader read the columns without a secret, a person
// their own phones and a holder of field.device.revoke those of the people they may sign out, and
// app_user signs a phone out, never back in, never by deleting it.

afterAll(closeDb);

let engineer: TestUser;
let elsewhere: TestUser;
let colleague: TestUser;
let engineerPhone: string;
let elsewherePhone: string;

async function phone(userId: string, deviceId: string = newId()): Promise<string> {
  const id = newId();
  const hash = Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join(
    '',
  );
  await asMigrator(
    (m) => m`insert into mobile_devices (id, user_id, device_id, app_version, refresh_token_hash,
               refresh_family_id, refresh_expires_at, signed_in_at, push_token)
             values (${id}, ${userId}, ${deviceId}, '1.0.0', ${hash}, ${newId()},
                     now() + interval '30 days', now(), 'push-token-of-the-phone')`,
  );
  return id;
}

beforeAll(async () => {
  engineer = await createTestUser([{ entityId: 1, roleKey: 'field_engineer' }]);
  elsewhere = await createTestUser([{ entityId: 2, roleKey: 'field_engineer' }]);
  colleague = await createTestUser([{ entityId: 1, roleKey: 'tele_caller_cc' }]);
  engineerPhone = await phone(engineer.id);
  elsewherePhone = await phone(elsewhere.id);
});

const rollback = new Error('rollback');

/** Rows the statement returned as `principal`, always rolled back. */
async function rowsAs(principal: Principal, statement: SQL): Promise<number> {
  let n: number | undefined;
  try {
    await asPrincipal(principal, async ({ tx }) => {
      n = ((await tx.execute(statement)) as unknown as unknown[]).length;
      throw rollback;
    });
  } catch (e) {
    if (e !== rollback || n === undefined) throw e;
  }
  return n ?? -1;
}

/** A write the row's policies let the caller reach but whose new row their checks refuse. */
const policyRefusal = (e: unknown) =>
  e instanceof Error &&
  e.cause instanceof Error &&
  e.cause.message.includes('row-level security policy');

const seen = (id: string) => sql`select id from mobile_devices where id = ${id}`;
const revoke = (id: string) =>
  sql`update mobile_devices set revoked_at = now(), revoked_reason = 'revoked'
      where id = ${id} returning id`;

const as = (user: TestUser, roleKey: Principal['roleKey'], entityIds: number[]) =>
  principalFor(roleKey, entityIds, { id: user.id });

describe('mobile_devices fail closed', () => {
  it('returns no row with no request context', async () => {
    const [row] = await withoutContext<{ n: number }>(
      sql`select count(*)::int as n from mobile_devices`,
    );
    expect(row?.n).toBe(0);
  });

  it('never lets a request role read a secret column, nor the reporting role anything', async () => {
    const [row] = await withoutContext<Record<string, boolean>>(sql`
      select has_column_privilege('app_user', 'mobile_devices', 'refresh_token_hash', 'SELECT') as hash,
             has_column_privilege('app_user', 'mobile_devices', 'refresh_family_id', 'SELECT') as family,
             has_column_privilege('app_user', 'mobile_devices', 'previous_refresh_token_hash', 'SELECT') as previous,
             has_column_privilege('app_user', 'mobile_devices', 'device_id', 'SELECT') as device,
             has_column_privilege('app_user', 'mobile_devices', 'push_token', 'SELECT') as push,
             has_column_privilege('app_reader', 'mobile_devices', 'refresh_token_hash', 'SELECT') as reader_hash,
             has_column_privilege('app_user', 'mobile_devices', 'refresh_token_hash', 'UPDATE') as write_hash,
             has_column_privilege('app_user', 'mobile_devices', 'revoked_at', 'UPDATE') as revoke,
             has_table_privilege('app_user', 'mobile_devices', 'INSERT') as insert,
             has_table_privilege('app_user', 'mobile_devices', 'DELETE') as delete,
             has_table_privilege('readonly_reporter', 'mobile_devices', 'SELECT') as reporter,
             has_any_column_privilege('readonly_reporter', 'mobile_devices', 'SELECT') as reporter_any`);
    expect(row).toEqual({
      hash: false,
      family: false,
      previous: false,
      device: false,
      push: false,
      reader_hash: false,
      write_hash: false,
      revoke: true,
      insert: false,
      delete: false,
      reporter: false,
      reporter_any: false,
    });
    await expect(
      asPrincipal(principalFor('executive'), ({ tx }) =>
        tx.execute(sql`select refresh_token_hash from mobile_devices limit 1`),
      ),
    ).rejects.toThrow();
  });

  it('keeps when a phone last gave an authenticator code to the auth module (SR1-M1)', async () => {
    const [row] = await withoutContext<Record<string, boolean>>(sql`
      select has_column_privilege('app_user', 'mobile_devices', 'second_factor_at', 'SELECT') as app,
             has_column_privilege('app_user', 'mobile_devices', 'second_factor_at', 'UPDATE') as app_write,
             has_column_privilege('app_reader', 'mobile_devices', 'second_factor_at', 'SELECT') as reader,
             has_column_privilege('auth_service', 'mobile_devices', 'second_factor_at', 'SELECT') as auth_read,
             has_column_privilege('auth_service', 'mobile_devices', 'second_factor_at', 'UPDATE') as auth_write`);
    expect(row).toEqual({
      app: false,
      app_write: false,
      reader: false,
      auth_read: true,
      auth_write: true,
    });
  });
});

describe('who reads a phone', () => {
  it('a person reads their own phones and nobody else’s', async () => {
    expect(await rowsAs(as(engineer, 'field_engineer', [1]), seen(engineerPhone))).toBe(1);
    expect(await rowsAs(as(engineer, 'field_engineer', [1]), seen(elsewherePhone))).toBe(0);
    expect(await rowsAs(as(colleague, 'tele_caller_cc', [1]), seen(engineerPhone))).toBe(0);
  });

  it('field.device.revoke at entity reads the phones of people working in the request’s companies', async () => {
    const gm = principalFor('general_manager', [1]);
    expect(await rowsAs(gm, seen(engineerPhone))).toBe(1);
    expect(await rowsAs(gm, seen(elsewherePhone))).toBe(0);
    expect(await rowsAs(principalFor('project_manager', [2]), seen(elsewherePhone))).toBe(1);
    expect(await rowsAs(principalFor('general_manager', []), seen(engineerPhone))).toBe(0);
  });

  it('field.device.revoke at all reads every phone', async () => {
    const exec = principalFor('executive', [3]);
    expect(await rowsAs(exec, seen(engineerPhone))).toBe(1);
    expect(await rowsAs(exec, seen(elsewherePhone))).toBe(1);
  });
});

describe('who signs a phone out', () => {
  it('a holder of field.device.revoke for a company of the person, and nobody else', async () => {
    expect(await rowsAs(principalFor('general_manager', [1]), revoke(engineerPhone))).toBe(1);
    expect(await rowsAs(principalFor('general_manager', [1]), revoke(elsewherePhone))).toBe(0);
    // The grant at all reads every phone, and signs out those of the request's companies.
    expect(await rowsAs(principalFor('executive', [3]), revoke(elsewherePhone))).toBe(0);
    expect(await rowsAs(principalFor('executive', [2]), revoke(elsewherePhone))).toBe(1);
    expect(await rowsAs(principalFor('executive'), revoke(elsewherePhone))).toBe(1);
    // The person signs their own phone out only as themselves (SR1-L1, `mobile_devices_sign_out_own`):
    // a sign-out that names nobody, as an administrator's statement here does, breaks its check.
    await expect(
      rowsAs(as(engineer, 'field_engineer', [1]), revoke(engineerPhone)),
    ).rejects.toSatisfy(policyRefusal);
    expect(
      await rowsAs(
        as(engineer, 'field_engineer', [1]),
        sql`update mobile_devices set revoked_at = now(), revoked_reason = 'revoked',
              revoked_by = ${engineer.id} where id = ${engineerPhone} returning id`,
      ),
    ).toBe(1);
    expect(await rowsAs(principalFor('tele_caller_cc', [1]), revoke(engineerPhone))).toBe(0);
  });

  it('admin.users.write, without field.device.revoke, for a person with no role outside the request (an account change)', async () => {
    // Suspension, a role change and an authenticator reset sign the person's phones out with their
    // website sessions, under the same rule as the sessions (0056).
    const manager = (entityIds: number[]) =>
      principalFor('executive', entityIds, {
        permissions: principalFor('executive').permissions.filter(
          (g) => g.key !== 'field.device.revoke',
        ),
      });
    expect(await rowsAs(manager([1]), seen(elsewherePhone))).toBe(1);
    expect(await rowsAs(manager([1]), revoke(engineerPhone))).toBe(1);
    expect(await rowsAs(manager([1]), revoke(elsewherePhone))).toBe(0);
    expect(await rowsAs(manager([1, 2, 3]), revoke(elsewherePhone))).toBe(1);
    const entityScoped = principalFor('general_manager', [1], {
      permissions: [{ key: 'admin.users.write', scope: 'entity' }],
    });
    expect(await rowsAs(entityScoped, revoke(engineerPhone))).toBe(0);
  });

  it('never signs a phone back in, nor deletes one', async () => {
    const id = await phone(engineer.id);
    await asMigrator(
      (m) =>
        m`update mobile_devices set revoked_at = now(), revoked_reason = 'revoked' where id = ${id}`,
    );
    await expect(
      rowsAs(
        principalFor('executive'),
        sql`update mobile_devices set revoked_at = null, revoked_reason = null where id = ${id} returning id`,
      ),
    ).rejects.toThrow();
    await expect(
      rowsAs(
        principalFor('executive'),
        sql`delete from mobile_devices where id = ${id} returning id`,
      ),
    ).rejects.toThrow();
  });
});

describe('the auth module', () => {
  it('signs a phone in, rotates its token and signs it out, as auth_service', async () => {
    const auth = postgres(requireEnv('DATABASE_URL_AUTH'), { max: 1, onnotice: () => undefined });
    try {
      const [row] = await auth<{ hash: string }[]>`
        select refresh_token_hash as hash from mobile_devices where id = ${engineerPhone}`;
      expect(row?.hash).toMatch(/^[0-9a-f]{64}$/);
      const updated = await auth`update mobile_devices set last_seen_at = now()
        where id = ${engineerPhone} returning id`;
      expect(updated).toHaveLength(1);
      await expect(auth`delete from mobile_devices where id = ${engineerPhone}`).rejects.toThrow(
        /permission denied/,
      );
    } finally {
      await auth.end();
    }
  });
});

// fu-phone-empty: the office signs a lost phone out and has the app remove everything it keeps. The
// order stands on the phone's row until the app says it is done; a guard trigger holds who may give
// it and take it back, since two other update policies reach the row.
describe('the order that empties a phone', () => {
  const NOT_ALLOWED = 'mobile_devices_empty_outside';

  /** An order as `field.device.empty` gives it: the phone signed out with it when it was not yet. */
  const order = (id: string, by: Principal) =>
    sql`update mobile_devices
           set revoked_by = case when revoked_at is null then ${by.id}::uuid else revoked_by end,
               revoked_reason = coalesce(revoked_reason, 'revoked'),
               revoked_at = coalesce(revoked_at, now()),
               empty_asked_at = now(), empty_asked_by = ${by.id}
         where id = ${id} returning id`;
  const withdraw = (id: string) =>
    sql`update mobile_devices set empty_asked_at = null, empty_asked_by = null
         where id = ${id} returning id`;

  /** What a statement came to: rows changed, or the constraint or SQLSTATE that refused it. */
  async function outcome(run: () => Promise<number>): Promise<number | string> {
    try {
      return await run();
    } catch (e) {
      const cause = (e instanceof Error && e.cause instanceof Error ? e.cause : e) as {
        code?: string;
        constraint_name?: string;
      };
      return cause.constraint_name ?? cause.code ?? 'unknown';
    }
  }
  /** The statement as the principal, rolled back. */
  const tried = (principal: Principal, statement: SQL) =>
    outcome(() => rowsAs(principal, statement));
  const asOwner = (write: (m: postgres.Sql) => PromiseLike<readonly unknown[]>) =>
    outcome(async () => (await asMigrator(async (m) => await write(m))).length);

  /** The columns as the office or the phone would have left them, written past the guard. */
  async function set(
    id: string,
    at: { revoked?: true; asked?: string; told?: true; emptied?: true },
  ): Promise<void> {
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`alter table mobile_devices disable trigger guard_empty`;
        if (at.revoked) {
          await tx`update mobile_devices set revoked_at = now(), revoked_reason = 'signed_out'
                    where id = ${id}`;
        }
        if (at.asked !== undefined) {
          await tx`update mobile_devices set empty_asked_at = now(), empty_asked_by = ${at.asked}
                    where id = ${id}`;
        }
        if (at.told) await tx`update mobile_devices set empty_told_at = now() where id = ${id}`;
        if (at.emptied) {
          await tx`update mobile_devices set emptied_at = now(), emptied_changes = 3,
                          emptied_photos = 2 where id = ${id}`;
        }
        await tx`alter table mobile_devices enable trigger guard_empty`;
      }),
    );
  }

  let gm: Principal;
  let nowhere: TestUser;
  beforeAll(async () => {
    const manager = await createTestUser([{ entityId: 1, roleKey: 'general_manager' }]);
    gm = as(manager, 'general_manager', [1]);
    nowhere = await createTestUser([]);
  });

  it('is given and taken back by an Executive, a General Manager and a Project Manager, for a person of the request’s companies, and by no other role', async () => {
    const givers = ['executive', 'general_manager', 'project_manager'];
    const mine = await phone(engineer.id);
    const theirs = await phone(elsewhere.id);
    const asked = await phone(engineer.id);
    const askedThere = await phone(elsewhere.id);
    await set(asked, { revoked: true, asked: gm.id });
    await set(askedThere, { revoked: true, asked: gm.id });
    for (const roleKey of STAFF_ROLE_KEYS) {
      const user = await createTestUser([{ entityId: 1, roleKey }]);
      const caller = as(user, roleKey, [1]);
      const n = givers.includes(roleKey) ? 1 : 0;
      expect({
        roleKey,
        gives: await tried(caller, order(mine, caller)),
        givesElsewhere: await tried(caller, order(theirs, caller)),
        withdraws: await tried(caller, withdraw(asked)),
        withdrawsElsewhere: await tried(caller, withdraw(askedThere)),
      }).toEqual({ roleKey, gives: n, givesElsewhere: 0, withdraws: n, withdrawsElsewhere: 0 });
    }
    // For every active company at once, an Executive reaches anybody; a manager's grant does not.
    const everywhere = principalFor('executive', undefined, { id: gm.id });
    const lone = await phone(nowhere.id);
    expect(await tried(everywhere, order(theirs, everywhere))).toBe(1);
    expect(await tried(everywhere, order(lone, everywhere))).toBe(1);
    expect(await tried(gm, order(lone, gm))).toBe(0);
  });

  it('is not given by a person on their own phone, nor by admin.users.write alone, though both may sign it out', async () => {
    const id = await phone(engineer.id);
    const self = as(engineer, 'field_engineer', [1]);
    expect(await tried(self, order(id, self))).toBe(NOT_ALLOWED);
    const admin = principalFor('executive', undefined, {
      id: gm.id,
      permissions: principalFor('executive').permissions.filter(
        (g) => g.key !== 'field.device.revoke',
      ),
    });
    expect(await tried(admin, revoke(id))).toBe(1);
    expect(await tried(admin, order(id, admin))).toBe(NOT_ALLOWED);
    await set(id, { revoked: true, asked: gm.id });
    expect(await tried(admin, withdraw(id))).toBe(NOT_ALLOWED);
    expect(await tried(self, withdraw(id))).toBe(0);
    // The account policy lets an Executive sign their own phone out from any company; an order is
    // given from a company the phone's person works in.
    const own = await phone(engineer.id);
    const away = principalFor('executive', [3], { id: engineer.id });
    expect(await tried(away, revoke(own))).toBe(1);
    expect(await tried(away, order(own, away))).toBe(NOT_ALLOWED);
  });

  it('names whoever gives it, and nobody else', async () => {
    const id = await phone(engineer.id);
    expect(await tried(gm, order(id, principalFor('executive', [1], { id: colleague.id })))).toBe(
      '42501',
    );
  });

  it('is not written by the auth module, which says when the phone was told and emptied', async () => {
    const id = await phone(engineer.id);
    await set(id, { revoked: true });
    const auth = postgres(requireEnv('DATABASE_URL_AUTH'), { max: 1, onnotice: () => undefined });
    const run = (write: () => PromiseLike<readonly unknown[]>) =>
      outcome(async () => (await write()).length);
    try {
      expect(
        await run(
          () => auth`update mobile_devices set empty_asked_at = now(), empty_asked_by = ${gm.id}
                      where id = ${id} returning id`,
        ),
      ).toBe(NOT_ALLOWED);
      await set(id, { asked: gm.id });
      expect(
        await run(
          () => auth`update mobile_devices set empty_asked_at = null, empty_asked_by = null
                      where id = ${id} returning id`,
        ),
      ).toBe(NOT_ALLOWED);
      expect(
        await run(
          () => auth`update mobile_devices set empty_told_at = now()
                      where id = ${id} returning id`,
        ),
      ).toBe(1);
      expect(
        await run(
          () => auth`update mobile_devices set emptied_at = now(), emptied_changes = 0,
                            emptied_photos = 0 where id = ${id} returning id`,
        ),
      ).toBe(1);
    } finally {
      await auth.end();
    }
  });

  it('is read by the request roles, which write only the order itself', async () => {
    const rows = await withoutContext<{
      column: string;
      read: boolean;
      reader: boolean;
      write: boolean;
    }>(sql`
      select a.attname as column,
             has_column_privilege('app_user', 'mobile_devices', a.attname, 'SELECT') as read,
             has_column_privilege('app_reader', 'mobile_devices', a.attname, 'SELECT') as reader,
             has_column_privilege('app_user', 'mobile_devices', a.attname, 'UPDATE') as write
        from pg_attribute a
       where a.attrelid = 'public.mobile_devices'::regclass and a.attname like 'empt%'
       order by 1`);
    expect(rows).toEqual(
      [
        ['emptied_at', false],
        ['emptied_changes', false],
        ['emptied_photos', false],
        ['empty_asked_at', true],
        ['empty_asked_by', true],
        ['empty_told_at', false],
      ].map(([column, write]) => ({ column, read: true, reader: true, write })),
    );
  });

  it('is refused on a phone someone else has signed in on since, still signed in or not', async () => {
    const shared = newId();
    const first = await phone(engineer.id, shared);
    await set(first, { revoked: true });
    const next = await phone(colleague.id, shared);
    const USED = 'mobile_devices_used_by_another';
    expect(await tried(gm, order(first, gm))).toBe(USED);
    expect(await tried(gm, order(next, gm))).toBe(1);
    await set(next, { revoked: true });
    expect(await tried(gm, order(first, gm))).toBe(USED);
    expect(await tried(gm, order(next, gm))).toBe(1);
    // The first person signs in on it again, later than the other: it is theirs once more.
    await asMigrator(
      (m) =>
        m`update mobile_devices set signed_in_at = now() + interval '1 second' where id = ${first}`,
    );
    expect(await tried(gm, order(first, gm))).toBe(1);
    expect(await tried(gm, order(next, gm))).toBe(USED);
  });

  it('is given once, and not taken back once the phone was told', async () => {
    const id = await phone(engineer.id);
    await set(id, { revoked: true, asked: gm.id });
    const STANDS = 'mobile_devices_empty_stands';
    expect(await tried(gm, order(id, gm))).toBe(STANDS);
    expect(await tried(gm, withdraw(id))).toBe(1);
    await set(id, { told: true });
    expect(await tried(gm, withdraw(id))).toBe(STANDS);
    expect(await tried(gm, order(id, gm))).toBe(STANDS);
  });

  it('leaves the row of an emptied phone as it is, whoever writes', async () => {
    const id = await phone(engineer.id);
    await set(id, { revoked: true, asked: gm.id, told: true, emptied: true });
    const FINAL = 'mobile_devices_emptied_final';
    expect(await tried(gm, withdraw(id))).toBe(FINAL);
    expect(await tried(gm, order(id, gm))).toBe(FINAL);
    expect(await tried(gm, revoke(id))).toBe(FINAL);
    for (const write of [
      (m: postgres.Sql) =>
        m`update mobile_devices set emptied_changes = 0 where id = ${id} returning id`,
      (m: postgres.Sql) =>
        m`update mobile_devices set revoked_at = null, revoked_reason = null, empty_asked_at = null,
                 empty_asked_by = null, empty_told_at = null, emptied_at = null,
                 emptied_changes = null, emptied_photos = null where id = ${id} returning id`,
    ]) {
      expect(await asOwner(write)).toBe(FINAL);
    }
  });

  it('stands only on a phone signed out, and comes before the phone is told and emptied', async () => {
    const id = await phone(engineer.id);
    expect(
      await tried(
        gm,
        sql`update mobile_devices set empty_asked_at = now(), empty_asked_by = ${gm.id}
             where id = ${id} returning id`,
      ),
    ).toBe('42501');
    await set(id, { revoked: true });
    expect(
      await asOwner(
        (m) => m`update mobile_devices set empty_told_at = now() where id = ${id} returning id`,
      ),
    ).toBe('mobile_devices_empty_told_check');
    await set(id, { asked: gm.id });
    expect(
      await asOwner(
        (m) => m`update mobile_devices set emptied_at = now(), emptied_changes = 0,
                        emptied_photos = 0 where id = ${id} returning id`,
      ),
    ).toBe('mobile_devices_empty_told_check');
    await set(id, { told: true });
    // A phone with an order never signs back in, and its counts come with the word that it is done.
    expect(
      await asOwner(
        (m) => m`update mobile_devices set revoked_at = null, revoked_reason = null
                  where id = ${id} returning id`,
      ),
    ).toBe('mobile_devices_empty_asked_check');
    expect(
      await asOwner(
        (m) => m`update mobile_devices set emptied_changes = 1 where id = ${id} returning id`,
      ),
    ).toBe('mobile_devices_emptied_check');
    expect(
      await asOwner(
        (m) => m`update mobile_devices set emptied_at = now(), emptied_changes = 1
                  where id = ${id} returning id`,
      ),
    ).toBe('mobile_devices_emptied_check');
    expect(
      await asOwner(
        (m) => m`update mobile_devices set emptied_at = now(), emptied_changes = -1,
                        emptied_photos = 0 where id = ${id} returning id`,
      ),
    ).toBe('mobile_devices_emptied_check');
    // Neither, from a phone that could not count what went.
    expect(
      await asOwner(
        (m) => m`update mobile_devices set emptied_at = now() where id = ${id} returning id`,
      ),
    ).toBe(1);
  });
});

describe('who is told that a phone is being emptied (app.notice_emptied_phone_people)', () => {
  it('answers the notify worker alone, with the people who keep the register of the company, but the one who asked', async () => {
    const workers = (entityId: number) => principalFor('system:workers', [entityId]);
    const executive = await createTestUser([{ entityId: 1, roleKey: 'executive' }]);
    const asking = await createTestUser([{ entityId: 1, roleKey: 'executive' }]);
    const away = await createTestUser([{ entityId: 2, roleKey: 'executive' }]);
    const gm = await createTestUser([{ entityId: 1, roleKey: 'general_manager' }]);
    const gone = await createTestUser([{ entityId: 1, roleKey: 'executive' }]);
    await asMigrator((m) => m`update users set status = 'suspended' where id = ${gone.id}`);
    const id = await phone(engineer.id);
    const told = async (entityId = 1) =>
      (
        (await asPrincipal(workers(entityId), ({ tx }) =>
          tx.execute(sql`
            select user_id, person_id, asked_by
              from app.notice_emptied_phone_people(${entityId}::smallint, ${id}::uuid)`),
        )) as unknown as { user_id: string; person_id: string; asked_by: string }[]
      ).map((r) => {
        expect(r).toMatchObject({ person_id: engineer.id, asked_by: asking.id });
        return r.user_id;
      });
    expect(await told()).toEqual([]);
    await asPrincipal(principalFor('executive', [1], { id: asking.id }), ({ tx }) =>
      tx.execute(sql`update mobile_devices
                        set revoked_at = now(), revoked_reason = 'revoked', revoked_by = ${asking.id},
                            empty_asked_at = now(), empty_asked_by = ${asking.id} where id = ${id}`),
    );
    const people = await told();
    expect(people).toContain(executive.id);
    for (const not of [asking, away, gm, gone]) expect(people).not.toContain(not.id);
    // The person does not work in company 2, whatever its Executives read.
    expect(await told(2)).toEqual([]);
    await expect(
      asPrincipal(principalFor('executive', [1], { id: executive.id }), ({ tx }) =>
        tx.execute(sql`select * from app.notice_emptied_phone_people(1::smallint, ${id}::uuid)`),
      ),
    ).rejects.toMatchObject({ cause: { code: '42501' } });
  });
});

// The review's findings 1 and 2: what the office is told of the other person who used a phone.
describe('a phone two people used', () => {
  let shared: { deviceId: string; first: string };
  /** A sign-in on the phone some minutes after its first, still standing unless ended. */
  async function later(
    userId: string,
    minutes: number,
    at: { ended?: true; emptied?: true } = {},
  ): Promise<string> {
    const id = await phone(userId, shared.deviceId);
    const ended = at.ended === true || at.emptied === true;
    await asMigrator(async (m) => {
      await m`update mobile_devices
                 set signed_in_at = now() + make_interval(mins => ${minutes}),
                     revoked_at = ${ended ? new Date() : null},
                     revoked_reason = ${ended ? 'signed_out' : null}
               where id = ${id}`;
      if (at.emptied) {
        await m`alter table mobile_devices disable trigger guard_empty`;
        await m`update mobile_devices set empty_asked_at = now(), empty_asked_by = ${colleague.id},
                       empty_told_at = now(), emptied_at = now() where id = ${id}`;
        await m`alter table mobile_devices enable trigger guard_empty`;
      }
    });
    return id;
  }
  beforeEach(async () => {
    const deviceId = newId();
    shared = { deviceId, first: await phone(engineer.id, deviceId) };
    await asMigrator(
      (m) => m`update mobile_devices set revoked_at = now(), revoked_reason = 'signed_out'
                where id = ${shared.first}`,
    );
  });

  /** One of the caller's own company, of two, of every company, and an Executive viewing one. */
  const callers = async () => {
    const user = await createTestUser([{ entityId: 1, roleKey: 'general_manager' }]);
    return {
      one: principalFor('general_manager', [1], { id: user.id }),
      two: principalFor('project_manager', [1, 2], { id: user.id }),
      elsewhere: principalFor('general_manager', [2], { id: user.id }),
      executive: principalFor('executive', [1], { id: user.id }),
      caller: principalFor('tele_caller_cc', [1], { id: user.id }),
      self: as(engineer, 'field_engineer', [1]),
      admin: principalFor('executive', undefined, {
        id: user.id,
        permissions: principalFor('executive').permissions.filter(
          (g) => g.key !== 'field.device.revoke',
        ),
      }),
    };
  };
  const last = (by: Principal, id: string) =>
    asPrincipal(by, async ({ tx }) =>
      (
        (await tx.execute(sql`select * from app.phone_last_person(${id}::uuid)`)) as unknown as {
          user_id: string | null;
        }[]
      ).map((r) => r),
    );
  const emptiedWithAnother = (by: Principal, userId: string) =>
    asPrincipal(by, async ({ tx }) =>
      (
        (await tx.execute(
          sql`select t.id from app.phones_emptied_with_another(${userId}::uuid) as t(id)`,
        )) as unknown as { id: string }[]
      ).map((r) => r.id),
    );

  it('names whom to open to whoever reads that person’s phones, and says to others only that there is one', async () => {
    const { one, two, elsewhere: there, executive, caller, self, admin } = await callers();
    expect(await last(one, shared.first)).toEqual([]);
    await later(elsewhere.id, 5);
    // The colleague works in company 2.
    expect(await last(one, shared.first)).toEqual([{ user_id: null }]);
    expect(await last(two, shared.first)).toEqual([{ user_id: elsewhere.id }]);
    expect(await last(executive, shared.first)).toEqual([{ user_id: elsewhere.id }]);
    // Of a phone they do not read, or with no right to, nobody learns that it was used by two.
    for (const nobody of [there, caller, self, admin]) {
      expect(await last(nobody, shared.first)).toEqual([]);
    }
    // The last of several, in the caller's company.
    await asMigrator(
      (m) => m`update mobile_devices set revoked_at = now(), revoked_reason = 'signed_out'
                where device_id = ${shared.deviceId} and revoked_at is null`,
    );
    await later(colleague.id, 9, { ended: true });
    expect(await last(one, shared.first)).toEqual([{ user_id: colleague.id }]);
  });

  it('says to whoever reads a person’s phones which went with a colleague’s, by their ids alone', async () => {
    const { one, two, elsewhere: there, executive, caller, self, admin } = await callers();
    const other = await phone(engineer.id);
    expect(await emptiedWithAnother(one, engineer.id)).toEqual([]);
    const theirs = await later(elsewhere.id, 5, { emptied: true });
    for (const reads of [one, two, executive]) {
      expect(await emptiedWithAnother(reads, engineer.id)).toEqual([shared.first]);
    }
    for (const nobody of [there, caller, self, admin]) {
      expect(await emptiedWithAnother(nobody, engineer.id)).toEqual([]);
    }
    // The phone that was ordered says so on its own line, and the person's other phone does not.
    expect(await emptiedWithAnother(there, elsewhere.id)).toEqual([]);
    expect([shared.first, other, theirs]).toHaveLength(3);
  });

  it('opens neither answer, nor their shared check, to a role that has no use for it', async () => {
    const rows = await withoutContext<{ fn: string; user: boolean; reader: boolean; any: boolean }>(
      sql`select p.proname as fn, has_function_privilege('app_user', p.oid, 'EXECUTE') as user,
                 has_function_privilege('app_reader', p.oid, 'EXECUTE') as reader,
                 has_function_privilege('readonly_reporter', p.oid, 'EXECUTE') as any
            from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'app'
             and p.proname in ('reads_phones_of', 'phone_last_person', 'phones_emptied_with_another')
           order by 1`,
    );
    expect(rows).toEqual([
      { fn: 'phone_last_person', user: true, reader: false, any: false },
      { fn: 'phones_emptied_with_another', user: true, reader: true, any: false },
      { fn: 'reads_phones_of', user: false, reader: false, any: false },
    ]);
  });
});
