import { newId, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestMobileDevice,
  createTestPrincipal,
  createTestUser,
  principalFor,
  testPhoneAsRead,
  type TestUser,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import {
  emptyMobileDevice,
  withdrawMobileDeviceEmpty,
} from '../../src/commands/field/empty-device';
import { revokeMobileDevice } from '../../src/commands/field/revoke-device';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';

// fu-phone-empty (docs/runs/phase7/fu-phone-empty.md, point 3): a phone reported lost is signed out
// and told to remove everything it keeps, and the order is taken back while the phone has not been
// told. Which rows a caller reaches is held by packages/db's mobile-devices suite.

afterAll(closeDb);

let engineer: TestUser;
let gm: Principal;
beforeAll(async () => {
  engineer = await createTestUser([{ entityId: 1, roleKey: 'field_engineer' }]);
  gm = await createTestPrincipal('general_manager', [1]);
});

const empty = async (principal: Principal, id: string, seen?: { signedInAt: string }) => {
  const input = { id, confirm: true, seen: seen ?? (await testPhoneAsRead(id)) };
  return asPrincipal(principal, (context) =>
    runCommand(emptyMobileDevice, { context, audit, outbox }, input),
  );
};
const withdraw = (principal: Principal, id: string) =>
  asPrincipal(principal, (context) =>
    runCommand(withdrawMobileDeviceEmpty, { context, audit, outbox }, { id }),
  );

interface PhoneRow {
  revoked_at: Date | null;
  revoked_reason: string | null;
  revoked_by: string | null;
  asked_at: Date | null;
  asked_by: string | null;
}
async function row(id: string): Promise<PhoneRow | undefined> {
  const [found] = await asMigrator(
    (m) => m<PhoneRow[]>`
      select revoked_at, revoked_reason, revoked_by, empty_asked_at as asked_at,
             empty_asked_by as asked_by from mobile_devices where id = ${id}`,
  );
  return found;
}

async function auditRows(id: string) {
  return asMigrator(
    (m) => m<
      {
        command: string;
        actor: string;
        entity_id: number | null;
        input: unknown;
        before: Record<string, unknown> | null;
        after: Record<string, unknown> | null;
      }[]
    >`select command, actor_principal_id as actor, entity_id, input_json as input,
             before_json as before, after_json as after
        from audit_logs where aggregate_id = ${id} order by created_at, id`,
  );
}

/** The phone signed out before the order, as the app, the office or an account change does it. */
const signedOut = (id: string, reason: string, by: string | null = null) =>
  asMigrator(
    (m) => m`update mobile_devices set revoked_at = '2026-12-01T06:00:00Z',
                    revoked_reason = ${reason}, revoked_by = ${by} where id = ${id}`,
  );

const told = (id: string) =>
  asMigrator((m) => m`update mobile_devices set empty_told_at = now() where id = ${id}`);

describe('field.device.empty', () => {
  it('is refused without field.device.revoke, to an agent whatever it holds, and without the confirmation', async () => {
    const id = await createTestMobileDevice(engineer.id);
    for (const roleKey of ['tele_caller_cc', 'field_engineer', 'store_manager'] as const) {
      const caller = await createTestPrincipal(roleKey, [1]);
      await expect(empty(caller, id)).rejects.toMatchObject({ code: 'forbidden' });
      await expect(withdraw(caller, id)).rejects.toMatchObject({ code: 'forbidden' });
    }
    // Refused before it writes anything, so it needs no row of its own.
    const agent = principalFor('agent:concierge', [1], {
      permissions: [{ key: 'field.device.revoke', scope: 'all' }],
    });
    await expect(empty(agent, id)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(withdraw(agent, id)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      asPrincipal(gm, (context) =>
        runCommand(
          emptyMobileDevice,
          { context, audit, outbox },
          { id, confirm: false, seen: { signedInAt: new Date().toISOString() } },
        ),
      ),
    ).rejects.toMatchObject({ code: 'validation_failed' });
    expect(await row(id)).toMatchObject({ revoked_at: null, asked_at: null });
  });

  it('cannot reach the phone of a person who works only in another company', async () => {
    const elsewhere = await createTestUser([{ entityId: 2, roleKey: 'field_engineer' }]);
    const id = await createTestMobileDevice(elsewhere.id);
    const missing = { code: 'not_found', details: { reason: 'field_phone_missing' } };
    await expect(empty(gm, id)).rejects.toMatchObject(missing);
    await expect(empty(gm, newId())).rejects.toMatchObject(missing);
    // An Executive sees it from any company, so the answer says where to go for it.
    const exec = await createTestPrincipal('executive', [1]);
    const outside = { code: 'forbidden', details: { reason: 'device_outside_scope' } };
    await expect(empty(exec, id)).rejects.toMatchObject(outside);
    expect(await row(id)).toMatchObject({ revoked_at: null, asked_at: null });
    // Their own phone, which the account policy lets them sign out from any company.
    const away = await createTestUser([{ entityId: 2, roleKey: 'executive' }]);
    const own = await createTestMobileDevice(away.id);
    const boss = principalFor('executive', [1], { id: away.id });
    await expect(empty(boss, own)).rejects.toMatchObject(outside);
    const there = await createTestPrincipal('project_manager', [2]);
    await empty(there, id);
    await expect(withdraw(gm, id)).rejects.toMatchObject(missing);
    await expect(withdraw(exec, id)).rejects.toMatchObject(outside);
    expect((await row(id))?.asked_by).toBe(there.id);
  });

  it('signs a phone out and orders it emptied in one go, once, with what the phone last said', async () => {
    const id = await createTestMobileDevice(engineer.id);
    await asMigrator(
      (m) => m`update mobile_devices set commands_waiting = 4, photos_waiting = 2,
                      status_reported_at = '2026-12-20T09:30:00Z' where id = ${id}`,
    );
    const answer = await empty(gm, id);
    const after = await row(id);
    expect(after).toMatchObject({ revoked_reason: 'revoked', revoked_by: gm.id, asked_by: gm.id });
    const at = after?.asked_at?.toISOString();
    expect(after?.revoked_at?.toISOString()).toBe(at);
    expect(answer).toEqual({
      id,
      userId: engineer.id,
      revokedAt: at,
      emptyAskedAt: at,
      // A General Manager keeps no register: the Executives are told instead.
      mayRecord: false,
    });
    expect(await auditRows(id)).toEqual([
      {
        command: 'field.device.empty',
        actor: gm.id,
        entity_id: null,
        input: { id, confirm: true, seen: await testPhoneAsRead(id) },
        before: { userId: engineer.id, revokedAt: null, emptyAskedAt: null },
        after: {
          userId: engineer.id,
          revokedAt: at,
          emptyAskedAt: at,
          changesWaiting: 4,
          photosWaiting: 2,
          waitingReportedAt: '2026-12-20T09:30:00.000Z',
        },
      },
    ]);
    await expect(empty(gm, id)).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'phone_empty_asked' },
    });
    // The plain sign-out has nothing left to do on it.
    await expect(
      asPrincipal(gm, (context) =>
        runCommand(revokeMobileDevice, { context, audit, outbox }, { id }),
      ),
    ).rejects.toMatchObject({ code: 'not_found' });
    expect(await auditRows(id)).toHaveLength(1);
  });

  it('keeps the time and the reason of a phone already signed out, by whoever', async () => {
    const admin = await createTestPrincipal('executive', [1]);
    for (const [reason, by] of [
      ['revoked', admin.id],
      ['signed_out', null],
      ['suspended', admin.id],
      ['refresh_reused', null],
    ] as const) {
      const id = await createTestMobileDevice(engineer.id);
      await signedOut(id, reason, by);
      const answer = await empty(gm, id);
      const after = await row(id);
      expect(after).toMatchObject({ revoked_reason: reason, revoked_by: by, asked_by: gm.id });
      expect(after?.revoked_at?.toISOString()).toBe('2026-12-01T06:00:00.000Z');
      expect(answer.revokedAt).toBe('2026-12-01T06:00:00.000Z');
      // The order signed nobody out, and the phone never said what waits on it.
      expect((await auditRows(id)).map((r) => [r.before, r.after])).toEqual([
        [
          { userId: engineer.id, emptyAskedAt: null },
          {
            userId: engineer.id,
            emptyAskedAt: answer.emptyAskedAt,
            changesWaiting: null,
            photosWaiting: null,
            waitingReportedAt: null,
          },
        ],
      ]);
    }
  });

  it('is refused on a phone already emptied, and on one someone else has signed in on since', async () => {
    const done = await createTestMobileDevice(engineer.id);
    await empty(gm, done);
    await told(done);
    await asMigrator(
      (m) => m`update mobile_devices set emptied_at = now(), emptied_changes = 0,
                      emptied_photos = 0 where id = ${done}`,
    );
    const emptied = { code: 'conflict', details: { reason: 'phone_emptied' } };
    await expect(empty(gm, done)).rejects.toMatchObject(emptied);
    await expect(withdraw(gm, done)).rejects.toMatchObject(emptied);

    const first = await createTestMobileDevice(engineer.id);
    const next = await createTestUser([{ entityId: 1, roleKey: 'field_engineer' }], {
      name: 'Nitin Later',
    });
    const theirs = await createTestMobileDevice(next.id);
    await signedOut(first, 'signed_out');
    await asMigrator(
      (m) => m`update mobile_devices set signed_in_at = now() + interval '1 second',
                      device_id = (select device_id from mobile_devices where id = ${first})
                where id = ${theirs}`,
    );
    // Whose phones to open is said by name, to a manager who has that person on their list.
    await expect(empty(gm, first)).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'phone_used_by_another', heldBy: 'Nitin Later' },
    });
    expect((await row(first))?.asked_at).toBeNull();
    // From the Phones of the person who has it now.
    expect(await empty(gm, theirs)).toMatchObject({ userId: next.id });
    // Emptied with that sign-in, the first person's line has nothing left to order.
    await told(theirs);
    await asMigrator((m) => m`update mobile_devices set emptied_at = now() where id = ${theirs}`);
    await expect(empty(gm, first)).rejects.toMatchObject(emptied);
  });

  it('says that somebody of another company used the phone last, and not who, to a manager of one', async () => {
    const first = await createTestMobileDevice(engineer.id);
    const next = await createTestUser([{ entityId: 2, roleKey: 'field_engineer' }], {
      name: 'Farida Elsewhere',
    });
    const theirs = await createTestMobileDevice(next.id);
    await signedOut(first, 'signed_out');
    await asMigrator(
      (m) => m`update mobile_devices set signed_in_at = now() + interval '1 second',
                      device_id = (select device_id from mobile_devices where id = ${first})
                where id = ${theirs}`,
    );
    const refusal: unknown = await empty(gm, first).catch((e: unknown) => e);
    expect(refusal).toMatchObject({
      code: 'conflict',
      details: { reason: 'phone_used_elsewhere' },
    });
    expect(JSON.stringify([refusal, (refusal as Error).message])).not.toMatch(
      new RegExp(`Farida|${next.id}`),
    );
    // Whoever works for both companies, or an Executive, reads the name.
    const both = await createTestPrincipal('project_manager', [1, 2]);
    const exec = await createTestPrincipal('executive', [1]);
    for (const caller of [both, exec]) {
      await expect(empty(caller, first)).rejects.toMatchObject({
        details: { reason: 'phone_used_by_another', heldBy: 'Farida Elsewhere' },
      });
    }
    expect(await empty(both, theirs)).toMatchObject({ userId: next.id });
  });
});

describe('a phone found while the question to empty it was open', () => {
  it('is not emptied unseen once its person signed in on it again, and is when that was read', async () => {
    const id = await createTestMobileDevice(engineer.id);
    await signedOut(id, 'signed_out');
    const seen = await testPhoneAsRead(id);
    await asMigrator(
      (m) => m`update mobile_devices set revoked_at = null, revoked_reason = null,
                      signed_in_at = now() + interval '1 minute' where id = ${id}`,
    );
    const refusal: unknown = await empty(gm, id, seen).catch((e: unknown) => e);
    const now = await testPhoneAsRead(id);
    expect(refusal).toMatchObject({
      code: 'conflict',
      details: { reason: 'changed_since_read', asRead: { changed: ['signedInAt'], by: null, now } },
    });
    expect(await row(id)).toMatchObject({ revoked_at: null, asked_at: null });
    expect(await empty(gm, id, now)).toMatchObject({ userId: engineer.id });
  });
});

describe('field.device.empty.withdraw', () => {
  it('takes the order back while the phone has not been told, and leaves it signed out', async () => {
    const id = await createTestMobileDevice(engineer.id);
    const given = await empty(gm, id);
    const other = await createTestPrincipal('project_manager', [1]);
    expect(await withdraw(other, id)).toEqual({ id, userId: engineer.id });
    expect(await row(id)).toMatchObject({
      revoked_reason: 'revoked',
      revoked_by: gm.id,
      asked_at: null,
      asked_by: null,
    });
    expect((await auditRows(id)).at(-1)).toMatchObject({
      command: 'field.device.empty.withdraw',
      actor: other.id,
      entity_id: null,
      before: { userId: engineer.id, emptyAskedAt: given.emptyAskedAt },
      after: { userId: engineer.id, emptyAskedAt: null },
    });
    await expect(withdraw(gm, id)).rejects.toMatchObject({
      code: 'not_found',
      details: { reason: 'phone_empty_not_asked' },
    });
    // Asked again later, as on any phone signed out.
    expect(await empty(gm, id)).toMatchObject({ id, revokedAt: given.revokedAt });
  });

  it('is refused once the phone was told, which may already be empty', async () => {
    const id = await createTestMobileDevice(engineer.id);
    await empty(gm, id);
    await told(id);
    await expect(withdraw(gm, id)).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'phone_empty_told' },
    });
    expect((await row(id))?.asked_by).toBe(gm.id);
  });
});
