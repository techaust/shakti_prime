import { EwayWatchWorkerBody } from '@shakti/contracts';
import { EWAY_WATCH_RUN_BUDGET_MS, runEwayWatch } from '../../../../../../workers/eway-watch';
import { nightlyWorkerRoute } from '../../../../../../workers/nightly-route';
import { EWAY_WATCH_PATH } from '../../../../../../workers/qstash';

export const dynamic = 'force-dynamic';
/** Seconds; the worker stops taking new batches well before this (`EWAY_WATCH_RUN_BUDGET_MS`). */
export const maxDuration = 60;

/**
 * D2: the hourly e-way bill watch (docs/03-roadmap-appendix/phase3.md §8.1, docs/06-api.md §3.6).
 * Only QStash calls it, on the schedule `eway-watch-<environment>` at a quarter past each hour; the
 * signature, the body and the answers are `nightlyWorkerRoute`'s. The body carries nothing the run
 * reads.
 */
export const POST = nightlyWorkerRoute({
  path: EWAY_WATCH_PATH,
  job: 'eway-watch',
  logPrefix: 'inventory.eway_watch',
  body: EwayWatchWorkerBody,
  budgetMs: EWAY_WATCH_RUN_BUDGET_MS,
  run: (_body, options) => runEwayWatch(options),
});
