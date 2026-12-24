import {
  dropFileBytes,
  executeCommand,
  executeQuery,
  refusedLeftOvers,
  staleUploadCompanies,
  sweepUploads,
  type FileStore,
  type Logger,
} from '@shakti/domain';
import { logger as appLogger } from '../../log';
import { systemWorkersPrincipal } from '../events/system-principal';
import { everyCompany, REFUSALS_PER_COMPANY } from './refusals';

/**
 * How long an upload may stay pending before the sweep refuses it: a day, far past the 15
 * minutes its upload address lasts, so an upload still going is never swept.
 */
export const SWEEP_AFTER_MINUTES = 24 * 60;

/** The most bytes left behind that a run tries again in one company; the next run takes the rest. */
const LEFT_OVERS_PER_COMPANY = 100;

export interface SweepDeps {
  /** The environment's store, whose stray bytes the sweep deletes; none where no store exists. */
  store: FileStore | undefined;
  requestId: string;
  olderThanMinutes?: number;
  logger?: Logger;
  /** Start no deletion after this long; the next hour's run carries on. */
  budgetMs?: number;
}

export interface UploadSweepResult {
  companies: number;
  abandoned: number;
  /** Bytes the store refused, each tried again the next hour. */
  refused: number;
}

/**
 * The sweep of abandoned uploads (docs/03-roadmap-appendix/phase1.md §6.3), run by the worker
 * principal every hour (`POST /api/v1/workers/files/sweep`), in a request for each company alone:
 * 1. an upload, or a file of the platform's own, still pending a day after it began or was last
 *    tried is refused as abandoned (`files.upload.sweep`), and whatever bytes landed for it are
 *    deleted;
 * 2. bytes that should have gone before and did not, because the store refused them or the process
 *    died, are tried again (`refusedLeftOvers`): of a file refused by the checks or by this sweep,
 *    or of an upload its checked copy replaced. Each has been marked since its row stopped holding
 *    them (`files.delete_refused_since`), and the deletion takes the mark away.
 * Each deletion holds the file's row (`files.file.drop_bytes`), since a paper of the platform's own
 * may be taken up again by a later try. One the store refuses is logged; the record already says
 * the file is gone.
 */
export async function sweepAbandonedUploads(deps: SweepDeps): Promise<UploadSweepResult> {
  const log = deps.logger ?? appLogger;
  const olderThanMinutes = deps.olderThanMinutes ?? SWEEP_AFTER_MINUTES;
  const { store, requestId } = deps;
  const started = Date.now();
  const spent = () => deps.budgetMs !== undefined && Date.now() - started >= deps.budgetMs;
  const stale = new Set(
    await executeQuery(
      systemWorkersPrincipal(null),
      { entityIds: [], requestId },
      (ctx) => staleUploadCompanies(ctx, olderThanMinutes),
      { name: 'files.sweep.companies' },
    ),
  );
  const result: UploadSweepResult = { companies: stale.size, abandoned: 0, refused: 0 };
  for (const entityId of await everyCompany(requestId)) {
    const principal = systemWorkersPrincipal(entityId);
    const scope = { entityIds: [entityId], requestId };
    const due =
      store === undefined
        ? []
        : await executeQuery(
            principal,
            scope,
            (ctx) => refusedLeftOvers(ctx, entityId, store.bucket, LEFT_OVERS_PER_COMPANY),
            { name: 'files.sweep.left_overs', pool: 'app_user' },
          );
    if (stale.has(entityId)) {
      const swept = await executeCommand(principal, scope, sweepUploads, { olderThanMinutes });
      result.abandoned += swept.abandoned;
      due.push(...swept.fileIds);
    }
    if (store === undefined) continue;
    let refused = 0;
    for (const fileId of due) {
      // What is left keeps the mark its refusal set, by which the next run finds it.
      if (spent() || refused >= REFUSALS_PER_COMPANY) break;
      try {
        await executeCommand(
          principal,
          scope,
          dropFileBytes,
          { entityId, fileId },
          { fileStore: store },
        );
      } catch (error) {
        refused += 1;
        log.log('warn', 'files.sweep_delete_failed', { requestId, entityId, fileId, error });
      }
    }
    result.refused += refused;
  }
  log.log('info', 'files.sweep_run', { requestId, ...result });
  return result;
}
