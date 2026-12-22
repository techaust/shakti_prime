import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import { endsSession } from '../auth/session';
import { useSession } from '../auth/session-context';
import type { UploadStatus, Uploader } from './uploader';
import { startUploadLoop } from './uploader';

/** The uploader and its loop's `kick` (Send now), for the screens below. */
interface UploadHandle {
  uploader: Uploader;
  /** Starts the uploader at once; `force` (Send now) does not wait out a back-off. */
  kick: (force?: boolean) => void;
}

const UploadContext = createContext<UploadHandle | undefined>(undefined);

/** The uploader for the screens below, without the loop: for tests, which run it themselves. */
export const UploadHandleProvider = UploadContext.Provider;

/**
 * F5: runs the uploader while the person works (`startUploadLoop`): at once, back on the screen,
 * when a photo is kept, on Send now and every 30 seconds while photos wait. A refusal that ends the
 * session goes to the session, as the sync's does. `onReady` hands the loop's `kick` to whoever
 * keeps photos (the engine's `onPhotoKept`). A lock or sign-out ends the loop with the screens; the
 * uploader is the app's own (`appUploader`), so the next opening's loop waits for a run still going.
 */
export function UploadProvider({
  uploader,
  onReady,
  children,
}: {
  uploader: Uploader;
  onReady?: (kick: (force?: boolean) => void) => void;
  children: ReactNode;
}) {
  const session = useSession();
  const [handle, setHandle] = useState<UploadHandle | undefined>(undefined);
  useEffect(() => {
    const loop = startUploadLoop(uploader, {
      onForeground(listener) {
        const subscription = AppState.addEventListener('change', (next) => {
          if (next === 'active') listener();
        });
        return () => {
          subscription.remove();
        };
      },
      onRun(run) {
        if (run.kind === 'refused' && endsSession(run.reason)) void session.refused(run.reason);
      },
    });
    setHandle({ uploader, kick: loop.kick });
    onReady?.(loop.kick);
    return loop.stop;
  }, [uploader, session, onReady]);
  return (
    <UploadContext.Provider value={handle ?? { uploader, kick: () => undefined }}>
      {children}
    </UploadContext.Provider>
  );
}

/** The uploader where the app has one (signed in and open), else undefined. */
export function useMaybeUploads(): UploadHandle | undefined {
  return useContext(UploadContext);
}

const IDLE: UploadStatus = { waiting: 0, oldestTakenAt: null, sending: null, landed: new Set() };

/** What the uploader is doing now; nothing waiting where the app has no uploader. */
export function useUploadStatus(): UploadStatus {
  const handle = useContext(UploadContext);
  return useSyncExternalStore(
    (listener) => handle?.uploader.subscribe(listener) ?? (() => undefined),
    () => handle?.uploader.getStatus() ?? IDLE,
  );
}
