import { newId, type Principal } from '@shakti/contracts';
import { loadUserGrants } from '@shakti/db/grants';
import {
  ALL_ENTITY_IDS,
  asMigrator,
  asPrincipal,
  closeDb,
  createTestExecutive,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  testTag,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { resolvePrincipalFromGrants } from '../../src/auth/resolve-principal';
import { databaseAuditSink as audit, memoryAuditSink } from '../../src/audit/sink';
import { databaseOutboxSink as outbox, memoryOutboxSink } from '../../src/outbox/sink';
import { runCommand } from '../../src/command/run-command';
import { inviteUser } from '../../src/commands/admin/invite-user';
import { revokeSession } from '../../src/commands/admin/revoke-session';
import { setUserRoles } from '../../src/commands/admin/set-user-roles';
import { assertAnExecutiveRemains, lockExecutiveChanges } from '../../src/commands/admin/shared';
import { reactivateUser, suspendUser } from '../../src/commands/admin/user-status';
import type { CommandContext } from '../../src/command/context';

afterAll(closeDb);

const email = () => `invite-${testTag(12)}@shakti.test`;

/** A live session row for a user, written by the auth module's owner in real life. */
async function addSession(userId: string): Promise<string> {
  const id = newId();
  await asMigrator(
    (m) => m`insert into sessions (id, user_id, token, expires_at)
      values (${id}, ${userId}, ${`tok-${id}`}, now() + interval '12 hours')`,
  );
  return id;
}

/**
 * Waits until that many transactions are queued on the admin changes' serialising lock, the advisory lock
 * keyed `hashtext('admin.executives')` in this database. A one-number advisory key is held in
 * pg_locks as its high half (`classid`) and low half (`objid`), with `objsubid` 1; any other
 * advisory lock anywhere in the cluster is left out.
 */
async function waitForLockWaiters(waiting = 1): Promise<void> {
  for (let i = 0; i < 100; i += 1) {
    const [row] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from pg_locks
         where locktype = 'advisory' and not granted and objsubid = 1
           and database = (select oid from pg_database where datname = current_database())
           and ((classid::bigint << 32) | objid::bigint) = hashtext('admin.executives')::bigint`,
    );
    if ((row?.n ?? 0) >= waiting) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('no change queued on the lock');
}

async function revokedIds(userId: string): Promise<string[]> {
  const rows = await asMigrator(
    (m) =>
      m<
        { id: string }[]
      >`select id from sessions where user_id = ${userId} and revoked_at is not null order by id`,
  );
  return rows.map((r) => r.id);
}

describe('admin.user.invite', () => {
  it('is denied for a General Manager and for an Executive scoped to one entity', async () => {
    const gm = await createTestPrincipal('general_manager', [1]);
    await expect(
      asPrincipal(gm, (context) =>
        runCommand(
          inviteUser,
          { context, audit, outbox },
          {
            email: email(),
            displayName: 'Ravi',
            entityRoles: [{ entityId: 1, roleKey: 'accounts' }],
          },
        ),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });

    const exec1 = await createTestPrincipal('executive', [1]);
    await expect(
      asPrincipal(exec1, (context) =>
        runCommand(
          inviteUser,
          { context, audit, outbox },
          {
            email: email(),
            displayName: 'Ravi',
            entityRoles: [{ entityId: 2, roleKey: 'accounts' }],
          },
        ),
      ),
    ).rejects.toMatchObject({ code: 'forbidden', details: { reason: 'entity_outside_scope' } });
  });

  it('refuses a taken email, an unknown team and a team of another entity', async () => {
    const exec = await createTestPrincipal('executive');
    const existing = await createTestUser([{ entityId: 1, roleKey: 'accounts' }]);
    await expect(
      asPrincipal(exec, (context) =>
        runCommand(
          inviteUser,
          { context, audit, outbox },
          {
            email: existing.email.toUpperCase(),
            displayName: 'Dup',
            entityRoles: [{ entityId: 1, roleKey: 'accounts' }],
          },
        ),
      ),
    ).rejects.toMatchObject({ code: 'conflict', details: { reason: 'invite_email_taken' } });

    const team2 = await createTestTeam(2, 'entity two team');
    await expect(
      asPrincipal(exec, (context) =>
        runCommand(
          inviteUser,
          { context, audit, outbox },
          {
            email: email(),
            displayName: 'Ravi',
            entityRoles: [{ entityId: 1, roleKey: 'tele_caller_cc', teamId: team2 }],
          },
        ),
      ),
    ).rejects.toMatchObject({ code: 'validation_failed', details: { reason: 'team_missing' } });
  });

  it('creates the principal, the invited user and one role per entity, then audits and emits', async () => {
    const exec = await createTestPrincipal('executive');
    const recorded = memoryAuditSink();
    const emitted = memoryOutboxSink();
    const address = email();
    const dto = await asPrincipal(exec, (context) =>
      runCommand(
        inviteUser,
        { context, audit: recorded, outbox: emitted },
        {
          email: ` ${address.toUpperCase()} `,
          displayName: 'Ravi Kumar',
          phone: '+919811100001',
          entityRoles: [
            { entityId: 1, roleKey: 'accounts' },
            { entityId: 3, roleKey: 'general_manager' },
          ],
        },
      ),
    );
    expect(dto).toMatchObject({
      email: address,
      displayName: 'Ravi Kumar',
      status: 'invited',
      theme: 'system',
      twoFactorEnabled: false,
      lastLoginAt: null,
      entityRoles: [
        { entityId: 1, roleKey: 'accounts', teamId: null },
        { entityId: 3, roleKey: 'general_manager', teamId: null },
      ],
    });
    expect(Object.keys(dto)).not.toContain('password');
    expect(recorded.records).toContainEqual(
      expect.objectContaining({ command: 'admin.user.invite' }),
    );
    expect(emitted.records).toEqual([
      expect.objectContaining({ type: 'admin.user.invited', entityId: 1 }),
      expect.objectContaining({ type: 'admin.user.invited', entityId: 3 }),
    ]);
    const [principal] = await asMigrator(
      (m) => m<{ kind: string }[]>`select kind from principals where id = ${dto.id}`,
    );
    expect(principal?.kind).toBe('user');
  });
});

describe('admin.user.role.set, suspend, reactivate and session revoke', () => {
  it('role.set, suspend, reactivate and session revoke are denied for a General Manager', async () => {
    const gm = await createTestPrincipal('general_manager', [1]);
    const user = await createTestUser([{ entityId: 1, roleKey: 'tele_caller_cc' }]);
    const session = await addSession(user.id);
    await expect(
      asPrincipal(gm, (context) =>
        runCommand(
          setUserRoles,
          { context, audit, outbox },
          { userId: user.id, entityRoles: [{ entityId: 1, roleKey: 'accounts' }] },
        ),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      asPrincipal(gm, (context) =>
        runCommand(suspendUser, { context, audit, outbox }, { userId: user.id }),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      asPrincipal(gm, (context) =>
        runCommand(reactivateUser, { context, audit, outbox }, { userId: user.id }),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      asPrincipal(gm, (context) =>
        runCommand(revokeSession, { context, audit, outbox }, { sessionId: session }),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
    expect(await revokedIds(user.id)).toEqual([]);
  });

  it('role.set refuses a scope that does not cover every entity the user holds, and self changes', async () => {
    const exec1 = await createTestExecutive([1]);
    const user = await createTestUser([
      { entityId: 1, roleKey: 'tele_caller_cc' },
      { entityId: 2, roleKey: 'accounts' },
    ]);
    // Narrowed to entity 1, the Executive would silently drop the entity-2 role: refused instead.
    await expect(
      asPrincipal(exec1, (context) =>
        runCommand(
          setUserRoles,
          { context, audit, outbox },
          { userId: user.id, entityRoles: [{ entityId: 1, roleKey: 'store_manager' }] },
        ),
      ),
    ).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'user_roles_outside_scope', entityIds: [2] },
    });
    const untouched = await loadUserGrants(user.id);
    expect(new Set(untouched.map((r) => r.entityId))).toEqual(new Set([1, 2]));

    // Naming an entity outside the scope in the new list is refused the same way as invite.
    const local = await createTestUser([{ entityId: 1, roleKey: 'accounts' }]);
    await expect(
      asPrincipal(exec1, (context) =>
        runCommand(
          setUserRoles,
          { context, audit, outbox },
          { userId: local.id, entityRoles: [{ entityId: 2, roleKey: 'accounts' }] },
        ),
      ),
    ).rejects.toMatchObject({ code: 'forbidden', details: { reason: 'entity_outside_scope' } });

    const exec = await createTestExecutive();
    await expect(
      asPrincipal(exec, (context) =>
        runCommand(
          setUserRoles,
          { context, audit, outbox },
          { userId: exec.id, entityRoles: [{ entityId: 1, roleKey: 'accounts' }] },
        ),
      ),
    ).rejects.toMatchObject({ code: 'validation_failed', details: { reason: 'self_role_change' } });
  });

  it('role.set checks the scope after the lock, so a role given in another company meanwhile survives', async () => {
    const exec1 = await createTestExecutive([1]);
    const user = await createTestUser([{ entityId: 1, roleKey: 'tele_caller_cc' }]);
    let pending: Promise<unknown> | undefined;
    // Another change holds the lock and gives the user a company-2 role; the narrowed Executive's
    // change waits for it, then sees the new role and is refused instead of removing it.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(hashtext('admin.executives'))`;
        await tx`insert into user_entity_roles (id, user_id, entity_id, role_id)
          values (${newId()}, ${user.id}, 2, (select id from roles where key = 'accounts'))`;
        pending = asPrincipal(exec1, (context) =>
          runCommand(
            setUserRoles,
            { context, audit, outbox },
            { userId: user.id, entityRoles: [{ entityId: 1, roleKey: 'store_manager' }] },
          ),
        ).catch((e: unknown) => e);
        await waitForLockWaiters();
      }),
    );
    expect(await pending).toMatchObject({
      code: 'conflict',
      details: { reason: 'user_roles_outside_scope', entityIds: [2] },
    });
    const roles = await asMigrator(
      (m) => m<{ entity_id: number; key: string }[]>`
        select uer.entity_id, r.key from user_entity_roles uer join roles r on r.id = uer.role_id
         where uer.user_id = ${user.id} order by uer.entity_id`,
    );
    expect(roles).toEqual([
      { entity_id: 1, key: 'tele_caller_cc' },
      { entity_id: 2, key: 'accounts' },
    ]);
  });

  it('replaces the roles, revokes every live session and the next resolution sees the new grants', async () => {
    const exec = await createTestExecutive();
    const user = await createTestUser([{ entityId: 1, roleKey: 'tele_caller_cc' }]);
    const s1 = await addSession(user.id);
    const s2 = await addSession(user.id);

    const dto = await asPrincipal(exec, (context) =>
      runCommand(
        setUserRoles,
        { context, audit, outbox },
        {
          userId: user.id,
          entityRoles: [
            { entityId: 2, roleKey: 'accounts' },
            { entityId: 4, roleKey: 'store_manager' },
          ],
        },
      ),
    );
    expect(dto.entityRoles.map((r) => [r.entityId, r.roleKey])).toEqual([
      [2, 'accounts'],
      [4, 'store_manager'],
    ]);
    expect(await revokedIds(user.id)).toEqual([s1, s2].sort());

    const outcome = resolvePrincipalFromGrants(user.id, await loadUserGrants(user.id));
    expect(outcome.kind).toBe('totp_required');
    const single = resolvePrincipalFromGrants(user.id, await loadUserGrants(user.id), 4);
    expect(single.kind).toBe('totp_required');
  });

  it('a user with mixed roles resolves to the intersection in all-entities mode', async () => {
    const user = await createTestUser(
      [
        { entityId: 1, roleKey: 'sales_team_lead' },
        { entityId: 2, roleKey: 'tele_caller_cc' },
      ],
      { twoFactorEnabled: true },
    );
    const outcome = resolvePrincipalFromGrants(user.id, await loadUserGrants(user.id));
    expect(outcome.kind).toBe('principal');
    if (outcome.kind !== 'principal') return;
    expect(outcome.principal.entityIds).toEqual([1, 2]);
    const read = outcome.principal.permissions.find((g) => g.key === 'crm.lead.read');
    expect(read?.scope).toBe('own');
    expect(outcome.principal.permissions.some((g) => g.key === 'crm.lead.assign')).toBe(false);
    expect(outcome.principal.roleKey).toBe('tele_caller_cc');
  });

  it('suspend revokes sessions and blocks resolution; reactivate restores it', async () => {
    const exec = await createTestExecutive();
    const user = await createTestUser([{ entityId: 1, roleKey: 'field_engineer' }], {
      password: true,
    });
    const s1 = await addSession(user.id);

    await expect(
      asPrincipal(exec, (context) =>
        runCommand(suspendUser, { context, audit, outbox }, { userId: exec.id, reason: 'self' }),
      ),
    ).rejects.toMatchObject({ code: 'validation_failed', details: { reason: 'self_suspend' } });

    const suspended = await asPrincipal(exec, (context) =>
      runCommand(
        suspendUser,
        { context, audit, outbox },
        { userId: user.id, reason: 'left the company' },
      ),
    );
    expect(suspended.status).toBe('suspended');
    expect(await revokedIds(user.id)).toEqual([s1]);
    expect(resolvePrincipalFromGrants(user.id, await loadUserGrants(user.id))).toMatchObject({
      kind: 'inactive',
      status: 'suspended',
    });
    // a repeated suspend (a double click) answers the current record and revokes nothing more
    const again = await asPrincipal(exec, (context) =>
      runCommand(suspendUser, { context, audit, outbox }, { userId: user.id }),
    );
    expect(again.status).toBe('suspended');
    await expect(
      asPrincipal(exec, (context) =>
        runCommand(suspendUser, { context, audit, outbox }, { userId: newId() }),
      ),
    ).rejects.toMatchObject({ code: 'not_found', details: { reason: 'user_missing' } });

    const back = await asPrincipal(exec, (context) =>
      runCommand(reactivateUser, { context, audit, outbox }, { userId: user.id }),
    );
    expect(back.status).toBe('active');
    const backAgain = await asPrincipal(exec, (context) =>
      runCommand(reactivateUser, { context, audit, outbox }, { userId: user.id }),
    );
    expect(backAgain.status).toBe('active');
    expect(resolvePrincipalFromGrants(user.id, await loadUserGrants(user.id)).kind).toBe(
      'principal',
    );
  });

  it('revokes one session and reports a missing or already revoked one as not found', async () => {
    const exec = await createTestPrincipal('executive');
    const user = await createTestUser([{ entityId: 1, roleKey: 'field_engineer' }]);
    const s1 = await addSession(user.id);
    const s2 = await addSession(user.id);

    const result = await asPrincipal(exec, (context) =>
      runCommand(revokeSession, { context, audit, outbox }, { sessionId: s1 }),
    );
    expect(result).toEqual({ userId: user.id, revokedSessionIds: [s1] });
    expect(await revokedIds(user.id)).toEqual([s1]);
    await expect(
      asPrincipal(exec, (context) =>
        runCommand(revokeSession, { context, audit, outbox }, { sessionId: s1 }),
      ),
    ).rejects.toMatchObject({ code: 'not_found', details: { reason: 'session_missing' } });

    const gm = await createTestPrincipal('general_manager', [1]);
    await expect(
      asPrincipal(gm, (context) =>
        runCommand(revokeSession, { context, audit, outbox }, { sessionId: s2 }),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('admin commands stay inside the request scope (AUDIT H2)', () => {
  it('an Executive acting for one company cannot suspend, reactivate or sign out someone who also works in another', async () => {
    const exec1 = await createTestExecutive([1]);
    const both = await createTestUser([
      { entityId: 1, roleKey: 'tele_caller_cc' },
      { entityId: 2, roleKey: 'tele_caller_cc' },
    ]);
    const session = await addSession(both.id);
    const outside = { code: 'conflict', details: { reason: 'user_roles_outside_scope' } };

    await expect(
      asPrincipal(exec1, (context) =>
        runCommand(suspendUser, { context, audit, outbox }, { userId: both.id }),
      ),
    ).rejects.toMatchObject(outside);
    await expect(
      asPrincipal(exec1, (context) =>
        runCommand(revokeSession, { context, audit, outbox }, { sessionId: session }),
      ),
    ).rejects.toMatchObject(outside);
    await asMigrator((m) => m`update users set status = 'suspended' where id = ${both.id}`);
    await expect(
      asPrincipal(exec1, (context) =>
        runCommand(reactivateUser, { context, audit, outbox }, { userId: both.id }),
      ),
    ).rejects.toMatchObject(outside);
    expect(await revokedIds(both.id)).toEqual([]);

    // someone who works only in that company is in scope
    const onlyOne = await createTestUser([{ entityId: 1, roleKey: 'field_engineer' }]);
    const suspended = await asPrincipal(exec1, (context) =>
      runCommand(suspendUser, { context, audit, outbox }, { userId: onlyOne.id }),
    );
    expect(suspended.status).toBe('suspended');
  });

  /** The person's roles by company, and whether their sign-in is open. */
  async function standing(userId: string) {
    const [row] = await asMigrator(
      (m) => m<{ status: string; roles: string[] }[]>`
        select u.status, array_agg(r.key || ':' || uer.entity_id order by uer.entity_id) as roles
          from users u join user_entity_roles uer on uer.user_id = u.id
          join roles r on r.id = uer.role_id
         where u.id = ${userId} group by u.status`,
    );
    return row;
  }

  // Inside one transaction, as if it had been done while the command waited for the lock.
  it.each([
    [
      'their sign-in was closed',
      sql`update users set status = 'suspended' where id = app.user_id()`,
    ],
    [
      'they lost the role in one of the companies',
      sql`update user_entity_roles set role_id = (select id from roles where key = 'general_manager')
           where user_id = app.user_id() and entity_id = 3`,
    ],
    [
      'a company was taken from them',
      sql`delete from user_entity_roles where user_id = app.user_id() and entity_id = 4`,
    ],
  ])('changes nobody for an Executive once %s', async (_label, meanwhile) => {
    const exec = await createTestExecutive();
    const target = await createTestUser([{ entityId: 1, roleKey: 'accounts' }]);
    const gone = await createTestUser([{ entityId: 1, roleKey: 'accounts' }], {
      status: 'suspended',
      password: true,
    });
    const refused = { code: 'forbidden', details: { reason: 'own_access_changed' } };
    await expect(
      asPrincipal(exec, async (context) => {
        await context.tx.execute(meanwhile);
        return runCommand(suspendUser, { context, audit, outbox }, { userId: target.id });
      }),
    ).rejects.toMatchObject(refused);
    await expect(
      asPrincipal(exec, async (context) => {
        await context.tx.execute(meanwhile);
        return runCommand(
          setUserRoles,
          { context, audit, outbox },
          { userId: target.id, entityRoles: [{ entityId: 1, roleKey: 'executive' }] },
        );
      }),
    ).rejects.toMatchObject(refused);
    await expect(
      asPrincipal(exec, async (context) => {
        await context.tx.execute(meanwhile);
        return runCommand(reactivateUser, { context, audit, outbox }, { userId: gone.id });
      }),
    ).rejects.toMatchObject(refused);
    expect(await standing(target.id)).toEqual({ status: 'active', roles: ['accounts:1'] });
    expect(await standing(gone.id)).toEqual({ status: 'suspended', roles: ['accounts:1'] });
  });

  it('refuses a change that leaves no Executive of as many companies as before, though one of fewer stays (AUDIT L7)', async () => {
    const exec = await createTestExecutive();
    const single = await createTestUser([{ entityId: 1, roleKey: 'executive' }]);
    const suspendAllBut = (keep: SQL) =>
      sql`update users set status = 'suspended'
           where status = 'active' and ${keep} and id in (
             select uer.user_id from user_entity_roles uer
             join roles r on r.id = uer.role_id where r.key = 'executive')`;
    const guard = (principal: Principal, change: SQL) =>
      asPrincipal(principal, async (context) => {
        const ctx = context as unknown as CommandContext;
        const before = await lockExecutiveChanges(ctx);
        // The setup suspends people of every company, which a request for one may not do (0056).
        await context.tx.execute(
          sql`select set_config('app.entity_ids', ${`{${ALL_ENTITY_IDS.join(',')}}`}, true)`,
        );
        await context.tx.execute(change);
        await context.tx.execute(
          sql`select set_config('app.entity_ids', ${`{${principal.entityIds.join(',')}}`}, true)`,
        );
        await assertAnExecutiveRemains(ctx, before);
        throw new Error('it stands');
      });
    // The refusal, or the error after it, rolls the transaction back: nobody stays suspended.
    const lastExecutive = { code: 'conflict', details: { reason: 'last_executive' } };
    for (const principal of [exec, { ...exec, entityIds: [1] }]) {
      await expect(guard(principal, suspendAllBut(sql`id <> ${single.id}`))).rejects.toMatchObject(
        lastExecutive,
      );
      await expect(guard(principal, suspendAllBut(sql`id <> ${exec.id}`))).rejects.toThrow(
        'it stands',
      );
    }
    expect((await standing(exec.id))?.status).toBe('active');
  });
});

/** Two transactions that truly overlap: both wait for the lock before either may go on. */
describe('two Executives of every company acting on each other at once', () => {
  const suspend = (by: Principal, on: Principal) =>
    asPrincipal(by, (context) =>
      runCommand(suspendUser, { context, audit, outbox }, { userId: on.id }),
    );
  const demote = (by: Principal, on: Principal) =>
    asPrincipal(by, (context) =>
      runCommand(
        setUserRoles,
        { context, audit, outbox },
        {
          userId: on.id,
          entityRoles: ALL_ENTITY_IDS.map((entityId) => ({
            entityId,
            roleKey: entityId === 2 ? ('accounts' as const) : ('executive' as const),
          })),
        },
      ),
    );

  it.each([
    ['suspend each other', suspend, suspend],
    ['take a company from each other', demote, demote],
    ['suspend and take a company', suspend, demote],
    ['take a company and suspend', demote, suspend],
  ])(
    '%s: one goes through, the other is refused, and one of every company stays',
    async (_label, first, second) => {
      const a = await createTestExecutive();
      const b = await createTestExecutive();
      // A third, of one company: with them there the group never ran out of Executives.
      await createTestExecutive([1]);

      let release = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      const holder = asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`select pg_advisory_xact_lock(hashtext('admin.executives'))`;
          await held;
        }),
      );
      // The one that asked first is served first.
      const one = first(a, b);
      await waitForLockWaiters(1);
      const two = second(b, a);
      await waitForLockWaiters(2);
      release();
      await holder;
      const [won, lost] = await Promise.allSettled([one, two]);
      expect(won.status).toBe('fulfilled');
      expect(lost).toMatchObject({
        status: 'rejected',
        reason: { code: 'forbidden', details: { reason: 'own_access_changed' } },
      });
      const left = await asMigrator(
        (m) => m<{ id: string }[]>`
        select u.id from users u join user_entity_roles uer on uer.user_id = u.id
          join roles r on r.id = uer.role_id and r.key = 'executive'
         where u.id in (${a.id}, ${b.id}) and u.status = 'active'
         group by u.id having count(*) = ${ALL_ENTITY_IDS.length}`,
      );
      expect(left.map((r) => r.id)).toEqual([a.id]);
    },
  );
});
