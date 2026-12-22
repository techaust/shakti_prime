import type { PhotoFiles } from '../jobs/photo-files';
import type { PhotoTransport, SyncEngine, SyncOutcome } from '../sync/engine';
import { createUploader, type Uploader } from '../uploads/uploader';

/**
 * F5: the engine with the uploader beside it, as the app runs them, for the tests written when
 * F4's engine uploaded a command's photos itself in its push round: each `syncOnce()` first sends
 * the waiting photos (Send now), then syncs. No signal for the uploader is no signal for the sync.
 */
export function withUploads(
  engine: SyncEngine,
  photos: PhotoTransport,
  options: { now?: () => number; files?: PhotoFiles; owner?: string } = {},
): SyncEngine & { uploader: Uploader } {
  const uploader = createUploader(engine.database, photos, {
    owner: options.owner ?? '',
    ...(options.now === undefined ? {} : { now: options.now }),
    ...(options.files === undefined ? {} : { files: options.files }),
  });
  return {
    ...engine,
    uploader,
    async syncOnce(): Promise<SyncOutcome> {
      const run = await uploader.runOnce(true);
      if (run.kind === 'offline') return { kind: 'offline' };
      return engine.syncOnce();
    },
  };
}
