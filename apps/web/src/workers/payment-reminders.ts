import {
  DUE_REMINDERS_PAGE,
  PaymentRemindersWorkerResponse,
  type DueReminderDto,
  type PaymentReminderSent,
  type PaymentRemindersWorkerBody,
  type Principal,
  type SendPaymentReminderInput,
} from '@shakti/contracts';
import {
  executeCommand,
  executeQuery,
  istCalendarDate,
  readDueReminders,
  sendPaymentReminder,
  type KeyValue,
} from '@shakti/domain';
import { logger } from '../log';
import type { AlertSink } from '../observability/alerts';
import { formatDate, formatRupees } from '../print/format';
import {
  companyBatchRunId,
  runCompanyBatches,
  type CompanyBatchOptions,
  type CompanyBatchSpec,
} from './company-batches';
import { reportReminderFailures } from './phase5-alerts';
import { PAYMENT_REMINDERS_PATH } from './qstash';

/**
 * How long one reminder run keeps starting pages before it hands the rest to a fresh call the same
 * day (`runCompanyBatches`). A page is at most `DUE_REMINDERS_PAGE` milestones, each queued in a
 * short transaction of its own, well inside the twenty seconds left to the route's `maxDuration`
 * of 60 seconds.
 */
export const PAYMENT_REMINDERS_RUN_BUDGET_MS = 40_000;

/** Queues one reminder: `finance.reminder.send` as `system:workers` scoped to the company. */
export type SendReminder = (
  principal: Principal,
  scope: { entityIds: number[]; requestId?: string },
  input: SendPaymentReminderInput,
) => Promise<PaymentReminderSent>;

export interface PaymentRemindersOptions extends CompanyBatchOptions {
  /** How a reminder is queued; the command by default (a test stands in a failing one). */
  send?: SendReminder;
  /** Where `finance.reminders.failing` is told, and its no-repeat store; the app's by default. */
  alerts?: AlertSink;
  keyValue?: KeyValue;
}

const queueReminder: SendReminder = (principal, scope, input) =>
  executeCommand(principal, scope, sendPaymentReminder, input);

/**
 * A reminder's template values, in the order `WHATSAPP_MILESTONE_VALUES.payment_due` names them
 * before the UPI link: the order's number, the payment's name, what is still to pay and the day
 * it fell due, as the printed documents show amounts and dates.
 */
export function reminderValues(due: DueReminderDto): string[] {
  return [due.orderNo, due.label, formatRupees(due.amountDue), formatDate(due.dueOn)];
}

/** The queue's deduplication id for a hand-over of the reminders (`companyBatchRunId`). */
export function paymentRemindersRunId(
  body: PaymentRemindersWorkerBody & { runDate: string },
): string {
  return companyBatchRunId('payment-reminders', body);
}

/**
 * The daily payment reminders (docs/03-roadmap-appendix/phase5.md §7.2, PRD FIN-04): every live
 * company in turn as `system:workers` scoped to it, which holds the platform-only
 * `finance.reminders.process` and nothing a person's role holds. Each page of the company's due
 * milestones (`readDueReminders`) is queued one milestone a transaction through
 * `finance.reminder.send`, which checks everything again; a run again the same day queues nothing
 * twice. A milestone whose reminder fails is logged and counted as not sent, and the run goes on
 * with the next. When the run's time is spent, checked before each milestone, the company and
 * the last milestone done go to a fresh call the same day (`runCompanyBatches`), with the day the reminders belong to, so a long
 * day still finishes that day. Logs carry ids and counts, never a customer or an amount.
 */
export async function runPaymentReminders(
  body: PaymentRemindersWorkerBody,
  options: PaymentRemindersOptions = {},
): Promise<PaymentRemindersWorkerResponse> {
  const now = options.now ?? Date.now;
  const started = now();
  // The day in India the reminders belong to, carried by every hand-over of this run.
  const runDate = body.runDate ?? istCalendarDate(new Date(started));
  const outOfTime = () => options.budgetMs !== undefined && now() - started >= options.budgetMs;
  const send = options.send ?? queueReminder;
  let queued = 0;
  let notSent = 0;
  // G5: each company's reminders that failed in this run, for `finance.reminders.failing`.
  const failedBy = new Map<number, number>();
  const spec: CompanyBatchSpec = {
    runName: 'payment-reminders',
    logPrefix: 'finance.reminders',
    path: PAYMENT_REMINDERS_PATH,
    async batch(principal, scope, entityId, afterId) {
      const page: DueReminderDto[] = await executeQuery(
        principal,
        scope,
        (context) => readDueReminders(context, { entityId, today: runDate, afterId }),
        { name: 'paymentRemindersDue' },
      );
      let sentHere = 0;
      let done: string | null = null;
      for (const due of page) {
        // The time is checked before each milestone after the first, so a slow page never runs
        // past the route's limit: the run hands over from the last milestone done
        // (`runCompanyBatches` checks the time again before the next page).
        if (done !== null && outOfTime()) {
          queued += sentHere;
          return { count: sentHere, nextAfterId: done };
        }
        try {
          const sent = await send(principal, scope, {
            entityId,
            milestoneId: due.milestoneId,
            remindedOn: runDate,
            values: reminderValues(due),
          });
          if (sent.outcome === 'queued') sentHere += 1;
          else notSent += 1;
        } catch (error) {
          // One milestone that cannot be reminded never stops the others; it is tried again the
          // next day.
          notSent += 1;
          failedBy.set(entityId, (failedBy.get(entityId) ?? 0) + 1);
          logger.log('error', 'finance.reminder_failed', {
            requestId: scope.requestId,
            entityId,
            milestoneId: due.milestoneId,
            error,
          });
        }
        done = due.milestoneId;
      }
      queued += sentHere;
      const last = page.at(-1);
      return {
        count: sentHere,
        nextAfterId:
          last === undefined || page.length < DUE_REMINDERS_PAGE ? null : last.milestoneId,
      };
    },
  };
  const result = await runCompanyBatches(spec, { ...body, runDate }, options);
  await reportReminderFailures(failedBy, {
    requestId: options.requestId,
    runDate,
    alerts: options.alerts,
    keyValue: options.keyValue,
  });
  return PaymentRemindersWorkerResponse.parse({ queued, notSent, done: result.done });
}
