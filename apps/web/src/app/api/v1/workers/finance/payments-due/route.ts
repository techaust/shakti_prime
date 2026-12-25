import { PaymentsDueWorkerBody } from '@shakti/contracts';
import { nightlyWorkerRoute } from '../../../../../../workers/nightly-route';
import { PAYMENTS_DUE_RUN_BUDGET_MS, runPaymentsDue } from '../../../../../../workers/payments-due';
import { PAYMENTS_DUE_PATH } from '../../../../../../workers/qstash';

export const dynamic = 'force-dynamic';
/** Seconds; the worker stops starting orders well before this (`PAYMENTS_DUE_RUN_BUDGET_MS`). */
export const maxDuration = 60;

/**
 * The morning look for payments whose day has come (docs/runs/phase7/fu-goods-and-money.md,
 * docs/06-api.md §3.6). Only QStash calls it, on the schedule `payments-due-<environment>` an hour
 * before the reminders; the signature, the body and the answers are `nightlyWorkerRoute`'s. The
 * schedule's body is empty; a run out of time hands the rest to a fresh call the same day with the
 * company, the order it reached and the day.
 */
export const POST = nightlyWorkerRoute({
  path: PAYMENTS_DUE_PATH,
  job: 'payments-due',
  logPrefix: 'finance.payments_due',
  body: PaymentsDueWorkerBody,
  budgetMs: PAYMENTS_DUE_RUN_BUDGET_MS,
  run: (body, options) => runPaymentsDue(body, options),
});
