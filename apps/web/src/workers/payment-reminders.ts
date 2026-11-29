import {
  PaymentRemindersWorkerResponse,
  type DueReminderDto,
  type PaymentReminderSent,
} from '@shakti/contracts';
import {
  companyStanding,
  executeCommand,
  executeQuery,
  istCalendarDate,
  readDueReminders,
  sendPaymentReminder,
} from '@shakti/domain';
import { logger } from '../log';
import { formatDate, formatRupees } from '../print/format';
import { systemWorkersPrincipal } from './events/system-principal';

/**
 * How long one reminder run keeps starting reminders: each is one short transaction, well inside
 * the twenty seconds left to the route's `maxDuration` of 60 seconds. A run out of time leaves
 * the rest to QStash's retry of the day's call, which finds the queued ones done.
 */
export const PAYMENT_REMINDERS_RUN_BUDGET_MS = 40_000;

export interface PaymentRemindersOptions {
  budgetMs?: number | undefined;
  /** The clock: the run's day is its date in IST. */
  now?: () => number;
  requestId?: string | undefined;
}

/**
 * A reminder's template values, in the order `WHATSAPP_MILESTONE_VALUES.payment_due` names them
 * before the UPI link: the order's number, the payment's name, what is still to pay and the day
 * it fell due, as the printed documents show amounts and dates.
 */
export function reminderValues(due: DueReminderDto): string[] {
  return [due.orderNo, due.label, formatRupees(due.amountDue), formatDate(due.dueOn)];
}

/**
 * The daily payment reminders (docs/03-roadmap-appendix/phase5.md §7.2, PRD FIN-04): every live
 * company in turn as `system:workers` scoped to it, which holds the platform-only
 * `finance.reminders.process` and nothing a person's role holds. Each page of the company's due
 * milestones (`readDueReminders`) is queued one milestone a transaction through
 * `finance.reminder.send`, which checks everything again; a run again the same day queues
 * nothing twice. Logs carry counts, never a customer or an amount.
 */
export async function runPaymentReminders(
  options: PaymentRemindersOptions = {},
): Promise<PaymentRemindersWorkerResponse> {
  const now = options.now ?? Date.now;
  const started = now();
  const today = istCalendarDate(new Date(started));
  const { requestId } = options;
  const scope = (entityId: number) =>
    requestId === undefined ? { entityIds: [entityId] } : { entityIds: [entityId], requestId };
  const outOfTime = () => options.budgetMs !== undefined && now() - started >= options.budgetMs;
  let queued = 0;
  let notSent = 0;
  const answer = (done: boolean) => {
    logger.log('info', done ? 'finance.reminders_run' : 'finance.reminders_stopped', {
      requestId,
      queued,
      notSent,
    });
    return PaymentRemindersWorkerResponse.parse({ queued, notSent, done });
  };
  for (let entityId = 1; ; entityId += 1) {
    const principal = systemWorkersPrincipal(entityId);
    const standing = await executeQuery(
      principal,
      scope(entityId),
      (context) => companyStanding(context, entityId),
      { name: 'paymentRemindersCompany' },
    );
    if (standing === 'missing') break;
    if (standing === 'archived') continue;
    let afterId: string | null = null;
    for (;;) {
      if (outOfTime()) return answer(false);
      const page: DueReminderDto[] = await executeQuery(
        principal,
        scope(entityId),
        (context) => readDueReminders(context, { entityId, today, afterId }),
        { name: 'paymentRemindersDue' },
      );
      for (const due of page) {
        if (outOfTime()) return answer(false);
        const sent: PaymentReminderSent = await executeCommand(
          principal,
          scope(entityId),
          sendPaymentReminder,
          {
            entityId,
            milestoneId: due.milestoneId,
            remindedOn: today,
            values: reminderValues(due),
          },
        );
        if (sent.outcome === 'queued') queued += 1;
        else notSent += 1;
      }
      const last = page.at(-1);
      if (last === undefined) break;
      afterId = last.milestoneId;
    }
  }
  return answer(true);
}
