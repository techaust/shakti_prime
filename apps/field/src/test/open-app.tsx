import { act, configure, fireEvent, screen } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { AppState, DeviceEventEmitter, type AppStateStatus } from 'react-native';
import { tokenStore } from '../auth/token-store';
import { t } from '../i18n';
import { forgetAppUploader } from '../uploads/app-uploader';
import { fakeApi, ok } from './fake-api';
import { PERSON, type FakeOffice } from './fake-office';

/**
 * The whole app as the phone opens it, for the tests of what happens between screens: the files of
 * `app/` under the real router, with its tabs, its lock and the sync beside them. The test mocks
 * `../auth/api`, `../sync/native-database` and `../capture/device`, whose native sides a test has
 * not; everything between them is the app's own.
 */

const PIN = '4821';

const taps = (
  Notifications as unknown as {
    __alerts: { responseListeners: Set<(response: unknown) => void> };
  }
).__alerts;

/** The office's routes as `createApi` gives them, played by the office in memory. */
export function officeApi(office: FakeOffice) {
  const transport = office.transport(PERSON);
  return {
    ...fakeApi(),
    setPushToken: () => ok({ registered: false }),
    syncPull: (_token: string, since: string | undefined, limit: number) =>
      transport.pull(since, limit),
    syncPush: (_token: string, key: string, commands: Parameters<typeof transport.push>[1]) =>
      transport.push(key, commands),
    presignPhoto: (_token: string, photo: Parameters<typeof transport.photos.presign>[0]) =>
      transport.photos.presign(photo),
    sendPhoto: (...args: Parameters<typeof transport.photos.send>) =>
      transport.photos.send(...args),
    completePhoto: (_token: string, fileId: string, purpose: 'survey_photo', key: string) =>
      transport.photos.complete(fileId, purpose, key),
  };
}

async function typePin(): Promise<void> {
  await fireEvent.changeText(await screen.findByLabelText(t('unlock.pin')), PIN);
}

/** Opens the app of a person signed in on this phone and types their PIN. */
export async function openApp() {
  // A sign-in forgets the one before it.
  await tokenStore.forgetEndedSignIn();
  await tokenStore.saveRefreshToken('r'.repeat(43));
  await tokenStore.saveUserId(PERSON);
  await tokenStore.savePin(PIN);
  forgetAppUploader();
  // The whole app opens and changes screens under these waits, on a loaded machine too.
  configure({ asyncUtilTimeout: 10_000 });
  const listeners = new Set<(next: AppStateStatus) => void>();
  jest
    .spyOn(AppState, 'addEventListener')
    .mockImplementation((_event: string, listener: (next: AppStateStatus) => void) => {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    });
  const app = await renderRouter('./app');
  // The router's own helper starts Jest's fake timers; the store and the sync need real ones.
  jest.useRealTimers();
  await typePin();
  await screen.findByText(t('today.otherJobs'));

  const appState = (next: AppStateStatus) => {
    for (const listener of listeners) listener(next);
  };
  return {
    app,
    /** The Today tab. */
    today: () =>
      act(() => {
        router.navigate('/');
      }),
    /** The person taps a notice of their job's in the phone's tray. */
    tapNotice: (projectId: string) =>
      act(() => {
        const data = { type: 'visit_assigned', projectId, userId: PERSON };
        const tap = { notification: { request: { content: { data } } } };
        for (const listener of taps.responseListeners) listener(tap);
      }),
    /** The phone's own Back. */
    phoneBack: () =>
      act(() => {
        DeviceEventEmitter.emit('hardwareBackPress');
      }),
    /** The phone's screen off and on again at once: the app looks for its work and its sign-in. */
    wake: () =>
      act(() => {
        appState('background');
        appState('active');
      }),
    /** The app away for longer than the lock allows, then opened again with the PIN. */
    async lockAndOpen() {
      const left = Date.now();
      const clock = jest.spyOn(Date, 'now');
      await act(() => {
        appState('background');
      });
      clock.mockImplementation(() => left + 6 * 60_000);
      await act(() => {
        appState('active');
      });
      clock.mockRestore();
      await typePin();
    },
  };
}

/** A line drawn on the signature pad. */
export async function drawLine(pad: ReturnType<typeof screen.getByLabelText>): Promise<void> {
  const touch = {
    touchActive: true,
    startPageX: 10,
    startPageY: 10,
    startTimeStamp: 0,
    currentPageX: 60,
    currentPageY: 40,
    currentTimeStamp: 1,
    previousPageX: 10,
    previousPageY: 10,
    previousTimeStamp: 0,
  };
  const touchHistory = {
    numberActiveTouches: 1,
    indexOfSingleActiveTouch: 0,
    mostRecentTimeStamp: 1,
    touchBank: [touch],
  };
  await fireEvent(pad, 'layout', { nativeEvent: { layout: { width: 300, height: 200 } } });
  await fireEvent(pad, 'responderGrant', {
    nativeEvent: { locationX: 10, locationY: 10 },
    touchHistory,
  });
  await fireEvent(pad, 'responderMove', {
    nativeEvent: { locationX: 60, locationY: 40, touches: [] },
    touchHistory,
  });
}
