import {
  newId,
  type CreditNoteDueRowDto,
  type NeverInvoicedDto,
  type ReturnAnswer,
  type ReturnChangedDto,
} from '@shakti/contracts';
import { asMigrator, asPrincipal, closeDb, createTestPrincipal } from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { neverInvoicedGoods } from '../../src/commands/finance/goods-credited';
import { settleOrderMoney } from '../../src/commands/finance/give-back';
import { followOrder } from '../../src/commands/finance/order-follow';
import { settleCancelledOrder } from '../../src/commands/finance/order-followups';
import {
  linkVoucher,
  reconcileVouchers,
  unlinkVoucher,
} from '../../src/commands/finance/reconciliation';
import {
  createDispatch,
  deliverDispatch,
  pickDispatch,
} from '../../src/commands/inventory/dispatch';
import { fillBackorders } from '../../src/commands/inventory/reservations-jobs';
import {
  answerReturn,
  createReturn,
  disposeReturn,
  receiveReturn,
} from '../../src/commands/inventory/returns';
import { cancelSalesOrder } from '../../src/commands/sales/cancel-order';
import {
  countCreditNotesDue,
  listCreditNotesDue,
  readOrderGoodsCredited,
} from '../../src/queries/finance/goods-credited';
import { readOrderMoney } from '../../src/queries/finance/give-back';
import { readReconVoucher, searchReconOrders } from '../../src/queries/finance/reconciliation';
import { readOrderPayments } from '../../src/queries/finance/order-payments';
import { readLineAvailability } from '../../src/queries/inventory/availability';
import { returnReceived } from '../fixtures/seen';
import { heldCommand, meets } from '../held-command';
import {
  arrive,
  confirmed,
  dealer,
  E,
  fromTally,
  HALVES,
  leave,
  match,
  onCredit,
  orderLife,
  planOf,
  press,
  ready,
  record,
  stateOf,
  tally,
  workers,
  type LifeOrder,
  type OrderLife,
} from '../order-life';
import { shownMatch } from '../shown-match';
import {
  dispatchLinesOf,
  freshItem,
  gain,
  photo,
  type ReturnsWorld,
} from '../stock/returns-fixture';

// Goods that came back, sent again or credited (docs/runs/phase7/fu-goods-and-money.md, point 3; the
// owner's decision of 25-12-2026). Credited goods end that part of the order: it waits for nothing,
// holds nothing and can close, before and after the invoice; the sums hold to the paisa at every step.

let w: OrderLife;
beforeAll(async () => {
  w = await orderLife();
  // Where goods that come back stand until they are looked at.
  await asMigrator(
    (m) => m`insert into bins (id, warehouse_id, code, kind, created_by)
             values (${newId()}, ${w.s.hub}, 'Q1', 'quarantine', ${w.exec.id})`,
  );
});
afterAll(closeDb);

/** An item of its own with so many pieces on the hub's shelf, at a cost, for the orders that follow. */
async function pieces(qty: number, cost = '6000'): Promise<string> {
  const world = { ...w, E } as unknown as ReturnsWorld;
  w.item = await freshItem(world);
  if (qty > 0) await gain(world, w.s.binA, w.item, String(qty), cost);
  return w.item;
}

interface Back {
  returnId: string;
  lineId: string;
  orderState: ReturnChangedDto['orderState'];
}

async function draftReturn(dispatchId: string, qty: number): Promise<string> {
  const [line] = await dispatchLinesOf(dispatchId);
  const made = await press<ReturnChangedDto>(w.manager, createReturn, {
    entityId: E,
    kind: 'customer',
    dispatchId,
    reason: 'The customer sent it back',
    lines: [{ sourceLineId: line?.id, qty: String(qty) }],
  });
  return made.returnId;
}

/** So many pieces of a dispatch come back and are answered. */
async function comesBack(dispatchId: string, qty: number, answer: ReturnAnswer): Promise<Back> {
  const returnId = await draftReturn(dispatchId, qty);
  const input = await returnReceived(w.manager, E, returnId, answer);
  const { orderState } = await press<ReturnChangedDto>(w.manager, receiveReturn, input);
  return { returnId, lineId: input.answers[0]?.lineId ?? '', orderState };
}

const answerIs = (back: Back, answer: ReturnAnswer) =>
  press<ReturnChangedDto>(w.manager, answerReturn, {
    entityId: E,
    returnId: back.returnId,
    lineId: back.lineId,
    answer,
    seen: { answer: answer === 'again' ? 'credited' : 'again' },
  });

const onTheShelf = (back: Back, qty: number) =>
  press(w.manager, disposeReturn, {
    entityId: E,
    returnId: back.returnId,
    lineId: back.lineId,
    decision: 'storage',
    qty: String(qty),
    binId: w.s.binA,
  });

const fill = (itemId = w.item) => press(workers(), fillBackorders, { entityId: E, itemId });
const follow = (order: LifeOrder) =>
  press(workers(), followOrder, { entityId: E, orderId: order.id });

async function sent(order: LifeOrder, qty?: number): Promise<string> {
  const dispatchId = await ready(w, order, qty);
  await leave(w, dispatchId);
  await arrive(w, dispatchId);
  await follow(order);
  return dispatchId;
}

/** What is needed of the order's one item, waits, ended and is held for it now. */
async function goodsOf(order: LifeOrder): Promise<string> {
  const [row] = await asMigrator(
    (m) => m<{ needed: number; waits: number; ended: number; held: number }[]>`
      select n.qty_needed::float as needed, n.qty_backordered::float as waits,
             n.qty_ended::float as ended,
             (select coalesce(sum(r.qty), 0)::float from reservations r
               where r.sales_order_id = n.sales_order_id and r.state = 'active') as held
        from reservation_needs n where n.sales_order_id = ${order.id}`,
  );
  return `needs ${String(row?.needed)}, waits ${String(row?.waits)}, ended ${String(row?.ended)}, held ${String(row?.held)}`;
}

const owedBack = async (order: LifeOrder) =>
  (await asPrincipal(w.accounts, (ctx) => readOrderMoney(ctx, { entityId: E, orderId: order.id })))
    .owed;

/** The credit notes to write for the order, with a page small enough to turn. */
async function notesDue(order: LifeOrder): Promise<CreditNoteDueRowDto[]> {
  const found: CreditNoteDueRowDto[] = [];
  for (let cursor: string | undefined; ;) {
    const page = await asPrincipal(w.accounts, (ctx) =>
      listCreditNotesDue(ctx, {
        entityId: E,
        limit: 2,
        ...(cursor === undefined ? {} : { cursor }),
      }),
    );
    found.push(...page.items.filter((i) => i.orderId === order.id));
    if (page.nextCursor === null) return found;
    cursor = page.nextCursor;
  }
}

async function never(order: LifeOrder): Promise<NeverInvoicedDto> {
  const [due] = await notesDue(order);
  return press<NeverInvoicedDto>(w.accounts, neverInvoicedGoods, {
    entityId: E,
    creditedId: due?.creditedId,
    note: 'Came back the same day, before the invoice',
    seen: { amount: due?.amount },
  });
}

/** The material the job stands at: what left, less what came back. */
async function materialOf(order: LifeOrder): Promise<string> {
  const [row] = await asMigrator(
    (m) => m<{ sum: string }[]>`
      select coalesce(sum(amount), 0)::numeric(14, 2)::text as sum from job_cost_entries
       where so_id = ${order.id} and type = 'material'`,
  );
  return row?.sum ?? '';
}

const linkOf = async (voucherId: string) => {
  const [live] = await asMigrator(
    (m) => m<{ id: string; order: string; applied: string; over: string }[]>`
      select l.id, l.sales_order_id as "order", l.applied::text as applied, l.credit_over::text as over
        from reconciliation_links l where l.id = app.recon_live_link(${voucherId}::uuid)`,
  );
  return live;
};

describe('credited goods end that part of the order', () => {
  it('before the invoice: nothing waits, nothing is held, the next customer gets the piece, and the order closes', async () => {
    const item = await pieces(2);
    const order = await confirmed(w, '40000.00', { steps: onCredit(30) });
    const next = await confirmed(w, '20000.00', { qty: 1, steps: onCredit(30) });
    expect(await goodsOf(next)).toBe('needs 1, waits 1, ended 0, held 0');
    const dispatchId = await sent(order);
    expect(await materialOf(order)).toBe('12000.00');

    const back = await comesBack(dispatchId, 1, 'credited');
    expect(back.orderState).toBe('dispatched');
    expect(await goodsOf(order)).toBe('needs 2, waits 0, ended 1, held 0');
    expect(await materialOf(order)).toBe('6000.00');
    // Its page says so: one is with the customer, one came back and was credited.
    const stands = await asPrincipal(w.manager, (ctx) =>
      readLineAvailability(ctx, { entityId: E, kind: 'order', id: order.id }),
    );
    expect(stands.lines).toMatchObject([
      { status: 'covered', reserved: '0.000', dispatched: '1.000', ended: '1.000' },
    ]);

    await onTheShelf(back, 1);
    await fill(item);
    expect(await goodsOf(order)).toBe('needs 2, waits 0, ended 1, held 0');
    expect(await goodsOf(next)).toBe('needs 1, waits 0, ended 0, held 1');

    // Accounts are told of the credit note; the goods were never invoiced, so none is to come.
    expect(await notesDue(order)).toMatchObject([{ amount: '20000.00', invoiced: false }]);
    expect(await never(order)).toEqual({
      orderId: order.id,
      takenOff: '20000.00',
      owedBack: '0.00',
    });
    expect(await notesDue(order)).toEqual([]);
    expect(await planOf(order)).toEqual(['On credit: pending 0.00/20000.00 -']);
    expect((await tally(w, 'sales', '20000.00', order)).state).toBe('linked');
    expect(await stateOf(order)).toBe('invoiced');
    expect((await tally(w, 'receipt', '20000.00', order)).state).toBe('linked');
    expect(await stateOf(order)).toBe('closed');
  });

  it('after the invoice: the order keeps its state, takes the credit note and closes with the rest paid', async () => {
    await pieces(2);
    const order = await confirmed(w, '40000.00', { steps: onCredit(30) });
    const dispatchId = await sent(order);
    await tally(w, 'sales', '40000.00', order);
    expect(await stateOf(order)).toBe('invoiced');
    const back = await comesBack(dispatchId, 1, 'credited');
    expect(back.orderState).toBeNull();
    expect(await stateOf(order)).toBe('invoiced');
    expect(await notesDue(order)).toMatchObject([{ amount: '20000.00', invoiced: true }]);

    expect((await tally(w, 'credit_note', '20000.00', order)).state).toBe('linked');
    expect(await notesDue(order)).toEqual([]);
    expect(await planOf(order)).toEqual([expect.stringContaining('part_paid 20000.00/40000.00')]);
    expect(await stateOf(order)).toBe('invoiced');
    await tally(w, 'receipt', '20000.00', order);
    expect(await stateOf(order)).toBe('closed');
    expect(await owedBack(order)).toBe('0.00');
  });

  it('a dealer with two invoices and one pump back owes the rest to the paisa, and the order closes', async () => {
    await pieces(4);
    const order = await confirmed(w, '154615.00', { qty: 4, steps: onCredit(30) });
    const first = await sent(order, 2);
    expect((await tally(w, 'sales', '77307.00', order)).state).toBe('linked');
    await comesBack(first, 1, 'credited');
    expect((await tally(w, 'credit_note', '38653.83', order)).state).toBe('linked');
    expect(await notesDue(order)).toEqual([]);
    await sent(order);
    expect(await goodsOf(order)).toBe('needs 4, waits 0, ended 1, held 0');
    expect((await tally(w, 'sales', '77307.00', order)).state).toBe('linked');
    // The rupee between the order's total and Tally's two invoices stays with the order.
    const owes = await asPrincipal(w.accounts, (ctx) =>
      readOrderPayments(ctx, { entityId: E, orderId: order.id }),
    );
    const owed = owes.milestones.reduce(
      (sum, m) => sum + Math.round(Number(m.amount) * 100) - Math.round(Number(m.paidAmount) * 100),
      0,
    );
    expect(owed).toBe(11_596_117);
    expect((await tally(w, 'receipt', '115961.17', order)).state).toBe('linked');
    expect(await stateOf(order)).toBe('closed');
    expect(await owedBack(order)).toBe('0.00');
  });

  it('after it closed and was paid whole: the credit note is taken late, and what was paid is to give back', async () => {
    await pieces(2);
    const order = await confirmed(w, '40000.00', { steps: onCredit(30) });
    const dispatchId = await sent(order);
    await tally(w, 'sales', '40000.00', order);
    await tally(w, 'receipt', '40000.00', order);
    expect(await stateOf(order)).toBe('closed');
    // A closed order whose goods stand with the customer takes no credit note.
    const early = await tally(w, 'credit_note', '20000.00', order);
    expect(early.state).toBe('unlinked');

    await comesBack(dispatchId, 1, 'credited');
    expect(await stateOf(order)).toBe('closed');
    // Accounts match it by hand: the search and the nearest orders offer a closed one it is due for.
    const near = await asPrincipal(w.accounts, (ctx) =>
      readReconVoucher(ctx, { entityId: E, voucherId: early.id }),
    );
    expect(near.near.map((o) => o.orderId)).toContain(order.id);
    const found = (creditNote: boolean) =>
      asPrincipal(w.accounts, (ctx) =>
        searchReconOrders(ctx, { entityId: E, q: order.soNo, creditNote }),
      );
    expect((await found(false)).items).toEqual([]);
    expect((await found(true)).items).toMatchObject([{ orderId: order.id, owed: '0.00' }]);
    await press(w.accounts, linkVoucher, {
      entityId: E,
      voucherId: early.id,
      refType: 'sales_order',
      refId: order.id,
      shown: await shownMatch(early.id, order.id),
    });
    expect(await linkOf(early.id)).toMatchObject({ applied: '0.00', over: '20000.00' });
    expect(await stateOf(order)).toBe('closed');
    expect(await owedBack(order)).toBe('20000.00');
    expect(await notesDue(order)).toEqual([]);
    // The money of the match is not settled yet, so the match can be undone, and nothing is owed back.
    const live = await linkOf(early.id);
    await press(w.accounts, unlinkVoucher, { entityId: E, voucherId: early.id, linkId: live?.id });
    expect(await owedBack(order)).toBe('0.00');
    expect(await notesDue(order)).toHaveLength(1);
  });

  it('a credit note larger than what is owed takes that off, and the rest was paid', async () => {
    await pieces(2);
    const order = await confirmed(w, '40000.00', { steps: onCredit(30) });
    const dispatchId = await sent(order);
    await tally(w, 'sales', '40000.00', order);
    await tally(w, 'receipt', '30000.00', order);
    await comesBack(dispatchId, 1, 'credited');
    const [tooMuch] = await fromTally(w, [
      { type: 'credit_note', amount: '40000.01', buyerOrderNo: order.soNo },
    ]);
    await match();
    expect((await record(tooMuch ?? '')).state).toBe('unlinked');
    const note = await tally(w, 'credit_note', '20000.00', order);
    expect(await linkOf(note.id)).toMatchObject({ applied: '10000.00', over: '10000.00' });
    expect(await owedBack(order)).toBe('10000.00');
    expect(await stateOf(order)).toBe('closed');
    // Settled: the match cannot be undone under it.
    await press(w.accounts, settleOrderMoney, {
      entityId: E,
      orderId: order.id,
      amount: '10000.00',
      note: 'Sent back to his bank account',
      seen: { owed: '10000.00' },
    });
    const live = await linkOf(note.id);
    await expect(
      press(w.accounts, unlinkVoucher, { entityId: E, voucherId: note.id, linkId: live?.id }),
    ).rejects.toMatchObject({ details: { reason: 'reconciliation_money_settled' } });
  });

  it('every piece before any invoice: the order is complete without them, and closes once they are said never invoiced', async () => {
    await pieces(3);
    const order = await confirmed(w, '40000.00', { qty: 3, steps: HALVES });
    await tally(w, 'receipt', '40000.00', order);
    const dispatchId = await sent(order);
    // A third of 40,000.00 thrice: the last return takes the paisa.
    for (const [i, amount] of ['13333.33', '13333.34', '13333.33'].entries()) {
      const back = await comesBack(dispatchId, 1, 'credited');
      expect(back.orderState).toBe('dispatched');
      expect((await notesDue(order)).map((d) => d.amount)[i]).toBe(amount);
    }
    expect(await goodsOf(order)).toBe('needs 3, waits 0, ended 3, held 0');
    expect(await materialOf(order)).toBe('0.00');
    for (const state of ['dispatched', 'dispatched', 'closed']) {
      await never(order);
      expect(await stateOf(order)).toBe(state);
    }
    expect(await owedBack(order)).toBe('40000.00');
    // Followed again, it stays: no sale is to come.
    await follow(order);
    expect(await stateOf(order)).toBe('closed');
    const page = await asPrincipal(w.accounts, (ctx) =>
      readOrderGoodsCredited(ctx, { entityId: E, orderId: order.id }),
    );
    expect(page).toMatchObject({ due: [], canAnswer: true });
    expect(page.neverInvoiced).toHaveLength(3);
  });

  it('what of never invoiced goods was paid is owed back, and the rest is taken off what no invoice asks for', async () => {
    await pieces(4);
    const order = await confirmed(w, '80000.00', { qty: 4, steps: onCredit(30) });
    const first = await sent(order, 2);
    await tally(w, 'sales', '40000.00', order);
    await tally(w, 'receipt', '70000.00', order);
    await comesBack(first, 1, 'credited');
    expect(await never(order)).toEqual({
      orderId: order.id,
      takenOff: '10000.00',
      owedBack: '10000.00',
    });
    expect(await owedBack(order)).toBe('10000.00');
    await sent(order);
    await tally(w, 'sales', '20000.00', order);
    // Three pieces of 20,000.00 stand, invoiced and paid: 70,000.00 came, 10,000.00 goes back.
    expect(await stateOf(order)).toBe('closed');
  });

  it('a dealer’s room for credit no longer counts goods that were never invoiced', async () => {
    await pieces(2);
    const accountId = await dealer(w, 'Dealer who sent one back', { limit: '900000.00', days: 30 });
    const order = await confirmed(w, '40000.00', { steps: onCredit(30), accountId });
    const dispatchId = await sent(order);
    // Asked for one dealer and for the whole list, which say the same.
    const unpaid = async () => {
      const [row] = (await asPrincipal(w.exec, ({ tx }) =>
        tx.execute(sql`
          select (select confirmed_unpaid::text from app.dealer_credit_position(${E}::smallint, ${accountId}::uuid, null)) as one,
                 (select confirmed_unpaid::text from app.dealer_credit_positions(${`{${String(E)}}`}::int[], ${`{${accountId}}`}::uuid[])) as listed`),
      )) as unknown as { one: string; listed: string }[];
      return [row?.one, row?.listed];
    };
    expect(await unpaid()).toEqual(['40000.00', '40000.00']);
    await comesBack(dispatchId, 1, 'credited');
    await never(order);
    expect(await unpaid()).toEqual(['20000.00', '20000.00']);
  });
});

describe('goods sent again', () => {
  it('after the invoice: the order is partly delivered, and invoiced again as they arrive', async () => {
    const item = await pieces(2);
    const order = await confirmed(w, '40000.00', { steps: onCredit(30) });
    const dispatchId = await sent(order);
    await tally(w, 'sales', '40000.00', order);
    await tally(w, 'receipt', '40000.00', order);
    expect(await stateOf(order)).toBe('closed');
    const back = await comesBack(dispatchId, 1, 'again');
    expect(back.orderState).toBe('partially_dispatched');
    expect(await goodsOf(order)).toBe('needs 2, waits 1, ended 0, held 0');
    expect(await notesDue(order)).toEqual([]);
    await onTheShelf(back, 1);
    await fill(item);
    expect(await goodsOf(order)).toBe('needs 2, waits 0, ended 0, held 1');
    await sent(order);
    expect(await stateOf(order)).toBe('closed');
    expect(await materialOf(order)).toBe('12000.00');
  });

  it('all of it back, its sale matched, the order cancelled: the credit note is due, taken, and counted once', async () => {
    await pieces(2);
    const order = await confirmed(w, '40000.00', { steps: onCredit(30) });
    const dispatchId = await sent(order);
    await tally(w, 'sales', '40000.00', order);
    await tally(w, 'receipt', '15000.00', order);
    const back = await comesBack(dispatchId, 2, 'again');
    expect(back.orderState).toBe('confirmed');
    await press(w.gm, cancelSalesOrder, {
      entityId: E,
      orderId: order.id,
      reason: 'Not needed',
      seen: { state: 'confirmed' },
    });
    await press(workers(), settleCancelledOrder, { entityId: E, orderId: order.id });
    expect(await notesDue(order)).toMatchObject([
      { creditedId: null, amount: '40000.00', invoiced: true },
    ]);
    expect(await owedBack(order)).toBe('15000.00');
    const note = await tally(w, 'credit_note', '40000.00', order);
    expect(await linkOf(note.id)).toMatchObject({ applied: '0.00', over: '0.00' });
    expect(await notesDue(order)).toEqual([]);
    expect(await owedBack(order)).toBe('15000.00');
    // A second one has no sale left to correct.
    expect((await tally(w, 'credit_note', '1.00', order)).state).toBe('unlinked');
  });
});

describe('the answer put right', () => {
  it('sent again, then credited after all: its hold is freed, and back again until something rests on it', async () => {
    const item = await pieces(2);
    const order = await confirmed(w, '40000.00', { steps: onCredit(30) });
    const dispatchId = await sent(order);
    const back = await comesBack(dispatchId, 2, 'again');
    await onTheShelf(back, 2);
    await fill(item);
    expect(await goodsOf(order)).toBe('needs 2, waits 0, ended 0, held 2');

    expect((await answerIs(back, 'credited')).orderState).toBe('dispatched');
    expect(await goodsOf(order)).toBe('needs 2, waits 0, ended 2, held 0');
    expect(await notesDue(order)).toMatchObject([{ amount: '40000.00' }]);
    expect((await answerIs(back, 'again')).orderState).toBe('confirmed');
    expect(await notesDue(order)).toEqual([]);
    // The pieces stand on their shelf already, and are held for it again.
    await fill(item);
    expect(await goodsOf(order)).toBe('needs 2, waits 0, ended 0, held 2');

    await answerIs(back, 'credited');
    await never(order);
    await expect(answerIs(back, 'again')).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'return_answer_noted' },
    });
  });

  it('is refused once a dispatch has picked the goods, and says what a colleague answered', async () => {
    await pieces(2);
    const order = await confirmed(w, '40000.00', { steps: onCredit(30) });
    const back = await comesBack(await sent(order), 1, 'again');
    await onTheShelf(back, 1);
    await fill();
    await ready(w, order);
    await expect(answerIs(back, 'credited')).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'return_answer_dispatched' },
    });
    await expect(answerIs(back, 'again')).rejects.toMatchObject({
      details: { reason: 'changed_since_read' },
    });
  });

  it('a hold larger than what is credited is parted', async () => {
    await pieces(5);
    const order = await confirmed(w, '100000.00', { qty: 5, steps: onCredit(30) });
    const dispatchId = await sent(order, 2);
    expect(await goodsOf(order)).toBe('needs 5, waits 0, ended 0, held 3');
    const back = await comesBack(dispatchId, 2, 'again');
    expect(await goodsOf(order)).toBe('needs 5, waits 2, ended 0, held 3');
    await onTheShelf(back, 1);
    await fill();
    expect(await goodsOf(order)).toBe('needs 5, waits 1, ended 0, held 4');
    await answerIs(back, 'credited');
    expect(await goodsOf(order)).toBe('needs 5, waits 0, ended 2, held 3');
    expect(await notesDue(order)).toMatchObject([{ amount: '40000.00' }]);
  });
});

describe('two at once', () => {
  it('a return and a new dispatch: both take the order, whichever is first', async () => {
    let waited = 0;
    for (const answer of ['credited', 'again', 'credited', 'again'] as const) {
      await pieces(3);
      const order = await confirmed(w, '60000.00', { qty: 3, steps: onCredit(30) });
      const returnId = await draftReturn(await sent(order, 2), 1);
      const input = await returnReceived(w.manager, E, returnId, answer);
      const met = await meets(await heldCommand(w.manager, receiveReturn, input), () =>
        press<{ dispatchId: string }>(w.manager, createDispatch, {
          entityId: E,
          kind: 'delivery',
          salesOrderId: order.id,
          hubId: w.s.hub,
        }),
      );
      waited += met.waited ? 1 : 0;
      // The dispatch holds what is left: the one piece never sent, never the one that came back.
      expect(met.refused).toBeUndefined();
      const lines = await dispatchLinesOf(met.other?.dispatchId ?? '');
      expect(lines.map((l) => Number(l.qty))).toEqual([1]);
      expect(await goodsOf(order)).toBe(
        answer === 'credited'
          ? 'needs 3, waits 0, ended 1, held 1'
          : 'needs 3, waits 1, ended 0, held 1',
      );
    }
    expect(waited).toBe(4);
  });

  it('the last delivery and a return of the first: the order is complete only without what is sent again', async () => {
    let waited = 0;
    for (const answer of ['credited', 'again'] as const) {
      await pieces(3);
      const order = await confirmed(w, '60000.00', { qty: 3, steps: onCredit(30) });
      const first = await sent(order, 2);
      const second = await ready(w, order);
      await leave(w, second);
      const returnId = await draftReturn(first, 1);
      const input = await returnReceived(w.manager, E, returnId, answer);
      const arrival = {
        entityId: E,
        dispatchId: second,
        arrivalPhotoFileId: await photo(w.manager, E),
      };
      const met = await meets(await heldCommand(w.manager, deliverDispatch, arrival), () =>
        press(w.manager, receiveReturn, input),
      );
      waited += met.waited ? 1 : 0;
      expect(met.refused).toBeUndefined();
      expect(await stateOf(order)).toBe(
        answer === 'credited' ? 'dispatched' : 'partially_dispatched',
      );
    }
    expect(waited).toBe(2);
  });

  it('the answer put right and the goods picked: one of the two is refused, whichever is second', async () => {
    let waited = 0;
    for (const first of ['answer', 'pick', 'answer', 'pick'] as const) {
      await pieces(2);
      const order = await confirmed(w, '40000.00', { steps: onCredit(30) });
      const back = await comesBack(await sent(order), 1, 'again');
      await onTheShelf(back, 1);
      await fill();
      const { dispatchId } = await press<{ dispatchId: string }>(w.manager, createDispatch, {
        entityId: E,
        kind: 'delivery',
        salesOrderId: order.id,
        hubId: w.s.hub,
      });
      const [line] = await dispatchLinesOf(dispatchId);
      const answer = {
        entityId: E,
        returnId: back.returnId,
        lineId: back.lineId,
        answer: 'credited',
        seen: { answer: 'again' },
      };
      const pick = { entityId: E, dispatchId, lineId: line?.id, qty: '1.000' };
      const met =
        first === 'answer'
          ? await meets(await heldCommand(w.manager, answerReturn, answer), () =>
              press(w.manager, pickDispatch, pick),
            )
          : await meets(await heldCommand(w.manager, pickDispatch, pick), () =>
              press(w.manager, answerReturn, answer),
            );
      waited += met.waited ? 1 : 0;
      expect(met.refused).toBeTypeOf('string');
      expect(await goodsOf(order)).toBe(
        first === 'answer'
          ? 'needs 2, waits 0, ended 1, held 0'
          : 'needs 2, waits 0, ended 0, held 0',
      );
    }
    expect(waited).toBe(4);
  });

  it('two people say that the goods were never invoiced: once, and the second is told', async () => {
    const other = await createTestPrincipal('accounts', [E]);
    await pieces(2);
    const order = await confirmed(w, '40000.00', { steps: onCredit(30) });
    await comesBack(await sent(order), 1, 'credited');
    const [due] = await notesDue(order);
    const said = {
      entityId: E,
      creditedId: due?.creditedId,
      note: 'Never invoiced',
      seen: { amount: due?.amount },
    };
    const met = await meets(await heldCommand(w.accounts, neverInvoicedGoods, said), () =>
      press(other, neverInvoicedGoods, said),
    );
    expect(met).toMatchObject({ waited: true, refused: 'credited_goods_answered' });
    expect(await planOf(order)).toEqual(['On credit: pending 0.00/20000.00 -']);
  });

  it('the credit note and the word that none is to come: the goods are counted once', async () => {
    let waited = 0;
    for (const first of ['word', 'note', 'word', 'note'] as const) {
      await pieces(2);
      const order = await confirmed(w, '40000.00', { steps: onCredit(30) });
      await comesBack(await sent(order), 1, 'credited');
      const [due] = await notesDue(order);
      const said = {
        entityId: E,
        creditedId: due?.creditedId,
        note: 'Never invoiced',
        seen: { amount: due?.amount },
      };
      // More than what is left of the order once the word is said.
      const [guid = ''] = await fromTally(w, [
        { type: 'credit_note', amount: '30000.00', buyerOrderNo: order.soNo },
      ]);
      const met =
        first === 'word'
          ? await meets(await heldCommand(w.accounts, neverInvoicedGoods, said), match)
          : await meets(await heldCommand(workers(), reconcileVouchers, { entityId: E }), () =>
              press(w.accounts, neverInvoicedGoods, said),
            );
      waited += met.waited ? 1 : 0;
      expect((await record(guid)).state).toBe(first === 'word' ? 'unlinked' : 'linked');
      expect(met.refused).toBe(first === 'word' ? undefined : 'credited_goods_answered');
      expect(await planOf(order)).toEqual([
        first === 'word'
          ? 'On credit: pending 0.00/20000.00 -'
          : 'On credit: part_paid 30000.00/40000.00 -',
      ]);
    }
    expect(waited).toBe(4);
  });
});

describe('who may', () => {
  it('a return is answered by who receives it, never invoiced is said by Accounts, and no agent does either', async () => {
    await pieces(2);
    const order = await confirmed(w, '40000.00', { steps: onCredit(30) });
    const back = await comesBack(await sent(order), 1, 'credited');
    const [due] = await notesDue(order);
    const said = {
      entityId: E,
      creditedId: due?.creditedId ?? newId(),
      note: 'Never invoiced',
      seen: { amount: due?.amount },
    };
    for (const who of [w.manager, w.lc, w.gm]) {
      await expect(press(who, neverInvoicedGoods, said)).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
    const answer = {
      entityId: E,
      returnId: back.returnId,
      lineId: back.lineId,
      answer: 'again',
      seen: { answer: 'credited' },
    };
    for (const who of [w.accounts, w.lc]) {
      await expect(press(who, answerReturn, answer)).rejects.toMatchObject({ code: 'forbidden' });
    }
    // Nor Accounts of another company.
    const elsewhere = await createTestPrincipal('accounts', [1]);
    await expect(press(elsewhere, neverInvoicedGoods, said)).rejects.toMatchObject({
      code: 'forbidden',
    });
    // The Lead Converter whose order it is reads what waits, and may not answer it.
    const read = await asPrincipal(w.lc, (ctx) =>
      readOrderGoodsCredited(ctx, { entityId: E, orderId: order.id }),
    );
    expect(read).toMatchObject({ canAnswer: false });
    await expect(
      asPrincipal(w.manager, (ctx) => countCreditNotesDue(ctx, E)),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('Accounts’ count is the list’s', async () => {
    const count = await asPrincipal(w.accounts, (ctx) => countCreditNotesDue(ctx, E));
    const list: CreditNoteDueRowDto[] = [];
    for (let cursor: string | undefined; ;) {
      const page = await asPrincipal(w.accounts, (ctx) =>
        listCreditNotesDue(ctx, { entityId: E, ...(cursor === undefined ? {} : { cursor }) }),
      );
      list.push(...page.items);
      if (page.nextCursor === null) break;
      cursor = page.nextCursor;
    }
    expect(count.notes).toBe(list.length);
    expect(count.notes).toBeGreaterThan(0);
    expect(Number(count.amount)).toBeCloseTo(
      list.reduce((sum, d) => sum + Number(d.amount), 0),
      2,
    );
  });
});
