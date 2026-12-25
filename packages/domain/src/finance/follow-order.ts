import type { MilestoneDueRule, MilestoneLoanGate, Money } from '@shakti/contracts';
import { divideHalfUp, moneyFromPaise, toPaise } from '../money/paise';
import type {
  PaymentMilestoneEvent,
  PaymentMilestoneMachineState,
} from '../state-machines/machines/payment-milestone';
import type { SalesOrderMachineState } from '../state-machines/machines/sales-order';
import { milestoneDueOn, milestoneLoanAnswer, type OrderLoan } from './plan-milestones';
import type { MilestoneFacts } from './reconcile';

/**
 * What an order's goods and invoices do to its payments (docs/runs/phase7/fu-goods-and-money.md,
 * the early check's §6): which part of a payment "so many days after the invoice" each invoice asks
 * for, and which payments' day has come. Pure: `followOrder()` reads the facts and writes the answer.
 */

/** A payment with its rule, as `app.recon_order()` answers it. */
export interface RuledMilestone extends MilestoneFacts {
  dueRule: MilestoneDueRule;
  dueDays: number | null;
  loanGate: MilestoneLoanGate;
  splitFrom: string | null;
  invoiceLinkId: string | null;
  invoicedOn: string | null;
}

/** A Tally sale matched to the order now. */
export interface MatchedSale {
  linkId: string;
  /** Its day in Tally. */
  date: string;
  amount: Money;
}

/** The moments the order has reached (`app.recon_order()`), each a day in India. */
export interface OrderFacts {
  state: SalesOrderMachineState;
  /** What the order is worth, less the goods that came back and were never invoiced. */
  grandTotal: Money;
  confirmedOn: string | null;
  /** The day its first dispatch still standing got its challan. */
  readyOn: string | null;
  installedOn: string | null;
  sales: readonly MatchedSale[];
}

/** A payment as following the order leaves it; a new one is parted from `splitFrom`. */
export interface FollowedMilestone extends RuledMilestone {
  isNew: boolean;
  /** The machine's events that brought it here, in order. */
  events: PaymentMilestoneEvent[];
}

const OPEN: readonly PaymentMilestoneMachineState[] = ['pending', 'due', 'part_paid'];
/** A payment money may still be asked for, or was paid; a waived or cancelled one is left alone. */
const LIVE: readonly PaymentMilestoneMachineState[] = [...OPEN, 'paid'];

const unpaid = (m: MilestoneFacts): bigint => toPaise(m.amount) - toPaise(m.paidAmount);
const total = (rows: readonly MilestoneFacts[], of: 'amount' | 'paidAmount'): bigint =>
  rows.reduce((sum, m) => sum + toPaise(m[of]), 0n);

/** The oldest sale first; two of one day by the match made first (their ids are in time's order). */
const oldestFirst = (a: MatchedSale, b: MatchedSale) =>
  a.date.localeCompare(b.date) || a.linkId.localeCompare(b.linkId);

/**
 * The invoices' part of one payment "so many days after the invoice": each invoice asks for its
 * share of the payment, which is the invoice's sum where the whole order is on credit and else the
 * same part of the payment as the invoice is of the order. Its share becomes a payment of its own,
 * parted from the first; the last of what is left takes the invoice itself. What was paid before any
 * invoice pays the oldest of them, so none asks for it again. An invoice whose match was undone
 * gives its payment back to wait for another. The sums of the payments never change in all.
 */
function shareOne(
  group: FollowedMilestone[],
  order: OrderFacts,
  newId: () => string,
): FollowedMilestone[] {
  const live = new Map(order.sales.map((s) => [s.linkId, s.date]));
  for (const m of group) {
    if (m.invoiceLinkId === null || !LIVE.includes(m.state)) continue;
    const date = live.get(m.invoiceLinkId);
    if (date !== undefined) {
      m.invoicedOn = date;
      continue;
    }
    m.invoiceLinkId = null;
    m.invoicedOn = null;
    if (m.dueOn !== null) {
      m.dueOn = null;
      m.events.push('uninvoice');
      if (m.state === 'due') m.state = 'pending';
    }
  }
  const base = group.find((m) => m.splitFrom === null);
  if (base === undefined) return group;
  // One cancelled on a live order was for goods that came back and were never invoiced.
  const whole = total(
    group.filter((m) => m.state !== 'cancelled'),
    'amount',
  );
  const ordered = toPaise(order.grandTotal);
  const ofInvoice = (linkId: string) => group.filter((m) => m.invoiceLinkId === linkId);
  const waits = (m: FollowedMilestone) => m.invoiceLinkId === null && LIVE.includes(m.state);
  let paidBefore = total(group.filter(waits), 'paidAmount');
  let invoiced = 0n;
  let shared = 0n;
  for (const sale of [...order.sales].sort(oldestFirst)) {
    invoiced += toPaise(sale.amount);
    const reached = invoiced < ordered ? invoiced : ordered;
    const upTo = ordered === 0n ? 0n : divideHalfUp(whole * reached, ordered);
    let left = upTo - shared - total(ofInvoice(sale.linkId), 'amount');
    shared = upTo;
    if (left <= 0n) continue;
    const covered = left < paidBefore ? left : paidBefore;
    paidBefore -= covered;
    left -= covered;
    const waiting = group.filter((m) => waits(m) && unpaid(m) > 0n).sort((x, y) => x.seq - y.seq);
    // A payment that waits for exactly this sum takes it whole, before another is parted.
    const same = waiting.find((m) => unpaid(m) === left);
    for (const m of same === undefined ? waiting : [same]) {
      if (left <= 0n) break;
      const rest = unpaid(m);
      if (left >= rest && toPaise(m.paidAmount) === 0n) {
        m.invoiceLinkId = sale.linkId;
        m.invoicedOn = sale.date;
        left -= rest;
        continue;
      }
      // Parted: what stays behind keeps what is paid of it, and is paid whole once nothing else is left.
      const part = left < rest ? left : rest;
      m.amount = moneyFromPaise(toPaise(m.amount) - part);
      if (part === rest) {
        m.state = 'paid';
        m.events.push('pay');
      }
      group.push({
        ...m,
        id: newId(),
        seq: 0,
        splitFrom: base.id,
        amount: moneyFromPaise(part),
        paidAmount: '0.00',
        state: 'pending',
        dueOn: null,
        invoiceLinkId: sale.linkId,
        invoicedOn: sale.date,
        isNew: true,
        events: ['plan'],
      });
      left -= part;
    }
  }
  return group;
}

/**
 * The payments whose day has come, each due from that day: a waiting one, and one paid in part
 * before its day, which stays part paid and gains its day. On confirmation, from the confirmation;
 * before dispatch, from the first challan; on installation, from the installation; after the
 * invoice, from its own invoice's day, or for what no invoice asked for, from the newest invoice's
 * once everything is sent and invoiced. A payment its customer's loan still holds back keeps waiting.
 */
function bringDue(m: FollowedMilestone, order: OrderFacts, loan: OrderLoan, today: string): void {
  if ((m.state !== 'pending' && m.state !== 'part_paid') || m.dueOn !== null) return;
  const allSent = order.state === 'invoiced' || order.state === 'closed';
  const newest = [...order.sales].sort(oldestFirst).at(-1)?.date ?? null;
  const dueOn = milestoneDueOn(
    m.dueRule,
    m.dueDays,
    {
      confirmedOn: order.confirmedOn,
      readyToDispatchOn: order.readyOn,
      installedOn: order.installedOn,
      invoicedOn: m.invoicedOn ?? (allSent ? newest : null),
    },
    today,
  );
  if (dueOn === null || dueOn > today) return;
  if (milestoneLoanAnswer(m.loanGate, loan) === 'pending') return;
  m.dueOn = dueOn;
  m.events.push('fall_due');
  if (m.state === 'pending') m.state = 'due';
}

/**
 * An order's payments as its goods, its invoices and the day leave them: only those that changed,
 * and the new ones with their place after the last. Asked again with its own answer it changes
 * nothing.
 */
export function followMilestones(
  milestones: readonly RuledMilestone[],
  order: OrderFacts,
  loan: OrderLoan,
  today: string,
  newId: () => string,
): FollowedMilestone[] {
  const rows = milestones.map((m): FollowedMilestone => ({ ...m, isNew: false, events: [] }));
  const followed = rows
    .filter((m) => m.dueRule !== 'days_after_invoice')
    .concat(
      rows
        .filter((m) => m.dueRule === 'days_after_invoice' && m.splitFrom === null)
        .flatMap((base) =>
          shareOne([base, ...rows.filter((m) => m.splitFrom === base.id)], order, newId),
        ),
    );
  let seq = Math.max(0, ...milestones.map((m) => m.seq));
  const before = new Map(milestones.map((m) => [m.id, m]));
  return followed.filter((m) => {
    if (m.isNew) m.seq = seq += 1;
    bringDue(m, order, loan, today);
    const was = before.get(m.id);
    return (
      was?.amount !== m.amount ||
      was.state !== m.state ||
      was.dueOn !== m.dueOn ||
      was.invoiceLinkId !== m.invoiceLinkId
    );
  });
}
