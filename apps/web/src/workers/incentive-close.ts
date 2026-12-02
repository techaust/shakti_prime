import type { IncentiveCloseOutcome, Principal } from '@shakti/contracts';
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

type Scope = { entityIds: number[] } | { entityIds: number[]; requestId: string };

/** One month's close of a company, as the run asks it; tests put another in its place. */
export type CloseMonth = (
  principal: Principal,
  scope: Scope,
  input: { entityId: number; month: string },
) => Promise<IncentiveCloseOutcome>;

const closeMonthByCommand: CloseMonth = (principal, scope, input) =>
  executeCommand(principal, scope, closeIncentiveMonth, input);

/** The months a company's close still owes, as the run reads them; tests put another in its place. */
export type MonthsDue = (principal: Principal, scope: Scope, entityId: number) => Promise<string[]>;

const monthsDueByQuery: MonthsDue = (principal, scope, entityId) =>
  executeQuery(
    principal,
    scope,
    (context) => incentiveMonthsDue(context, entityId, INCENTIVE_CLOSE_MONTHS_PER_RUN),
    { name: 'incentiveMonthsDue' },
  );

export interface IncentiveCloseOptions {
  budgetMs?: number | undefined;
  now?: () => number;
  requestId?: string | undefined;
  closeMonth?: CloseMonth;
  monthsDue?: MonthsDue;
}

/**
 * The daily incentive close (HR3, docs/03-roadmap-appendix/phase5.md §8.3): every live company in
 * turn, as `system:workers` scoped to it, which holds the platform-only `hr.incentives.process`
 * and nothing a person's role holds. Each month that has ended in India and is not closed yet,
 * from the company's earliest rule or referral partner's commission on (`incentiveMonthsDue`), is
 * closed through `hr.incentive.close`, oldest first, one month a transaction; a month already
 * closed meanwhile closes nothing again. A month whose close fails is logged and counted, and the
 * run goes on with the company's next month and the next company; the next day's call tries it
 * again. Logs carry counts, never an amount.
 */
export async function runIncentiveClose(
  options: IncentiveCloseOptions = {},
): Promise<IncentiveCloseWorkerResponse> {
  const now = options.now ?? Date.now;
  const closeMonth = options.closeMonth ?? closeMonthByCommand;
  const monthsDue = options.monthsDue ?? monthsDueByQuery;
  const started = now();
  const { requestId } = options;
  const scope = (entityId: number): Scope =>
    requestId === undefined ? { entityIds: [entityId] } : { entityIds: [entityId], requestId };
  const outOfTime = () => options.budgetMs !== undefined && now() - started >= options.budgetMs;
  let companies = 0;
  let months = 0;
  let accruals = 0;
  let failed = 0;
  const answer = (done: boolean) =>
    IncentiveCloseWorkerResponse.parse({ companies, months, accruals, failed, done });
  const stopped = () => {
    logger.log('info', 'hr.incentives.close_stopped', {
      requestId,
      companies,
      months,
      accruals,
      failed,
    });
    return answer(false);
  };
  for (let entityId = 1; ; entityId += 1) {
    if (outOfTime()) return stopped();
    const principal = systemWorkersPrincipal(entityId);
    const standing = await executeQuery(
      principal,
      scope(entityId),
      (context) => companyStanding(context, entityId),
      { name: 'incentiveCloseCompany' },
    );
    if (standing === 'missing') break;
    if (standing === 'archived') continue;
    const due = await monthsDue(principal, scope(entityId), entityId);
    companies += 1;
    for (const month of due) {
      if (outOfTime()) return stopped();
      try {
        const out = await closeMonth(principal, scope(entityId), { entityId, month });
        if (out.closed) {
          months += 1;
          accruals += out.accruals;
        }
      } catch (error) {
        // One month that cannot close never stops the company's other months or the companies
        // after it; it is tried again the next day.
        failed += 1;
        logger.log('error', 'hr.incentives.close_failed', { requestId, entityId, month, error });
      }
    }
  }
  logger.log('info', 'hr.incentives.close_run', {
    requestId,
    companies,
    months,
    accruals,
    failed,
  });
  return answer(true);
}
