import { EntityIdSchema, IdSchema, type DeliveredEvent } from '@shakti/contracts';
import {
  erasedFileCompanies,
  executeCommand,
  executeQuery,
  pendingErasedFiles,
  purgeErasedFiles,
  storedKeysOf,
  type FileStore,
  type Logger,
} from '@shakti/domain';
import { logger as appLogger } from '../../log';
import { systemWorkersPrincipal } from '../events/system-principal';
import { noteRefusals, REFUSALS_PER_COMPANY } from '../files/refusals';

/** How many of one company's files a sweep takes. */
const PER_COMPANY = 100;

export interface ErasedFilesDeps {
  store: FileStore;
  requestId: string;
  logger?: Logger;
  /** True once no further deletion may start; the hourly files sweep carries on. */
  spent?: () => boolean;
}

export interface ErasedFilesOutcome {
  deleted: number;
  refused: number;
  otherStore: number;
}

/** The event's files, each with the company that holds it. */
function erasedFiles(
  payload: Readonly<Record<string, unknown>>,
): { id: string; entityId: number }[] {
  const files = payload.files;
  if (!Array.isArray(files)) throw new Error('privacy.files.erased names no files');
  return files.map((f: unknown) => {
    const file = (f ?? {}) as { id?: unknown; entityId?: unknown };
    return { id: IdSchema.parse(file.id), entityId: EntityIdSchema.parse(file.entityId) };
  });
}

/**
 * One company's files an erasure deleted whose bytes are due (`fileIds`, or the oldest of them),
 * in that company's own request as the worker principal (`files.process`, the files path's
 * rules): every key of each is deleted from the store, then those the store deleted are recorded
 * (`privacy.files.purge`). A key the store refused leaves its file due for the next run; a file
 * kept in another store is that store's to remove.
 */
async function removeCompanyFiles(
  entityId: number,
  fileIds: readonly string[] | undefined,
  deps: ErasedFilesDeps,
  outcome: ErasedFilesOutcome,
): Promise<void> {
  const log = deps.logger ?? appLogger;
  const principal = systemWorkersPrincipal(entityId);
  const scope = { entityIds: [entityId], requestId: deps.requestId };
  const due = await executeQuery(
    principal,
    scope,
    (ctx) => pendingErasedFiles(ctx, entityId, PER_COMPANY, fileIds),
    { name: 'privacy.files.erased.due' },
  );
  const gone: string[] = [];
  const refused: string[] = [];
  for (const file of due) {
    // The hourly files sweep takes the rest; a store that keeps refusing must not hold the run.
    if (deps.spent?.() === true || refused.length >= REFUSALS_PER_COMPANY) break;
    if (file.bucket !== deps.store.bucket) {
      outcome.otherStore += 1;
      continue;
    }
    try {
      for (const key of await storedKeysOf(deps.store, file)) await deps.store.delete(key);
      gone.push(file.fileId);
    } catch (error) {
      outcome.refused += 1;
      refused.push(file.fileId);
      log.log('warn', 'privacy.erased_file_delete_failed', {
        requestId: deps.requestId,
        entityId,
        fileId: file.fileId,
        error,
      });
    }
  }
  await noteRefusals(entityId, refused, { requestId: deps.requestId, logger: log });
  if (gone.length === 0) return;
  const purged = await executeCommand(principal, scope, purgeErasedFiles, { fileIds: gone });
  outcome.deleted += purged.purged;
}

/**
 * DP1: the bytes of the files a person's erasure deleted (`privacy.files.erased`): copies of quotes
 * the law does not keep, the WhatsApp files the person sent, and the recordings and transcripts of
 * calls to them, in whichever company holds each. Each company's files are removed in that
 * company's own request (`removeCompanyFiles`); a key the store refused is left for the hourly
 * files sweep (`sweepErasedFiles`), so the delivery never fails for it.
 */
export async function deleteErasedFiles(
  event: DeliveredEvent,
  deps: ErasedFilesDeps,
): Promise<ErasedFilesOutcome> {
  const log = deps.logger ?? appLogger;
  const files = erasedFiles(event.payload);
  const byCompany = new Map<number, string[]>();
  for (const f of files) byCompany.set(f.entityId, [...(byCompany.get(f.entityId) ?? []), f.id]);
  const outcome: ErasedFilesOutcome = { deleted: 0, refused: 0, otherStore: 0 };
  for (const [entityId, ids] of byCompany) await removeCompanyFiles(entityId, ids, deps, outcome);
  log.log('info', 'privacy.files_erased', { requestId: deps.requestId, ...outcome });
  return outcome;
}

/**
 * DP1: the hourly files sweep's turn for erased files whose bytes are still due (the store refused
 * them before): it asks which companies hold one, then removes a batch of each company's in that
 * company's own request. Without a store nothing is marked.
 */
export async function sweepErasedFiles(
  deps: Omit<ErasedFilesDeps, 'store' | 'spent'> & {
    store: FileStore | undefined;
    /** Start no deletion after this long; the next hour's run carries on. */
    budgetMs?: number;
  },
): Promise<ErasedFilesOutcome & { companies: number }> {
  const log = deps.logger ?? appLogger;
  const companies = await executeQuery(
    systemWorkersPrincipal(null),
    { entityIds: [], requestId: deps.requestId },
    (ctx) => erasedFileCompanies(ctx),
    { name: 'privacy.files.erased.companies' },
  );
  const outcome: ErasedFilesOutcome = { deleted: 0, refused: 0, otherStore: 0 };
  const store = deps.store;
  const until = Date.now() + (deps.budgetMs ?? Number.POSITIVE_INFINITY);
  if (store !== undefined) {
    for (const entityId of companies) {
      const run = { ...deps, store, spent: () => Date.now() >= until };
      await removeCompanyFiles(entityId, undefined, run, outcome);
    }
  }
  log.log('info', 'privacy.erased_files_sweep_run', {
    requestId: deps.requestId,
    companies: companies.length,
    ...outcome,
  });
  return { companies: companies.length, ...outcome };
}
