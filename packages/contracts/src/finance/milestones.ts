import { z } from 'zod';
import { MoneySchema } from '../catalogue/enums';
import { SegmentSchema } from '../crm/enums';
import { EntityIdSchema, IdSchema } from '../ids';
import { SalesOrderStateSchema } from '../dto/sales-order';
import { CalendarDateSchema, PercentSchema } from '../tax/engine';

/**
 * Payment milestones and their templates (docs/03-roadmap-appendix/phase5.md §5, §6.1, question
 * 6 (a)). A template is per company and segment, published by an Executive as a new version; an
 * order's milestones are planned from the version current when it was confirmed and keep it.
 */

/** When a milestone falls due: on confirmation, before dispatch, on installation, or days after the invoice. */
export const MILESTONE_DUE_RULES = [
  'on_confirmation',
  'before_dispatch',
  'on_installation',
  'days_after_invoice',
] as const;
export const MilestoneDueRuleSchema = z.enum(MILESTONE_DUE_RULES);
export type MilestoneDueRule = z.infer<typeof MilestoneDueRuleSchema>;

/**
 * What a customer loan must reach before a milestone falls due (docs/03-roadmap-appendix/phase5.md
 * §5, the brief's addendum of 27-11-2026): `sanctioned` waits for the order's loan to be
 * sanctioned or disbursed, `disbursed` for it to be disbursed, `none` never waits. With no loan on
 * the order, or with its gates waived, nothing waits; a turned-down loan not waived keeps the
 * milestone pending (`app.order_loan_gate()`, J2).
 */
export const MILESTONE_LOAN_GATES = ['none', 'sanctioned', 'disbursed'] as const;
export const MilestoneLoanGateSchema = z.enum(MILESTONE_LOAN_GATES);
export type MilestoneLoanGate = z.infer<typeof MilestoneLoanGateSchema>;

/**
 * The `payment-milestone` machine's states (`payment_milestones.state`); `cancelled` when its
 * order was cancelled while it still waited for money.
 */
export const PAYMENT_MILESTONE_STATES = [
  'pending',
  'due',
  'part_paid',
  'paid',
  'waived',
  'cancelled',
] as const;
export const PaymentMilestoneStateSchema = z.enum(PAYMENT_MILESTONE_STATES);
export type PaymentMilestoneState = z.infer<typeof PaymentMilestoneStateSchema>;

/** The states in which a milestone still waits for money. */
export const OPEN_MILESTONE_STATES = [
  'pending',
  'due',
  'part_paid',
] as const satisfies readonly PaymentMilestoneState[];

/** A milestone's key within its order's terms: lower-case words joined by underscores. */
export const MilestoneKeySchema = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/);

export const MILESTONE_LABEL_MIN = 2;
export const MILESTONE_LABEL_MAX = 60;
export const MILESTONE_STEPS_MAX = 10;
export const MILESTONE_DUE_DAYS_MAX = 365;

/**
 * One step of a template: a share of the order's total (`percent`) or a fixed amount, when it
 * falls due, and whether a loan may hold it back. `dueDays` is given only for `days_after_invoice`.
 */
export const MilestoneStepSchema = z
  .object({
    key: MilestoneKeySchema,
    label: z
      .string()
      .trim()
      .min(MILESTONE_LABEL_MIN, { error: 'payment_name_invalid' })
      .max(MILESTONE_LABEL_MAX, { error: 'payment_name_invalid' }),
    percent: PercentSchema.nullable(),
    amount: MoneySchema.nullable(),
    dueRule: MilestoneDueRuleSchema,
    dueDays: z
      .number({ error: 'payment_days_invalid' })
      .int({ error: 'payment_days_invalid' })
      .min(1, { error: 'payment_days_invalid' })
      .max(MILESTONE_DUE_DAYS_MAX, { error: 'payment_days_invalid' })
      .nullable(),
    loanGate: MilestoneLoanGateSchema,
  })
  .strict()
  .refine((s) => (s.percent === null) !== (s.amount === null), {
    error: 'a step is a percentage or an amount',
    path: ['percent'],
  })
  .refine((s) => s.percent === null || Number(s.percent) > 0, {
    error: 'payment_share_invalid',
    path: ['percent'],
  })
  .refine((s) => s.amount === null || Number(s.amount) > 0, {
    error: 'payment_amount_invalid',
    path: ['amount'],
  })
  .refine((s) => (s.dueRule === 'days_after_invoice') === (s.dueDays !== null), {
    error: 'days are given for a payment due after the invoice, and only for it',
    path: ['dueDays'],
  });
export type MilestoneStep = z.infer<typeof MilestoneStepSchema>;

/** Hundredths of a percent, so `33.33` + `33.33` + `33.34` sums exactly. */
const hundredths = (percent: string): number => Math.round(Number(percent) * 100);

/**
 * A template's steps: one to ten, keys unique, the last a percentage, and the percentages summing
 * to exactly 100 (the fixed amounts come off the total first, and the percentages share the rest).
 */
export const MilestoneStepsSchema = z
  .array(MilestoneStepSchema)
  .min(1)
  .max(MILESTONE_STEPS_MAX)
  .refine((steps) => new Set(steps.map((s) => s.key)).size === steps.length, {
    error: 'each step has its own key',
  })
  .refine((steps) => steps.at(-1)?.percent !== null, {
    error: 'last_payment_not_share',
  })
  .refine(
    (steps) =>
      steps.reduce((sum, s) => sum + (s.percent === null ? 0 : hundredths(s.percent)), 0) === 10000,
    { error: 'payment_shares_not_whole' },
  );
export type MilestoneSteps = z.infer<typeof MilestoneStepsSchema>;

/**
 * The terms a company has for a segment as a page showed them; null where it published none and the
 * named default stands. What a new version replaces, and what a plan is made from.
 */
export const PaymentTermsAsRead = z.object({ steps: z.array(MilestoneStepSchema).nullable() });
export type PaymentTermsAsRead = z.infer<typeof PaymentTermsAsRead>;

/** `finance.milestone_template.publish`: a new version of a company's terms for a segment. */
export const PublishMilestoneTemplateInput = z
  .object({
    entityId: EntityIdSchema,
    segment: SegmentSchema,
    steps: MilestoneStepsSchema,
    /** The terms the form opened with. */
    seen: PaymentTermsAsRead.strict().optional(),
  })
  .strict();
export type PublishMilestoneTemplateInput = z.input<typeof PublishMilestoneTemplateInput>;

/** One published version of a company's terms for a segment. */
export const MilestoneTemplateDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    segment: SegmentSchema,
    version: z.number().int().min(1),
    steps: z.array(MilestoneStepSchema),
    publishedAt: z.iso.datetime(),
    publishedByName: z.string().nullable(),
  })
  .strict();
export type MilestoneTemplateDto = z.infer<typeof MilestoneTemplateDto>;

/** `finance.milestone.plan_confirmed`: the platform plans a confirmed order's milestones. */
export const PlanMilestonesInput = z
  .object({ entityId: EntityIdSchema, orderId: IdSchema })
  .strict();
export type PlanMilestonesInput = z.input<typeof PlanMilestonesInput>;

/** `finance.milestone.plan`: a person plans them, from the terms the page showed. */
export const PlanMilestonesByHandInput = PlanMilestonesInput.extend({
  seen: PaymentTermsAsRead.strict().optional(),
}).strict();
export type PlanMilestonesByHandInput = z.input<typeof PlanMilestonesByHandInput>;

export const MILESTONE_WAIVE_REASON_MAX = 300;

/** A milestone as the question to waive it showed it: what is waived is what is still owed. */
export const MilestoneAsRead = z.object({
  state: PaymentMilestoneStateSchema,
  amount: MoneySchema,
  paidAmount: MoneySchema,
});
export type MilestoneAsRead = z.infer<typeof MilestoneAsRead>;

/** `finance.milestone.waive`: the Executive lets a milestone go unpaid, and says why. */
export const WaiveMilestoneInput = z
  .object({
    entityId: EntityIdSchema,
    milestoneId: IdSchema,
    reason: z.string().trim().min(1).max(MILESTONE_WAIVE_REASON_MAX),
    seen: MilestoneAsRead.strict().optional(),
  })
  .strict();
export type WaiveMilestoneInput = z.input<typeof WaiveMilestoneInput>;

/**
 * `finance.milestone.let_go`: the Executive lets the goods go before a payment their dispatch waits
 * for is in, and says why. It stays owed, and is due from that day.
 */
export const LetGoMilestoneInput = z
  .object({
    entityId: EntityIdSchema,
    milestoneId: IdSchema,
    reason: z.string().trim().min(1).max(MILESTONE_WAIVE_REASON_MAX),
    seen: MilestoneAsRead.strict(),
  })
  .strict();
export type LetGoMilestoneInput = z.input<typeof LetGoMilestoneInput>;

/** One milestone of an order, as the Payments tab shows it. */
export const PaymentMilestoneDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    orderId: IdSchema,
    seq: z.number().int().min(1),
    key: MilestoneKeySchema,
    label: z.string(),
    percent: PercentSchema.nullable(),
    amount: MoneySchema,
    paidAmount: MoneySchema,
    dueRule: MilestoneDueRuleSchema,
    dueDays: z.number().int().nullable(),
    loanGate: MilestoneLoanGateSchema,
    state: PaymentMilestoneStateSchema,
    /** The day it fell due, in IST; null while it waits. */
    dueOn: CalendarDateSchema.nullable(),
    /** The day of the invoice it is due after, once that is matched; null for any other payment. */
    invoicedOn: CalendarDateSchema.nullable(),
    waivedAt: z.iso.datetime().nullable(),
    waivedByName: z.string().nullable(),
    waiveReason: z.string().nullable(),
    /** The goods were let go before it was paid: when, by whom and why. It stays owed. */
    letGoAt: z.iso.datetime().nullable(),
    letGoByName: z.string().nullable(),
    letGoReason: z.string().nullable(),
  })
  .strict();
export type PaymentMilestoneDto = z.infer<typeof PaymentMilestoneDto>;

/** What `finance.milestone.plan` answers: the order's milestones and the version they came from. */
export const PlannedMilestonesDto = z
  .object({
    orderId: IdSchema,
    /** The template version planned from; null for a dealer's own credit days and the named default. */
    templateVersion: z.number().int().min(1).nullable(),
    milestones: z.array(PaymentMilestoneDto),
  })
  .strict();
export type PlannedMilestonesDto = z.infer<typeof PlannedMilestonesDto>;

/** What the platform's planning answers: what it did, never the amounts (it reads no order). */
export const PlanConfirmedOutcome = z
  .object({
    outcome: z.enum(['planned', 'already_planned', 'not_confirmed', 'failed']),
    count: z.number().int().min(0).max(10),
  })
  .strict();
export type PlanConfirmedOutcome = z.infer<typeof PlanConfirmedOutcome>;

/**
 * Whether an order may leave on dispatch as far as its payments go (`app.order_dispatch_payment_gate()`):
 * `open` while a `before_dispatch` milestone is neither paid, waived nor let go (D2's `depart`
 * refuses with `payment_milestone_open`), `clear` otherwise.
 */
export const DISPATCH_PAYMENT_GATES = ['clear', 'open'] as const;
export const DispatchPaymentGateSchema = z.enum(DISPATCH_PAYMENT_GATES);
export type DispatchPaymentGate = z.infer<typeof DispatchPaymentGateSchema>;

/**
 * Why the platform could not plan an order's payments (`sales_orders.payment_plan_failure`): the
 * terms' fixed amounts pass the order's total, a customer loan's gate could not be read, or it is a
 * dealer's who has no credit days.
 */
export const PAYMENT_PLAN_FAILURES = [
  'milestone_amounts_exceed_total',
  'forbidden',
  'dealer_days_missing',
] as const;
export const PaymentPlanFailureSchema = z.enum(PAYMENT_PLAN_FAILURES);
export type PaymentPlanFailure = z.infer<typeof PaymentPlanFailureSchema>;

/** The platform's follow-ups of one order: its cancellation, or a step of its goods, invoice, loan or day. */
export const OrderRefInput = z.object({ entityId: EntityIdSchema, orderId: IdSchema }).strict();
export type OrderRefInput = z.input<typeof OrderRefInput>;

/** What `finance.order.settle_cancelled` did: the proforma cancelled, if any, and the payments. */
export const SettleCancelledOrderOutcome = z
  .object({ proformaId: IdSchema.nullable(), milestones: z.number().int().min(0) })
  .strict();
export type SettleCancelledOrderOutcome = z.infer<typeof SettleCancelledOrderOutcome>;

/** What `finance.order.follow` did: how many payments fell due, and the state the order moved to. */
export const FollowOrderOutcome = z
  .object({
    fellDue: z.number().int().min(0),
    /** Null when the order stayed as it was. */
    state: SalesOrderStateSchema.nullable(),
  })
  .strict();
export type FollowOrderOutcome = z.infer<typeof FollowOrderOutcome>;

/** The most orders the morning look takes at a time. */
export const ORDERS_TO_FOLLOW_PAGE = 100;

/** The orders of a company the platform follows this morning, after one of them. */
export const OrdersToFollowInput = z
  .object({ entityId: EntityIdSchema, afterId: IdSchema.nullable() })
  .strict();
export type OrdersToFollowInput = z.input<typeof OrdersToFollowInput>;

/** The order page's Payments tab: one order of a company. */
export const OrderPaymentsInput = z
  .object({ entityId: EntityIdSchema, orderId: IdSchema })
  .strict();
export type OrderPaymentsInput = z.input<typeof OrderPaymentsInput>;

/** Settings › Payment terms: one company's published terms. */
export const PaymentTermsInput = z.object({ entityId: EntityIdSchema }).strict();
export type PaymentTermsInput = z.input<typeof PaymentTermsInput>;

/**
 * One company's published terms, newest version first per segment, and the standard terms an
 * order follows where the company has published none for its segment.
 */
export const PaymentTermsDto = z
  .object({
    entityId: EntityIdSchema,
    templates: z.array(MilestoneTemplateDto),
    defaultSteps: z.array(MilestoneStepSchema),
  })
  .strict();
export type PaymentTermsDto = z.infer<typeof PaymentTermsDto>;
