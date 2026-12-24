import { Q } from '@nozbe/watermelondb';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Api } from '../auth/api';
import type { Session } from '../auth/session';
import { tokenStore } from '../auth/token-store';
import type { SyncEngine } from '../sync/engine';
import { OFFLINE_RETRY_MS } from '../sync/loop';
import { SYNC_TABLES } from '../sync/schema';
import { onPendingAlert, takePendingAlert } from './alert-taps';
import {
  alertDataOf,
  PULL_ON_ALERT,
  routeForAlert,
  startAlerts,
  type AlertData,
  type AlertsState,
} from './alerts';

interface AlertsHandle {
  state: AlertsState;
  /** Settings' Turn on alerts: asks again, or opens Android's settings when it may not. */
  turnOn: () => void;
}

const AlertsContext = createContext<AlertsHandle>({
  state: { kind: 'unknown' },
  turnOn: () => undefined,
});

/** The office's push-token route through the person's session, while this sign-in lasts. */
export function sessionAlertsDeps(api: Api, session: Pick<Session, 'bearerOfThisSignIn'>) {
  const withBearer = session.bearerOfThisSignIn();
  return {
    sendToken: (pushToken: string | null) =>
      withBearer((token) => api.setPushToken(token, pushToken)),
  };
}

/** Opens a tap's screen: the job when it is the person's own and on the phone, else Today. */
async function openAlert(engine: SyncEngine, data: AlertData): Promise<void> {
  const userId = await tokenStore.userId();
  const known =
    data.projectId === undefined
      ? false
      : (await engine.database
          .get(SYNC_TABLES.projects)
          .query(Q.where('id', data.projectId))
          .fetchCount()) > 0;
  const route = routeForAlert(data, { userId, hasProject: () => known });
  if (route.kind === 'job') {
    router.navigate({ pathname: '/job/[id]', params: { id: route.projectId } });
    return;
  }
  router.navigate('/');
}

/**
 * F5: alerts while the app is open (after the unlock): the permission and the token
 * (`startAlerts`), a waiting tap opened, and a visit or material alert that arrives with the app
 * open starting a pull at once (the banner shows as well).
 */
export function AlertsProvider({
  engine,
  deps,
  children,
}: {
  engine: SyncEngine;
  deps: ReturnType<typeof sessionAlertsDeps>;
  children: ReactNode;
}) {
  const [state, setState] = useState<AlertsState>({ kind: 'unknown' });
  const [asks, setAsks] = useState(0);
  useEffect(() => {
    let stop: () => void = () => undefined;
    let live = true;
    const start = async (ask: boolean): Promise<void> => {
      const started = await startAlerts(deps, { ask });
      if (!live) {
        started.stop();
        return;
      }
      stop = started.stop;
      setState(started.state);
      if (started.again !== true) return;
      const timer = setTimeout(() => void start(false), OFFLINE_RETRY_MS);
      stop = () => {
        clearTimeout(timer);
      };
    };
    void start(asks > 0);
    return () => {
      live = false;
      stop();
    };
  }, [deps, asks]);
  useEffect(() => {
    const open = () => {
      const data = takePendingAlert();
      if (data !== null) void openAlert(engine, data);
    };
    open();
    const unsubscribe = onPendingAlert(open);
    let received: { remove: () => void } | undefined;
    try {
      received = Notifications.addNotificationReceivedListener((notification) => {
        const data = alertDataOf({
          notification,
          actionIdentifier: Notifications.DEFAULT_ACTION_IDENTIFIER,
        });
        if (data?.type !== undefined && PULL_ON_ALERT.has(data.type)) void engine.syncOnce();
      });
    } catch {
      // A build without the module's native side: no alert arrives.
    }
    return () => {
      unsubscribe();
      received?.remove();
    };
  }, [engine]);
  const turnOn = useCallback(() => {
    setAsks((n) => n + 1);
  }, []);
  return <AlertsContext.Provider value={{ state, turnOn }}>{children}</AlertsContext.Provider>;
}

export function useAlerts(): AlertsHandle {
  return useContext(AlertsContext);
}
