import { z } from 'zod';
import { MoneySchema } from '../catalogue/enums';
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

/** `finance.recon.link`: Accounts link a voucher of the review queue to an order, proforma or project. */
export const LinkVoucherInput = z
  .object({
    entityId: EntityIdSchema,
    voucherId: IdSchema,
    refType: ReconciliationRefTypeSchema,
    refId: IdSchema,
  })
  .strict();
export type LinkVoucherInput = z.input<typeof LinkVoucherInput>;

/** `finance.recon.unlink`: Accounts undo a voucher's link; it waits in the review queue again. */
export const UnlinkVoucherInput = z
  .object({ entityId: EntityIdSchema, voucherId: IdSchema })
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
  })
  .strict();
export type VoucherLinkDto = z.infer<typeof VoucherLinkDto>;
