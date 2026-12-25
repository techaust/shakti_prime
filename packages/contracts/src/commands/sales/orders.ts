import { z } from 'zod';
import { MoneySchema } from '../../catalogue/enums';
import { EntityIdSchema, IdSchema } from '../../ids';
import { CalendarDateSchema, QuantitySchema } from '../../tax/engine';
import { SalesOrderStateSchema } from '../../dto/sales-order';
import { QUOTE_MAX_LINES, QUOTE_MAX_QTY, ShownTotal } from './quotes';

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
 * What a dealer's order without a quote is made of, in one company, priced from the live list of the
 * dealer's tier there: the preview works it out without saving it.
 */
export const SalesOrderDraftInput = z
  .object({
    entityId: EntityIdSchema,
    accountId: IdSchema,
    lines: z.array(OrderLineInput).min(1).max(QUOTE_MAX_LINES),
  })
  .strict();
export type SalesOrderDraftInput = z.input<typeof SalesOrderDraftInput>;

/**
 * `sales.order.create` (PRD SAL-06): the order a preview worked out, with the total it showed. Only
 * people make one, on the form that shows its total, so none is made without it.
 */
export const CreateSalesOrderInput = SalesOrderDraftInput.extend({ seen: ShownTotal }).strict();
export type CreateSalesOrderInput = z.input<typeof CreateSalesOrderInput>;

/** One order of a company, for `sales.order.confirm` and the reads of one order. */
export const SalesOrderRefInput = z
  .object({ entityId: EntityIdSchema, orderId: IdSchema })
  .strict();
export type SalesOrderRefInput = z.input<typeof SalesOrderRefInput>;

/** An order and why, in the person's words. */
const SalesOrderReason = SalesOrderRefInput.extend({ reason: z.string().trim().min(1).max(300) });

/**
 * What the question before a release says of the dealer, as they stand on that day: what they would
 * owe with this order, their limit and credit days, and their oldest unpaid invoice.
 */
export const CreditReleaseSeen = z
  .object({
    owesWithOrder: MoneySchema,
    limit: MoneySchema.nullable(),
    creditDays: z.number().int().nullable(),
    oldestInvoiceNo: z.string().max(60).nullable(),
  })
  .strict();
export type CreditReleaseSeen = z.infer<typeof CreditReleaseSeen>;

/** The longest credit days a dealer is given. */
export const CREDIT_DAYS_MAX = 365;
/** A dealer's credit days: whole days after each invoice, none for the day of the invoice itself. */
export const CreditDaysSchema = z.number().int().min(0).max(CREDIT_DAYS_MAX);

/**
 * `sales.credit.release`: the hold, why it is released, and the figures the Executive read. A dealer
 * who has no credit days is given them here (`creditDays`), since the order is paid by them.
 */
export const ReleaseCreditInput = SalesOrderReason.extend({
  seen: CreditReleaseSeen,
  creditDays: CreditDaysSchema.optional(),
}).strict();
export type ReleaseCreditInput = z.input<typeof ReleaseCreditInput>;

/** What the question before a cancellation rests on: how far the order had come. */
export const CancelSalesOrderSeen = z.object({ state: SalesOrderStateSchema }).strict();
export type CancelSalesOrderSeen = z.infer<typeof CancelSalesOrderSeen>;

/** `sales.order.cancel`: the order, why, and the state the person read it in. */
export const CancelSalesOrderInput = SalesOrderReason.extend({
  seen: CancelSalesOrderSeen,
}).strict();
export type CancelSalesOrderInput = z.input<typeof CancelSalesOrderInput>;

/** What the form of a dealer's terms opened with: the terms that counted then, if any. */
export const DealerTermsAsRead = z.object({
  creditLimit: MoneySchema.nullable(),
  creditDays: z.number().int().nullable(),
});
export type DealerTermsAsRead = z.infer<typeof DealerTermsAsRead>;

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
    seen: DealerTermsAsRead.strict(),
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
