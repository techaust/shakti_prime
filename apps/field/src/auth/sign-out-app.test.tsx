import type { Database } from '@nozbe/watermelondb';
import logger from '@nozbe/watermelondb/utils/common/logger';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { recordCheckIn } from '../capture/capture';
import { noteDraftsOf } from '../capture/draft-people';
import type * as device from '../capture/device';
import { t } from '../i18n';
import { createSyncEngine } from '../sync/engine';
import type { OutboxModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import { no, ok, tokenPair } from '../test/fake-api';
import { fakeCapture } from '../test/fake-capture';
import {
  companyRecord,
  ENTITY,
  fakeOffice,
  officeId,
  PERSON,
  projectRecord,
  siteRecord,
  stepRecord,
} from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import { officeApi, openApp } from '../test/open-app';
import { tokenStore } from './token-store';

jest.mock('../../global.css', () => ({}));
jest.mock('../observability/sentry', () => ({ startSentry: () => false }));
jest.mock('../auth/api', () => ({
  ...(jest.requireActual('../auth/api') as object),
  createApi: () => mockPhone.api,
}));
jest.mock('../sync/native-database', () => ({ phoneDatabase: () => mockPhone.database }));
jest.mock('../jobs/photo-files', () => ({
  devicePhotoFiles: {
    keep: (uri: string) => Promise.resolve(uri),
    write: (_bytes: Uint8Array, name: string) => Promise.resolve(`file:///documents/${name}`),
    drop: () => undefined,
  },
}));
jest.mock('../capture/device', () => ({
  get deviceCapture() {
    return mockPhone.capture;
  },
}));

// A sign-out in the whole app, under the real router and its own layout (`test/open-app.tsx`): that
// the sign-in screen does what a sign-out still asks, and whose work the phone keeps from the very
// first opening on.

logger.silence();
const TEST_MS = 60_000;
let n = 0;
let mockPhone: { api: unknown; database: Database; capture: ReturnType<typeof fakeCapture> };

function phone() {
  n += 1;
  const office = fakeOffice();
  const siteId = officeId();
  const projectId = officeId();
  office.put('reference', '00000000-0000-7000-8000-000000000002', companyRecord());
  office.put('customer_sites', siteId, siteRecord(officeId()));
  office.put('projects', projectId, projectRecord(siteId));
  office.put('project_milestones', officeId(), stepRecord(projectId, 1, 'install'));
  const api = { ...officeApi(office) };
  const database = memoryDatabase(`sign-out-app-${String(n)}`);
  mockPhone = { api, database, capture: fakeCapture() };
  return { api, database, office };
}
const count = (database: Database, table: string) => database.get(table).query().fetchCount();

/** From the sign-in screen: the email and password, then a PIN chosen and typed again. */
async function signInAgain(email: string): Promise<void> {
  await fireEvent.changeText(await screen.findByLabelText(t('signIn.email')), email);
  await fireEvent.changeText(
    screen.getByLabelText(t('signIn.password')),
    'monsoon pump 2026 river',
  );
  await fireEvent.press(screen.getByRole('button', { name: t('signIn.submit') }));
  for (const title of ['unlock.chooseTitle', 'unlock.confirmTitle'] as const) {
    await screen.findByText(t(title));
    await fireEvent.changeText(screen.getByLabelText(t('unlock.pin')), '2468');
    await fireEvent.press(screen.getByRole('button', { name: t('unlock.submit') }));
  }
  await screen.findByText(t('tabs.checkIn'));
}

async function signOutInSettings(): Promise<void> {
  await act(() => {
    router.navigate('/settings');
  });
  await fireEvent.press(await screen.findByRole('button', { name: t('settings.signOut') }));
  await screen.findByLabelText(t('signIn.password'));
}

describe('a sign-out in the whole app', () => {
  it(
    'empties the phone from the sign-in screen, whatever fails at first',
    async () => {
      const { api, database } = phone();
      await openApp();
      await waitFor(async () => {
        expect(await count(database, SYNC_TABLES.projects)).toBe(1);
      });
      await database.write(() => noteDraftsOf(database, officeId(), 0));
      await signOutInSettings();
      await waitFor(async () => {
        expect(await count(database, SYNC_TABLES.projects)).toBe(0);
        // And the forms of a person long gone are looked at.
        expect(await database.localStorage.get('drafts.people')).toEqual({});
      });
      expect(api.revoke).toHaveBeenCalled();
      expect(await tokenStore.owedSignOut()).toBeNull();
    },
    TEST_MS,
  );

  it(
    'keeps work made before the office has once answered under its person, on to the next sign-in',
    async () => {
      const { api, database } = phone();
      await openApp();
      await signOutInSettings();
      // A colleague signs in and loses the signal before the PIN.
      const colleague = officeId();
      api.signIn.mockImplementation(() => ok({ ...tokenPair(5), userId: colleague }));
      const offline = jest.fn(() => no('offline'));
      Object.assign(api, { me: offline, refresh: offline, syncPull: offline, syncPush: offline });
      await signInAgain('sunita.rao@shaktisupreme.in');
      await act(() => {
        router.navigate('/check-in');
      });
      await fireEvent.press(
        await screen.findByRole('radio', { name: t('checkIn.types.office_in') }),
      );
      await fireEvent.press(screen.getByRole('button', { name: t('checkIn.takeSelfie') }));
      await fireEvent.press(await screen.findByRole('button', { name: 'shutter' }));
      await waitFor(async () => {
        const rows = await database.get<OutboxModel>(SYNC_TABLES.outbox).query().fetch();
        expect(rows.map((row) => row.owner)).toEqual([colleague]);
      });
      await signOutInSettings();
      // Nobody else is shown it, and it is there for them to send.
      const other = createSyncEngine(database, fakeOffice().transport(), { owner: PERSON });
      await other.refreshStatus();
      expect(other.getStatus()).toMatchObject({ waiting: 0, othersWaiting: 1 });
      const again = createSyncEngine(database, fakeOffice().transport(), { owner: colleague });
      expect(await again.waitingCommands()).toHaveLength(1);
    },
    TEST_MS,
  );
});
