import { FILES_LEGAL_HOLD_FLAG, newId, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestMobileDevice,
  createTestPrincipal,
  createTestUser,
  testTag,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { setFeatureFlag } from '../../src/commands/admin/set-feature-flag';
import { revokeMobileDevice } from '../../src/commands/field/revoke-device';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { listMobileDevices } from '../../src/queries/field/devices';
import { readFeatureFlags } from '../../src/queries/field/feature-flags';

// F1 (docs/03-roadmap-appendix/phase4.md §6.4): the feature flags an Executive switches, and a
// phone signed out of the field app from Admin › People.

afterAll(closeDb);

const flagKey = () => `test.flag_${testTag(8)}`;

async function auditRows(aggregateId: string): Promise<{ command: string; outcome: string }[]> {
  return asMigrator(
    (m) => m<{ command: string; outcome: string }[]>`
      select command, outcome from audit_logs where aggregate_id = ${aggregateId}`,
  );
}

describe('admin.flag.set', () => {
  it('is refused without admin.flags.write: forbidden for a General Manager', async () => {
    const gm = await createTestPrincipal('general_manager', [1]);
    await expect(
      asPrincipal(gm, (context) =>
        runCommand(
          setFeatureFlag,
          { context, audit, outbox },
          {
            key: flagKey(),
            entityId: 1,
            enabled: true,
          },
        ),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('refuses a company outside the request: forbidden for entityId 2 in a request for company 1', async () => {
    const exec = await createTestPrincipal('executive', [1]);
    await expect(
      asPrincipal(exec, (context) =>
        runCommand(
          setFeatureFlag,
          { context, audit, outbox },
          {
            key: flagKey(),
            entityId: 2,
            enabled: true,
          },
        ),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('refuses the group’s row in a request for one company, and leaves it as it was', async () => {
    const everywhere = await createTestPrincipal('executive');
    const key = flagKey();
    const group = await asPrincipal(everywhere, (context) =>
      runCommand(
        setFeatureFlag,
        { context, audit, outbox },
        { key, entityId: null, enabled: false },
      ),
    );
    const exec = await createTestPrincipal('executive', [1]);
    for (const k of [key, flagKey()]) {
      await expect(
        asPrincipal(exec, (context) =>
          runCommand(
            setFeatureFlag,
            { context, audit, outbox },
            { key: k, entityId: null, enabled: true },
          ),
        ),
      ).rejects.toMatchObject({ code: 'forbidden', details: { reason: 'config_group_scope' } });
    }
    const [row] = await asMigrator(
      (m) => m<{ enabled: boolean }[]>`select enabled from feature_flags where id = ${group.id}`,
    );
    expect(row).toEqual({ enabled: false });
  });

  it('switches a flag for the group and for one company, the company winning there', async () => {
    const exec = await createTestPrincipal('executive');
    const key = flagKey();
    const set = (entityId: number | null, enabled: boolean) =>
      asPrincipal(exec, (context) =>
        runCommand(setFeatureFlag, { context, audit, outbox }, { key, entityId, enabled }),
      );
    const group = await set(null, true);
    expect(group).toMatchObject({ key, entityId: null, enabled: true });
    const one = await set(1, false);
    expect(one).toMatchObject({ key, entityId: 1, enabled: false });
    // a second switch changes the same row
    expect(await set(null, false)).toMatchObject({ id: group.id, enabled: false });
    expect(await set(null, true)).toMatchObject({ id: group.id, enabled: true });

    const engineer = await createTestPrincipal('field_engineer', [1]);
    const inOne = await asPrincipal(engineer, (ctx) => readFeatureFlags(ctx));
    expect(inOne[key]).toBe(false);
    const caller = await createTestPrincipal('tele_caller_cc', [2]);
    expect((await asPrincipal(caller, (ctx) => readFeatureFlags(ctx)))[key]).toBe(true);
    expect(await auditRows(group.id)).toEqual([
      { command: 'admin.flag.set', outcome: 'ok' },
      { command: 'admin.flag.set', outcome: 'ok' },
      { command: 'admin.flag.set', outcome: 'ok' },
    ]);
  });
});

describe('the legal hold on files', () => {
  const clear = () =>
    asMigrator((m) => m`delete from feature_flags where key = ${FILES_LEGAL_HOLD_FLAG}`);
  beforeEach(clear);
  afterEach(clear);

  it.each([
    ['a company', 1],
    ['the group', null],
  ])(
    'on for %s is told to an Executive alone, by a flag, a row or the trail',
    async (_of, entityId) => {
      const exec = await createTestPrincipal('executive');
      const flag = await asPrincipal(exec, (context) =>
        runCommand(
          setFeatureFlag,
          { context, audit, outbox },
          { key: FILES_LEGAL_HOLD_FLAG, entityId, enabled: true },
        ),
      );
      const seen = async (who: Principal) =>
        asPrincipal(who, async (ctx) => ({
          flags: await readFeatureFlags(ctx),
          rows: [
            ...(await ctx.tx.execute(sql`select id from feature_flags where id = ${flag.id}`)),
          ],
          trail: [
            ...(await ctx.tx.execute(
              sql`select id from audit_logs where aggregate_id = ${flag.id}`,
            )),
          ].length,
        }));
      expect(await seen(exec)).toEqual({
        flags: expect.objectContaining({ [FILES_LEGAL_HOLD_FLAG]: true }) as object,
        rows: [{ id: flag.id }],
        trail: 1,
      });
      for (const role of ['field_engineer', 'general_manager', 'accounts', 'hr_admin'] as const) {
        const { flags, rows, trail } = await seen(await createTestPrincipal(role, [1]));
        expect([role, FILES_LEGAL_HOLD_FLAG in flags, rows, trail]).toEqual([role, false, [], 0]);
      }
      // The trail says which company it is for, since its row is of none.
      const [row] = await asMigrator(
        (m) => m<{ entity_id: number | null; after: Record<string, unknown> }[]>`
        select entity_id, after_json as after from audit_logs where aggregate_id = ${flag.id}`,
      );
      const [company] = await asMigrator(
        (m) => m<{ name: string }[]>`select brand_name as name from entities where id = 1`,
      );
      expect(row).toEqual({
        entity_id: null,
        after: {
          feature: FILES_LEGAL_HOLD_FLAG,
          enabled: true,
          ...(entityId === null ? {} : { forCompany: company?.name }),
        },
      });
    },
  );
});

describe('field.device.revoke', () => {
  it('is refused without field.device.revoke: forbidden for a tele-caller and a field engineer', async () => {
    const person = await createTestUser([{ entityId: 1, roleKey: 'field_engineer' }]);
    const id = await createTestMobileDevice(person.id);
    for (const roleKey of ['tele_caller_cc', 'field_engineer'] as const) {
      const principal = await createTestPrincipal(roleKey, [1]);
      await expect(
        asPrincipal(principal, (context) =>
          runCommand(revokeMobileDevice, { context, audit, outbox }, { id }),
        ),
      ).rejects.toMatchObject({ code: 'forbidden' });
    }
  });

  it('cannot reach the phone of a person who works only in another company', async () => {
    const elsewhere = await createTestUser([{ entityId: 2, roleKey: 'field_engineer' }]);
    const id = await createTestMobileDevice(elsewhere.id);
    const gm = await createTestPrincipal('general_manager', [1]);
    await expect(
      asPrincipal(gm, (context) =>
        runCommand(revokeMobileDevice, { context, audit, outbox }, { id }),
      ),
    ).rejects.toMatchObject({ code: 'not_found', details: { reason: 'device_missing' } });
    const [row] = await asMigrator(
      (m) =>
        m<{ revoked_at: Date | null }[]>`select revoked_at from mobile_devices where id = ${id}`,
    );
    expect(row?.revoked_at).toBeNull();
  });

  it("sends an Executive of another company to All companies, and lets one of the person's company through", async () => {
    const person = await createTestUser([
      { entityId: 1, roleKey: 'field_engineer' },
      { entityId: 3, roleKey: 'field_engineer' },
    ]);
    const id = await createTestMobileDevice(person.id);
    const revoke = (entityIds: number[]) =>
      createTestPrincipal('executive', entityIds).then((exec) =>
        asPrincipal(exec, (context) =>
          runCommand(revokeMobileDevice, { context, audit, outbox }, { id }),
        ),
      );
    // They see the phone, so the answer says where to go for it.
    await expect(revoke([2, 4])).rejects.toMatchObject({
      code: 'forbidden',
      details: { reason: 'device_outside_scope' },
    });
    // A person of several companies is reached from any of them.
    expect(await revoke([3])).toMatchObject({ id, userId: person.id });
    await expect(revoke([2, 4])).rejects.toMatchObject({
      code: 'not_found',
      details: { reason: 'device_missing' },
    });
  });

  it('signs the phone of a person of the company out, once, and lists it as signed out', async () => {
    const person = await createTestUser([{ entityId: 1, roleKey: 'field_engineer' }]);
    const id = await createTestMobileDevice(person.id);
    const pm = await createTestPrincipal('project_manager', [1]);
    const result = await asPrincipal(pm, (context) =>
      runCommand(revokeMobileDevice, { context, audit, outbox }, { id }),
    );
    expect(result).toMatchObject({ id, userId: person.id });
    await expect(
      asPrincipal(pm, (context) =>
        runCommand(revokeMobileDevice, { context, audit, outbox }, { id }),
      ),
    ).rejects.toMatchObject({ code: 'not_found' });
    const [row] = await asMigrator(
      (m) => m<{ reason: string; by: string }[]>`
        select revoked_reason as reason, revoked_by as by from mobile_devices where id = ${id}`,
    );
    expect(row).toEqual({ reason: 'revoked', by: pm.id });
    expect(await auditRows(id)).toEqual([{ command: 'field.device.revoke', outcome: 'ok' }]);

    const listed = await asPrincipal(pm, (ctx) => listMobileDevices(ctx, { userId: person.id }));
    expect(listed).toEqual([
      expect.objectContaining({ id, name: 'Galaxy M14', revokedReason: 'revoked' }),
    ]);
    expect(Object.keys(listed[0] ?? {})).not.toContain('refreshTokenHash');
  });

  it('lists the phones of nobody who works only in another company (D5)', async () => {
    const elsewhere = await createTestUser([{ entityId: 1, roleKey: 'field_engineer' }]);
    const id = await createTestMobileDevice(elsewhere.id);
    const missing = { code: 'not_found', details: { reason: 'user_missing' } };
    for (const role of ['executive', 'general_manager'] as const) {
      const reader = await createTestPrincipal(role, [2]);
      const phones = (userId: string) =>
        asPrincipal(reader, (ctx) => listMobileDevices(ctx, { userId }));
      await expect(phones(elsewhere.id), role).rejects.toMatchObject(missing);
      await expect(phones(newId()), role).rejects.toMatchObject(missing);
    }
    const ofTheirs = await createTestPrincipal('executive', [1]);
    const listed = await asPrincipal(ofTheirs, (ctx) =>
      listMobileDevices(ctx, { userId: elsewhere.id }),
    );
    expect(listed.map((d) => d.id)).toEqual([id]);
  });

  it('lists phones only for a holder of field.device.revoke', async () => {
    const person = await createTestUser([{ entityId: 1, roleKey: 'field_engineer' }]);
    const caller = await createTestPrincipal('tele_caller_cc', [1]);
    await expect(
      asPrincipal(caller, (ctx) => listMobileDevices(ctx, { userId: person.id })),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});
