import { IdSchema, type DeliveredEvent, type Principal } from '@shakti/contracts';
import { executeQuery, getStoredFile, type FileStore, type Logger } from '@shakti/domain';
import { logger as appLogger } from '../../log';

export interface ErasedFilesDeps {
  /** `system:workers` for the event's company, which reads every file of it (`files.process`). */
  principal: Principal;
  requestId: string;
  store: FileStore;
  logger?: Logger;
}

/**
 * DP1: the bytes of the files a person's erasure marked deleted (`privacy.files.erased`): copies of
 * quotes the law does not keep, the WhatsApp files the person sent, and the recordings and
 * transcripts of calls to them. Each file's key, and the original its checks kept, is deleted
 * from the store with every version; a file not marked deleted is left alone. A deletion the
 * store refuses fails the delivery, which the queue tries again.
 */
export async function deleteErasedFiles(
  event: DeliveredEvent,
  deps: ErasedFilesDeps,
): Promise<{ deleted: number }> {
  const log = deps.logger ?? appLogger;
  const ids = IdSchema.array().parse(event.payload.fileIds);
  const scope = { entityIds: [event.entityId], requestId: deps.requestId };
  let deleted = 0;
  for (const id of ids) {
    const file = await executeQuery(deps.principal, scope, (ctx) => getStoredFile(ctx, id), {
      name: 'privacy.files.erased.file',
    });
    if (file === undefined || file.deletedAt === null) continue;
    for (const key of [file.key, file.originalKey]) {
      if (key !== undefined) await deps.store.delete(key);
    }
    deleted += 1;
  }
  log.log('info', 'privacy.files_erased', { requestId: deps.requestId, files: deleted });
  return { deleted };
}
