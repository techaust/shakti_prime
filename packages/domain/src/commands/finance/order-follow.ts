import {
  DomainError,
  FollowOrderOutcome,
  MilestoneDueRuleSchema,
  MilestoneLoanGateSchema,
  newId,
  OrderRefInput,
  PaymentMilestoneStateSchema,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { followMilestones, type FollowedMilestone } from '../../finance/follow-order';
import type { OrderLoan } from '../../finance/plan-milestones';
import { orderMoves, owedOn } from '../../finance/reconcile';
import type { PaidInFull } from '../../finance/order-paid';
import { moneyFromPaise, toPaise } from '../../money/paise';
import { istCalendarDate } from '../../numbering/financial-year';
import { transition, type Actor } from '../../state-machines/define-machine';
import { paymentMilestoneMachine } from '../../state-machines/machines/payment-milestone';
import {
  salesOrderMachine,
  type SalesOrderMachineState,
  type SalesOrderRecord,
} from '../../state-machines/machines/sales-order';
import { requireEntity } from '../crm/opportunity-shared';

// The one place an order's money follows what happened to it (docs/runs/phase7/fu-goods-and-money.md):
// its state by its deliveries, invoices and payments, and which of its payments are due. Asked after
// a match or its undoing, inside that command, and by the platform's `finance.order.follow` after a
// step of its goods, a move of its loan, and once a day.

const MoneyText = z.string().regex(/^-?\d{1,12}\.\d{2}$/);

/** What `app.recon_order()` answers. */
const Order = z.object({
  orderId: z.string(),
  entityId: z.number().int(),
  accountId: z.string(),
  soNo: z.string(),
  state: z.enum([
    'draft',
    'confirmed',
    'partially_dispatched',
    'dispatched',
    'invoiced',
    'closed',
    'cancelled',
  ]),
  grandTotal: MoneyText,
  milestones: z.array(
    z.object({
      id: z.string(),
      seq: z.number().int(),
      amount: MoneyText,
      paidAmount: MoneyText,
      state: PaymentMilestoneStateSchema,
      dueOn: z.string().nullable(),
      dueRule: MilestoneDueRuleSchema,
      dueDays: z.number().int().nullable(),
      loanGate: MilestoneLoanGateSchema,
      splitFrom: z.string().nullable(),
      invoiceLinkId: z.string().nullable(),
      invoicedOn: z.string().nullable(),
    }),
  ),
  confirmedOn: z.string().nullable(),
  readyOn: z.string().nullable(),
  installedOn: z.string().nullable(),
  /** The most a credit note may be on it; what of its receipts it keeps; whether its goods all went back. */
  noteRoom: MoneyText,
  paidKept: MoneyText,
  goodsGone: z.boolean(),
  neverInvoiced: MoneyText,
  sales: z.array(z.object({ linkId: z.string(), date: z.string(), amount: MoneyText })),
  commission: z.object({ id: z.string(), state: z.string(), released: z.boolean() }).nullable(),
});
export type FollowedOrder = z.infer<typeof Order>;

async function one<T>(ctx: CommandContext, query: ReturnType<typeof sql>): Promise<T | null> {
  const [row] = (await ctx.tx.execute(query)) as unknown as { v: T | null }[];
  return row?.v ?? null;
}

/** The order with its payments, its invoices and the moments it has reached, locked. */
export async function readFollowedOrder(
  ctx: CommandContext,
  orderId: string,
): Promise<FollowedOrder> {
  const v = await one<unknown>(ctx, sql`select app.recon_order(${orderId}::uuid, true) as v`);
  if (v === null) {
    throw new DomainError('not_found', `order ${orderId} is not visible`, {
      reason: 'order_missing',
    });
  }
  return Order.parse(v);
}

/** What an order still owes: its open milestones, or its whole total while none is planned. */
export function owedBy(order: FollowedOrder): bigint {
  return order.milestones.length === 0 ? toPaise(order.grandTotal) : owedOn(order.milestones);
}

/** The sales-order machine's record for the moves its vouchers make; only these facts matter. */
function orderRecord(order: FollowedOrder, state: SalesOrderMachineState): SalesOrderRecord {
  return {
    state,
    accountType: 'dealer',
    fromAcceptedQuote: true,
    credit: {
      accountType: 'dealer',
      creditLimit: null,
      creditDays: null,
      outstanding: '0.00',
      confirmedUnpaid: '0.00',
      orderValue: order.grandTotal,
      oldestUnpaidInvoiceDate: null,
      oldestUnpaidInvoiceNo: null,
    },
    creditHeld: false,
    creditRelease: null,
    hasActiveDispatch: false,
    voucherLinked: order.sales.length > 0,
    goodsGone: order.goodsGone,
    balanceDue: moneyFromPaise(owedBy(order)),
  };
}

/** Moves the order as its deliveries, vouchers and payments now say, each move by its machine. */
async function moveOrder(ctx: CommandContext, order: FollowedOrder, actor: Actor) {
  const facts = {
    salesLinked: order.sales.length > 0,
    owed: owedBy(order),
    goodsGone: order.goodsGone,
  };
  const moves = orderMoves(order.state, facts);
  for (const move of moves) {
    transition(salesOrderMachine, orderRecord(order, move.from), move.event, {
      actor,
      now: ctx.now,
      params: {},
    });
    await ctx.tx.execute(
      sql`select app.recon_order_state(${order.orderId}::uuid, ${move.from}::text, ${move.to}::text)`,
    );
    ctx.audit({
      aggregateType: 'sales_order',
      aggregateId: order.orderId,
      entityId: order.entityId,
      before: { state: move.from },
      after: { state: move.to },
    });
  }
  return moves.at(-1)?.to ?? null;
}

/** What `app.order_loan_gate()` (J2) tells a milestone: the loan's state and the waiver. */
const LoanGate = z
  .object({
    loanState: z.enum(['applied', 'sanctioned', 'disbursed', 'rejected']).nullable(),
    waived: z.boolean(),
  })
  .nullable();

const NO_LOAN: OrderLoan = { loanState: null, waived: false };
/** A loan read that refuses its caller holds every gated payment back. */
const HELD: OrderLoan = { loanState: 'applied', waived: false };

/** The order's loan, asked only when a payment without a day waits for one. */
async function loanOf(ctx: CommandContext, order: FollowedOrder): Promise<OrderLoan> {
  const gated = order.milestones.some(
    (m) => m.loanGate !== 'none' && m.dueOn === null && m.state !== 'waived',
  );
  if (!gated) return NO_LOAN;
  try {
    const gate = await ctx.savepoint((tx) =>
      one<unknown>({ ...ctx, tx }, sql`select app.order_loan_gate(${order.orderId}::uuid) as v`),
    );
    return LoanGate.parse(gate) ?? NO_LOAN;
  } catch {
    return HELD;
  }
}

/** Each change of a payment through its machine, and into the audit trail. */
function recordChange(
  ctx: CommandContext,
  order: FollowedOrder,
  m: FollowedMilestone,
  actor: Actor,
): void {
  const was = order.milestones.find((x) => x.id === m.id);
  let state: FollowedMilestone['state'] | null = was?.state ?? null;
  for (const event of m.events) {
    state = transition(paymentMilestoneMachine, { state, ruleMet: true, loanGate: 'none' }, event, {
      actor,
      now: ctx.now,
      params: {},
    }).to;
  }
  ctx.audit({
    aggregateType: 'payment_milestone',
    aggregateId: m.id,
    entityId: order.entityId,
    ...(was === undefined
      ? {}
      : { before: { state: was.state, dueOn: was.dueOn, milestoneAmount: was.amount } }),
    after: { state: m.state, dueOn: m.dueOn, milestoneAmount: m.amount },
  });
}

/** The order's payments as `followMilestones()` leaves them, written; how many fell due. */
async function followPayments(
  ctx: CommandContext,
  order: FollowedOrder,
  actor: Actor,
): Promise<number> {
  if (order.state === 'draft' || order.state === 'cancelled') return 0;
  const changed = followMilestones(
    order.milestones,
    {
      ...order,
      grandTotal: moneyFromPaise(toPaise(order.grandTotal) - toPaise(order.neverInvoiced)),
    },
    await loanOf(ctx, order),
    istCalendarDate(ctx.now),
    newId,
  );
  if (changed.length === 0) return 0;
  for (const m of changed) recordChange(ctx, order, m, actor);
  const written = await one<number>(
    ctx,
    sql`select app.order_payments_follow(${order.orderId}::uuid, ${JSON.stringify(
      changed.map((m) => ({
        id: m.id,
        isNew: m.isNew,
        seq: m.seq,
        splitFrom: m.splitFrom,
        amount: m.amount,
        state: m.state,
        dueOn: m.dueOn,
        invoiceLinkId: m.invoiceLinkId,
      })),
    )}::jsonb) as v`,
  );
  if (written !== changed.length) {
    throw new DomainError('conflict', 'a payment moved while its order was followed', {
      reason: 'concurrent_change',
    });
  }
  return changed.filter((m) => m.events.includes('fall_due')).length;
}

/**
 * After a link or its undoing: the order followed, and its referral partner's commission withdrawn
 * if it owes again. `link` is the link just made: whether its voucher is a receipt, and whether
 * `app.recon_link()` released the commission (only a receipt leaving the order owing nothing does;
 * a credit note never does, the owner's decision on question 8 (a)). Answers the order when a
 * receipt left it owing nothing.
 */
export async function settleOrder(
  ctx: CommandContext,
  orderId: string,
  actor: Actor,
  /** The record it was matched with, or not; null when no record moved. */
  voucherId: string | null,
  link: { receipt: boolean; released: boolean } | null,
): Promise<PaidInFull | null> {
  const order = await readFollowedOrder(ctx, orderId);
  const state = (await moveOrder(ctx, order, actor)) ?? order.state;
  const withdrawn =
    (await one<string>(ctx, sql`select app.recon_commission(${orderId}::uuid) as v`)) !== null;
  const released = link?.released === true;
  if ((released || withdrawn) && order.commission !== null) {
    ctx.audit({
      aggregateType: 'commission_accrual',
      aggregateId: order.commission.id,
      entityId: order.entityId,
      before: { released: !released },
      after: { released },
    });
  }
  await followPayments(ctx, { ...order, state }, actor);
  return link?.receipt === true &&
    voucherId !== null &&
    order.state !== 'cancelled' &&
    order.milestones.length > 0 &&
    owedBy(order) === 0n
    ? { orderId, entityId: order.entityId, voucherId }
    : null;
}

/**
 * `finance.order.follow` (docs/runs/phase7/fu-goods-and-money.md): the platform brings an order's
 * money level with its goods. An order whose invoice came before its last delivery is invoiced, and
 * closed when nothing is owed; each payment whose day has come falls due, also one paid in part
 * before it; each invoice of an order on credit asks for its own share on its own day. Run when a
 * dispatch is made ready or delivered, when goods come back, when a customer loan moves, and every morning for the orders
 * whose day has come (`app.orders_to_follow()`), as `system:workers` with the platform-only
 * `finance.milestones.process`. The order is locked first. Asked again it changes nothing and leaves
 * no audit row; an order not confirmed yet, or cancelled, is left as it is.
 */
export const followOrder = defineCommand({
  name: 'finance.order.follow',
  permission: 'finance.milestones.process',
  minScope: 'entity',
  input: OrderRefInput,
  output: FollowOrderOutcome,
  auditFields: ['state', 'dueOn', 'milestoneAmount'],
  auditWhen: 'changed',
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const actor: Actor = { kind: 'system', job: 'finance.order.follow' };
    const order = await readFollowedOrder(ctx, input.orderId);
    if (order.entityId !== input.entityId) {
      throw new DomainError('not_found', `order ${input.orderId} is not visible`, {
        reason: 'order_missing',
      });
    }
    const moved = await moveOrder(ctx, order, actor);
    const fellDue = await followPayments(ctx, { ...order, state: moved ?? order.state }, actor);
    return { fellDue, state: moved };
  },
});
