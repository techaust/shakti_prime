import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  numeric,
  pgTable,
  smallint,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { accounts } from './accounts';
import { entities } from './entities';
import { paymentMilestones } from './finance';
import { principals } from './principals';
import { salesOrders } from './sales-orders';
import { whatsappThreads } from './whatsapp';

/**
 * FN3 collections (docs/03-roadmap-appendix/phase5.md §7.2, PRD FIN-04): one `payment_due`
 * reminder queued on WhatsApp for a payment milestone, on its due date or a set number of days
 * after it (`WORKSHOP_DEFAULTS.finance.reminderDays`). Written only by
 * `app.payment_reminder_queue()` for the platform (`finance.reminders.process`), never changed or
 * removed; read with `finance.read` over the order, as its milestones are. The unique keys make
 * the rule: each step of a milestone once, a milestone at most once a day, and a customer at most
 * one reminder a day from any company, so a job run again sends nothing twice.
 */
export const paymentReminders = pgTable(
  'payment_reminders',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    paymentMilestoneId: uuid('payment_milestone_id')
      .notNull()
      .references(() => paymentMilestones.id),
    salesOrderId: uuid('sales_order_id').notNull(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id),
    /** The step it answers: 0 on the due date, then the days after it. */
    daysAfterDue: smallint('days_after_due').notNull(),
    /** The day (IST) it was queued. */
    remindedOn: date('reminded_on').notNull(),
    /** What was still to pay when it was queued. */
    amountDue: numeric('amount_due', { precision: 14, scale: 2 }).notNull(),
    /** Whether it carried the company's UPI link and its QR code. */
    withUpi: boolean('with_upi').notNull(),
    threadId: uuid('thread_id').notNull(),
    /** The queued message (`whatsapp_messages.id`, partitioned, so no key points at it). */
    messageId: uuid('message_id').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => principals.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'payment_reminders_order_entity_fk',
      columns: [t.salesOrderId, t.entityId],
      foreignColumns: [salesOrders.id, salesOrders.entityId],
    }),
    foreignKey({
      name: 'payment_reminders_thread_fk',
      columns: [t.threadId, t.entityId],
      foreignColumns: [whatsappThreads.id, whatsappThreads.entityId],
    }),
    unique('payment_reminders_milestone_step_unique').on(t.paymentMilestoneId, t.daysAfterDue),
    unique('payment_reminders_milestone_day_unique').on(t.paymentMilestoneId, t.remindedOn),
    unique('payment_reminders_account_day_unique').on(t.accountId, t.remindedOn),
    index('payment_reminders_order_idx').on(t.salesOrderId),
    index('payment_reminders_thread_idx').on(t.threadId),
    index('payment_reminders_message_idx').on(t.messageId),
    check('payment_reminders_days_check', sql`${t.daysAfterDue} between 0 and 365`),
    check('payment_reminders_amount_check', sql`${t.amountDue} > 0`),
  ],
);
