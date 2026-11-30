import { newId } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestMobileDevice,
  createTestPrincipal,
  createTestUser,
  principalFor,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { endOwnSession, signOutOwnPhone } from '../../src/commands/profile/sign-ins';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { listOwnSignIns } from '../../src/queries/profile/sign-ins';

// SR1-L1 (ASVS 3.3.4): Settings › Profile, "Where you are signed in". A person lists and ends their
// own website sessions and phones; nobody reaches another person's through these commands, and
// row security holds even when the command's own filter is gone.

afterAll(closeDb);

/** A website session of the person, as Better Auth writes it. */
async function createSession(
  userId: string,
  options: { expiresIn?: string; startedAgo?: string } = {},
): Promise<string> {
  const id = newId();
  await asMigrator(
    (
      m,
    ) => m`insert into sessions (id, user_id, token, expires_at, created_at, user_agent, ip_address)
      values (${id}, ${userId}, ${`tok-${id}`}, now() + ${options.expiresIn ?? '1 hour'}::interval,
              now() - ${options.startedAgo ?? '0 seconds'}::interval, 'Mozilla/5.0 (Linux; Android 14)', '10.0.0.9')`,
  );
  return id;
}

async function sessionRow(id: string) {
  const [row] = await asMigrator(
    (m) => m<{ revoked_at: Date | null; revoked_reason: string | null }[]>`
      select revoked_at, revoked_reason from sessions where id = ${id}`,
  );
  return row;
}

async function phoneRow(id: string) {
  const [row] = await asMigrator(
    (m) => m<
      { revoked_at: Date | null; revoked_reason: string | null; revoked_by: string | null }[]
    >`
      select revoked_at, revoked_reason, revoked_by from mobile_devices where id = ${id}`,
  );
  return row;
}

async function auditRows(aggregateId: string) {
  return asMigrator(
    (m) => m<
      { command: string; outcome: string; actor_principal_id: string; entity_id: number | null }[]
    >`
      select command, outcome, actor_principal_id, entity_id from audit_logs
       where aggregate_id = ${aggregateId} order by created_at, id`,
  );
}

/** The principal of a person who exists, as their own request would carry it. */
async function personWithPrincipal(
  roleKey: 'tele_caller_cc' | 'field_engineer' = 'tele_caller_cc',
) {
  const user = await createTestUser([{ entityId: 1, roleKey }]);
  return { user, principal: principalFor(roleKey, [1], { id: user.id }) };
}

describe('profile.session.end', () => {
  it('is refused to an agent, whatever it holds (people only)', async () => {
    const agent = await createTestPrincipal('agent:copilot', [1]);
    await expect(
      asPrincipal(agent, (context) =>
        runCommand(endOwnSession, { context, audit, outbox }, { sessionId: newId() }),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it("cannot end another person's session, even an Executive's request", async () => {
    const { user } = await personWithPrincipal();
    const sessionId = await createSession(user.id);
    const other = await personWithPrincipal();
    await expect(
      asPrincipal(other.principal, (context) =>
        runCommand(endOwnSession, { context, audit, outbox }, { sessionId }),
      ),
    ).rejects.toMatchObject({ code: 'not_found', details: { reason: 'session_missing' } });
    expect((await sessionRow(sessionId))?.revoked_at).toBeNull();
  });

  it('ends a live session of the caller once, records it and lists it no more', async () => {
    const { user, principal } = await personWithPrincipal();
    const kept = await createSession(user.id);
    const ended = await createSession(user.id);
    const result = await asPrincipal(principal, (context) =>
      runCommand(endOwnSession, { context, audit, outbox }, { sessionId: ended }),
    );
    expect(result.id).toBe(ended);
    expect(await sessionRow(ended)).toMatchObject({ revoked_reason: 'signed_out_by_user' });
    await expect(
      asPrincipal(principal, (context) =>
        runCommand(endOwnSession, { context, audit, outbox }, { sessionId: ended }),
      ),
    ).rejects.toMatchObject({ code: 'not_found' });
    // A refused call is recorded by executeCommand after its rollback, not by the runner.
    expect(await auditRows(ended)).toEqual([
      {
        command: 'profile.session.end',
        outcome: 'ok',
        actor_principal_id: user.id,
        entity_id: null,
      },
    ]);
    const listed = await asPrincipal(principal, (context) =>
      listOwnSignIns(context, kept, new Date()),
    );
    expect(listed.sessions.map((s) => [s.id, s.current])).toEqual([[kept, true]]);
  });
});

describe('profile.phone.sign_out', () => {
  it('is refused to an agent, whatever it holds (people only)', async () => {
    const agent = await createTestPrincipal('agent:copilot', [1]);
    await expect(
      asPrincipal(agent, (context) =>
        runCommand(signOutOwnPhone, { context, audit, outbox }, { id: newId() }),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it("cannot sign out another person's phone", async () => {
    const { user } = await personWithPrincipal('field_engineer');
    const id = await createTestMobileDevice(user.id);
    const other = await personWithPrincipal('field_engineer');
    await expect(
      asPrincipal(other.principal, (context) =>
        runCommand(signOutOwnPhone, { context, audit, outbox }, { id }),
      ),
    ).rejects.toMatchObject({ code: 'not_found', details: { reason: 'device_missing' } });
    expect((await phoneRow(id))?.revoked_at).toBeNull();
  });

  it('signs a phone of the caller out once, as signed out from the website by them', async () => {
    const { user, principal } = await personWithPrincipal('field_engineer');
    const id = await createTestMobileDevice(user.id);
    await asPrincipal(principal, (context) =>
      runCommand(signOutOwnPhone, { context, audit, outbox }, { id }),
    );
    expect(await phoneRow(id)).toMatchObject({ revoked_reason: 'revoked', revoked_by: user.id });
    expect(await auditRows(id)).toEqual([
      {
        command: 'profile.phone.sign_out',
        outcome: 'ok',
        actor_principal_id: user.id,
        entity_id: null,
      },
    ]);
    const listed = await asPrincipal(principal, (context) =>
      listOwnSignIns(context, undefined, new Date()),
    );
    expect(listed.phones).toEqual([]);
  });
});

describe("listOwnSignIns: the caller's own live sign-ins", () => {
  it('lists only live sessions and phones of the caller, newest first, and no secret', async () => {
    const { user, principal } = await personWithPrincipal('field_engineer');
    const older = await createSession(user.id, { startedAgo: '2 hours' });
    const newer = await createSession(user.id);
    await createSession(user.id, { expiresIn: '-1 minute' });
    await createSession(user.id, { startedAgo: '8 days', expiresIn: '1 hour' });
    const phone = await createTestMobileDevice(user.id);
    const someoneElse = await personWithPrincipal('field_engineer');
    await createSession(someoneElse.user.id);
    await createTestMobileDevice(someoneElse.user.id);

    const listed = await asPrincipal(principal, (context) =>
      listOwnSignIns(context, newer, new Date()),
    );
    expect(listed.sessions.map((s) => [s.id, s.current])).toEqual([
      [newer, true],
      [older, false],
    ]);
    expect(listed.sessions[0]).toMatchObject({
      ipAddress: '10.0.0.9',
      userAgent: 'Mozilla/5.0 (Linux; Android 14)',
    });
    expect(listed.phones.map((p) => p.id)).toEqual([phone]);
    expect(JSON.stringify(listed)).not.toContain('tok-');
  });
});

describe('row security on a person ending their own sign-ins', () => {
  it("refuses a direct write to another person's session or phone, and one that ends nothing", async () => {
    const { user } = await personWithPrincipal('field_engineer');
    const sessionId = await createSession(user.id);
    const phone = await createTestMobileDevice(user.id);
    const other = await personWithPrincipal('field_engineer');
    const ended = await asPrincipal(other.principal, async ({ tx }) => {
      const s = await tx.execute(sql`update sessions set revoked_at = now(),
        revoked_reason = 'signed_out_by_user' where id = ${sessionId} returning id`);
      const d = await tx.execute(sql`update mobile_devices set revoked_at = now(),
        revoked_reason = 'revoked', revoked_by = ${other.user.id} where id = ${phone} returning id`);
      return [...s, ...d];
    });
    expect(ended).toEqual([]);

    // The person's own row: only an ending, under the person's name and the right reason.
    const own = principalFor('field_engineer', [1], { id: user.id });
    await expect(
      asPrincipal(own, ({ tx }) =>
        tx.execute(sql`update sessions set revoked_at = now(), revoked_reason = 'admin'
          where id = ${sessionId}`),
      ),
    ).rejects.toThrow();
    await expect(
      asPrincipal(own, ({ tx }) =>
        tx.execute(sql`update mobile_devices set revoked_at = now(), revoked_reason = 'revoked',
          revoked_by = ${other.user.id} where id = ${phone}`),
      ),
    ).rejects.toThrow();
    expect((await sessionRow(sessionId))?.revoked_at).toBeNull();
    expect((await phoneRow(phone))?.revoked_at).toBeNull();
  });
});
