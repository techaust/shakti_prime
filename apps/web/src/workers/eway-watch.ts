import { EwayWatchWorkerResponse, type EwayWatchDto } from '@shakti/contracts';
import { companyStanding, executeCommand, executeQuery, watchEwayBills } from '@shakti/domain';
import { logger } from '../log';
import { systemWorkersPrincipal } from './events/system-principal';

/**
 * How long one watch run keeps starting batches: a batch tells of at most 200 dispatches in one
 * statement and its events, well inside the twenty seconds left to the route's `maxDuration` of 60
 * seconds. A run out of time leaves the rest to the next hour's call.
 */
export const EWAY_WATCH_RUN_BUDGET_MS = 40_000;

export interface EwayWatchOptions {
  budgetMs?: number | undefined;
  now?: () => number;
  requestId?: string | undefined;
}

/**
 * The hourly e-way bill watch (D2, INV-05): every company in turn, as `system:workers` scoped to
 * it, which holds the platform-only `inventory.eway.watch` and nothing a person's role holds. Each
 * batch of `inventory.eway.watch` finds and marks the dispatches on the road whose e-way bill lapses
 * within the warning hours or has lapsed, in its own transaction; its events tell each dispatch's
 * maker and the company's Inventory Managers. The count of alerts is logged for G3's Sentry alert.
 */
export async function runEwayWatch(options: EwayWatchOptions = {}): Promise<EwayWatchWorkerResponse> {
  const now = options.now ?? Date.now;
  const started = now();
  const { requestId } = options;
  const scope = (entityId: number) =>
    requestId === undefined ? { entityIds: [entityId] } : { entityIds: [entityId], requestId };
  const outOfTime = () => options.budgetMs !== undefined && now() - started >= options.budgetMs;
  let alerted = 0;
  for (let entityId = 1; ; entityId += 1) {
    const principal = systemWorkersPrincipal(entityId);
    const standing = await executeQuery(
      principal,
      scope(entityId),
      (context) => companyStanding(context, entityId),
      { name: 'ewayWatchCompany' },
    );
    if (standing === 'missing') break;
    if (standing === 'archived') continue;
    for (;;) {
      if (outOfTime()) {
        logger.log('info', 'inventory.eway_watch_stopped', { requestId, alerted });
        return EwayWatchWorkerResponse.parse({ alerted, done: false });
      }
      const batch: EwayWatchDto = await executeCommand(
        principal,
        scope(entityId),
        watchEwayBills,
        { entityId },
      );
      alerted += batch.alerted;
      if (!batch.more) break;
    }
  }
  logger.log('info', 'inventory.eway_watch_run', { requestId, alerted });
  return EwayWatchWorkerResponse.parse({ alerted, done: true });
}
