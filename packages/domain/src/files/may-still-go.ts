import type { Principal } from '@shakti/contracts';
import { executeCommand } from '../command/execute';
import { recordRefusedFiles } from '../commands/files/stored-bytes';
import type { Logger } from '../ports/logger';

/**
 * Marks a file whose deletion the store did not answer, so that the next try under the same key
 * waits until the store can no longer carry it out (`assertNotBeingDeleted()`). Best effort: it runs
 * after a failure that is the one to report, and the hourly files sweep finds the row without it.
 */
export async function markMayStillGo(
  principal: Principal,
  scope: { entityIds: number[]; requestId?: string },
  file: { entityId: number; fileId: string },
  log: Logger,
): Promise<void> {
  try {
    await executeCommand(principal, scope, recordRefusedFiles, {
      entityId: file.entityId,
      fileIds: [file.fileId],
      waiting: true,
    });
  } catch (error) {
    log.log('warn', 'files.refusal_not_marked', { ...file, error });
  }
}
