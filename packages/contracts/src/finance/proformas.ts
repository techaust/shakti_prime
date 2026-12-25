import { z } from 'zod';
import { QuoteLineDto, QuoteTotalsDto } from '../dto/quote';
import { EntityIdSchema, IdSchema } from '../ids';
import {
  DispatchPaymentGateSchema,
  PaymentMilestoneDto,
  PaymentPlanFailureSchema,
} from './milestones';
import { StateCodeSchema, SupplyKindSchema } from '../tax/engine';

/**
 * Proformas (docs/03-roadmap-appendix/phase5.md §5, §6.1, question 3 (a)): the one document the
 * BOS issues to ask for payment. A proforma copies its confirmed order's lines, prices, HSN codes,
 * tax rates and tax split exactly as the order holds them, and is numbered from the company's
 * `proforma` series (`<company>/PI/<financial year>/<number>`). A cancelled proforma keeps its
 * number. Tax invoices, receipts and credit notes stay in Tally.
 */

/** The `proforma` machine's states (`proformas.state`). */
export const PROFORMA_STATES = ['issued', 'cancelled'] as const;
export const ProformaStateSchema = z.enum(PROFORMA_STATES);
export type ProformaState = z.infer<typeof ProformaStateSchema>;

/** `finance.proforma.issue`: a proforma of a confirmed order. */
export const IssueProformaInput = z
  .object({ entityId: EntityIdSchema, orderId: IdSchema })
  .strict();
export type IssueProformaInput = z.input<typeof IssueProformaInput>;

export const PROFORMA_CANCEL_REASON_MAX = 300;

/** `finance.proforma.cancel`: a proforma withdrawn, and why; its number stays used. */
export const CancelProformaInput = z
  .object({
    entityId: EntityIdSchema,
    proformaId: IdSchema,
    reason: z.string().trim().min(1).max(PROFORMA_CANCEL_REASON_MAX),
  })
  .strict();
export type CancelProformaInput = z.input<typeof CancelProformaInput>;

/** One proforma with its lines, as the Payments tab and the print show it. */
export const ProformaDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    proformaNo: z.string(),
    orderId: IdSchema,
    soNo: z.string(),
    state: ProformaStateSchema,
    placeOfSupplyState: StateCodeSchema,
    supplyKind: SupplyKindSchema,
    lines: z.array(QuoteLineDto),
    totals: QuoteTotalsDto,
    issuedAt: z.iso.datetime(),
    issuedByName: z.string().nullable(),
    pdfFileId: IdSchema.nullable(),
    cancelledAt: z.iso.datetime().nullable(),
    cancelledByName: z.string().nullable(),
    cancelReason: z.string().nullable(),
  })
  .strict();
export type ProformaDto = z.infer<typeof ProformaDto>;

/**
 * The order page's Payments tab (docs/03-roadmap-appendix/phase5.md §6.1): the order's milestones
 * with their state, its proformas newest first, whether a dispatch waits for a payment, and what
 * the caller may do now (the commands check again).
 */
export const OrderPaymentsDto = z
  .object({
    entityId: EntityIdSchema,
    orderId: IdSchema,
    milestones: z.array(PaymentMilestoneDto),
    proformas: z.array(ProformaDto),
    /** `open` while a before-dispatch payment is neither paid nor waived. */
    dispatchGate: DispatchPaymentGateSchema,
    /** Why the platform could not plan its payments, while they are not planned. */
    planFailure: PaymentPlanFailureSchema.nullable(),
    canIssue: z.boolean(),
    canCancelProforma: z.boolean(),
    canPlan: z.boolean(),
    canWaive: z.boolean(),
  })
  .strict();
export type OrderPaymentsDto = z.infer<typeof OrderPaymentsDto>;

/**
 * A proforma is printed as it was issued (1) and, when it is cancelled, once more marked cancelled
 * (2), which takes the place of the first (docs/03-roadmap-appendix/phase5.md §6.1).
 */
export type ProformaPdfVersion = 1 | 2;
export const PROFORMA_PDF_AS_ISSUED: ProformaPdfVersion = 1;
export const PROFORMA_PDF_CANCELLED: ProformaPdfVersion = 2;

/**
 * `finance.proforma.pdf.attach` (the render worker): the PDF it printed, to its proforma, as the
 * version it printed.
 */
export const AttachProformaPdfInput = z
  .object({
    entityId: EntityIdSchema,
    proformaId: IdSchema,
    fileId: IdSchema,
    version: z.union([z.literal(PROFORMA_PDF_AS_ISSUED), z.literal(PROFORMA_PDF_CANCELLED)]),
  })
  .strict();
export type AttachProformaPdfInput = z.input<typeof AttachProformaPdfInput>;

/** `attached` is false for a proforma as issued whose print ended after the cancel: it is left out. */
export const ProformaPdfDto = z
  .object({ proformaId: IdSchema, pdfFileId: IdSchema, attached: z.boolean() })
  .strict();
export type ProformaPdfDto = z.infer<typeof ProformaPdfDto>;
