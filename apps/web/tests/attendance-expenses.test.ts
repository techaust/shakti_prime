import {
  CheckInResponse,
  CreateExpenseResponse,
  ErrorEnvelope,
  SyncPullResponse,
  SyncPushResponse,
  newId,
  type Principal,
  type StaffRoleKey,
} from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import { loadUserGrants } from '@shakti/db/grants';
import { asMigrator, closeDb, createTestUser, principalFor, testTag } from '@shakti/db/testing';
import {
  createExpenseClaim,
  executeCommand,
  memoryFileStore,
  memoryKeyValue,
  memoryLogger,
  WORKSHOP_DEFAULTS,
} from '@shakti/domain';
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
import { syncPullRoute, syncPushRoute, type SyncRouteDeps } from '../src/sync/routes';
import { expireSelfies } from '../src/workers/files/expire-selfies';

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
      drawnFor: undefined,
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
        spentOn: '2026-03-02',
        amount: '250.00',
        description: 'Bus to the hub',
        receiptFileId: await upload('expense_receipt', by),
      },
      {
        id: newId(),
        category: 'food',
        spentOn: '2026-03-02',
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
  // The scheduling board and the slot finder read a company's first 200 engineers, so this file's
  // leave the company, and are never removed themselves: the audit trail names them.
  await asMigrator(
    (m) => m`delete from user_entity_roles where entity_id = ${E} and user_id in
               (select id from users where name = 'f4 field_engineer')`,
  );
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

  it('records a check-in sent with no place for review, and refuses half a place', async () => {
    const { geo, ...unplaced } = checkInBody(
      await upload('attendance_selfie', engineer.principal.id),
    );
    const sent = await call(
      checkInRoute,
      post('/attendance/check-in', { bearer: engineer }, unplaced),
    );
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);
    expect(CheckInResponse.parse(sent.body)).toMatchObject({
      id: unplaced.id,
      distanceM: null,
      withinGeofence: false,
      needsReview: true,
    });
    const half = await call(
      checkInRoute,
      post(
        '/attendance/check-in',
        { bearer: engineer },
        { ...unplaced, id: newId(), geo: { lat: geo.lat } },
      ),
    );
    expect(half.status).toBe(400);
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

  it('never reads the session of a call from another site, cookie and all', async () => {
    let read = 0;
    const d = deps();
    const guarded: CaptureRouteDeps = {
      ...d,
      session: () => {
        read += 1;
        return Promise.resolve(office.principal);
      },
    };
    const body = checkInBody(await upload('attendance_selfie', office.principal.id));
    for (const origin of ['https://elsewhere.example', 'http://localhost:3000.elsewhere.example']) {
      const response = await checkInRoute(
        post('/attendance/check-in', { origin }, body, {
          cookie: 'better-auth.session_token=a-signed-in-session',
          'sec-fetch-site': 'cross-site',
        }),
        guarded,
      );
      expect(response.status).toBe(403);
    }
    const claim = await expensesRoute(
      post('/expenses', { origin: 'null' }, await expenseBody(office.principal.id), {
        cookie: 'better-auth.session_token=a-signed-in-session',
      }),
      guarded,
    );
    expect(claim.status).toBe(403);
    expect(read).toBe(0);
    const [row] = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from attendance_events
                                 where id = ${body.id}`,
    );
    expect(row?.n).toBe(0);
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

describe('a body that does not say it is JSON (ASVS 13.1.5)', () => {
  it('is answered 415 by the check-in and the claim, recording nothing', async () => {
    const body = checkInBody(await upload('attendance_selfie', engineer.principal.id));
    const checkIn = await call(
      checkInRoute,
      post('/attendance/check-in', { bearer: engineer }, body, { 'content-type': 'text/plain' }),
    );
    const claim = await expenseBody(engineer.principal.id);
    const expense = await call(
      expensesRoute,
      post('/expenses', { bearer: engineer }, claim, {
        'content-type': 'application/x-www-form-urlencoded',
      }),
    );
    for (const answer of [checkIn, expense]) {
      expect(answer.status).toBe(415);
      expect(reasonOf(answer.body)).toBe('content_type_not_json');
    }
    const [row] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select (select count(*) from attendance_events where id = ${body.id})
             + (select count(*) from expense_claims where id = ${claim.id})::int as n`,
    );
    expect(Number(row?.n)).toBe(0);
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
    // The id sent with other lines is refused, never filed with a line dropped.
    const fewer = await call(
      expensesRoute,
      post('/expenses', { bearer: engineer }, { ...body, lines: body.lines.slice(0, 1) }),
    );
    expect(fewer.status).toBe(409);
    expect(reasonOf(fewer.body)).toBe('expense_claim_lines_differ');
  });

  it('refuses an id already used for a draft with other lines, and leaves the draft', async () => {
    const body = await expenseBody(engineer.principal.id);
    const [first] = body.lines;
    if (first === undefined) throw new Error('no line');
    await executeCommand(
      engineer.principal,
      { entityIds: [E], requestId: newId() },
      createExpenseClaim,
      { id: body.id, entityId: E, lines: [{ ...first, projectId: null }] },
    );
    const response = await call(expensesRoute, post('/expenses', { bearer: engineer }, body));
    expect(response.status).toBe(409);
    expect(reasonOf(response.body)).toBe('expense_claim_lines_differ');
    const [row] = await asMigrator(
      (m) => m<{ state: string; lines: number }[]>`
        select c.state, (select count(*)::int from expense_lines l where l.claim_id = c.id) as lines
          from expense_claims c where c.id = ${body.id}`,
    );
    expect(row).toEqual({ state: 'draft', lines: 1 });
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
      options: () => ({ drawnFor: undefined }),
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

describe('the selfies’ 90 days', () => {
  it('removes a selfie from the store once it is older than its days, and none sooner', async () => {
    const store = memoryFileStore(`f4-selfies-${testTag(8)}`);
    const id = newId();
    const key = `selfies/${id}`;
    await store.put(key, new Uint8Array([1, 2, 3]), 'image/jpeg');
    await asMigrator(
      (m) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                  sha256, status, created_by)
               values (${id}, ${E}, 'attendance_selfie', ${store.bucket}, ${key}, 'selfie.jpg',
                       'image/jpeg', 3, ${SHA}, 'ready', ${engineer.principal.id})`,
    );
    const day = 24 * 60 * 60 * 1000;
    const days = WORKSHOP_DEFAULTS.attendance.selfieDays;
    const sweep = (afterDays: number) =>
      expireSelfies({
        store,
        requestId: newId(),
        now: () => new Date(Date.now() + afterDays * day),
      });
    const early = await sweep(days - 1);
    expect(early.failures).toBe(0);
    expect(store.objects.has(key)).toBe(true);
    const due = await sweep(days + 1);
    expect(due.removed).toBe(1);
    expect(store.objects.has(key)).toBe(false);
    const [row] = await asMigrator(
      (m) => m<{ gone: boolean; kept: boolean }[]>`
        select deleted_at is not null as gone, true as kept from files where id = ${id}`,
    );
    expect(row).toEqual({ gone: true, kept: true });
    // Swept again, nothing more happens.
    expect((await sweep(days + 2)).removed).toBe(0);
  });
});

describe('the sync collections', () => {
  function syncDeps(): SyncRouteDeps {
    const d = deps();
    if (d.mobile === undefined) throw new Error('unreachable');
    return {
      ...d.mobile,
      executeOptions: (meta) => ({ drawnFor: undefined, client: meta.client ?? {} }),
    };
  }
  const bearer = (p: Phone, extra: Record<string, string> = {}) => ({
    authorization: `Bearer ${p.token}`,
    'x-app-version': APP,
    'x-forwarded-for': nextAddress(),
    ...extra,
  });

  async function pullAll(p: Phone) {
    const changes: SyncPullResponse['changes'] = [];
    let since: string | undefined;
    for (let page = 0; page < 50; page += 1) {
      const url = new URL(`${ISSUER}/api/v1/sync/pull`);
      if (since !== undefined) url.searchParams.set('since', since);
      const response = await syncPullRoute(new Request(url, { headers: bearer(p) }), syncDeps());
      expect(response.status).toBe(200);
      const body = SyncPullResponse.parse(await response.json());
      changes.push(...body.changes);
      since = body.nextCursor;
      if (!body.hasMore) return changes;
    }
    throw new Error('the pull never finished');
  }

  async function push(p: Phone, commands: unknown[]) {
    const response = await syncPushRoute(
      new Request(`${ISSUER}/api/v1/sync/push`, {
        method: 'POST',
        headers: bearer(p, {
          'content-type': 'application/json',
          'idempotency-key': crypto.randomUUID(),
        }),
        body: JSON.stringify({ commands }),
      }),
      syncDeps(),
    );
    expect(response.status).toBe(200);
    return SyncPushResponse.parse(await response.json()).results;
  }

  it('takes a check-in and a claim made offline once, and pulls back only the person’s claims', async () => {
    const p = await phone('field_engineer');
    const claimId = newId();
    const checkInId = newId();
    const lineId = newId();
    const receipt = await upload('expense_receipt', p.principal.id);
    const commands = [
      {
        id: checkInId,
        name: 'hr.attendance.check_in',
        input: checkInBody(await upload('attendance_selfie', p.principal.id), { id: checkInId }),
        idempotencyKey: crypto.randomUUID(),
        clientTime: new Date().toISOString(),
      },
      {
        id: claimId,
        name: 'finance.expense.claim.create',
        input: {
          id: claimId,
          entityId: E,
          lines: [
            {
              id: lineId,
              category: 'fuel',
              spentOn: '2026-03-02',
              amount: '410.00',
              description: 'Diesel for the visit',
              receiptFileId: receipt,
              projectId: null,
            },
          ],
        },
        idempotencyKey: crypto.randomUUID(),
        clientTime: new Date().toISOString(),
      },
      {
        id: claimId,
        name: 'finance.expense.claim.submit',
        input: { id: claimId, entityId: E },
        idempotencyKey: crypto.randomUUID(),
        clientTime: new Date().toISOString(),
      },
    ];
    const first = await push(p, commands);
    expect(first.map((r) => r.status)).toEqual(['applied', 'applied', 'applied']);
    // The same batch again after a lost answer: nothing runs twice.
    const again = await push(p, commands);
    expect(again.map((r) => r.status)).toEqual(['replayed', 'replayed', 'replayed']);
    const [counts] = await asMigrator(
      (m) => m<{ events: number; claims: number; lines: number }[]>`
        select (select count(*)::int from attendance_events where id = ${checkInId}) as events,
               (select count(*)::int from expense_claims where id = ${claimId}) as claims,
               (select count(*)::int from expense_lines where claim_id = ${claimId}) as lines`,
    );
    expect(counts).toEqual({ events: 1, claims: 1, lines: 1 });
    // A change to the submitted claim is the office's to refuse: a conflict with its record.
    const [late] = await push(p, [
      {
        id: claimId,
        name: 'finance.expense.claim.update',
        input: { id: claimId, entityId: E, lines: [] },
        idempotencyKey: crypto.randomUUID(),
        clientTime: new Date().toISOString(),
      },
    ]);
    expect(late).toMatchObject({ status: 'conflict', reason: 'state_changed' });
    expect(late?.status === 'conflict' ? late.server : null).toMatchObject({ state: 'submitted' });

    const changes = await pullAll(p);
    const claims = changes.filter((c) => c.collection === 'expense_claims');
    expect(claims.map((c) => c.id)).toEqual([claimId]);
    expect(claims[0]?.op === 'upsert' ? claims[0].record : null).toMatchObject({
      state: 'submitted',
      total: '410.00',
      lines: [{ id: lineId, receiptFileId: receipt }],
    });
    // Another person's phone holds none of these claims.
    const other = await pullAll(await phone('field_engineer'));
    expect(other.filter((c) => c.collection === 'expense_claims')).toEqual([]);
  });
});
