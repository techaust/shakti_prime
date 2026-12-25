import { z } from 'zod';
import { MoneySchema } from '../catalogue/enums';
import { AccountTypeSchema } from '../crm/enums';
import { E164Schema } from '../crm/phone';
import { CUSTOMER_SEARCH_MIN_CHARS } from '../dto/customer-list';
import { SearchTextSchema } from '../dto/search-text';
import { EntityIdSchema, IdSchema } from '../ids';
import { CalendarDateSchema } from '../tax/engine';
import { AgeingAmountsDto, AgeingKindSchema } from './collections';

/**
 * Payments due as a list a person works from (docs/runs/phase7/vs-money.md points 3 and 4): who
 * owes one company, how late their oldest payment is and when they were last reminded, a page at a
 * time; and what one customer owes. What counts as owed is the ageing view's (`AgeingDto`): a
 * payment due or part paid with something left to pay. `AgeingDto` stays the download.
 */

/**
 * The tabs, by a customer's oldest payment still owed: more days past its day than the first
 * bound of the ageing view (30), from one day to that bound, or everyone who owes. A payment due
 * today or later is not late, so its customer is under `all` alone until another is.
 */
export const PAYMENTS_DUE_VIEWS = ['long_late', 'newly_late', 'all'] as const;
export const PaymentsDueViewSchema = z.enum(PAYMENTS_DUE_VIEWS);
export type PaymentsDueView = z.infer<typeof PaymentsDueViewSchema>;

/** The orders of the list: the oldest payment first, or the largest sum owed first. */
export const PAYMENTS_DUE_SORTS = ['oldest', 'largest'] as const;
export const PaymentsDueSortSchema = z.enum(PAYMENTS_DUE_SORTS);
export type PaymentsDueSort = z.infer<typeof PaymentsDueSortSchema>;

export const PAYMENTS_DUE_PAGE_SIZE = 50;

/** `/finance/ageing`: a page of one company's customers who owe. */
export const ListPaymentsDueInput = z
  .object({
    entityId: EntityIdSchema,
    kind: AgeingKindSchema.default('all'),
    view: PaymentsDueViewSchema.default('long_late'),
    sort: PaymentsDueSortSchema.default('oldest'),
    /** A customer's name, a contact's name, a village, the last digits of a phone or an order's number. */
    q: SearchTextSchema.min(CUSTOMER_SEARCH_MIN_CHARS).optional(),
    cursor: z.string().max(200).optional(),
    limit: z.number().int().min(1).max(PAYMENTS_DUE_PAGE_SIZE).default(PAYMENTS_DUE_PAGE_SIZE),
  })
  .strict();
export type ListPaymentsDueInput = z.input<typeof ListPaymentsDueInput>;

/** One customer who owes the company. */
export const PaymentsDueRowDto = z
  .object({
    accountId: IdSchema,
    /** The customer's name, kind and village; null when the viewer reads only the order's payments. */
    name: z.string().nullable(),
    type: AccountTypeSchema.nullable(),
    village: z.string().nullable(),
    dealer: z.boolean(),
    owed: MoneySchema,
    /** The day the oldest payment still owed fell due, and the days since; 0 when not yet late. */
    oldestDueOn: CalendarDateSchema,
    daysLate: z.number().int().min(0),
    /** How many orders are behind the sum, and the order when it is one. */
    orders: z.number().int().min(1),
    order: z.object({ id: IdSchema, soNo: z.string() }).strict().nullable(),
    /** The day of the last reminder of a payment still owed. */
    lastReminderOn: CalendarDateSchema.nullable(),
  })
  .strict();
export type PaymentsDueRowDto = z.infer<typeof PaymentsDueRowDto>;

/** How many customers, and what they owe in all. */
export const PaymentsDueSumDto = z
  .object({ customers: z.number().int().min(0), owed: MoneySchema })
  .strict();
export type PaymentsDueSumDto = z.infer<typeof PaymentsDueSumDto>;

export const PaymentsDuePageDto = z
  .object({
    entityId: EntityIdSchema,
    kind: AgeingKindSchema,
    view: PaymentsDueViewSchema,
    sort: PaymentsDueSortSchema,
    asOf: CalendarDateSchema,
    bucketDays: z.tuple([z.number().int(), z.number().int(), z.number().int()]),
    /** Everything the viewer may read of the company, whatever the search and the filters. */
    totals: AgeingAmountsDto,
    /** Of that, what is past its day (due before today), and the customers who owe it. */
    late: PaymentsDueSumDto,
    /** Each tab under the search and the filters: exactly the rows it lists. */
    views: z
      .object({
        long_late: PaymentsDueSumDto,
        newly_late: PaymentsDueSumDto,
        all: PaymentsDueSumDto,
      })
      .strict(),
    items: z.array(PaymentsDueRowDto).max(PAYMENTS_DUE_PAGE_SIZE),
    nextCursor: z.string().nullable(),
  })
  .strict();
export type PaymentsDuePageDto = z.infer<typeof PaymentsDuePageDto>;

/** `/finance/ageing/[accountId]`: what one customer owes one company. */
export const ReadCustomerDuesInput = z
  .object({ entityId: EntityIdSchema, accountId: IdSchema })
  .strict();
export type ReadCustomerDuesInput = z.input<typeof ReadCustomerDuesInput>;

/** One payment still owed on an order. */
export const CustomerDuePaymentDto = z
  .object({
    id: IdSchema,
    /** The payment's name on the order. */
    label: z.string(),
    amount: MoneySchema,
    owed: MoneySchema,
    dueOn: CalendarDateSchema,
    daysLate: z.number().int().min(0),
  })
  .strict();
export type CustomerDuePaymentDto = z.infer<typeof CustomerDuePaymentDto>;

/** One order with something owed on it. */
export const CustomerDueOrderDto = z
  .object({
    id: IdSchema,
    soNo: z.string(),
    /** Who confirmed the order: the person its sale counts for. */
    soldByName: z.string().nullable(),
    owed: MoneySchema,
    payments: z.array(CustomerDuePaymentDto).min(1),
  })
  .strict();
export type CustomerDueOrderDto = z.infer<typeof CustomerDueOrderDto>;

/** One reminder sent for a payment still owed. */
export const CustomerDueReminderDto = z
  .object({
    id: IdSchema,
    orderId: IdSchema,
    soNo: z.string(),
    label: z.string(),
    remindedOn: CalendarDateSchema,
    daysAfterDue: z.number().int().min(0),
    amountDue: MoneySchema,
    withUpi: z.boolean(),
  })
  .strict();
export type CustomerDueReminderDto = z.infer<typeof CustomerDueReminderDto>;

/** The most reminders one customer's page lists, newest first. */
export const CUSTOMER_DUE_REMINDERS_MAX = 100;

export const CustomerDuesDto = z
  .object({
    entityId: EntityIdSchema,
    accountId: IdSchema,
    name: z.string().nullable(),
    type: AccountTypeSchema.nullable(),
    village: z.string().nullable(),
    asOf: CalendarDateSchema,
    owed: MoneySchema,
    /** The oldest payment still owed; null once nothing is. */
    oldestDueOn: CalendarDateSchema.nullable(),
    daysLate: z.number().int().min(0),
    orders: z.array(CustomerDueOrderDto),
    reminders: z.array(CustomerDueReminderDto).max(CUSTOMER_DUE_REMINDERS_MAX),
    /** The days after its due day a payment is reminded on; none is sent after the last. */
    reminderDays: z.array(z.number().int().min(0)).min(1),
    /** Every payment owed is past the last of those days, so only a person can ask now. */
    remindersOver: z.boolean(),
  })
  .strict();
export type CustomerDuesDto = z.infer<typeof CustomerDuesDto>;

/** The number to ring and the chat to open for the customers of a page (at most one page of them). */
export const ReadCustomerReachInput = z
  .object({
    entityId: EntityIdSchema,
    accountIds: z.array(IdSchema).min(1).max(PAYMENTS_DUE_PAGE_SIZE),
  })
  .strict();
export type ReadCustomerReachInput = z.input<typeof ReadCustomerReachInput>;

/**
 * How one customer is reached: their owner contact's main number first, never one on the
 * do-not-disturb list nor any number of a customer who withdrew consent to calls (as the
 * customer's own page offers none), and their newest chat with the company. Without a number,
 * `noCall` says why: none is kept, or the customer is not to be called.
 */
export const CustomerReachDto = z
  .object({
    accountId: IdSchema,
    phone: z.object({ e164: E164Schema, contactName: z.string() }).strict().nullable(),
    /** Null with a number, and for a customer the caller does not read. */
    noCall: z.enum(['no_number', 'do_not_call']).nullable(),
    threadId: IdSchema.nullable(),
  })
  .strict();
export type CustomerReachDto = z.infer<typeof CustomerReachDto>;
