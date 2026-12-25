import type { Database } from '@nozbe/watermelondb';
import logger from '@nozbe/watermelondb/utils/common/logger';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { AppState, type AppStateStatus } from 'react-native';
import { t } from '../i18n';
import { SYNC_TABLES } from '../sync/schema';
import { no, ok, tokenPair } from '../test/fake-api';
import { fakeCapture } from '../test/fake-capture';
import {
  companyRecord,
  fakeOffice,
  officeId,
  projectRecord,
  siteRecord,
} from '../test/fake-office';
import { files, fillFiles, fillStore, leftOn, newPhone, PHOTOS } from '../test/full-phone';
import { memoryDatabase } from '../test/memory-database';
import { officeApi, openApp } from '../test/open-app';
import { tokenStore } from './token-store';

jest.mock('../../global.css', () => ({}));
jest.mock('../observability/sentry', () => ({
  startSentry: () => false,
  reportNotEmptied: () => undefined,
}));
jest.mock('../auth/api', () => ({
  ...(jest.requireActual('../auth/api') as object),
  createApi: () => mockPhone.api,
}));
jest.mock('../sync/native-database', () => ({
  phoneDatabase: () => mockPhone.database,
  get phoneStoreInside() {
    return (jest.requireActual('../test/memory-database') as { memoryStoreInside: unknown })
      .memoryStoreInside;
  },
}));
jest.mock('../capture/device', () => ({
  get deviceCapture() {
    return mockPhone.capture;
  },
}));

// The office's order heard by the whole app under its own layout, from each screen it can show with
// nobody touching the phone, and on the sign-in screen once it had no signal.

logger.silence();
const TEST_MS = 60_000;
let n = 0;
let mockPhone: { api: unknown; database: Database; capture: ReturnType<typeof fakeCapture> };

beforeEach(newPhone);

function phone() {
  n += 1;
  const office = fakeOffice();
  const siteId = officeId();
  office.put('reference', '00000000-0000-7000-8000-000000000002', companyRecord());
  office.put('customer_sites', siteId, siteRecord(officeId()));
  office.put('projects', officeId(), projectRecord(siteId));
  const row = { ended: false, empty: false, signal: true, emptied: 0 };
  const api = { ...officeApi(office) };
  api.check = jest.fn((...args: unknown[]) => {
    if (!row.signal) return no('offline');
    if (args[2] !== undefined) {
      row.emptied += 1;
      row.empty = false;
    }
    return ok({ ended: row.ended, empty: row.empty });
  });
  const database = memoryDatabase(`empty-app-${String(n)}`);
  mockPhone = { api, database, capture: fakeCapture() };
  const order = () => {
    row.ended = true;
    row.empty = true;
  };
  return { api, database, row, order };
}

/** The app started as the phone has it, whatever screen that is; answers how to wake it. */
async function start() {
  const listeners = new Set<(next: AppStateStatus) => void>();
  jest
    .spyOn(AppState, 'addEventListener')
    .mockImplementation((_event: string, listener: (next: AppStateStatus) => void) => {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    });
  await renderRouter('./app');
  jest.useRealTimers();
  return () =>
    act(() => {
      for (const listener of [...listeners]) listener('active');
    });
}

/** A phone someone signed in on, with work in its store and nobody using it. */
async function signedIn(database: Database) {
  await tokenStore.saveRefreshToken(tokenPair(1).refreshToken);
  await tokenStore.saveUserId(officeId());
  await tokenStore.savePin('2468');
  await fillStore(database);
  fillFiles();
}

async function emptied(database: Database, row: { emptied: number }) {
  await screen.findByText(t('signIn.emptied'));
  await waitFor(async () => {
    expect(row.emptied).toBe(1);
    expect(await leftOn(database)).toEqual([]);
  });
  expect(screen.getByLabelText(t('signIn.password'))).toBeVisible();
  expect(screen.queryByLabelText(t('unlock.pin'))).toBeNull();
}

describe('a phone ordered emptied, whatever screen it shows', () => {
  it(
    'the unlock screen, with no PIN typed',
    async () => {
      const { database, row, order } = phone();
      await signedIn(database);
      order();
      await start();
      await emptied(database, row);
    },
    TEST_MS,
  );

  it(
    'the unlock screen, once the signal is back',
    async () => {
      const { database, row, order } = phone();
      await signedIn(database);
      row.signal = false;
      order();
      const wake = await start();
      await screen.findByLabelText(t('unlock.pin'));
      expect(await database.get(SYNC_TABLES.outbox).query().fetchCount()).toBe(1);
      expect(files.has(`${PHOTOS}/site.jpg`)).toBe(true);
      row.signal = true;
      await wake();
      await emptied(database, row);
    },
    TEST_MS,
  );

  it(
    'the update screen',
    async () => {
      const { api, database, row, order } = phone();
      api.refresh = jest.fn(() => no('offline'));
      await signedIn(database);
      await tokenStore.saveMinimum({ version: '9.9.9', known: true });
      order();
      row.signal = false;
      const wake = await start();
      // Below the oldest version the office serves, as the phone last heard.
      await fireEvent.changeText(await screen.findByLabelText(t('unlock.pin')), '2468');
      await screen.findByText(t('update.title'));
      row.signal = true;
      await wake();
      await emptied(database, row);
    },
    TEST_MS,
  );

  it(
    'the sign-in screen, long after its person signed out',
    async () => {
      const { database, row, order } = phone();
      await signedIn(database);
      await tokenStore.saveOwedSignOut({
        refreshToken: tokenPair(1).refreshToken,
        until: Date.now() + 60_000,
      });
      const wake = await start();
      await screen.findByLabelText(t('signIn.password'));
      await waitFor(async () => {
        expect(await tokenStore.owedSignOut()).toBeNull();
      });
      order();
      await wake();
      await emptied(database, row);
    },
    TEST_MS,
  );

  it(
    'the code screen, before the app was first open',
    async () => {
      const { api, database, row, order } = phone();
      api.refresh = jest.fn(() => no('second_factor_due'));
      await signedIn(database);
      const wake = await start();
      await fireEvent.changeText(await screen.findByLabelText(t('unlock.pin')), '2468');
      await screen.findByText(t('codeAgain.title'));
      expect(row.emptied).toBe(0);
      order();
      await wake();
      await emptied(database, row);
    },
    TEST_MS,
  );

  it(
    'an open app, by its next call to the office',
    async () => {
      const { api, database, row, order } = phone();
      const { wake } = await openApp();
      fillFiles();
      order();
      const ended = jest.fn(() => no('device_revoked'));
      Object.assign(api, { refresh: ended, syncPull: ended, syncPush: ended, me: ended });
      await wake();
      await emptied(database, row);
    },
    TEST_MS,
  );
});

describe('a sign-in while the order stands', () => {
  it(
    'says that nobody can yet while something stays, then signs in on an emptied phone',
    async () => {
      const { api, database, row, order } = phone();
      await start();
      await screen.findByLabelText(t('signIn.password'));
      await fillStore(database);
      order();
      const { adapter } = database;
      const reset = jest
        .spyOn(database, 'unsafeResetDatabase')
        .mockImplementation(() => Promise.reject(new Error('disk I/O error')));
      const first = await tokenStore.deviceId();
      api.signIn = jest.fn((body: { device: { deviceId: string } }) => {
        if (body.device.deviceId === first) return no('phone_to_empty');
        Object.assign(row, { ended: false, empty: false });
        return ok(tokenPair(5));
      });
      const submit = async () => {
        await fireEvent.changeText(screen.getByLabelText(t('signIn.email')), 'a@shakti.test');
        await fireEvent.changeText(screen.getByLabelText(t('signIn.password')), 'monsoon pump');
        await fireEvent.press(screen.getByRole('button', { name: t('signIn.submit') }));
      };
      await submit();
      await screen.findByText(t('errors.phone_to_empty'));
      expect(await database.get(SYNC_TABLES.outbox).query().fetchCount()).toBe(1);
      reset.mockRestore();
      expect(database.adapter).toBe(adapter);
      await submit();
      await screen.findByText(t('unlock.chooseTitle'));
      expect(await database.get(SYNC_TABLES.outbox).query().fetchCount()).toBe(0);
      // It held no sign-in to tell the office with; the new one is a new installation's.
      expect(row.emptied).toBe(0);
      expect(await tokenStore.deviceId()).not.toBe(first);
    },
    TEST_MS,
  );
});
