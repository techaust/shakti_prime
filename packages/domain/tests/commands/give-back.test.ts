import {
  newId,
  type HomeWaitingRowDto,
  type MoneyToGiveBackRowDto,
  type OrderMoneyLeftDto,
  type VoucherLinkDto,
} from '@shakti/contracts';
import { asMigrator, asPrincipal, closeDb, createTestPrincipal } from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AnyCommand } from '../../src/command/define-command';
import { settleOrderMoney, unsettleOrderMoney } from '../../src/commands/finance/give-back';
import { settleCancelledOrder } from '../../src/commands/finance/order-followups';
import {
  linkRest,
  linkVoucher,
  reconcileVouchers,
  unlinkVoucher,
} from '../../src/commands/finance/reconciliation';
import { cancelSalesOrder } from '../../src/commands/sales/cancel-order';
import {
  countMoneyToGiveBack,
  listMoneyToGiveBack,
  readOrderMoney,
  readReceiptRest,
} from '../../src/queries/finance/give-back';
import { homeMoneyToGiveBack, homeMoneyWork } from '../../src/queries/home/accounts';
import { listLinkedVouchers } from '../../src/queries/finance/reconciliation';
import { readTallyWorkCounts } from '../../src/queries/finance/tally-work';
import { heldCommand, meets } from '../held-command';
import {
  arrive,
  confirmed,
  leave,
  customer,
  E,
  fromTally,
  HALVES,
  match,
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

// Money to give back (docs/runs/phase7/fu-goods-and-money.md, point 4 and the owner's answer to
// question 4): what was paid on an order that was then cancelled, a receipt that came after it and
// what a receipt brought beyond what its order owed stand before Accounts until they are settled, and
// at every step the places a receipt went to add up to the receipt.

let w: OrderLife;
beforeAll(async () => {
  w = await orderLife();
});
afterAll(closeDb);

/** The line of the order among those with money to give back, with a page small enough to turn. */
async function line(order: LifeOrder): Promise<MoneyToGiveBackRowDto | undefined> {
  for (let cursor: string | undefined; ;) {
    const page = await asPrincipal(w.accounts, (ctx) =>
      listMoneyToGiveBack(ctx, {
        entityId: E,
        limit: 3,
        ...(cursor === undefined ? {} : { cursor }),
      }),
    );
    const found = page.items.find((i) => i.orderId === order.id);
    if (found !== undefined || page.nextCursor === null) return found;
    cursor = page.nextCursor;
  }
}

async function cancel(order: LifeOrder): Promise<void> {
  await press(w.gm, cancelSalesOrder, {
    entityId: E,
    orderId: order.id,
    reason: 'Not needed',
    seen: { state: 'confirmed' },
  });
  await press(workers(), settleCancelledOrder, { entityId: E, orderId: order.id });
}

const settle = (order: LifeOrder, amount: string, owed: string, by = w.accounts) =>
  press<OrderMoneyLeftDto>(by, settleOrderMoney, {
    entityId: E,
    orderId: order.id,
    amount,
    note: 'Sent back to his bank account',
    seen: { owed },
  });

/** The receipt's own match, and what of the order's row it still leaves over. */
async function matchOf(voucherId: string): Promise<string> {
  const [live] = await asMigrator(
    (m) => m<{ id: string }[]>`select app.recon_live_link(${voucherId}::uuid) as id`,
  );
  return live?.id ?? '';
}

const unlink = async (voucherId: string) =>
  press<VoucherLinkDto>(w.accounts, unlinkVoucher, {
    entityId: E,
    voucherId,
    linkId: await matchOf(voucherId),
  });

/**
 * Where a receipt's money stands, by this test's own sums over the ledgers: what its matches paid of
 * orders, and what is left over of it. The two are the receipt, always, while it is matched.
 */
async function placesOf(voucherId: string) {
  const [row] = await asMigrator(
    (m) => m<{ amount: string; paid: string; left: string }[]>`
      with live as (
        select l.* from reconciliation_links l
         where l.tally_voucher_id = ${voucherId} and l.reverses_id is null
           and not exists (select 1 from reconciliation_links u where u.reverses_id = l.id))
      select v.amount::text as amount,
             (select coalesce(sum(p.amount), 0)::numeric(14, 2)::text from payments p
               where p.tally_voucher_id = v.id) as paid,
             (coalesce((select sum(l.over) from live l), 0)
              - coalesce((select sum(l.applied) from live l where l.part_of_id is not null), 0)
             )::numeric(14, 2)::text as left
        from tally_vouchers v where v.id = ${voucherId}`,
  );
  if (row === undefined) throw new Error('no such receipt');
  return row;
}

async function addsUp(voucherId: string): Promise<void> {
  const { amount, paid, left } = await placesOf(voucherId);
  expect((Number(paid) + Number(left)).toFixed(2)).toBe(amount);
}

const refusal = (press: Promise<unknown>) =>
  press.then(
    () => undefined,
    (e: unknown) => (e as { details?: { reason?: string } }).details?.reason ?? String(e),
  );

describe('paid, then cancelled', () => {
  it('stands before Accounts with who paid, how much and since when, until it is settled', async () => {
    const who = await customer(w, 'Changed his mind');
    const o = await confirmed(w, '77307.66', { steps: HALVES, accountId: who });
    await tally(w, 'receipt', '30000.00', o);
    expect(await line(o)).toBeUndefined();
    await cancel(o);
    const waits = await line(o);
    expect(waits).toMatchObject({
      soNo: o.soNo,
      orderState: 'cancelled',
      accountId: who,
      customerName: `Changed his mind ${w.tag}`,
      owed: '30000.00',
      rests: [],
    });
    const [cancelled] = await asMigrator(
      (m) => m<{ at: Date }[]>`
        select state_changed_at as at from sales_orders where id = ${o.id}`,
    );
    expect(waits?.since).toBe(cancelled?.at.toISOString());
    // A part, then the rest.
    expect(await settle(o, '10000.00', '30000.00')).toEqual({ orderId: o.id, owed: '20000.00' });
    expect((await line(o))?.owed).toBe('20000.00');
    const count = () => asPrincipal(w.accounts, (ctx) => countMoneyToGiveBack(ctx, E));
    const before = await count();
    expect(await settle(o, '20000.00', '20000.00')).toEqual({ orderId: o.id, owed: '0.00' });
    const after = await count();
    expect(before.orders - after.orders).toBe(1);
    expect((Number(before.owed) - Number(after.owed)).toFixed(2)).toBe('20000.00');
    expect(await line(o)).toBeUndefined();
    const money = await asPrincipal(w.accounts, (ctx) =>
      readOrderMoney(ctx, { entityId: E, orderId: o.id }),
    );
    expect(money).toMatchObject({ owed: '0.00', canSettle: true });
    expect(money.settlements.map((s) => [s.amount, s.note, s.takenBack])).toEqual([
      ['20000.00', 'Sent back to his bank account', null],
      ['10000.00', 'Sent back to his bank account', null],
    ]);
    // One recorded by mistake is taken back, once, and the money stands there again.
    const [last] = money.settlements;
    const back = {
      entityId: E,
      settlementId: last?.id,
      note: 'The bank sent it back',
    };
    expect(await press(w.accounts, unsettleOrderMoney, back)).toEqual({
      orderId: o.id,
      owed: '20000.00',
    });
    expect((await line(o))?.owed).toBe('20000.00');
    expect(await refusal(press(w.accounts, unsettleOrderMoney, back))).toBe(
      'order_money_taken_back',
    );
  });

  it('is settled by who sees to payments, in that company, and never for more than is owed back', async () => {
    const o = await confirmed(w, '20000.00', { steps: HALVES });
    await tally(w, 'receipt', '10000.00', o);
    await cancel(o);
    const press1 = settle(o, '5000.00', '10000.00', w.manager);
    await expect(press1).rejects.toMatchObject({ code: 'forbidden' });
    await expect(settle(o, '5000.00', '10000.00', w.gm)).rejects.toMatchObject({
      code: 'forbidden',
    });
    const other = await createTestPrincipal('accounts', [1]);
    await expect(settle(o, '5000.00', '10000.00', other)).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(
      press(other, settleOrderMoney, {
        entityId: 1,
        orderId: o.id,
        amount: '1.00',
        note: 'Not theirs',
        seen: { owed: '1.00' },
      }),
    ).rejects.toMatchObject({ code: 'not_found' });
    expect(await refusal(settle(o, '10000.01', '10000.00'))).toBe('order_money_over_owed');
    // Held to what the page showed.
    expect(await refusal(settle(o, '5000.00', '9000.00'))).toBe('changed_since_read');
    await expect(
      asPrincipal(w.manager, (ctx) => listMoneyToGiveBack(ctx, { entityId: E })),
    ).rejects.toMatchObject({ code: 'forbidden' });
    // The definers called straight answer nobody else, and the ledger is only added to.
    const straight = asPrincipal(w.gm, ({ tx }) =>
      tx.execute(sql`select app.order_money_settle(${o.id}::uuid, ${newId()}::uuid, 1, 'x y z')`),
    );
    await expect(straight).rejects.toThrow();
    await expect(
      asPrincipal(w.accounts, ({ tx }) =>
        tx.execute(sql`delete from order_money_settlements where sales_order_id = ${o.id}`),
      ),
    ).rejects.toThrow();
  });
});

describe('the line on Accounts’ Home', () => {
  it('holds the orders of To give back and no other, with their sum', async () => {
    const o = await confirmed(w, '5000.00', { steps: HALVES });
    await tally(w, 'receipt', '1200.50', o);
    await cancel(o);
    const home = async () => {
      const rows: HomeWaitingRowDto[] = [];
      let count = 0;
      for (let cursor: string | undefined; ;) {
        const page = await asPrincipal(w.accounts, (ctx) =>
          homeMoneyToGiveBack(ctx, { limit: 2, ...(cursor === undefined ? {} : { cursor }) }),
        );
        rows.push(...page.rows);
        count = page.count;
        if (page.next === null) return { rows, count };
        cursor = page.next;
      }
    };
    const items: MoneyToGiveBackRowDto[] = [];
    for (let cursor: string | undefined; ;) {
      const page = await asPrincipal(w.accounts, (ctx) =>
        listMoneyToGiveBack(ctx, {
          entityId: E,
          limit: 100,
          ...(cursor === undefined ? {} : { cursor }),
        }),
      );
      items.push(...page.items);
      if (page.nextCursor === null) break;
      cursor = page.nextCursor;
    }
    const line = await home();
    expect(line.rows.map((r) => r.id)).toEqual(items.map((i) => i.orderId));
    expect(line.count).toBe(items.length);
    expect(line.rows.find((r) => r.id === o.id)).toMatchObject({
      number: o.soNo,
      amount: '1200.50',
    });
    const work = await asPrincipal(w.accounts, (ctx) => homeMoneyWork(ctx));
    const owed = items.map((i) => Number(i.owed)).filter((x) => x > 0);
    expect(work.toGiveBack.count).toBe(line.count);
    expect(Number(work.toGiveBack.total)).toBeCloseTo(
      owed.reduce((sum, x) => sum + x, 0),
      2,
    );
    // Who matches Tally's records and settles no money has no sum of it, and no line.
    const matcher = {
      ...w.accounts,
      permissions: w.accounts.permissions.filter((g) => g.key !== 'finance.payment.write'),
    };
    expect((await asPrincipal(matcher, (ctx) => homeMoneyWork(ctx))).toGiveBack).toEqual({
      count: 0,
      total: '0.00',
    });
    await expect(asPrincipal(matcher, (ctx) => homeMoneyToGiveBack(ctx))).rejects.toMatchObject({
      code: 'forbidden',
    });
  });
});

describe('a receipt that comes after its order was cancelled', () => {
  it('leaves To match for the line, and goes back there when Accounts undo it', async () => {
    const o = await confirmed(w, '20000.00', { steps: HALVES });
    await cancel(o);
    const late = await tally(w, 'receipt', '10000.00', o);
    expect(late.state).toBe('linked');
    expect(await stateOf(o)).toBe('cancelled');
    expect(await line(o)).toMatchObject({ owed: '10000.00', rests: [{ left: '10000.00' }] });
    await addsUp(late.id);
    await unlink(late.id);
    expect(await line(o)).toBeUndefined();
    expect((await record(late.guid)).state).toBe('unlinked');
    // A credit note is no money: it waits for a person, as before.
    expect((await tally(w, 'credit_note', '500.00', o)).state).toBe('unlinked');
  });
});

describe('a receipt that is more than its order owes', () => {
  it('pays what is owed, so the goods do not wait, and the rest is owed back', async () => {
    const o = await confirmed(w, '20000.00', { steps: HALVES });
    const r = await tally(w, 'receipt', '25000.00', o);
    expect(r.state).toBe('linked');
    expect((await planOf(o)).map((p) => p.split(' ')[1])).toEqual(['paid', 'paid']);
    expect(await line(o)).toMatchObject({
      orderState: 'confirmed',
      owed: '5000.00',
      rests: [{ voucherId: r.id, left: '5000.00' }],
    });
    await addsUp(r.id);
    const [gate] = (await asPrincipal(w.manager, ({ tx }) =>
      tx.execute(sql`select app.order_dispatch_payment_gate(${o.id}::uuid) as gate`),
    )) as unknown as { gate: string }[];
    expect(gate?.gate).toBe('clear');
    await ready(w, o);
    // The match undone takes both places with it.
    await unlink(r.id);
    expect(await line(o)).toBeUndefined();
    expect(await placesOf(r.id)).toEqual({ amount: '25000.00', paid: '0.00', left: '0.00' });
    // Accounts match it by hand, and it is shared the same way.
    const again = await press<VoucherLinkDto>(w.accounts, linkVoucher, {
      entityId: E,
      voucherId: r.id,
      refType: 'sales_order',
      refId: o.id,
      shown: await shownMatch(r.id, o.id),
    });
    expect(again).toMatchObject({ applied: '20000.00', over: '5000.00' });
    await addsUp(r.id);
  });

  it('of an order that owes nothing any more is owed back whole, also once it is closed', async () => {
    const o = await confirmed(w, '20000.00', { steps: HALVES });
    await tally(w, 'receipt', '20000.00', o);
    const paidTwice = () =>
      asMigrator(
        (m) => m<{ n: number }[]>`
          select count(*)::int as n from outbox_events
           where type = 'finance.order.paid' and aggregate_id = ${o.id}`,
      );
    expect((await paidTwice())[0]?.n).toBe(1);
    const again = await tally(w, 'receipt', '100.00', o);
    expect(again.state).toBe('linked');
    expect(await line(o)).toMatchObject({ owed: '100.00', rests: [{ left: '100.00' }] });
    const d = await ready(w, o);
    await leave(w, d);
    await arrive(w, d);
    await tally(w, 'sales', '20000.00', o);
    expect(await stateOf(o)).toBe('closed');
    const late = await tally(w, 'receipt', '50.00', o);
    expect(late.state).toBe('linked');
    expect((await line(o))?.owed).toBe('150.00');
    for (const id of [again.id, late.id]) await addsUp(id);
    // It paid nothing, so nobody is told once more that the order is paid.
    expect((await paidTwice())[0]?.n).toBe(1);
    await unlink(late.id);
    expect((await line(o))?.owed).toBe('100.00');
    expect(await stateOf(o)).toBe('closed');
  });

  it('one the database refuses waits for a person, and the others of the same batch go on', async () => {
    const [bad, good] = [
      await confirmed(w, '20000.00', { steps: HALVES }),
      await confirmed(w, '20000.00', { steps: HALVES }),
    ];
    const name = `life_refuse_${w.tag.toLowerCase()}`;
    await asMigrator(async (m) => {
      await m.unsafe(`create function app.${name}() returns trigger language plpgsql as
        $$ begin raise exception 'refused by a test' using errcode = 'check_violation'; end $$`);
      await m.unsafe(`create trigger ${name} before insert on reconciliation_links for each row
        when (new.sales_order_id = '${bad.id}') execute function app.${name}()`);
    });
    try {
      const guids = await fromTally(
        w,
        [bad, good].map((o) => ({
          type: 'receipt' as const,
          amount: '10000.00',
          buyerOrderNo: o.soNo,
        })),
      );
      await match();
      expect(await Promise.all(guids.map(async (g) => (await record(g)).state))).toEqual([
        'unlinked',
        'linked',
      ]);
    } finally {
      await asMigrator(async (m) => {
        await m.unsafe(`drop trigger ${name} on reconciliation_links`);
        await m.unsafe(`drop function app.${name}()`);
      });
    }
  });

  it('found by the GSTIN alone it may be for something else, so it waits for a person', async () => {
    const who = await customer(w, 'By GSTIN');
    const gstin = `08AAAAA${String(Math.floor(Math.random() * 9000) + 1000)}A1Z5`;
    await asMigrator((m) => m`update accounts set gstin = ${gstin} where id = ${who}`);
    await confirmed(w, '20000.00', { steps: HALVES, accountId: who });
    const [guid = ''] = await fromTally(w, [
      { type: 'receipt', amount: '25000.00', buyerOrderNo: null, partyGstin: gstin },
    ]);
    await match();
    expect((await record(guid)).state).toBe('unlinked');
  });

  it('cancelled afterwards, all of it is owed back, and Tally taking it back empties the line', async () => {
    const o = await confirmed(w, '20000.00', { steps: HALVES });
    const r = await tally(w, 'receipt', '25000.00', o);
    await cancel(o);
    expect((await line(o))?.owed).toBe('25000.00');
    await addsUp(r.id);
    await settle(o, '1000.00', '25000.00');
    // Accounts cannot take back a match whose money is settled; Tally can, and it then stands there.
    expect(await refusal(unlink(r.id))).toBe('reconciliation_money_settled');
    await fromTally(w, [{ type: 'receipt', amount: '24000.00', buyerOrderNo: null, guid: r.guid }]);
    await match();
    expect((await record(r.guid)).state).toBe('unlinked');
    expect((await line(o))?.owed).toBe('-1000.00');
    expect(await placesOf(r.id)).toMatchObject({ paid: '0.00', left: '0.00' });
  });
});

describe('what is left over pays another open order of the same customer', () => {
  it('by a person, up to what that order owes, and stays the first match’s', async () => {
    const who = await customer(w, 'Two orders');
    const one = await confirmed(w, '20000.00', { steps: HALVES, accountId: who });
    const two = await confirmed(w, '30000.00', { steps: HALVES, accountId: who });
    const small = await confirmed(w, '1000.00', { steps: HALVES, accountId: who });
    const r = await tally(w, 'receipt', '25000.00', one);
    const take = async (order: LifeOrder, left: string, owed: string) =>
      press<VoucherLinkDto>(w.accounts, linkRest, {
        entityId: E,
        voucherId: r.id,
        linkId: await matchOf(r.id),
        orderId: order.id,
        seen: { left, owed },
      });
    expect(await take(small, '5000.00', '1000.00')).toMatchObject({ applied: '1000.00' });
    expect((await line(one))?.owed).toBe('4000.00');
    await addsUp(r.id);
    expect(await refusal(take(two, '5000.00', '30000.00'))).toBe('changed_since_read');
    expect(await take(two, '4000.00', '30000.00')).toMatchObject({
      orderId: two.id,
      applied: '4000.00',
      over: '0.00',
    });
    expect(await line(one)).toBeUndefined();
    expect((await planOf(two))[0]).toContain('part_paid 4000.00/15000.00');
    await addsUp(r.id);
    const counts = await asPrincipal(w.accounts, (ctx) =>
      readTallyWorkCounts(ctx, { entityId: E }),
    );
    expect(counts.matched).toBeGreaterThanOrEqual(3);
    // One of the two undone alone: it is owed back again, and the record stays matched.
    const [rest] = await asMigrator(
      (m) => m<{ id: string }[]>`
        select id from reconciliation_links where sales_order_id = ${two.id} and part_of_id is not null`,
    );
    await press(w.accounts, unlinkVoucher, { entityId: E, voucherId: r.id, linkId: rest?.id });
    expect((await line(one))?.owed).toBe('4000.00');
    expect((await record(r.guid)).state).toBe('linked');
    await take(two, '4000.00', '30000.00');
    // The first match undone: every order gives back what it took.
    await unlink(r.id);
    expect((await planOf(two))[0]).toContain('due 0.00/15000.00');
    expect((await planOf(small))[0]).toContain('due 0.00/500.00');
    expect(await line(one)).toBeUndefined();
    expect(await placesOf(r.id)).toMatchObject({ paid: '0.00', left: '0.00' });
  });

  it('stands under Matched twice, each to be undone by itself, however small the page', async () => {
    const one = await confirmed(w, '20000.00', { steps: HALVES });
    const two = await confirmed(w, '20000.00', { steps: HALVES });
    const r = await tally(w, 'receipt', '26000.00', one);
    const read = () =>
      asPrincipal(w.accounts, (ctx) => readReceiptRest(ctx, { entityId: E, voucherId: r.id }));
    const rest = await read();
    expect(rest).toMatchObject({ left: '6000.00', orderId: one.id, soNo: one.soNo, more: false });
    expect(rest.orders.find((o) => o.orderId === two.id)).toMatchObject({ owed: '20000.00' });
    expect(rest.orders.some((o) => o.orderId === one.id)).toBe(false);
    await press(w.accounts, linkRest, {
      entityId: E,
      voucherId: r.id,
      linkId: rest.linkId,
      orderId: two.id,
      seen: { left: '6000.00', owed: '20000.00' },
    });
    expect(await refusal(read())).toBe('receipt_rest_missing');
    await expect(
      asPrincipal(w.gm, (ctx) => readReceiptRest(ctx, { entityId: E, voucherId: r.id })),
    ).rejects.toMatchObject({ code: 'forbidden' });

    const matched = [];
    for (let cursor: string | undefined, turns = 0; turns < 2; turns += 1) {
      const page = await asPrincipal(w.accounts, (ctx) =>
        listLinkedVouchers(ctx, {
          entityId: E,
          limit: 1,
          ...(cursor === undefined ? {} : { cursor }),
        }),
      );
      matched.push(...page.items);
      cursor = page.nextCursor ?? undefined;
    }
    expect(
      matched
        .map((m) => ({ order: m.orderId, applied: m.applied, over: m.over, rest: m.rest }))
        .sort((a, b) => Number(a.rest) - Number(b.rest)),
    ).toEqual([
      { order: one.id, applied: '20000.00', over: '6000.00', rest: false },
      { order: two.id, applied: '6000.00', over: '0.00', rest: true },
    ]);
  });

  it('never an order of another customer, a closed match, or without the rights', async () => {
    const one = await confirmed(w, '20000.00', { steps: HALVES });
    const stranger = await confirmed(w, '20000.00', {
      steps: HALVES,
      accountId: await customer(w, 'A stranger'),
    });
    const r = await tally(w, 'receipt', '25000.00', one);
    const input = {
      entityId: E,
      voucherId: r.id,
      linkId: await matchOf(r.id),
      orderId: stranger.id,
      seen: { left: '5000.00', owed: '20000.00' },
    };
    expect(await refusal(press(w.accounts, linkRest, input))).toBe('reconciliation_other_customer');
    await expect(press(w.gm, linkRest, input)).rejects.toMatchObject({ code: 'forbidden' });
    expect(await refusal(press(w.accounts, linkRest, { ...input, linkId: newId() }))).toBe(
      'reconciliation_link_changed',
    );
  });
});

describe('who may', () => {
  it('nobody without the right to payments, and nobody for another company than their own', async () => {
    const o = await confirmed(w, '20000.00', { steps: HALVES });
    const other = await confirmed(w, '20000.00', { steps: HALVES });
    const r = await tally(w, 'receipt', '25000.00', o);
    await settle(o, '1000.00', '5000.00');
    const [settled] = await asMigrator(
      (m) => m<{ id: string }[]>`
        select id from order_money_settlements where sales_order_id = ${o.id}`,
    );
    const presses: [AnyCommand, Record<string, unknown>][] = [
      [
        settleOrderMoney,
        { orderId: o.id, amount: '1.00', note: 'Sent to the bank', seen: { owed: '4000.00' } },
      ],
      [unsettleOrderMoney, { settlementId: settled?.id, note: 'By mistake' }],
      [
        linkRest,
        {
          voucherId: r.id,
          linkId: await matchOf(r.id),
          orderId: other.id,
          seen: { left: '4000.00', owed: '20000.00' },
        },
      ],
    ];
    const elsewhere = await createTestPrincipal('accounts', [1]);
    for (const [command, input] of presses) {
      for (const who of [w.manager, w.gm, elsewhere]) {
        await expect(press(who, command, { ...input, entityId: E })).rejects.toMatchObject({
          code: 'forbidden',
        });
      }
      // Asked in their own company, the record is not there.
      await expect(press(elsewhere, command, { ...input, entityId: 1 })).rejects.toMatchObject({
        code: 'not_found',
      });
    }
  });
});

describe('two at once', () => {
  const seed = Number(process.env.LIFE_SEED ?? Math.floor(Math.random() * 1e6));
  const orders = [seed % 2 === 0, seed % 2 !== 0];

  it('cancel and pay: whichever comes first, the money is on the line', async () => {
    console.warn(`LIFE_SEED=${String(seed)}`);
    for (const cancelFirst of orders) {
      const o = await confirmed(w, '38653.83', { steps: HALVES });
      const [guid = ''] = await fromTally(w, [
        { type: 'receipt', amount: '20000.00', buyerOrderNo: o.soNo },
      ]);
      const cancelling = [
        w.gm,
        cancelSalesOrder,
        { entityId: E, orderId: o.id, reason: 'At once', seen: { state: 'confirmed' } },
      ] as const;
      const paying = [workers(), reconcileVouchers, { entityId: E }] as const;
      const [one, two] = cancelFirst ? [cancelling, paying] : [paying, cancelling];
      const met = await meets(await heldCommand(one[0], one[1], one[2]), () =>
        press(two[0], two[1], two[2]),
      );
      expect(met).toMatchObject({ waited: true, refused: undefined });
      await press(workers(), settleCancelledOrder, { entityId: E, orderId: o.id });
      expect(await stateOf(o)).toBe('cancelled');
      expect((await line(o))?.owed).toBe('20000.00');
      await addsUp((await record(guid)).id);
    }
  });

  it('two receipts for one order: the order takes what it owes once, and no rupee is lost', async () => {
    const o = await confirmed(w, '20000.00', { steps: HALVES });
    const guids = await fromTally(w, [
      { type: 'receipt', amount: '15000.00', buyerOrderNo: null },
      { type: 'receipt', amount: '15000.00', buyerOrderNo: null },
    ]);
    await match();
    const [a, b] = await Promise.all(guids.map(record));
    const shown = async (id = '') => ({
      entityId: E,
      voucherId: id,
      refType: 'sales_order',
      refId: o.id,
      shown: await shownMatch(id, o.id),
    });
    const [first, second] = [await shown(a?.id), await shown(b?.id)];
    const held = await heldCommand(w.accounts, linkVoucher, first);
    const met = await meets(held, () => press(w.accounts, linkVoucher, second));
    // The second was told another sum was owed, so it asks again.
    expect(met).toMatchObject({ waited: true, refused: 'reconciliation_order_changed' });
    const after = await press<VoucherLinkDto>(w.accounts, linkVoucher, await shown(b?.id));
    expect(after).toMatchObject({ applied: '5000.00', over: '10000.00' });
    for (const id of [a?.id, b?.id]) await addsUp(id ?? '');
    expect((await line(o))?.owed).toBe('10000.00');
  });

  it('a settlement and the match undone: one of the two, never both', async () => {
    for (const settleFirst of orders) {
      const o = await confirmed(w, '20000.00', { steps: HALVES });
      const r = await tally(w, 'receipt', '25000.00', o);
      const settling = [
        w.accounts,
        settleOrderMoney,
        {
          entityId: E,
          orderId: o.id,
          amount: '5000.00',
          note: 'Sent back',
          seen: { owed: '5000.00' },
        },
      ] as const;
      const undoing = [
        w.exec,
        unlinkVoucher,
        { entityId: E, voucherId: r.id, linkId: await matchOf(r.id) },
      ] as const;
      const [one, two] = settleFirst ? [settling, undoing] : [undoing, settling];
      const met = await meets(await heldCommand(one[0], one[1], one[2], { entityIds: [E] }), () =>
        press(two[0], two[1], two[2]),
      );
      expect(met.waited).toBe(true);
      expect(met.refused).toBe(settleFirst ? 'reconciliation_money_settled' : 'changed_since_read');
      expect(await line(o)).toBeUndefined();
    }
  });

  it('two settlements of the same money: the second asks again', async () => {
    const o = await confirmed(w, '20000.00', { steps: HALVES });
    await tally(w, 'receipt', '25000.00', o);
    const input = {
      entityId: E,
      orderId: o.id,
      amount: '5000.00',
      note: 'Sent back',
      seen: { owed: '5000.00' },
    };
    const held = await heldCommand(w.accounts, settleOrderMoney, input);
    const met = await meets(held, () => press(w.accounts, settleOrderMoney, input));
    expect(met).toMatchObject({ waited: true, refused: 'changed_since_read' });
    expect(await line(o)).toBeUndefined();
  });
});

describe('whatever is matched, moved, settled, undone and cancelled', () => {
  it('each receipt’s places add up to it, and the line is what the ledgers say', async () => {
    const seed = Number(process.env.LIFE_SEED ?? Math.floor(Math.random() * 1e6));
    console.warn(`LIFE_SEED=${String(seed)}`);
    let n = seed;
    const random = () => {
      n = (n * 1_103_515_245 + 12_345) % 2_147_483_648;
      return n / 2_147_483_648;
    };
    const pick = <T>(list: readonly T[]): T | undefined => list[Math.floor(random() * list.length)];
    const who = await customer(w, 'Busy');
    const orders: LifeOrder[] = [];
    for (const total of ['20000.00', '12345.67', '900.01']) {
      orders.push(await confirmed(w, total, { steps: HALVES, accountId: who }));
    }
    const receipts: string[] = [];
    for (let step = 0; step < 24; step += 1) {
      const what = random();
      const order = pick(orders);
      if (order === undefined) continue;
      const at = `LIFE_SEED=${String(seed)}, step ${String(step)}`;
      const waits = await line(order);
      if (what < 0.45) {
        const r = await tally(w, 'receipt', (random() * 15_000 + 1).toFixed(2), order);
        receipts.push(r.id);
      } else if (what < 0.6 && waits !== undefined && Number(waits.owed) > 0) {
        await settle(order, (Number(waits.owed) * random() + 0.01).toFixed(2), waits.owed).catch(
          () => undefined,
        );
      } else if (what < 0.75) {
        const [rest] = waits?.rests ?? [];
        const target = pick(orders.filter((o) => o.id !== order.id));
        if (rest !== undefined && target !== undefined) {
          const { owed } = await shownMatch(rest.voucherId, target.id);
          await press(w.accounts, linkRest, {
            entityId: E,
            voucherId: rest.voucherId,
            linkId: rest.linkId,
            orderId: target.id,
            seen: { left: rest.left, owed },
          }).catch(() => undefined);
        }
      } else if (what < 0.92) {
        const id = pick(receipts);
        if (id !== undefined && (await matchOf(id)) !== '') await unlink(id).catch(() => undefined);
      } else if ((await stateOf(order)) === 'confirmed' && orders.length > 1) {
        await cancel(order);
      }
      for (const id of receipts) if ((await matchOf(id)) !== '') await addsUp(id);
      const [sums] = await asMigrator(
        (m) => m<{ paid: string; matched: string; bad: number }[]>`
          select (select coalesce(sum(p.amount), 0)::text from payments p
                   where p.sales_order_id = any(${orders.map((o) => o.id)}::uuid[])) as paid,
                 (select coalesce(sum(m.paid_amount), 0)::text from payment_milestones m
                   where m.sales_order_id = any(${orders.map((o) => o.id)}::uuid[])) as matched,
                 (select count(*)::int from order_money_back b
                   where b.sales_order_id = any(${orders.map((o) => o.id)}::uuid[]) and b.owed < 0) as bad`,
      );
      expect(Number(sums?.paid), at).toBeCloseTo(Number(sums?.matched), 2);
      expect(sums?.bad, at).toBe(0);
    }
  }, 120_000);
});
