import type { Database } from '@nozbe/watermelondb';
import logger from '@nozbe/watermelondb/utils/common/logger';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { DeviceEventEmitter } from 'react-native';
import { t } from '../i18n';
import { readLook } from '../look-store';
import { fakeCapture } from '../test/fake-capture';
import {
  checklistRecord,
  companyRecord,
  fakeOffice,
  officeId,
  projectRecord,
  siteRecord,
  stepRecord,
} from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import { officeApi, openApp } from '../test/open-app';
import { placeOf } from './tab-bar';

jest.mock('../../global.css', () => ({}));
jest.mock('../observability/sentry', () => ({ startSentry: () => false }));
jest.mock('../auth/api', () => ({
  ...(jest.requireActual('../auth/api') as object),
  createApi: () => mockPhone.api,
}));
jest.mock('../sync/native-database', () => ({ phoneDatabase: () => mockPhone.database }));
// The app's own camera screen, which hides the bar, over a phone's camera that shows nothing.
jest.mock('../capture/device', () => {
  const { deviceCapture } = jest.requireActual('../capture/device') as {
    deviceCapture: { Camera: unknown };
  };
  return {
    get deviceCapture() {
      return { ...mockPhone.capture, Camera: deviceCapture.Camera };
    },
  };
});
jest.mock('expo-camera', () => ({
  useCameraPermissions: () => [{ granted: true }, () => undefined],
  CameraView: () => null,
}));

logger.silence();
const TEST_MS = 60_000;
let n = 0;
let mockPhone: { api: unknown; database: Database; capture: ReturnType<typeof fakeCapture> };

async function open() {
  const office = fakeOffice();
  const siteId = officeId();
  const projectId = officeId();
  office.put('reference', officeId(), companyRecord());
  office.put('customer_sites', siteId, siteRecord(officeId()));
  office.put('projects', projectId, projectRecord(siteId));
  office.put('project_milestones', officeId(), stepRecord(projectId, 1, 'survey'));
  office.put('project_milestones', officeId(), stepRecord(projectId, 2, 'handover'));
  office.put('checklists', officeId(), checklistRecord(officeId(), 'survey'));
  n += 1;
  mockPhone = {
    api: officeApi(office),
    database: memoryDatabase(`tab-bar-${String(n)}`),
    capture: fakeCapture(),
  };
  return { office, projectId, phone: await openApp() };
}
const go = (path: Parameters<typeof router.navigate>[0]) =>
  act(() => {
    router.navigate(path);
  });
const tab = (name: string | RegExp) => screen.getByRole('tab', { name });
const marked = () =>
  screen
    .getAllByRole('tab')
    .filter((one) => (one.props.accessibilityState as { selected: boolean }).selected)
    .map((one) => one.props.accessibilityLabel as string);
const bar = () => screen.queryAllByRole('tab').length;

describe('the bar at the foot of the app', () => {
  it('keeps Today marked while a job or its work is open', () => {
    expect(
      ['index', 'job/[id]', 'job/material/[id]', 'check-in', 'settings'].map((r) => placeOf(r)),
    ).toEqual(['index', 'index', 'index', 'check-in', 'settings']);
  });

  it(
    'has five places, goes to each, and stays on Today in a job',
    async () => {
      const { projectId } = await open();
      expect(
        screen.getAllByRole('tab').map((one) => one.props.accessibilityLabel as string),
      ).toEqual([
        t('tabs.today'),
        t('tabs.checkIn'),
        t('tabs.expenses'),
        t('tabs.conflicts'),
        t('tabs.settings'),
      ]);
      expect(marked()).toEqual([t('tabs.today')]);
      for (const place of ['tabs.checkIn', 'tabs.expenses', 'tabs.conflicts'] as const) {
        await fireEvent.press(tab(t(place)));
        expect(marked()).toEqual([t(place)]);
      }
      await go({ pathname: '/job/[id]', params: { id: projectId } });
      expect(marked()).toEqual([t('tabs.today')]);
      // From a job, its own place in the bar is the way back to the day.
      await fireEvent.press(tab(t('tabs.today')));
      expect(await screen.findByText(t('today.otherJobs'))).toBeTruthy();
    },
    TEST_MS,
  );

  it(
    'goes while the customer signs and while the camera is open, for that screen only',
    async () => {
      const { projectId } = await open();
      const checklist = {
        pathname: '/job/checklist/[id]',
        params: { id: projectId, step: 'survey' },
      } as const;
      const takePhoto = t('checklist.takeName', { item: 'Photo of the panel' });
      await go({ pathname: '/job/signature/[id]', params: { id: projectId } });
      await waitFor(() => {
        expect(bar()).toBe(0);
      });
      await go('/');
      expect(bar()).toBe(5);
      await go(checklist);
      expect(bar()).toBe(5);
      await fireEvent.press(await screen.findByRole('button', { name: takePhoto }));
      expect(await screen.findByRole('button', { name: t('capture.shoot') })).toBeTruthy();
      expect(bar()).toBe(0);
      // The camera left open behind another screen does not take that screen's bar.
      await go('/settings');
      expect(bar()).toBe(5);
      await go(checklist);
      await fireEvent.press(await screen.findByRole('button', { name: t('capture.cancel') }));
      expect(bar()).toBe(5);
    },
    TEST_MS,
  );

  it(
    'makes room for the keyboard',
    async () => {
      await open();
      await act(() => {
        DeviceEventEmitter.emit('keyboardDidShow', {});
      });
      expect(bar()).toBe(0);
      await act(() => {
        DeviceEventEmitter.emit('keyboardDidHide', {});
      });
      expect(bar()).toBe(5);
    },
    TEST_MS,
  );

  it(
    'keeps the look chosen on the phone through a sign-out',
    async () => {
      await open();
      await go('/settings');
      await fireEvent.press(await screen.findByRole('radio', { name: t('look.dark') }));
      await fireEvent.press(screen.getByRole('button', { name: t('settings.signOut') }));
      await fireEvent.press(await screen.findByRole('button', { name: t('settings.signOutYes') }));
      expect(await screen.findByLabelText(t('signIn.password'))).toBeTruthy();
      expect(readLook()).toEqual({ theme: 'dark', contrast: 'standard' });
    },
    TEST_MS,
  );
});
