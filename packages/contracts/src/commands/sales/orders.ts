import { z } from 'zod';
import { MoneySchema } from '../../catalogue/enums';
import { CreditHoldReasonSchema, SalesOrderStateSchema } from '../../dto/sales-order';
import { EntityIdSchema, IdSchema } from '../../ids';
import { CalendarDateSchema, QuantitySchema } from '../../tax/engine';
import { QUOTE_MAX_LINES, QUOTE_MAX_QTY } from './quotes';

/**
 * `sales.quote.accept` (docs/03-roadmap-appendix/phase1.md §8.3, PRD SAL-05): a sent quote accepted by the
 * customer's signed copy, uploaded by staff as a `signed_quote` file of the quote's company.
 */
export const AcceptQuoteInput = z
  .object({ entityId: EntityIdSchema, quoteId: IdSchema, signedFileId: IdSchema })
  .strict();
export type AcceptQuoteInput = z.input<typeof AcceptQuoteInput>;

/** How a customer accepts a quote on WhatsApp: the Accept button, or the button and a code. */
export const REMOTE_ACCEPTANCES = ['whatsapp_reply', 'whatsapp_otp'] as const;

/**
 * `sales.quote.accept_remote` (docs/03-roadmap-appendix/phase2.md §7.1, PRD SAL-05): the platform
 * accepts a sent quote for the customer who pressed its Accept button on the company's chat
 * (`threadId`), after the button's token and the sender's number were checked, and, from the
 * value of question 5, the one-time code (`whatsapp_otp`).
 */
export const AcceptQuoteRemoteInput = z
  .object({
    entityId: EntityIdSchema,
    quoteId: IdSchema,
    threadId: IdSchema,
    acceptedVia: z.enum(REMOTE_ACCEPTANCES),
  })
  .strict();
export type AcceptQuoteRemoteInput = z.input<typeof AcceptQuoteRemoteInput>;

/**
 * What a WhatsApp acceptance did: the order made (`accepted`), or the order an earlier acceptance
 * made (`accepted` false: a second press answers the same order, and a press on a quote withdrawn
 * because the customer accepted another quote of the lead answers that quote and its order).
 * `quoteId` and `quoteNo` are the accepted quote's. `ownerId` is the lead's owner, whom the answer
 * and the notice reach.
 */
export const QuoteAcceptedRemotely = z
  .object({
    quoteId: IdSchema,
    quoteNo: z.string().min(1).max(40),
    orderId: IdSchema,
    soNo: z.string().min(1).max(40),
    accepted: z.boolean(),
    ownerId: IdSchema,
  })
  .strict();
export type QuoteAcceptedRemotely = z.infer<typeof QuoteAcceptedRemotely>;

/**
 * One line of a dealer's order: an item or a kit and how many. Never a price, a rate or an
 * amount: the object is strict, so a line that carries one is refused (SAL-03), and every amount
 * comes from the Price Master of the dealer's tier and the tax engine.
 */
export const OrderLineInput = z
  .object({
    itemId: IdSchema.optional(),
    kitId: IdSchema.optional(),
    qty: QuantitySchema.refine((qty) => Number(qty) <= QUOTE_MAX_QTY, {
      error: 'quantity above the most one line takes',
    }),
  })
  .strict()
  .refine((line) => (line.itemId === undefined) !== (line.kitId === undefined), {
    error: 'a line is an item or a kit',
  });
export type OrderLineInput = z.input<typeof OrderLineInput>;

/**
 * `sales.order.create` (PRD SAL-06): a dealer's order without a quote, in one company, priced
 * from the live list of the dealer's tier there. The same shape previews the order without saving
 * it.
 */
export const CreateSalesOrderInput = z
  .object({
    entityId: EntityIdSchema,
    accountId: IdSchema,
    lines: z.array(OrderLineInput).min(1).max(QUOTE_MAX_LINES),
  })
  .strict();
export type CreateSalesOrderInput = z.input<typeof CreateSalesOrderInput>;

/** One order of a company, for `sales.order.confirm` and the reads of one order. */
export const SalesOrderRefInput = z
  .object({ entityId: EntityIdSchema, orderId: IdSchema })
  .strict();
export type SalesOrderRefInput = z.input<typeof SalesOrderRefInput>;

/** An order and why, in the person's words. */
export const SalesOrderReasonInput = z
  .object({
    entityId: EntityIdSchema,
    orderId: IdSchema,
    reason: z.string().trim().min(1).max(300),
  })
  .strict();
export type SalesOrderReasonInput = z.input<typeof SalesOrderReasonInput>;

/**
 * How a held order stood against its dealer's credit when its page was read, as the credit check
 * works it out: what the check says of it, what the dealer would owe with this order, and the terms
 * and the oldest unpaid invoice it is held to. The invoice's age is left out: it grows by itself.
 */
export const OrderCreditAsRead = z.object({
  hold: CreditHoldReasonSchema.nullable(),
  limit: MoneySchema.nullable(),
  creditDays: z.number().int().nullable(),
  exposure: MoneySchema,
  oldestInvoiceNo: z.string().nullable(),
});
export type OrderCreditAsRead = z.infer<typeof OrderCreditAsRead>;

/** `sales.credit.release`: a held order let go, and why. */
export const ReleaseCreditInput = SalesOrderReasonInput.extend({
  seen: OrderCreditAsRead.strict().optional(),
}).strict();
export type ReleaseCreditInput = z.input<typeof ReleaseCreditInput>;

/** What the page of an order showed whoever cancels it: a draft, or an order that holds stock. */
export const SalesOrderAsRead = z.object({ state: SalesOrderStateSchema });
export type SalesOrderAsRead = z.infer<typeof SalesOrderAsRead>;

/** `sales.order.cancel`: an order called off, and why. */
export const CancelSalesOrderInput = SalesOrderReasonInput.extend({
  seen: SalesOrderAsRead.strict().optional(),
}).strict();
export type CancelSalesOrderInput = z.input<typeof CancelSalesOrderInput>;

/** The longest credit days a dealer is given. */
export const CREDIT_DAYS_MAX = 365;

/**
 * `sales.dealer_terms.set` (SALE-4): a dealer's credit limit and credit days in one company, as
 * Accounts enter them; a limit left empty means none is set, which holds every order (SAL-07).
 */
export const SetDealerTermsInput = z
  .object({
    entityId: EntityIdSchema,
    accountId: IdSchema,
    creditLimit: MoneySchema.nullable(),
    creditDays: z.number().int().min(0).max(CREDIT_DAYS_MAX).nullable(),
  })
  .strict();
export type SetDealerTermsInput = z.input<typeof SetDealerTermsInput>;

/**
 * `sales.dealer_outstanding.record` (SALE-6): what a dealer owes in one company on a date, and
 * the oldest unpaid invoice with its date, as Accounts read them from Tally until the sync
 * brings them (Phase 5).
 */
export const RecordDealerOutstandingInput = z
  .object({
    entityId: EntityIdSchema,
    accountId: IdSchema,
    outstanding: MoneySchema,
    oldestUnpaidInvoiceDate: CalendarDateSchema.nullable(),
    oldestUnpaidInvoiceNo: z.string().trim().min(1).max(60).nullable(),
    asOf: CalendarDateSchema,
  })
  .strict()
  .refine((v) => (v.oldestUnpaidInvoiceDate === null) === (v.oldestUnpaidInvoiceNo === null), {
    error: 'an unpaid invoice comes with its date',
    path: ['oldestUnpaidInvoiceNo'],
  })
  .refine((v) => v.oldestUnpaidInvoiceDate === null || v.oldestUnpaidInvoiceDate <= v.asOf, {
    error: 'an invoice is not dated after the figure it is part of',
    path: ['oldestUnpaidInvoiceDate'],
  });
export type RecordDealerOutstandingInput = z.input<typeof RecordDealerOutstandingInput>;
