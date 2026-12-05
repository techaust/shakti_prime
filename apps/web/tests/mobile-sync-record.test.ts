import { newId, type ErrorCode, type SyncCommandResult } from '@shakti/contracts';
import { asMigrator, closeDb, createTestUser } from '@shakti/db/testing';
import { memoryKeyValue, memoryLogger } from '@shakti/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pushRefusedForNow, withSyncRecord, type SyncAnswer } from '../src/auth/mobile-sync-record';
import type { MobileRouteDeps } from '../src/auth/mobile-routes';
import { authDeviceStore } from '../src/auth/mobile-devices';
import { syncPullRoute, syncPushRoute } from '../src/sync/routes';
import {
  FIELD_ISSUER,
  fieldHeaders,
  fieldKeys,
  fieldMobileDeps,
  fieldSyncDeps,
  signInPhone,
  type FieldKeys,
  type SignedInPhone,
} from './support/field-phone';

// G4 point 3 (docs/runs/phase4/g4-phase4-exit.md): the mobile routes' front keeps how each phone's
// sync stands on its `mobile_devices` row (`withSyncRecord`, `DeviceStore.recordSync`): an answered
// call sets when it last synced and clears its failures, at most once a minute; a server failure,
// a throw or a push refused for now counts one more since the first; anything else is not counted;
// what the phone reports waiting (`x-field-status`) is kept on every answer, within the minute too;
// a phone signed out is left alone; and a record that cannot be kept never changes the answer.

let field: FieldKeys;
let userId: string;
let base = 0;

beforeAll(async () => {
  field = await fieldKeys();
  base = Date.now() + 5_000;
  const user = await createTestUser([{ entityId: 1, roleKey: 'field_engineer' }], {
    name: 'G4 sync record engineer',
  });
  userId = user.id;
});

afterAll(async () => {
  await closeDb();
});

interface SyncRow {
  lastSyncedAt: Date | null;
  failures: number;
  failingSince: Date | null;
  photos: number | null;
  oldestPhotoAt: Date | null;
  commands: number | null;
  reportedAt: Date | null;
}

async function rowOf(phone: SignedInPhone): Promise<SyncRow | undefined> {
  const [row] = await asMigrator(
    (m) => m<SyncRow[]>`
      select last_synced_at as "lastSyncedAt", sync_failures as failures,
             sync_failing_since as "failingSince", photos_waiting as photos,
             oldest_photo_at as "oldestPhotoAt", commands_waiting as commands,
             status_reported_at as "reportedAt"
        from mobile_devices where user_id = ${phone.userId} and device_id = ${phone.deviceId}`,
  );
  return row;
}

const phoneOf = () => signInPhone(field, { userId, roleKey: 'field_engineer', entityIds: [1] });

/** A call through the front at `now`, answered by `run`. */
function call(
  phone: SignedInPhone,
  deps: MobileRouteDeps,
  run: () => Promise<SyncAnswer>,
  status?: string,
): Promise<Response> {
  const request = new Request(`${FIELD_ISSUER}/api/v1/sync/pull`, {
    headers: fieldHeaders(phone.token, status === undefined ? {} : { 'x-field-status': status }),
  });
  return withSyncRecord(request, deps, 'sync.test_failed', () => run());
}

const answered = (status: number, refusedForNow?: boolean): (() => Promise<SyncAnswer>) => {
  return () =>
    Promise.resolve({
      response: Response.json({}, { status }),
      ...(refusedForNow === undefined ? {} : { refusedForNow }),
    });
};

/** A moment `seconds` after the suite began: within the phones' bearers' time. */
const at = (seconds: number) => new Date(base + seconds * 1000);

describe('the sync record on the phone (G4 point 3)', () => {
  it('keeps the real pull’s answer and what the phone reports waiting', async () => {
    const phone = await phoneOf();
    const now = at(0);
    const deps = fieldSyncDeps(field, memoryKeyValue(), memoryLogger(), { now: () => now });
    const response = await syncPullRoute(
      new Request(`${FIELD_ISSUER}/api/v1/sync/pull`, {
        headers: fieldHeaders(phone.token, {
          'x-field-status': 'photos=3; oldest=90; commands=12',
        }),
      }),
      deps,
    );
    expect(response.status).toBe(200);
    expect(await rowOf(phone)).toEqual({
      lastSyncedAt: now,
      failures: 0,
      failingSince: null,
      photos: 3,
      oldestPhotoAt: new Date(now.getTime() - 90 * 60_000),
      commands: 12,
      reportedAt: now,
    });
  });

  it('counts failures from the first, not refusals, and clears them on the next answer', async () => {
    const phone = await phoneOf();
    const keyValue = memoryKeyValue();
    const logger = memoryLogger();
    let now = at(10);
    const deps = fieldMobileDeps(field, keyValue, logger, { now: () => now });

    expect((await call(phone, deps, answered(200), 'photos=0; commands=4')).status).toBe(200);
    expect(await rowOf(phone)).toMatchObject({ lastSyncedAt: at(10), failures: 0, commands: 4 });
    // A second answer within the minute keeps its report, not its time.
    now = at(10.5);
    await call(phone, deps, answered(200), 'photos=0; commands=9');
    expect(await rowOf(phone)).toMatchObject({
      lastSyncedAt: at(10),
      commands: 9,
      reportedAt: at(10.5),
    });

    // A server failure, a throw and a push refused for now each count one more, from the first.
    now = at(11);
    expect((await call(phone, deps, answered(503))).status).toBe(503);
    expect(await rowOf(phone)).toMatchObject({ failures: 1, failingSince: at(11) });
    now = at(12);
    const thrown = await call(phone, deps, () => Promise.reject(new Error('the database stopped')));
    expect(thrown.status).toBe(500);
    now = at(13);
    expect((await call(phone, deps, answered(200, true))).status).toBe(200);
    expect(await rowOf(phone)).toMatchObject({
      lastSyncedAt: at(10),
      failures: 3,
      failingSince: at(11),
    });
    // A refusal for good, a conflict or a sign-in refusal is the person's or the app's: not counted.
    now = at(14);
    for (const status of [400, 403, 409, 422]) await call(phone, deps, answered(status));
    expect(await rowOf(phone)).toMatchObject({ failures: 3, failingSince: at(11) });

    // The first answer after a failure is kept, though within the minute of the last one kept.
    now = at(14.5);
    await call(phone, deps, answered(200));
    expect(await rowOf(phone)).toMatchObject({
      lastSyncedAt: at(14.5),
      failures: 0,
      failingSince: null,
    });
  });

  it('keeps the last report of a sync’s pull, push and pull inside one minute', async () => {
    const phone = await phoneOf();
    let now = at(30);
    const deps = fieldSyncDeps(field, memoryKeyValue(), memoryLogger(), { now: () => now });
    const pull = (status: string) =>
      syncPullRoute(
        new Request(`${FIELD_ISSUER}/api/v1/sync/pull`, {
          headers: fieldHeaders(phone.token, { 'x-field-status': status }),
        }),
        deps,
      );
    // The pull before the push: three changes and a photo wait on the phone.
    expect((await pull('photos=1; oldest=4; commands=3')).status).toBe(200);
    expect(await rowOf(phone)).toMatchObject({ lastSyncedAt: at(30), commands: 3, photos: 1 });
    // The push, as the app sends it (no report on a push): a step of a project not the phone's,
    // answered for good, which is the person's to act on and changes nothing recorded.
    now = at(32);
    const project = newId();
    const pushed = await syncPushRoute(
      new Request(`${FIELD_ISSUER}/api/v1/sync/push`, {
        method: 'POST',
        headers: fieldHeaders(phone.token, {
          'content-type': 'application/json',
          'idempotency-key': crypto.randomUUID(),
        }),
        body: JSON.stringify({
          commands: [
            {
              id: newId(),
              name: 'projects.milestone.complete',
              input: { entityId: 1, projectId: project, milestoneKey: 'survey' },
              idempotencyKey: crypto.randomUUID(),
              clientTime: at(31).toISOString(),
            },
          ],
        }),
      }),
      deps,
    );
    expect(pushed.status).toBe(200);
    expect(await rowOf(phone)).toMatchObject({ lastSyncedAt: at(30), commands: 3 });
    // The pull after it, inside the minute: nothing waits now, and Phones says so.
    now = at(34);
    expect((await pull('photos=0; commands=0')).status).toBe(200);
    expect(await rowOf(phone)).toEqual({
      lastSyncedAt: at(30),
      failures: 0,
      failingSince: null,
      photos: 0,
      oldestPhotoAt: null,
      commands: 0,
      reportedAt: at(34),
    });
  });

  it('leaves a phone signed out as it was', async () => {
    const phone = await phoneOf();
    await asMigrator(
      (m) => m`update mobile_devices set revoked_at = now(), revoked_reason = 'signed_out'
                where user_id = ${phone.userId} and device_id = ${phone.deviceId}`,
    );
    await authDeviceStore.recordSync(phone.userId, phone.deviceId, { outcome: 'failed' }, at(20));
    for (const outcome of ['synced', 'answered'] as const) {
      await authDeviceStore.recordSync(
        phone.userId,
        phone.deviceId,
        { outcome, status: { photos: 1, oldestPhotoMinutes: 5, commands: 0 } },
        at(21),
      );
    }
    expect(await rowOf(phone)).toEqual({
      lastSyncedAt: null,
      failures: 0,
      failingSince: null,
      photos: null,
      oldestPhotoAt: null,
      commands: null,
      reportedAt: null,
    });
  });

  it('answers as the route did when the record cannot be kept, and logs it', async () => {
    const phone = await phoneOf();
    const logger = memoryLogger();
    const deps = fieldMobileDeps(field, memoryKeyValue(), logger, {
      devices: {
        ...authDeviceStore,
        recordSync: () => Promise.reject(new Error('the auth database stopped')),
      },
    });
    const response = await call(phone, deps, answered(200));
    expect(response.status).toBe(200);
    expect(logger.entries.map((e) => e.event)).toContain('mobile.sync_not_recorded');
    expect(await rowOf(phone)).toMatchObject({ lastSyncedAt: null, failures: 0 });
  });
});

describe('a push refused for now (pushRefusedForNow)', () => {
  const ran: SyncCommandResult = {
    idempotencyKey: newId(),
    id: newId(),
    status: 'applied',
    output: {},
  };
  const rejected = (code: ErrorCode, reason?: string): SyncCommandResult => ({
    idempotencyKey: newId(),
    id: newId(),
    status: 'rejected',
    error: { code, ...(reason === undefined ? {} : { reason }) },
  });

  it('is one whose first command could not get through just then', () => {
    expect(pushRefusedForNow([rejected('internal')])).toBe(true);
    expect(pushRefusedForNow([rejected('integration_unavailable'), ran])).toBe(true);
    expect(pushRefusedForNow([rejected('conflict', 'concurrent_change')])).toBe(true);
  });

  it('is not one whose first command ran, or was refused for good', () => {
    expect(pushRefusedForNow([])).toBe(false);
    expect(pushRefusedForNow([ran, rejected('internal')])).toBe(false);
    expect(pushRefusedForNow([rejected('forbidden')])).toBe(false);
    expect(pushRefusedForNow([rejected('validation_failed')])).toBe(false);
  });
});
