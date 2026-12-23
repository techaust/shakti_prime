import { Q } from '@nozbe/watermelondb';
import { useEffect, useState } from 'react';
import { PHOTO_MISSING } from '../auth/api';
import { useUploadStatus } from '../uploads/upload-context';
import type { Change } from './change-names';
import type { SyncEngine } from './engine';
import type { PhotoModel, PhotoPurpose } from './models';
import { SYNC_TABLES } from './schema';
import { useSyncStatus } from './sync-context';

/** A change that waits on the phone, or waited there when the person opened the list. */
export interface KeptChange extends Change {
  id: string;
  /** When it was made, by the office's clock. */
  at: string;
  photos: readonly string[];
  /** Still here to be sent; with the office; or held for the person in To check. */
  standing: 'waiting' | 'sent' | 'toCheck';
}

export interface KeptPhoto {
  id: string;
  purpose: PhotoPurpose;
  takenAt: string;
}

export interface Kept {
  /** False until the phone has read what it holds. */
  read: boolean;
  changes: readonly KeptChange[];
  /** The photos the office does not have yet, the oldest first. */
  photos: readonly KeptPhoto[];
}

const NOTHING: Kept = { read: false, changes: [], photos: [] };

async function readNow(engine: SyncEngine) {
  const waiting = await engine.waitingCommands();
  const photos = await engine.database
    .get<PhotoModel>(SYNC_TABLES.photos)
    .query(Q.where('owner', engine.owner), Q.where('file_id', null), Q.sortBy('taken_at', Q.asc))
    .fetch();
  return {
    changes: waiting.map((c): KeptChange => ({
      id: c.id,
      name: c.name,
      recordId: c.recordId,
      input: c.input,
      at: c.clientTime,
      photos: c.photos,
      standing: 'waiting',
    })),
    held: new Set((await engine.toCheck()).map((c) => c.id)),
    photos: photos
      .filter((p) => p.lastReason !== PHOTO_MISSING)
      .map((p) => ({ id: p.id, purpose: p.purpose, takenAt: p.takenAt })),
  };
}

/**
 * What the phone keeps for the office, read again as each change or photo goes. What went while
 * the list was open stays on it, so that the person sees that it went; the next time it is gone.
 */
export function useKept(engine: SyncEngine, shown: boolean): Kept {
  const { waiting, toCheck, lastSyncedAt } = useSyncStatus(engine);
  const { waiting: photosWaiting, landed } = useUploadStatus();
  const [kept, setKept] = useState<Kept>(NOTHING);
  useEffect(() => {
    if (!shown) {
      setKept(NOTHING);
      return;
    }
    let live = true;
    void engine.database
      .read(() => readNow(engine))
      .then(({ changes, held, photos }) => {
        if (!live) return;
        const still = new Set(changes.map((c) => c.id));
        setKept((before) => ({
          read: true,
          photos,
          // In their order: what has gone keeps its place among those still here.
          changes: [
            ...before.changes.map((c): KeptChange => {
              if (still.has(c.id)) return c;
              return { ...c, standing: held.has(c.id) ? 'toCheck' : 'sent' };
            }),
            ...changes.filter((c) => !before.changes.some(({ id }) => id === c.id)),
          ],
        }));
      });
    return () => {
      live = false;
    };
  }, [engine, shown, waiting, toCheck, lastSyncedAt, photosWaiting, landed.size]);
  return kept;
}
