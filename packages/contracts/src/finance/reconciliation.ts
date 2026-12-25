import { z } from 'zod';
import { MoneySchema } from '../catalogue/enums';
import { SalesOrderStateSchema } from '../dto/sales-order';
import { SearchTextSchema } from '../dto/search-text';
import { EntityIdSchema, IdSchema } from '../ids';

/**
 * Reconciliation (docs/03-roadmap-appendix/phase5.md §5, §7.1, questions 4 (a) and 5 (a)): a Tally
 * voucher linked to the order it belongs to, by the platform on a unique match or by Accounts from
 * the review queue, and what the link does to the order: a receipt pays its milestones in order, a
 * credit note reduces what is owed, a sales voucher marks it invoiced. A link is undone by a new
 * row, never changed, and so is every payment it made.
 */

/** What a voucher is linked to: the order itself, its proforma, or its project. */
export const RECONCILIATION_REF_TYPES = ['sales_order', 'proforma', 'project'] as const;
export const ReconciliationRefTypeSchema = z.enum(RECONCILIATION_REF_TYPES);
export type ReconciliationRefType = z.infer<typeof ReconciliationRefTypeSchema>;

/**
 * How a link was made: the platform's unique match by Buyer Order No. (a proforma's or an order's
 * number), by the party's GSTIN (the customer's one open order), by phone, or a person's choice.
 */
export const RECONCILIATION_METHODS = ['buyer_order_no', 'gstin', 'phone', 'manual'] as const;
export const ReconciliationMethodSchema = z.enum(RECONCILIATION_METHODS);
export type ReconciliationMethod = z.infer<typeof ReconciliationMethodSchema>;

/**
 * Why a link was undone: Accounts unlinked it, Tally changed the voucher (a new AlterID), or the
 * voucher is gone from Tally's daily snapshot.
 */
export const RECONCILIATION_UNDO_REASONS = ['unlinked', 'altered', 'tombstoned'] as const;
export const ReconciliationUndoReasonSchema = z.enum(RECONCILIATION_UNDO_REASONS);
export type ReconciliationUndoReason = z.infer<typeof ReconciliationUndoReasonSchema>;

/**
 * Where a payment row comes from: a Tally receipt, or a Tally credit note that reduces what the
 * order owes. Question 4 (a): there is no payment taken in the BOS, so the planned `upi` source has
 * no writer and is left out.
 */
export const PAYMENT_SOURCES = ['tally_receipt', 'tally_credit_note'] as const;
export const PaymentSourceSchema = z.enum(PAYMENT_SOURCES);
export type PaymentSource = z.infer<typeof PaymentSourceSchema>;

/** `finance.recon.match`: the platform reconciles a company's waiting vouchers. */
export const ReconcileVouchersInput = z.object({ entityId: EntityIdSchema }).strict();
export type ReconcileVouchersInput = z.input<typeof ReconcileVouchersInput>;

/** The most vouchers one `finance.recon.match` call takes; the worker calls again for the rest. */
export const RECONCILE_BATCH = 50;

/** What one `finance.recon.match` call did, in counts, and whether vouchers still wait. */
export const ReconcileVouchersOutcome = z
  .object({
    linked: z.number().int().min(0),
    queued: z.number().int().min(0),
    undone: z.number().int().min(0),
    reversed: z.number().int().min(0),
    more: z.boolean(),
  })
  .strict();
export type ReconcileVouchersOutcome = z.infer<typeof ReconcileVouchersOutcome>;

/** What a match was asked about: the record as Tally had it, and what the order still owed. */
export const ShownMatchSchema = z
  .object({
    /** The record's version (Tally's AlterID): Tally gives a changed record a new one. */
    version: z.number().int().nonnegative(),
    amount: MoneySchema,
    owed: MoneySchema,
  })
  .strict();
export type ShownMatch = z.infer<typeof ShownMatchSchema>;

/**
 * `finance.recon.link`: Accounts link a voucher of the review queue to an order, proforma or
 * project. When the record or what the order owes is no longer as `shown`, nothing is linked
 * (`reconciliation_record_changed`, `reconciliation_order_changed`).
 */
export const LinkVoucherInput = z
  .object({
    entityId: EntityIdSchema,
    voucherId: IdSchema,
    refType: ReconciliationRefTypeSchema,
    refId: IdSchema,
    shown: ShownMatchSchema,
  })
  .strict();
export type LinkVoucherInput = z.input<typeof LinkVoucherInput>;

/**
 * `finance.recon.unlink`: Accounts undo the link `linkId` of a voucher, the one they were shown;
 * the voucher waits in the review queue again. When its live link is another by then (a colleague
 * moved it to another order), the call answers `reconciliation_link_changed` and nothing is undone.
 */
export const UnlinkVoucherInput = z
  .object({ entityId: EntityIdSchema, voucherId: IdSchema, linkId: IdSchema })
  .strict();
export type UnlinkVoucherInput = z.input<typeof UnlinkVoucherInput>;

/** A voucher's link as a link or unlink leaves it. */
export const VoucherLinkDto = z
  .object({
    voucherId: IdSchema,
    entityId: EntityIdSchema,
    linkId: IdSchema.nullable(),
    orderId: IdSchema.nullable(),
    refType: ReconciliationRefTypeSchema.nullable(),
    refId: IdSchema.nullable(),
    method: ReconciliationMethodSchema.nullable(),
    /** What the link applied to the order's payments: the voucher's amount, or none. */
    applied: MoneySchema,
    /** What a receipt brought beyond what the order owed, which is owed back. */
    over: MoneySchema,
  })
  .strict();
export type VoucherLinkDto = z.infer<typeof VoucherLinkDto>;

// The review queue (`/finance/reconciliation`, `finance.recon.write`).

/** One company's waiting or linked vouchers, a page at a time. */
export const ReconQueueInput = z
  .object({
    entityId: EntityIdSchema,
    /** Part of the record's number in Tally, or of the party's name there. */
    q: SearchTextSchema.optional(),
    cursor: z.string().max(512).optional(),
    limit: z.number().int().min(1).max(100).default(25),
  })
  .strict();
export type ReconQueueInput = z.input<typeof ReconQueueInput>;

/** An order a waiting voucher could be linked to, with what it still owes. */
export const ReconCandidateDto = z
  .object({
    orderId: IdSchema,
    soNo: z.string(),
    refType: ReconciliationRefTypeSchema,
    refId: IdSchema,
    /** The number that matched: the order's, or its proforma's. */
    number: z.string(),
    method: ReconciliationMethodSchema,
    orderState: z.string(),
    owed: MoneySchema,
    /** The largest credit note it takes: what it owes, or more where goods of it were credited. */
    noteRoom: MoneySchema,
    /** The customer, as the caller reads customers; null when they may not. */
    customerName: z.string().nullable(),
  })
  .strict();
export type ReconCandidateDto = z.infer<typeof ReconCandidateDto>;

/** The voucher types the queue shows. */
export const RECON_VOUCHER_TYPES = [
  'sales',
  'receipt',
  'credit_note',
  'purchase',
  'debit_note',
] as const;

/** A voucher waiting for Accounts: one nobody matched, or one gone from Tally still being undone. */
export const ReconQueueItemDto = z
  .object({
    voucherId: IdSchema,
    entityId: EntityIdSchema,
    tallyCompany: z.string(),
    type: z.enum(RECON_VOUCHER_TYPES),
    voucherNo: z.string(),
    voucherDate: z.string(),
    partyName: z.string().nullable(),
    partyGstin: z.string().nullable(),
    buyerOrderNo: z.string().nullable(),
    amount: MoneySchema,
    /** The record's version in Tally, which a match sends back; null for a purchase, never matched. */
    version: z.number().int().nonnegative().nullable(),
    state: z.enum(['unlinked', 'tombstoned']),
    /** A purchase or debit note, shown only with `procurement.rate.read`; never linked. */
    restricted: z.boolean(),
    candidates: z.array(ReconCandidateDto),
  })
  .strict();
export type ReconQueueItemDto = z.infer<typeof ReconQueueItemDto>;

export const ReconQueuePageDto = z
  .object({ items: z.array(ReconQueueItemDto), nextCursor: z.string().nullable() })
  .strict();
export type ReconQueuePageDto = z.infer<typeof ReconQueuePageDto>;

/** A linked voucher, newest link first, which Accounts may unlink. */
export const LinkedVoucherDto = z
  .object({
    voucherId: IdSchema,
    entityId: EntityIdSchema,
    type: z.enum(['sales', 'receipt', 'credit_note']),
    voucherNo: z.string(),
    voucherDate: z.string(),
    partyName: z.string().nullable(),
    amount: MoneySchema,
    /** Its live link, which an unlink names. */
    linkId: IdSchema,
    orderId: IdSchema,
    /** The order's number, as the caller reads orders; null when they may not. */
    soNo: z.string().nullable(),
    refType: ReconciliationRefTypeSchema,
    method: ReconciliationMethodSchema,
    applied: MoneySchema,
    /** What it left over of the record's sum. */
    over: MoneySchema,
    /** It is what the receipt's own match left over, which another order took. */
    rest: z.boolean(),
    linkedAt: z.string(),
  })
  .strict();
export type LinkedVoucherDto = z.infer<typeof LinkedVoucherDto>;

export const LinkedVoucherPageDto = z
  .object({ items: z.array(LinkedVoucherDto), nextCursor: z.string().nullable() })
  .strict();
export type LinkedVoucherPageDto = z.infer<typeof LinkedVoucherPageDto>;

/** The orders and proformas of a company with this number, to link a voucher by hand. */
export const SearchReconTargetsInput = z
  .object({ entityId: EntityIdSchema, number: z.string().trim().min(1).max(60) })
  .strict();
export type SearchReconTargetsInput = z.input<typeof SearchReconTargetsInput>;

// Find the order for one record (`/finance/reconciliation/[voucherId]`, `finance.recon.write`).

/** One waiting record of a company, and the orders that owe nearest to its sum. */
export const ReadReconVoucherInput = z
  .object({ entityId: EntityIdSchema, voucherId: IdSchema })
  .strict();
export type ReadReconVoucherInput = z.input<typeof ReadReconVoucherInput>;

/** The company's orders of a customer, or with an order's or a proforma's number, holding `q`. */
export const SearchReconOrdersInput = z
  .object({
    entityId: EntityIdSchema,
    q: SearchTextSchema,
    /** For a credit note: the orders closed or cancelled that one is still to be written for, too. */
    creditNote: z.boolean().default(false),
  })
  .strict();
export type SearchReconOrdersInput = z.input<typeof SearchReconOrdersInput>;

/** The most orders one search, or one look for a sum, answers. */
export const RECON_ORDERS_MAX = 20;
export const RECON_NEAR_ORDERS_MAX = 5;

/**
 * An order a record can be matched to: confirmed, and neither closed nor cancelled unless a credit note
 * is still to be written for it.
 */
export const ReconOrderDto = z
  .object({
    orderId: IdSchema,
    soNo: z.string(),
    orderState: SalesOrderStateSchema,
    /** The customer, as the caller reads customers; null when they may not. */
    customerName: z.string().nullable(),
    village: z.string().nullable(),
    /** All that is still to pay on the order, due or not. */
    owed: MoneySchema,
    /** The largest credit note it takes: what it owes, or more where goods of it were credited. */
    noteRoom: MoneySchema,
    /** What is due of it now. */
    dueNow: MoneySchema,
    /** The payment a receipt pays first; null when none is planned or nothing is left to pay. */
    payment: z.object({ label: z.string(), owed: MoneySchema }).strict().nullable(),
  })
  .strict();
export type ReconOrderDto = z.infer<typeof ReconOrderDto>;

/** The orders found, and whether more were left out than the search answers. */
export const ReconOrderSearchDto = z
  .object({ items: z.array(ReconOrderDto).max(RECON_ORDERS_MAX), more: z.boolean() })
  .strict();
export type ReconOrderSearchDto = z.infer<typeof ReconOrderSearchDto>;

export const ReconVoucherDto = z
  .object({
    voucher: ReconQueueItemDto,
    /**
     * The orders whose sum due now, or one payment due on them, is nearest to the record's sum,
     * the nearest first; `difference` is how far, 0 for an order that owes exactly it.
     */
    near: z
      .array(ReconOrderDto.extend({ difference: MoneySchema }).strict())
      .max(RECON_NEAR_ORDERS_MAX),
  })
  .strict();
export type ReconVoucherDto = z.infer<typeof ReconVoucherDto>;
