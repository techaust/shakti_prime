import { z } from 'zod';
import { LoanGateAnswerSchema, LoanGateReasonSchema, CustomerLoanStateSchema } from '../crm/loans';
import { DispatchPaymentGateSchema } from '../finance/milestones';
import { EntityIdSchema, IdSchema } from '../ids';

/**
 * J8 DCR/ALMM and loan gates on dispatch (docs/03-roadmap-appendix/phase4.md §8.1, PRD PRJ-02 and
 * CRM-08). A solar module serial carries its DCR certificate number, typed or scanned at receipt
 * and corrected with `inventory.stock.adjust`; a dispatch to a project under a DCR scheme leaves
 * only when every picked module passes `dcrSerialCheck()`, and a loan-gated order's dispatch waits
 * for the loan. No input, DTO or refusal here carries an amount, a lender or a loan's reference.
 */

/** The longest certificate number kept (`serials_dcr_certificate_no_check`). */
export const DCR_CERTIFICATE_NO_MAX = 80;

/**
 * A DCR certificate number as people type or scan it: trimmed, 1 to 80 letters, digits and
 * `/ _ . -`, beginning with a letter or a digit, as a reference is written (J2's loan reference).
 * Kept whole by the Aadhaar masking (`unmaskedFields`), so it takes no free text. It carries no
 * format of the client's (none is given), and many serials may share one: a manufacturer's
 * certificate usually covers a batch of modules. The column's own check is looser (one line).
 */
/** The certificate number's shape, as a pattern a scan field checks a code against. */
export const DCR_CERTIFICATE_PATTERN = '[A-Za-z0-9][A-Za-z0-9/_.-]*';

export const DcrCertificateNoSchema = z
  .string()
  .trim()
  .min(1)
  .max(DCR_CERTIFICATE_NO_MAX)
  .regex(new RegExp(`^${DCR_CERTIFICATE_PATTERN}$`));

/** At most this many serials take one number in one change. */
export const DCR_SERIALS_MAX = 200;

/**
 * Why a solar module line or serial is not DCR-valid, as `dcrSerialCheck()` and the definers
 * answer it: the item is not a DCR item, has no ALMM reference, is not tracked by serial (so no
 * serial can carry a certificate), or a serial has no certificate number.
 */
export const DCR_SERIAL_REASONS = [
  'dcr_module_not_dcr',
  'dcr_almm_missing',
  'dcr_module_untracked',
  'dcr_certificate_missing',
] as const;
export const DcrSerialReasonSchema = z.enum(DCR_SERIAL_REASONS);
export type DcrSerialReason = z.infer<typeof DcrSerialReasonSchema>;

/**
 * A project's reasons: those of its serials, and `dcr_serials_none` when no solar module of its
 * order has gone out on a departed or delivered dispatch.
 */
export const DCR_PROJECT_REASONS = [...DCR_SERIAL_REASONS, 'dcr_serials_none'] as const;
export const DcrProjectReasonSchema = z.enum(DCR_PROJECT_REASONS);
export type DcrProjectReason = z.infer<typeof DcrProjectReasonSchema>;

/** The refusals of the dispatch gate J8 adds (`app.dispatch_gate()`), each a catalogue reason. */
export const DISPATCH_GATE_REFUSALS = [
  'loan_gate_pending',
  'loan_rejected',
  'dcr_serials_unvalidated',
] as const;
export type DispatchGateRefusal = (typeof DISPATCH_GATE_REFUSALS)[number];

/** One problem of a solar module line, or of one of its serials. */
export const DcrProblemDto = z
  .object({
    reason: DcrProjectReasonSchema,
    itemId: IdSchema.nullable(),
    sku: z.string().nullable(),
    itemName: z.string().nullable(),
    serialId: IdSchema.nullable(),
    serialNo: z.string().nullable(),
  })
  .strict();
export type DcrProblemDto = z.infer<typeof DcrProblemDto>;

/** `app.dispatch_dcr_problems()` and `app.project_dcr_problems()`: whether checked, and the problems. */
export const DcrProblemsDto = z
  .object({ required: z.boolean(), problems: z.array(DcrProblemDto) })
  .strict();
export type DcrProblemsDto = z.infer<typeof DcrProblemsDto>;

/** Why the e-way bill holds a dispatch ready to leave, each a refusal of the dispatch machine. */
export const DISPATCH_EWAY_HOLDS = [
  'eway_bill_required',
  'vehicle_required',
  'eway_bill_not_yet_valid',
  'eway_bill_expired',
] as const;
export const DispatchEwayHoldSchema = z.enum(DISPATCH_EWAY_HOLDS);
export type DispatchEwayHold = z.infer<typeof DispatchEwayHoldSchema>;

/** The loan gate's answer and the loan's state only: never an amount, a lender or a reference. */
const LoanGateAnswerDto = z
  .object({
    dispatch: LoanGateAnswerSchema,
    loanState: CustomerLoanStateSchema.nullable(),
    reason: LoanGateReasonSchema.nullable(),
  })
  .strict();

/**
 * Everything a dispatch waits for, as the dispatch sheet names it before Send off: the e-way bill,
 * a payment due before dispatch (whether one is open, never an amount), the customer's loan and
 * the panels. A check is null where it does not apply, or where the reader may not have its answer.
 */
export const DispatchGatesDto = z
  .object({
    dispatchId: IdSchema,
    salesOrderId: IdSchema.nullable(),
    /**
     * Whether the reader may open the dispatch's order: a warehouse dispatches every order of its
     * company, and an order made from a quote is read with its lead.
     */
    orderReadable: z.boolean(),
    /**
     * The e-way bill of a dispatch marked ready, `hold` null when it lets the dispatch go; null
     * before (the value is not known yet) and once it has left or is cancelled.
     */
    eway: z.object({ hold: DispatchEwayHoldSchema.nullable() }).strict().nullable(),
    /**
     * `open` while a payment due before dispatch is not in, for a dispatcher or a reader of the
     * order's payments; null for a transfer and once the dispatch has left or is cancelled.
     */
    payment: DispatchPaymentGateSchema.nullable(),
    loan: LoanGateAnswerDto.nullable(),
    /** The panels, for a reader of the dispatch's stock or its dispatcher; null otherwise. */
    dcr: DcrProblemsDto.nullable(),
    /**
     * A payment or a loan holds the dispatch and the reader may be told of neither: they are told
     * that Accounts sees to it. False when nothing does, or when the reader is told which.
     */
    accounts: z.boolean(),
  })
  .strict();
export type DispatchGatesDto = z.infer<typeof DispatchGatesDto>;

/**
 * What an order's next dispatch waits for, known before one is made: a payment due before dispatch
 * and the customer's loan, each `open` or `pending` and never an amount. Both null for an order
 * with nothing left to send; the e-way bill and the panels depend on what is picked, so each
 * dispatch names its own.
 */
export const OrderDispatchGatesDto = z
  .object({
    entityId: EntityIdSchema,
    orderId: IdSchema,
    payment: DispatchPaymentGateSchema.nullable(),
    loan: LoanGateAnswerDto.nullable(),
  })
  .strict();
export type OrderDispatchGatesDto = z.infer<typeof OrderDispatchGatesDto>;

export const ReadDispatchGatesInput = z
  .object({ entityId: EntityIdSchema, dispatchId: IdSchema })
  .strict();
export type ReadDispatchGatesInput = z.input<typeof ReadDispatchGatesInput>;

/**
 * `inventory.serial.dcr_certificate.set`: one certificate number for up to 200 serials of the
 * company's DCR items, in any state, with a reason. A number is replaced, never cleared.
 */
export const SetSerialDcrCertificateInput = z
  .object({
    entityId: EntityIdSchema,
    serialIds: z
      .array(IdSchema)
      .min(1)
      .max(DCR_SERIALS_MAX)
      .refine((list) => new Set(list).size === list.length, { error: 'each serial once' }),
    certificateNo: DcrCertificateNoSchema,
    reason: z.string().trim().min(3).max(300),
  })
  .strict();
export type SetSerialDcrCertificateInput = z.input<typeof SetSerialDcrCertificateInput>;

export const SerialDcrCertificateSetDto = z
  .object({
    entityId: EntityIdSchema,
    certificateNo: z.string(),
    /** The serials whose number changed; one already carrying it is left as it is. */
    changed: z.array(IdSchema),
  })
  .strict();
export type SerialDcrCertificateSetDto = z.infer<typeof SerialDcrCertificateSetDto>;
