import {
  executeCommand,
  executeQuery,
  expiredPrivacyExportCompanies,
  expirePrivacyExports,
  type FileStore,
  type Logger,
} from '@shakti/domain';
import { logger as appLogger } from '../../log';
import { systemWorkersPrincipal } from '../events/system-principal';

export interface PrivacyExportSweepDeps {
  /** The environment's store, whose bytes the sweep deletes; none where no store exists. */
  store: FileStore | undefined;
  requestId: string;
  logger?: Logger;
}

/**
 * DP1: the removal of exports no person may open any more, run by the hourly files sweep as the
 * worker principal, as the sweep of abandoned uploads is: it asks which companies hold one, then,
 * in a request for each company alone, marks a batch of them deleted (`privacy.export.expire`)
 * and deletes their bytes from the store. A deletion that fails is logged; the record already
 * says the export is gone, and nobody can open it.
 */
export async function sweepPrivacyExports(
  deps: PrivacyExportSweepDeps,
): Promise<{ companies: number; expired: number }> {
  const log = deps.logger ?? appLogger;
  const companies = await executeQuery(
    systemWorkersPrincipal(null),
    { entityIds: [], requestId: deps.requestId },
    (ctx) => expiredPrivacyExportCompanies(ctx),
    { name: 'privacy.export.sweep.companies' },
  );
  let expired = 0;
  for (const entityId of companies) {
    const swept = await executeCommand(
      systemWorkersPrincipal(entityId),
      { entityIds: [entityId], requestId: deps.requestId },
      expirePrivacyExports,
      { limit: 100 },
    );
    expired += swept.expired;
    for (const key of swept.keys) {
      try {
        await deps.store?.delete(key);
      } catch (error) {
        log.log('warn', 'privacy.export_delete_failed', { requestId: deps.requestId, error });
      }
    }
  }
  log.log('info', 'privacy.export_sweep_run', {
    requestId: deps.requestId,
    companies: companies.length,
    expired,
  });
  return { companies: companies.length, expired };
}
