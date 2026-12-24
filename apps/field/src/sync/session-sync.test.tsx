import logger from '@nozbe/watermelondb/utils/common/logger';
import { act, render, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import type { Api } from '../auth/api';
import { createSession, endsSession, REFRESH_BEFORE_EXPIRY_MS } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { tokenStore } from '../auth/token-store';
import { recordCheckIn } from '../capture/check-in';
import { fakeApi, no, ok, tokenPair } from '../test/fake-api';
import { ENTITY, fakeOffice } from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import { createUploader } from '../uploads/uploader';
import { createSyncEngine } from './engine';
import { OFFLINE_RETRY_MS } from './loop';
import { sessionPhotoTransport, sessionTransport, SyncProvider } from './sync-context';

// The session, the engine and the sync loop together, as the app's frame joins them: an app that
// is open when its access token ends and the refresh cannot give a new one (SR1-M1, FLD-02).

logger.silence();
const values = (SecureStore as unknown as { __values: Map<string, string> }).__values;
const OWNER = 'exec@shaktisupreme.in';
const ACCESS_MS = 15 * 60 * 1000;
let n = 0;

beforeEach(() => {
  values.clear();
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

/** The app open and synced, with its loop running and one photo waiting. */
async function openApp() {
  n += 1;
  const office = fakeOffice();
  const transport = office.transport();
  const api = {
    ...fakeApi(),
    syncPull: jest.fn((_token: string, ...args: Parameters<typeof transport.pull>) =>
      transport.pull(...args),
    ),
    syncPush: jest.fn((_token: string, ...args: Parameters<typeof transport.push>) =>
      transport.push(...args),
    ),
    presignPhoto: jest.fn((_token: string, ...args: Parameters<typeof transport.photos.presign>) =>
      transport.photos.presign(...args),
    ),
  };
  /** How far this phone's clock is moved on by hand, with none of the loop's timers run. */
  const clock = { ahead: 0 };
  const session = createSession(api as unknown as Api, undefined, {
    now: () => Date.now() + clock.ahead,
  });
  await session.signIn(OWNER, 'monsoon pump 2026 river');
  await session.choosePin('2468');
  expect(session.getState()).toMatchObject({ status: 'ready' });
  const engine = createSyncEngine(
    memoryDatabase(`session-sync-${String(n)}`),
    sessionTransport(api as unknown as Api, session),
    { owner: OWNER },
  );
  await render(
    <SessionProvider session={session}>
      <SyncProvider engine={engine}>{null}</SyncProvider>
    </SessionProvider>,
  );
  await waitFor(() => {
    expect(engine.getStatus().lastSyncedAt).not.toBeNull();
  });
  const uploader = createUploader(
    engine.database,
    sessionPhotoTransport(api as unknown as Api, session),
    { owner: OWNER, blocked: () => session.getState().status !== 'ready', endsSession },
  );
  /** Time passing with the app open, its timers and everything they start. */
  const pass = (ms: number) =>
    act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });
  const takePhoto = async () => {
    const kept = recordCheckIn(engine, {
      type: 'site_in',
      entityId: ENTITY,
      photo: {
        uri: 'file:///photos/selfie.jpg',
        contentType: 'image/jpeg',
        size: 120_000,
        sha256: 'f'.repeat(64),
      },
      position: { lat: 26.91, lng: 75.79, accuracyM: 20 },
      at: new Date().toISOString(),
    });
    // The store hands its next write on with a timer: the check-in's draft, then its command.
    await pass(1);
    return kept;
  };
  return { api, clock, session, engine, uploader, pass, takePhoto };
}

describe('an open app whose access token has ended (SR1-M1, FLD-02)', () => {
  it('asks for the code when it is due, and syncs again by itself once it is given', async () => {
    const { api, session, engine, uploader, pass, takePhoto } = await openApp();
    await takePhoto();
    api.refresh.mockImplementation(() => no('second_factor_due'));
    await pass(ACCESS_MS - REFRESH_BEFORE_EXPIRY_MS);
    await pass(5 * 60_000);
    expect(session.getState()).toEqual({ status: 'codeDue' });
    expect(await tokenStore.refreshToken()).toBe(tokenPair(1).refreshToken);

    // The loop goes on asking, and still signs nobody out; nor does the uploader.
    await pass(10 * 60_000);
    expect(session.getState()).toEqual({ status: 'codeDue' });
    expect(await uploader.runOnce()).toEqual({ kind: 'blocked' });

    const pulls = api.syncPull.mock.calls.length;
    await act(async () => {
      expect(await session.giveCode('492039')).toEqual({ ok: true });
    });
    expect(session.getState()).toMatchObject({ status: 'ready', offline: false });
    await waitFor(() => {
      expect(api.syncPull.mock.calls.length).toBeGreaterThan(pulls);
    });
    expect(api.syncPull.mock.calls.at(-1)?.[0]).toBe(tokenPair(3).accessToken);
    expect(engine.getStatus().offline).toBe(false);
  });

  for (const reason of ['offline', 'rate_limited', 'internal']) {
    it(`stays signed in when the refresh answers ${reason}, and syncs when it can again`, async () => {
      const { api, session, uploader, pass, takePhoto } = await openApp();
      await takePhoto();
      api.refresh.mockImplementation(() => no(reason));
      await pass(ACCESS_MS);
      await pass(5 * 60_000);
      expect(api.refresh).toHaveBeenCalled();
      expect(session.getState()).toMatchObject({ status: 'ready' });
      const run = await uploader.runOnce();
      expect(run.kind).toBe(reason === 'offline' ? 'offline' : 'done');
      expect(api.presignPhoto).not.toHaveBeenCalled();
      expect(session.getState()).toMatchObject({ status: 'ready' });
      expect(await tokenStore.refreshToken()).toBe(tokenPair(1).refreshToken);

      const pulls = api.syncPull.mock.calls.length;
      api.refresh.mockImplementation(() => ok(tokenPair(2)));
      await pass(5 * 60_000 + OFFLINE_RETRY_MS);
      expect(api.syncPull.mock.calls.length).toBeGreaterThan(pulls);
      expect(api.syncPull.mock.calls.at(-1)?.[0]).toBe(tokenPair(2).accessToken);
    });
  }

  it('signs the phone out when the refresh says its sign-in has ended', async () => {
    const { api, session, pass } = await openApp();
    api.refresh.mockImplementation(() => no('device_revoked'));
    await pass(ACCESS_MS);
    await pass(5 * 60_000);
    expect(session.getState()).toEqual({ status: 'signedOut', notice: 'errors.device_revoked' });
    expect(await tokenStore.refreshToken()).toBeNull();
  });

  it('the uploader hears a due code as the reason, and signs nobody out', async () => {
    const { api, clock, session, uploader, takePhoto } = await openApp();
    await takePhoto();
    api.refresh.mockImplementation(() => no('second_factor_due'));
    clock.ahead = ACCESS_MS;
    await act(async () => {
      expect(await uploader.runOnce()).toEqual({ kind: 'done', landed: 0, failed: 1 });
    });
    expect(session.getState()).toEqual({ status: 'codeDue' });
  });
});
