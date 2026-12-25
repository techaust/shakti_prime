import { asPrincipal, closeDb } from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { refreshMilestones as followOrder } from '../../src/commands/finance/order-followups';
import { readCustomerDues } from '../../src/queries/finance/payments-due';
import { readDueReminders } from '../../src/queries/finance/reminders';
import {
  aDayPasses,
  arrive,
  confirmed,
  customer,
  day,
  E,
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
  press<{ fellDue: number }>(workers(), followOrder, { entityId: E, orderId: order.id });

/** What Payments due says the customer owes today, and what of the order would be reminded. */
async function asked(accountId: string, order: LifeOrder) {
  const dues = await asPrincipal(w.accounts, (ctx) =>
    readCustomerDues(ctx, { entityId: E, accountId }),
  );
  const reminders: string[] = [];
  for (let afterId: string | null = null; ; ) {
    const page = await asPrincipal(workers(), (ctx) =>
      readDueReminders(ctx, { entityId: E, today: day(0), afterId }),
    );
    reminders.push(...page.filter((r) => r.orderId === order.id).map((r) => r.amountDue));
    afterId = page.at(-1)?.milestoneId ?? null;
    if (afterId === null) break;
  }
  return { owed: dues.owed, reminders };
}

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
