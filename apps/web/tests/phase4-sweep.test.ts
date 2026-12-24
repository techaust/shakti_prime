import { ErrorEnvelope, SYNC_COLLECTIONS, type SyncChange } from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import { closeOutboxDb } from '@shakti/db/outbox';
import { asMigrator, closeDb, forbiddenFields } from '@shakti/db/testing';
import { memoryKeyValue, memoryLogger, SYNC_REGISTRY } from '@shakti/domain';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as remindersPost } from '../src/app/api/v1/workers/projects/reminders/route';
import { authDeviceStore } from '../src/auth/mobile-devices';
import { mobilePushTokenRoute } from '../src/auth/mobile-push-token';
import {
  meRoute,
  mobileCheckRoute,
  mobileRefreshRoute,
  mobileSecondFactorRoute,
  mobileRevokeRoute,
  mobileTokenRoute,
} from '../src/auth/mobile-routes';
import { checkInRoute, expensesRoute, type CaptureRouteDeps } from '../src/field-capture/routes';
import { completeRoute, presignRoute, type FileRouteDeps } from '../src/files/routes';
import { syncPullRoute, syncPushRoute } from '../src/sync/routes';
import { fieldFixture, type FieldFixture, type FieldJob } from './support/field-fixture';
import {
  bearerFor,
  FIELD_APP_VERSION,
  FIELD_ISSUER,
  FIELD_OLD_APP_VERSION,
  fieldAddress,
  fieldHeaders,
  fieldKeys,
  fieldMobileDeps,
  fieldSyncDeps,
  FieldPhone,
  signInPhone,
  type FieldKeys,
  type SignedInPhone,
} from './support/field-phone';

// G4's Phase 4 isolation sweep, the routes' part (docs/runs/phase4/g4-phase4-exit.md point 1;
// SECURITY §11 items 1 and 2): every Phase 4 route under auth/mobile, me, sync, attendance,
// expenses, workers/projects and the bearer paths of files, called through its real front with a
// missing bearer, another person's, a forged one, a phone signed out and an app below the
// minimum version (a worker route without QStash's signature), each answered with an error and
// no record; and every sync collection pulled through the real route by a Field Engineer on one
// project, holding nothing of a project they are not on, of another company, a cost or an
// identity number's digits. The tables, views and definers are packages/db's sweep, the commands
// and queries packages/domain's. Company 2; company 1 is the other one.

const E = 2;
const keyValue = memoryKeyValue();
const logger = memoryLogger();
let field: FieldKeys;
let fx: FieldFixture;
let other: FieldFixture;

const mobile = () => fieldMobileDeps(field, keyValue, logger);
const capture = (): CaptureRouteDeps => ({
  mobile: mobile(),
  session: () => Promise.resolve(undefined),
  env: field.env as NodeJS.ProcessEnv,
  options: () => ({}),
});
const files = (): FileRouteDeps => ({
  principal: () => Promise.resolve(undefined),
  mobile: mobile(),
  keyValue,
  presign: () => Promise.reject(new Error('a refused call never reaches the upload')),
  complete: () => Promise.reject(new Error('a refused call never reaches the upload')),
  options: () => ({}),
  env: field.env as NodeJS.ProcessEnv,
});

type RouteKind = 'bearer' | 'token' | 'refresh' | 'worker';

interface RouteSpec {
  kind: RouteKind;
  /** The function the route file hands the request to: the file must name it. */
  handler: string;
  method: 'GET' | 'POST';
  call: (request: Request) => Promise<Response>;
  /** The body a valid call would carry, so the front alone refuses. */
  body?: unknown;
}

/** Every Phase 4 route file, by its path under `app/api/v1`. */
const ROUTES: Readonly<Record<string, RouteSpec>> = {
  'auth/mobile/token/route.ts': {
    kind: 'token',
    handler: 'mobileTokenRoute',
    method: 'POST',
    call: (r) => mobileTokenRoute(r, mobile()),
  },
  'auth/mobile/refresh/route.ts': {
    kind: 'refresh',
    handler: 'mobileRefreshRoute',
    method: 'POST',
    call: (r) => mobileRefreshRoute(r, mobile()),
  },
  'auth/mobile/second-factor/route.ts': {
    kind: 'refresh',
    handler: 'mobileSecondFactorRoute',
    method: 'POST',
    call: (r) => mobileSecondFactorRoute(r, mobile()),
  },
  'auth/mobile/check/route.ts': {
    kind: 'refresh',
    handler: 'mobileCheckRoute',
    method: 'POST',
    call: (r) => mobileCheckRoute(r, mobile()),
  },
  'auth/mobile/revoke/route.ts': {
    kind: 'bearer',
    handler: 'mobileRevokeRoute',
    method: 'POST',
    call: (r) => mobileRevokeRoute(r, mobile()),
    body: {},
  },
  'auth/mobile/push-token/route.ts': {
    kind: 'bearer',
    handler: 'mobilePushTokenRoute',
    method: 'POST',
    call: (r) => mobilePushTokenRoute(r, mobile()),
    body: { pushToken: null },
  },
  'me/route.ts': {
    kind: 'bearer',
    handler: 'meRoute',
    method: 'GET',
    call: (r) => meRoute(r, mobile()),
  },
  'sync/pull/route.ts': {
    kind: 'bearer',
    handler: 'syncPullRoute',
    method: 'GET',
    call: (r) => syncPullRoute(r, fieldSyncDeps(field, keyValue, logger)),
  },
  'sync/push/route.ts': {
    kind: 'bearer',
    handler: 'syncPushRoute',
    method: 'POST',
    call: (r) => syncPushRoute(r, fieldSyncDeps(field, keyValue, logger)),
    body: { commands: [] },
  },
  'attendance/check-in/route.ts': {
    kind: 'bearer',
    handler: 'checkInRoute',
    method: 'POST',
    call: (r) => checkInRoute(r, capture()),
    body: {},
  },
  'expenses/route.ts': {
    kind: 'bearer',
    handler: 'expensesRoute',
    method: 'POST',
    call: (r) => expensesRoute(r, capture()),
    body: {},
  },
  'files/presign/route.ts': {
    kind: 'bearer',
    handler: 'presignRoute',
    method: 'POST',
    call: (r) => presignRoute(r, files()),
    body: {},
  },
  'files/[id]/complete/route.ts': {
    kind: 'bearer',
    handler: 'completeRoute',
    method: 'POST',
    call: (r) => completeRoute(r, { id: '01990000-0000-7000-8000-00000000f001' }, files()),
    body: { purpose: 'attendance_selfie' },
  },
  'workers/projects/reminders/route.ts': {
    kind: 'worker',
    handler: 'nightlyWorkerRoute',
    method: 'POST',
    call: (r) => remindersPost(r),
    body: {},
  },
};

/** Route files under the swept folders that are not Phase 4's bearer paths, with the reason. */
const NOT_SWEPT: Readonly<Record<string, string>> = {
  // The local file store's own address, signed per upload for this machine only (Phase 1).
  'files/local/[token]/route.ts': 'the development store, no bearer',
};

const SWEPT_FOLDERS = [
  'auth/mobile',
  'me',
  'sync',
  'attendance',
  'expenses',
  'workers/projects',
  'files',
];
const API = join(import.meta.dirname, '../src/app/api/v1');

function routeFiles(folder: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name === 'route.ts') out.push(relative(API, path).split('\\').join('/'));
    }
  };
  walk(join(API, folder));
  return out;
}

let people: {
  engineer: SignedInPhone;
  stranger: SignedInPhone;
  signedOut: SignedInPhone;
};

const QSTASH_ENV = ['QSTASH_TOKEN', 'QSTASH_CURRENT_SIGNING_KEY', 'QSTASH_NEXT_SIGNING_KEY'];
const saved = new Map<string, string | undefined>();
beforeEach(() => {
  for (const name of [...QSTASH_ENV, 'BETTER_AUTH_URL']) saved.set(name, process.env[name]);
  // Low-entropy phrases, so the secret scan never mistakes them for keys (CLAUDE.md).
  process.env.QSTASH_TOKEN = 'phase4-sweep-test-token';
  process.env.QSTASH_CURRENT_SIGNING_KEY = 'phase4-sweep-test-current-signing-key';
  process.env.QSTASH_NEXT_SIGNING_KEY = 'phase4-sweep-test-next-signing-key';
  process.env.BETTER_AUTH_URL = FIELD_ISSUER;
});
afterEach(() => {
  for (const [name, value] of saved) {
    if (value === undefined) Reflect.deleteProperty(process.env, name);
    else process.env[name] = value;
  }
});

beforeAll(async () => {
  field = await fieldKeys();
  fx = await fieldFixture('01990000-0000-7000-8000-0000e4', E);
  other = await fieldFixture('01990000-0000-7000-8000-0000e5', 1);
  const sign = async (name: string) => {
    const { userId } = await fx.person('field_engineer', name);
    return signInPhone(field, { userId, roleKey: 'field_engineer', entityIds: [E] });
  };
  people = {
    engineer: await sign('G4 sweep engineer'),
    stranger: await sign('G4 sweep stranger'),
    signedOut: await sign('G4 sweep signed out'),
  };
  await authDeviceStore.signOut(
    people.signedOut.userId,
    people.signedOut.deviceId,
    'signed_out',
    new Date(),
  );
});

afterAll(async () => {
  // The scheduling board and the slot finder read a company's first 200 engineers, so this file's
  // leave the company, and are never removed themselves: the audit trail names them.
  await asMigrator(
    (m) => m`delete from user_entity_roles where entity_id = ${E} and user_id in
               (select id from users where name in ('G4 sweep engineer', 'G4 sweep stranger',
                 'G4 sweep signed out'))`,
  );
  // Either is unset when the set-up failed before it.
  await (fx as FieldFixture | undefined)?.remove();
  await (other as FieldFixture | undefined)?.remove();
  await closeOutboxDb();
  await closeAuthDb();
  await closeDb();
});

describe('the sweep covers every Phase 4 route and sync collection (completeness guards)', () => {
  it('lists every route file under the Phase 4 folders, each handing the request to its handler', () => {
    const found = SWEPT_FOLDERS.flatMap(routeFiles).sort();
    expect(found).toEqual([...Object.keys(ROUTES), ...Object.keys(NOT_SWEPT)].sort());
    for (const [path, spec] of Object.entries(ROUTES)) {
      const source = readFileSync(join(API, path), 'utf8');
      expect({ path, names: source.includes(`${spec.handler}(`) }).toEqual({ path, names: true });
      expect({
        path,
        method:
          source.includes(`export const ${spec.method}`) ||
          source.includes(`function ${spec.method}(`),
      }).toEqual({
        path,
        method: true,
      });
    }
  });

  it('lists every collection of SYNC_REGISTRY, which the contract names', () => {
    expect(SYNC_REGISTRY.map((c) => c.collection).sort()).toEqual(Object.keys(COLLECTIONS).sort());
    for (const collection of Object.keys(COLLECTIONS)) {
      expect(SYNC_COLLECTIONS as readonly string[]).toContain(collection);
    }
  });
});

/** A request to the route with the given headers, carrying its valid body. */
function requestTo(path: string, spec: RouteSpec, headers: Record<string, string>): Request {
  const url = `${FIELD_ISSUER}/api/v1/${path.replace('/route.ts', '').replace('[id]', '01990000-0000-7000-8000-00000000f001')}`;
  return new Request(url, {
    method: spec.method,
    headers: {
      'content-type': 'application/json',
      'idempotency-key': crypto.randomUUID(),
      ...headers,
    },
    ...(spec.method === 'GET' ? {} : { body: JSON.stringify(spec.body ?? {}) }),
  });
}

/** The answer is an error envelope and nothing else: no record of any kind. */
async function refusedWithNoRecord(response: Response, path: string, label: string) {
  const body: unknown = await response.json();
  const envelope = ErrorEnvelope.safeParse(body);
  expect({ path, label, envelope: envelope.success }).toEqual({ path, label, envelope: true });
  expect({ path, label, keys: Object.keys(body as object) }).toEqual({
    path,
    label,
    keys: ['error'],
  });
  return envelope.success ? envelope.data.error : undefined;
}

describe('every Phase 4 bearer route refuses a caller it does not know, with no record', () => {
  const bearerRoutes = Object.entries(ROUTES).filter(([, s]) => s.kind === 'bearer');

  it('a missing bearer', async () => {
    for (const [path, spec] of bearerRoutes) {
      const response = await spec.call(requestTo(path, spec, fieldHeaders(null)));
      expect({ path, status: [401, 403].includes(response.status) }).toEqual({
        path,
        status: true,
      });
      await refusedWithNoRecord(response, path, 'missing');
    }
  });

  it("another person's bearer: a token for one person naming another's phone", async () => {
    const token = await bearerFor(field, {
      userId: people.stranger.userId,
      deviceId: people.engineer.deviceId,
      roleKey: 'field_engineer',
      entityIds: [E],
    });
    for (const [path, spec] of bearerRoutes) {
      const response = await spec.call(requestTo(path, spec, fieldHeaders(token)));
      expect({ path, status: response.status }).toEqual({ path, status: 401 });
      await refusedWithNoRecord(response, path, 'foreign');
    }
  });

  it('a bearer signed with another key pair', async () => {
    const forger = await fieldKeys();
    const token = await bearerFor(forger, {
      userId: people.engineer.userId,
      deviceId: people.engineer.deviceId,
      roleKey: 'field_engineer',
      entityIds: [E],
    });
    for (const [path, spec] of bearerRoutes) {
      const response = await spec.call(requestTo(path, spec, fieldHeaders(token)));
      expect({ path, status: response.status }).toEqual({ path, status: 401 });
      await refusedWithNoRecord(response, path, 'forged');
    }
  });

  it('a phone signed out', async () => {
    for (const [path, spec] of bearerRoutes) {
      const response = await spec.call(requestTo(path, spec, fieldHeaders(people.signedOut.token)));
      expect({ path, status: response.status }).toEqual({ path, status: 401 });
      await refusedWithNoRecord(response, path, 'signed out');
    }
  });

  it('an app below the minimum version, its bearer valid', async () => {
    for (const [path, spec] of bearerRoutes) {
      const response = await spec.call(
        requestTo(
          path,
          spec,
          fieldHeaders(people.engineer.token, { 'x-app-version': FIELD_OLD_APP_VERSION }),
        ),
      );
      expect({ path, status: response.status }).toEqual({ path, status: 403 });
      const error = await refusedWithNoRecord(response, path, 'old app');
      expect({ path, reason: error?.details?.reason }).toEqual({
        path,
        reason: 'app_update_required',
      });
    }
  });
});

describe('the sign-in and refresh routes, and the reminders worker', () => {
  const spec = (path: string): RouteSpec => {
    const found = ROUTES[path];
    if (found === undefined) throw new Error(path);
    return found;
  };

  it('signs in no app below the minimum version, and nobody without their password', async () => {
    const path = 'auth/mobile/token/route.ts';
    const old = await spec(path).call(
      requestTo(path, spec(path), {
        'x-app-version': FIELD_OLD_APP_VERSION,
        'x-forwarded-for': fieldAddress(),
      }),
    );
    expect(old.status).toBe(403);
    await refusedWithNoRecord(old, path, 'old app');
    const empty = await spec(path).call(
      requestTo(path, spec(path), {
        'x-app-version': FIELD_APP_VERSION,
        'x-forwarded-for': fieldAddress(),
      }),
    );
    expect(empty.status).toBe(400);
    await refusedWithNoRecord(empty, path, 'no password');
  });

  it("refreshes no phone signed out, no other phone's token and no app below the minimum", async () => {
    const path = 'auth/mobile/refresh/route.ts';
    const refresh = (phone: SignedInPhone, deviceId: string, version = FIELD_APP_VERSION) =>
      spec(path).call(
        new Request(`${FIELD_ISSUER}/api/v1/auth/mobile/refresh`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-app-version': version,
            'x-forwarded-for': fieldAddress(),
          },
          body: JSON.stringify({
            refreshToken: phone.refreshToken,
            deviceId,
            appVersion: version,
          }),
        }),
      );
    const signedOut = await refresh(people.signedOut, people.signedOut.deviceId);
    expect(signedOut.status).toBe(401);
    await refusedWithNoRecord(signedOut, path, 'signed out');
    const crossed = await refresh(people.stranger, people.engineer.deviceId);
    expect(crossed.status).toBe(401);
    await refusedWithNoRecord(crossed, path, 'other phone');
    const old = await refresh(people.engineer, people.engineer.deviceId, FIELD_OLD_APP_VERSION);
    expect(old.status).toBe(403);
    await refusedWithNoRecord(old, path, 'old app');
  });

  it('checks no code for a phone signed out, a person with no app or an app below the minimum', async () => {
    const path = 'auth/mobile/second-factor/route.ts';
    const codeAgain = (phone: SignedInPhone, deviceId: string, version = FIELD_APP_VERSION) =>
      spec(path).call(
        new Request(`${FIELD_ISSUER}/api/v1/auth/mobile/second-factor`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-app-version': version,
            'x-forwarded-for': fieldAddress(),
          },
          body: JSON.stringify({
            refreshToken: phone.refreshToken,
            deviceId,
            appVersion: version,
            totpCode: '123456',
          }),
        }),
      );
    const signedOut = await codeAgain(people.signedOut, people.signedOut.deviceId);
    expect(signedOut.status).toBe(401);
    await refusedWithNoRecord(signedOut, path, 'signed out');
    const noApp = await codeAgain(people.engineer, people.engineer.deviceId);
    expect(noApp.status).toBe(400);
    await refusedWithNoRecord(noApp, path, 'no app');
    const old = await codeAgain(people.engineer, people.engineer.deviceId, FIELD_OLD_APP_VERSION);
    expect(old.status).toBe(403);
    await refusedWithNoRecord(old, path, 'old app');
  });

  it('tells a phone that asks two things and no more, an app below the minimum too (fu-phone-empty)', async () => {
    const path = 'auth/mobile/check/route.ts';
    const check = async (phone: SignedInPhone, deviceId: string, version = FIELD_APP_VERSION) => {
      const response = await spec(path).call(
        new Request(`${FIELD_ISSUER}/api/v1/auth/mobile/check`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-app-version': version,
            'x-forwarded-for': fieldAddress(),
          },
          body: JSON.stringify({
            refreshToken: phone.refreshToken,
            deviceId,
            appVersion: version,
          }),
        }),
      );
      expect(response.status).toBe(200);
      return (await response.json()) as unknown;
    };
    const signedOut = { ended: true, empty: false };
    const nothing = { ended: false, empty: false };
    expect(await check(people.signedOut, people.signedOut.deviceId)).toEqual(signedOut);
    expect(await check(people.signedOut, people.signedOut.deviceId, FIELD_OLD_APP_VERSION)).toEqual(
      signedOut,
    );
    expect(await check(people.engineer, people.engineer.deviceId)).toEqual(nothing);
    expect(await check(people.stranger, people.engineer.deviceId)).toEqual(nothing);
    expect(await check(people.signedOut, people.engineer.deviceId)).toEqual(nothing);
  });

  it('runs no reminders for a call without QStash’s signature', async () => {
    const path = 'workers/projects/reminders/route.ts';
    const response = await spec(path).call(requestTo(path, spec(path), {}));
    expect(response.status).toBe(401);
    expect((await refusedWithNoRecord(response, path, 'unsigned'))?.code).toBe('unauthorized');
  });
});

/** Every sync collection, with the scope its records keep (the registry's `scope`, in short). */
const COLLECTIONS: Readonly<Record<string, string>> = {
  reference: "the company's reference lists, no person's or customer's record",
  projects: 'the projects the person is on',
  project_milestones: "the steps of the person's projects",
  customer_sites: "the sites of the person's projects",
  attendance_sites: "the person's own company's places to check in",
  attendance_events: "the person's own check-ins of today and yesterday",
  expense_claims: "the person's own claims",
  schedule_slots: "the person's own confirmed visits",
  checklists: "the company's published checklists",
  qc_inspections: "the inspections of the person's projects",
  surveys: "the surveys of the person's projects",
  survey_photos: "the photos of the surveys of the person's projects",
  material_issues: "the deliveries to the person's projects",
};

/** Keys that carry a cost or an identity number's digits: no sync record names one. */
const FORBIDDEN_KEYS = ['rate', 'unitCost', 'cost', 'costs', 'margin', 'lastFour', 'last4'];

describe('every sync collection through the real pull, as a Field Engineer on one project', () => {
  let mine: FieldJob;
  let notMine: FieldJob;
  let otherCompany: FieldJob;
  let changes: SyncChange[];

  beforeAll(async () => {
    const steps = ['survey', fx.qcStep, 'dispatch', 'handover'];
    const engineer = people.engineer.userId;
    const stranger = people.stranger.userId;
    mine = await fx.job({ assignees: [engineer], steps });
    notMine = await fx.job({ assignees: [stranger], steps });
    otherCompany = await other.job({ assignees: [], steps });
    await fx.checklist(1);
    for (const job of [mine, notMine]) {
      const who = job === mine ? engineer : stranger;
      await fx.visit(job, 'survey', who, 'confirmed');
      await fx.survey(job, who);
      await fx.inTransit(job);
    }
    // The other company's own visit, survey and delivery, of its own office person.
    await other.visit(otherCompany, 'survey', other.office.id, 'confirmed');
    await other.survey(otherCompany, other.office.id);
    await other.inTransit(otherCompany);
    changes = await new FieldPhone(people.engineer, () =>
      fieldSyncDeps(field, keyValue, logger),
    ).pull();
  });

  it('holds the person’s own project, its steps, site, visit, survey and delivery', () => {
    const ids = new Set(changes.map((c) => c.id));
    expect(ids.has(mine.id)).toBe(true);
    for (const step of Object.values(mine.steps)) expect(ids.has(step)).toBe(true);
    expect(ids.has(mine.siteId)).toBe(true);
    const collections = new Set(changes.map((c) => c.collection));
    for (const c of ['projects', 'project_milestones', 'schedule_slots', 'surveys']) {
      expect(collections.has(c as SyncChange['collection'])).toBe(true);
    }
  });

  it('holds nothing of a project the person is not on, nor of another company', () => {
    const records = [notMine, otherCompany].flatMap((job) => [
      job.id,
      job.orderId,
      job.accountId,
      job.siteId,
      ...Object.values(job.steps),
    ]);
    expect(forbiddenFields(changes, { texts: records })).toEqual([]);
    for (const change of changes) {
      expect(Object.keys(COLLECTIONS)).toContain(change.collection);
    }
  });

  it('carries no cost and no identity number’s digits in any record', () => {
    expect(forbiddenFields(changes, { keys: FORBIDDEN_KEYS })).toEqual([]);
  });
});
