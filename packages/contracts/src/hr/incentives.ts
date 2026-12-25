import { z } from 'zod';
import { MoneySchema } from '../catalogue/enums';
import { TargetMetricSchema } from '../commands/sales/targets';
import { StockCheckMonthSchema } from '../finance/stock-valuation';
import { EntityIdSchema, IdSchema } from '../ids';
import { StaffRoleKeySchema } from '../roles';

// HR3 the incentive engine (docs/03-roadmap-appendix/phase5.md §8.3, question 8 (a), PRD HR-03):
// rules as data per company, staff role and R1 metric, worked out when a month closes from R1's
// own figures; a referral partner's commission copied from S2's accrual. Both are paid out of one
// append-only ledger, each accrual released only on its confirming event. No rule, rate or slab is
// seeded or named: the engine ships empty until the company's incentive policy is given (HR-3).

/** A calendar month, `2026-10`. */
export const IncentiveMonthSchema = StockCheckMonthSchema;
export type IncentiveMonth = z.infer<typeof IncentiveMonthSchema>;

/**
 * How a rule's slabs pay: `flat`, the slab the month reached sets the rate of every unit of the
 * month; `stepped`, each slab's rate applies to the units inside it.
 */
export const INCENTIVE_MODES = ['flat', 'stepped'] as const;
export const IncentiveModeSchema = z.enum(INCENTIVE_MODES);
export type IncentiveMode = z.infer<typeof IncentiveModeSchema>;

/**
 * What confirms an accrual: `order_paid`, the order's Tally receipts paying it in full (orders and
 * kW only); `month_confirmed`, HR confirming the closed month's statement for the company.
 */
export const INCENTIVE_RELEASES = ['order_paid', 'month_confirmed'] as const;
export const IncentiveReleaseSchema = z.enum(INCENTIVE_RELEASES);
export type IncentiveRelease = z.infer<typeof IncentiveReleaseSchema>;

/** The metrics a Tally receipt confirms, one order at a time. */
export const ORDER_METRICS = ['orders', 'kw'] as const;

/** One row of the ledger: an accrual made, then each movement of it, never changed. */
export const INCENTIVE_ENTRY_KINDS = ['accrue', 'release', 'withdraw', 'cancel'] as const;
export const IncentiveEntryKindSchema = z.enum(INCENTIVE_ENTRY_KINDS);
export type IncentiveEntryKind = z.infer<typeof IncentiveEntryKindSchema>;

/** An accrual's state, its newest row's (the `incentive-accrual` machine). */
export const INCENTIVE_ACCRUAL_STATES = ['accrued', 'released', 'withdrawn', 'cancelled'] as const;
export const IncentiveAccrualStateSchema = z.enum(INCENTIVE_ACCRUAL_STATES);
export type IncentiveAccrualState = z.infer<typeof IncentiveAccrualStateSchema>;

/**
 * What a person's month came to under a rule when it closed: `earned` (an amount, which may be
 * nil), `no_target` (no monthly target in force, or a target of 0) or `below_slab` (short of the
 * first slab). Only an `earned` accrual moves on.
 */
export const INCENTIVE_OUTCOMES = ['earned', 'no_target', 'below_slab'] as const;
export const IncentiveOutcomeSchema = z.enum(INCENTIVE_OUTCOMES);
export type IncentiveOutcome = z.infer<typeof IncentiveOutcomeSchema>;

/** The most slabs a rule has: a bound against a typing slip, not a policy. */
export const INCENTIVE_SLABS_MAX = 12;
/** The highest share of a target a slab may start at, in percent. */
export const INCENTIVE_SLAB_PCT_MAX = 1000;
export const INCENTIVE_REASON_MAX = 500;

/** A percentage with at most two decimals, as text: `0`, `80`, `112.5`. */
export const SlabPercentSchema = z
  .string()
  .regex(/^\d{1,4}(\.\d{1,2})?$/)
  .refine((v) => Number(v) <= INCENTIVE_SLAB_PCT_MAX);

export const IncentiveSlabSchema = z
  .object({
    /** Where the slab starts, as a percentage of the month's target reached. */
    fromPct: SlabPercentSchema,
    /** Rupees per call, qualified lead, order or kW inside the slab. */
    perUnit: MoneySchema,
  })
  .strict();
export type IncentiveSlab = z.infer<typeof IncentiveSlabSchema>;

/**
 * `hr.incentive.rule.publish`: a new version of a company's rule for a staff role and metric, in
 * force from the first day of `effectiveFrom`, published whole and never edited. The month is this
 * one or later. Released on payment only for orders and kW.
 */
export const PublishIncentiveRuleInput = z
  .object({
    entityId: EntityIdSchema,
    roleKey: StaffRoleKeySchema,
    metric: TargetMetricSchema,
    mode: IncentiveModeSchema,
    releaseOn: IncentiveReleaseSchema,
    effectiveFrom: IncentiveMonthSchema,
    slabs: z.array(IncentiveSlabSchema).min(1).max(INCENTIVE_SLABS_MAX),
    /**
     * The newest version of the role and metric the form read, null for none: a rule published over
     * one it did not read is refused (`incentive_rule_changed_meanwhile`).
     */
    expectedVersion: z.number().int().min(1).nullable(),
  })
  .strict()
  .superRefine((input, ctx) => {
    if (
      input.releaseOn === 'order_paid' &&
      !(ORDER_METRICS as readonly string[]).includes(input.metric)
    ) {
      ctx.addIssue({ code: 'custom', path: ['releaseOn'], message: 'incentive_release_metric' });
    }
    const starts = input.slabs.map((s) => Number(s.fromPct));
    if (new Set(starts).size !== starts.length) {
      ctx.addIssue({ code: 'custom', path: ['slabs'], message: 'incentive_slab_repeated' });
    }
  });
export type PublishIncentiveRuleInput = z.input<typeof PublishIncentiveRuleInput>;

/**
 * `hr.incentive.rule.archive`: a version that pays nothing from `effectiveFrom` on. Refused over a
 * version the page that asked did not read, as a rule published is.
 */
export const ArchiveIncentiveRuleInput = z
  .object({
    entityId: EntityIdSchema,
    roleKey: StaffRoleKeySchema,
    metric: TargetMetricSchema,
    effectiveFrom: IncentiveMonthSchema,
    /** The newest version of the role and metric the page read. */
    expectedVersion: z.number().int().min(1),
  })
  .strict();
export type ArchiveIncentiveRuleInput = z.input<typeof ArchiveIncentiveRuleInput>;

/**
 * `hr.incentive.rule.resume`: the newest version is a stop, `expectedVersion`, and is taken back:
 * what stood before it is published again.
 */
export const ResumeIncentiveRuleInput = z
  .object({
    entityId: EntityIdSchema,
    roleKey: StaffRoleKeySchema,
    metric: TargetMetricSchema,
    expectedVersion: z.number().int().min(1),
  })
  .strict();
export type ResumeIncentiveRuleInput = z.input<typeof ResumeIncentiveRuleInput>;

/** One version of a rule as the commands answer it. */
export const IncentiveRuleDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    roleKey: StaffRoleKeySchema,
    metric: TargetMetricSchema,
    version: z.number().int().min(1),
    effectiveFrom: IncentiveMonthSchema,
    archived: z.boolean(),
    mode: IncentiveModeSchema.nullable(),
    releaseOn: IncentiveReleaseSchema.nullable(),
    slabs: z.array(IncentiveSlabSchema),
  })
  .strict();
export type IncentiveRuleDto = z.infer<typeof IncentiveRuleDto>;

/** What a stop taken back put back: each version published again, the first to begin first. */
export const IncentiveRulesResumedDto = z
  .object({ entityId: EntityIdSchema, rules: z.array(IncentiveRuleDto).min(1) })
  .strict();
export type IncentiveRulesResumedDto = z.infer<typeof IncentiveRulesResumedDto>;

/** `hr.incentive.close`: the platform closes one ended month of a company. */
export const CloseIncentiveMonthInput = z
  .object({ entityId: EntityIdSchema, month: IncentiveMonthSchema })
  .strict();
export type CloseIncentiveMonthInput = z.input<typeof CloseIncentiveMonthInput>;

export const IncentiveCloseOutcome = z
  .object({
    entityId: EntityIdSchema,
    month: IncentiveMonthSchema,
    /** False when the month was closed already: nothing was written. */
    closed: z.boolean(),
    /** The accruals the close made, nil ones included. */
    accruals: z.number().int().min(0),
    /** Of them, the order parts released at once, their orders already paid in full. */
    released: z.number().int().min(0),
  })
  .strict();
export type IncentiveCloseOutcome = z.infer<typeof IncentiveCloseOutcome>;

/**
 * `hr.incentive.release` (`finance.order.paid`), `hr.incentive.withdraw` (`finance.order.unpaid`)
 * and `hr.incentive.cancel_order` (`sales.order.cancelled`): the platform moves an order's parts
 * as the order now stands. `eventId` is the delivered event's, so an event delivered twice is
 * applied once.
 */
export const IncentiveOrderEventInput = z
  .object({ entityId: EntityIdSchema, orderId: IdSchema, eventId: IdSchema })
  .strict();
export type IncentiveOrderEventInput = z.input<typeof IncentiveOrderEventInput>;

/** `hr.incentive.copy_partner` (`sales.commission.accrued`): a partner's commission copied once. */
export const CopyPartnerAccrualInput = z
  .object({ entityId: EntityIdSchema, commissionAccrualId: IdSchema, eventId: IdSchema })
  .strict();
export type CopyPartnerAccrualInput = z.input<typeof CopyPartnerAccrualInput>;

/** How many accruals a platform move changed. */
export const IncentiveMoveOutcome = z.object({ moved: z.number().int().min(0) }).strict();
export type IncentiveMoveOutcome = z.infer<typeof IncentiveMoveOutcome>;

/** What the page said the confirmation pays out: to how many people and partners, and how much. */
export const IncentiveMonthAsRead = z.object({
  people: z.number().int().min(0),
  amount: MoneySchema,
});
export type IncentiveMonthAsRead = z.infer<typeof IncentiveMonthAsRead>;

/** `hr.incentive.confirm_month`: HR confirms a closed month's statement for the company. */
export const ConfirmIncentiveMonthInput = z
  .object({
    entityId: EntityIdSchema,
    month: IncentiveMonthSchema,
    seen: IncentiveMonthAsRead.strict().optional(),
  })
  .strict();
export type ConfirmIncentiveMonthInput = z.input<typeof ConfirmIncentiveMonthInput>;

export const IncentiveMonthConfirmedDto = z
  .object({
    entityId: EntityIdSchema,
    month: IncentiveMonthSchema,
    released: z.number().int().min(0),
  })
  .strict();
export type IncentiveMonthConfirmedDto = z.infer<typeof IncentiveMonthConfirmedDto>;

/**
 * `hr.incentive.cancel`: HR cancels, with a reason, a referral partner's accrual whose order a
 * credit note left owing nothing, which no receipt will ever release (question 1 (a)).
 */
export const CancelIncentiveInput = z
  .object({
    entityId: EntityIdSchema,
    accrualId: IdSchema,
    reason: z.string().trim().min(1).max(INCENTIVE_REASON_MAX),
  })
  .strict();
export type CancelIncentiveInput = z.input<typeof CancelIncentiveInput>;

export const IncentiveAccrualMovedDto = z
  .object({ accrualId: IdSchema, entityId: EntityIdSchema, state: IncentiveAccrualStateSchema })
  .strict();
export type IncentiveAccrualMovedDto = z.infer<typeof IncentiveAccrualMovedDto>;

// --- Reads (docs/03-roadmap-appendix/phase5.md §8.3 "Statements") -------------------------------
// Each read runs under the viewer's own rights: a person reads their own statement, HR and the
// Executive the company's. Ready for HR4's export and RP1b's statements.

/** Whom an accrual pays: a person on the staff, or a referral partner. */
export const INCENTIVE_PAYEE_KINDS = ['person', 'partner'] as const;
export const IncentivePayeeKindSchema = z.enum(INCENTIVE_PAYEE_KINDS);
export type IncentivePayeeKind = z.infer<typeof IncentivePayeeKindSchema>;

/** The most payees one page of a month lists. */
export const INCENTIVE_MONTH_PAGE = 50;

/** `listIncentiveMonths`: a company's closed months, newest first. */
export const ListIncentiveMonthsInput = z.object({ entityId: EntityIdSchema }).strict();
export type ListIncentiveMonthsInput = z.input<typeof ListIncentiveMonthsInput>;

export const IncentiveMonthsDto = z
  .object({
    entityId: EntityIdSchema,
    months: z.array(z.object({ month: IncentiveMonthSchema, confirmed: z.boolean() }).strict()),
  })
  .strict();
export type IncentiveMonthsDto = z.infer<typeof IncentiveMonthsDto>;

/** What a payee's accruals of a month come to, as they stand. */
export const IncentiveTotalsSchema = z
  .object({
    earned: MoneySchema,
    released: MoneySchema,
    waiting: MoneySchema,
    withdrawn: MoneySchema,
  })
  .strict();
export type IncentiveTotals = z.infer<typeof IncentiveTotalsSchema>;

/** `listIncentiveMonth`: a company's payees of a closed month, a page at a time by payee. */
export const ListIncentiveMonthInput = z
  .object({
    entityId: EntityIdSchema,
    month: IncentiveMonthSchema,
    cursor: z.string().min(1).max(200).optional(),
    limit: z.number().int().min(1).max(INCENTIVE_MONTH_PAGE).default(INCENTIVE_MONTH_PAGE),
  })
  .strict();
export type ListIncentiveMonthInput = z.input<typeof ListIncentiveMonthInput>;

export const IncentivePayeeRowDto = z
  .object({
    kind: IncentivePayeeKindSchema,
    id: IdSchema,
    /** Null when the reader may not see the payee's name. */
    name: z.string().nullable(),
    leftOn: z.string().nullable(),
    totals: IncentiveTotalsSchema,
  })
  .strict();
export type IncentivePayeeRowDto = z.infer<typeof IncentivePayeeRowDto>;

export const IncentiveMonthPageDto = z
  .object({
    entityId: EntityIdSchema,
    month: IncentiveMonthSchema,
    rows: z.array(IncentivePayeeRowDto),
    nextCursor: z.string().nullable(),
  })
  .strict();
export type IncentiveMonthPageDto = z.infer<typeof IncentiveMonthPageDto>;

/** `readIncentiveStatement`: one payee's statement of a closed month. */
export const ReadIncentiveStatementInput = z
  .object({
    entityId: EntityIdSchema,
    month: IncentiveMonthSchema,
    payeeKind: IncentivePayeeKindSchema,
    payeeId: IdSchema,
  })
  .strict();
export type ReadIncentiveStatementInput = z.input<typeof ReadIncentiveStatementInput>;

export const IncentiveStatementLineDto = z
  .object({
    accrualId: IdSchema,
    metric: TargetMetricSchema.nullable(),
    outcome: IncentiveOutcomeSchema,
    releaseOn: IncentiveReleaseSchema.nullable(),
    target: z.string().nullable(),
    actual: z.string().nullable(),
    slabPct: z.string().nullable(),
    rate: MoneySchema.nullable(),
    measure: z.string().nullable(),
    orderId: IdSchema.nullable(),
    orderNo: z.string().nullable(),
    amount: MoneySchema,
    state: IncentiveAccrualStateSchema,
    /** The order owes nothing and no receipt paid it: a credit note settled it. */
    settledByCreditNote: z.boolean(),
  })
  .strict();
export type IncentiveStatementLineDto = z.infer<typeof IncentiveStatementLineDto>;

export const IncentiveStatementDto = z
  .object({
    entityId: EntityIdSchema,
    month: IncentiveMonthSchema,
    /** HR confirmed the month's statement. */
    confirmed: z.boolean(),
    payee: z
      .object({
        kind: IncentivePayeeKindSchema,
        id: IdSchema,
        name: z.string().nullable(),
        leftOn: z.string().nullable(),
        /** A partner's phone in full, only for a reader who reads the partner's customer. */
        phone: z.string().nullable(),
        phoneLast4: z.string().nullable(),
      })
      .strict(),
    lines: z.array(IncentiveStatementLineDto),
    totals: IncentiveTotalsSchema,
  })
  .strict();
export type IncentiveStatementDto = z.infer<typeof IncentiveStatementDto>;

/** `listIncentiveRules`: a company's rules, every version, newest first per role and metric. */
export const ListIncentiveRulesInput = z.object({ entityId: EntityIdSchema }).strict();
export type ListIncentiveRulesInput = z.input<typeof ListIncentiveRulesInput>;

export const IncentiveRuleListDto = z
  .object({ entityId: EntityIdSchema, rules: z.array(IncentiveRuleDto) })
  .strict();
export type IncentiveRuleListDto = z.infer<typeof IncentiveRuleListDto>;

/** The daily close (`incentive-close`), called by QStash with an empty body. */
export const IncentiveCloseWorkerBody = z.object({}).strict();
export type IncentiveCloseWorkerBody = z.infer<typeof IncentiveCloseWorkerBody>;

export const IncentiveCloseWorkerResponse = z
  .object({
    companies: z.number().int().min(0),
    months: z.number().int().min(0),
    accruals: z.number().int().min(0),
    /** Months whose close failed this run; each is tried again the next day. */
    failed: z.number().int().min(0),
    done: z.boolean(),
  })
  .strict();
export type IncentiveCloseWorkerResponse = z.infer<typeof IncentiveCloseWorkerResponse>;
