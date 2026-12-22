import {
  DomainError,
  MoneySchema,
  PaymentReminderOutcomeSchema,
  PaymentReminderSent,
  SendPaymentReminderInput,
  type MessageRequested,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { upiIntentLink } from '../../finance/upi';
import { reminderStepsLiteral } from '../../queries/finance/reminders';
import { requireEntity } from '../crm/opportunity-shared';
import { maskMessageText } from '../messaging/shared';

/**
 * `finance.reminder.send` (docs/03-roadmap-appendix/phase5.md §7.2, PRD FIN-04, WA-01
 * `payment_due`): the platform's daily job queues one milestone's payment reminder on the
 * customer's WhatsApp chat, through `app.payment_reminder_queue()` (`finance.reminders.process`),
 * which checks everything again under the milestone's lock: still waiting for money on an order
 * not cancelled, a step of `WORKSHOP_DEFAULTS.finance.reminderDays` reached and not yet reminded,
 * nothing to the customer today, no loan holding it; then the WhatsApp rules (the company's
 * approved `payment_due` template, the chat, the opt-out, the consent). Its record is written
 * before its message, under unique keys per milestone and step, milestone and day, and customer
 * and day, so a run again, or alongside, queues nothing twice.
 *
 * A template with a QR code takes the company's UPI intent link last
 * (`upi://pay?pa=…&pn=…&am=…&tn=…`, the amount still due and the live proforma's number, read
 * through `app.payment_reminder_facts()`), which the send worker draws as the header picture; a
 * company with no UPI id sends a plain template without them. The link only invites payment:
 * nothing here records one (question 4 (a)). A queued message emits
 * `messaging.message.requested` for the messaging worker, which checks it again before it sends.
 * Delivery bookkeeping: no audit row (the reminder and its message are the trail).
 */
export const sendPaymentReminder = defineCommand({
  name: 'finance.reminder.send',
  permission: 'finance.reminders.process',
  minScope: 'entity',
  input: SendPaymentReminderInput,
  output: PaymentReminderSent,
  auditFields: [],
  auditWhen: 'changed',
  // The values carry the order's number and the amount, which the queued message keeps.
  auditInput: (input) => ({ milestoneId: input.milestoneId, remindedOn: input.remindedOn }),
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const [facts] = (await ctx.tx.execute(sql`
      select upi_id, payee, amount_due::text as amount_due, note
        from app.payment_reminder_facts(${input.milestoneId}::uuid)`)) as unknown as {
      upi_id: string | null;
      payee: string;
      amount_due: string;
      note: string;
    }[];
    if (facts === undefined) {
      throw new DomainError('forbidden', `milestone ${input.milestoneId} is outside the request`);
    }
    // The company's own data, never masked: a UPI id may hold a phone number by design.
    const upiLink =
      facts.upi_id === null
        ? null
        : upiIntentLink({
            upiId: facts.upi_id,
            payee: facts.payee,
            amount: MoneySchema.parse(facts.amount_due),
            note: facts.note,
          });
    const values = input.values.map(maskMessageText);
    const rows = (await ctx.tx.execute(sql`
      select outcome, message_id, thread_id, days_after_due
        from app.payment_reminder_queue(${input.milestoneId}::uuid, ${input.remindedOn}::date,
                                        ${reminderStepsLiteral()}::smallint[],
                                        ${JSON.stringify(values)}::jsonb, ${upiLink})`)) as unknown as {
      outcome: string;
      message_id: string | null;
      thread_id: string | null;
      days_after_due: number | null;
    }[];
    const row = rows[0];
    if (row === undefined) throw new DomainError('internal', 'the reminder answered nothing');
    const outcome = PaymentReminderOutcomeSchema.parse(row.outcome);
    if (outcome === 'queued' && row.message_id !== null && row.thread_id !== null) {
      const payload: MessageRequested = {
        messageId: row.message_id,
        threadId: row.thread_id,
        kind: 'template',
      };
      ctx.emit({
        type: 'messaging.message.requested',
        entityId: input.entityId,
        aggregateType: 'whatsapp_thread',
        aggregateId: row.thread_id,
        payload,
      });
    }
    return {
      outcome,
      messageId: row.message_id,
      threadId: row.thread_id,
      daysAfterDue: row.days_after_due,
    };
  },
});
