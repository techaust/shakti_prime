import {
  DomainError,
  LinkRestInput,
  LinkVoucherInput,
  newId,
  RECONCILE_BATCH,
  RestAsRead,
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
import { assertAsRead } from '../../command/as-read';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { translateDatabaseError } from '../../command/run-command';
import {
  chooseMatch,
  shareNote,
  shareReceipt,
  takesLateNote,
  TAKES_NOTHING_MORE,
  OPEN_ORDER_STATES,
  spreadPayment,
  takeBack,
  type MilestoneChange,
  type ReconcileCandidate,
} from '../../finance/reconcile';
import { moneyFromPaise, toPaise } from '../../money/paise';
// HR3
import { emitOrderPaid, type PaidInFull } from '../../finance/order-paid';
import { emitOrdersUnpaid, noteOrderUnpaid } from '../../finance/order-unpaid';
import { transition, type Actor } from '../../state-machines/define-machine';
import { paymentMilestoneMachine } from '../../state-machines/machines/payment-milestone';
import { tallyVoucherMachine } from '../../state-machines/machines/tally-voucher';
import { principalNames } from '../../queries/finance/expense-approval';
import { requireEntity } from '../crm/opportunity-shared';
import { owedBy, readFollowedOrder, settleOrder, type FollowedOrder } from './order-follow';

// TC3 reconciliation (docs/03-roadmap-appendix/phase5.md §5, §7.1, questions 4 (a) and 5 (a)). The
// platform links each Tally sale, receipt and credit note to its order on a unique match, as
// `system:workers` with the platform-only `finance.recon.match`; Accounts link and unlink by hand
// from the review queue with `finance.recon.write`. Every read and write goes through the TC3
// definers, which check the caller and the company again and hold what the link pays to the
// order's milestones. Tally is never written to.

const MoneyText = z.string().regex(/^-?\d{1,12}\.\d{2}$/);

const Payments = z.array(z.object({ id: z.string(), milestoneId: z.string(), amount: MoneyText }));

const LinkFacts = z.object({
  id: z.string(),
  orderId: z.string(),
  refType: ReconciliationRefTypeSchema,
  refId: z.string(),
  method: ReconciliationMethodSchema,
  applied: MoneyText,
  /** What it left over, and what other orders took of that. */
  over: MoneyText,
  rests: z.array(
    z.object({ id: z.string(), orderId: z.string(), applied: MoneyText, payments: Payments }),
  ),
  payments: Payments,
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

const Candidates = z.array(
  z.object({
    orderId: z.string(),
    refType: ReconciliationRefTypeSchema,
    refId: z.string(),
    method: z.enum(['buyer_order_no', 'gstin']),
    state: z.string(),
    planned: z.boolean(),
    owed: MoneyText,
    noteRoom: MoneyText,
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

/** What a match or its undoing did to each payment, into the audit trail. */
function auditChanges(
  ctx: CommandContext,
  entityId: number,
  changes: readonly MilestoneChange[],
): void {
  for (const c of changes) {
    ctx.audit({
      aggregateType: 'payment_milestone',
      aggregateId: c.milestoneId,
      entityId,
      before: { state: c.from },
      after: { state: c.to, paidAmount: c.paidAfter },
    });
  }
}

interface LinkTarget {
  orderId: string;
  refType: ReconciliationRefType;
  refId: string;
  method: ReconciliationMethod;
}

/** What a record pays of its order, and what of it is owed back: of a receipt, of a credit note. */
function shareOf(
  voucher: VoucherFacts,
  order: FollowedOrder,
): { applied: Money; over: Money; creditOver: Money } {
  const facts = { ...order, owed: owedBy(order) };
  switch (voucher.type) {
    case 'sales':
      return { applied: '0.00', over: '0.00', creditOver: '0.00' };
    case 'receipt':
      return { ...shareReceipt(voucher, facts), creditOver: '0.00' };
    case 'credit_note':
      return { ...shareNote(voucher.amount, facts), over: '0.00' };
  }
}

/**
 * Links a voucher to its order and applies it: a receipt pays the order's open milestones in order,
 * a credit note from the last (each through the milestone machine), a sale pays nothing; then the
 * order moves as its vouchers now say. A receipt that is more than the order owes pays what is owed
 * and the rest is owed back; one that names an order cancelled, closed or paid whole is owed back whole.
 * A credit note for goods that came back takes off what is owed, and what was paid of them is owed back. `actor` is the
 * platform, which the machines give these effects to. Answers the link's id and what it paid.
 */
async function applyLink(
  ctx: CommandContext,
  actor: Actor,
  voucher: VoucherFacts,
  target: LinkTarget,
  /** What a person was told the order still owes; the platform's own match was told nothing. */
  shownOwed?: Money,
): Promise<{ linkId: string; applied: Money; over: Money; paid: PaidInFull | null }> {
  const order = await readFollowedOrder(ctx, target.orderId);
  if (order.entityId !== voucher.entityId) {
    throw new DomainError('not_found', `order ${target.orderId} is not visible`, {
      reason: 'order_missing',
    });
  }
  // It names an order that takes no more money: all of it is owed back.
  const late =
    TAKES_NOTHING_MORE.includes(order.state) &&
    ((voucher.type === 'receipt' && target.method === 'buyer_order_no') ||
      // A credit note for goods that came back, or for a cancelled order's sale.
      (voucher.type === 'credit_note' && takesLateNote(voucher.amount, order)));
  if (!OPEN_ORDER_STATES.includes(order.state) && !late) {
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
  const { applied, over, creditOver } = shareOf(voucher, order);
  // A receipt found by its customer's GSTIN alone may be for something else, so none of it is left over.
  if (target.method === 'gstin' && (over !== '0.00' || creditOver !== '0.00')) {
    throw new DomainError('conflict', 'the amount is more than the order still owes', {
      reason: 'reconciliation_over_balance',
    });
  }
  // A person who picks an order that owes nothing has most likely picked the wrong one.
  if (target.method === 'manual' && voucher.type === 'receipt' && applied === '0.00') {
    throw new DomainError('conflict', `order ${target.orderId} owes nothing`, {
      reason: 'reconciliation_over_balance',
    });
  }
  const changes =
    voucher.type === 'sales' || applied === '0.00'
      ? []
      : spreadPayment(order.milestones, applied, voucher.type === 'receipt' ? 'first' : 'last');
  checkChanges(changes, actor, ctx.now);
  const linkId = newId();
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
      over,
      creditOver,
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
      leftOver: over === '0.00' ? creditOver : over,
    },
  });
  auditChanges(ctx, voucher.entityId, changes);
  const paid = await settleOrder(ctx, order.orderId, actor, voucher.id, {
    // One that paid nothing leaves the order as it was: nobody is told again that it is paid.
    receipt: voucher.type === 'receipt' && applied !== '0.00',
    released: released === 'released',
  });
  return { linkId, applied, over: over === '0.00' ? creditOver : over, paid };
}

/** One match to undo: the voucher's own, or what another order took of what it left over. */
type MatchToUndo = Pick<z.infer<typeof LinkFacts>, 'id' | 'orderId' | 'applied' | 'payments'>;

/**
 * Undoes one match and everything it applied: a row naming it, each payment taken back from its
 * milestone (through the milestone machine), then the order moved back as its vouchers now say.
 */
async function undoMatch(
  ctx: CommandContext,
  actor: Actor,
  voucher: VoucherFacts,
  link: MatchToUndo,
  reason: ReconciliationUndoReason,
  /** The voucher's state once it is undone. */
  after: string,
): Promise<void> {
  const order = await readFollowedOrder(ctx, link.orderId);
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
    after: { state: after, undoReason: reason },
  });
  auditChanges(
    ctx,
    voucher.entityId,
    changes.map((c) => c.change),
  );
  await settleOrder(ctx, link.orderId, actor, voucher.id, null);
  // HR3: an undo that leaves owing again an order that owed nothing tells the incentive engine,
  // whether or not the order has a commission (`finance.order.unpaid`, emitted by the command);
  // its worker withdraws only what the order's payment had released.
  if (order.milestones.length > 0 && owedBy(order) === 0n) {
    const now = await readFollowedOrder(ctx, link.orderId);
    if (owedBy(now) > 0n) {
      noteOrderUnpaid(ctx, {
        orderId: now.orderId,
        entityId: now.entityId,
        voucherId: voucher.id,
      });
    }
  }
}

/** Locks several orders in the one order of their ids, so two presses never wait for each other. */
async function lockOrders(ctx: CommandContext, orderIds: readonly string[]): Promise<void> {
  for (const id of [...new Set(orderIds)].sort()) await readFollowedOrder(ctx, id);
}

/**
 * Undoes a voucher's live match, whatever it left over with it: first what other orders took of
 * that, then the match itself, so nothing of the voucher stays anywhere.
 */
async function undoLink(
  ctx: CommandContext,
  actor: Actor,
  voucher: VoucherFacts,
  reason: ReconciliationUndoReason,
): Promise<void> {
  const { link } = voucher;
  if (link === null) return;
  await lockOrders(ctx, [link.orderId, ...link.rests.map((r) => r.orderId)]);
  for (const rest of link.rests) await undoMatch(ctx, actor, voucher, rest, reason, voucher.state);
  await undoMatch(
    ctx,
    actor,
    voucher,
    link,
    reason,
    reason === 'unlinked' ? 'unlinked' : voucher.state,
  );
}

/** The audit keys the reconciliation commands record. */
const RECON_AUDIT_FIELDS = [
  'state',
  'dueOn',
  'milestoneAmount',
  'matchedBy',
  'orderId',
  'refType',
  'refId',
  'applied',
  'leftOver',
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
      // Its own statements, so that one the database refuses is the savepoint's failure alone.
      const { paid } = await ctx.savepoint((tx) =>
        applyLink({ ...ctx, tx }, actor, facts, {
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
      emitOrderPaid(ctx, done.paid);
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
  link: { linkId: string; target: LinkTarget; applied: Money; over: Money } | null,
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
    over: link?.over ?? '0.00',
  };
}

/**
 * `finance.recon.link` (docs/03-roadmap-appendix/phase5.md §7.1): Accounts link a voucher waiting
 * in the review queue to an order, one of its proformas or its project. The order must be open, and a
 * credit note at or below what it still owes (`reconciliation_over_balance`), or what is left of its
 * total where goods came back and were credited; of a receipt that is
 * more, the order takes what it owes and the rest is owed back. Both are compared, under their locks, with what the person was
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
    const { linkId, applied, over, paid } = await applyLink(
      ctx,
      LINK_EFFECTS,
      voucher,
      target,
      input.shown.owed,
    );
    emitOrderPaid(ctx, paid);
    return linkDto(voucher, { linkId, target, applied, over });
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
  constraintReasons: {
    reconciliation_voucher_not_waiting: 'concurrent_change',
    reconciliation_money_settled: 'reconciliation_money_settled',
  },
  async handler(ctx, input) {
    const voucher = await personsVoucher(ctx, input.entityId, input.voucherId);
    const rest = voucher.link?.rests.find((r) => r.id === input.linkId);
    if (rest !== undefined && voucher.link !== null) {
      // Only what another order took of what was left over: the record's own match stands, and what
      // was taken is owed back again.
      await lockOrders(ctx, [voucher.link.orderId, rest.orderId]);
      await undoMatch(ctx, UNLINK_EFFECTS, voucher, rest, 'unlinked', voucher.state);
      emitOrdersUnpaid(ctx);
      return linkDto(voucher, null);
    }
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

/**
 * `finance.recon.link_rest` (the owner's answer of 25-12-2026): what the match of a receipt left over
 * pays another open order of the same customer, up to what that order owes, by Accounts' own hand; it
 * is never moved by itself. It is a match of its own that names the first (`part_of_id`), so the
 * receipt's sum stands in as many places as it went to and never twice, and undoing the first undoes
 * it too. What was left over and what the order owes are held to what the person was shown. People
 * only; `finance.payment.write` too, since the money that waited to be given back is no longer owed.
 */
export const linkRest = defineCommand({
  name: 'finance.recon.link_rest',
  permission: 'finance.recon.write',
  minScope: 'entity',
  alsoRequires: [{ permission: 'finance.payment.write', minScope: 'entity' }],
  peopleOnly: true,
  input: LinkRestInput,
  output: VoucherLinkDto,
  auditFields: RECON_AUDIT_FIELDS,
  constraintReasons: {
    reconciliation_voucher_not_waiting: 'concurrent_change',
    reconciliation_order_not_open: 'reconciliation_order_not_open',
    reconciliation_other_customer: 'reconciliation_other_customer',
    payment_milestones_amounts_check: 'reconciliation_over_balance',
  },
  async handler(ctx, input) {
    const voucher = await personsVoucher(ctx, input.entityId, input.voucherId);
    const { link } = voucher;
    if (link?.id !== input.linkId) {
      throw new DomainError('conflict', `link ${input.linkId} is not voucher ${voucher.id}'s now`, {
        reason: 'reconciliation_link_changed',
        changed: await matchNow(ctx, voucher, input.linkId),
      });
    }
    await lockOrders(ctx, [link.orderId, input.orderId]);
    const order = await readFollowedOrder(ctx, input.orderId);
    if (order.entityId !== input.entityId) {
      throw new DomainError('not_found', `order ${input.orderId} is not visible`, {
        reason: 'order_missing',
      });
    }
    const owedBack = toPaise(
      (await one<string>(
        ctx,
        sql`select app.order_money_owed(${link.orderId}::uuid)::numeric(14, 2)::text as v`,
      )) ?? '0.00',
    );
    const untaken = link.rests.reduce((sum, r) => sum - toPaise(r.applied), toPaise(link.over));
    const least = untaken < owedBack ? untaken : owedBack;
    const left = least < 0n ? 0n : least;
    await assertAsRead(ctx, {
      seen: input.seen,
      now: { left: moneyFromPaise(left), owed: moneyFromPaise(owedBy(order)) },
      dto: RestAsRead,
      // A match of Tally's or a colleague's settlement moved them, and neither names one person here.
      by: {},
    });
    if (!OPEN_ORDER_STATES.includes(order.state)) {
      throw new DomainError('conflict', `order ${input.orderId} is not open`, {
        reason: 'reconciliation_order_not_open',
      });
    }
    const applied = moneyFromPaise(left < owedBy(order) ? left : owedBy(order));
    const changes = spreadPayment(order.milestones, applied, 'first');
    checkChanges(changes, LINK_EFFECTS, ctx.now);
    const linkId = newId();
    const target: LinkTarget = {
      orderId: order.orderId,
      refType: 'sales_order',
      refId: order.orderId,
      method: 'manual',
    };
    const released = await one<string>(
      ctx,
      sql`select app.recon_link(${JSON.stringify({
        id: linkId,
        voucherId: voucher.id,
        ...target,
        applied,
        partOfId: link.id,
        payments: changes.map((c) => ({
          id: newId(),
          milestoneId: c.milestoneId,
          amount: c.amount,
        })),
        milestones: changes.map((c) => ({ id: c.milestoneId, state: c.to })),
      })}::jsonb) as v`,
    );
    ctx.audit({
      aggregateType: 'tally_voucher',
      aggregateId: voucher.id,
      entityId: voucher.entityId,
      before: { orderId: link.orderId },
      after: { matchedBy: 'manual', orderId: order.orderId, applied },
    });
    auditChanges(ctx, voucher.entityId, changes);
    emitOrderPaid(
      ctx,
      await settleOrder(ctx, order.orderId, LINK_EFFECTS, voucher.id, {
        receipt: true,
        released: released === 'released',
      }),
    );
    return linkDto(voucher, { linkId, target, applied, over: '0.00' });
  },
});
