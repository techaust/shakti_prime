import {
  DomainError,
  LetGoMilestoneInput,
  MilestoneStepsSchema,
  newId,
  PaymentMilestoneDto,
  PlanConfirmedOutcome,
  MilestoneAsRead,
  PaymentTermsAsRead,
  PlanMilestonesByHandInput,
  PlanMilestonesInput,
  PlannedMilestonesDto,
  PaymentPlanFailureSchema,
  WaiveMilestoneInput,
  type MilestoneStep,
  type PaymentPlanFailure,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { assertAsRead } from '../../command/as-read';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import {
  dealerSteps,
  milestoneLoanAnswer,
  planMilestones,
  type OrderLoan,
  type PlannedMilestone,
} from '../../finance/plan-milestones';
import { istCalendarDate } from '../../numbering/financial-year';
import { readOrderMilestones } from '../../queries/finance/finance-dto';
import { transition, type Actor } from '../../state-machines/define-machine';
import {
  paymentMilestoneMachine,
  type PaymentMilestoneMachineState,
} from '../../state-machines/machines/payment-milestone';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { requireEntity } from '../crm/opportunity-shared';

/** What `app.order_milestone_facts()` answers for an order of the request. */
const MilestoneFacts = z.object({
  orderId: z.string(),
  entityId: z.number().int(),
  state: z.string(),
  grandTotal: z.string(),
  /** The line of business whose terms it follows; null for an order without a lead. */
  segment: z.string().nullable(),
  /** A dealer's order that no published terms cover: it follows the dealer's own credit days. */
  onCredit: z.boolean(),
  creditDays: z.number().int().nullable(),
  confirmedOn: z.string().nullable(),
  planned: z.boolean(),
  template: z.object({ id: z.string(), version: z.number().int(), steps: z.unknown() }).nullable(),
});
type MilestoneFacts = z.infer<typeof MilestoneFacts>;

/** What `app.order_loan_gate()` (J2) tells a milestone: the loan's state and the waiver. */
const LoanGate = z
  .object({
    loanState: z.enum(['applied', 'sanctioned', 'disbursed', 'rejected']).nullable(),
    waived: z.boolean(),
  })
  .nullable();

const NO_LOAN: OrderLoan = { loanState: null, waived: false };

/** The order states milestones are planned in: confirmed, and not closed or cancelled. */
const PLANNABLE: readonly string[] = [
  'confirmed',
  'partially_dispatched',
  'dispatched',
  'invoiced',
];

async function milestoneFacts(ctx: CommandContext, orderId: string): Promise<MilestoneFacts> {
  const [row] = (await ctx.tx.execute(
    sql`select app.order_milestone_facts(${orderId}::uuid) as facts`,
  )) as unknown as { facts: unknown }[];
  if (row?.facts === null || row?.facts === undefined) {
    throw new DomainError('not_found', `order ${orderId} is not visible`, {
      reason: 'order_missing',
    });
  }
  return MilestoneFacts.parse(row.facts);
}

/**
 * The steps the order is planned from: the terms published for its line of business, for a dealer
 * without such terms their own credit days, else the named default
 * (`WORKSHOP_DEFAULTS.finance.milestoneSteps`). A dealer with no credit days cannot be planned.
 */
function stepsOf(facts: MilestoneFacts): readonly MilestoneStep[] {
  if (facts.template !== null) return MilestoneStepsSchema.parse(facts.template.steps);
  if (!facts.onCredit) return WORKSHOP_DEFAULTS.finance.milestoneSteps;
  if (facts.creditDays === null) {
    throw new DomainError('conflict', `the dealer of order ${facts.orderId} has no credit days`, {
      reason: 'dealer_days_missing',
    });
  }
  return dealerSteps(facts.creditDays);
}

/** The order's loan, read only when a step of the terms waits for one. */
async function orderLoan(
  ctx: CommandContext,
  orderId: string,
  steps: readonly MilestoneStep[],
): Promise<OrderLoan> {
  if (steps.every((s) => s.loanGate === 'none')) return NO_LOAN;
  const [row] = (await ctx.tx.execute(
    sql`select app.order_loan_gate(${orderId}::uuid) as gate`,
  )) as unknown as { gate: unknown }[];
  const gate = LoanGate.parse(row?.gate ?? null);
  return gate === null ? NO_LOAN : { loanState: gate.loanState, waived: gate.waived };
}

/** The plan as the machine allows it: each milestone planned, and brought due where its rule says. */
function checkMoves(
  planned: readonly PlannedMilestone[],
  loan: OrderLoan,
  actor: Actor,
  now: Date,
): void {
  for (const m of planned) {
    transition(paymentMilestoneMachine, { state: null, ruleMet: false, loanGate: 'none' }, 'plan', {
      actor,
      now,
      params: {},
    });
    if (m.state === 'due') {
      transition(
        paymentMilestoneMachine,
        {
          state: 'pending',
          ruleMet: true,
          loanGate: milestoneLoanAnswer(m.loanGate, loan),
        },
        'fall_due',
        { actor, now, params: {} },
      );
    }
  }
}

interface PlanResult {
  orderId: string;
  templateVersion: number | null;
  milestones: PaymentMilestoneDto[];
}

/** What `finance.milestones.planned` carries: counts and the version, never an amount. */
function plannedPayload(result: PlanResult) {
  return {
    count: result.milestones.length,
    dueCount: result.milestones.filter((m) => m.state === 'due').length,
    templateVersion: result.templateVersion,
  };
}

/**
 * Plans an order's milestones (docs/03-roadmap-appendix/phase5.md §6.1, question 6 (a)): from the
 * terms it follows (`stepsOf()`); the split and where each starts are the
 * deterministic core's (`planMilestones()`), and `app.record_order_milestones()` writes them,
 * holding the rows to the terms and their sum to the order's total.
 */
async function planOrder(
  ctx: CommandContext,
  facts: MilestoneFacts,
  actor: Actor,
): Promise<PlanResult> {
  const steps = stepsOf(facts);
  const loan = await orderLoan(ctx, facts.orderId, steps);
  const planned = planMilestones(
    facts.grandTotal,
    steps,
    {
      confirmedOn: facts.confirmedOn,
      readyToDispatchOn: null,
      installedOn: null,
      invoicedOn: null,
    },
    loan,
    istCalendarDate(ctx.now),
  );
  checkMoves(planned, loan, actor, ctx.now);
  const rows = planned.map((m) => ({ id: newId(), ...m }));
  await ctx.tx.execute(
    sql`select app.record_order_milestones(${facts.orderId}::uuid, ${facts.template?.id ?? null}::uuid,
                                           ${JSON.stringify(rows)}::jsonb)`,
  );
  const milestones = rows.map((m, index) =>
    PaymentMilestoneDto.parse({
      id: m.id,
      entityId: facts.entityId,
      orderId: facts.orderId,
      seq: index + 1,
      key: m.key,
      label: m.label,
      percent: m.percent,
      amount: m.amount,
      paidAmount: '0.00',
      dueRule: m.dueRule,
      dueDays: m.dueDays,
      loanGate: m.loanGate,
      state: m.state,
      dueOn: m.dueOn,
      invoicedOn: null,
      waivedAt: null,
      waivedByName: null,
      waiveReason: null,
      letGoAt: null,
      letGoByName: null,
      letGoReason: null,
    }),
  );
  for (const m of milestones) {
    ctx.audit({
      aggregateType: 'payment_milestone',
      aggregateId: m.id,
      entityId: facts.entityId,
      after: { label: m.label, milestoneAmount: m.amount, state: m.state, dueOn: m.dueOn },
    });
  }
  return { orderId: facts.orderId, templateVersion: facts.template?.version ?? null, milestones };
}

const PLAN_AUDIT_FIELDS = ['label', 'milestoneAmount', 'state', 'dueOn'];

/**
 * Why a plan the platform tried was refused, when it is one it records on the order: the terms'
 * fixed amounts pass the order's total, its dealer has no credit days, or the order's loan gate refused the platform (SQLSTATE
 * 42501, a loan definer that does not answer it). Anything else is thrown again.
 */
function planFailureOf(error: unknown): PaymentPlanFailure | undefined {
  if (error instanceof DomainError) {
    const known = PaymentPlanFailureSchema.safeParse(error.details?.reason);
    if (known.success) return known.data;
  }
  for (let e: unknown = error, depth = 0; e !== null && e !== undefined && depth < 5; depth += 1) {
    if (typeof e === 'object' && 'code' in e && e.code === '42501') return 'forbidden';
    e = typeof e === 'object' && 'cause' in e ? e.cause : undefined;
  }
  return undefined;
}

/**
 * `finance.milestone.plan`: Accounts plan a confirmed order's milestones by hand, where the
 * platform has not (an order confirmed before the terms existed, or a planning that failed).
 * `milestones_already_planned` once it has them. The page sends the terms it showed (`seen`), since a
 * version published by then would plan other payments. People only.
 */
export const planMilestonesByHand = defineCommand({
  name: 'finance.milestone.plan',
  permission: 'finance.payment.write',
  minScope: 'entity',
  peopleOnly: true,
  input: PlanMilestonesByHandInput,
  output: PlannedMilestonesDto,
  auditFields: PLAN_AUDIT_FIELDS,
  constraintReasons: {
    payment_milestones_order_seq_unique: 'milestones_already_planned',
    payment_milestones_order_key_unique: 'milestones_already_planned',
  },
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const facts = await milestoneFacts(ctx, input.orderId);
    if (facts.entityId !== input.entityId) {
      throw new DomainError('not_found', `order ${input.orderId} is not visible`, {
        reason: 'order_missing',
      });
    }
    if (!PLANNABLE.includes(facts.state)) {
      throw new DomainError('conflict', `order ${input.orderId} is not confirmed`, {
        reason: 'milestones_order_not_confirmed',
      });
    }
    if (facts.planned) {
      throw new DomainError('conflict', `order ${input.orderId} has its milestones`, {
        reason: 'milestones_already_planned',
      });
    }
    // The plan is made from the terms read here, so nothing published after this moves it.
    if (input.seen !== undefined) {
      await assertAsRead(ctx, {
        seen: input.seen,
        now: {
          steps: facts.template === null ? null : MilestoneStepsSchema.parse(facts.template.steps),
        },
        dto: PaymentTermsAsRead,
        by: {},
      });
    }
    const result = await planOrder(ctx, facts, {
      kind: 'principal',
      principal: ctx.principal,
    });
    ctx.emit({
      type: 'finance.milestones.planned',
      entityId: facts.entityId,
      aggregateType: 'sales_order',
      aggregateId: facts.orderId,
      payload: plannedPayload(result),
    });
    return {
      ...result,
      milestones: await readOrderMilestones(ctx, input.entityId, input.orderId),
    };
  },
});

/**
 * `finance.milestone.plan_confirmed`: the platform plans a confirmed order's milestones when
 * `sales.order.confirmed` is delivered, as `system:workers` with the platform-only
 * `finance.milestones.process`, through the two definers alone. A delivery repeated, or one for an
 * order cancelled since, changes nothing and leaves no audit row.
 */
export const planConfirmedMilestones = defineCommand({
  name: 'finance.milestone.plan_confirmed',
  permission: 'finance.milestones.process',
  minScope: 'entity',
  input: PlanMilestonesInput,
  output: PlanConfirmedOutcome,
  auditFields: [...PLAN_AUDIT_FIELDS, 'paymentPlanFailure'],
  auditWhen: 'changed',
  constraintReasons: {
    payment_milestones_order_seq_unique: 'milestones_already_planned',
    payment_milestones_order_key_unique: 'milestones_already_planned',
  },
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const facts = await milestoneFacts(ctx, input.orderId);
    if (facts.planned) return { outcome: 'already_planned' as const, count: 0 };
    if (!PLANNABLE.includes(facts.state)) return { outcome: 'not_confirmed' as const, count: 0 };
    let result: PlanResult;
    try {
      // In a savepoint, so a refused plan leaves the transaction usable to record why.
      result = await ctx.savepoint((tx) =>
        planOrder({ ...ctx, tx }, facts, {
          kind: 'system',
          job: 'finance.milestone.plan_confirmed',
        }),
      );
    } catch (error) {
      const reason = planFailureOf(error);
      if (reason === undefined) throw error;
      // Kept on the order, Accounts told, and its dispatch held until they plan it by hand: a
      // delivered event is not delivered again, so the failure must not be lost.
      const [row] = (await ctx.tx.execute(
        sql`select app.record_order_milestone_failure(${facts.orderId}::uuid, ${reason}) as recorded`,
      )) as unknown as { recorded: boolean }[];
      if (row?.recorded !== true) return { outcome: 'not_confirmed' as const, count: 0 };
      ctx.audit({
        aggregateType: 'sales_order',
        aggregateId: facts.orderId,
        entityId: facts.entityId,
        after: { paymentPlanFailure: reason },
      });
      ctx.emit({
        type: 'finance.milestones.plan_failed',
        entityId: facts.entityId,
        aggregateType: 'sales_order',
        aggregateId: facts.orderId,
        payload: { reason },
      });
      return { outcome: 'failed' as const, count: 0 };
    }
    ctx.emit({
      type: 'finance.milestones.planned',
      entityId: facts.entityId,
      aggregateType: 'sales_order',
      aggregateId: facts.orderId,
      payload: plannedPayload(result),
    });
    return { outcome: 'planned' as const, count: result.milestones.length };
  },
});

/**
 * A payment as it stands now, for the Executive who waives it or lets the goods go before it, with
 * its order locked first and then itself, as a match, a cancellation and the platform's follower
 * lock them. Held to what the page showed as owed, since a part paid meanwhile makes it another sum.
 */
async function lockedPayment(
  ctx: CommandContext,
  input: { entityId: number; milestoneId: string; seen?: MilestoneAsRead | undefined },
): Promise<typeof schema.paymentMilestones.$inferSelect> {
  requireEntity(ctx, input.entityId);
  const m = schema.paymentMilestones;
  const its = and(eq(m.id, input.milestoneId), eq(m.entityId, input.entityId));
  const [found] = await ctx.tx.select({ orderId: m.salesOrderId }).from(m).where(its).limit(1);
  if (found !== undefined) {
    await ctx.tx.execute(sql`select app.order_payments_lock(${found.orderId}::uuid)`);
  }
  const [row] =
    found === undefined ? [] : await ctx.tx.select().from(m).where(its).for('update').limit(1);
  if (row === undefined) {
    throw new DomainError('not_found', `milestone ${input.milestoneId} is not visible`, {
      reason: 'payment_milestone_missing',
    });
  }
  if (input.seen !== undefined) {
    await assertAsRead(ctx, {
      seen: input.seen,
      now: { state: row.state, amount: row.amount, paidAmount: row.paidAmount },
      dto: MilestoneAsRead,
      // The match of a payment writes the row too, and leaves `updated_by` as it was.
      by: {},
    });
  }
  return row;
}

/** The payment as its page reads it once the command has written it. */
async function paymentAfter(
  ctx: CommandContext,
  row: typeof schema.paymentMilestones.$inferSelect,
): Promise<PaymentMilestoneDto> {
  const milestones = await readOrderMilestones(ctx, row.entityId, row.salesOrderId);
  const after = milestones.find((x) => x.id === row.id);
  if (!after) throw new DomainError('internal', `milestone ${row.id} was not read back`);
  return after;
}

/**
 * `finance.milestone.waive` (docs/03-roadmap-appendix/phase5.md §6.1): the Executive lets a
 * milestone still waiting for money go, with a reason; a dispatch no longer waits for it. The page
 * sends what it showed as owed (`seen`), since a part paid meanwhile makes it another sum. People
 * only.
 */
export const waiveMilestone = defineCommand({
  name: 'finance.milestone.waive',
  permission: 'finance.payment.write',
  minScope: 'all',
  peopleOnly: true,
  input: WaiveMilestoneInput,
  output: PaymentMilestoneDto,
  auditFields: ['state', 'waiveReason'],
  async handler(ctx, input) {
    const row = await lockedPayment(ctx, input);
    const m = schema.paymentMilestones;
    const waived = transition(
      paymentMilestoneMachine,
      { state: row.state as PaymentMilestoneMachineState, ruleMet: false, loanGate: 'none' },
      'waive',
      {
        actor: { kind: 'principal', principal: ctx.principal },
        now: ctx.now,
        params: { reason: input.reason },
      },
    );
    const done = await ctx.tx
      .update(m)
      .set({
        state: waived.to,
        waivedAt: ctx.now,
        waivedBy: ctx.principal.id,
        waiveReason: input.reason,
        updatedBy: ctx.principal.id,
      })
      .where(eq(m.id, row.id))
      .returning({ id: m.id });
    if (done.length !== 1) {
      throw new DomainError('forbidden', `milestone ${row.id} is outside the caller's scope`);
    }
    ctx.audit({
      aggregateType: 'payment_milestone',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { state: row.state },
      after: { state: waived.to, waiveReason: input.reason },
    });
    ctx.emit({
      type: 'finance.milestone.waived',
      entityId: row.entityId,
      aggregateType: 'payment_milestone',
      aggregateId: row.id,
      payload: { orderId: row.salesOrderId },
    });
    return paymentAfter(ctx, row);
  },
});

/**
 * `finance.milestone.let_go` (docs/runs/phase7/fu-goods-and-money.md, point 1): the Executive lets an
 * order's goods go before a payment their dispatch waits for is in, and says why. Unlike a waiver
 * nothing is given away: the payment stays owed as it stood, and is due from today where it had no
 * day yet, so it is asked for, reminded of and matched as any other. The page sends what it showed as
 * owed (`seen`). People only.
 */
export const letGoMilestone = defineCommand({
  name: 'finance.milestone.let_go',
  permission: 'finance.payment.write',
  minScope: 'all',
  peopleOnly: true,
  input: LetGoMilestoneInput,
  output: PaymentMilestoneDto,
  auditFields: ['state', 'dueOn', 'letGoReason'],
  async handler(ctx, input) {
    const row = await lockedPayment(ctx, input);
    const { to } = transition(
      paymentMilestoneMachine,
      {
        state: row.state as PaymentMilestoneMachineState,
        ruleMet: false,
        loanGate: 'none',
        holdsGoods: row.dueRule === 'before_dispatch' && row.letGoAt === null,
      },
      'let_go',
      {
        actor: { kind: 'principal', principal: ctx.principal },
        now: ctx.now,
        params: { reason: input.reason },
      },
    );
    await ctx.tx.execute(sql`select app.payment_let_go(${row.id}::uuid, ${input.reason})`);
    const after = await paymentAfter(ctx, row);
    if (after.state !== to) {
      throw new DomainError('internal', `milestone ${row.id} was let go into ${after.state}`);
    }
    ctx.audit({
      aggregateType: 'payment_milestone',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { state: row.state, dueOn: row.dueOn },
      after: { state: after.state, dueOn: after.dueOn, letGoReason: input.reason },
    });
    ctx.emit({
      type: 'finance.milestone.let_go',
      entityId: row.entityId,
      aggregateType: 'payment_milestone',
      aggregateId: row.id,
      payload: { orderId: row.salesOrderId },
    });
    return after;
  },
});
