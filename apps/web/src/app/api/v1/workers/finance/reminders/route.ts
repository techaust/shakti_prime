import { PaymentRemindersWorkerBody } from '@shakti/contracts';
import { nightlyWorkerRoute } from '../../../../../../workers/nightly-route';
import {
  PAYMENT_REMINDERS_RUN_BUDGET_MS,
  runPaymentReminders,
} from '../../../../../../workers/payment-reminders';
import { PAYMENT_REMINDERS_PATH } from '../../../../../../workers/qstash';

export const dynamic = 'force-dynamic';
/** Seconds; the worker stops starting reminders well before this (`PAYMENT_REMINDERS_RUN_BUDGET_MS`). */
export const maxDuration = 60;

/**
 * The daily payment reminders (docs/03-roadmap-appendix/phase5.md §7.2, docs/06-api.md §3.6).
 * Only QStash calls it, on the schedule `payment-reminders-<environment>` each morning; the
 * signature, the body and the answers are `nightlyWorkerRoute`'s. The body carries nothing the
 * run reads.
 */
export const POST = nightlyWorkerRoute({
  path: PAYMENT_REMINDERS_PATH,
  job: 'payment-reminders',
  logPrefix: 'finance.reminders',
  body: PaymentRemindersWorkerBody,
  budgetMs: PAYMENT_REMINDERS_RUN_BUDGET_MS,
  run: (_body, options) => runPaymentReminders(options),
});
