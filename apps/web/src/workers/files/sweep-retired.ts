import { RETIRED_FILES_SWEEP_LIMIT } from '@shakti/contracts';
import {
  companyStanding,
  executeCommand,
  executeQuery,
  recordRetiredFilesDeleted,
  retiredFilesDue,
  type FileStore,
  type Logger,
} from '@shakti/domain';
import { logger as appLogger } from '../../log';
import { systemWorkersPrincipal } from '../events/system-principal';

const HOUR_MS = 60 * 60 * 1000;

/**
 * How long after a file was replaced the sweep deletes its key again and records it deleted: far
 * past a render still running when the file was retired, whose late bytes would otherwise stay
 * under a key already recorded as gone.
 */
export const RETIRED_AFTER_MS = HOUR_MS;

/**
 * How many files the store may refuse in one company before the run leaves that company for the
 * next hour, so a company whose files it keeps refusing never uses up the other companies' time.
 */
export const RETIRED_REFUSALS_PER_COMPANY = 3;

export interface RetiredSweepDeps {
  /** The environment's store, whose retired files the sweep deletes; none where no store exists. */
  store: FileStore | undefined;
  requestId: string;
  logger?: Logger;
  /** Start no new company or deletion after this long; the next hour's run carries on. */
  budgetMs?: number;
  now?: () => Date;
}

export interface RetiredSweepResult {
  companies: number;
  /** Retired files whose bytes are gone and which are recorded deleted. */
  deleted: number;
  /** Files the store refused, each logged by its ids and left for the next hour. */
  failures: number;
}

/** Every company's id, archived ones too, each asked for in a request of its own. */
async function companyIds(requestId: string): Promise<number[]> {
  const ids: number[] = [];
  for (let entityId = 1; ; entityId += 1) {
    const standing = await executeQuery(
      systemWorkersPrincipal(entityId),
      { entityIds: [entityId], requestId },
      (ctx) => companyStanding(ctx, entityId),
      { name: 'files.retired.company' },
    );
    if (standing === 'missing') return ids;
    ids.push(entityId);
  }
}

/**
 * The bytes of the files a newer one replaced (`files.document.retire`: a company's earlier proof
 * pages, each printing its bank account in full, and the earlier editions of its role guides). The
 * render worker deletes them at once; this part of the hourly files sweep deletes each key again,
 * for each company in turn in a request for that company alone, and records it
 * (`files.document.record_deleted`), so a deletion the store refused is tried again, hour after
 * hour, until it is done. A file the store refuses is never recorded deleted, and bytes a live file
 * still uses are never deleted (`app.retired_files_due()`). Slow or refused files cannot hold the
 * others back: each hour starts at the next company, takes a company's files in an order of that
 * hour's own, and leaves a company after a few refusals (`RETIRED_REFUSALS_PER_COMPANY`). Without a
 * store the files wait.
 */
export async function sweepRetiredFiles(deps: RetiredSweepDeps): Promise<RetiredSweepResult> {
  const log = deps.logger ?? appLogger;
  const now = deps.now ?? (() => new Date());
  const started = now().getTime();
  const spent = () => deps.budgetMs !== undefined && now().getTime() - started >= deps.budgetMs;
  const result: RetiredSweepResult = { companies: 0, deleted: 0, failures: 0 };
  const store = deps.store;
  if (store === undefined) return result;
  const before = new Date(started - RETIRED_AFTER_MS);

  const companies = await companyIds(deps.requestId);
  const first = Math.floor(started / HOUR_MS) % Math.max(companies.length, 1);
  for (const entityId of [...companies.slice(first), ...companies.slice(0, first)]) {
    if (spent()) break;
    const principal = systemWorkersPrincipal(entityId);
    const scope = { entityIds: [entityId], requestId: deps.requestId };
    result.companies += 1;
    const due = await executeQuery(
      principal,
      scope,
      (ctx) => retiredFilesDue(ctx, store.bucket, before, RETIRED_FILES_SWEEP_LIMIT),
      { name: 'files.retired.due' },
    );
    const gone: string[] = [];
    let refused = 0;
    for (const file of due) {
      if (spent() || refused >= RETIRED_REFUSALS_PER_COMPANY) break;
      try {
        await store.delete(file.key);
        gone.push(file.fileId);
      } catch (error) {
        refused += 1;
        result.failures += 1;
        log.log('error', 'files.retired_delete_failed', {
          requestId: deps.requestId,
          entityId,
          fileId: file.fileId,
          error,
        });
      }
    }
    if (gone.length === 0) continue;
    const recorded = await executeCommand(principal, scope, recordRetiredFilesDeleted, {
      entityId,
      fileIds: gone,
      before: before.toISOString(),
    });
    result.deleted += recorded.deleted;
  }
  log.log('info', 'files.retired_run', { requestId: deps.requestId, ...result });
  return result;
}
