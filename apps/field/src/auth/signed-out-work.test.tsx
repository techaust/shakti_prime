import logger from '@nozbe/watermelondb/utils/common/logger';
import type { Database } from '@nozbe/watermelondb';
import { act, render, waitFor } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { draftsKey, LEFT_DRAFTS_MS, noteDraftsOf } from '../capture/draft-people';
import { closeDrafts } from '../capture/drafts';
import { devicePhotoFiles } from '../jobs/photo-files';
import { startAlerts } from '../push/alerts';
import { createSyncEngine, forgetRecords, type SyncEngine } from '../sync/engine';
import { OFFLINE_RETRY_MS } from '../sync/loop';
import type { PhotoModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import { sessionTransport } from '../sync/sync-context';
import { fakeApi, no, ok, tokenPair } from '../test/fake-api';
import {
  ENTITY,
  fakeOffice,
  milestoneRecord,
  officeId,
  projectRecord,
  siteRecord,
} from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import type { Api } from './api';
import { createSession, PIN_TRIES, type Session } from './session';
import { SessionProvider } from './session-context';
import { signedOutWork, useSignedOutWork } from './signed-out-work';
import { tokenStore } from './token-store';

// What leaves the phone at a sign-out and what stays, by each way it ends (docs/07-security.md §2,
// Mobile), on the phone's own store: the records pulled from the office leave, the work the office
// has not seen stays under its person, and the Firebase token is dropped, whenever the signal is
// lost, the app closed or someone else signs in meanwhile.

logger.silence();
interface MockAlerts {
  permission: { granted: boolean; canAskAgain: boolean; status: string };
  token: string | undefined;
  dropped: number;
  shown: number;
  dropFails: string | undefined;
  dropAfter: Promise<void> | undefined;
}
const alerts = (Notifications as unknown as { __alerts: MockAlerts }).__alerts;
const values = (SecureStore as unknown as { __values: Map<string, string> }).__values;
const FIRST = 'first@shaktisupreme.in';
const SECOND = 'second@shaktisupreme.in';
const PASSWORD = 'monsoon pump 2026 river';
const NO_SIGNAL = 'E_UNREGISTER_FOR_NOTIFICATIONS_FAILED';
const PULLED = [SYNC_TABLES.projects, SYNC_TABLES.customerSites, SYNC_TABLES.projectMilestones];
let n = 0;

beforeEach(() => {
  values.clear();
  alerts.permission = { granted: true, canAskAgain: true, status: 'granted' };
  alerts.token = 'fcm-token-of-this-phone';
  alerts.dropped = 0;
  alerts.shown = 0;
  alerts.dropFails = undefined;
  alerts.dropAfter = undefined;
  jest.clearAllMocks();
});

const rows = (database: Database, table: string) => database.get(table).query().fetchCount();
const pulled = async (database: Database) =>
  (await Promise.all(PULLED.map((table) => rows(database, table)))).reduce((a, b) => a + b, 0);

/** A phone signed in, synced, with a step, a photo and a signature made with no signal. */
async function workingPhone(api = fakeApi(), office = fakeOffice()) {
  n += 1;
  const siteId = officeId();
  const projectId = officeId();
  const stepId = officeId();
  office.put('customer_sites', siteId, siteRecord(officeId()));
  office.put('projects', projectId, projectRecord(siteId));
  office.put('project_milestones', stepId, milestoneRecord(projectId, 1));
  const database = memoryDatabase(`signed-out-${String(n)}`);
  const engineOf = (owner: string) =>
    createSyncEngine(database, office.transport(), { now: office.now, owner });
  const session = createSession(api as unknown as Api, undefined, {
    pause: () => Promise.resolve(),
  });
  await session.signIn(FIRST, PASSWORD);
  await session.choosePin('2468');
  const engine = engineOf(FIRST);
  expect(await engine.syncOnce()).toMatchObject({ kind: 'done' });
  expect(await pulled(database)).toBe(3);
  await keepWork(engine, { projectId, stepId });
  await startAlerts({ sendToken: () => ok({ registered: true }) });
  return { api, office, database, engineOf, engine, session, projectId, stepId };
}

const PHOTO = {
  purpose: 'signature',
  entityId: ENTITY,
  uri: 'file:///documents/photos/site.jpg',
  name: 'site.jpg',
  contentType: 'image/jpeg',
  size: 90_000,
  sha256: 'f'.repeat(64),
  takenAt: '2026-11-28T04:30:00.000Z',
} as const;

async function keepWork(engine: SyncEngine, job: { projectId: string; stepId: string }) {
  const photo = await engine.addPhoto(PHOTO);
  await engine.database.write(() =>
    engine.database.get(SYNC_TABLES.signatures).create((row) => {
      row._setRaw('owner', FIRST);
      row._setRaw('project_id', job.projectId);
      row._setRaw('signer_name', 'Mohan Lal');
      row._setRaw('photo_id', photo);
      row._setRaw('recorded_at', '2026-11-28T04:31:00.000Z');
    }),
  );
  await engine.enqueue({
    recordId: job.stepId,
    collection: 'project_milestones',
    name: 'projects.milestone.complete',
    input: { entityId: ENTITY, projectId: job.projectId, milestoneKey: 'step_1' },
  });
}

/** The work the office has not seen: a change, its photo and the signature. */
const kept = async (database: Database) => [
  await rows(database, SYNC_TABLES.outbox),
  await rows(database, SYNC_TABLES.photos),
  await rows(database, SYNC_TABLES.signatures),
];

const WAYS: Readonly<Record<string, (session: Session) => Promise<unknown>>> = {
  'the person’s own Sign out': (s) => s.signOut(),
  'signed out by the office': (s) => s.refused('device_revoked'),
  'too many wrong PINs': async (s) => {
    for (let tries = 0; tries < PIN_TRIES; tries += 1) await s.unlockWithPin('1111');
  },
};

describe('a phone signed out', () => {
  for (const [way, end] of Object.entries(WAYS)) {
    it(`${way}: the pulled records leave, the unsent work stays for its person alone`, async () => {
      const { office, database, engineOf, session, stepId } = await workingPhone();
      await end(session);
      expect(session.getState()).toMatchObject({ status: 'signedOut' });
      expect(await signedOutWork(session, database)).toEqual({ kind: 'done' });
      expect(await pulled(database)).toBe(0);
      expect(await kept(database)).toEqual([1, 1, 1]);
      expect(alerts.dropped).toBe(1);

      // Someone else signs in: they see none of it, and nothing of it is sent as theirs.
      const second = engineOf(SECOND);
      expect(await second.syncOnce()).toMatchObject({ kind: 'done', sent: 0 });
      expect(second.getStatus()).toMatchObject({ waiting: 0, othersWaiting: 1 });
      expect(await second.waitingCommands()).toEqual([]);
      expect(await kept(database)).toEqual([1, 1, 1]);
      await forgetRecords(database);

      // The first person signs in again: their records come back, and their work goes.
      const again = engineOf(FIRST);
      expect(await again.syncOnce()).toMatchObject({ kind: 'done', sent: 1 });
      expect(await pulled(database)).toBe(3);
      expect(office.effects.map((e) => e.recordId)).toEqual([stepId]);
    });
  }

  it('goes on trying until the records are off the phone', async () => {
    const { database, session } = await workingPhone();
    await session.signOut();
    const write = jest
      .spyOn(database, 'write')
      .mockImplementation(() => Promise.reject(new Error('the store is busy')));
    // Neither done nor silent: it is tried again as with no signal, and the rest is done.
    expect(await signedOutWork(session, database)).toEqual({ kind: 'offline' });
    expect(await tokenStore.owedSignOut()).toBeNull();
    expect(await pulled(database)).toBe(3);
    write.mockRestore();
    expect(await signedOutWork(session, database)).toEqual({ kind: 'done' });
    expect(await pulled(database)).toBe(0);
  });

  it('takes down the alerts the phone still shows', async () => {
    const { database, session } = await workingPhone();
    alerts.shown = 2;
    alerts.dropFails = NO_SIGNAL;
    await session.signOut();
    await signedOutWork(session, database);
    expect(alerts.shown).toBe(0);
  });

  it('takes the unsaved forms of a person signed out for 30 days, with their photo files', async () => {
    const { database, engine, session } = await workingPhone();
    const [photo] = await database.get<PhotoModel>(SYNC_TABLES.photos).query().fetch();
    const taken = await engine.addPhoto({ ...PHOTO, uri: 'file:///documents/photos/meter.jpg' });
    await database.write(async () => {
      await noteDraftsOf(database, FIRST, 0);
      await database.localStorage.set(draftsKey(FIRST), { checklist: { value: [taken] } });
    });
    const files: string[] = [];
    const at = { now: Date.now() };
    const work = () =>
      signedOutWork(session, database, {
        now: () => at.now,
        files: { ...devicePhotoFiles, drop: (uri) => files.push(uri) },
      });
    await session.signOut();
    expect(await work()).toEqual({ kind: 'done' });
    at.now += LEFT_DRAFTS_MS - 1;
    await work();
    // The days run from the sign-out, not from the last time a form was touched.
    expect(await database.localStorage.get(draftsKey(FIRST))).toBeDefined();
    at.now += 1;
    await work();
    expect(await database.localStorage.get(draftsKey(FIRST))).toBeUndefined();
    expect(files).toEqual(['file:///documents/photos/meter.jpg']);
    // The photo of a change still waiting to be sent stays.
    const left = await database.get<PhotoModel>(SYNC_TABLES.photos).query().fetch();
    expect(left.map((row) => row.id)).toEqual([photo?.id]);
  });

  it('settles a push the office took as the person signed out', async () => {
    const { api, database, office, session } = await workingPhone();
    const transport = office.transport();
    let answered: () => void = () => undefined;
    const engine = createSyncEngine(
      database,
      sessionTransport(
        {
          ...api,
          syncPull: (_token: string, ...args: Parameters<typeof transport.pull>) =>
            transport.pull(...args),
          syncPush: async (_token: string, ...args: Parameters<typeof transport.push>) => {
            const answer = await transport.push(...args);
            await new Promise<void>((resolve) => {
              answered = resolve;
            });
            return answer;
          },
        } as unknown as Api,
        session,
      ),
      { now: office.now, owner: FIRST },
    );
    const syncing = engine.syncOnce();
    await waitFor(() => {
      expect(office.effects).toHaveLength(1);
    });
    await session.signOut();
    await signedOutWork(session, database);
    answered();
    // The pull after it is for nobody; the change is off the phone, never sent or asked about again.
    expect(await syncing).toMatchObject({ kind: 'refused', reason: 'sign_in_gone' });
    expect(await rows(database, SYNC_TABLES.outbox)).toBe(0);
    expect(await pulled(database)).toBe(0);
  });

  it('sends nothing of the earlier person’s under the next person’s sign-in', async () => {
    const { api, session } = await workingPhone();
    const syncPush = jest.fn(() => ok({ results: [], serverTime: '2026-11-28T04:30:00.000Z' }));
    const syncPull = jest.fn(() => no('offline'));
    const theirs = sessionTransport({ ...api, syncPush, syncPull } as unknown as Api, session);
    await session.signOut();
    await session.signIn(SECOND, PASSWORD);
    // Work of the first person's still under way, on the same open app.
    const gone = { ok: false, reason: 'sign_in_gone' };
    expect(await theirs.push('0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', [])).toEqual(gone);
    expect(
      await theirs.pull(undefined, 100, { photos: 0, oldestPhotoMinutes: null, commands: 0 }),
    ).toEqual(gone);
    expect(syncPush).not.toHaveBeenCalled();
    expect(syncPull).not.toHaveBeenCalled();
  });

  it('brings every record back when the same person signs in again, not only what changed', async () => {
    const { database, engineOf, session } = await workingPhone();
    await session.signOut();
    await signedOutWork(session, database);
    const again = engineOf(FIRST);
    expect(again.getStatus().lastSyncedAt).toBeNull();
    expect(await again.syncOnce()).toMatchObject({ kind: 'done' });
    expect(await pulled(database)).toBe(3);
  });

  it('empties the phone with no signal, and does the rest when it returns', async () => {
    const { api, database, session } = await workingPhone();
    api.revoke.mockImplementation(() => no('offline'));
    alerts.dropFails = NO_SIGNAL;
    await session.signOut();
    expect(await signedOutWork(session, database)).toEqual({ kind: 'offline' });
    expect(await pulled(database)).toBe(0);
    expect(alerts.dropped).toBe(0);

    // The office answers before Firebase does.
    api.revoke.mockImplementation(() =>
      ok({ revoked: true as const, deviceId: '6f1c2a4e-8b3d-4c5a-9e7f-0a1b2c3d4e5f' }),
    );
    expect(await signedOutWork(session, database)).toEqual({ kind: 'offline' });
    expect(await tokenStore.owedSignOut()).toBeNull();
    alerts.dropFails = undefined;
    expect(await signedOutWork(session, database)).toEqual({ kind: 'done' });
    expect(alerts.dropped).toBe(1);
    // All done: nothing is dropped or sent twice.
    const sent = api.revoke.mock.calls.length;
    expect(await signedOutWork(session, database)).toEqual({ kind: 'done' });
    expect(alerts.dropped).toBe(1);
    expect(api.revoke).toHaveBeenCalledTimes(sent);
  });

  it('does it all at the next start when the app was closed as it signed out', async () => {
    const { database, session } = await workingPhone(
      fakeApi({ revoke: jest.fn(() => no('offline')) }),
    );
    await session.signOut();
    // Closed here: none of the work below the sign-in screen ran.
    const api = fakeApi();
    const next = createSession(api as unknown as Api);
    function SignedOut() {
      useSignedOutWork(database);
      return null;
    }
    const app = await render(
      <SessionProvider session={next}>
        <SignedOut />
      </SessionProvider>,
    );
    await waitFor(async () => {
      expect(await tokenStore.owedSignOut()).toBeNull();
      expect(await pulled(database)).toBe(0);
      expect(alerts.dropped).toBe(1);
    });
    expect(api.revoke).toHaveBeenCalledWith(tokenPair(1).refreshToken, await tokenStore.deviceId());
    expect(await kept(database)).toEqual([1, 1, 1]);
    await app.unmount();
  });

  it('tries again by itself while the sign-in screen shows, and stops once it has gone', async () => {
    const { api, database, session } = await workingPhone();
    api.revoke.mockImplementation(() => no('offline'));
    await session.signOut();
    jest.useFakeTimers();
    try {
      function SignedOut() {
        useSignedOutWork(database);
        return null;
      }
      const app = await render(
        <SessionProvider session={session}>
          <SignedOut />
        </SessionProvider>,
      );
      const pass = (ms: number) =>
        act(async () => {
          await jest.advanceTimersByTimeAsync(ms);
        });
      await pass(1);
      const sent = api.revoke.mock.calls.length;
      await pass(OFFLINE_RETRY_MS);
      expect(api.revoke.mock.calls.length).toBe(sent + 1);
      await app.unmount();
      await pass(10 * OFFLINE_RETRY_MS);
      expect(api.revoke.mock.calls.length).toBe(sent + 1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('writes nothing of a sync still on its way into the emptied store', async () => {
    // Three records in pages of two: the phone is emptied as the first page comes, or the last.
    const { database, office } = await workingPhone(fakeApi(), fakeOffice({ pageSize: 2 }));
    const transport = office.transport();
    for (const at of [1, 2]) {
      await forgetRecords(database);
      let calls = 0;
      const engine = createSyncEngine(
        database,
        {
          ...transport,
          pull: async (...args) => {
            const answer = await transport.pull(...args);
            calls += 1;
            if (calls === at) await forgetRecords(database);
            return answer;
          },
        },
        { now: office.now, owner: FIRST },
      );
      expect(await engine.syncOnce()).toEqual({ kind: 'refused', reason: 'sign_in_gone' });
      expect(calls).toBe(at);
      expect(await pulled(database)).toBe(0);
      // Nor the place in the office's changes: the next sync brings everything.
      expect(await engine.syncOnce()).toMatchObject({ kind: 'done' });
      expect(await pulled(database)).toBe(3);
    }
  });

  it('writes nothing of a sync the sign-out met while it read the unsaved forms', async () => {
    const { database, office } = await workingPhone();
    closeDrafts(database);
    // The forms come late from the phone's store, and the phone is emptied meanwhile.
    const store = database.localStorage;
    const get = store.get.bind(store);
    const slow = jest
      .spyOn(store, 'get')
      .mockImplementation(async (...args: Parameters<typeof get>) => {
        if (args[0] === draftsKey(FIRST)) {
          slow.mockRestore();
          await forgetRecords(database);
        }
        return get(...args);
      });
    const engine = createSyncEngine(database, office.transport(), {
      now: office.now,
      owner: FIRST,
    });
    expect(await engine.syncOnce()).toEqual({ kind: 'refused', reason: 'sign_in_gone' });
    expect(await pulled(database)).toBe(0);
  });
});

describe('the Firebase token at a sign-out', () => {
  const sender = () => {
    const sent: (string | null)[] = [];
    return {
      sent,
      sendToken: (token: string | null) => {
        sent.push(token);
        return ok({ registered: true });
      },
    };
  };

  it('is dropped before someone else’s is fetched, when it could not be at the sign-out', async () => {
    const { database, session } = await workingPhone();
    alerts.dropFails = NO_SIGNAL;
    await session.signOut();
    await signedOutWork(session, database);
    await session.signIn(SECOND, PASSWORD);
    await tokenStore.saveUserId('01a21d7b-ba63-77bb-afdc-c19e89ace56c');
    // Still no way to Firebase: the old token is not handed to the next person.
    const early = sender();
    expect(await startAlerts(early)).toMatchObject({ state: { kind: 'unknown' }, again: true });
    expect(early.sent).toEqual([]);

    alerts.dropFails = undefined;
    alerts.token = 'fcm-token-made-after';
    const office = sender();
    expect(await startAlerts(office)).toMatchObject({ state: { kind: 'on' } });
    expect(alerts.dropped).toBe(1);
    expect(office.sent).toEqual(['fcm-token-made-after']);
  });

  it('stays when the same person signs in again before it could be dropped', async () => {
    const { database, session } = await workingPhone();
    alerts.dropFails = NO_SIGNAL;
    await session.signOut();
    await signedOutWork(session, database);
    await session.signIn(FIRST, PASSWORD);
    const office = sender();
    expect(await startAlerts(office)).toMatchObject({ state: { kind: 'on' } });
    expect(office.sent).toEqual(['fcm-token-of-this-phone']);
    expect(alerts.dropped).toBe(0);
  });

  it('is waited for by the next sign-in while it is being dropped', async () => {
    const { database, session } = await workingPhone();
    let done: () => void = () => undefined;
    alerts.dropAfter = new Promise<void>((resolve) => {
      done = resolve;
    });
    await session.signOut();
    const working = signedOutWork(session, database);
    await waitFor(() => {
      expect(Notifications.unregisterForNotificationsAsync).toHaveBeenCalledTimes(1);
    });
    const office = sender();
    const started = startAlerts(office);
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(office.sent).toEqual([]);
    alerts.token = 'fcm-token-made-after';
    done();
    await working;
    await started;
    expect(office.sent).toEqual(['fcm-token-made-after']);
  });

  it('is not looked for again on a build with no Firebase project', async () => {
    const { database, session } = await workingPhone();
    alerts.dropFails = 'E_REGISTRATION_FAILED';
    await session.signOut();
    expect(await signedOutWork(session, database)).toEqual({ kind: 'done' });
    expect(await tokenStore.alertTokenOf()).toBeNull();
  });
});
