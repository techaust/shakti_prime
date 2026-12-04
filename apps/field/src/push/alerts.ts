import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Linking } from 'react-native';
import type { ApiResult } from '../auth/api';
import { t } from '../i18n';

/*
 * F5 alerts on the phone (docs/runs/phase4/f5-uploads-push.md point 7, `expo-notifications`): one
 * Android channel, "Work alerts"; the permission asked once after the first unlock, with a sentence
 * saying what alerts are for; the phone's own FCM token (never Expo's) sent to the office at each
 * start when it changed and whenever Firebase gives a new one; nothing sent, and Settings saying
 * alerts are not set up yet, while the build has no Firebase project (until the final phase).
 */

/** The channel the office's pushes name (`FCM_ANDROID_CHANNEL` on the server). */
export const ALERT_CHANNEL_ID = 'work';

/** The kinds of alert a phone receives, and those that start a pull at once with the app open. */
export const PULL_ON_ALERT: ReadonlySet<string> = new Set([
  'visit_assigned',
  'visit_cancelled',
  'material_dispatched',
]);

/** Where alerts stand on this phone, for Settings. */
export type AlertsState =
  | { kind: 'unknown' }
  /** The person declined, or turned them off in Android's settings: Settings offers Turn on. */
  | { kind: 'off' }
  /** This build has no Firebase project, so the phone has no token: not set up yet. */
  | { kind: 'unavailable' }
  | { kind: 'on' };

/** What the alerts need of the app: the office's route, through the person's session. */
export interface AlertsDeps {
  /** `POST /auth/mobile/push-token` with the bearer; undefined when the phone was signed out. */
  sendToken(pushToken: string | null): Promise<ApiResult<{ registered: boolean }> | undefined>;
}

/** The token last accepted by the office, so it is sent only when it changed. */
const SENT_TOKEN_KEY = 'shakti.alerts_token';
/** The permission was asked once already (Android asks no more than twice in any case). */
const ASKED_KEY = 'shakti.alerts_asked';
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

/**
 * Sets the channel and how an alert shows while the app is open (a banner too). Safe to call more
 * than once.
 */
export async function setUpAlertChannel(): Promise<void> {
  Notifications.setNotificationHandler({
    handleNotification: () =>
      Promise.resolve({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
  });
  await Notifications.setNotificationChannelAsync(ALERT_CHANNEL_ID, {
    name: t('alerts.channel'),
    importance: Notifications.AndroidImportance.HIGH,
  });
}

/** Sends `token` when the office does not have it yet; answers whether the office keeps it. */
async function register(deps: AlertsDeps, token: string): Promise<boolean> {
  if ((await SecureStore.getItemAsync(SENT_TOKEN_KEY, OPTIONS)) === token) return true;
  const answer = await deps.sendToken(token);
  if (answer?.ok !== true) return false;
  await SecureStore.setItemAsync(SENT_TOKEN_KEY, token, OPTIONS);
  return true;
}

/** The phone's FCM token, or undefined when the build has no Firebase project (or it failed). */
async function deviceToken(): Promise<string | undefined> {
  try {
    const token = await Notifications.getDevicePushTokenAsync();
    return typeof token.data === 'string' && token.data !== '' ? token.data : undefined;
  } catch {
    return undefined;
  }
}

/**
 * After an unlock: the permission (asked once, unless `ask` from Turn on alerts), then the token
 * to the office when it changed, and the listener for a new one. Answers where alerts stand and
 * how to stop listening. Never throws: alerts are never a reason for the app to fail.
 */
export async function startAlerts(
  deps: AlertsDeps,
  options: { ask?: boolean } = {},
): Promise<{ state: AlertsState; stop: () => void }> {
  const none = { stop: () => undefined };
  try {
    await setUpAlertChannel();
    let permission = await Notifications.getPermissionsAsync();
    const asked = (await SecureStore.getItemAsync(ASKED_KEY, OPTIONS)) !== null;
    if (!permission.granted && permission.canAskAgain && (!asked || options.ask === true)) {
      await SecureStore.setItemAsync(ASKED_KEY, '1', OPTIONS);
      permission = await Notifications.requestPermissionsAsync();
    }
    if (!permission.granted) {
      if (options.ask === true && !permission.canAskAgain) await Linking.openSettings();
      return { state: { kind: 'off' }, ...none };
    }
    const token = await deviceToken();
    if (token === undefined) return { state: { kind: 'unavailable' }, ...none };
    await register(deps, token);
    const subscription = Notifications.addPushTokenListener((next) => {
      if (typeof next.data === 'string' && next.data !== '') void register(deps, next.data);
    });
    return {
      state: { kind: 'on' },
      stop: () => {
        subscription.remove();
      },
    };
  } catch {
    return { state: { kind: 'unknown' }, ...none };
  }
}

/** Forgets the token sent, at sign-out: the office has cleared it, and the next person sends theirs. */
export async function forgetAlertToken(): Promise<void> {
  await SecureStore.deleteItemAsync(SENT_TOKEN_KEY, OPTIONS);
}

/** What an alert's tap carries: the notice, its kind, its project and its recipient. */
export interface AlertData {
  noticeId?: string;
  type?: string;
  projectId?: string;
  userId?: string;
}

export function alertDataOf(response: Notifications.NotificationResponse | null): AlertData | null {
  if (response === null) return null;
  const data = response.notification.request.content.data as Record<string, unknown> | undefined;
  if (data === undefined) return null;
  const text = (value: unknown) => (typeof value === 'string' && value !== '' ? value : undefined);
  const noticeId = text(data.noticeId);
  const type = text(data.type);
  const projectId = text(data.projectId);
  const userId = text(data.userId);
  return {
    ...(noticeId === undefined ? {} : { noticeId }),
    ...(type === undefined ? {} : { type }),
    ...(projectId === undefined ? {} : { projectId }),
    ...(userId === undefined ? {} : { userId }),
  };
}

/** Where a tap opens: F3's job screen when it is the person's own and the job is on the phone. */
export type AlertRoute = { kind: 'job'; projectId: string } | { kind: 'today' };

/**
 * A tap's route: the job screen for the notice's project when the project is in the phone's working
 * set, Today otherwise; Today too for a notice of someone other than the person signed in (a token
 * belongs to the installation, so on a shared phone the earlier person's last alert can arrive
 * just after another signs in).
 */
export function routeForAlert(
  data: AlertData,
  signedIn: { userId: string | null; hasProject: (projectId: string) => boolean },
): AlertRoute {
  if (data.userId === undefined || signedIn.userId === null || data.userId !== signedIn.userId) {
    return { kind: 'today' };
  }
  if (data.projectId === undefined || !signedIn.hasProject(data.projectId)) {
    return { kind: 'today' };
  }
  return { kind: 'job', projectId: data.projectId };
}
