import { IncentiveCloseWorkerResponse } from '@shakti/contracts';
import {
  closeIncentiveMonth,
  companyStanding,
  executeCommand,
  executeQuery,
  incentiveMonthsDue,
} from '@shakti/domain';
import { logger } from '../log';
import { systemWorkersPrincipal } from './events/system-principal';

/**
 * How long one run keeps starting months: each is one `hr.incentive.close` of a company's month
 * in its own transaction, well inside the twenty seconds left to the route's `maxDuration` of 60
 * seconds. A run out of time leaves the rest to the next day's call, which closes them first.
 */
export const INCENTIVE_CLOSE_RUN_BUDGET_MS = 40_000;

/** The most months one company closes in a run: a missed week catches up in one call. */
export const INCENTIVE_CLOSE_MONTHS_PER_RUN = 12;

export interface IncentiveCloseOptions {
  budgetMs?: number | undefined;
  now?: () => number;
  requestId?: string | undefined;
}

/**
 * The daily incentive close (HR3, docs/03-roadmap-appendix/phase5.md §8.3): every live company in
 * turn, as `system:workers` scoped to it, which holds the platform-only `hr.incentives.process`
 * and nothing a person's role holds. Each month that has ended in India and is not closed yet,
 * from the company's earliest rule on (`incentiveMonthsDue`), is closed through
 * `hr.incentive.close`, oldest first, one month a transaction; a month already closed meanwhile
 * closes nothing again. Logs carry counts, never an amount.
 */
export async function runIncentiveClose(
  options: IncentiveCloseOptions = {},
): Promise<IncentiveCloseWorkerResponse> {
  const now = options.now ?? Date.now;
  const started = now();
  const { requestId } = options;
  const scope = (entityId: number) =>
    requestId === undefined ? { entityIds: [entityId] } : { entityIds: [entityId], requestId };
  const outOfTime = () => options.budgetMs !== undefined && now() - started >= options.budgetMs;
  let companies = 0;
  let months = 0;
  let accruals = 0;
  const answer = (done: boolean) =>
    IncentiveCloseWorkerResponse.parse({ companies, months, accruals, done });
  for (let entityId = 1; ; entityId += 1) {
    if (outOfTime()) {
      logger.log('info', 'hr.incentives.close_stopped', { requestId, companies, months, accruals });
      return answer(false);
    }
    const principal = systemWorkersPrincipal(entityId);
    const standing = await executeQuery(
      principal,
      scope(entityId),
      (context) => companyStanding(context, entityId),
      { name: 'incentiveCloseCompany' },
    );
    if (standing === 'missing') break;
    if (standing === 'archived') continue;
    const due = await executeQuery(
      principal,
      scope(entityId),
      (context) => incentiveMonthsDue(context, entityId, INCENTIVE_CLOSE_MONTHS_PER_RUN),
      { name: 'incentiveMonthsDue' },
    );
    companies += 1;
    for (const month of due) {
      if (outOfTime()) {
        logger.log('info', 'hr.incentives.close_stopped', {
          requestId,
          companies,
          months,
          accruals,
        });
        return answer(false);
      }
      const out = await executeCommand(principal, scope(entityId), closeIncentiveMonth, {
        entityId,
        month,
      });
      if (out.closed) {
        months += 1;
        accruals += out.accruals;
      }
    }
  }
  logger.log('info', 'hr.incentives.close_run', { requestId, companies, months, accruals });
  return answer(true);
}
