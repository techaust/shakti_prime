import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { AppState } from 'react-native';
import type { Api } from '../auth/api';
import { endsSession, type Session } from '../auth/session';
import { useSession } from '../auth/session-context';
import { sendLeftCheckIns } from '../capture/check-in';
import type { PhotoTransport, SyncEngine, SyncStatus, SyncTransport } from './engine';
import { startSyncLoop } from './loop';

const SyncContext = createContext<SyncEngine | undefined>(undefined);

/** The engine for the screens below, without the loop: for tests, which run syncs themselves. */
export const SyncEngineProvider = SyncContext.Provider;

/**
 * The sync routes through the person's session: the bearer token kept fresh, one retry after a
 * token the phone's clock thought still good. A call the phone had no token for answers why, so
 * only a reason that ends the sign-in signs the phone out. It lasts for the sign-in it was made in.
 */
export function sessionTransport(
  api: Api,
  session: Pick<Session, 'bearerOfThisSignIn'>,
): SyncTransport {
  const withBearer = session.bearerOfThisSignIn();
  return {
    pull: (since, limit, status) =>
      withBearer((token) => api.syncPull(token, since, limit, status)),
    push: (batchKey, commands) =>
      // A yes that comes after a sign-out still takes the person's own sent work off the phone.
      withBearer((token) => api.syncPush(token, batchKey, commands), { yesStands: true }),
  };
}

/**
 * F4's three upload steps through the person's session, for F5's uploader: the presign and the
 * `complete` with the bearer kept fresh, the PUT with the presign's headers only.
 */
export function sessionPhotoTransport(
  api: Api,
  session: Pick<Session, 'withBearer'>,
): PhotoTransport {
  return {
    presign: (photo) => session.withBearer((token) => api.presignPhoto(token, photo)),
    send: (signed, photo, onProgress) => api.sendPhoto(signed, photo, onProgress),
    complete: (fileId, purpose, key) =>
      session.withBearer((token) => api.completePhoto(token, fileId, purpose, key)),
  };
}

/**
 * Holds the app's sync engine and runs its loop while the person works (on start, back on the
 * screen, every 5 minutes, sooner while offline, after a back-off when the office cannot answer, and
 * at once when the authenticator code asked again has been accepted).
 * A refusal goes to the session: an app below the minimum version shows the update gate, a phone
 * signed out at the office signs out here. A check-in the app was closed on, while it found the
 * place, or that the phone could not keep as a change, is sent first, and as the app comes back.
 */
export function SyncProvider({ engine, children }: { engine: SyncEngine; children: ReactNode }) {
  const session = useSession();
  useEffect(() => {
    // One the phone cannot keep now (it is full, or the app must be updated) stays for next time.
    const send = () => void sendLeftCheckIns(engine).catch(() => undefined);
    send();
    const back = AppState.addEventListener('change', (next) => {
      if (next === 'active') send();
    });
    return () => {
      back.remove();
    };
  }, [engine]);
  useEffect(
    () =>
      startSyncLoop(engine, {
        onForeground(listener) {
          const subscription = AppState.addEventListener('change', (next) => {
            if (next === 'active') listener();
          });
          let codeDue = session.getState().status === 'codeDue';
          const unsubscribe = session.subscribe(() => {
            const { status } = session.getState();
            if (codeDue && status === 'ready') listener();
            codeDue = status === 'codeDue';
          });
          return () => {
            subscription.remove();
            unsubscribe();
          };
        },
        onOutcome(outcome) {
          if (outcome.kind === 'refused') void session.refused(outcome.reason);
        },
        endsSession,
      }),
    [engine, session],
  );
  return <SyncContext.Provider value={engine}>{children}</SyncContext.Provider>;
}

/** The engine where the app has one (the person is signed in and the app open), else undefined. */
export function useMaybeSyncEngine(): SyncEngine | undefined {
  return useContext(SyncContext);
}

export function useSyncEngine(): SyncEngine {
  const engine = useContext(SyncContext);
  if (engine === undefined) throw new Error('useSyncEngine is used outside SyncProvider');
  return engine;
}

export function useSyncStatus(given?: SyncEngine): SyncStatus {
  const fromContext = useContext(SyncContext);
  const engine = given ?? fromContext;
  if (engine === undefined) throw new Error('useSyncStatus is used outside SyncProvider');
  return useSyncExternalStore(
    (listener) => engine.subscribe(listener),
    () => engine.getStatus(),
  );
}
