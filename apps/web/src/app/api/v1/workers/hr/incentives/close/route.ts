import { IncentiveCloseWorkerBody } from '@shakti/contracts';
import {
  INCENTIVE_CLOSE_RUN_BUDGET_MS,
  runIncentiveClose,
} from '../../../../../../../workers/incentive-close';
import { closeLeftSignInsThen } from '../../../../../../../workers/hr/left-sign-ins';
import { nightlyWorkerRoute } from '../../../../../../../workers/nightly-route';
import { INCENTIVE_CLOSE_PATH } from '../../../../../../../workers/qstash';

export const dynamic = 'force-dynamic';
/** Seconds; the worker stops starting months well before this (`INCENTIVE_CLOSE_RUN_BUDGET_MS`). */
export const maxDuration = 60;

/**
 * The daily incentive close (HR3, docs/03-roadmap-appendix/phase5.md §8.3, docs/06-api.md §3.6).
 * Only QStash calls it, on the schedule `incentive-close-<environment>` at 19:00 UTC (00:30 IST);
 * the signature, the body and the answers are `nightlyWorkerRoute`'s. The body carries nothing the
 * run reads. The sign-ins of the people who left are closed first, where the setting says so.
 */
export const POST = nightlyWorkerRoute({
  path: INCENTIVE_CLOSE_PATH,
  job: 'incentive-close',
  logPrefix: 'hr.incentives',
  body: IncentiveCloseWorkerBody,
  budgetMs: INCENTIVE_CLOSE_RUN_BUDGET_MS,
  run: (_body, options) => closeLeftSignInsThen(() => runIncentiveClose(options), options),
});
