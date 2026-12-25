import {
  ErrorEnvelope,
  MeResponse,
  MobileCheckResponse,
  MobileRevokeResponse,
  MobileTokenResponse,
  newId,
  type MobileCheckRequest,
  type Principal,
} from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import { loadUserGrants } from '@shakti/db/grants';
import {
  asMigrator,
  closeDb,
  createTestExecutive,
  createTestPrincipal,
  createTestUser,
  principalFor,
  testTag,
  withoutIds,
  testPhoneAsRead,
} from '@shakti/db/testing';
import {
  createEmployee,
  createSignInGuard,
  deactivateEmployee,
  emptyMobileDevice,
  executeCommand,
  executeQuery,
  fieldAppProfile,
  listEntities,
  memoryKeyValue,
  memoryLogger,
  memoryMailer,
  reactivateUser,
  reinstateEmployee,
  resetTwoFactor,
  resolvePrincipalFromGrants,
  revokeMobileDevice,
  SIGN_IN_ACCOUNT_CAP,
  setFeatureFlag,
  setUserRoles,
  suspendUser,
  withdrawMobileDeviceEmpty,
} from '@shakti/domain';
import { sql } from 'drizzle-orm';
import { createHmac } from 'node:crypto';
import { inspect } from 'node:util';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createAuth, type Auth } from '../src/auth/create-auth';
import { mobileCaller } from '../src/auth/mobile-bearer';
import { authDeviceStore } from '../src/auth/mobile-devices';
import {
  meRoute,
  MOBILE_AUTH_CAPS,
  mobileCheckRoute,
  mobileRefreshRoute,
  mobileRevokeRoute,
  mobileSecondFactorRoute,
  mobileTokenRoute,
  SIGN_OUT_ROTATIONS,
  type MobileRouteDeps,
} from '../src/auth/mobile-routes';
import { nextRefreshToken, refreshTokenHash, refreshTokenLedTo } from '../src/auth/mobile-tokens';
import {
  finishEnrolment,
  invalidatePrincipal,
  requirePrincipal,
  resolveSessionPrincipal,
} from '../src/auth/session-principal';
import { TURNSTILE_HEADER } from '../src/auth/turnstile';
import { scrubEvent } from '../src/observability/sentry-scrub';
import type { Env } from '../src/realtime/keys';
import { runCloseLeftSignIns } from '../src/workers/hr/left-sign-ins';

// The field app's sign-in on real Postgres (auth_service and app_user), through the app's one
// Better Auth instance, with in-memory Redis and mail and stubbed Turnstile and breached-password
// services (docs/03-roadmap-appendix/phase4.md §6.4, §13: rotation, reuse, revocation, expiry,
// rate limits, no token in a log or a Sentry event, and row security under a mobile bearer equal
// to a session's). The key pair is made at test time; nothing leaves the machine.

const ISSUER = 'http://localhost:3000';
// Long enough for Better Auth, low-entropy so the secret scan does not mistake it for a key.
const TEST_AUTH_SECRET = 'test-only-secret-test-only-secret-test-only-secret';
const PASSWORD = 'monsoon pump 2026 river';
const APP = '1.0.0';

let clock = new Date();
const keyValue = memoryKeyValue(() => clock.getTime());
const mailer = memoryMailer();
const logger = memoryLogger();
const authLogger = memoryLogger();
const fetchStub = vi.fn((input: RequestInfo | URL): Promise<Response> => {
  const url = input instanceof Request ? input.url : input.toString();
  if (url.includes('turnstile')) {
    return Promise.resolve(
      Response.json({ success: true, hostname: 'localhost', action: 'sign-in' }),
    );
  }
  if (url.includes('pwnedpasswords')) return Promise.resolve(new Response('', { status: 200 }));
  return Promise.reject(new Error(`unexpected fetch ${url}`));
});

let auth: Auth;
let env: Env;
/** Every token the routes handed out, to look for in the logs, the audit trail and Sentry. */
const issued: string[] = [];

function deps(overrides: Partial<MobileRouteDeps> = {}): MobileRouteDeps {
  return {
    auth,
    keyValue,
    devices: authDeviceStore,
    grants: loadUserGrants,
    profile: (principal) =>
      executeQuery(principal, { entityIds: principal.entityIds }, fieldAppProfile, {
        name: 'fieldAppProfile',
      }),
    logger,
    env,
    now: () => clock,
    ...overrides,
  };
}

beforeAll(async () => {
  vi.stubGlobal('fetch', fetchStub);
  auth = createAuth(
    {
      keyValue,
      mailer,
      fetch: fetchStub,
      now: () => clock,
      turnstileSecretKey: 'secret',
      logger: authLogger,
    },
    { nextCookies: false, baseURL: ISSUER, secret: TEST_AUTH_SECRET },
  );
  const { exportJWK, generateKeyPair } = await import('jose');
  const { privateKey } = await generateKeyPair('ES256', { extractable: true });
  const jwk = await exportJWK(privateKey);
  const publicJwk = { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y };
  env = {
    BETTER_AUTH_URL: ISSUER,
    MOBILE_JWT_PRIVATE_KEY: JSON.stringify(jwk),
    MOBILE_JWT_PUBLIC_KEY: JSON.stringify(publicJwk),
  };
});
afterAll(async () => {
  await closeAuthDb();
  vi.unstubAllGlobals();
  await closeDb();
});

let address = 0;
/** A fresh address per test, so one test's caps never reach another's. */
const nextAddress = () =>
  `10.7.${String(Math.floor(address / 250))}.${String((address++ % 250) + 1)}`;

function cookieHeader(headers: Headers): string {
  return headers
    .getSetCookie()
    .map((c) => c.split(';')[0] ?? '')
    .join('; ');
}

async function person(entityRoles: Parameters<typeof createTestUser>[0]) {
  const user = await createTestUser(entityRoles, { status: 'invited' });
  await auth.api.requestPasswordReset({ body: { email: user.email, redirectTo: '/set-password' } });
  const token = /reset-password\/([^?\s]+)/.exec(mailer.sent.at(-1)?.text ?? '')?.[1];
  if (token === undefined) throw new Error('no set-password link in the mail');
  await auth.api.resetPassword({
    body: { newPassword: PASSWORD, token },
    headers: new Headers({ 'x-forwarded-for': '10.6.0.1' }),
  });
  return user;
}

/** RFC 6238 with the defaults Better Auth uses (SHA-1, 30 s, 6 digits). */
function totpCode(secretBase32: string, at: Date): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of secretBase32.toUpperCase().replaceAll('=', '')) {
    bits += alphabet.indexOf(ch).toString(2).padStart(5, '0');
  }
  const bytes = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => Number.parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at.getTime() / 1000 / 30)));
  const digest = createHmac('sha1', bytes).update(counter).digest();
  const offset = (digest[digest.length - 1] ?? 0) & 0xf;
  const value = (digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return String(value).padStart(6, '0');
}

/**
 * Sets up an authenticator app for the person on the website; answers the secret for making
 * codes, the session as it stood before (`before`) and the headers the verification set
 * (`issued`), which `finishEnrolment()` takes.
 */
async function enrolAuthenticator(user: { email: string }) {
  const web = new Headers({ [TURNSTILE_HEADER]: 'ok', 'x-forwarded-for': nextAddress() });
  const first = await auth.api.signInEmail({
    body: { email: user.email, password: PASSWORD },
    headers: web,
    returnHeaders: true,
  });
  web.set('cookie', cookieHeader(first.headers));
  const before = await resolveSessionPrincipal(web, undefined, {
    auth,
    keyValue,
    now: () => clock,
  });
  const enrol = await auth.api.enableTwoFactor({
    body: { password: PASSWORD, method: 'totp' },
    headers: web,
  });
  if (enrol.method !== 'totp') throw new Error('expected a totp enrolment');
  const secret = new URL(enrol.totpURI).searchParams.get('secret') ?? '';
  const backupCodes = enrol.backupCodes;
  const intoStep = Date.now() % 30_000;
  if (intoStep > 27_000) await new Promise((done) => setTimeout(done, 30_100 - intoStep));
  const verified = await auth.api.verifyTOTP({
    body: { code: totpCode(secret, new Date(Date.now() - 30_000)) },
    headers: web,
    returnHeaders: true,
  });
  return { secret, backupCodes, before, issued: verified.headers };
}

/** An Executive with an authenticator app; answers the secret for making codes. */
async function enrolledExecutive() {
  const user = await person([{ entityId: 1, roleKey: 'executive' }]);
  const { secret, backupCodes } = await enrolAuthenticator(user);
  return { user, secret, backupCodes };
}

function post(path: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`${ISSUER}/api/v1${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-app-version': APP,
      'x-forwarded-for': nextAddress(),
      'user-agent': 'ShaktiField/1.0.0 (Android 14)',
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

function device(deviceId = newId()) {
  return { deviceId, platform: 'android', model: 'Galaxy M14', osVersion: '14', appVersion: APP };
}

async function signIn(
  email: string,
  extra: Record<string, unknown> = {},
  headers: Record<string, string> = {},
): Promise<Response> {
  return mobileTokenRoute(
    post('/auth/mobile/token', { email, password: PASSWORD, device: device(), ...extra }, headers),
    deps(),
  );
}

async function pair(response: Response): Promise<MobileTokenResponse> {
  expect(response.status).toBe(200);
  const body = MobileTokenResponse.parse(await response.json());
  issued.push(body.accessToken, body.refreshToken);
  return body;
}

async function reasonOf(
  response: Response,
): Promise<{ status: number; code: string; reason: unknown }> {
  const body = ErrorEnvelope.parse(await response.json());
  return { status: response.status, code: body.error.code, reason: body.error.details?.reason };
}

const refresh = (refreshToken: string, deviceId: string, headers: Record<string, string> = {}) =>
  mobileRefreshRoute(
    post('/auth/mobile/refresh', { refreshToken, deviceId, appVersion: APP }, headers),
    deps(),
  );

/** Every code a phone sent in this file, to look for in the logs and the audit trail. */
const codesSent: string[] = [];

/** SR1-M1: the code (or a backup code) given again with the phone's refresh token. */
const secondFactor = (
  refreshToken: string,
  deviceId: string,
  code: { totpCode: string } | { backupCode: string },
  headers: Record<string, string> = {},
) => {
  codesSent.push('totpCode' in code ? code.totpCode : code.backupCode);
  return mobileSecondFactorRoute(
    post(
      '/auth/mobile/second-factor',
      { refreshToken, deviceId, appVersion: APP, ...code },
      headers,
    ),
    deps(),
  );
};

/** Sign out on a phone with no access token to send: its refresh token, and no bearer. */
const signOutByToken = (
  refreshToken: string,
  deviceId: string,
  headers: Record<string, string> = {},
  at: Partial<MobileRouteDeps> = {},
) =>
  mobileRevokeRoute(
    post('/auth/mobile/revoke', { refreshToken, deviceId, appVersion: APP }, headers),
    deps(at),
  );

const bearer = (accessToken: string, headers: Record<string, string> = {}) => ({
  authorization: `Bearer ${accessToken}`,
  ...headers,
});

const me = (accessToken: string, headers: Record<string, string> = {}) =>
  meRoute(
    new Request(`${ISSUER}/api/v1/me`, {
      headers: {
        'x-app-version': APP,
        'x-forwarded-for': nextAddress(),
        ...bearer(accessToken, headers),
      },
    }),
    deps(),
  );

/** Signs a field engineer in on a new phone; answers the person, the phone and the pair. */
async function engineerOnPhone(
  entityRoles: Parameters<typeof createTestUser>[0] = [{ entityId: 1, roleKey: 'field_engineer' }],
) {
  const user = await person(entityRoles);
  const phone = device();
  const tokens = await pair(
    await mobileTokenRoute(
      post('/auth/mobile/token', { email: user.email, password: PASSWORD, device: phone }),
      deps(),
    ),
  );
  return { user, phone, tokens };
}

async function phoneRow(userId: string, deviceId: string) {
  const [row] = await asMigrator(
    (m) => m<
      { id: string; hash: string; revoked_at: Date | null; revoked_reason: string | null }[]
    >`
      select id, refresh_token_hash as hash, revoked_at, revoked_reason
        from mobile_devices where user_id = ${userId} and device_id = ${deviceId}`,
  );
  return row;
}

/** An Executive with an authenticator app, signed in on a new phone with a code. */
/** Days in India from today. */
const day = (offset: number) =>
  new Date(Date.now() + 330 * 60_000 + offset * 86_400_000).toISOString().slice(0, 10);

/** Puts a person on a company's staff list, with their last day. */
async function onStaff(hr: Principal, userId: string, entityId: number, leftOn: string) {
  const { id } = await executeCommand(hr, {}, createEmployee, {
    entityId,
    userId,
    name: `Night ${testTag(8)}`,
    joinedOn: '2024-04-01',
  });
  await executeCommand(hr, {}, deactivateEmployee, { id, leftOn });
  return id;
}

/** The night's run, again while somebody else on this database waits for a turn. */
async function night() {
  const forget = (userId: string) => invalidatePrincipal(keyValue, userId);
  while ((await runCloseLeftSignIns({ forget })) > 0);
}

async function executiveOnPhone() {
  const { user, secret, backupCodes } = await enrolledExecutive();
  const phone = device();
  const code = totpCode(secret, new Date());
  codesSent.push(code);
  const tokens = await pair(
    await mobileTokenRoute(
      post('/auth/mobile/token', {
        email: user.email,
        password: PASSWORD,
        totpCode: code,
        device: phone,
      }),
      deps(),
    ),
  );
  return { user, secret, backupCodes, phone, tokens, signInCode: code };
}

/** Dates the phone's last code back to `at` (null: never, as a phone signed in before SR1-M1). */
async function codeDue(userId: string, deviceId: string, at: Date | null = null) {
  await asMigrator(
    (m) => m`update mobile_devices set second_factor_at = ${at}
              where user_id = ${userId} and device_id = ${deviceId}`,
  );
}

async function secondFactorAt(userId: string, deviceId: string): Promise<Date | null> {
  const [row] = await asMigrator(
    (m) => m<{ at: Date | null }[]>`select second_factor_at as at from mobile_devices
              where user_id = ${userId} and device_id = ${deviceId}`,
  );
  return row?.at ?? null;
}

/**
 * The audit rows of the code checks, Better Auth's own and the phone's route, after the first
 * `from` (those of the enrolment and the sign-in, which `codeRowsSoFar` counts).
 */
async function codeRows(userId: string, from = 0) {
  const rows = await asMigrator(
    (m) => m<
      { command: string; outcome: string; error_code: string | null; input_json: unknown }[]
    >`
      select command, outcome, error_code, input_json from audit_logs
       where actor_principal_id = ${userId}
         and command in ('auth.two_factor.verify', 'auth.mobile.second_factor')
       order by created_at, id`,
  );
  return rows.slice(from);
}

const codeRowsSoFar = async (userId: string) => (await codeRows(userId)).length;

describe('a body that does not say it is JSON (SR1-L9)', () => {
  /** The 415 answer, and that it is an attachment like every API answer. */
  async function notJson(response: Response) {
    expect(response.headers.get('content-disposition')).toBe('attachment');
    return reasonOf(response);
  }
  const NOT_JSON = { status: 415, code: 'validation_failed', reason: 'content_type_not_json' };

  it('POST /auth/mobile/token answers 415 and signs nobody in', async () => {
    const user = await person([{ entityId: 1, roleKey: 'field_engineer' }]);
    const body = { email: user.email, password: PASSWORD, device: device() };
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'application/jsonx']) {
      expect(
        await notJson(
          await mobileTokenRoute(
            post('/auth/mobile/token', body, { 'content-type': type }),
            deps(),
          ),
        ),
      ).toEqual(NOT_JSON);
    }
    const bare = post('/auth/mobile/token', body);
    bare.headers.delete('content-type');
    expect(await notJson(await mobileTokenRoute(bare, deps()))).toEqual(NOT_JSON);
    // The type with its parameters, in any case, is JSON.
    const typed = post('/auth/mobile/token', body, {
      'content-type': 'Application/JSON; charset=utf-8',
    });
    const signedIn = await mobileTokenRoute(typed, deps());
    expect(signedIn.headers.get('content-disposition')).toBe('attachment');
    await pair(signedIn);
  });

  it('POST /auth/mobile/refresh answers 415 and rotates nothing', async () => {
    const { phone, tokens } = await engineerOnPhone();
    expect(
      await notJson(
        await refresh(tokens.refreshToken, phone.deviceId, { 'content-type': 'text/plain' }),
      ),
    ).toEqual(NOT_JSON);
    await pair(await refresh(tokens.refreshToken, phone.deviceId));
  });

  it('POST /auth/mobile/second-factor answers 415, checking no code and rotating nothing', async () => {
    const { user, phone, tokens, secret } = await executiveOnPhone();
    await codeDue(user.id, phone.deviceId);
    const before = await codeRowsSoFar(user.id);
    expect(
      await notJson(
        await secondFactor(
          tokens.refreshToken,
          phone.deviceId,
          { totpCode: totpCode(secret, new Date(Date.now() + 30_000)) },
          { 'content-type': 'text/plain' },
        ),
      ),
    ).toEqual(NOT_JSON);
    expect(await phoneRow(user.id, phone.deviceId)).toMatchObject({
      hash: refreshTokenHash(tokens.refreshToken),
    });
    expect(await codeRows(user.id, before)).toEqual([]);
  });

  it('POST /auth/mobile/revoke answers 415 and leaves the phone signed in', async () => {
    const { tokens } = await engineerOnPhone();
    const refused = await mobileRevokeRoute(
      post('/auth/mobile/revoke', {}, bearer(tokens.accessToken, { 'content-type': 'text/plain' })),
      deps(),
    );
    expect(await notJson(refused)).toEqual(NOT_JSON);
    expect((await me(tokens.accessToken)).status).toBe(200);
  });

  it('POST /auth/mobile/revoke with the refresh token answers 415 and leaves the phone signed in', async () => {
    const { phone, tokens } = await engineerOnPhone();
    const refused = await signOutByToken(tokens.refreshToken, phone.deviceId, {
      'content-type': 'text/plain',
    });
    expect(await notJson(refused)).toEqual(NOT_JSON);
    expect((await me(tokens.accessToken)).status).toBe(200);
  });
});

describe('POST /auth/mobile/token', () => {
  it('signs a field engineer in with the phone bound to the pair, and keeps only the hash', async () => {
    const { user, phone, tokens } = await engineerOnPhone();
    expect(tokens).toMatchObject({ tokenType: 'Bearer', userId: user.id });
    const accessLife = Date.parse(tokens.accessTokenExpiresAt) - clock.getTime();
    expect(accessLife).toBeLessThanOrEqual(15 * 60 * 1000);
    expect(accessLife).toBeGreaterThan(14 * 60 * 1000);
    const row = await phoneRow(user.id, phone.deviceId);
    expect(row?.hash).toBe(refreshTokenHash(tokens.refreshToken));
    expect(row?.hash).not.toContain(tokens.refreshToken);
    // Better Auth's website session made on the way is gone: the phone holds no cookie.
    const [sessions] = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from sessions where user_id = ${user.id}`,
    );
    expect(sessions?.n).toBe(0);
    const [event] = await asMigrator(
      (m) => m<{ input_json: Record<string, unknown> }[]>`
        select input_json from audit_logs
         where actor_principal_id = ${user.id} and command = 'auth.mobile.sign_in'`,
    );
    expect(event?.input_json).toEqual({ appVersion: APP });
  });

  it('refuses a wrong password, and the same as for an address with no account', async () => {
    const user = await person([{ entityId: 1, roleKey: 'field_engineer' }]);
    expect(await reasonOf(await signIn(user.email, { password: 'wrong password here' }))).toEqual({
      status: 401,
      code: 'unauthorized',
      reason: 'invalid_credentials',
    });
    expect(await reasonOf(await signIn(`nobody-${testTag(8)}@shakti.test`))).toMatchObject({
      reason: 'invalid_credentials',
    });
  });

  it('asks an Executive for the authenticator code, refuses a wrong one, and takes the right one', async () => {
    const { user, secret } = await enrolledExecutive();
    expect(await reasonOf(await signIn(user.email))).toMatchObject({
      status: 401,
      reason: 'totp_required',
    });
    expect(await reasonOf(await signIn(user.email, { totpCode: '000000' }))).toMatchObject({
      status: 401,
      reason: 'totp_invalid',
    });
    const tokens = await pair(await signIn(user.email, { totpCode: totpCode(secret, new Date()) }));
    expect(tokens.userId).toBe(user.id);
  });

  it('refuses a role that needs an authenticator app not set up yet', async () => {
    const user = await person([{ entityId: 1, roleKey: 'general_manager' }]);
    expect(await reasonOf(await signIn(user.email))).toEqual({
      status: 403,
      code: 'forbidden',
      reason: 'totp_setup_required',
    });
  });

  it('refuses an app below the minimum version, in the header or the body, before anything else', async () => {
    const user = await person([{ entityId: 1, roleKey: 'field_engineer' }]);
    for (const headers of [{ 'x-app-version': '0.9.9' }, { 'x-app-version': 'old' }]) {
      expect(await reasonOf(await signIn(user.email, {}, headers))).toEqual({
        status: 403,
        code: 'forbidden',
        reason: 'app_update_required',
      });
    }
    const old = { ...device(), appVersion: '0.9.0' };
    expect(await reasonOf(await signIn(user.email, { device: old }))).toMatchObject({
      reason: 'app_update_required',
    });
    const raised = deps({ env: { ...env, FIELD_MIN_APP_VERSION: '1.1.0' } });
    const refused = await mobileTokenRoute(
      post('/auth/mobile/token', { email: user.email, password: PASSWORD, device: device() }),
      raised,
    );
    expect(await reasonOf(refused)).toMatchObject({ reason: 'app_update_required' });
  });

  it('caps sign-ins per account and per address', async () => {
    const user = await person([{ entityId: 1, roleKey: 'field_engineer' }]);
    let last: Response | undefined;
    for (let i = 0; i <= MOBILE_AUTH_CAPS.tokenPerAccount.max; i += 1) {
      last = await signIn(user.email, { password: 'wrong password here' });
    }
    expect(last?.status).toBe(429);
    expect(last?.headers.get('retry-after')).toBe(String(MOBILE_AUTH_CAPS.tokenPerAccount.window));

    const shared = { 'x-forwarded-for': '10.8.8.8' };
    let fromHub: Response | undefined;
    for (let i = 0; i <= MOBILE_AUTH_CAPS.tokenPerAddress.max; i += 1) {
      fromHub = await signIn(`nobody-${String(i)}-${testTag(6)}@shakti.test`, {}, shared);
    }
    expect(fromHub?.status).toBe(429);
  });

  it('answers unavailable while the field app has no key pair here', async () => {
    const user = await person([{ entityId: 1, roleKey: 'field_engineer' }]);
    const response = await mobileTokenRoute(
      post('/auth/mobile/token', { email: user.email, password: PASSWORD, device: device() }),
      deps({ env: { BETTER_AUTH_URL: ISSUER } }),
    );
    expect(await reasonOf(response)).toMatchObject({
      status: 503,
      code: 'integration_unavailable',
    });
  });
});

describe('POST /auth/mobile/refresh', () => {
  it('rotates both tokens, and a rotated token presented again after 120 seconds ends the family', async () => {
    const { user, phone, tokens } = await engineerOnPhone();
    const second = await pair(await refresh(tokens.refreshToken, phone.deviceId));
    expect(second.refreshToken).not.toBe(tokens.refreshToken);
    expect(second.accessToken).not.toBe(tokens.accessToken);
    expect((await me(second.accessToken)).status).toBe(200);
    // the app goes on with the new pair
    const third = await pair(await refresh(second.refreshToken, phone.deviceId));

    // the first token, two rotations back, is reuse at once
    expect(await reasonOf(await refresh(tokens.refreshToken, phone.deviceId))).toEqual({
      status: 401,
      code: 'unauthorized',
      reason: 'refresh_reused',
    });
    expect(await phoneRow(user.id, phone.deviceId)).toMatchObject({
      revoked_reason: 'refresh_reused',
    });
    // Every token of the family is dead: the refresh token and the access token alike.
    expect(await reasonOf(await refresh(third.refreshToken, phone.deviceId))).toMatchObject({
      reason: 'device_revoked',
    });
    expect(await reasonOf(await me(third.accessToken))).toMatchObject({
      reason: 'device_revoked',
    });
    const [event] = await asMigrator(
      (m) => m<{ outcome: string }[]>`select outcome from audit_logs
         where actor_principal_id = ${user.id} and command = 'auth.mobile.refresh_reused'`,
    );
    expect(event?.outcome).toBe('denied');
  });

  it('answers a retry of a lost answer within 120 seconds with the same pair, and ends the family after', async () => {
    const { user, phone, tokens } = await engineerOnPhone();
    const start = clock;
    try {
      // The answer of this refresh never reaches the phone.
      const lost = await pair(await refresh(tokens.refreshToken, phone.deviceId));
      clock = new Date(start.getTime() + 90 * 1000);
      const retry = await pair(await refresh(tokens.refreshToken, phone.deviceId));
      expect(retry.refreshToken).toBe(lost.refreshToken);
      expect(retry.refreshTokenExpiresAt).toBe(lost.refreshTokenExpiresAt);
      expect((await me(retry.accessToken)).status).toBe(200);
      // the family goes on from the retried pair
      const next = await pair(await refresh(retry.refreshToken, phone.deviceId));

      // The same lost answer once more, 121 seconds after the rotation it belongs to: reuse.
      const again = await engineerOnPhone();
      clock = new Date(clock.getTime() + 1000);
      const rotated = await pair(await refresh(again.tokens.refreshToken, again.phone.deviceId));
      clock = new Date(clock.getTime() + 121 * 1000);
      expect(
        await reasonOf(await refresh(again.tokens.refreshToken, again.phone.deviceId)),
      ).toMatchObject({ reason: 'refresh_reused' });
      expect(
        await reasonOf(await refresh(rotated.refreshToken, again.phone.deviceId)),
      ).toMatchObject({
        reason: 'device_revoked',
      });
      expect((await me(next.accessToken)).status).toBe(200);
      expect(await phoneRow(user.id, phone.deviceId)).toMatchObject({ revoked_at: null });
    } finally {
      clock = start;
    }
  });

  it('gives two refreshes sent at once with the same token the same new refresh token, never two', async () => {
    const { phone, tokens } = await engineerOnPhone();
    const answers = await Promise.all([
      refresh(tokens.refreshToken, phone.deviceId),
      refresh(tokens.refreshToken, phone.deviceId),
    ]);
    expect(answers.map((a) => a.status)).toEqual([200, 200]);
    const [first, second] = await Promise.all(answers.map((a) => pair(a)));
    expect(first?.refreshToken).toBe(second?.refreshToken);
    // the family goes on from that one token
    const next = await pair(await refresh(first?.refreshToken ?? '', phone.deviceId));
    expect((await me(next.accessToken)).status).toBe(200);
  });

  it('refuses a live token sent with another installation’s id, and ends its family', async () => {
    const { user, phone, tokens } = await engineerOnPhone();
    expect(await reasonOf(await refresh(tokens.refreshToken, newId()))).toMatchObject({
      reason: 'refresh_reused',
    });
    expect(await phoneRow(user.id, phone.deviceId)).toMatchObject({
      revoked_reason: 'refresh_reused',
    });
  });

  it('refuses a refresh token past its 30 days, and an access token past its 15 minutes', async () => {
    const { phone, tokens } = await engineerOnPhone();
    const start = clock;
    try {
      clock = new Date(start.getTime() + 16 * 60 * 1000);
      expect(await reasonOf(await me(tokens.accessToken))).toEqual({
        status: 401,
        code: 'unauthorized',
        reason: undefined,
      });
      clock = new Date(start.getTime() + 30 * 24 * 60 * 60 * 1000 + 1000);
      expect(await reasonOf(await refresh(tokens.refreshToken, phone.deviceId))).toMatchObject({
        reason: 'refresh_expired',
      });
    } finally {
      clock = start;
    }
  });

  it('caps refreshes per phone', async () => {
    const { phone } = await engineerOnPhone();
    let last: Response | undefined;
    for (let i = 0; i <= MOBILE_AUTH_CAPS.refreshPerDevice.max; i += 1) {
      last = await refresh('A'.repeat(43), phone.deviceId);
    }
    expect(last?.status).toBe(429);
  });
});

describe('a phone signed out', () => {
  it('from the web is refused at its next call, access token and refresh alike', async () => {
    const { user, phone, tokens } = await engineerOnPhone();
    const row = await phoneRow(user.id, phone.deviceId);
    const exec = await createTestPrincipal('executive');
    await executeCommand(exec, { entityIds: exec.entityIds }, revokeMobileDevice, { id: row?.id });
    expect(await reasonOf(await me(tokens.accessToken))).toEqual({
      status: 401,
      code: 'unauthorized',
      reason: 'device_revoked',
    });
    expect(await reasonOf(await refresh(tokens.refreshToken, phone.deviceId))).toMatchObject({
      reason: 'device_revoked',
    });
  });

  it('by the app itself ends its tokens; a new sign-in on the phone starts a new family', async () => {
    const { user, phone, tokens } = await engineerOnPhone();
    const out = await mobileRevokeRoute(
      post('/auth/mobile/revoke', {}, bearer(tokens.accessToken)),
      deps(),
    );
    expect(MobileRevokeResponse.parse(await out.json())).toEqual({
      revoked: true,
      deviceId: phone.deviceId,
    });
    expect(await reasonOf(await me(tokens.accessToken))).toMatchObject({
      reason: 'device_revoked',
    });
    // A moment later the person signs in on the same phone again.
    clock = new Date(clock.getTime() + 5000);
    const again = await pair(
      await mobileTokenRoute(
        post('/auth/mobile/token', { email: user.email, password: PASSWORD, device: phone }),
        deps(),
      ),
    );
    expect((await me(again.accessToken)).status).toBe(200);
    // The access token of the ended family stays refused on the phone signed in again.
    expect(await reasonOf(await me(tokens.accessToken))).toMatchObject({
      reason: 'device_revoked',
    });
  });

  it('by another person signing in on the same installation', async () => {
    const first = await engineerOnPhone();
    const other = await person([{ entityId: 1, roleKey: 'field_engineer' }]);
    await pair(
      await mobileTokenRoute(
        post('/auth/mobile/token', { email: other.email, password: PASSWORD, device: first.phone }),
        deps(),
      ),
    );
    expect(await reasonOf(await me(first.tokens.accessToken))).toMatchObject({
      reason: 'device_revoked',
    });
  });

  it('a person no longer active is refused at the next call, even with the phone still signed in', async () => {
    // `admin.user.suspend` signs the phones out too (below); a status changed any other way is
    // still refused by the principal's own check.
    const { user, tokens } = await engineerOnPhone();
    await asMigrator((m) => m`update users set status = 'suspended' where id = ${user.id}`);
    await invalidatePrincipal(keyValue, user.id);
    expect(await reasonOf(await me(tokens.accessToken))).toEqual({
      status: 403,
      code: 'forbidden',
      reason: 'account_suspended',
    });
  });
});

describe('a phone signed out by its own refresh token', () => {
  const REUSED = { status: 401, code: 'unauthorized', reason: 'refresh_reused' };
  const signOutRows = (userId: string) =>
    asMigrator(
      (m) => m<{ outcome: string; error_code: string | null; input_json: unknown }[]>`
        select outcome, error_code, input_json from audit_logs
         where actor_principal_id = ${userId} and command = 'auth.mobile.sign_out'
         order by created_at, id`,
    );
  /** The phone is as it was: signed in, with the same live token. */
  async function stillSignedIn(at: Awaited<ReturnType<typeof engineerOnPhone>>, live?: string) {
    expect(await phoneRow(at.user.id, at.phone.deviceId)).toMatchObject({
      revoked_at: null,
      hash: refreshTokenHash(live ?? at.tokens.refreshToken),
    });
  }

  /** Waits until a statement waits for a lock the connection holds. */
  async function blockedBy(holder: number) {
    await asMigrator((m) =>
      expect
        .poll(
          async () => {
            const [waiting] = await m<{ n: number }[]>`
              select count(*)::int as n from pg_stat_activity
               where wait_event_type = 'Lock' and ${holder} = any (pg_blocking_pids(pid))`;
            return waiting?.n;
          },
          { timeout: 10_000 },
        )
        .toBe(1),
    );
  }

  it('from the code screen, with no code, ending that phone alone', async () => {
    const { user, phone, tokens, secret } = await executiveOnPhone();
    // The same Executive on a second phone, which stays signed in.
    const code = totpCode(secret, new Date(Date.now() + 30_000));
    codesSent.push(code);
    const second = device();
    await pair(
      await mobileTokenRoute(
        post('/auth/mobile/token', {
          email: user.email,
          password: PASSWORD,
          totpCode: code,
          device: second,
        }),
        deps(),
      ),
    );
    await codeDue(user.id, phone.deviceId);
    const checks = await codeRowsSoFar(user.id);
    expect(await reasonOf(await refresh(tokens.refreshToken, phone.deviceId))).toMatchObject({
      reason: 'second_factor_due',
    });
    const out = await signOutByToken(tokens.refreshToken, phone.deviceId);
    expect(out.status).toBe(200);
    expect(out.headers.get('cache-control')).toBe('no-store');
    expect(MobileRevokeResponse.parse(await out.json())).toEqual({
      revoked: true,
      deviceId: phone.deviceId,
    });
    expect(await phoneRow(user.id, phone.deviceId)).toMatchObject({ revoked_reason: 'signed_out' });
    expect(await phoneRow(user.id, second.deviceId)).toMatchObject({ revoked_at: null });
    expect(await codeRows(user.id, checks)).toEqual([]);
    expect(await signOutRows(user.id)).toEqual([
      { outcome: 'ok', error_code: null, input_json: {} },
    ]);
    // Nothing of that sign-in works again, and signing out twice changes nothing.
    const ended = { status: 401, code: 'unauthorized', reason: 'device_revoked' };
    expect(await reasonOf(await me(tokens.accessToken))).toEqual(ended);
    expect(await reasonOf(await refresh(tokens.refreshToken, phone.deviceId))).toEqual(ended);
    expect(await reasonOf(await signOutByToken(tokens.refreshToken, phone.deviceId))).toEqual(
      ended,
    );
    expect(await signOutRows(user.id)).toHaveLength(1);
  });

  it('gives a token that is not the phone’s own the refresh’s answer, and ends nothing', async () => {
    const mine = await engineerOnPhone();
    const other = await engineerOnPhone();
    // Another phone's live token under this phone's id, and this phone's under the other's.
    expect(
      await reasonOf(await signOutByToken(other.tokens.refreshToken, mine.phone.deviceId)),
    ).toEqual(REUSED);
    expect(
      await reasonOf(await signOutByToken(mine.tokens.refreshToken, other.phone.deviceId)),
    ).toEqual(REUSED);
    // This phone's token under an id nobody has, and a token nobody was given.
    expect(await reasonOf(await signOutByToken(mine.tokens.refreshToken, newId()))).toEqual(REUSED);
    expect(await reasonOf(await signOutByToken('A'.repeat(43), mine.phone.deviceId))).toEqual(
      REUSED,
    );
    expect(await reasonOf(await signOutByToken('A'.repeat(43), newId()))).toEqual({
      status: 401,
      code: 'unauthorized',
      reason: 'refresh_expired',
    });
    await stillSignedIn(mine);
    await stillSignedIn(other);
    expect((await signOutRows(mine.user.id)).map((r) => [r.outcome, r.error_code])).toEqual([
      ['denied', 'refresh_reused'],
      ['denied', 'refresh_reused'],
      ['denied', 'refresh_reused'],
    ]);

    // The live token past its 30 days: the phone's sign-in has ended by itself.
    const start = clock;
    try {
      clock = new Date(start.getTime() + 31 * 24 * 60 * 60 * 1000);
      expect(
        await reasonOf(await signOutByToken(mine.tokens.refreshToken, mine.phone.deviceId)),
      ).toMatchObject({ status: 401, reason: 'refresh_expired' });
      await stillSignedIn(mine);
    } finally {
      clock = start;
    }
  });

  it('with its own token replaced long ago ends the phone, and whoever holds the live one', async () => {
    const at = await engineerOnPhone();
    const other = await engineerOnPhone();
    const start = clock;
    try {
      // A copy of the phone's token is used at minute 3 and goes on; the phone never hears of it.
      clock = new Date(start.getTime() + 180_000);
      let copy = await pair(await refresh(at.tokens.refreshToken, at.phone.deviceId));
      copy = await pair(await refresh(copy.refreshToken, at.phone.deviceId));
      // The same old token under another phone's id reaches neither phone.
      clock = new Date(start.getTime() + 480_000);
      expect(
        await reasonOf(await signOutByToken(at.tokens.refreshToken, other.phone.deviceId)),
      ).toEqual(REUSED);
      await stillSignedIn(at, copy.refreshToken);
      await stillSignedIn(other);
      // The person signs out at minute 8.
      expect(
        await reasonOf(await signOutByToken(at.tokens.refreshToken, at.phone.deviceId)),
      ).toEqual(REUSED);
      expect(await phoneRow(at.user.id, at.phone.deviceId)).toMatchObject({
        revoked_reason: 'refresh_reused',
      });
      const ended = { status: 401, code: 'unauthorized', reason: 'device_revoked' };
      expect(await reasonOf(await me(copy.accessToken))).toEqual(ended);
      expect(await reasonOf(await refresh(copy.refreshToken, at.phone.deviceId))).toEqual(ended);
      await stillSignedIn(other);
      // Recorded as the refresh records it: signed out for safety.
      const [recorded] = await asMigrator(
        (m) => m<{ n: number }[]>`select count(*)::int as n from audit_logs
          where actor_principal_id = ${at.user.id} and command = 'auth.mobile.refresh_reused'`,
      );
      expect(recorded?.n).toBe(1);
      expect(await signOutRows(at.user.id)).toEqual([]);
    } finally {
      clock = start;
    }
  });

  it('with a token of the sign-in before leaves the same person’s new sign-in alone', async () => {
    const at = await engineerOnPhone();
    const old = await pair(await refresh(at.tokens.refreshToken, at.phone.deviceId));
    const again = await pair(
      await mobileTokenRoute(
        post('/auth/mobile/token', {
          email: at.user.email,
          password: PASSWORD,
          device: at.phone,
        }),
        deps(),
      ),
    );
    for (const token of [at.tokens.refreshToken, old.refreshToken]) {
      expect(await reasonOf(await signOutByToken(token, at.phone.deviceId))).toEqual(REUSED);
    }
    await stillSignedIn(at, again.refreshToken);
  });

  it('follows a replaced token as far as one phone can refresh in 30 days, and no further', () => {
    const keys = { refreshKey: Buffer.alloc(32, 7) };
    const sent = 'A'.repeat(43);
    let live = sent;
    for (let i = 0; i < SIGN_OUT_ROTATIONS; i += 1) live = nextRefreshToken(live, keys);
    const led = (hash: string) => refreshTokenLedTo(sent, hash, keys, SIGN_OUT_ROTATIONS);
    expect(led(refreshTokenHash(live))).toBe(true);
    expect(led(refreshTokenHash(nextRefreshToken(live, keys)))).toBe(false);
    // The token itself is no rotation, and another key leads elsewhere.
    expect(led(refreshTokenHash(sent))).toBe(false);
    const elsewhere = { refreshKey: Buffer.alloc(32, 8) };
    expect(
      refreshTokenLedTo(sent, refreshTokenHash(nextRefreshToken(sent, keys)), elsewhere, 9),
    ).toBe(false);
  });

  it('waits for the same person’s new sign-in under way, and leaves it standing', async () => {
    const at = await engineerOnPhone();
    const next = refreshTokenHash(`the new sign-in of ${at.phone.deviceId}`);
    // The new sign-in has written the row and not committed when the late sign-out arrives.
    const out = await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`update mobile_devices set refresh_token_hash = ${next}, signed_in_at = now()
                  where user_id = ${at.user.id} and device_id = ${at.phone.deviceId}`;
        const [held] = await tx<{ pid: number }[]>`select pg_backend_pid() as pid`;
        const sent = signOutByToken(at.tokens.refreshToken, at.phone.deviceId);
        await blockedBy(held?.pid ?? 0);
        return { sent };
      }),
    );
    expect(await reasonOf(await out.sent)).toEqual(REUSED);
    expect(await phoneRow(at.user.id, at.phone.deviceId)).toMatchObject({
      revoked_at: null,
      hash: next,
    });
  });

  it('never blocks two phones that send each other’s tokens at once', async () => {
    for (let i = 0; i < 15; i += 1) {
      const [a, b] = [await engineerOnPhone(), await engineerOnPhone()];
      const answers = await Promise.all([
        signOutByToken(a.tokens.refreshToken, b.phone.deviceId),
        signOutByToken(b.tokens.refreshToken, a.phone.deviceId),
      ]);
      for (const answer of answers) expect(await reasonOf(answer)).toEqual(REUSED);
      await stillSignedIn(a);
      await stillSignedIn(b);
    }
  });

  it('leaves the next person on a shared phone signed in', async () => {
    const first = await engineerOnPhone();
    const next = await person([{ entityId: 1, roleKey: 'field_engineer' }]);
    const theirs = await pair(
      await mobileTokenRoute(
        post('/auth/mobile/token', { email: next.email, password: PASSWORD, device: first.phone }),
        deps(),
      ),
    );
    expect(
      await reasonOf(await signOutByToken(first.tokens.refreshToken, first.phone.deviceId)),
    ).toMatchObject({ reason: 'device_revoked' });
    await stillSignedIn({ user: next, phone: first.phone, tokens: theirs });
  });

  it('takes the token a rotation replaced while its answer was lost, as the refresh does', async () => {
    const { user, phone, tokens } = await engineerOnPhone();
    const start = clock;
    try {
      // The phone never heard this answer, so it holds the replaced token.
      const lost = await pair(await refresh(tokens.refreshToken, phone.deviceId));
      clock = new Date(start.getTime() + 100_000);
      expect((await signOutByToken(tokens.refreshToken, phone.deviceId)).status).toBe(200);
      expect(await phoneRow(user.id, phone.deviceId)).toMatchObject({
        revoked_reason: 'signed_out',
      });
      expect(await reasonOf(await refresh(lost.refreshToken, phone.deviceId))).toMatchObject({
        reason: 'device_revoked',
      });
    } finally {
      clock = start;
    }
  });

  it('ends the phone whichever comes first, a refresh or the sign-out sent with it', async () => {
    for (let i = 0; i < 5; i += 1) {
      const { user, phone, tokens } = await engineerOnPhone();
      const [out, refreshed] = await Promise.all([
        signOutByToken(tokens.refreshToken, phone.deviceId),
        refresh(tokens.refreshToken, phone.deviceId),
      ]);
      expect(out.status).toBe(200);
      expect(await phoneRow(user.id, phone.deviceId)).toMatchObject({
        revoked_reason: 'signed_out',
      });
      const held =
        refreshed.status === 200 ? (await pair(refreshed)).refreshToken : tokens.refreshToken;
      expect(await reasonOf(await refresh(held, phone.deviceId))).toMatchObject({
        reason: 'device_revoked',
      });
    }
  });

  it('lets a person who may no longer act sign their phone out', async () => {
    const { user, phone, tokens } = await engineerOnPhone();
    await asMigrator((m) => m`update users set status = 'suspended' where id = ${user.id}`);
    await invalidatePrincipal(keyValue, user.id);
    expect((await signOutByToken(tokens.refreshToken, phone.deviceId)).status).toBe(200);
    expect(await phoneRow(user.id, phone.deviceId)).toMatchObject({ revoked_reason: 'signed_out' });
  });

  it('refuses an old app, a call naming nobody, both ways at once and a body of another shape', async () => {
    const at = await engineerOnPhone();
    const { phone, tokens } = at;
    const body = { refreshToken: tokens.refreshToken, deviceId: phone.deviceId, appVersion: APP };
    const send = (sent: unknown, headers: Record<string, string> = {}) =>
      mobileRevokeRoute(post('/auth/mobile/revoke', sent, headers), deps());
    const tooOld = { status: 403, code: 'forbidden', reason: 'app_update_required' };
    expect(await reasonOf(await send(body, { 'x-app-version': '0.9.0' }))).toEqual(tooOld);
    expect(await reasonOf(await send({ ...body, appVersion: '0.9.0' }))).toEqual(tooOld);
    expect(await reasonOf(await send({}))).toEqual({
      status: 401,
      code: 'unauthorized',
      reason: undefined,
    });
    for (const [sent, headers] of [
      [body, bearer(tokens.accessToken)],
      [{ ...body, userId: at.user.id }, {}],
      [{ refreshToken: tokens.refreshToken }, {}],
      [{ ...body, refreshToken: 'short' }, {}],
    ] as const) {
      expect(await reasonOf(await send(sent, headers))).toMatchObject({
        status: 400,
        code: 'validation_failed',
      });
    }
    await stillSignedIn(at);
  });

  it('is capped per phone, and answers unavailable with no key pair here', async () => {
    const { phone, tokens } = await engineerOnPhone();
    expect(
      await reasonOf(await signOutByToken(tokens.refreshToken, phone.deviceId, {}, { env: {} })),
    ).toMatchObject({ code: 'integration_unavailable' });
    let last: Response | undefined;
    for (let i = 0; i < MOBILE_AUTH_CAPS.revokePerDevice.max; i += 1) {
      last = await signOutByToken('A'.repeat(43), phone.deviceId);
    }
    expect(last?.status).toBe(429);
    expect(last?.headers.get('retry-after')).not.toBeNull();
  });

  it('counts one phone once however its id is spelled, here, at the refresh and at the code', async () => {
    const id = newId();
    const spelled = (n: number) =>
      id.replace(/[a-f]/g, (c, i: number) => (((n >> (i % 5)) & 1) === 1 ? c.toUpperCase() : c));
    const token = 'A'.repeat(43);
    for (const [send, cap] of [
      [(as: string) => signOutByToken(token, as), MOBILE_AUTH_CAPS.revokePerDevice],
      [(as: string) => refresh(token, as), MOBILE_AUTH_CAPS.refreshPerDevice],
      [
        (as: string) => secondFactor(token, as, { totpCode: '123456' }),
        MOBILE_AUTH_CAPS.secondFactorPerDevice,
      ],
    ] as const) {
      const statuses: number[] = [];
      for (let n = 0; n <= cap.max; n += 1) statuses.push((await send(spelled(n))).status);
      expect(statuses).toEqual([...Array<number>(cap.max).fill(401), 429]);
    }
  });

  it('is capped per address, whichever phones it names', async () => {
    const from = { 'x-forwarded-for': nextAddress() };
    const statuses: number[] = [];
    for (let i = 0; i <= MOBILE_AUTH_CAPS.revokePerAddress.max; i += 1) {
      statuses.push((await signOutByToken('A'.repeat(43), newId(), from)).status);
    }
    expect(statuses).toEqual([
      ...Array<number>(MOBILE_AUTH_CAPS.revokePerAddress.max).fill(401),
      429,
    ]);
    // Another address still gets through.
    expect((await signOutByToken('A'.repeat(43), newId())).status).toBe(401);
  });
});

describe('a person’s phones are signed out with their website sessions', () => {
  const NEW_PASSWORD = 'harvest canal 2027 tractor';

  /** The phone's row ended with the reason, and its next call refused. */
  async function expectSignedOut(
    signedIn: Awaited<ReturnType<typeof engineerOnPhone>>,
    reason: string,
  ) {
    const row = await phoneRow(signedIn.user.id, signedIn.phone.deviceId);
    expect(row).toMatchObject({ revoked_reason: reason });
    expect(row?.revoked_at).not.toBeNull();
    expect(await reasonOf(await me(signedIn.tokens.accessToken))).toMatchObject({
      status: 401,
      reason: 'device_revoked',
    });
    expect(
      await reasonOf(await refresh(signedIn.tokens.refreshToken, signedIn.phone.deviceId)),
    ).toMatchObject({ reason: 'device_revoked' });
  }

  /** An Executive who manages people but does not hold `field.device.revoke`. */
  const executiveWithoutPhoneRevoke = async () => {
    const exec = await createTestExecutive();
    return {
      ...exec,
      permissions: exec.permissions.filter((g) => g.key !== 'field.device.revoke'),
    };
  };

  it('when they change their password and end their other sessions', async () => {
    const signedIn = await engineerOnPhone();
    const web = new Headers({ [TURNSTILE_HEADER]: 'ok', 'x-forwarded-for': nextAddress() });
    const session = await auth.api.signInEmail({
      body: { email: signedIn.user.email, password: PASSWORD },
      headers: web,
      returnHeaders: true,
    });
    web.set('cookie', cookieHeader(session.headers));
    await auth.api.changePassword({
      body: { currentPassword: PASSWORD, newPassword: NEW_PASSWORD, revokeOtherSessions: true },
      headers: web,
    });
    await expectSignedOut(signedIn, 'password_changed');
  });

  it('when they reset a forgotten password', async () => {
    const signedIn = await engineerOnPhone();
    await auth.api.requestPasswordReset({
      body: { email: signedIn.user.email, redirectTo: '/set-password' },
    });
    const token = /reset-password\/([^?\s]+)/.exec(mailer.sent.at(-1)?.text ?? '')?.[1];
    if (token === undefined) throw new Error('no reset link in the mail');
    await auth.api.resetPassword({
      body: { newPassword: NEW_PASSWORD, token },
      headers: new Headers({ 'x-forwarded-for': nextAddress() }),
    });
    await expectSignedOut(signedIn, 'password_changed');
  });

  it('when they set up an authenticator app', async () => {
    const signedIn = await engineerOnPhone();
    const { before, issued } = await enrolAuthenticator(signedIn.user);
    await finishEnrolment(before, issued, keyValue);
    await expectSignedOut(signedIn, 'totp_enrolled');
  });

  it('when an Executive resets their authenticator app, without field.device.revoke', async () => {
    const { user, secret } = await enrolledExecutive();
    const phone = device();
    const tokens = await pair(
      await mobileTokenRoute(
        post('/auth/mobile/token', {
          email: user.email,
          password: PASSWORD,
          totpCode: totpCode(secret, new Date()),
          device: phone,
        }),
        deps(),
      ),
    );
    const exec = await executiveWithoutPhoneRevoke();
    const reset = await executeCommand(exec, { entityIds: exec.entityIds }, resetTwoFactor, {
      userId: user.id,
    });
    expect(reset.authenticatorRemoved).toBe(true);
    await expectSignedOut({ user, phone, tokens }, 'totp_reset');
  });

  it('when an Executive changes their roles', async () => {
    const signedIn = await engineerOnPhone();
    const exec = await executiveWithoutPhoneRevoke();
    await executeCommand(exec, { entityIds: exec.entityIds }, setUserRoles, {
      userId: signedIn.user.id,
      entityRoles: [{ entityId: 1, roleKey: 'store_manager' }],
    });
    await expectSignedOut(signedIn, 'role_changed');
  });

  it('when an Executive suspends them', async () => {
    const signedIn = await engineerOnPhone();
    const exec = await executiveWithoutPhoneRevoke();
    await executeCommand(exec, { entityIds: exec.entityIds }, suspendUser, {
      userId: signedIn.user.id,
    });
    await expectSignedOut(signedIn, 'suspended');
  });

  // docs/03-roadmap-appendix/phase5.md §6.4, with the setting as it stands.
  it('in the night after their last day and not before, until they are put back and let in', async () => {
    const admin = await createTestUser([
      { entityId: 1, roleKey: 'hr_admin' },
      { entityId: 3, roleKey: 'hr_admin' },
    ]);
    const hr = principalFor('hr_admin', [1, 3], { id: admin.id });
    const exec = await createTestExecutive();
    const onWeb = async (user: { email: string }) => {
      const web = new Headers({ [TURNSTILE_HEADER]: 'ok', 'x-forwarded-for': nextAddress() });
      const session = await auth.api.signInEmail({
        body: { email: user.email, password: PASSWORD },
        headers: web,
        returnHeaders: true,
      });
      web.set('cookie', cookieHeader(session.headers));
      return web;
    };
    /** Who the open browser belongs to now, by the next thing it asks. */
    const asksOnWeb = async (web: Headers) =>
      (await resolveSessionPrincipal(web, undefined, { auth, keyValue, now: () => clock }))
        ?.principal?.id;
    const both: Parameters<typeof engineerOnPhone>[0] = [
      { entityId: 1, roleKey: 'field_engineer' },
      { entityId: 3, roleKey: 'field_engineer' },
    ];
    const gone = await engineerOnPhone();
    const record = await onStaff(hr, gone.user.id, 1, day(-1));
    const today = await engineerOnPhone();
    await onStaff(hr, today.user.id, 1, day(0));
    const elsewhere = await engineerOnPhone(both);
    await onStaff(hr, elsewhere.user.id, 1, day(-1));
    const second = await onStaff(hr, elsewhere.user.id, 3, day(0));
    const executive = await person([{ entityId: 1, roleKey: 'executive' }]);
    await onStaff(hr, executive.id, 1, day(-1));
    const web = {
      gone: await onWeb(gone.user),
      today: await onWeb(today.user),
      elsewhere: await onWeb(elsewhere.user),
    };
    await onWeb(executive);
    expect(await asksOnWeb(web.gone)).toBe(gone.user.id);

    await night();
    // Out of the open browser, the phone and every new way in.
    expect(await asksOnWeb(web.gone)).toBeUndefined();
    await expectSignedOut(gone, 'suspended');
    await expect(onWeb(gone.user)).rejects.toThrow();
    expect((await signIn(gone.user.email)).status).toBe(401);
    // Still in: whose last day is today, there or at another company.
    for (const [who, open] of [
      [today, web.today],
      [elsewhere, web.elsewhere],
    ] as const) {
      expect(await asksOnWeb(open)).toBe(who.user.id);
      expect((await me(who.tokens.accessToken)).status).toBe(200);
      expect((await signIn(who.user.email)).status).toBe(200);
    }
    const executiveNow = await asMigrator(
      (m) => m`select u.status, count(*) filter (where s.revoked_at is null)::int as open
                 from users u join sessions s on s.user_id = u.id
                where u.id = ${executive.id} group by u.status`,
    );
    expect(executiveNow).toMatchObject([{ status: 'active' }]);
    expect(executiveNow[0]?.open).toBeGreaterThan(0);

    // The last of the two companies is over as well.
    await asMigrator((m) => m`update employees set left_on = ${day(-1)} where id = ${second}`);
    await night();
    expect(await asksOnWeb(web.elsewhere)).toBeUndefined();
    await expectSignedOut(elsewhere, 'suspended');
    expect(await asksOnWeb(web.today)).toBe(today.user.id);

    // Back on the staff list they wait for an Executive; then they sign in, and the next night
    // leaves them.
    await executeCommand(hr, {}, reinstateEmployee, {
      id: record,
      backFrom: day(0),
      reason: 'marked by mistake',
    });
    expect((await signIn(gone.user.email)).status).toBe(401);
    await executeCommand(exec, { entityIds: exec.entityIds }, reactivateUser, {
      userId: gone.user.id,
    });
    const back = await onWeb(gone.user);
    expect((await signIn(gone.user.email)).status).toBe(200);
    await night();
    expect(await asksOnWeb(back)).toBe(gone.user.id);
    expect(await asksOnWeb(web.gone)).toBeUndefined();
  });
});

describe('GET /me', () => {
  it('answers the person, their roles and grants, the flags and the versions', async () => {
    const { user, tokens } = await engineerOnPhone([
      { entityId: 1, roleKey: 'field_engineer' },
      { entityId: 3, roleKey: 'field_engineer' },
    ]);
    const exec = await createTestPrincipal('executive');
    const key = `field.test_${testTag(8)}`;
    await executeCommand(exec, { entityIds: exec.entityIds }, setFeatureFlag, {
      key,
      entityId: 3,
      enabled: true,
    });
    const response = await me(tokens.accessToken);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const body = MeResponse.parse(await response.json());
    expect(body.principal).toMatchObject({ id: user.id, kind: 'user', email: user.email });
    expect(body.roles.map((r) => [r.entityId, r.roleKey])).toEqual([
      [1, 'field_engineer'],
      [3, 'field_engineer'],
    ]);
    expect(body.roles.every((r) => /^[A-Z0-9]{2,10}$/.test(r.entityCode))).toBe(true);
    expect(body.featureFlags[key]).toBe(true);
    expect(body).toMatchObject({ minimumAppVersion: '1.0.0', latestAppVersion: '1.0.0' });
  });

  it('refuses a call with no bearer, a forged one, or an old app', async () => {
    const { tokens } = await engineerOnPhone();
    expect((await me('')).status).toBe(401);
    const [head, payload] = tokens.accessToken.split('.');
    expect((await me(`${head ?? ''}.${payload ?? ''}.${'A'.repeat(86)}`)).status).toBe(401);
    expect(
      await reasonOf(await me(tokens.accessToken, { 'x-app-version': '0.1.0' })),
    ).toMatchObject({
      reason: 'app_update_required',
    });
  });
});

describe('row security under a mobile bearer', () => {
  it('is the same as under a website session of the same person', async () => {
    const { user, tokens } = await engineerOnPhone([
      { entityId: 1, roleKey: 'field_engineer' },
      { entityId: 2, roleKey: 'store_manager' },
    ]);
    const found = await mobileCaller(
      new Request(`${ISSUER}/api/v1/me`, { headers: bearer(tokens.accessToken) }),
      { keyValue, devices: authDeviceStore, grants: loadUserGrants, env, now: () => clock },
    );
    if (found.kind !== 'ok') throw new Error('the bearer was refused');
    const web = new Headers({ [TURNSTILE_HEADER]: 'ok', 'x-forwarded-for': '10.6.0.3' });
    const signedIn = await auth.api.signInEmail({
      body: { email: user.email, password: PASSWORD },
      headers: web,
      returnHeaders: true,
    });
    web.set('cookie', cookieHeader(signedIn.headers));
    const session = requirePrincipal(
      await resolveSessionPrincipal(web, undefined, {
        auth,
        keyValue: memoryKeyValue(),
        now: () => clock,
      }),
    );
    if (session === undefined) throw new Error('the session resolved to no one');
    expect(found.caller.principal).toEqual(session);

    // The same rows under either: the companies, and the leads their policies let them see.
    const companies = (principal: Principal) =>
      executeQuery(principal, { entityIds: principal.entityIds }, listEntities, {
        name: 'listEntities',
      });
    const leads = (principal: Principal) =>
      executeQuery(
        principal,
        { entityIds: principal.entityIds },
        ({ tx }) => tx.execute(sql`select id from opportunities order by id`),
        { name: 'visibleLeads' },
      );
    expect(await companies(found.caller.principal)).toEqual(await companies(session));
    expect(await leads(found.caller.principal)).toEqual(await leads(session));
  });
});

describe('people who share one installation', () => {
  /** The caller behind an access token, as every bearer route finds it. */
  async function callerOf(accessToken: string) {
    const found = await mobileCaller(
      new Request(`${ISSUER}/api/v1/me`, { headers: bearer(accessToken) }),
      { keyValue, devices: authDeviceStore, grants: loadUserGrants, env, now: () => clock },
    );
    if (found.kind !== 'ok') throw new Error('the bearer was refused');
    return found.caller;
  }

  const visibleLeads = (principal: Principal) =>
    executeQuery(
      principal,
      { entityIds: principal.entityIds },
      ({ tx }) => tx.execute(sql`select id from opportunities order by id`),
      { name: 'visibleLeads' },
    );

  /** The claims an access token carries, read without checking it (the routes check it). */
  interface Claims {
    sub: string;
    sid: string;
    bos_role: string;
    entity_ids: number[];
  }
  function claimsOf(accessToken: string): Claims {
    const payload = accessToken.split('.')[1] ?? '';
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Claims;
  }

  const signInOn = async (email: string, phone: ReturnType<typeof device>) =>
    pair(
      await mobileTokenRoute(
        post('/auth/mobile/token', { email, password: PASSWORD, device: phone }),
        deps(),
      ),
    );

  it('gives each person who signs in on it in turn their own principal and leads', async () => {
    const first = await engineerOnPhone([{ entityId: 1, roleKey: 'field_engineer' }]);
    const second = await person([{ entityId: 2, roleKey: 'store_manager' }]);
    // The first person's calls fill the cache; the second signs in on the same phone at once.
    expect((await me(first.tokens.accessToken)).status).toBe(200);
    const firstAsCaller = await callerOf(first.tokens.accessToken);
    const secondTokens = await signInOn(second.email, first.phone);
    expect(claimsOf(secondTokens.accessToken)).toMatchObject({
      sub: second.id,
      bos_role: 'store_manager',
      entity_ids: [2],
    });
    const secondMe = MeResponse.parse(await (await me(secondTokens.accessToken)).json());
    expect(secondMe.principal.id).toBe(second.id);
    expect(secondMe.roles.map((r) => [r.entityId, r.roleKey])).toEqual([[2, 'store_manager']]);
    const secondAsCaller = await callerOf(secondTokens.accessToken);
    expect(secondAsCaller.principal).toMatchObject({
      id: second.id,
      roleKey: 'store_manager',
      entityIds: [2],
    });

    // The first person signs in again on the same phone a moment later, with the second's entry
    // still cached, and is themselves again.
    clock = new Date(clock.getTime() + 5000);
    const firstAgain = await signInOn(first.user.email, first.phone);
    expect(claimsOf(firstAgain.accessToken)).toMatchObject({
      sub: first.user.id,
      bos_role: 'field_engineer',
      entity_ids: [1],
    });
    const firstAgainAsCaller = await callerOf(firstAgain.accessToken);
    expect(firstAgainAsCaller.principal).toEqual(firstAsCaller.principal);
    expect(await visibleLeads(firstAgainAsCaller.principal)).toEqual(
      await visibleLeads(firstAsCaller.principal),
    );
    const secondResolved = resolvePrincipalFromGrants(second.id, await loadUserGrants(second.id));
    if (secondResolved.kind !== 'principal') throw new Error('the second person did not resolve');
    expect(secondAsCaller.principal).toEqual(secondResolved.principal);
    expect(await visibleLeads(secondAsCaller.principal)).toEqual(
      await visibleLeads(secondResolved.principal),
    );
  });

  it('never gives a person who sends someone else’s installation id that person’s principal', async () => {
    const { user, phone, tokens } = await engineerOnPhone([
      { entityId: 1, roleKey: 'field_engineer' },
      { entityId: 3, roleKey: 'field_engineer' },
    ]);
    expect((await me(tokens.accessToken)).status).toBe(200);
    // Someone with an account of their own copies the installation id out of an access token.
    const intruder = await person([{ entityId: 2, roleKey: 'tele_caller_cc' }]);
    const { sid } = claimsOf(tokens.accessToken);
    expect(sid).toBe(phone.deviceId);
    const theirs = await signInOn(intruder.email, { ...device(), deviceId: sid });
    expect(claimsOf(theirs.accessToken)).toMatchObject({
      sub: intruder.id,
      bos_role: 'tele_caller_cc',
      entity_ids: [2],
    });
    const caller = await callerOf(theirs.accessToken);
    expect(caller.principal.id).toBe(intruder.id);
    expect(caller.principal.id).not.toBe(user.id);
    expect(caller.principal.entityIds).toEqual([2]);
    const body = MeResponse.parse(await (await me(theirs.accessToken)).json());
    expect(body.principal.id).toBe(intruder.id);
  });
});

describe('the authenticator code again on the phone, every 12 hours (SR1-M1)', () => {
  const HOUR = 3_600_000;

  it('asks at once on a phone signed in before the rule, and 12 hours after the last code, rotating nothing', async () => {
    const { user, phone, tokens, secret } = await executiveOnPhone();
    expect(await secondFactorAt(user.id, phone.deviceId)).toEqual(clock);
    const before = await codeRowsSoFar(user.id);

    // Signed in before this rule: no code recorded on the phone.
    await codeDue(user.id, phone.deviceId);
    const due = { status: 401, code: 'unauthorized', reason: 'second_factor_due' };
    expect(await reasonOf(await refresh(tokens.refreshToken, phone.deviceId))).toEqual(due);
    // The token is not spent: asked again, the same answer, never reuse; the access token goes on.
    expect(await reasonOf(await refresh(tokens.refreshToken, phone.deviceId))).toEqual(due);
    expect(await phoneRow(user.id, phone.deviceId)).toMatchObject({
      hash: refreshTokenHash(tokens.refreshToken),
      revoked_at: null,
    });
    expect((await me(tokens.accessToken)).status).toBe(200);

    // A code 12 hours old is due too; one a minute younger is not.
    await codeDue(user.id, phone.deviceId, new Date(clock.getTime() - 12 * HOUR + 60_000));
    const fresh = await pair(await refresh(tokens.refreshToken, phone.deviceId));
    await codeDue(user.id, phone.deviceId, new Date(clock.getTime() - 12 * HOUR));
    expect(await reasonOf(await refresh(fresh.refreshToken, phone.deviceId))).toEqual(due);

    // The same token gets a new pair once the code is given, and the code is recorded.
    const given = await pair(
      await secondFactor(fresh.refreshToken, phone.deviceId, {
        totpCode: totpCode(secret, new Date(Date.now() + 30_000)),
      }),
    );
    expect(given.userId).toBe(user.id);
    expect(given.refreshToken).not.toBe(fresh.refreshToken);
    expect(await secondFactorAt(user.id, phone.deviceId)).toEqual(clock);
    expect(
      (await codeRows(user.id, before)).map((r) => [r.command, r.outcome, r.input_json]),
    ).toEqual([
      ['auth.two_factor.verify', 'ok', { method: 'totp' }],
      ['auth.mobile.second_factor', 'ok', { method: 'totp' }],
    ]);

    // Refreshes work for 12 more hours, then the code is asked again.
    const start = clock;
    try {
      clock = new Date(start.getTime() + 12 * HOUR - 60_000);
      const later = await pair(await refresh(given.refreshToken, phone.deviceId));
      clock = new Date(start.getTime() + 12 * HOUR);
      expect(await reasonOf(await refresh(later.refreshToken, phone.deviceId))).toEqual(due);
    } finally {
      clock = start;
    }
  });

  it('never asks a person without an authenticator app, whose phone keeps its 30 days', async () => {
    const { user, phone, tokens } = await engineerOnPhone();
    expect(await secondFactorAt(user.id, phone.deviceId)).toBeNull();
    // Nothing to give: the route checks no code for a person with no app, and rotates nothing.
    expect(
      await reasonOf(
        await secondFactor(tokens.refreshToken, phone.deviceId, { totpCode: '123456' }),
      ),
    ).toMatchObject({ status: 400, code: 'validation_failed' });
    expect(await phoneRow(user.id, phone.deviceId)).toMatchObject({
      hash: refreshTokenHash(tokens.refreshToken),
    });
    const start = clock;
    try {
      let current = tokens.refreshToken;
      for (const hours of [13, 24 * 15, 24 * 29]) {
        clock = new Date(start.getTime() + hours * HOUR);
        current = (await pair(await refresh(current, phone.deviceId))).refreshToken;
      }
    } finally {
      clock = start;
    }
  });

  it('refuses a wrong code, and after five locks the code for an hour with its wait', async () => {
    const { user, phone, tokens, secret } = await executiveOnPhone();
    await codeDue(user.id, phone.deviceId);
    const before = await codeRowsSoFar(user.id);
    for (const wrong of ['000001', '000002', '000003', '000004', '000005']) {
      expect(
        await reasonOf(
          await secondFactor(tokens.refreshToken, phone.deviceId, { totpCode: wrong }),
        ),
      ).toEqual({ status: 401, code: 'unauthorized', reason: 'totp_invalid' });
    }
    const locked = await secondFactor(tokens.refreshToken, phone.deviceId, {
      totpCode: totpCode(secret, new Date(Date.now() + 30_000)),
    });
    const wait = Number(locked.headers.get('retry-after'));
    expect(await reasonOf(locked)).toEqual({
      status: 401,
      code: 'unauthorized',
      reason: 'account_locked',
    });
    expect(wait).toBeGreaterThan(3_500);
    expect(wait).toBeLessThanOrEqual(3_600);
    // Still the phone's token: the wrong codes spent nothing.
    expect(await phoneRow(user.id, phone.deviceId)).toMatchObject({
      hash: refreshTokenHash(tokens.refreshToken),
      revoked_at: null,
    });
    const rows = await codeRows(user.id, before);
    expect(rows.filter((r) => r.command === 'auth.mobile.second_factor')).toHaveLength(6);
    expect(rows.at(-1)).toMatchObject({ outcome: 'failed', error_code: 'account_locked' });
  });

  it('refuses a code already used and a backup code already used, auditing the reuse', async () => {
    const { user, phone, tokens, backupCodes, signInCode } = await executiveOnPhone();
    await codeDue(user.id, phone.deviceId);
    // The code that signed the phone in, again within its two minutes: refused as a wrong one.
    expect(
      await reasonOf(
        await secondFactor(tokens.refreshToken, phone.deviceId, { totpCode: signInCode }),
      ),
    ).toMatchObject({ status: 401, reason: 'totp_invalid' });
    expect((await codeRows(user.id)).filter((r) => r.error_code === 'CODE_REUSED')).toHaveLength(1);
    // Its owner is told: it verified at the sign-in.
    expect(
      mailer.sent.filter(
        (m) =>
          m.to === user.email && m.subject === 'A Shakti Prime authenticator code was used twice',
      ),
    ).toHaveLength(1);

    const backup = backupCodes[0] ?? '';
    const given = await pair(
      await secondFactor(tokens.refreshToken, phone.deviceId, { backupCode: backup }),
    );
    expect(await codeRows(user.id)).toContainEqual(
      expect.objectContaining({
        command: 'auth.mobile.second_factor',
        input_json: { method: 'backup_code' },
      }),
    );
    await codeDue(user.id, phone.deviceId);
    expect(
      await reasonOf(
        await secondFactor(given.refreshToken, phone.deviceId, { backupCode: backup }),
      ),
    ).toMatchObject({ status: 401, reason: 'totp_invalid' });
  });

  it('answers a lost answer again within two minutes, checking no code and mailing nobody', async () => {
    const { user, phone, tokens, secret } = await executiveOnPhone();
    await codeDue(user.id, phone.deviceId);
    const mails = mailer.sent.length;
    const code = { totpCode: totpCode(secret, new Date(Date.now() + 30_000)) };
    const given = await pair(await secondFactor(tokens.refreshToken, phone.deviceId, code));
    const after = await codeRowsSoFar(user.id);
    const start = clock;
    try {
      clock = new Date(start.getTime() + 100_000);
      // The same code typed again, or any other: the code was accepted, and this token's rotation
      // hands out the pair it did, as the refresh answers it.
      for (const again of [code, { totpCode: '000000' }]) {
        const repeat = await pair(await secondFactor(tokens.refreshToken, phone.deviceId, again));
        expect(repeat.refreshToken).toBe(given.refreshToken);
        expect(repeat.refreshTokenExpiresAt).toBe(given.refreshTokenExpiresAt);
      }
      expect((await pair(await refresh(tokens.refreshToken, phone.deviceId))).refreshToken).toBe(
        given.refreshToken,
      );
      expect(await codeRows(user.id, after)).toEqual([]);
      expect(mailer.sent).toHaveLength(mails);
      expect(await secondFactorAt(user.id, phone.deviceId)).toEqual(start);
      // Past the two minutes the old token is reuse, as at the refresh.
      clock = new Date(start.getTime() + 121_000);
      expect(
        await reasonOf(await secondFactor(tokens.refreshToken, phone.deviceId, code)),
      ).toMatchObject({ status: 401, reason: 'refresh_reused' });
    } finally {
      clock = start;
    }
  });

  describe('when the shared store fails on the way', () => {
    const sessionsOf = async (userId: string) => {
      const [row] = await asMigrator(
        (m) => m<{ n: number }[]>`
          select count(*)::int as n from sessions where user_id = ${userId}`,
      );
      return row?.n ?? 0;
    };
    /** The same app on a store that refuses one kind of write, naming the command as Upstash does. */
    type Command = 'get' | 'set' | 'del' | 'incr';
    function failingOn(refuses: (command: Command, key: string) => boolean) {
      const guarded = <T>(command: Command, key: string, run: () => Promise<T>): Promise<T> =>
        refuses(command, key)
          ? Promise.reject(new Error(`store down, command was: ["${command}","${key}"]`))
          : run();
      const broken = {
        ...keyValue,
        get: (key: string) => guarded('get', key, () => keyValue.get(key)),
        incr: (key: string, ttl: number) => guarded('incr', key, () => keyValue.incr(key, ttl)),
        set: (key: string, value: string, ttl: number) =>
          guarded('set', key, () => keyValue.set(key, value, ttl)),
        del: (key: string) => guarded('del', key, () => keyValue.del(key)),
      };
      return createAuth(
        {
          keyValue: broken,
          mailer,
          fetch: fetchStub,
          now: () => clock,
          turnstileSecretKey: 'secret',
          logger: authLogger,
        },
        { nextCookies: false, baseURL: ISSUER, secret: TEST_AUTH_SECRET },
      );
    }

    it('accepts a right code whose mark could not be written, and logs no code', async () => {
      const { user, phone, tokens, secret } = await executiveOnPhone();
      await codeDue(user.id, phone.deviceId);
      const sessions = await sessionsOf(user.id);
      const code = totpCode(secret, new Date(Date.now() + 30_000));
      codesSent.push(code);
      const given = await pair(
        await mobileSecondFactorRoute(
          post('/auth/mobile/second-factor', {
            refreshToken: tokens.refreshToken,
            deviceId: phone.deviceId,
            appVersion: APP,
            totpCode: code,
          }),
          deps({
            auth: failingOn((command, key) => command === 'set' && key.includes('totp-ok:')),
          }),
        ),
      );
      expect(given.userId).toBe(user.id);
      expect(await sessionsOf(user.id)).toBe(sessions);
      const line = authLogger.entries.find((e) => e.event === 'auth.code_mark_failed');
      expect(line?.fields).toEqual({ userId: user.id, failure: 'Error' });
      expect(JSON.stringify(authLogger.entries)).not.toContain(code);
    });

    it('logs no code when the store refuses to count its use, or to say how the first use ended', async () => {
      const { user, phone, tokens, secret } = await executiveOnPhone();
      await codeDue(user.id, phone.deviceId);
      const code = totpCode(secret, new Date(Date.now() + 30_000));
      codesSent.push(code);
      const attempts: [Command, string, string][] = [
        ['incr', 'totp-used:', 'the count'],
        // The first use is counted by hand, so the next one asks how it ended.
        ['get', 'totp-ok:', 'the mark'],
      ];
      for (const [refused, prefix, what] of attempts) {
        if (refused === 'get') await keyValue.incr(`totp-used:${user.id}:${code}`, 120);
        const seen = [logger.entries.length, authLogger.entries.length];
        let hit = 0;
        const answer = await mobileSecondFactorRoute(
          post('/auth/mobile/second-factor', {
            refreshToken: tokens.refreshToken,
            deviceId: phone.deviceId,
            appVersion: APP,
            totpCode: code,
          }),
          deps({
            auth: failingOn((command, key) => {
              const refuse = command === refused && key.includes(prefix);
              if (refuse) hit += 1;
              return refuse;
            }),
          }),
        );
        expect(answer.status, what).toBe(500);
        expect(hit, what).toBe(1);
        const lines = [...logger.entries.slice(seen[0]), ...authLogger.entries.slice(seen[1])];
        const line = lines.find((e) => e.event === 'mobile.second_factor_failed');
        expect(line, what).toBeDefined();
        expect(inspect(lines, { depth: 10 }), what).not.toContain(code);
        expect(inspect(line, { depth: 10 }), what).toContain('used code');
      }
    });

    it('leaves no website session behind a check that ends in an error', async () => {
      // With no app: the session is made by the password, and the lock's reset then fails.
      const engineer = await person([{ entityId: 1, roleKey: 'field_engineer' }]);
      const broken = deps({ auth: failingOn((command) => command === 'del') });
      const body = { email: engineer.email, password: PASSWORD, device: device() };
      const refused = await mobileTokenRoute(post('/auth/mobile/token', body), broken);
      expect(refused.status).toBe(500);
      expect(await sessionsOf(engineer.id)).toBe(0);

      // With an app: the session is made by the code.
      const { user, secret } = await enrolledExecutive();
      const sessions = await sessionsOf(user.id);
      const totp = totpCode(secret, new Date(Date.now() + 30_000));
      codesSent.push(totp);
      const alsoRefused = await mobileTokenRoute(
        post('/auth/mobile/token', { ...body, email: user.email, totpCode: totp }),
        broken,
      );
      expect(alsoRefused.status).toBe(500);
      expect(await sessionsOf(user.id)).toBe(sessions);
    });
  });

  it('answers a token that is not the phone’s own as the refresh does, checking no code', async () => {
    const { user, phone, tokens, secret } = await executiveOnPhone();
    const before = await codeRowsSoFar(user.id);
    const code = () => ({ totpCode: totpCode(secret, new Date(Date.now() + 30_000)) });

    // Another phone's live token, sent with this phone's id: reuse, and that family ends.
    const other = await engineerOnPhone();
    expect(
      await reasonOf(await secondFactor(other.tokens.refreshToken, phone.deviceId, code())),
    ).toEqual({ status: 401, code: 'unauthorized', reason: 'refresh_reused' });
    expect(await phoneRow(other.user.id, other.phone.deviceId)).toMatchObject({
      revoked_reason: 'refresh_reused',
    });

    // A token rotated away, presented after its 120 seconds: reuse, and the family ends.
    const second = await pair(await refresh(tokens.refreshToken, phone.deviceId));
    const start = clock;
    try {
      clock = new Date(start.getTime() + 121_000);
      expect(
        await reasonOf(await secondFactor(tokens.refreshToken, phone.deviceId, code())),
      ).toEqual({ status: 401, code: 'unauthorized', reason: 'refresh_reused' });
      // A phone signed out.
      expect(
        await reasonOf(await secondFactor(second.refreshToken, phone.deviceId, code())),
      ).toEqual({ status: 401, code: 'unauthorized', reason: 'device_revoked' });
    } finally {
      clock = start;
    }
    // No code was looked at for any of them.
    expect(await codeRows(user.id, before)).toEqual([]);
  });

  it('answers the account-wide cap on the phone’s sign-in with its wait (SR1-M3)', async () => {
    const user = await person([{ entityId: 1, roleKey: 'field_engineer' }]);
    const guard = createSignInGuard(keyValue, () => clock.getTime());
    for (let i = 0; i < SIGN_IN_ACCOUNT_CAP.max; i += 1) {
      const from = `10.9.${String(Math.floor(i / 200))}.${String(i + 1)}`;
      await (await guard.take(user.email, from)).failed();
    }
    const refused = await signIn(user.email);
    expect(await reasonOf(refused)).toEqual({
      status: 401,
      code: 'unauthorized',
      reason: 'account_locked',
    });
    expect(Number(refused.headers.get('retry-after'))).toBe(SIGN_IN_ACCOUNT_CAP.windowSeconds);
  });
});

describe('a phone the office has asked to empty itself', () => {
  interface OrderRow {
    id: string;
    revoked_at: Date | null;
    revoked_reason: string | null;
    asked_at: Date | null;
    told_at: Date | null;
    emptied_at: Date | null;
    changes: number | null;
    photos: number | null;
  }
  async function orderRow(userId: string, deviceId: string): Promise<OrderRow> {
    const [row] = await asMigrator(
      (m) => m<OrderRow[]>`
        select id, revoked_at, revoked_reason, empty_asked_at as asked_at, empty_told_at as told_at,
               emptied_at, emptied_changes as changes, emptied_photos as photos
          from mobile_devices where user_id = ${userId} and device_id = ${deviceId}`,
    );
    if (row === undefined) throw new Error('no phone of the person');
    return row;
  }

  /** The order as the office gives it from Phones, and as it takes it back. */
  async function order(userId: string, deviceId: string) {
    const { id } = await orderRow(userId, deviceId);
    const gm = await createTestPrincipal('general_manager', [1]);
    const input = { id, confirm: true, seen: await testPhoneAsRead(id) };
    return executeCommand(gm, { entityIds: [1] }, emptyMobileDevice, input);
  }
  async function withdraw(userId: string, deviceId: string) {
    const { id } = await orderRow(userId, deviceId);
    const gm = await createTestPrincipal('general_manager', [1]);
    return executeCommand(gm, { entityIds: [1] }, withdrawMobileDeviceEmpty, { id });
  }

  const ask = (
    refreshToken: string,
    deviceId: string,
    more: Partial<Pick<MobileCheckRequest, 'emptied' | 'appVersion'>> = {},
    headers: Record<string, string> = {},
    at: Partial<MobileRouteDeps> = {},
  ) =>
    mobileCheckRoute(
      post('/auth/mobile/check', { refreshToken, deviceId, appVersion: APP, ...more }, headers),
      deps(at),
    );
  async function answered(response: Response) {
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    return MobileCheckResponse.parse(await response.json());
  }

  const signInOn = (email: string, phone: ReturnType<typeof device>, more: object = {}) =>
    mobileTokenRoute(
      post('/auth/mobile/token', { email, password: PASSWORD, device: phone, ...more }),
      deps(),
    );
  const TO_EMPTY = { status: 401, code: 'unauthorized', reason: 'phone_to_empty' };
  const NOBODY = 'A'.repeat(43);

  const emptiedRows = (userId: string) =>
    asMigrator(
      (m) => m<{ outcome: string; input_json: unknown }[]>`
        select outcome, input_json from audit_logs
         where actor_principal_id = ${userId} and command = 'auth.mobile.emptied'`,
    );

  describe('POST /auth/mobile/check', () => {
    it('says the phone’s own sign-in has ended only for its own token, and rotates and ends nothing', async () => {
      const mine = await engineerOnPhone();
      const other = await engineerOnPhone();
      const first = mine.tokens.refreshToken;
      const second = (await pair(await refresh(first, mine.phone.deviceId))).refreshToken;
      const third = (await pair(await refresh(second, mine.phone.deviceId))).refreshToken;
      const before = await phoneRow(mine.user.id, mine.phone.deviceId);
      const theirs = await phoneRow(other.user.id, other.phone.deviceId);
      // Live, just rotated, rotated long ago, another phone's and nobody's.
      const tokens = [third, second, first, other.tokens.refreshToken, NOBODY];
      for (const sent of tokens) {
        expect(await answered(await ask(sent, mine.phone.deviceId))).toEqual({
          ended: false,
          empty: false,
        });
      }
      expect(await phoneRow(mine.user.id, mine.phone.deviceId)).toEqual(before);
      expect(await phoneRow(other.user.id, other.phone.deviceId)).toEqual(theirs);
      expect(await answered(await ask(third, newId()))).toEqual({ ended: false, empty: false });

      // Signed out: only the two tokens the row holds say so; any doubt is left to the refresh.
      await signOutByToken(third, mine.phone.deviceId);
      const said: boolean[] = [];
      for (const sent of tokens) {
        const { ended, empty } = await answered(await ask(sent, mine.phone.deviceId));
        expect(empty).toBe(false);
        said.push(ended);
      }
      expect(said).toEqual([true, true, false, false, false]);
      expect(await answered(await ask(third, other.phone.deviceId))).toMatchObject({
        ended: false,
      });
      expect(await phoneRow(other.user.id, other.phone.deviceId)).toEqual(theirs);
      // The ended token opens nothing else.
      expect(await reasonOf(await refresh(third, mine.phone.deviceId))).toMatchObject({
        reason: 'device_revoked',
      });
    });

    // docs/03-roadmap-appendix/phase5.md §6.4: the sign-in of a person who left closes by itself.
    it('is still heard once the night closed the sign-in of a person who left, whichever came first', async () => {
      const admin = await createTestUser([{ entityId: 1, roleKey: 'hr_admin' }]);
      const hr = principalFor('hr_admin', [1], { id: admin.id });
      const before = await engineerOnPhone();
      const after = await engineerOnPhone();
      const never = await engineerOnPhone();
      for (const { user } of [before, after, never]) await onStaff(hr, user.id, 1, day(-1));
      // Lost on the last day: ordered while they could still sign in.
      await order(before.user.id, before.phone.deviceId);
      const ordered = await orderRow(before.user.id, before.phone.deviceId);
      await night();
      // The order stands as it was given; the other two are signed out, and nothing more.
      expect(await orderRow(before.user.id, before.phone.deviceId)).toEqual(ordered);
      expect(ordered).toMatchObject({ revoked_reason: 'revoked', told_at: null });
      for (const { user, phone, tokens } of [after, never]) {
        expect(await orderRow(user.id, phone.deviceId)).toMatchObject({
          revoked_reason: 'suspended',
          asked_at: null,
        });
        expect(await answered(await ask(tokens.refreshToken, phone.deviceId))).toEqual({
          ended: true,
          empty: false,
        });
      }
      // Found missing after they left: the office can still order it.
      await order(after.user.id, after.phone.deviceId);
      expect(await orderRow(after.user.id, after.phone.deviceId)).toMatchObject({
        revoked_reason: 'suspended',
        told_at: null,
      });
      for (const { user, phone, tokens } of [before, after]) {
        expect(await answered(await ask(tokens.refreshToken, phone.deviceId))).toEqual({
          ended: true,
          empty: true,
        });
        // Nobody gets round it by signing in, and the phone's own word is kept.
        expect(await reasonOf(await signInOn(user.email, phone))).toMatchObject(TO_EMPTY);
        await answered(
          await ask(tokens.refreshToken, phone.deviceId, { emptied: { changes: 2, photos: 1 } }),
        );
        const done = await orderRow(user.id, phone.deviceId);
        expect(done).toMatchObject({ changes: 2, photos: 1 });
        expect(done.emptied_at).not.toBeNull();
      }
      // The next night finds nothing to do on a phone that is empty, and leaves its row alone.
      const empty = await orderRow(before.user.id, before.phone.deviceId);
      await night();
      expect(await orderRow(before.user.id, before.phone.deviceId)).toEqual(empty);
      // The phone nobody reported stays as it was: signed out, and never emptied.
      expect(await orderRow(never.user.id, never.phone.deviceId)).toMatchObject({
        asked_at: null,
        told_at: null,
        emptied_at: null,
      });
    });

    it('does not take a sign-in past its 30 days, or one signed in again since, for one that was ended', async () => {
      const at = await engineerOnPhone();
      const start = clock;
      try {
        clock = new Date(start.getTime() + 31 * 24 * 60 * 60 * 1000);
        expect(await answered(await ask(at.tokens.refreshToken, at.phone.deviceId))).toEqual({
          ended: false,
          empty: false,
        });
      } finally {
        clock = start;
      }
      await signOutByToken(at.tokens.refreshToken, at.phone.deviceId);
      await pair(await signInOn(at.user.email, at.phone));
      expect(await answered(await ask(at.tokens.refreshToken, at.phone.deviceId))).toEqual({
        ended: false,
        empty: false,
      });
    });

    it('tells the phone to empty itself whatever token it holds, and keeps when it was first told', async () => {
      const { user, phone, tokens } = await engineerOnPhone();
      const start = clock;
      try {
        await order(user.id, phone.deviceId);
        expect((await orderRow(user.id, phone.deviceId)).told_at).toBeNull();
        clock = new Date(start.getTime() + 60_000);
        expect(await answered(await ask(NOBODY, phone.deviceId))).toEqual({
          ended: false,
          empty: true,
        });
        const told = (await orderRow(user.id, phone.deviceId)).told_at;
        expect(told?.getTime()).toBe(clock.getTime());
        clock = new Date(start.getTime() + 120_000);
        expect(await answered(await ask(tokens.refreshToken, phone.deviceId))).toEqual({
          ended: true,
          empty: true,
        });
        expect((await orderRow(user.id, phone.deviceId)).told_at).toEqual(told);
        // Another installation hears nothing of it, even with this phone's token.
        expect(await answered(await ask(tokens.refreshToken, newId()))).toEqual({
          ended: false,
          empty: false,
        });
      } finally {
        clock = start;
      }
    });

    it('answers an app below the oldest version, one that names none, and a server with no key pair', async () => {
      const { user, phone, tokens } = await engineerOnPhone();
      await order(user.id, phone.deviceId);
      const expected = { ended: true, empty: true };
      for (const headers of [{ 'x-app-version': '0.1.0' }, { 'x-app-version': 'old' }]) {
        expect(
          await answered(
            await ask(tokens.refreshToken, phone.deviceId, { appVersion: '0.1.0' }, headers),
          ),
        ).toEqual(expected);
      }
      expect(
        await answered(await ask(tokens.refreshToken, phone.deviceId, {}, {}, { env: {} })),
      ).toEqual(expected);
    });

    it('answers 415 to a body that does not say it is JSON, and 400 to one of another shape', async () => {
      const { user, phone, tokens } = await engineerOnPhone();
      await order(user.id, phone.deviceId);
      expect(
        await reasonOf(
          await ask(tokens.refreshToken, phone.deviceId, {}, { 'content-type': 'text/plain' }),
        ),
      ).toEqual({ status: 415, code: 'validation_failed', reason: 'content_type_not_json' });
      const body = { refreshToken: tokens.refreshToken, deviceId: phone.deviceId, appVersion: APP };
      for (const sent of [
        {},
        { ...body, refreshToken: 'short' },
        { ...body, userId: user.id },
        { ...body, emptied: { changes: -1, photos: 0 } },
        { ...body, emptied: { changes: 1 } },
        { ...body, emptied: { changes: 1, photos: null } },
        { ...body, appVersion: 'x'.repeat(2000) },
      ]) {
        expect(
          await reasonOf(await mobileCheckRoute(post('/auth/mobile/check', sent), deps())),
        ).toMatchObject({ status: 400, code: 'validation_failed' });
      }
      expect((await orderRow(user.id, phone.deviceId)).told_at).toBeNull();
    });

    it('is capped per phone however its id is spelled, and per address', async () => {
      const id = newId();
      const byPhone: number[] = [];
      for (let i = 0; i <= MOBILE_AUTH_CAPS.checkPerDevice.max; i += 1) {
        const as = i % 2 === 0 ? id : id.toUpperCase();
        byPhone.push((await ask(NOBODY, as)).status);
      }
      expect(byPhone).toEqual([
        ...Array<number>(MOBILE_AUTH_CAPS.checkPerDevice.max).fill(200),
        429,
      ]);
      const from = { 'x-forwarded-for': nextAddress() };
      const byAddress: number[] = [];
      for (let i = 0; i <= MOBILE_AUTH_CAPS.checkPerAddress.max; i += 1) {
        byAddress.push((await ask(NOBODY, newId(), {}, from)).status);
      }
      expect(byAddress).toEqual([
        ...Array<number>(MOBILE_AUTH_CAPS.checkPerAddress.max).fill(200),
        429,
      ]);
      expect([MOBILE_AUTH_CAPS.checkPerDevice, MOBILE_AUTH_CAPS.checkPerAddress]).toEqual([
        { window: 900, max: 30 },
        { window: 900, max: 600 },
      ]);
    });

    it('records once, with the phone’s own token, that it is empty and what went', async () => {
      const { user, phone, tokens } = await engineerOnPhone();
      const own = tokens.refreshToken;
      await order(user.id, phone.deviceId);
      await ask(own, phone.deviceId);
      const start = clock;
      try {
        clock = new Date(start.getTime() + 90_000);
        const done = { emptied: { changes: 3, photos: 2 } };
        const closed = { ended: true, empty: false };
        expect(await answered(await ask(own, phone.deviceId, done))).toEqual(closed);
        const kept = await orderRow(user.id, phone.deviceId);
        expect(kept).toMatchObject({ changes: 3, photos: 2 });
        expect(kept.emptied_at?.getTime()).toBe(clock.getTime());
        // A repeat, its first answer lost, and a later count: answered the same, nothing changed.
        clock = new Date(start.getTime() + 300_000);
        for (const again of [done, { emptied: { changes: 0, photos: 0 } }]) {
          expect(await answered(await ask(own, phone.deviceId, again))).toEqual(closed);
        }
        expect(await orderRow(user.id, phone.deviceId)).toEqual(kept);
        expect(await emptiedRows(user.id)).toEqual([
          { outcome: 'ok', input_json: { changesNotSent: 3, photosNotSent: 2 } },
        ]);
      } finally {
        clock = start;
      }
    });

    it('records that a phone could not count what went, never as nothing', async () => {
      const { user, phone, tokens } = await engineerOnPhone();
      await order(user.id, phone.deviceId);
      await ask(tokens.refreshToken, phone.deviceId);
      const uncounted = { emptied: { changes: null, photos: null } };
      expect(await answered(await ask(tokens.refreshToken, phone.deviceId, uncounted))).toEqual({
        ended: true,
        empty: false,
      });
      const kept = await orderRow(user.id, phone.deviceId);
      expect(kept).toMatchObject({ changes: null, photos: null });
      expect(kept.emptied_at).not.toBeNull();
      expect(await emptiedRows(user.id)).toEqual([
        { outcome: 'ok', input_json: { changesNotSent: null, photosNotSent: null } },
      ]);
    });

    it('takes the token its last rotation replaced as the phone’s own, whose last answer was lost', async () => {
      const { user, phone, tokens } = await engineerOnPhone();
      await pair(await refresh(tokens.refreshToken, phone.deviceId));
      await order(user.id, phone.deviceId);
      expect(await answered(await ask(tokens.refreshToken, phone.deviceId))).toEqual({
        ended: true,
        empty: true,
      });
      await ask(tokens.refreshToken, phone.deviceId, { emptied: { changes: 0, photos: 1 } });
      expect(await orderRow(user.id, phone.deviceId)).toMatchObject({ changes: 0, photos: 1 });
    });

    it('records nothing said with another phone’s token, with nobody’s, before the order or without one', async () => {
      const mine = await engineerOnPhone();
      const other = await engineerOnPhone();
      const own = mine.tokens.refreshToken;
      const done = { emptied: { changes: 0, photos: 0 } };
      const nothing = { emptied_at: null, changes: null, photos: null };
      // No order: the phone signed in, then signed out.
      expect(await answered(await ask(own, mine.phone.deviceId, done))).toEqual({
        ended: false,
        empty: false,
      });
      await signOutByToken(own, mine.phone.deviceId);
      expect(await answered(await ask(own, mine.phone.deviceId, done))).toEqual({
        ended: true,
        empty: false,
      });
      expect(await orderRow(mine.user.id, mine.phone.deviceId)).toMatchObject(nothing);
      // An order the phone has not heard yet: it cannot have carried it out, so it hears it now.
      await order(mine.user.id, mine.phone.deviceId);
      expect(await answered(await ask(own, mine.phone.deviceId, done))).toEqual({
        ended: true,
        empty: true,
      });
      for (const sent of [other.tokens.refreshToken, NOBODY]) {
        expect(await answered(await ask(sent, mine.phone.deviceId, done))).toEqual({
          ended: false,
          empty: true,
        });
      }
      expect(await orderRow(mine.user.id, mine.phone.deviceId)).toMatchObject(nothing);
      expect(await phoneRow(other.user.id, other.phone.deviceId)).toMatchObject({
        revoked_at: null,
      });
      expect(await emptiedRows(mine.user.id)).toEqual([]);
      expect(await emptiedRows(other.user.id)).toEqual([]);
    });

    it('writes no token, hash or installation id in a log or an audit row', async () => {
      const { user, phone, tokens } = await engineerOnPhone();
      const from = logger.entries.length;
      const { id } = await orderRow(user.id, phone.deviceId);
      await order(user.id, phone.deviceId);
      await withdraw(user.id, phone.deviceId);
      await order(user.id, phone.deviceId);
      await signInOn(user.email, phone);
      await ask(tokens.refreshToken, phone.deviceId, { emptied: { changes: 1, photos: 1 } });
      await ask(
        tokens.refreshToken,
        phone.deviceId,
        {},
        {},
        { devices: { ...authDeviceStore, check: () => Promise.reject(new Error('down')) } },
      );
      const rows = await asMigrator(
        (m) => m<{ command: string; row: string }[]>`
          select command, row_to_json(a)::text as row from audit_logs a
           where aggregate_id = ${id} or (actor_principal_id = ${user.id}
                 and command = 'auth.mobile.emptied') order by created_at, id`,
      );
      expect(rows.map((r) => r.command)).toEqual([
        'field.device.empty',
        'field.device.empty.withdraw',
        'field.device.empty',
        'auth.mobile.emptied',
      ]);
      const text = JSON.stringify([rows, logger.entries.slice(from)]);
      expect(text).toContain('mobile.check_failed');
      for (const kept of [
        tokens.refreshToken,
        refreshTokenHash(tokens.refreshToken),
        phone.deviceId,
        phone.model,
      ]) {
        expect(text).not.toContain(kept);
      }
    });
  });

  describe('a sign-in on it', () => {
    it('is refused before the password is read or a code is spent, and counts as the phone being told', async () => {
      const at = await executiveOnPhone();
      await order(at.user.id, at.phone.deviceId);
      const code = totpCode(at.secret, new Date(Date.now() + 30_000));
      codesSent.push(code);
      const checks = await codeRowsSoFar(at.user.id);
      // As many tries as the account may make: none of them counts, and a wrong password says no less.
      for (let i = 0; i <= MOBILE_AUTH_CAPS.tokenPerAccount.max; i += 1) {
        const refusedFirst = await signInOn(at.user.email, at.phone, {
          password: i % 2 === 0 ? PASSWORD : 'not the password at all',
          totpCode: code,
        });
        expect(await reasonOf(refusedFirst)).toEqual(TO_EMPTY);
      }
      expect(await codeRows(at.user.id, checks)).toEqual([]);
      expect(await orderRow(at.user.id, at.phone.deviceId)).toMatchObject({
        told_at: expect.any(Date) as unknown,
        emptied_at: null,
      });
      await expect(withdraw(at.user.id, at.phone.deviceId)).rejects.toMatchObject({
        details: { reason: 'phone_empty_told' },
      });
      // The app empties itself and sends the same sign-in again under a new installation id.
      const again = device();
      await pair(await signInOn(at.user.email, again, { totpCode: code }));
      expect(await phoneRow(at.user.id, again.deviceId)).toMatchObject({ revoked_at: null });
      // The old line keeps its history, and the phone says there that it is done.
      await ask(at.tokens.refreshToken, at.phone.deviceId, { emptied: { changes: 0, photos: 0 } });
      expect((await orderRow(at.user.id, at.phone.deviceId)).emptied_at).not.toBeNull();
      // An installation that was emptied has dropped its id: nobody signs in under it again.
      expect(await reasonOf(await signInOn(at.user.email, at.phone))).toEqual(TO_EMPTY);
    });

    it('is refused to anybody else too, and let through once the order is taken back', async () => {
      const at = await engineerOnPhone();
      const other = await person([{ entityId: 1, roleKey: 'field_engineer' }]);
      const mate = await engineerOnPhone();
      await order(at.user.id, at.phone.deviceId);
      await withdraw(at.user.id, at.phone.deviceId);
      expect(await answered(await ask(at.tokens.refreshToken, at.phone.deviceId))).toEqual({
        ended: true,
        empty: false,
      });
      await pair(await signInOn(at.user.email, at.phone));
      await order(at.user.id, at.phone.deviceId);
      expect(await reasonOf(await signInOn(other.email, at.phone))).toEqual(TO_EMPTY);
      // The order is for that phone alone.
      await pair(await signInOn(mate.user.email, mate.phone));
      await pair(await signInOn(at.user.email, device()));
    });
  });

  describe('two things at once', () => {
    /** Runs both while the phone's row is held, in this order, and lets them go together. */
    async function inTurn<A, B>(
      rowId: string,
      first: () => Promise<A>,
      second: () => Promise<B>,
    ): Promise<[PromiseSettledResult<A>, PromiseSettledResult<B>]> {
      const waiting = async (holder: number, n: number) =>
        asMigrator((m) =>
          expect
            .poll(
              async () => {
                const [found] = await m<{ n: number }[]>`
                  with recursive w as (
                    select pid from pg_stat_activity
                     where wait_event_type = 'Lock' and ${holder} = any (pg_blocking_pids(pid))
                    union
                    select a.pid from pg_stat_activity a join w on w.pid = any (pg_blocking_pids(a.pid))
                     where a.wait_event_type = 'Lock')
                  select count(*)::int as n from w`;
                return found?.n;
              },
              { timeout: 10_000 },
            )
            .toBe(n),
        );
      const sent = await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`select id from mobile_devices where id = ${rowId} for update`;
          const [held] = await tx<{ pid: number }[]>`select pg_backend_pid() as pid`;
          const a = first();
          await waiting(held?.pid ?? 0, 1);
          const b = second();
          await waiting(held?.pid ?? 0, 2);
          return { both: Promise.allSettled([a, b]) };
        }),
      );
      return sent.both;
    }

    /** No phone is signed in on an installation whose order stands. */
    async function neverBoth(deviceId: string) {
      const rows = await asMigrator(
        (m) => m<{ live: boolean; ordered: boolean }[]>`
          select revoked_at is null as live, empty_asked_at is not null as ordered
            from mobile_devices where device_id = ${deviceId}`,
      );
      const live = rows.some((r) => r.live);
      const ordered = rows.some((r) => r.ordered);
      expect(live && ordered).toBe(false);
      return { live, ordered };
    }

    it('an order and a refresh', async () => {
      for (const orderFirst of [true, false]) {
        const { user, phone, tokens } = await engineerOnPhone();
        const { id } = await orderRow(user.id, phone.deviceId);
        const give = () => order(user.id, phone.deviceId);
        const renew = () => refresh(tokens.refreshToken, phone.deviceId);
        const settled = orderFirst ? await inTurn(id, give, renew) : await inTurn(id, renew, give);
        expect(settled.map((s) => s.status)).toEqual(['fulfilled', 'fulfilled']);
        expect(await neverBoth(phone.deviceId)).toEqual({ live: false, ordered: true });
        const refreshed = settled
          .map((s) => (s.status === 'fulfilled' ? s.value : undefined))
          .find((v) => v instanceof Response);
        if (orderFirst) {
          expect(await reasonOf(refreshed ?? Response.error())).toMatchObject({
            reason: 'device_revoked',
          });
        } else {
          const next = await pair(refreshed ?? Response.error());
          expect(await reasonOf(await refresh(next.refreshToken, phone.deviceId))).toMatchObject({
            reason: 'device_revoked',
          });
        }
      }
    });

    it('an order and the phone’s own sign-out', async () => {
      for (const orderFirst of [true, false]) {
        const { user, phone, tokens } = await engineerOnPhone();
        const { id } = await orderRow(user.id, phone.deviceId);
        const give = () => order(user.id, phone.deviceId);
        const leave = () => signOutByToken(tokens.refreshToken, phone.deviceId);
        if (orderFirst) await inTurn(id, give, leave);
        else await inTurn(id, leave, give);
        expect(await neverBoth(phone.deviceId)).toEqual({ live: false, ordered: true });
        expect((await orderRow(user.id, phone.deviceId)).revoked_reason).toBe(
          orderFirst ? 'revoked' : 'signed_out',
        );
      }
    });

    it('an order and the same person signing in on the phone again', async () => {
      for (const orderFirst of [true, false]) {
        const { user, phone } = await engineerOnPhone();
        const { id } = await orderRow(user.id, phone.deviceId);
        const give = () => order(user.id, phone.deviceId);
        const enter = () => signInOn(user.email, phone);
        const settled = orderFirst ? await inTurn(id, give, enter) : await inTurn(id, enter, give);
        expect(settled.map((s) => s.status)).toEqual(['fulfilled', 'fulfilled']);
        expect(await neverBoth(phone.deviceId)).toEqual({ live: false, ordered: true });
        const signedIn = settled
          .map((s) => (s.status === 'fulfilled' ? s.value : undefined))
          .find((v) => v instanceof Response);
        if (orderFirst) {
          // Past the password when the order came: refused all the same, and the phone was told.
          expect(await reasonOf(signedIn ?? Response.error())).toEqual(TO_EMPTY);
          expect((await orderRow(user.id, phone.deviceId)).told_at).not.toBeNull();
        } else {
          const tokens = await pair(signedIn ?? Response.error());
          expect(await reasonOf(await me(tokens.accessToken))).toMatchObject({
            reason: 'device_revoked',
          });
        }
      }
    });

    it('an order and another person signing in on the phone', async () => {
      const next = await person([{ entityId: 1, roleKey: 'field_engineer' }]);
      for (const orderFirst of [true, false]) {
        const { user, phone } = await engineerOnPhone();
        const { id } = await orderRow(user.id, phone.deviceId);
        const give = () => order(user.id, phone.deviceId);
        const enter = () => signInOn(next.email, phone);
        if (orderFirst) {
          const [, entered] = await inTurn(id, give, enter);
          expect(await neverBoth(phone.deviceId)).toEqual({ live: false, ordered: true });
          expect(entered.status).toBe('fulfilled');
          if (entered.status === 'fulfilled') {
            expect(await reasonOf(entered.value)).toEqual(TO_EMPTY);
          }
        } else {
          const [entered, given] = await inTurn(id, enter, give);
          expect(await neverBoth(phone.deviceId)).toEqual({ live: true, ordered: false });
          expect(entered.status === 'fulfilled' && entered.value.status).toBe(200);
          expect(given).toMatchObject({
            status: 'rejected',
            reason: { details: { reason: 'phone_used_by_another' } },
          });
        }
      }
    });

    it('two people signing in on a new installation, whose rows no order can slip between', async () => {
      const phone = device();
      const [a, b] = [
        await person([{ entityId: 1, roleKey: 'field_engineer' }]),
        await person([{ entityId: 1, roleKey: 'field_engineer' }]),
      ];
      const answers = await Promise.all([signInOn(a.email, phone), signInOn(b.email, phone)]);
      expect(answers.map((r) => r.status)).toEqual([200, 200]);
      const rows = await asMigrator(
        (m) => m<{ live: number }[]>`select count(*)::int as live from mobile_devices
          where device_id = ${phone.deviceId} and revoked_at is null`,
      );
      expect(rows).toEqual([{ live: 1 }]);
    });

    it('a withdrawal and the first time the phone is told', async () => {
      for (const withdrawFirst of [true, false]) {
        const { user, phone, tokens } = await engineerOnPhone();
        await order(user.id, phone.deviceId);
        const { id } = await orderRow(user.id, phone.deviceId);
        const back = () => withdraw(user.id, phone.deviceId);
        const hear = async () => answered(await ask(tokens.refreshToken, phone.deviceId));
        if (withdrawFirst) {
          const [taken, heard] = await inTurn(id, back, hear);
          expect(taken.status).toBe('fulfilled');
          expect(heard).toMatchObject({ value: { empty: false } });
          expect(await orderRow(user.id, phone.deviceId)).toMatchObject({
            asked_at: null,
            told_at: null,
          });
        } else {
          const [heard, taken] = await inTurn(id, hear, back);
          expect(heard).toMatchObject({ value: { empty: true } });
          expect(taken).toMatchObject({
            status: 'rejected',
            reason: { details: { reason: 'phone_empty_told' } },
          });
          expect((await orderRow(user.id, phone.deviceId)).asked_at).not.toBeNull();
        }
      }
    });
  });
});

describe('no token reaches a log, the audit trail or Sentry', () => {
  it('holds for every pair issued in this file', async () => {
    expect(issued.length).toBeGreaterThan(10);
    const logs = JSON.stringify([logger.entries, authLogger.entries]);
    const audit = await asMigrator(
      (m) => m<{ text: string }[]>`
        select coalesce(input_json::text, '') || coalesce(before_json::text, '') ||
               coalesce(after_json::text, '') as text
          from audit_logs where command like 'auth.%' or command like 'field.%'
         order by created_at desc limit 2000`,
    );
    const trail = audit.map((r) => r.text).join('\n');
    for (const token of issued) {
      expect(logs).not.toContain(token);
      expect(trail).not.toContain(token);
      // Nor its hash, as the phone's row keeps it.
      expect(logs).not.toContain(refreshTokenHash(token));
      expect(trail).not.toContain(refreshTokenHash(token));
    }
    // Nor any code a phone sent (SR1-M1): six digits, which an id of the trail may hold.
    expect(codesSent.length).toBeGreaterThan(5);
    const outsideIds = withoutIds(trail);
    for (const code of codesSent) {
      expect(logs).not.toContain(`"${code}"`);
      expect(outsideIds).not.toContain(code);
    }
  });

  it('drops a bearer, a token field and a token in text from a Sentry event', () => {
    const access = issued[0] ?? '';
    const refreshToken = issued[1] ?? '';
    const event = scrubEvent({
      message: `refresh failed with Bearer ${access}, then ${access} alone`,
      request: {
        method: 'POST',
        url: `${ISSUER}/api/v1/auth/mobile/refresh?token=${refreshToken}`,
        headers: { authorization: `Bearer ${access}` },
        data: JSON.stringify({ refreshToken }),
      },
      extra: { refreshToken, accessToken: access, body: { refreshToken } },
      breadcrumbs: [{ message: `token ${access}`, data: { authorization: `Bearer ${access}` } }],
    });
    const text = JSON.stringify(event);
    expect(text).not.toContain(access);
    expect(text).not.toContain(refreshToken);
  });
});
