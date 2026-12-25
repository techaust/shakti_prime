import {
  ORDERS_TO_FOLLOW_PAGE,
  PaymentsDueWorkerResponse,
  type FollowOrderOutcome,
  type PaymentsDueWorkerBody,
  type Principal,
} from '@shakti/contracts';
import {
  executeCommand,
  executeQuery,
  followOrder,
  istCalendarDate,
  readOrdersToFollow,
} from '@shakti/domain';
import { logger } from '../log';
import {
  companyBatchRunId,
  runCompanyBatches,
  type CompanyBatchOptions,
  type CompanyBatchSpec,
} from './company-batches';
import { PAYMENTS_DUE_PATH } from './qstash';

/**
 * How long one look keeps starting pages before it hands the rest to a fresh call the same day
 * (`runCompanyBatches`), well inside the route's `maxDuration` of 60 seconds.
 */
export const PAYMENTS_DUE_RUN_BUDGET_MS = 40_000;

/** Follows one order: `finance.order.follow` as `system:workers` scoped to the company. */
export type FollowOne = (
  principal: Principal,
  scope: { entityIds: number[]; requestId?: string },
  input: { entityId: number; orderId: string },
) => Promise<FollowOrderOutcome>;

export interface PaymentsDueOptions extends CompanyBatchOptions {
  /** How an order is followed; the command by default (a test stands in a failing one). */
  follow?: FollowOne;
}

const followOne: FollowOne = (principal, scope, input) =>
  executeCommand(principal, scope, followOrder, input);

/** The queue's deduplication id for a hand-over of the look (`companyBatchRunId`). */
export function paymentsDueRunId(body: PaymentsDueWorkerBody & { runDate: string }): string {
  return companyBatchRunId('payments-due', body);
}

/**
 * The morning look for payments whose day has come (docs/runs/phase7/fu-goods-and-money.md): every
 * live company in turn as `system:workers` scoped to it, which holds the platform-only
 * `finance.milestones.process`. Each page of the company's orders (`readOrdersToFollow`) is followed
 * one order a transaction, so an order that cannot be followed is logged and never stops the others,
 * and a run again the same day changes nothing twice. When the run's time is spent, checked before
 * each order, the company and the last order done go to a fresh call the same day. Logs carry ids
 * and counts, never a customer or an amount.
 */
export async function runPaymentsDue(
  body: PaymentsDueWorkerBody,
  options: PaymentsDueOptions = {},
): Promise<PaymentsDueWorkerResponse> {
  const now = options.now ?? Date.now;
  const started = now();
  const runDate = body.runDate ?? istCalendarDate(new Date(started));
  const outOfTime = () => options.budgetMs !== undefined && now() - started >= options.budgetMs;
  const follow = options.follow ?? followOne;
  const did = { changed: 0, fellDue: 0, failed: 0 };
  const spec: CompanyBatchSpec = {
    runName: 'payments-due',
    logPrefix: 'finance.payments_due',
    path: PAYMENTS_DUE_PATH,
    async batch(principal, scope, entityId, afterId) {
      const page = await executeQuery(
        principal,
        scope,
        (context) => readOrdersToFollow(context, { entityId, afterId }),
        { name: 'ordersToFollow' },
      );
      let changed = 0;
      let done: string | null = null;
      for (const orderId of page) {
        // Checked before each order after the first, so a slow page never runs past the limit.
        if (done !== null && outOfTime()) return { count: changed, nextAfterId: done };
        try {
          const outcome = await follow(principal, scope, { entityId, orderId });
          did.fellDue += outcome.fellDue;
          if (outcome.fellDue > 0 || outcome.state !== null) {
            changed += 1;
            did.changed += 1;
          }
        } catch (error) {
          did.failed += 1;
          logger.log('error', 'finance.order_follow_failed', {
            requestId: scope.requestId,
            entityId,
            orderId,
            error,
          });
        }
        done = orderId;
      }
      return { count: changed, nextAfterId: page.length < ORDERS_TO_FOLLOW_PAGE ? null : done };
    },
  };
  const result = await runCompanyBatches(spec, { ...body, runDate }, options);
  logger.log('info', 'finance.payments_due_done', { requestId: options.requestId, ...did });
  return PaymentsDueWorkerResponse.parse({ ...did, done: result.done });
}
