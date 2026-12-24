import {
  DomainError,
  LinkVoucherInput,
  MilestoneDueRuleSchema,
  MilestoneLoanGateSchema,
  newId,
  PaymentMilestoneStateSchema,
  RECONCILE_BATCH,
  ReconcileVouchersInput,
  ReconcileVouchersOutcome,
  ReconciliationMethodSchema,
  ReconciliationRefTypeSchema,
  UnlinkVoucherInput,
  VoucherLinkDto,
  type Money,
  type MoneyChangeDto,
  type ReconciliationMethod,
  type ReconciliationRefType,
  type ReconciliationUndoReason,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { translateDatabaseError } from '../../command/run-command';
import {
  chooseMatch,
  milestonesFallingDue,
  OPEN_ORDER_STATES,
  orderMoves,
  owedOn,
  spreadPayment,
  takeBack,
  type MilestoneChange,
  type ReconcileCandidate,
} from '../../finance/reconcile';
import type { OrderLoan } from '../../finance/plan-milestones';
import { moneyFromPaise, toPaise } from '../../money/paise';
// HR3
import { emitOrdersUnpaid, noteOrderUnpaid } from '../../finance/order-unpaid';
import { istCalendarDate } from '../../numbering/financial-year';
import { transition, type Actor } from '../../state-machines/define-machine';
import { paymentMilestoneMachine } from '../../state-machines/machines/payment-milestone';
import {
  salesOrderMachine,
  type SalesOrderMachineState,
  type SalesOrderRecord,
} from '../../state-machines/machines/sales-order';
import { tallyVoucherMachine } from '../../state-machines/machines/tally-voucher';
import { principalNames } from '../../queries/finance/expense-approval';
import { requireEntity } from '../crm/opportunity-shared';

// TC3 reconciliation (docs/03-roadmap-appendix/phase5.md §5, §7.1, questions 4 (a) and 5 (a)). The
// platform links each Tally sale, receipt and credit note to its order on a unique match, as
// `system:workers` with the platform-only `finance.recon.match`; Accounts link and unlink by hand
// from the review queue with `finance.recon.write`. Every read and write goes through the TC3
// definers, which check the caller and the company again and hold what the link pays to the
// order's milestones. Tally is never written to.

const MoneyText = z.string().regex(/^-?\d{1,12}\.\d{2}$/);

const LinkFacts = z.object({
  id: z.string(),
  orderId: z.string(),
  refType: ReconciliationRefTypeSchema,
  refId: z.string(),
  method: ReconciliationMethodSchema,
  applied: MoneyText,
  payments: z.array(z.object({ id: z.string(), milestoneId: z.string(), amount: MoneyText })),
});

/** What `app.recon_voucher_facts()` answers. */
const VoucherFacts = z.object({
  id: z.string(),
  entityId: z.number().int(),
  type: z.enum(['sales', 'receipt', 'credit_note']),
  state: z.enum(['received', 'linked', 'unlinked', 'tombstoned', 'reversed']),
  alterId: z.number().int(),
  voucherDate: z.string(),
  buyerOrderNo: z.string().nullable(),
  partyGstin: z.string().nullable(),
  amount: MoneyText,
  usable: z.boolean(),
  link: LinkFacts.nullable(),
});
type VoucherFacts = z.infer<typeof VoucherFacts>;

/** What `app.recon_order()` answers. */
const OrderFacts = z.object({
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
    }),
  ),
  confirmedOn: z.string().nullable(),
  invoicedOn: z.string().nullable(),
  salesLinked: z.boolean(),
  commission: z.object({ id: z.string(), state: z.string(), released: z.boolean() }).nullable(),
});
type OrderFacts = z.infer<typeof OrderFacts>;

const Candidates = z.array(
  z.object({
    orderId: z.string(),
    refType: ReconciliationRefTypeSchema,
    refId: z.string(),
    method: z.enum(['buyer_order_no', 'gstin']),
    state: z.string(),
    planned: z.boolean(),
    owed: MoneyText,
  }),
);

const Waiting = z.object({ vouchers: z.array(VoucherFacts), purchases: z.array(z.string()) });

async function one<T>(ctx: CommandContext, query: ReturnType<typeof sql>): Promise<T | null> {
  const [row] = (await ctx.tx.execute(query)) as unknown as { v: T | null }[];
  return row?.v ?? null;
}

async function readVoucher(ctx: CommandContext, voucherId: string): Promise<VoucherFacts | null> {
  const v = await one<unknown>(ctx, sql`select app.recon_voucher(${voucherId}::uuid) as v`);
  return v === null ? null : VoucherFacts.parse(v);
}

async function readOrder(ctx: CommandContext, orderId: string): Promise<OrderFacts> {
  const v = await one<unknown>(ctx, sql`select app.recon_order(${orderId}::uuid, true) as v`);
  if (v === null) {
    throw new DomainError('not_found', `order ${orderId} is not visible`, {
      reason: 'order_missing',
    });
  }
  return OrderFacts.parse(v);
}

/** What an order still owes: its open milestones, or its whole total while none is planned. */
function owedBy(order: OrderFacts): bigint {
  return order.milestones.length === 0 ? toPaise(order.grandTotal) : owedOn(order.milestones);
}

/** The sales-order machine's record for the moves its vouchers make; only these facts matter. */
function orderRecord(order: OrderFacts, state: SalesOrderMachineState): SalesOrderRecord {
  const owed = owedBy(order);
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
    voucherLinked: order.salesLinked,
    balanceDue: moneyFromPaise(owed),
  };
}

/** Each milestone change through the machine, as `actor` fires it. */
function checkChanges(changes: readonly MilestoneChange[], actor: Actor, now: Date): void {
  for (const c of changes) {
    if (c.event === null) continue;
    transition(
      paymentMilestoneMachine,
      { state: c.from, ruleMet: false, loanGate: 'none', fellDue: c.to === 'due' },
      c.event,
      { actor, now, params: {} },
    );
  }
}

/** An order a receipt left owing nothing, for `finance.order.paid`. */
interface PaidInFull {
  orderId: string;
  entityId: number;
  voucherId: string;
}

/**
 * After a link or its undoing: the order moved by the sales-order machine as its vouchers now say
 * (invoice, close, uninvoice, reopen), and its referral partner's commission withdrawn if it owes
 * again. `link` is the link just made: whether its voucher is a receipt, and whether
 * `app.recon_link()` released the commission (only a receipt leaving the order owing nothing does;
 * a credit note never does, the owner's decision on question 8 (a)). Answers the order when a
 * receipt left it owing nothing.
 */
async function settleOrder(
  ctx: CommandContext,
  orderId: string,
  actor: Actor,
  voucherId: string,
  link: { receipt: boolean; released: boolean } | null,
): Promise<PaidInFull | null> {
  const order = await readOrder(ctx, orderId);
  const owed = owedBy(order);
  for (const move of orderMoves(order.state, { salesLinked: order.salesLinked, owed })) {
    transition(salesOrderMachine, orderRecord(order, move.from), move.event, {
      actor,
      now: ctx.now,
      params: {},
    });
    await ctx.tx.execute(
      sql`select app.recon_order_state(${orderId}::uuid, ${move.from}::text, ${move.to}::text)`,
    );
    ctx.audit({
      aggregateType: 'sales_order',
      aggregateId: orderId,
      entityId: order.entityId,
      before: { state: move.from },
      after: { state: move.to },
    });
  }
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
  await bringDue(ctx, orderId, actor);
  return link?.receipt === true && order.milestones.length > 0 && owed === 0n
    ? { orderId, entityId: order.entityId, voucherId }
    : null;
}

/** What `app.order_loan_gate()` (J2) tells a milestone: the loan's state and the waiver. */
const LoanGate = z
  .object({
    loanState: z.enum(['applied', 'sanctioned', 'disbursed', 'rejected']).nullable(),
    waived: z.boolean(),
  })
  .nullable();

/** A loan read that refuses its caller holds every gated payment back. */
const HELD: OrderLoan = { loanState: 'applied', waived: false };

/**
 * The order's waiting payments whose moment has come as its vouchers now stand brought due
 * (`milestonesFallingDue()`, the milestone machine's `fall_due`): a payment taken back after its
 * moment passed, and a days-after-invoice one once its sale is linked and its days have passed.
 */
async function bringDue(ctx: CommandContext, orderId: string, actor: Actor): Promise<void> {
  const order = await readOrder(ctx, orderId);
  const waiting = order.milestones.filter((m) => m.state === 'pending');
  if (waiting.length === 0) return;
  let loan: OrderLoan = { loanState: null, waived: false };
  if (waiting.some((m) => m.loanGate !== 'none')) {
    try {
      const gate = await ctx.savepoint(() =>
        one<unknown>(ctx, sql`select app.order_loan_gate(${orderId}::uuid) as v`),
      );
      loan = LoanGate.parse(gate) ?? loan;
    } catch {
      loan = HELD;
    }
  }
  const due = milestonesFallingDue(order.milestones, order, loan, istCalendarDate(ctx.now));
  if (due.length === 0) return;
  for (const d of due) {
    transition(
      paymentMilestoneMachine,
      { state: 'pending', ruleMet: true, loanGate: 'none' },
      'fall_due',
      { actor, now: ctx.now, params: {} },
    );
    ctx.audit({
      aggregateType: 'payment_milestone',
      aggregateId: d.milestoneId,
      entityId: order.entityId,
      before: { state: 'pending' },
      after: { state: 'due', dueOn: d.dueOn },
    });
  }
  const moved = await one<number>(
    ctx,
    sql`select app.recon_milestones_fall_due(${orderId}::uuid, ${JSON.stringify(
      due.map((d) => ({ id: d.milestoneId, dueOn: d.dueOn })),
    )}::jsonb) as v`,
  );
  if (moved !== due.length) {
    throw new DomainError('conflict', 'a payment moved while it was brought due', {
      reason: 'concurrent_change',
    });
  }
}

interface LinkTarget {
  orderId: string;
  refType: ReconciliationRefType;
  refId: string;
  method: ReconciliationMethod;
}

/**
 * Links a voucher to its order and applies it: a receipt pays the order's open milestones in order,
 * a credit note from the last (each through the milestone machine), a sale pays nothing; then the
 * order moves as its vouchers now say. `actor` is the platform, which the machines give these
 * effects to. Answers the link's id and what it paid.
 */
async function applyLink(
  ctx: CommandContext,
  actor: Actor,
  voucher: VoucherFacts,
  target: LinkTarget,
  /** What a person was told the order still owes; the platform's own match was told nothing. */
  shownOwed?: Money,
): Promise<{ linkId: string; applied: Money; paid: PaidInFull | null }> {
  const order = await readOrder(ctx, target.orderId);
  if (order.entityId !== voucher.entityId) {
    throw new DomainError('not_found', `order ${target.orderId} is not visible`, {
      reason: 'order_missing',
    });
  }
  if (!OPEN_ORDER_STATES.includes(order.state)) {
    throw new DomainError('conflict', `order ${target.orderId} is not open`, {
      reason: 'reconciliation_order_not_open',
    });
  }
  if (shownOwed !== undefined && owedBy(order) !== toPaise(shownOwed)) {
    throw new DomainError('conflict', `order ${target.orderId} owes another sum than was shown`, {
      reason: 'reconciliation_order_changed',
      changed: { what: 'order', owed: moneyFromPaise(owedBy(order)) } satisfies MoneyChangeDto,
    });
  }
  const pays = voucher.type !== 'sales';
  const changes = pays
    ? spreadPayment(order.milestones, voucher.amount, voucher.type === 'receipt' ? 'first' : 'last')
    : [];
  checkChanges(changes, actor, ctx.now);
  const linkId = newId();
  const applied = pays ? voucher.amount : '0.00';
  const released = await one<string>(
    ctx,
    sql`select app.recon_link(${JSON.stringify({
      id: linkId,
      voucherId: voucher.id,
      orderId: order.orderId,
      refType: target.refType,
      refId: target.refId,
      method: target.method,
      applied,
      payments: changes.map((c) => ({ id: newId(), milestoneId: c.milestoneId, amount: c.amount })),
      milestones: changes.map((c) => ({ id: c.milestoneId, state: c.to })),
    })}::jsonb) as v`,
  );
  ctx.audit({
    aggregateType: 'tally_voucher',
    aggregateId: voucher.id,
    entityId: voucher.entityId,
    before: { state: voucher.state },
    after: {
      state: 'linked',
      matchedBy: target.method,
      orderId: order.orderId,
      refType: target.refType,
      refId: target.refId,
      applied,
    },
  });
  for (const c of changes) {
    ctx.audit({
      aggregateType: 'payment_milestone',
      aggregateId: c.milestoneId,
      entityId: voucher.entityId,
      before: { state: c.from },
      after: { state: c.to, paidAmount: c.paidAfter },
    });
  }
  const paid = await settleOrder(ctx, order.orderId, actor, voucher.id, {
    receipt: voucher.type === 'receipt',
    released: released === 'released',
  });
  return { linkId, applied, paid };
}

/**
 * Undoes a voucher's live link and everything it applied: a row naming the link, each payment
 * taken back from its milestone (through the milestone machine), then the order moved back as its
 * vouchers now say.
 */
async function undoLink(
  ctx: CommandContext,
  actor: Actor,
  voucher: VoucherFacts,
  reason: ReconciliationUndoReason,
): Promise<void> {
  const link = voucher.link;
  if (link === null) return;
  const order = await readOrder(ctx, link.orderId);
  const byId = new Map(order.milestones.map((m) => [m.id, m]));
  const changes = link.payments.map((p) => {
    const milestone = byId.get(p.milestoneId);
    if (milestone === undefined) {
      throw new DomainError('internal', `milestone ${p.milestoneId} of a payment is not visible`);
    }
    return { payment: p, change: takeBack(milestone, p.amount) };
  });
  checkChanges(
    changes.map((c) => c.change),
    actor,
    ctx.now,
  );
  await ctx.tx.execute(
    sql`select app.recon_undo(${JSON.stringify({
      linkId: link.id,
      undoId: newId(),
      reason,
      payments: changes.map((c) => ({ id: newId(), reverses: c.payment.id })),
      milestones: changes.map((c) => ({ id: c.change.milestoneId, state: c.change.to })),
    })}::jsonb)`,
  );
  ctx.audit({
    aggregateType: 'tally_voucher',
    aggregateId: voucher.id,
    entityId: voucher.entityId,
    before: { state: voucher.state, orderId: link.orderId, applied: link.applied },
    after: { state: reason === 'unlinked' ? 'unlinked' : voucher.state, undoReason: reason },
  });
  for (const { change } of changes) {
    ctx.audit({
      aggregateType: 'payment_milestone',
      aggregateId: change.milestoneId,
      entityId: voucher.entityId,
      before: { state: change.from },
      after: { state: change.to, paidAmount: change.paidAfter },
    });
  }
  await settleOrder(ctx, link.orderId, actor, voucher.id, null);
  // HR3: an undo that leaves owing again an order that owed nothing tells the incentive engine,
  // whether or not the order has a commission (`finance.order.unpaid`, emitted by the command);
  // its worker withdraws only what the order's payment had released.
  if (order.milestones.length > 0 && owedBy(order) === 0n) {
    const after = await readOrder(ctx, link.orderId);
    if (owedBy(after) > 0n) {
      noteOrderUnpaid(ctx, {
        orderId: after.orderId,
        entityId: after.entityId,
        voucherId: voucher.id,
      });
    }
  }
}

/** The audit keys the reconciliation commands record. */
const RECON_AUDIT_FIELDS = [
  'state',
  'dueOn',
  'matchedBy',
  'orderId',
  'refType',
  'refId',
  'applied',
  'paidAmount',
  'undoReason',
  'released',
  'matchRefused',
];

/**
 * A received voucher, matched or queued: a changed voucher's old link is undone first (the
 * machine's `alter`), then question 5 (a)'s unique match links it (`match`) or it waits in the
 * review queue (`queue`). A match the order refuses as it is applied (it moved meanwhile) waits
 * in the queue too.
 */
async function reconcileReceived(
  ctx: CommandContext,
  actor: Actor,
  voucher: VoucherFacts,
): Promise<{ linked: boolean; undone: boolean; paid: PaidInFull | null }> {
  const undone = voucher.link !== null;
  if (undone) {
    await undoLink(ctx, actor, voucher, 'altered');
  }
  const facts = { ...voucher, link: null };
  const candidates = Candidates.parse(
    await one<unknown>(
      ctx,
      sql`select app.recon_candidates(${voucher.entityId}::smallint, ${voucher.buyerOrderNo}::text,
                                       ${voucher.partyGstin}::text) as v`,
    ),
  ) as ReconcileCandidate[];
  const outcome = chooseMatch(
    { type: voucher.type, amount: voucher.amount, usable: voucher.usable },
    candidates,
  );
  if (outcome.matched) {
    transition(
      tallyVoucherMachine,
      { state: 'received', matchFound: true, inSnapshot: true },
      'match',
      { actor, now: ctx.now, params: {} },
    );
    const { candidate } = outcome;
    let refused: string | undefined;
    try {
      const { paid } = await ctx.savepoint(() =>
        applyLink(ctx, actor, facts, {
          orderId: candidate.orderId,
          refType: candidate.refType,
          refId: candidate.refId,
          method: candidate.method,
        }),
      );
      return { linked: true, undone, paid };
    } catch (error) {
      // The order moved meanwhile, or a definer refused the link: that voucher waits for Accounts
      // with the reason, and the company's other vouchers go on.
      const failure = translateDatabaseError(error, 'finance.recon.match', LINK_REFUSALS);
      if (
        !(failure instanceof DomainError) ||
        (failure.code !== 'conflict' && failure.code !== 'validation_failed')
      ) {
        throw failure;
      }
      const why = failure.details?.reason;
      refused = typeof why === 'string' ? why : failure.code;
    }
    return queue(ctx, actor, voucher, undone, refused);
  }
  return queue(ctx, actor, voucher, undone, undefined);
}

/** The database refusals of a link the platform names, as the person's link names them. */
const LINK_REFUSALS: Readonly<Record<string, string>> = {
  reconciliation_voucher_not_waiting: 'concurrent_change',
  reconciliation_voucher_unusable: 'reconciliation_voucher_unusable',
  reconciliation_order_not_open: 'reconciliation_order_not_open',
  reconciliation_amount_mismatch: 'reconciliation_over_balance',
  payment_milestones_amounts_check: 'reconciliation_over_balance',
};

/** A received voucher the platform could not link: it waits in the review queue. */
async function queue(
  ctx: CommandContext,
  actor: Actor,
  voucher: VoucherFacts,
  undone: boolean,
  refused: string | undefined,
): Promise<{ linked: boolean; undone: boolean; paid: PaidInFull | null }> {
  transition(
    tallyVoucherMachine,
    { state: 'received', matchFound: false, inSnapshot: true },
    'queue',
    { actor, now: ctx.now, params: {} },
  );
  await ctx.tx.execute(sql`select app.recon_voucher_state(${voucher.id}::uuid, 'unlinked')`);
  ctx.audit({
    aggregateType: 'tally_voucher',
    aggregateId: voucher.id,
    entityId: voucher.entityId,
    before: { state: 'received' },
    after:
      refused === undefined ? { state: 'unlinked' } : { state: 'unlinked', matchRefused: refused },
  });
  return { linked: false, undone, paid: null };
}

/** A voucher gone from Tally: its link undone, then `reverse`d and its tombstone marked. */
async function reverseTombstoned(
  ctx: CommandContext,
  actor: Actor,
  voucherId: string,
  entityId: number,
  voucher: VoucherFacts | null,
): Promise<void> {
  if (voucher?.link) await undoLink(ctx, actor, voucher, 'tombstoned');
  transition(
    tallyVoucherMachine,
    { state: 'tombstoned', matchFound: false, inSnapshot: false },
    'reverse',
    { actor, now: ctx.now, params: {} },
  );
  await ctx.tx.execute(sql`select app.recon_voucher_state(${voucherId}::uuid, 'reversed')`);
  ctx.audit({
    aggregateType: 'tally_voucher',
    aggregateId: voucherId,
    entityId,
    before: { state: 'tombstoned' },
    after: { state: 'reversed' },
  });
}

/**
 * `finance.recon.match` (docs/03-roadmap-appendix/phase5.md §7.1): the platform, when a Tally
 * batch or snapshot is delivered (`tally.batch.ingested`, `tally.vouchers.tombstoned`), takes up to
 * `RECONCILE_BATCH` of a company's waiting vouchers: each received one is matched or queued, each
 * gone from Tally has its effects undone and is reversed; a purchase gone from Tally had none and is
 * only reversed. `more` says vouchers still wait, and the worker calls again. A voucher already
 * handled is no longer waiting, so a delivery repeated changes nothing and leaves no audit row
 * (FIN-02: a voucher sent twice is applied once).
 */
export const reconcileVouchers = defineCommand({
  name: 'finance.recon.match',
  permission: 'finance.recon.match',
  minScope: 'entity',
  input: ReconcileVouchersInput,
  output: ReconcileVouchersOutcome,
  auditFields: RECON_AUDIT_FIELDS,
  auditWhen: 'changed',
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const actor: Actor = { kind: 'system', job: 'finance.recon.match' };
    const waiting = Waiting.parse(
      await one<unknown>(
        ctx,
        sql`select app.recon_waiting(${input.entityId}::smallint, ${RECONCILE_BATCH}::int) as v`,
      ),
    );
    const outcome = { linked: 0, queued: 0, undone: 0, reversed: 0 };
    for (const voucher of waiting.vouchers) {
      if (voucher.state === 'tombstoned') {
        if (voucher.link !== null) outcome.undone += 1;
        await reverseTombstoned(ctx, actor, voucher.id, voucher.entityId, voucher);
        outcome.reversed += 1;
        continue;
      }
      const done = await reconcileReceived(ctx, actor, voucher);
      if (done.paid !== null) {
        ctx.emit({
          type: 'finance.order.paid',
          entityId: done.paid.entityId,
          aggregateType: 'sales_order',
          aggregateId: done.paid.orderId,
          payload: { voucherId: done.paid.voucherId },
        });
      }
      if (done.undone) outcome.undone += 1;
      if (done.linked) outcome.linked += 1;
      else outcome.queued += 1;
    }
    for (const id of waiting.purchases) {
      await reverseTombstoned(ctx, actor, id, input.entityId, null);
      outcome.reversed += 1;
    }
    // HR3: the orders its undos left owing again.
    emitOrdersUnpaid(ctx);
    return {
      ...outcome,
      more:
        waiting.vouchers.length >= RECONCILE_BATCH || waiting.purchases.length >= RECONCILE_BATCH,
    };
  },
});

/** The voucher a person names, in the company they name; `reconciliation_voucher_missing` otherwise. */
async function personsVoucher(
  ctx: CommandContext,
  entityId: number,
  voucherId: string,
): Promise<VoucherFacts> {
  requireEntity(ctx, entityId);
  const voucher = await readVoucher(ctx, voucherId);
  if (voucher?.entityId !== entityId) {
    throw new DomainError('not_found', `voucher ${voucherId} is not visible`, {
      reason: 'reconciliation_voucher_missing',
    });
  }
  return voucher;
}

/** Who applies a person's link or unlink to the milestones and the order: the platform. */
const LINK_EFFECTS: Actor = { kind: 'system', job: 'finance.recon.link' };
const UNLINK_EFFECTS: Actor = { kind: 'system', job: 'finance.recon.unlink' };

/**
 * A voucher's live match as the caller reads it: the order's number, and who made it. A match made
 * by what Tally's record says of itself has nobody.
 */
async function matchMade(ctx: CommandContext, link: NonNullable<VoucherFacts['link']>) {
  const [row] = (await ctx.tx.execute(sql`
    select (select so.so_no from sales_orders so where so.id = ${link.orderId}::uuid) as "order",
           (select l.created_by from reconciliation_links l
             where l.id = ${link.id}::uuid)::text as by`)) as unknown as {
    order: string | null;
    by: string | null;
  }[];
  const automatic = link.method !== 'manual';
  const by = automatic ? null : (row?.by ?? null);
  return {
    order: row?.order ?? null,
    by: (await principalNames(ctx, [by])).get(by ?? '') ?? null,
    automatic,
  };
}

/**
 * A record that no longer waits is said to be matched, with its order and by whom, or gone from
 * Tally: what the person's page still offered is not there to be done.
 */
async function assertWaiting(ctx: CommandContext, voucher: VoucherFacts): Promise<void> {
  if (voucher.state === 'tombstoned' || voucher.state === 'reversed') {
    throw new DomainError('conflict', `voucher ${voucher.id} is gone from Tally`, {
      reason: 'reconciliation_record_gone',
      changed: { what: 'record_gone' } satisfies MoneyChangeDto,
    });
  }
  if (voucher.state === 'linked' && voucher.link !== null) {
    throw new DomainError('conflict', `voucher ${voucher.id} is matched already`, {
      reason: 'reconciliation_record_matched',
      changed: {
        what: 'record_matched',
        ...(await matchMade(ctx, voucher.link)),
      } satisfies MoneyChangeDto,
    });
  }
}

/** What became of the match a person was asked about: undone, by whom, or made to another order. */
async function matchNow(
  ctx: CommandContext,
  voucher: VoucherFacts,
  linkId: string,
): Promise<MoneyChangeDto> {
  if (voucher.link !== null) {
    return { what: 'match_moved', ...(await matchMade(ctx, voucher.link)) };
  }
  const [undone] = (await ctx.tx.execute(sql`
    select l.undo_reason as reason, l.created_by::text as by
      from reconciliation_links l where l.reverses_id = ${linkId}::uuid`)) as unknown as {
    reason: ReconciliationUndoReason;
    by: string;
  }[];
  const by = undone?.reason === 'unlinked' ? undone.by : null;
  return {
    what: 'match_undone',
    by: (await principalNames(ctx, [by])).get(by ?? '') ?? null,
    automatic: undone !== undefined && by === null,
  };
}

/** What a voucher's link looks like after a person linked or unlinked it. */
function linkDto(
  voucher: VoucherFacts,
  link: { linkId: string; target: LinkTarget; applied: Money } | null,
): VoucherLinkDto {
  return {
    voucherId: voucher.id,
    entityId: voucher.entityId,
    linkId: link?.linkId ?? null,
    orderId: link?.target.orderId ?? null,
    refType: link?.target.refType ?? null,
    refId: link?.target.refId ?? null,
    method: link?.target.method ?? null,
    applied: link?.applied ?? '0.00',
  };
}

/**
 * `finance.recon.link` (docs/03-roadmap-appendix/phase5.md §7.1): Accounts link a voucher waiting
 * in the review queue to an order, one of its proformas or its project. The order must be open,
 * and a receipt or credit note must be at or below what it still owes
 * (`reconciliation_over_balance`). Both are compared, under their locks, with what the person was
 * shown (`shown`): a record matched already, gone from Tally or changed there since, or an order
 * that owes another sum by now, is not linked. Audited; people only.
 */
export const linkVoucher = defineCommand({
  name: 'finance.recon.link',
  permission: 'finance.recon.write',
  minScope: 'entity',
  peopleOnly: true,
  input: LinkVoucherInput,
  output: VoucherLinkDto,
  auditFields: RECON_AUDIT_FIELDS,
  constraintReasons: {
    reconciliation_voucher_not_waiting: 'concurrent_change',
    reconciliation_voucher_unusable: 'reconciliation_voucher_unusable',
    reconciliation_order_not_open: 'reconciliation_order_not_open',
    payment_milestones_amounts_check: 'reconciliation_over_balance',
  },
  async handler(ctx, input) {
    const voucher = await personsVoucher(ctx, input.entityId, input.voucherId);
    ctx.heldToPage?.();
    await assertWaiting(ctx, voucher);
    // Under the voucher's lock: Tally may have changed the record since the person was shown it,
    // whether or not the platform has taken the change up yet.
    if (
      voucher.alterId !== input.shown.version ||
      toPaise(voucher.amount) !== toPaise(input.shown.amount)
    ) {
      throw new DomainError('conflict', `voucher ${voucher.id} is not as it was shown`, {
        reason: 'reconciliation_record_changed',
        changed: {
          what: 'record',
          amount: voucher.amount,
          sameSum: toPaise(voucher.amount) === toPaise(input.shown.amount),
        } satisfies MoneyChangeDto,
      });
    }
    const actor: Actor = { kind: 'principal', principal: ctx.principal };
    transition(
      tallyVoucherMachine,
      { state: voucher.state, matchFound: true, inSnapshot: true },
      'link',
      {
        actor,
        now: ctx.now,
        params: { target: { refType: input.refType, refId: input.refId } },
      },
    );
    if (!voucher.usable) {
      throw new DomainError('validation_failed', 'the voucher does not count in Tally', {
        reason: 'reconciliation_voucher_unusable',
      });
    }
    const orderId = await one<string>(
      ctx,
      sql`select app.recon_ref_order(${input.entityId}::smallint, ${input.refType}::text,
                                     ${input.refId}::uuid) as v`,
    );
    if (orderId === null) {
      throw new DomainError('not_found', `${input.refType} ${input.refId} is not visible`, {
        reason: 'order_missing',
      });
    }
    const target: LinkTarget = {
      orderId,
      refType: input.refType,
      refId: input.refId,
      method: 'manual',
    };
    // The person fires the voucher's link; what it applies to the milestones and the order are
    // the link's effects, which the machines leave to the platform.
    const { linkId, applied, paid } = await applyLink(
      ctx,
      LINK_EFFECTS,
      voucher,
      target,
      input.shown.owed,
    );
    if (paid !== null) {
      ctx.emit({
        type: 'finance.order.paid',
        entityId: paid.entityId,
        aggregateType: 'sales_order',
        aggregateId: paid.orderId,
        payload: { voucherId: paid.voucherId },
      });
    }
    return linkDto(voucher, { linkId, target, applied });
  },
});

/**
 * `finance.recon.unlink` (docs/03-roadmap-appendix/phase5.md §7.1): Accounts undo a voucher's link,
 * whoever made it; what it paid is taken back from the order's milestones, the order moves back as
 * its vouchers now say, and the voucher waits in the review queue. Only the link the person was
 * shown is undone: with another live by then, or none, the answer is
 * `reconciliation_link_changed` with what became of it, since the order they were asked about is
 * not the one that would change. Audited; people only.
 */
export const unlinkVoucher = defineCommand({
  name: 'finance.recon.unlink',
  permission: 'finance.recon.write',
  minScope: 'entity',
  peopleOnly: true,
  input: UnlinkVoucherInput,
  output: VoucherLinkDto,
  auditFields: RECON_AUDIT_FIELDS,
  constraintReasons: { reconciliation_voucher_not_waiting: 'concurrent_change' },
  async handler(ctx, input) {
    const voucher = await personsVoucher(ctx, input.entityId, input.voucherId);
    if (voucher.link?.id !== input.linkId) {
      throw new DomainError('conflict', `link ${input.linkId} is not voucher ${voucher.id}'s now`, {
        reason: 'reconciliation_link_changed',
        changed: await matchNow(ctx, voucher, input.linkId),
      });
    }
    const actor: Actor = { kind: 'principal', principal: ctx.principal };
    transition(
      tallyVoucherMachine,
      { state: voucher.state, matchFound: false, inSnapshot: true },
      'unlink',
      { actor, now: ctx.now, params: {} },
    );
    await undoLink(ctx, UNLINK_EFFECTS, voucher, 'unlinked');
    // HR3: the order, if the undo left it owing again.
    emitOrdersUnpaid(ctx);
    return linkDto(voucher, null);
  },
});
