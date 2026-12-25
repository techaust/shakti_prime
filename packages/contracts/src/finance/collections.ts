import { z } from 'zod';
import { MoneySchema } from '../catalogue/enums';
import { EntityIdSchema, IdSchema } from '../ids';
import { CalendarDateSchema } from '../tax/engine';
import { WhatsAppTemplateValueSchema } from '../whatsapp';

/**
 * FN3 collections (docs/03-roadmap-appendix/phase5.md §7.2, PRD FIN-04, question 4 (a)): payment
 * reminders on WhatsApp with the company's UPI link and its QR code. A reminder only invites
 * payment: a payment exists only from a Tally receipt (TC3).
 */

/**
 * A UPI id (a virtual payment address, `name@bank`): letters, digits, dots, hyphens and
 * underscores starting with a letter or digit, then the bank's handle in letters
 * (`entities_upi_id_check`).
 */
export const UpiIdSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{1,255}@[A-Za-z]{2,64}$/, { error: 'upi_id_invalid' });
export type UpiId = z.infer<typeof UpiIdSchema>;

/**
 * What came of asking for one milestone's reminder: queued; already reminded today or at this
 * step; the customer already reminded today (by any company); not due (no longer waiting for
 * money, its order cancelled, or before its due date); held by the order's loan; the company has
 * no active `payment_due` template, or its template is not approved yet (nothing is recorded, so
 * the reminder goes once it is); the template carries a QR code and the company has no UPI id;
 * or not sendable to the customer: no chat with a number, the number opted out, no consent.
 */
export const PAYMENT_REMINDER_OUTCOMES = [
  'queued',
  'already',
  'customer_today',
  'not_due',
  'loan_held',
  'not_mapped',
  'template_waiting',
  'no_upi',
  'no_chat',
  'opted_out',
  'no_consent',
] as const;
export const PaymentReminderOutcomeSchema = z.enum(PAYMENT_REMINDER_OUTCOMES);
export type PaymentReminderOutcome = z.infer<typeof PaymentReminderOutcomeSchema>;

/** The most milestones one read of the due reminders answers. */
export const DUE_REMINDERS_PAGE = 200;

/**
 * The milestones of a company the platform reminds on a day (`readDueReminders`), by id after
 * `afterId`.
 */
export const DueRemindersInput = z
  .object({
    entityId: EntityIdSchema,
    today: CalendarDateSchema,
    afterId: IdSchema.nullable().default(null),
  })
  .strict();
export type DueRemindersInput = z.input<typeof DueRemindersInput>;

/** One milestone to remind, with what its message says. */
export const DueReminderDto = z
  .object({
    milestoneId: IdSchema,
    orderId: IdSchema,
    orderNo: z.string(),
    label: z.string(),
    amountDue: MoneySchema,
    dueOn: CalendarDateSchema,
    /** The step reached: 0 on the due date, then the days after it. */
    daysAfterDue: z.number().int().min(0),
  })
  .strict();
export type DueReminderDto = z.infer<typeof DueReminderDto>;

/**
 * The values a `payment_due` template takes from a reminder, in order, before the UPI link that
 * a template with a QR code takes last (`WHATSAPP_MILESTONE_VALUES.payment_due`): the order's
 * number, the payment's name, the amount still to pay and the day it fell due.
 */
export const PAYMENT_DUE_BASE_VALUES = 4;

/**
 * `finance.reminder.send`: the platform queues one milestone's `payment_due` reminder on `remindedOn`
 * (the job's day in IST), with the template's values as the worker wrote them.
 */
export const SendPaymentReminderInput = z
  .object({
    entityId: EntityIdSchema,
    milestoneId: IdSchema,
    remindedOn: CalendarDateSchema,
    values: z.array(WhatsAppTemplateValueSchema).length(PAYMENT_DUE_BASE_VALUES),
  })
  .strict();
export type SendPaymentReminderInput = z.input<typeof SendPaymentReminderInput>;

/** What `finance.reminder.send` did: its outcome, and the queued message when there is one. */
export const PaymentReminderSent = z
  .object({
    outcome: PaymentReminderOutcomeSchema,
    messageId: IdSchema.nullable(),
    threadId: IdSchema.nullable(),
    daysAfterDue: z.number().int().min(0).nullable(),
  })
  .strict();
export type PaymentReminderSent = z.infer<typeof PaymentReminderSent>;

/** One reminder of an order's milestone, as the order page shows it. */
export const PaymentReminderDto = z
  .object({
    id: IdSchema,
    milestoneId: IdSchema,
    remindedOn: CalendarDateSchema,
    daysAfterDue: z.number().int().min(0),
    amountDue: MoneySchema,
    withUpi: z.boolean(),
    /** The payment's name on the order (the milestone's label). */
    label: z.string(),
  })
  .strict();
export type PaymentReminderDto = z.infer<typeof PaymentReminderDto>;

/** The reminders of one order of a company, newest first. */
export const OrderRemindersInput = z
  .object({ entityId: EntityIdSchema, orderId: IdSchema })
  .strict();
export type OrderRemindersInput = z.input<typeof OrderRemindersInput>;

// --- The ageing view (docs/03-roadmap-appendix/phase5.md §7.2) ---------------------------------

/** Whose outstanding the ageing view shows: everyone's, the customers' only or the dealers' only. */
export const AGEING_KINDS = ['all', 'customer', 'dealer'] as const;
export const AgeingKindSchema = z.enum(AGEING_KINDS);
export type AgeingKind = z.infer<typeof AgeingKindSchema>;

/** The most customers the view and its export list, largest outstanding first. */
export const AGEING_ROWS_MAX = 1000;

/** `/finance/ageing` and its export: one company's outstanding today, for whom. */
export const AgeingInput = z
  .object({ entityId: EntityIdSchema, kind: AgeingKindSchema.default('all') })
  .strict();
export type AgeingInput = z.input<typeof AgeingInput>;

/**
 * What is outstanding in each bucket of days past the due date: up to the first bound, up to the
 * second, up to the third, and beyond it (`AgeingDto.bucketDays`), and in all.
 */
export const AgeingAmountsDto = z
  .object({
    first: MoneySchema,
    second: MoneySchema,
    third: MoneySchema,
    beyond: MoneySchema,
    total: MoneySchema,
  })
  .strict();
export type AgeingAmountsDto = z.infer<typeof AgeingAmountsDto>;

/** One customer's outstanding with the company. */
export const AgeingRowDto = z
  .object({
    accountId: IdSchema,
    /** Null when the viewer does not read the customer, only the order's payments. */
    name: z.string().nullable(),
    dealer: z.boolean(),
    amounts: AgeingAmountsDto,
  })
  .strict();
export type AgeingRowDto = z.infer<typeof AgeingRowDto>;

/**
 * The ageing view: one company's payments still waiting for money (due or part paid) on the day
 * `asOf` (IST), per customer, bucketed by days past their due date; `totals` covers every row,
 * also those past `AGEING_ROWS_MAX` (`truncated`).
 */
export const AgeingDto = z
  .object({
    entityId: EntityIdSchema,
    kind: AgeingKindSchema,
    asOf: CalendarDateSchema,
    bucketDays: z.tuple([z.number().int(), z.number().int(), z.number().int()]),
    rows: z.array(AgeingRowDto).max(AGEING_ROWS_MAX),
    totals: AgeingAmountsDto,
    truncated: z.boolean(),
  })
  .strict();
export type AgeingDto = z.infer<typeof AgeingDto>;
