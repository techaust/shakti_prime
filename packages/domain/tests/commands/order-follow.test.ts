import { newId, ORDERS_TO_FOLLOW_PAGE, type FollowOrderOutcome } from '@shakti/contracts';
import { asMigrator, asPrincipal, closeDb } from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { followOrder } from '../../src/commands/finance/order-follow';
import { reconcileVouchers, unlinkVoucher } from '../../src/commands/finance/reconciliation';
import { cancelDispatch } from '../../src/commands/inventory/dispatch';
import { cancelSalesOrder } from '../../src/commands/sales/cancel-order';
import { readOrdersToFollow } from '../../src/queries/finance/orders-to-follow';
import { readCustomerDues } from '../../src/queries/finance/payments-due';
import { readDueReminders } from '../../src/queries/finance/reminders';
import { heldCommand, meets } from '../held-command';
import {
  aDayPasses,
  arrive,
  confirmed,
  customer,
  day,
  draft,
  E,
  fromTally,
  HALVES,
  leave,
  onCredit,
  orderLife,
  planOf,
  press,
  ready,
  stateOf,
  tally,
  workers,
  type LifeOrder,
  type OrderLife,
} from '../order-life';

// What the goods do to an order's money (docs/runs/phase7/fu-goods-and-money.md): the platform
// follows an order after each step of its goods and once a day, so that a payment falls due on its
// day, however it was paid before, and an order whose invoice came first is closed.

let w: OrderLife;
beforeAll(async () => {
  w = await orderLife();
});
afterAll(closeDb);

const follow = (order: LifeOrder) =>
  press<FollowOrderOutcome>(workers(), followOrder, { entityId: E, orderId: order.id });

/** The orders the platform would follow this morning, of those given. */
async function toFollow(...orders: LifeOrder[]): Promise<LifeOrder[]> {
  const all: string[] = [];
  for (let afterId: string | null = null; ;) {
    const page: string[] = await asPrincipal(workers(), (ctx) =>
      readOrdersToFollow(ctx, { entityId: E, afterId }),
    );
    all.push(...page);
    if (page.length < ORDERS_TO_FOLLOW_PAGE) break;
    afterId = page.at(-1) ?? null;
  }
  return orders.filter((o) => all.includes(o.id));
}

/** What Payments due says the customer owes today, and what of the order would be reminded. */
async function asked(accountId: string, order: LifeOrder) {
  const dues = await asPrincipal(w.accounts, (ctx) =>
    readCustomerDues(ctx, { entityId: E, accountId }),
  );
  const reminders: string[] = [];
  for (let afterId: string | null = null; ;) {
    const page = await asPrincipal(workers(), (ctx) =>
      readDueReminders(ctx, { entityId: E, today: day(0), afterId }),
    );
    reminders.push(...page.filter((r) => r.orderId === order.id).map((r) => r.amountDue));
    afterId = page.at(-1)?.milestoneId ?? null;
    if (afterId === null) break;
  }
  return { owed: dues.owed, reminders };
}

async function leaveAndArrive(order: LifeOrder, qty?: number): Promise<void> {
  const d = await ready(w, order, qty);
  await leave(w, d);
  await arrive(w, d);
}

async function unlink(voucherId: string): Promise<void> {
  const [live] = await asMigrator(
    (m) => m<{ id: string }[]>`select app.recon_live_link(${voucherId}::uuid) as id`,
  );
  await press(w.accounts, unlinkVoucher, { entityId: E, voucherId, linkId: live?.id });
}

/** The goods leave though the balance is open, which only a test does. */
async function letGo(order: LifeOrder): Promise<void> {
  await asMigrator(
    (
      m,
    ) => m`update payment_milestones set due_rule = 'on_confirmation', state = 'due', due_on = current_date
              where sales_order_id = ${order.id} and state = 'pending'`,
  );
}

describe('a payment before dispatch', () => {
  it('falls due as the first part of the goods stands ready, all of it, and stays due if that is cancelled', async () => {
    const farmer = await customer(w, 'Goods stand ready');
    const o = await confirmed(w, '40000.00', { steps: HALVES, accountId: farmer });
    await tally(w, 'receipt', '20000.00', o);
    expect(await asked(farmer, o)).toEqual({ owed: '0.00', reminders: [] });
    const d = await ready(w, o, 1);
    // The platform is told as the dispatch is marked ready, once, and of an order's goods alone.
    const told = await asMigrator(
      (m) => m<{ payload: Record<string, unknown> }[]>`
        select payload_json as payload from outbox_events
         where type = 'inventory.dispatch.readied' and aggregate_id = ${d}`,
    );
    expect(told.map((e) => e.payload)).toEqual([{ v: 1, dispatchId: d, salesOrderId: o.id }]);
    await follow(o);
    expect(await asked(farmer, o)).toEqual({ owed: '20000.00', reminders: ['20000.00'] });
    await press(w.manager, cancelDispatch, {
      entityId: E,
      dispatchId: d,
      reason: 'The van broke down',
    });
    await follow(o);
    expect(await asked(farmer, o)).toEqual({ owed: '20000.00', reminders: ['20000.00'] });
  });
});

describe('a payment paid in part before its day', () => {
  it('falls due on its day for what is left, and is reminded', async () => {
    const farmer = await customer(w, 'Early payer');
    const o = await confirmed(w, '77307.66', { steps: HALVES, accountId: farmer });
    await tally(w, 'receipt', '40000.00', o);
    expect(await planOf(o)).toEqual([
      `Advance: paid 38654.00/38654.00 ${day(0)}`,
      'Balance: part_paid 1346.00/38653.66 -',
    ]);
    await ready(w, o, 1);
    await follow(o);
    expect(await planOf(o)).toEqual([
      `Advance: paid 38654.00/38654.00 ${day(0)}`,
      `Balance: part_paid 1346.00/38653.66 ${day(0)}`,
    ]);
    expect(await asked(farmer, o)).toEqual({ owed: '37307.66', reminders: ['37307.66'] });
  });
});

describe('the day of a payment so many days after the invoice', () => {
  it('comes with nobody pressing anything', async () => {
    const dealer = await customer(w, 'On credit');
    const o = await confirmed(w, '77307.00', { steps: onCredit(30), accountId: dealer });
    await leave(w, await ready(w, o));
    const sale = await tally(w, 'sales', '77307.00', o, day(-29));
    expect(await asked(dealer, o)).toEqual({ owed: '0.00', reminders: [] });
    await aDayPasses(sale.id);
    await follow(o);
    expect(await asked(dealer, o)).toEqual({ owed: '77307.00', reminders: ['77307.00'] });
  });
});

describe('an order invoiced while its goods are on the road', () => {
  it('is invoiced at the delivery, and closed when it is paid', async () => {
    const o = await confirmed(w, '40000.00', { steps: HALVES });
    await tally(w, 'receipt', '40000.00', o);
    const d = await ready(w, o);
    await leave(w, d);
    await tally(w, 'sales', '40000.00', o);
    await arrive(w, d);
    expect(await stateOf(o)).toBe('dispatched');
    await follow(o);
    expect(await stateOf(o)).toBe('closed');
  });
});

describe('an order on credit in two halves', () => {
  it('asks for each invoice on its own day, to the rupee, and a match undone takes its day back', async () => {
    const dealer = await customer(w, 'Two halves');
    const o = await confirmed(w, '154614.00', {
      qty: 4,
      steps: onCredit(30),
      accountId: dealer,
    });
    await leaveAndArrive(o, 2);
    const first = await tally(w, 'sales', '77307.00', o, day(-31));
    await leaveAndArrive(o);
    expect(await stateOf(o)).toBe('dispatched');
    await tally(w, 'sales', '77307.00', o, day(-10));
    expect(await stateOf(o)).toBe('invoiced');
    expect(await planOf(o)).toEqual([
      'On credit: pending 0.00/77307.00 -',
      `On credit: due 0.00/77307.00 ${day(-1)}`,
    ]);
    expect((await asked(dealer, o)).owed).toBe('77307.00');
    // A receipt pays what is due first, the rest what comes next.
    await tally(w, 'receipt', '80000.00', o);
    expect(await planOf(o)).toEqual([
      'On credit: part_paid 2693.00/77307.00 -',
      `On credit: paid 77307.00/77307.00 ${day(-1)}`,
    ]);
    // Accounts take the first invoice's match back: what it asked for waits again, still paid.
    await unlink(first.id);
    expect(await planOf(o)).toEqual([
      'On credit: part_paid 2693.00/77307.00 -',
      'On credit: paid 77307.00/77307.00 -',
    ]);
    const [sum] = await asMigrator(
      (m) => m<{ total: string; paid: string; payments: string }[]>`
        select sum(amount)::text as total, sum(paid_amount)::text as paid,
               (select sum(p.amount)::text from payments p where p.sales_order_id = ${o.id}) as payments
          from payment_milestones where sales_order_id = ${o.id}`,
    );
    expect(sum).toEqual({ total: '154614.00', paid: '80000.00', payments: '80000.00' });
  });
});

describe('the platform alone follows an order', () => {
  it('is refused to a person and for another company, and a second look changes nothing', async () => {
    const o = await confirmed(w, '20000.00', { steps: HALVES });
    await ready(w, o);
    const input = { entityId: E, orderId: o.id };
    await expect(press(w.accounts, followOrder, input)).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(press(w.exec, followOrder, input)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(press(workers(1), followOrder, input)).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(press(workers(1), followOrder, { ...input, entityId: 1 })).rejects.toMatchObject({
      code: 'not_found',
    });
    expect(await follow(o)).toEqual({ fellDue: 1, state: null });
    expect(await follow(o)).toEqual({ fellDue: 0, state: null });
    const [trail] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from audit_logs
         where command = 'finance.order.follow' and entity_id = ${E}
           and aggregate_id in (select id::text from payment_milestones where sales_order_id = ${o.id})`,
    );
    expect(trail?.n).toBe(1);
  });

  it('leaves an order not confirmed, and a cancelled one, as it is', async () => {
    const waiting = await draft(w, '20000.00');
    expect(await follow(waiting)).toEqual({ fellDue: 0, state: null });
    const gone = await confirmed(w, '20000.00', { steps: HALVES });
    await press(w.gm, cancelSalesOrder, {
      entityId: E,
      orderId: gone.id,
      reason: 'Not needed',
      seen: { state: 'confirmed' },
    });
    expect(await follow(gone)).toEqual({ fellDue: 0, state: null });
  });

  it('writes nothing a definer called straight would get wrong', async () => {
    const o = await confirmed(w, '20000.00', { steps: HALVES });
    const other = await confirmed(w, '20000.00', { steps: onCredit(30) });
    const rows = await asMigrator(
      (m) => m<{ id: string; seq: number }[]>`
        select id, seq from payment_milestones where sales_order_id = ${o.id} order by seq`,
    );
    const balance = { isNew: false, seq: 2, splitFrom: null, amount: '10000.00', state: 'due' };
    const write = (more: Record<string, unknown>, by = workers()) =>
      asPrincipal(by, ({ tx }) =>
        tx.execute(sql`select app.order_payments_follow(${o.id}::uuid,
          ${JSON.stringify([{ ...balance, id: rows[1]?.id, dueOn: day(0), invoiceLinkId: null, ...more }])}::jsonb)`),
      ).then(
        () => 'written',
        (e: unknown) => String((e as { cause?: { message?: string } }).cause?.message ?? e),
      );
    const refused = 'a payment does not follow its order that way';
    // Nothing is ready, so nothing before dispatch is due; nor is a smaller sum, a paid one, or a part.
    expect(await write({})).toBe(refused);
    expect(await write({ state: 'pending', dueOn: null, amount: '9000.00' })).toBe(refused);
    expect(await write({ state: 'paid', dueOn: null })).toBe(refused);
    expect(await write({ id: newId(), isNew: true, splitFrom: rows[1]?.id })).toBe(refused);
    const [credit] = await asMigrator(
      (m) => m<{ id: string }[]>`
        select id from payment_milestones where sales_order_id = ${other.id}`,
    );
    expect(await write({ id: credit?.id })).toBe(refused);
    expect(await write({}, w.lc)).toContain('is required');
  });
});

describe('the morning look (`app.orders_to_follow()`)', () => {
  it('names the orders something has come due on, and no other', async () => {
    const quiet = await confirmed(w, '20000.00', { steps: HALVES });
    const packed = await confirmed(w, '20000.00', { steps: HALVES });
    await ready(w, packed);
    const road = await confirmed(w, '20000.00', { steps: HALVES });
    await tally(w, 'receipt', '20000.00', road);
    const d = await ready(w, road);
    await leave(w, d);
    await tally(w, 'sales', '20000.00', road);
    await arrive(w, d);
    const credit = await confirmed(w, '20000.00', { steps: onCredit(30) });
    await leave(w, await ready(w, credit));
    const sale = await tally(w, 'sales', '20000.00', credit, day(-29));
    const all = [quiet, packed, road, credit];
    expect(await toFollow(...all)).toEqual([packed, road]);
    await asMigrator(
      (m) => m`update payment_milestones set invoiced_on = invoiced_on - 1
                where sales_order_id = ${credit.id}`,
    );
    await aDayPasses(sale.id);
    expect(await toFollow(...all)).toEqual([packed, road, credit]);
    for (const o of all) await follow(o);
    expect(await toFollow(...all)).toEqual([]);
    expect(await stateOf(road)).toBe('closed');
    await expect(
      asPrincipal(w.accounts, (ctx) => readOrdersToFollow(ctx, { entityId: E, afterId: null })),
    ).rejects.toThrow();
  });

  it('a payment on installation falls due the day the goods were put up', async () => {
    const o = await confirmed(w, '20000.00', {
      steps: [
        { key: 'fitted', label: 'Once fitted', percent: '100.00', dueRule: 'on_installation' },
      ],
    });
    const project = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                   segment, scheme, flow, owner_id, created_by)
          values (${project}, ${E}, ${`LIFE/${w.tag}/PRJ/1`}, '2026-27', ${o.id}, ${w.f.account},
                  ${w.f.site}, 'residential_rooftop', 'none', 'standard', ${w.exec.id}, ${w.exec.id})`;
        await tx`insert into project_milestones (id, entity_id, project_id, position, key)
          values (${newId()}, ${E}, ${project}, 1, 'install')`;
      }),
    );
    expect(await toFollow(o)).toEqual([]);
    // The step's guard asks for the person on the project; the day alone matters here.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update project_milestones set state = 'done', done_at = now() - interval '2 days',
                        done_by = ${w.exec.id} where project_id = ${project}`;
      }),
    );
    expect(await toFollow(o)).toEqual([o]);
    await follow(o);
    expect(await planOf(o)).toEqual([`Once fitted: due 0.00/20000.00 ${day(-2)}`]);
  });
});

describe('two at once', () => {
  it('a delivery followed and a receipt matched, in either order, close the order once', async () => {
    const seed = Number(process.env.LIFE_SEED ?? Math.floor(Math.random() * 1e6));
    console.warn(`LIFE_SEED=${String(seed)}`);
    for (const paidFirst of [seed % 2 === 0, seed % 2 !== 0]) {
      const o = await confirmed(w, '20000.00', { steps: HALVES });
      await tally(w, 'receipt', '10000.00', o);
      const d = await ready(w, o);
      await letGo(o);
      await leave(w, d);
      await tally(w, 'sales', '20000.00', o);
      await arrive(w, d);
      await fromTally(w, [{ type: 'receipt', amount: '10000.00', buyerOrderNo: o.soNo }]);
      const following = [workers(), followOrder, { entityId: E, orderId: o.id }] as const;
      const matching = [workers(), reconcileVouchers, { entityId: E }] as const;
      const [one, two] = paidFirst ? [matching, following] : [following, matching];
      const held = await heldCommand(one[0], one[1], one[2]);
      const met = await meets(held, () => press(two[0], two[1], two[2]));
      expect(met.waited).toBe(true);
      expect(met.refused).toBeUndefined();
      expect(await stateOf(o)).toBe('closed');
      expect((await planOf(o)).map((row) => row.split(' ')[1])).toEqual(['paid', 'paid']);
    }
  });
});
