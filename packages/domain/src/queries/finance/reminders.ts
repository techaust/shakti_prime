import {
  DomainError,
  DUE_REMINDERS_PAGE,
  DueReminderDto,
  DueRemindersInput,
  hasGrant,
  OrderRemindersInput,
  PaymentReminderDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, desc, eq, sql } from 'drizzle-orm';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { parseQueryInput } from '../parse-input';

/** The reminder steps as the definers take them: days after the due date. */
export function reminderStepsLiteral(): string {
  return `{${WORKSHOP_DEFAULTS.finance.reminderDays.join(',')}}`;
}

/**
 * The milestones of a company the platform reminds on a day (docs/03-roadmap-appendix/phase5.md
 * §7.2), through `app.payment_reminders_due()` (`finance.reminders.process`, the platform alone):
 * waiting for money on an order not cancelled, past a step of
 * `WORKSHOP_DEFAULTS.finance.reminderDays` not yet reminded, not reminded today, with no reminder
 * to the customer today and no loan holding it, by id after `afterId`, at most
 * `DUE_REMINDERS_PAGE`. The WhatsApp rules are checked as each is queued.
 */
export async function readDueReminders(
  ctx: Pick<RequestContext, 'tx'>,
  raw: unknown,
): Promise<DueReminderDto[]> {
  const input = DueRemindersInput.parse(raw);
  const rows = (await ctx.tx.execute(sql`
    select milestone_id, sales_order_id, order_no, label, amount_due::text as amount_due,
           due_on::text as due_on, days_after_due
      from app.payment_reminders_due(${input.entityId}::smallint, ${input.today}::date,
                                     ${reminderStepsLiteral()}::smallint[],
                                     ${input.afterId}::uuid, ${DUE_REMINDERS_PAGE})`)) as unknown as {
    milestone_id: string;
    sales_order_id: string;
    order_no: string;
    label: string;
    amount_due: string;
    due_on: string;
    days_after_due: number;
  }[];
  return rows.map((r) =>
    DueReminderDto.parse({
      milestoneId: r.milestone_id,
      orderId: r.sales_order_id,
      orderNo: r.order_no,
      label: r.label,
      amountDue: r.amount_due,
      dueOn: r.due_on,
      daysAfterDue: r.days_after_due,
    }),
  );
}

/**
 * The reminders of one order (the order page's Payments tab), newest first, for a holder of
 * `finance.read`, as row security lets the caller read them (over the order, as its milestones).
 */
export async function listOrderReminders(
  ctx: RequestContext,
  raw: unknown,
): Promise<PaymentReminderDto[]> {
  const input = parseQueryInput(OrderRemindersInput, raw, 'finance.order_reminders');
  if (!hasGrant(ctx.principal.permissions, 'finance.read', 'own')) {
    throw new DomainError('forbidden', 'finance.read is required');
  }
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const r = schema.paymentReminders;
  const m = schema.paymentMilestones;
  const rows = await ctx.tx
    .select({
      id: r.id,
      milestoneId: r.paymentMilestoneId,
      remindedOn: r.remindedOn,
      daysAfterDue: r.daysAfterDue,
      amountDue: r.amountDue,
      withUpi: r.withUpi,
      label: m.label,
    })
    .from(r)
    .innerJoin(m, eq(m.id, r.paymentMilestoneId))
    .where(and(eq(r.entityId, input.entityId), eq(r.salesOrderId, input.orderId)))
    .orderBy(desc(r.remindedOn), desc(r.id))
    .limit(100);
  return rows.map((row) => PaymentReminderDto.parse(row));
}
