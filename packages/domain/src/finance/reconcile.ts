import {
  DomainError,
  OPEN_MILESTONE_STATES,
  type Money,
  type ReconciliationMethod,
  type ReconciliationRefType,
} from '@shakti/contracts';
import { moneyFromPaise, toPaise } from '../money/paise';
import type {
  PaymentMilestoneEvent,
  PaymentMilestoneMachineState,
} from '../state-machines/machines/payment-milestone';
import type {
  SalesOrderEvent,
  SalesOrderMachineState,
} from '../state-machines/machines/sales-order';

/**
 * Reconciliation's deterministic core (docs/03-roadmap-appendix/phase5.md §7.1, questions 4 (a)
 * and 5 (a)): which order a Tally voucher belongs to, how a receipt or credit note is spread over
 * the order's milestones and taken back, and how the order moves once its vouchers change. Pure:
 * the commands load the facts through the TC3 definers and pass them in.
 */

/** The order states a voucher may be linked in: confirmed and not yet closed or cancelled. */
export const OPEN_ORDER_STATES: readonly SalesOrderMachineState[] = [
  'confirmed',
  'partially_dispatched',
  'dispatched',
  'invoiced',
];

/** The voucher types reconciled here; purchases and debit notes are never linked to an order. */
export type ReconciledVoucherType = 'sales' | 'receipt' | 'credit_note';

/** An order a voucher could belong to (`app.recon_candidates()`). */
export interface ReconcileCandidate {
  orderId: string;
  refType: ReconciliationRefType;
  refId: string;
  method: Extract<ReconciliationMethod, 'buyer_order_no' | 'gstin'>;
  state: string;
  /** Milestones are planned on the order. */
  planned: boolean;
  /** What the order still owes (`app.recon_order_balance()`). */
  owed: Money;
  /** The most a credit note may be on it (`app.order_note_room()`). */
  noteRoom: Money;
}

/** Why the platform leaves a voucher in the review queue. */
export type NoMatchReason =
  | 'no_candidate'
  | 'several_candidates'
  | 'order_not_open'
  | 'not_planned'
  | 'over_balance'
  | 'unusable';

export type MatchOutcome =
  { matched: true; candidate: ReconcileCandidate } | { matched: false; why: NoMatchReason };

/**
 * Whether a receipt or credit note of this amount fits what the order still owes. A receipt that is
 * more than an order owes fits all the same where the order is known to be its own (`named`): it
 * pays what is owed, which may be nothing, and the rest is owed back (`shareReceipt()`). So does a
 * credit note where goods came back and were credited, up to what is left of the order's total.
 */
export function fitsBalance(
  type: ReconciledVoucherType,
  amount: Money,
  order: { planned: boolean; owed: Money; noteRoom: Money },
  named: boolean,
): { fits: true } | { fits: false; why: 'not_planned' | 'over_balance' } {
  if (type === 'sales') return { fits: true };
  if (!order.planned) return { fits: false, why: 'not_planned' };
  if (toPaise(amount) <= toPaise(order.owed)) return { fits: true };
  const more = type === 'receipt' || toPaise(amount) <= toPaise(order.noteRoom);
  return named && more ? { fits: true } : { fits: false, why: 'over_balance' };
}

/**
 * What a receipt pays of its order and what it leaves over, which add up to it always. An order
 * cancelled before the receipt came takes nothing of it. A credit note brings no money (`shareNote()`).
 */
export function shareReceipt(
  voucher: { amount: Money },
  order: { state: string; owed: bigint },
): { applied: Money; over: Money } {
  const amount = toPaise(voucher.amount);
  const owed = order.state === 'cancelled' ? 0n : order.owed;
  if (amount <= owed) return { applied: voucher.amount, over: '0.00' };
  return { applied: moneyFromPaise(owed), over: moneyFromPaise(amount - owed) };
}

/**
 * What a credit note takes off what its order owes, and what of it the customer had paid already, which
 * is owed back. More than that pays for nothing: it was waived before. A cancelled order owes nothing,
 * and all it was paid is owed back without the note. A note larger than its order has room for
 * (`noteRoom`) is refused.
 */
export function shareNote(
  amount: Money,
  order: { state: string; owed: bigint; noteRoom: Money; paidKept: Money },
): { applied: Money; creditOver: Money } {
  const sum = toPaise(amount);
  if (sum > toPaise(order.noteRoom)) {
    throw new DomainError('conflict', 'the credit note is more than its order has room for', {
      reason: 'reconciliation_over_balance',
    });
  }
  if (order.state === 'cancelled') return { applied: '0.00', creditOver: '0.00' };
  const applied = sum < order.owed ? sum : order.owed;
  const paid = toPaise(order.paidKept);
  const rest = sum - applied;
  return {
    applied: moneyFromPaise(applied),
    creditOver: moneyFromPaise(rest < paid ? rest : paid),
  };
}

/** One payment as taking goods off its order leaves it. */
export interface LoweredMilestone {
  id: string;
  amount: Money;
  from: PaymentMilestoneMachineState;
  /** The machine's event, or null when it stays as it is, only smaller. */
  event: Extract<PaymentMilestoneEvent, 'pay' | 'cancel'> | null;
  to: PaymentMilestoneMachineState;
}

/**
 * Goods that came back and were never invoiced, taken off what their order still pays: from what no
 * invoice asks for, then from the rest, the last payment first. A payment none of which is left is
 * cancelled, or paid where the customer had paid some of it. What the customer had paid of the goods is
 * owed back (`over`).
 */
export function takeOff(
  milestones: readonly MilestoneFacts[],
  amount: Money,
  paidKept: Money,
): { rows: LoweredMilestone[]; over: Money } {
  let left = toPaise(amount);
  const rows: LoweredMilestone[] = [];
  const open = inPayingOrder(milestones, 'last').filter((m) => OPEN.includes(m.state));
  const asked = (m: MilestoneFacts) => (m.invoicedOn == null ? 0 : 1);
  for (const m of open.sort((a, b) => asked(a) - asked(b))) {
    const owed = toPaise(m.amount) - toPaise(m.paidAmount);
    if (left === 0n || owed <= 0n) continue;
    const take = left < owed ? left : owed;
    left -= take;
    const none = take === owed;
    const event = !none ? null : toPaise(m.paidAmount) === 0n ? 'cancel' : 'pay';
    rows.push({
      id: m.id,
      amount: event === 'cancel' ? m.amount : moneyFromPaise(toPaise(m.amount) - take),
      from: m.state,
      event,
      to: event === 'cancel' ? 'cancelled' : event === 'pay' ? 'paid' : m.state,
    });
  }
  const paid = toPaise(paidKept);
  return { rows, over: moneyFromPaise(left < paid ? left : paid) };
}

/** The states of an order that no receipt pays any more: one that names it is owed back whole. */
export const TAKES_NOTHING_MORE: readonly string[] = ['cancelled', 'closed'];

/** Whether a cancelled or closed order still has room for a credit note of this sum. */
export function takesLateNote(
  amount: Money,
  order: Pick<ReconcileCandidate, 'state' | 'noteRoom'>,
): boolean {
  return (
    TAKES_NOTHING_MORE.includes(order.state) &&
    toPaise(amount) > 0n &&
    toPaise(amount) <= toPaise(order.noteRoom)
  );
}

/** The one order a step's candidates name, or how many distinct orders they name. */
function oneOrder(candidates: readonly ReconcileCandidate[]): ReconcileCandidate | number {
  const orders = new Map<string, ReconcileCandidate>();
  for (const c of candidates) {
    // The order itself before its proforma, when both carry the number.
    const seen = orders.get(c.orderId);
    if (seen === undefined || (seen.refType !== 'sales_order' && c.refType === 'sales_order')) {
      orders.set(c.orderId, c);
    }
  }
  const [only] = orders.values();
  return orders.size === 1 && only !== undefined ? only : orders.size;
}

/**
 * Question 5 (a): a voucher links on its own only to a unique match. Its Buyer Order No. equal to
 * one order's number or one of its proformas' decides; when it names none, the party's GSTIN must
 * name exactly one open order of the company's customers. (The phone step waits for the connector
 * to send a party's phone, which Tally's voucher does not carry.) The order must still be open, and
 * a receipt or credit note must be at or below what it still owes. A receipt that names its order by
 * the number may be more, and may come after the order was cancelled, or paid and closed: what the
 * order has no use for is owed back (the owner's answer of 25-12-2026). A credit note that names an
 * order whose goods were credited, or a cancelled one that still has a sale, may come as late (point 3 of
 * docs/runs/phase7/fu-goods-and-money.md). Anything else waits for Accounts.
 */
export function chooseMatch(
  voucher: { type: ReconciledVoucherType; amount: Money; usable: boolean },
  candidates: readonly ReconcileCandidate[],
): MatchOutcome {
  if (!voucher.usable) return { matched: false, why: 'unusable' };
  const byNumber = candidates.filter((c) => c.method === 'buyer_order_no');
  const step = byNumber.length > 0 ? byNumber : candidates.filter((c) => c.method === 'gstin');
  const picked = oneOrder(step);
  if (typeof picked === 'number') {
    return { matched: false, why: picked === 0 ? 'no_candidate' : 'several_candidates' };
  }
  const named = picked.method === 'buyer_order_no';
  if (voucher.type === 'receipt' && named && TAKES_NOTHING_MORE.includes(picked.state)) {
    return { matched: true, candidate: picked };
  }
  if (voucher.type === 'credit_note' && named && takesLateNote(voucher.amount, picked)) {
    return { matched: true, candidate: picked };
  }
  if (!OPEN_ORDER_STATES.includes(picked.state as SalesOrderMachineState)) {
    return { matched: false, why: 'order_not_open' };
  }
  const fit = fitsBalance(voucher.type, voucher.amount, picked, named);
  return fit.fits ? { matched: true, candidate: picked } : { matched: false, why: fit.why };
}

/** A milestone as reconciling reads it (`app.recon_order()`). */
export interface MilestoneFacts {
  id: string;
  seq: number;
  amount: Money;
  paidAmount: Money;
  state: PaymentMilestoneMachineState;
  dueOn: string | null;
  /** The payment this one was parted from when an invoice took its share of it. */
  splitFrom?: string | null;
  /** The invoice this payment asks for (`invoiceShares()`), and its day in Tally. */
  invoiceLinkId?: string | null;
  invoicedOn?: string | null;
}

/**
 * The order money goes over an order's payments: by their place in the terms, and where invoices
 * parted one of them, the oldest invoice first and what no invoice has asked for yet last. A credit
 * note goes the other way, from the last place and the newest invoice, but it corrects what was
 * invoiced, so it too comes to what no invoice has asked for last.
 */
function inPayingOrder(
  milestones: readonly MilestoneFacts[],
  from: 'first' | 'last',
): MilestoneFacts[] {
  const seqOf = new Map(milestones.map((m) => [m.id, m.seq]));
  const place = (m: MilestoneFacts) => seqOf.get(m.splitFrom ?? '') ?? m.seq;
  const way = from === 'first' ? 1 : -1;
  return [...milestones].sort((a, b) => {
    const waits = (m: MilestoneFacts) => (m.invoicedOn == null ? 1 : 0);
    const invoiced = (m: MilestoneFacts) => m.invoicedOn ?? '';
    return (
      way * (place(a) - place(b)) ||
      waits(a) - waits(b) ||
      way * invoiced(a).localeCompare(invoiced(b)) ||
      way * (a.seq - b.seq)
    );
  });
}

/** What one payment row does to one milestone: how much, the event and the state it ends in. */
export interface MilestoneChange {
  milestoneId: string;
  amount: Money;
  from: PaymentMilestoneMachineState;
  /** The machine's event, or null when the state stays as it is. */
  event: PaymentMilestoneEvent | null;
  to: PaymentMilestoneMachineState;
  paidAfter: Money;
}

const OPEN: readonly string[] = OPEN_MILESTONE_STATES;

/** What an order still owes on its milestones: the open ones' remainders. */
export function owedOn(milestones: readonly MilestoneFacts[]): bigint {
  return milestones
    .filter((m) => OPEN.includes(m.state))
    .reduce((sum, m) => sum + toPaise(m.amount) - toPaise(m.paidAmount), 0n);
}

/**
 * A receipt pays the order's open milestones in order, each up to what it still owes; a credit note
 * reduces what is owed from the last. The whole amount is spread, or `reconciliation_over_balance`
 * when it is more than the open milestones still owe (question 5 (a)'s rule for a link by hand too).
 */
export function spreadPayment(
  milestones: readonly MilestoneFacts[],
  amount: Money,
  from: 'first' | 'last',
): MilestoneChange[] {
  if (milestones.length === 0) {
    throw new DomainError('conflict', 'the order has no payments planned', {
      reason: 'reconciliation_not_planned',
    });
  }
  const open = inPayingOrder(milestones, from).filter((m) => OPEN.includes(m.state));
  let left = toPaise(amount);
  const changes: MilestoneChange[] = [];
  for (const m of open) {
    if (left === 0n) break;
    const owed = toPaise(m.amount) - toPaise(m.paidAmount);
    if (owed <= 0n) continue;
    const take = left < owed ? left : owed;
    left -= take;
    const paidAfter = toPaise(m.paidAmount) + take;
    const full = paidAfter === toPaise(m.amount);
    changes.push({
      milestoneId: m.id,
      amount: moneyFromPaise(take),
      from: m.state,
      event: full ? 'pay' : 'pay_part',
      to: full ? 'paid' : 'part_paid',
      paidAfter: moneyFromPaise(paidAfter),
    });
  }
  if (left > 0n || changes.length === 0) {
    throw new DomainError('conflict', 'the amount is more than the order still owes', {
      reason: 'reconciliation_over_balance',
    });
  }
  return changes;
}

/**
 * Taking a payment back from its milestone: part paid while others still pay part of it, else due
 * again if it had fallen due or waiting if it had not. A milestone waived or cancelled since keeps
 * its state.
 */
export function takeBack(milestone: MilestoneFacts, amount: Money): MilestoneChange {
  const paidAfter = toPaise(milestone.paidAmount) - toPaise(amount);
  if (paidAfter < 0n) {
    throw new DomainError('internal', `milestone ${milestone.id} would be paid below nothing`);
  }
  const base = {
    milestoneId: milestone.id,
    amount,
    from: milestone.state,
    paidAfter: moneyFromPaise(paidAfter),
  };
  if (milestone.state === 'waived' || milestone.state === 'cancelled') {
    return { ...base, event: null, to: milestone.state };
  }
  if (paidAfter > 0n) {
    return milestone.state === 'paid'
      ? { ...base, event: 'unpay_part', to: 'part_paid' }
      : { ...base, event: null, to: 'part_paid' };
  }
  return milestone.dueOn === null
    ? { ...base, event: 'unpay_pending', to: 'pending' }
    : { ...base, event: 'unpay', to: 'due' };
}

/**
 * How an order moves once its vouchers changed (the sales-order machine's events, in order): a
 * closed order whose payment or sales voucher was undone opens again; an invoiced one whose last
 * sales voucher went back to dispatched; a dispatched one with a sales voucher is invoiced; an
 * invoiced one with nothing left to pay closes. One whose goods all came back, were credited and were
 * never invoiced (`goodsGone`) waits for no sale, and closes once nothing is owed.
 */
export function orderMoves(
  state: SalesOrderMachineState,
  facts: { salesLinked: boolean; owed: bigint; goodsGone?: boolean },
): { event: SalesOrderEvent; from: SalesOrderMachineState; to: SalesOrderMachineState }[] {
  const moves: {
    event: SalesOrderEvent;
    from: SalesOrderMachineState;
    to: SalesOrderMachineState;
  }[] = [];
  let at = state;
  const move = (event: SalesOrderEvent, to: SalesOrderMachineState) => {
    moves.push({ event, from: at, to });
    at = to;
  };
  const over = !facts.salesLinked && facts.goodsGone === true;
  if (at === 'closed' && (facts.owed !== 0n || (!facts.salesLinked && !over))) {
    move('reopen', 'invoiced');
  }
  if (at === 'invoiced' && !facts.salesLinked) move('uninvoice', 'dispatched');
  if (at === 'dispatched' && facts.salesLinked) move('invoice', 'invoiced');
  if (at === 'invoiced' && facts.owed === 0n) move('close', 'closed');
  if (at === 'dispatched' && over && facts.owed === 0n) move('close_returned', 'closed');
  return moves;
}
