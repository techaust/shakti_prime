import {
  ErrorEnvelope,
  MobilePushTokenResponse,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type DeliveredEvent,
  type Principal,
} from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import { loadUserGrants } from '@shakti/db/grants';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  grantsForRole,
  principalFor,
  roleId,
  runSeeds,
  tierId,
} from '@shakti/db/testing';
import {
  executeCommand,
  executeQuery,
  getRoleGrants,
  memoryKeyValue,
  memoryLogger,
  notifyEvent,
  resetTwoFactor,
  revokeMobileDevice,
  setRolePermissions,
  setUserRoles,
  signOutOwnPhone,
  subscribePush,
  suspendUser,
} from '@shakti/domain';
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Auth } from '../src/auth/create-auth';
import { authDeviceStore } from '../src/auth/mobile-devices';
import { parseMobileKeys, type MobileKeys } from '../src/auth/mobile-keys';
import { mobilePushTokenRoute, PUSH_TOKEN_CAP } from '../src/auth/mobile-push-token';
import {
  mobileRefreshRoute,
  mobileRevokeRoute,
  type MobileRouteDeps,
} from '../src/auth/mobile-routes';
import {
  newRefreshToken,
  nextRefreshToken,
  refreshTokenHash,
  signMobileAccessToken,
} from '../src/auth/mobile-tokens';
import { fakePhoneSender } from '../src/notifications/fcm';
import { fakePushSender } from '../src/notifications/push';
import type { Env } from '../src/realtime/keys';
import type { EventHandlerContext } from '../src/workers/events/registry';
import { deliverNoticeBatch, phoneMessageOf } from '../src/workers/notify/deliver-notices';
import { handleNoticeEvent } from '../src/workers/notify/notify-event';

// F5 push to the field app's phones (docs/03-roadmap-appendix/phase4.md §9.2, docs/runs/phase4/
// f5-uploads-push.md points 6 and 10) against the real route and Postgres: the phone's FCM token
// through `POST /api/v1/auth/mobile/push-token` (the version gate first, the bearer's own phone
// only, capped, never answered back), every sign-out leaving the phone no token, and the notify
// worker pushing the field app's kinds to the recipient's live phones through a stand-in FCM
// sender: a token FCM says is gone forgotten, and with FCM off the push recorded as having none.
// People are made in company 2 (company 1 is the wrong one), their phones signed in through the
// auth module's own device store, their bearer tokens signed with a key pair made at test time.

const ISSUER = 'http://localhost:3000';
const APP = '1.0.0';
const E = 2;
const P = '01990000-0000-7000-8000-0000f6';
const fixed = (n: number) => `${P}${n.toString(16).padStart(6, '0')}`;
const PRICE_LIST = fixed(0x000001);
let serial = 0x000100;
const nextId = () => fixed((serial += 1));

const logger = memoryLogger();
let env: Env;
let keys: MobileKeys;
let teamId: string;
let pm: Principal;
const workers: Principal = {
  ...principalFor('system:workers', [E]),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
};

let address = 0;
const nextAddress = () =>
  `10.8.${String(Math.floor(address / 250))}.${String((address++ % 250) + 1)}`;

function deps(over: Partial<MobileRouteDeps> = {}): MobileRouteDeps {
  return {
    // The push-token route uses the mobile routes' front only, which never reaches the auth instance.
    auth: undefined as unknown as Auth,
    keyValue: memoryKeyValue(),
    devices: authDeviceStore,
    grants: loadUserGrants,
    profile: () => Promise.reject(new Error('not used by the push-token route')),
    logger,
    env,
    ...over,
  };
}

interface Phone {
  userId: string;
  deviceId: string;
  bearer: string;
  refreshToken: string;
}

/** A person signed in on a phone (a new installation unless one is given), and their bearer. */
async function phone(userId?: string, deviceId: string = crypto.randomUUID()): Promise<Phone> {
  const id =
    userId ??
    (await createTestUser([{ entityId: E, roleKey: 'field_engineer' }], { name: 'push suite' })).id;
  const now = new Date();
  const refreshToken = newRefreshToken();
  await authDeviceStore.signIn({
    userId: id,
    device: { deviceId, platform: 'android', appVersion: APP },
    refreshHash: refreshTokenHash(refreshToken),
    expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
    now,
  });
  const access = await signMobileAccessToken(
    { userId: id, deviceId, roleKey: 'field_engineer', entityIds: [E] },
    keys,
    { issuer: ISSUER, now: new Date(now.getTime() + 1000) },
  );
  return { userId: id, deviceId, bearer: access.token, refreshToken };
}

function register(
  p: Phone,
  pushToken: string | null,
  options: { version?: string; deps?: MobileRouteDeps; bearer?: string; type?: string } = {},
): Promise<Response> {
  return mobilePushTokenRoute(
    new Request(`${ISSUER}/api/v1/auth/mobile/push-token`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${options.bearer ?? p.bearer}`,
        'content-type': options.type ?? 'application/json',
        'x-app-version': options.version ?? APP,
        'x-forwarded-for': nextAddress(),
      },
      body: JSON.stringify({ pushToken }),
    }),
    options.deps ?? deps(),
  );
}

async function reasonOf(response: Response) {
  const body = ErrorEnvelope.parse(await response.json());
  return { status: response.status, code: body.error.code, reason: body.error.details?.reason };
}

/** The push tokens the phone's rows hold, by installation, read with the migrator connection. */
async function tokenOf(p: Phone): Promise<string | null> {
  const [row] = await asMigrator(
    (m) => m<{ push_token: string | null }[]>`
      select push_token from mobile_devices
       where user_id = ${p.userId} and device_id = ${p.deviceId}
       order by signed_in_at desc limit 1`,
  );
  return row?.push_token ?? null;
}

async function removeRows(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const projects = tx`select id from projects where id::text like ${`${P}%`}`;
      await tx`delete from notifications where subject_id in (${projects})`;
      await tx`delete from qc_inspections where project_id in (${projects})`;
      await tx`delete from project_assignments where project_id in (${projects})`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from projects where id::text like ${`${P}%`}`;
      await tx`delete from sales_orders where price_list_id = ${PRICE_LIST}`;
      await tx`delete from account_entities where account_id::text like ${`${P}%`}`;
      await tx`delete from accounts where id::text like ${`${P}%`}`;
      await tx`delete from price_lists where id = ${PRICE_LIST}`;
    }),
  );
}

/**
 * A project of company 2 with the person on it, and a quality check of theirs turned down: the
 * event `projects.qc.rejected` names it. Written with the migrator connection (J6's commands are
 * its own suite's).
 */
async function rejectedCheckOf(
  userId: string,
): Promise<{ projectId: string; event: DeliveredEvent }> {
  const account = nextId();
  const order = nextId();
  const projectId = nextId();
  const step = nextId();
  const inspection = nextId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'farm', 'push suite customer', ${pm.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${nextId()}, ${account}, ${E}, ${pm.id}, ${teamId}, ${pm.id})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id, price_list_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total, round_off,
                 grand_total, confirmed_at, confirmed_by, created_by)
        values (${order}, ${E}, ${`F6/SO/2098-99/${order.slice(-6)}`}, '2098-99', ${account}, 'farm',
                ${tierId('dealer')}, ${PRICE_LIST}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(),
                ${pm.id}, ${pm.id})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme,
                 flow, owner_id, created_by)
        values (${projectId}, ${E}, ${`F6/PRJ/2098-99/${projectId.slice(-6)}`}, '2098-99', ${order}, ${account},
                'farmer_pumps', 'none', 'standard', ${pm.id}, ${pm.id})`;
      await tx`insert into project_milestones (id, entity_id, project_id, position, key)
        values (${step}, ${E}, ${projectId}, 1, 'install')`;
      await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        values (${nextId()}, ${E}, ${projectId}, ${userId}, ${pm.id})`;
      await tx`insert into qc_inspections (id, entity_id, project_id, milestone_id, checklist_id, answers_json,
                 submitted_at, submitted_by, state, decided_at, decided_by, reject_reason)
        values (${inspection}, ${E}, ${projectId}, ${step}, ${nextId()}, '[]'::jsonb, now(), ${userId},
                'rejected', now(), ${pm.id}, 'The earthing photo is blurred')`;
    }),
  );
  return {
    projectId,
    event: {
      id: newId(),
      sequence: '1',
      type: 'projects.qc.rejected',
      entityId: E,
      aggregateType: 'qc_inspection',
      aggregateId: inspection,
      payload: { projectId, milestoneId: step, v: 1 },
    },
  };
}

async function pushOf(projectId: string): Promise<unknown> {
  const [row] = await asMigrator(
    (m) => m<{ channel_sent_json: { push?: unknown } }[]>`
      select channel_sent_json from notifications where subject_id = ${projectId}`,
  );
  return row?.channel_sent_json.push;
}

const eventContext = (): EventHandlerContext => ({
  principal: workers,
  keyValue: memoryKeyValue(),
  requestId: newId(),
  now: new Date(),
  startedAt: performance.now(),
});

beforeAll(async () => {
  await removeRows();
  teamId = await createTestTeam(E, 'push suite team');
  pm = principalFor('project_manager', [E], {
    id: (await createTestUser([{ entityId: E, roleKey: 'project_manager' }])).id,
  });
  await asMigrator(
    (m) => m`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
      values (${PRICE_LIST}, ${tierId('dealer')}, ${E}, 9306, '2090-01-01', now())`,
  );
  const { exportJWK, generateKeyPair } = await import('jose');
  const { privateKey } = await generateKeyPair('ES256', { extractable: true });
  const jwk = await exportJWK(privateKey);
  env = {
    BETTER_AUTH_URL: ISSUER,
    MOBILE_JWT_PRIVATE_KEY: JSON.stringify(jwk),
    MOBILE_JWT_PUBLIC_KEY: JSON.stringify({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }),
  };
  const parsed = await parseMobileKeys(env);
  if (parsed === undefined) throw new Error('no key pair');
  keys = parsed;
});

afterAll(async () => {
  await removeRows();
  await closeAuthDb();
  await closeOutboxDb();
  await closeDb();
});

describe('POST /api/v1/auth/mobile/push-token', () => {
  it("keeps the bearer's own phone's token, replaced or cleared, and never answers it back", async () => {
    const mine = await phone();
    const other = await phone();
    const token = `push-suite-${newId()}`;
    const answer = await register(mine, token);
    expect(answer.status).toBe(200);
    expect(answer.headers.get('cache-control')).toBe('no-store');
    expect(answer.headers.get('content-disposition')).toBe('attachment');
    const text = await answer.text();
    expect(MobilePushTokenResponse.parse(JSON.parse(text))).toEqual({ registered: true });
    expect(text).not.toContain(token);
    expect(await tokenOf(mine)).toBe(token);
    expect(await tokenOf(other)).toBeNull();
    const next = `push-suite-${newId()}`;
    await register(mine, next);
    expect(await tokenOf(mine)).toBe(next);
    const cleared = await register(mine, null);
    expect(await cleared.json()).toEqual({ registered: false });
    expect(await tokenOf(mine)).toBeNull();
    // Nothing of the token in any log line.
    expect(JSON.stringify(logger.entries)).not.toContain(token);
  });

  it('refuses an old app first, then a missing or wrong bearer, then a body that is not a token', async () => {
    const mine = await phone();
    expect(await reasonOf(await register(mine, 'push-suite-old', { version: '0.9.0' }))).toEqual({
      status: 403,
      code: 'forbidden',
      reason: 'app_update_required',
    });
    expect(
      await reasonOf(await register(mine, 'push-suite-x', { bearer: 'not-a-bearer' })),
    ).toMatchObject({ status: 401, code: 'unauthorized' });
    for (const bad of ['', 'x'.repeat(4097)]) {
      expect(await reasonOf(await register(mine, bad))).toMatchObject({
        status: 400,
        code: 'validation_failed',
      });
    }
    expect(await tokenOf(mine)).toBeNull();
  });

  it('answers 415 to a body that does not say it is JSON, and keeps no token (SR1-L9)', async () => {
    const mine = await phone();
    for (const type of ['text/plain', 'application/x-www-form-urlencoded']) {
      const refused = await register(mine, `push-suite-${newId()}`, { type });
      expect(refused.headers.get('content-disposition')).toBe('attachment');
      expect(await reasonOf(refused)).toEqual({
        status: 415,
        code: 'validation_failed',
        reason: 'content_type_not_json',
      });
    }
    expect(await tokenOf(mine)).toBeNull();
  });

  it('moves a token to the phone that sends it: one phone holds a token at a time', async () => {
    const first = await phone();
    const second = await phone();
    const token = `push-suite-${newId()}`;
    await register(first, token);
    await register(second, token);
    expect(await tokenOf(first)).toBeNull();
    expect(await tokenOf(second)).toBe(token);
  });

  it('is capped per phone', async () => {
    const mine = await phone();
    const capped = deps();
    for (let i = 0; i < PUSH_TOKEN_CAP.max; i += 1) {
      expect((await register(mine, `push-suite-${String(i)}`, { deps: capped })).status).toBe(200);
    }
    expect(await reasonOf(await register(mine, 'push-suite-over', { deps: capped }))).toMatchObject(
      {
        status: 429,
        code: 'rate_limited',
      },
    );
  });
});

describe('every sign-out leaves the phone no token', () => {
  it("by the app, by the office, by every account change, by a reused refresh token and by another person's sign-in", async () => {
    const byApp = await phone();
    const byOffice = await phone();
    const byAccount = await phone();
    const byPassword = await phone();
    const reused = await phone();
    const shared = await phone();
    const all = [byApp, byOffice, byAccount, byPassword, reused, shared];
    for (const p of all) {
      await register(p, `push-suite-${newId()}`);
      expect(await tokenOf(p)).not.toBeNull();
    }
    await authDeviceStore.signOut(byApp.userId, byApp.deviceId, 'signed_out', new Date());
    const [row] = await asMigrator(
      (m) => m<{ id: string }[]>`select id from mobile_devices
        where user_id = ${byOffice.userId} and device_id = ${byOffice.deviceId}`,
    );
    const exec = await createTestPrincipal('executive');
    await executeCommand(exec, { entityIds: exec.entityIds }, revokeMobileDevice, { id: row?.id });
    // An account change in the office (as app_user), and a password change (as auth_service).
    await executeCommand(exec, { entityIds: exec.entityIds }, suspendUser, {
      userId: byAccount.userId,
    });
    await authDeviceStore.signOutEverywhere(byPassword.userId, 'password_changed', new Date());
    const rotated = await authDeviceStore.rotate({
      deviceId: reused.deviceId,
      presentedHash: createHash('sha256').update('a token never issued').digest('hex'),
      newHash: createHash('sha256').update(newId()).digest('hex'),
      expiresAt: new Date(Date.now() + 86_400_000),
      appVersion: APP,
      now: new Date(),
    });
    expect(rotated.kind).toBe('reused');
    // Another person signs in on the shared phone: the earlier person's row keeps no token.
    await phone(undefined, shared.deviceId);
    for (const p of all) {
      expect(await tokenOf(p)).toBeNull();
    }
    // A signed-out phone cannot set one again.
    expect(await reasonOf(await register(byApp, `push-suite-${newId()}`))).toMatchObject({
      status: 401,
      reason: 'device_revoked',
    });
    expect(await tokenOf(byApp)).toBeNull();
  });
});

describe('no alert reaches a phone whose sign-in ended, whichever way it ended', () => {
  const send = (
    route: typeof mobileRevokeRoute,
    path: 'refresh' | 'revoke',
    body: unknown,
    headers: Record<string, string> = {},
  ) =>
    route(
      new Request(`${ISSUER}/api/v1/auth/mobile/${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-app-version': APP,
          'x-forwarded-for': nextAddress(),
          ...headers,
        },
        body: JSON.stringify(body),
      }),
      deps(),
    );
  const signOut = (body: unknown, headers?: Record<string, string>) =>
    send(mobileRevokeRoute, 'revoke', body, headers);
  const rotation = (p: Phone, from: string, to: string) => ({
    deviceId: p.deviceId,
    presentedHash: refreshTokenHash(from),
    newHash: refreshTokenHash(to),
    expiresAt: new Date(Date.now() + 86_400_000),
    appVersion: APP,
    now: new Date(),
  });

  /** The phone's row, as the commands name it. */
  async function rowOf(p: Phone): Promise<{ id: string | undefined }> {
    const [row] = await asMigrator(
      (m) => m<{ id: string }[]>`select id from mobile_devices
        where user_id = ${p.userId} and device_id = ${p.deviceId}`,
    );
    return { id: row?.id };
  }
  /** A command of an Executive of every company. */
  async function asExecutive(
    run: (exec: Principal, all: { entityIds: readonly number[] }) => Promise<unknown>,
  ): Promise<void> {
    const exec = await createTestPrincipal('executive');
    await run(exec, { entityIds: exec.entityIds });
  }

  /** Every way a sign-in ends on a phone (docs/07-security.md §2, Mobile). */
  const WAYS: Readonly<Record<string, (p: Phone) => Promise<unknown>>> = {
    'signed out in the app': async (p) => {
      expect((await signOut({}, { authorization: `Bearer ${p.bearer}` })).status).toBe(200);
    },
    'signed out on the code screen': async (p) => {
      const body = { refreshToken: p.refreshToken, deviceId: p.deviceId, appVersion: APP };
      expect((await signOut(body)).status).toBe(200);
    },
    'signed out at the office': async (p) => {
      const row = await rowOf(p);
      await asExecutive((exec, all) => executeCommand(exec, all, revokeMobileDevice, row));
    },
    'signed out by the person on the website': async (p) => {
      const person = principalFor('field_engineer', [E], { id: p.userId });
      await executeCommand(person, {}, signOutOwnPhone, await rowOf(p));
    },
    // The auth module ends the phones itself when a password changes or an app is set up.
    'their password changed': (p) =>
      authDeviceStore.signOutEverywhere(p.userId, 'password_changed', new Date()),
    'they set up an authenticator app': (p) =>
      authDeviceStore.signOutEverywhere(p.userId, 'totp_enrolled', new Date()),
    'their authenticator app reset at the office': async (p) => {
      await asMigrator((m) => m`update users set two_factor_enabled = true where id = ${p.userId}`);
      await asExecutive((exec, all) =>
        executeCommand(exec, all, resetTwoFactor, { userId: p.userId }),
      );
    },
    'their roles changed': async (p) => {
      await asExecutive((exec, all) =>
        executeCommand(exec, all, setUserRoles, {
          userId: p.userId,
          entityRoles: [{ entityId: E, roleKey: 'project_manager', teamId }],
        }),
      );
    },
    "their role's permissions changed": async () => {
      const grants = grantsForRole('field_engineer').map((g) => ({
        permission: g.key,
        scope: g.scope,
      }));
      try {
        await asExecutive(async (exec, all) => {
          const { version } = await executeQuery(
            exec,
            all,
            (context) => getRoleGrants(context, { roleKey: 'field_engineer' }),
            { name: 'getRoleGrants' },
          );
          await executeCommand(exec, all, setRolePermissions, {
            roleKey: 'field_engineer',
            grants: grants.filter((g) => g.permission !== 'documents.write'),
            expectedVersion: version,
          });
        });
      } finally {
        await asMigrator(
          (m) => m`update roles set customised_at = null where id = ${roleId('field_engineer')}`,
        );
        await runSeeds();
      }
    },
    'they were suspended': async (p) => {
      await asExecutive((exec, all) =>
        executeCommand(exec, all, suspendUser, { userId: p.userId }),
      );
    },
    'a refresh while they may not act': async (p) => {
      const suspended = (status: string) =>
        asMigrator((m) => m`update users set status = ${status} where id = ${p.userId}`);
      await suspended('suspended');
      const body = { refreshToken: p.refreshToken, deviceId: p.deviceId, appVersion: APP };
      expect(await reasonOf(await send(mobileRefreshRoute, 'refresh', body))).toMatchObject({
        reason: 'account_suspended',
      });
      // They may act again, so only the phone's ended sign-in keeps an alert from it.
      await suspended('active');
    },
    'a refresh token replaced long ago, sent to sign out': async (p) => {
      const next = nextRefreshToken(p.refreshToken, keys);
      const later = nextRefreshToken(next, keys);
      expect((await authDeviceStore.rotate(rotation(p, p.refreshToken, next))).kind).toBe(
        'rotated',
      );
      expect((await authDeviceStore.rotate(rotation(p, next, later))).kind).toBe('rotated');
      const body = { refreshToken: p.refreshToken, deviceId: p.deviceId, appVersion: APP };
      expect(await reasonOf(await signOut(body))).toMatchObject({ reason: 'refresh_reused' });
    },
    'an old refresh token used again': async (p) => {
      expect(
        (await authDeviceStore.rotate(rotation(p, newRefreshToken(), newRefreshToken()))).kind,
      ).toBe('reused');
    },
    'another person signed in on it': (p) => phone(undefined, p.deviceId),
    'thirty days without use': (p) =>
      asMigrator(
        (m) => m`update mobile_devices set refresh_expires_at = now() - interval '1 second'
                  where user_id = ${p.userId} and device_id = ${p.deviceId}`,
      ),
  };

  it.each(Object.entries(WAYS))('%s', async (_way, end) => {
    const ending = await phone();
    const kept = await phone(ending.userId);
    const tokens = [`push-suite-${newId()}`, `push-suite-${newId()}`] as const;
    await register(ending, tokens[0]);
    await register(kept, tokens[1]);
    const alerted = async () => {
      const phones = fakePhoneSender();
      const { event } = await rejectedCheckOf(ending.userId);
      await handleNoticeEvent(event, eventContext(), fakePushSender(), phones);
      return phones.sent.map((s) => s.token);
    };
    // Both of the person's phones hear the first; the ended one never hears the second.
    expect((await alerted()).sort()).toEqual([...tokens].sort());
    await end(ending);
    expect(await alerted()).not.toContain(tokens[0]);
    const other = await asMigrator(
      (m) => m<{ live: boolean }[]>`select revoked_at is null as live from mobile_devices
        where user_id = ${kept.userId} and device_id = ${kept.deviceId}`,
    );
    // Only a change to the account ends the person's other phone, which else is still told.
    expect((await alerted()).includes(tokens[1])).toBe(other[0]?.live);
  });

  it('a sign-out refused for another phone’s token stops nobody’s alerts', async () => {
    const mine = await phone();
    const theirs = await phone();
    await register(mine, `push-suite-${newId()}`);
    await register(theirs, `push-suite-${newId()}`);
    const refused = await signOut({
      refreshToken: theirs.refreshToken,
      deviceId: mine.deviceId,
      appVersion: APP,
    });
    expect(await reasonOf(refused)).toMatchObject({ reason: 'refresh_reused' });
    expect(await tokenOf(mine)).not.toBeNull();
    expect(await tokenOf(theirs)).not.toBeNull();
  });
});

describe('the notify worker pushes to phones', () => {
  it("sends a field app's notice to the recipient's live phones and browsers, with ids and the catalogue's words only", async () => {
    const mine = await phone();
    const token = `push-suite-${newId()}`;
    await register(mine, token);
    const endpoint = `https://fcm.googleapis.com/fcm/send/${newId()}`;
    await executeCommand(
      principalFor('field_engineer', [E], { id: mine.userId }),
      {},
      subscribePush,
      { endpoint, keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) } },
    );
    // A second phone of theirs, signed out: no push.
    const old = await phone(mine.userId);
    await register(old, `push-suite-${newId()}`);
    await authDeviceStore.signOut(old.userId, old.deviceId, 'signed_out', new Date());
    const { projectId, event } = await rejectedCheckOf(mine.userId);
    const phones = fakePhoneSender();
    const browsers = fakePushSender();
    const counts = await handleNoticeEvent(event, eventContext(), browsers, phones);
    expect(counts).toMatchObject({ created: 1, pushed: 1 });
    expect(phones.sent.map((s) => s.token)).toEqual([token]);
    expect(browsers.sent.map((s) => s.endpoint)).toEqual([endpoint]);
    const [sent] = phones.sent;
    expect(sent?.message).toEqual({
      title: 'Quality check turned down',
      body: expect.any(String) as string,
      data: {
        noticeId: expect.any(String) as string,
        type: 'qc_rejected',
        projectId,
        userId: mine.userId,
      },
    });
    expect(await pushOf(projectId)).toBe('sent');
  });

  it('forgets a token FCM says is gone, and records the push failed', async () => {
    const mine = await phone();
    const token = `push-suite-${newId()}`;
    await register(mine, token);
    const { projectId, event } = await rejectedCheckOf(mine.userId);
    const phones = fakePhoneSender({ [token]: 'gone' });
    await handleNoticeEvent(event, eventContext(), fakePushSender(), phones);
    expect(phones.sent).toHaveLength(1);
    expect(await tokenOf(mine)).toBeNull();
    expect(await pushOf(projectId)).toBe('failed');
  });

  it('records the push as having none with FCM off, and sends nothing', async () => {
    const mine = await phone();
    await register(mine, `push-suite-${newId()}`);
    const { projectId, event } = await rejectedCheckOf(mine.userId);
    const batch = await executeCommand(workers, { entityIds: [E] }, notifyEvent, {
      event: 'projects.qc.rejected',
      entityId: E,
      eventId: event.id,
      inspectionId: event.aggregateId,
    });
    expect(batch.notices[0]?.push).toBe('send');
    // No FCM variables in the suite: the app's own phone sender is off.
    const counts = await deliverNoticeBatch(workers, batch, { requestId: newId() });
    expect(counts.pushed).toBe(0);
    expect(await pushOf(projectId)).toBe('none');
  });

  it('a phone message carries no name, number or place', () => {
    const message = phoneMessageOf({
      id: newId(),
      userId: newId(),
      type: 'material_dispatched',
      entityId: E,
      payload: {},
      subjectId: newId(),
      push: 'send',
      targets: [],
    });
    expect(Object.keys(message.data).sort()).toEqual(['noticeId', 'projectId', 'type', 'userId']);
    expect(message.title).toBe('Material on its way');
  });
});
