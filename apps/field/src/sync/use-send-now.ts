import { useEffect, useRef, useState } from 'react';
import { useSession } from '../auth/session-context';
import { useMaybeUploads, useUploadStatus } from '../uploads/upload-context';
import type { SyncEngine } from './engine';
import { useSyncStatus } from './sync-context';

/** Send now: the changes and the photos both, at once, whatever back-off they wait out. */
export function useSendNow(engine: SyncEngine | undefined): { sending: boolean; send: () => void } {
  const uploads = useMaybeUploads();
  const session = useSession();
  const { running, waiting, offline } = useSyncStatus(engine);
  const photos = useUploadStatus();
  const [asked, setAsked] = useState(false);
  /** How many photos had landed when the person asked, until what they asked for is seen through. */
  const landedBefore = useRef<number | undefined>(undefined);
  const sync = (to: SyncEngine) => {
    setAsked(true);
    void to
      .syncOnce()
      .then((outcome) => {
        if (outcome.kind === 'refused') void session.refused(outcome.reason);
      })
      .finally(() => {
        setAsked(false);
      });
  };
  const over = !asked && !running && photos.sending === null && photos.waiting === 0;
  useEffect(() => {
    const before = landedBefore.current;
    if (engine === undefined || before === undefined || !over) return;
    // A photo that landed while the changes were being sent lets its own go: once more, no further.
    landedBefore.current = undefined;
    if (photos.landed.size > before && waiting > 0 && !offline) sync(engine);
  });
  return {
    sending: asked || running || photos.sending !== null,
    send() {
      if (engine === undefined) return;
      landedBefore.current = photos.landed.size;
      uploads?.kick(true);
      sync(engine);
    },
  };
}
