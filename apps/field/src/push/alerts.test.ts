import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Linking } from 'react-native';
import { tokenStore } from '../auth/token-store';
import {
  ALERT_CHANNEL_ID,
  alertDataOf,
  PULL_ON_ALERT,
  routeForAlert,
  startAlerts,
  type AlertsDeps,
} from './alerts';

// F5 alerts on the phone (docs/runs/phase4/f5-uploads-push.md point 7): one channel, the
// permission asked once, the phone's own token sent only when it changed, nothing sent while the
// build has no Firebase project, and a tap opening the person's own job or Today.

interface MockAlerts {
  permission: { granted: boolean; canAskAgain: boolean; status: string };
  afterAsk: { granted: boolean; canAskAgain: boolean; status: string };
  token: string | undefined;
  asked: number;
  channels: Map<string, unknown>;
  tokenListeners: Set<(token: { type: string; data: string }) => void>;
}
const alerts = (Notifications as unknown as { __alerts: MockAlerts }).__alerts;
const values = (SecureStore as unknown as { __values: Map<string, string> }).__values;

const TOKEN = 'fcm-token-of-this-phone';

function deps(): AlertsDeps & { sent: (string | null)[] } {
  const sent: (string | null)[] = [];
  return {
    sent,
    sendToken: (pushToken) => {
      sent.push(pushToken);
      return Promise.resolve({ ok: true, data: { registered: true } });
    },
  };
}

beforeEach(() => {
  values.clear();
  alerts.permission = { granted: false, canAskAgain: true, status: 'undetermined' };
  alerts.afterAsk = { granted: true, canAskAgain: true, status: 'granted' };
  alerts.token = TOKEN;
  alerts.asked = 0;
  alerts.channels.clear();
  alerts.tokenListeners.clear();
});

describe('alerts on the phone', () => {
  it('sets up the Work alerts channel, asks once, and sends the token', async () => {
    const office = deps();
    const started = await startAlerts(office);
    expect(started.state).toEqual({ kind: 'on' });
    expect(alerts.channels.get(ALERT_CHANNEL_ID)).toMatchObject({ name: 'Work alerts' });
    expect(alerts.asked).toBe(1);
    expect(office.sent).toEqual([TOKEN]);
    expect(await tokenStore.sentAlertToken()).toBe(TOKEN);
    started.stop();
  });

  it('sends the token again only when Firebase gives a new one', async () => {
    const office = deps();
    (await startAlerts(office)).stop();
    const again = await startAlerts(office);
    expect(office.sent).toEqual([TOKEN]);
    for (const listener of alerts.tokenListeners) listener({ type: 'android', data: 'new-token' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(office.sent).toEqual([TOKEN, 'new-token']);
    again.stop();
    expect(alerts.tokenListeners.size).toBe(0);
  });

  it('asks no more after a decline, and Turn on alerts opens Android’s settings once it may not', async () => {
    alerts.afterAsk = { granted: false, canAskAgain: false, status: 'denied' };
    const office = deps();
    expect((await startAlerts(office)).state).toEqual({ kind: 'off' });
    expect((await startAlerts(office)).state).toEqual({ kind: 'off' });
    expect(alerts.asked).toBe(1);
    expect(office.sent).toEqual([]);

    const settings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    expect((await startAlerts(office, { ask: true })).state).toEqual({ kind: 'off' });
    expect(settings).toHaveBeenCalledTimes(1);
    settings.mockRestore();
  });

  it('asks again from Turn on alerts while Android still allows it', async () => {
    alerts.afterAsk = { granted: false, canAskAgain: true, status: 'denied' };
    const office = deps();
    await startAlerts(office);
    alerts.afterAsk = { granted: true, canAskAgain: true, status: 'granted' };
    expect((await startAlerts(office)).state).toEqual({ kind: 'off' });
    expect((await startAlerts(office, { ask: true })).state).toEqual({ kind: 'on' });
    expect(alerts.asked).toBe(2);
  });

  it('tells the office once when alerts were turned off after it had the token', async () => {
    const office = deps();
    (await startAlerts(office)).stop();
    // The person turned alerts off in Android's settings.
    alerts.permission = { granted: false, canAskAgain: false, status: 'denied' };
    expect((await startAlerts(office)).state).toEqual({ kind: 'off' });
    expect((await startAlerts(office)).state).toEqual({ kind: 'off' });
    expect(office.sent).toEqual([TOKEN, null]);
    expect(await tokenStore.sentAlertToken()).toBeNull();

    // Turned on again: the token is sent again.
    alerts.permission = { granted: true, canAskAgain: true, status: 'granted' };
    (await startAlerts(office)).stop();
    expect(office.sent).toEqual([TOKEN, null, TOKEN]);
  });

  it('says alerts are not set up, and sends nothing, while the build has no Firebase project', async () => {
    alerts.token = undefined;
    const office = deps();
    expect((await startAlerts(office)).state).toEqual({ kind: 'unavailable' });
    expect(office.sent).toEqual([]);
  });

  it('keeps the token to send again when the office could not be reached', async () => {
    const unreachable: AlertsDeps = {
      sendToken: () => Promise.resolve({ ok: false, reason: 'offline' }),
    };
    expect((await startAlerts(unreachable)).state).toEqual({ kind: 'on' });
    expect(await tokenStore.sentAlertToken()).toBeNull();
  });
});

describe('an alert’s tap', () => {
  const ME = '01a21d7b-ba63-77bb-afdc-c19e89ace56a';
  const PROJECT = '01990000-0000-7000-8000-0000000000c1';
  const response = (data: Record<string, unknown> | undefined) =>
    ({
      actionIdentifier: Notifications.DEFAULT_ACTION_IDENTIFIER,
      notification: { request: { content: { data } } },
    }) as unknown as Notifications.NotificationResponse;

  it('reads only the notice’s keys from the alert', () => {
    expect(
      alertDataOf(
        response({ noticeId: 'n1', type: 'visit_assigned', projectId: PROJECT, userId: ME, x: 1 }),
      ),
    ).toEqual({ noticeId: 'n1', type: 'visit_assigned', projectId: PROJECT, userId: ME });
    expect(alertDataOf(response({ projectId: '', type: 7 }))).toEqual({});
    expect(alertDataOf(response(undefined))).toBeNull();
    expect(alertDataOf(null)).toBeNull();
  });

  it('opens the person’s own job when it is on the phone, and Today otherwise', () => {
    const data = { type: 'visit_assigned', projectId: PROJECT, userId: ME };
    const onPhone = { userId: ME, hasProject: (id: string) => id === PROJECT };
    expect(routeForAlert(data, onPhone)).toEqual({ kind: 'job', projectId: PROJECT });
    expect(routeForAlert(data, { ...onPhone, hasProject: () => false })).toEqual({
      kind: 'today',
    });
    // Another person's alert on a shared phone, or none signed in.
    expect(routeForAlert({ ...data, userId: 'someone-else' }, onPhone)).toEqual({ kind: 'today' });
    expect(routeForAlert(data, { ...onPhone, userId: null })).toEqual({ kind: 'today' });
    expect(routeForAlert({ type: 'qc_rejected', userId: ME }, onPhone)).toEqual({ kind: 'today' });
  });

  it('starts a pull at once only for a visit or material alert', () => {
    expect([...PULL_ON_ALERT].sort()).toEqual([
      'material_dispatched',
      'visit_assigned',
      'visit_cancelled',
    ]);
  });
});
