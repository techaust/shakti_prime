import {
  duePrivacyExports,
  executeCommand,
  executeQuery,
  expiredPrivacyExportCompanies,
  expirePrivacyExports,
  type FileStore,
  type Logger,
} from '@shakti/domain';
import { logger as appLogger } from '../../log';
import { systemWorkersPrincipal } from '../events/system-principal';
import { noteRefusals, REFUSALS_PER_COMPANY } from '../files/refusals';

/** How many of one company's exports a run takes. */
const PER_COMPANY = 100;

export interface PrivacyExportSweepDeps {
  /** The environment's store, whose bytes the sweep deletes; none where no store exists. */
  store: FileStore | undefined;
  requestId: string;
  logger?: Logger;
  /** Start no deletion after this long; the next hour's run carries on. */
  budgetMs?: number;
}

/**
 * DP1: the removal of exports no person may open any more, run by the hourly files sweep as the
 * worker principal: it asks which companies hold one, then, in a request for each company alone,
 * deletes the bytes of a batch of them from the store and marks deleted only those the store
 * deleted (`privacy.export.expire`). A key the store refused stays due, so the next run tries it
 * again; without a store nothing is marked.
 */
export async function sweepPrivacyExports(
  deps: PrivacyExportSweepDeps,
): Promise<{ companies: number; expired: number; refused: number }> {
  const log = deps.logger ?? appLogger;
  const companies = await executeQuery(
    systemWorkersPrincipal(null),
    { entityIds: [], requestId: deps.requestId },
    (ctx) => expiredPrivacyExportCompanies(ctx),
    { name: 'privacy.export.sweep.companies' },
  );
  let expired = 0;
  let refused = 0;
  const store = deps.store;
  if (store === undefined) return { companies: companies.length, expired, refused };
  const until = Date.now() + (deps.budgetMs ?? Number.POSITIVE_INFINITY);
  for (const entityId of companies) {
    const scope = { entityIds: [entityId], requestId: deps.requestId };
    const due = await executeQuery(
      systemWorkersPrincipal(entityId),
      scope,
      (ctx) => duePrivacyExports(ctx, entityId, PER_COMPANY),
      { name: 'privacy.export.sweep.due' },
    );
    const gone: string[] = [];
    const kept: string[] = [];
    for (const file of due) {
      if (Date.now() >= until || kept.length >= REFUSALS_PER_COMPANY) break;
      try {
        await store.delete(file.key);
        gone.push(file.fileId);
      } catch (error) {
        refused += 1;
        kept.push(file.fileId);
        log.log('warn', 'privacy.export_delete_failed', { requestId: deps.requestId, error });
      }
    }
    await noteRefusals(entityId, kept, { requestId: deps.requestId, logger: log });
    if (gone.length === 0) continue;
    const swept = await executeCommand(
      systemWorkersPrincipal(entityId),
      scope,
      expirePrivacyExports,
      {
        fileIds: gone,
      },
    );
    expired += swept.expired;
  }
  log.log('info', 'privacy.export_sweep_run', {
    requestId: deps.requestId,
    companies: companies.length,
    expired,
    refused,
  });
  return { companies: companies.length, expired, refused };
}
