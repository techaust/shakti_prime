import { useState } from 'react';
import { useSession } from '../auth/session-context';
import { useMaybeUploads, useUploadStatus } from '../uploads/upload-context';
import type { SyncEngine } from './engine';
import { useSyncStatus } from './sync-context';

/** Send now: the changes and the photos both, at once, whatever back-off they wait out. */
export function useSendNow(engine: SyncEngine | undefined): { sending: boolean; send: () => void } {
  const uploads = useMaybeUploads();
  const session = useSession();
  const { running } = useSyncStatus(engine);
  const photos = useUploadStatus();
  const [asked, setAsked] = useState(false);
  return {
    sending: asked || running || photos.sending !== null,
    send() {
      if (engine === undefined) return;
      setAsked(true);
      uploads?.kick(true);
      void engine
        .syncOnce()
        .then((outcome) => {
          if (outcome.kind === 'refused') void session.refused(outcome.reason);
        })
        .finally(() => {
          setAsked(false);
        });
    },
  };
}
