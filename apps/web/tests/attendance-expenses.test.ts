import {
  CheckInResponse,
  CreateExpenseResponse,
  ErrorEnvelope,
  newId,
  type Principal,
  type StaffRoleKey,
} from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import { loadUserGrants } from '@shakti/db/grants';
import { asMigrator, closeDb, createTestUser, principalFor } from '@shakti/db/testing';
import { memoryKeyValue, memoryLogger } from '@shakti/domain';
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Auth } from '../src/auth/create-auth';
import { authDeviceStore } from '../src/auth/mobile-devices';
import { parseMobileKeys, type MobileKeys } from '../src/auth/mobile-keys';
import { signMobileAccessToken } from '../src/auth/mobile-tokens';
import {
  checkInRoute,
  expensesRoute,
  stepKey,
  type CaptureRouteDeps,
} from '../src/field-capture/routes';
import { completeRoute, presignRoute, type FileRouteDeps } from '../src/files/routes';
import type { Env } from '../src/realtime/keys';

// F4's capture routes against the real routes and Postgres (docs/06-api.md §3.2,
// docs/03-roadmap-appendix/phase4.md §8.5): `POST /api/v1/attendance/check-in` and
// `POST /api/v1/expenses`, through the field app's bearer (F1's front: the version, the token,
// the phone still signed in) and through the web session (the BOS's own origin), each once
// however often it is sent. The people are made in company 2, their phones signed in through the
// auth module's own device store, their tokens signed with a key pair made at test time; their
// employee records and uploads are written with the migrator connection.

const ISSUER = 'http://localhost:3000';
const APP = '1.0.0';
const E = 2;
const SHA = 'd'.repeat(64);

const keyValue = memoryKeyValue();
const logger = memoryLogger();
let env: Env;
let keys: MobileKeys;
let session: Principal | undefined;

let address = 0;
const nextAddress = () =>
  `10.8.${String(Math.floor(address / 250))}.${String((address++ % 250) + 1)}`;

function deps(): CaptureRouteDeps {
  return {
    mobile: {
      // The capture routes use the mobile routes' front only, which never reaches the auth instance.
      auth: undefined as unknown as Auth,
      keyValue,
      devices: authDeviceStore,
      grants: loadUserGrants,
      profile: () => Promise.reject(new Error('not used by the capture routes')),
      logger,
      env,
    },
    session: () => Promise.resolve(session),
    env: env as NodeJS.ProcessEnv,
    options: (meta, idempotencyKey) => ({
      client: meta.client,
      ...(idempotencyKey === undefined ? {} : { idempotencyKey }),
    }),
  };
}

interface Phone {
  principal: Principal;
  token: string;
  deviceId: string;
}

/** A person on company 2's staff list with one phone signed in, and their bearer token. */
async function phone(roleKey: StaffRoleKey): Promise<Phone> {
  const user = await createTestUser([{ entityId: E, roleKey }], { name: `f4 ${roleKey}` });
  await asMigrator(
    (m) => m`insert into employees (id, entity_id, user_id, name, joined_on, created_by)
             values (${newId()}, ${E}, ${user.id}, 'f4 route person', '2030-01-01', ${user.id})`,
  );
  const deviceId = crypto.randomUUID();
  const now = new Date();
  await authDeviceStore.signIn({
    userId: user.id,
    device: { deviceId, platform: 'android', appVersion: APP },
    refreshHash: createHash('sha256').update(newId()).digest('hex'),
    expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
    now,
  });
  const access = await signMobileAccessToken(
    { userId: user.id, deviceId, roleKey, entityIds: [E] },
    keys,
    { issuer: ISSUER, now: new Date(now.getTime() + 1000) },
  );
  return { principal: principalFor(roleKey, [E], { id: user.id }), token: access.token, deviceId };
}

async function upload(purpose: string, by: string): Promise<string> {
  const id = newId();
  await asMigrator(
    (m) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                sha256, status, created_by)
             values (${id}, ${E}, ${purpose}, 'test', ${`f4-route/${id}`}, 'photo.jpg',
                     'image/jpeg', 1, ${SHA}, 'scanning', ${by})`,
  );
  return id;
}

type Caller = { bearer: Phone } | { origin: string | null };

function post(path: string, caller: Caller, body: unknown, extra: Record<string, string> = {}) {
  const auth =
    'bearer' in caller
      ? { authorization: `Bearer ${caller.bearer.token}`, 'x-app-version': APP }
      : caller.origin === null
        ? {}
        : { origin: caller.origin };
  return new Request(`${ISSUER}/api/v1${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': nextAddress(),
      ...auth,
      ...extra,
    },
    body: JSON.stringify(body),
  });
}

async function call(route: typeof checkInRoute, request: Request) {
  const response = await route(request, deps());
  return { status: response.status, body: (await response.json()) as unknown };
}

const reasonOf = (body: unknown) => ErrorEnvelope.parse(body).error.details?.reason;

function checkInBody(selfieFileId: string, extra: Record<string, unknown> = {}) {
  return {
    id: newId(),
    entityId: E,
    type: 'office_in',
    at: new Date().toISOString(),
    geo: { lat: 26.6, lng: 75.6, accuracyM: 15 },
    selfieFileId,
    ...extra,
  };
}

async function expenseBody(by: string) {
  return {
    id: newId(),
    entityId: E,
    projectId: null,
    lines: [
      {
        id: newId(),
        category: 'travel',
        spentOn: '2031-03-02',
        amount: '250.00',
        description: 'Bus to the hub',
        receiptFileId: await upload('expense_receipt', by),
      },
      {
        id: newId(),
        category: 'food',
        spentOn: '2031-03-02',
        amount: '90.50',
        description: 'Lunch at the site',
        receiptFileId: await upload('expense_receipt', by),
      },
    ],
  };
}

let engineer: Phone;
let office: Phone;

beforeAll(async () => {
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
  engineer = await phone('field_engineer');
  office = await phone('accounts');
});

afterAll(async () => {
  await closeAuthDb();
  await closeDb();
});

describe('POST /api/v1/attendance/check-in', () => {
  it('records the field app’s check-in, outside the geofence, for review, and once by its id', async () => {
    const body = checkInBody(await upload('attendance_selfie', engineer.principal.id));
    const first = await call(
      checkInRoute,
      post('/attendance/check-in', { bearer: engineer }, body),
    );
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    const recorded = CheckInResponse.parse(first.body);
    expect(recorded).toMatchObject({ id: body.id, needsReview: true, withinGeofence: false });
    // Sent again after a lost answer, with or without a key: the same check-in.
    const again = await call(
      checkInRoute,
      post('/attendance/check-in', { bearer: engineer }, body),
    );
    expect(CheckInResponse.parse(again.body)).toEqual(recorded);
    const [row] = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from attendance_events
                                 where id = ${body.id}`,
    );
    expect(row?.n).toBe(1);
  });

  it('takes the web session from the BOS’s own pages only', async () => {
    session = office.principal;
    try {
      const body = checkInBody(await upload('attendance_selfie', office.principal.id));
      const elsewhere = await call(
        checkInRoute,
        post('/attendance/check-in', { origin: 'https://elsewhere.example' }, body),
      );
      expect(elsewhere.status).toBe(403);
      const noOrigin = await call(
        checkInRoute,
        post('/attendance/check-in', { origin: null }, body),
      );
      expect(noOrigin.status).toBe(403);
      const ok = await call(checkInRoute, post('/attendance/check-in', { origin: ISSUER }, body));
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    } finally {
      session = undefined;
    }
    const nobody = await call(
      checkInRoute,
      post('/attendance/check-in', { origin: ISSUER }, checkInBody(newId())),
    );
    expect(nobody.status).toBe(401);
  });

  it('refuses a phone signed out, a forged token and an app below the minimum', async () => {
    const p = await phone('field_engineer');
    const body = checkInBody(await upload('attendance_selfie', p.principal.id));
    const forged = await call(
      checkInRoute,
      post(
        '/attendance/check-in',
        { bearer: { ...p, token: `${p.token.slice(0, -4)}AAAA` } },
        body,
      ),
    );
    expect(forged.status).toBe(401);
    const old = await call(
      checkInRoute,
      post('/attendance/check-in', { bearer: p }, body, { 'x-app-version': '0.9.0' }),
    );
    expect(old.status).toBe(403);
    expect(reasonOf(old.body)).toBe('app_update_required');
    await authDeviceStore.signOut(p.principal.id, p.deviceId, 'revoked', new Date());
    const revoked = await call(checkInRoute, post('/attendance/check-in', { bearer: p }, body));
    expect(revoked.status).toBe(401);
    expect(reasonOf(revoked.body)).toBe('device_revoked');
  });

  it('answers a missing selfie and a malformed body in the contract’s words', async () => {
    const theirs = await upload('attendance_selfie', office.principal.id);
    const missing = await call(
      checkInRoute,
      post('/attendance/check-in', { bearer: engineer }, checkInBody(theirs)),
    );
    expect(missing.status).toBe(404);
    expect(reasonOf(missing.body)).toBe('attendance_selfie_missing');
    const site = await call(
      checkInRoute,
      post('/attendance/check-in', { bearer: engineer }, checkInBody(theirs, { type: 'site_in' })),
    );
    expect(site.status).toBe(400);
  });
});

describe('POST /api/v1/expenses', () => {
  it('makes and submits the field app’s claim once, by its key and by its id', async () => {
    const body = await expenseBody(engineer.principal.id);
    const key = crypto.randomUUID();
    const first = await call(
      expensesRoute,
      post('/expenses', { bearer: engineer }, body, { 'idempotency-key': key }),
    );
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(CreateExpenseResponse.parse(first.body)).toEqual({
      id: body.id,
      state: 'submitted',
      total: '340.50',
      overLimitLineIds: [],
    });
    const byKey = await call(
      expensesRoute,
      post('/expenses', { bearer: engineer }, body, { 'idempotency-key': key }),
    );
    expect(byKey.body).toEqual(first.body);
    const byId = await call(expensesRoute, post('/expenses', { bearer: engineer }, body));
    expect(byId.body).toEqual(first.body);
    const [row] = await asMigrator(
      (m) => m<{ n: number; lines: number }[]>`
        select count(distinct c.id)::int as n, count(l.id)::int as lines
          from expense_claims c join expense_lines l on l.claim_id = c.id where c.id = ${body.id}`,
    );
    expect(row).toEqual({ n: 1, lines: 2 });
  });

  it('takes an office person’s claim from the web session', async () => {
    session = office.principal;
    try {
      const response = await call(
        expensesRoute,
        post('/expenses', { origin: ISSUER }, await expenseBody(office.principal.id)),
      );
      expect(response.status, JSON.stringify(response.body)).toBe(200);
    } finally {
      session = undefined;
    }
  });

  it('refuses a line with no receipt, and a receipt that is not the person’s', async () => {
    const body = await expenseBody(engineer.principal.id);
    const [first] = body.lines;
    const noReceipt = await call(
      expensesRoute,
      post(
        '/expenses',
        { bearer: engineer },
        { ...body, lines: [{ ...first, receiptFileId: undefined }] },
      ),
    );
    expect(noReceipt.status).toBe(400);
    const theirs = await call(
      expensesRoute,
      post('/expenses', { bearer: engineer }, await expenseBody(office.principal.id)),
    );
    expect(theirs.status).toBe(404);
    expect(reasonOf(theirs.body)).toBe('expense_receipt_missing');
  });

  it('derives a key of its own for each step of a call', () => {
    const key = crypto.randomUUID();
    expect(stepKey(key, 'create')).toBe(stepKey(key, 'create'));
    expect(stepKey(key, 'create')).not.toBe(stepKey(key, 'submit'));
    expect(stepKey(key, 'submit')).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });
});

describe('the upload routes with the field app’s bearer', () => {
  /** The upload flow itself is the files suite's; here only who the routes let through. */
  function fileDeps(seen: string[]): FileRouteDeps {
    const d = deps();
    return {
      principal: d.session,
      ...(d.mobile === undefined ? {} : { mobile: d.mobile }),
      keyValue,
      presign: (principal) => {
        seen.push(principal.id);
        return Promise.resolve({
          fileId: newId(),
          method: 'PUT' as const,
          uploadUrl: `${ISSUER}/api/v1/files/local/token`,
          headers: {},
          expiresAt: new Date().toISOString(),
        });
      },
      complete: (principal, fileId) => {
        seen.push(principal.id);
        return Promise.resolve({ id: fileId, status: 'scanning' });
      },
      options: () => ({}),
      env: env as NodeJS.ProcessEnv,
    };
  }
  const presignBody = {
    entityId: E,
    purpose: 'attendance_selfie',
    name: 'Selfie.jpg',
    contentType: 'image/jpeg',
    size: 2048,
    sha256: 'e'.repeat(64),
  };

  it('signs and completes an upload as the phone’s person', async () => {
    const seen: string[] = [];
    const presigned = await presignRoute(
      post('/files/presign', { bearer: engineer }, presignBody),
      fileDeps(seen),
    );
    expect(presigned.status).toBe(200);
    const fileId = newId();
    const completed = await completeRoute(
      post(`/files/${fileId}/complete`, { bearer: engineer }, { purpose: 'attendance_selfie' }),
      { id: fileId },
      fileDeps(seen),
    );
    expect(completed.status).toBe(200);
    expect(seen).toEqual([engineer.principal.id, engineer.principal.id]);
  });

  it('refuses a signed-out phone, a forged token and an old app, and keeps the session’s rules', async () => {
    const p = await phone('field_engineer');
    const seen: string[] = [];
    const forged = await presignRoute(
      post(
        '/files/presign',
        { bearer: { ...p, token: `${p.token.slice(0, -4)}AAAA` } },
        presignBody,
      ),
      fileDeps(seen),
    );
    expect(forged.status).toBe(401);
    const old = await presignRoute(
      post('/files/presign', { bearer: p }, presignBody, { 'x-app-version': '0.9.0' }),
      fileDeps(seen),
    );
    expect(reasonOf(await old.json())).toBe('app_update_required');
    await authDeviceStore.signOut(p.principal.id, p.deviceId, 'revoked', new Date());
    const fileId = newId();
    const revoked = await completeRoute(
      post(`/files/${fileId}/complete`, { bearer: p }, { purpose: 'attendance_selfie' }),
      { id: fileId },
      fileDeps(seen),
    );
    expect(revoked.status).toBe(401);
    expect(reasonOf(await revoked.json())).toBe('device_revoked');
    // Without a bearer, the web's rule: the BOS's own origin and a session.
    const noSession = await presignRoute(
      post('/files/presign', { origin: ISSUER }, presignBody),
      fileDeps(seen),
    );
    expect(noSession.status).toBe(401);
    expect(seen).toEqual([]);
  });
});
