import { REFUSED_FILES_LIMIT, type Principal } from '@shakti/contracts';
import {
  companyStanding,
  executeCommand,
  executeQuery,
  recordRefusedFiles,
  type Logger,
} from '@shakti/domain';
import { systemWorkersPrincipal } from '../events/system-principal';

/**
 * How many files the store may refuse in one company before a sweep leaves that kind of the
 * company for the next hour, so what it keeps refusing never uses up the others' time.
 */
export const REFUSALS_PER_COMPANY = 3;

/** Every company's id, archived ones too, each asked for in a request for that company alone. */
export async function everyCompany(requestId: string): Promise<number[]> {
  const ids: number[] = [];
  for (let entityId = 1; ; entityId += 1) {
    const standing = await executeQuery(
      systemWorkersPrincipal(entityId),
      { entityIds: [entityId], requestId },
      (ctx) => companyStanding(ctx, entityId),
      { name: 'files.sweep.company' },
    );
    if (standing === 'missing') return ids;
    ids.push(entityId);
  }
}

/**
 * Marks the files of one company the store would not delete (`files.file.record_refused`), so
 * whoever looks after the system is told once it has gone on for two days (`refused-notice.ts`).
 * Each sweep calls it beside its own log line. The deletion is tried again whatever comes of this,
 * so a mark that cannot be written is logged and fails nothing.
 */
export async function noteRefusals(
  entityId: number,
  fileIds: readonly string[],
  deps: { requestId: string; logger: Logger; principal?: Principal },
): Promise<void> {
  if (fileIds.length === 0) return;
  try {
    await executeCommand(
      deps.principal ?? systemWorkersPrincipal(entityId),
      { entityIds: [entityId], requestId: deps.requestId },
      recordRefusedFiles,
      { entityId, fileIds: fileIds.slice(0, REFUSED_FILES_LIMIT) },
    );
  } catch (error) {
    deps.logger.log('error', 'files.refusal_not_marked', {
      requestId: deps.requestId,
      entityId,
      files: fileIds.length,
      error,
    });
  }
}
