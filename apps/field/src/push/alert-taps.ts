import * as Notifications from 'expo-notifications';
import { alertDataOf, type AlertData } from './alerts';

/*
 * F5: an alert's tap, kept until the app is open. A tap on a locked app (or one that started the
 * app) waits here for the unlock; the open app takes it and opens its screen (`useAlertTaps`).
 */
let pending: AlertData | null = null;
const listeners = new Set<() => void>();

function keep(data: AlertData | null): void {
  if (data === null) return;
  pending = data;
  for (const listener of listeners) listener();
}

/** Listens for taps from the app's start, the one that started it included; answers the stop. */
export function listenForAlertTaps(): () => void {
  try {
    keep(alertDataOf(Notifications.getLastNotificationResponse()));
    Notifications.clearLastNotificationResponse();
  } catch {
    // A build without the module's native side: no tap to open.
  }
  const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
    keep(alertDataOf(response));
  });
  return () => {
    subscription.remove();
  };
}

/** The tap waiting to be opened, taken once. */
export function takePendingAlert(): AlertData | null {
  const data = pending;
  pending = null;
  return data;
}

export function onPendingAlert(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
