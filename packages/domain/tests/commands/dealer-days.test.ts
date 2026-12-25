import {
  newId,
  type FollowOrderOutcome,
  type PaymentMilestoneDto,
  type PlanConfirmedOutcome,
  type Principal,
  type SalesOrderDto,
} from '@shakti/contracts';
import { asMigrator, asPrincipal, closeDb, principalFor } from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  letGoMilestone,
  planConfirmedMilestones,
  planMilestonesByHand,
  waiveMilestone,
} from '../../src/commands/finance/index';
import { followOrder } from '../../src/commands/finance/order-follow';
import { reconcileVouchers } from '../../src/commands/finance/reconciliation';
import { departDispatch } from '../../src/commands/inventory/dispatch';
import { cancelSalesOrder } from '../../src/commands/sales/cancel-order';
import { confirmSalesOrder } from '../../src/commands/sales/confirm-order';
import { setDealerTerms } from '../../src/commands/sales/dealer-credit';
import { releaseCredit } from '../../src/commands/sales/release-credit';
import { readOrderPayments } from '../../src/queries/finance/order-payments';
import { readCustomerDues } from '../../src/queries/finance/payments-due';
import { readDueReminders } from '../../src/queries/finance/reminders';
import { heldCommand, meets } from '../held-command';
import {
  arrive,
  confirmed,
  customer,
  day,
  dealer,
  draft,
  E,
  fromTally,
  HALVES,
  leave,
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

// A dealer pays by their own days, and an Executive may let goods go before they are paid
// (docs/runs/phase7/fu-goods-and-money.md, point 1): the dispatch gate, Payments due, the reminders,
// the match of a Tally record and the dealer's credit all read the one plan.

let w: OrderLife;
beforeAll(async () => {
  w = await orderLife();
});
afterAll(closeDb);

/** What a command was refused for. */
async function refusal(run: Promise<unknown>): Promise<unknown> {
  try {
    await run;
  } catch (e) {
    const error = e as { code?: string; details?: { reason?: unknown } };
    return error.details?.reason ?? error.code ?? e;
  }
  return 'nothing';
}

const planByPlatform = (order: LifeOrder) =>
  press<PlanConfirmedOutcome>(workers(), planConfirmedMilestones, {
    entityId: E,
    orderId: order.id,
  });
const follow = (order: LifeOrder) =>
  press<FollowOrderOutcome>(workers(), followOrder, { entityId: E, orderId: order.id });

/** An order confirmed and planned as they are on the site: by the salesperson, then the platform. */
async function ordered(total: string, accountId: string, qty = 2): Promise<LifeOrder> {
  const order = await draft(w, total, qty, accountId);
  expect(
    (await press<{ outcome: string }>(w.lc, confirmSalesOrder, { entityId: E, orderId: order.id }))
      .outcome,
  ).toBe('confirmed');
  expect((await planByPlatform(order)).outcome).toBe('planned');
  return order;
}

const paymentsOf = (order: LifeOrder, by = w.accounts) =>
  asPrincipal(by, (ctx) => readOrderPayments(ctx, { entityId: E, orderId: order.id }));

/** What each place says of the order's money, side by side. */
async function money(accountId: string, order: LifeOrder) {
  const { dispatchGate } = await paymentsOf(order);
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
  return { gate: dispatchGate, owed: dues.owed, reminders };
}

const depart = (dispatchId: string, vehicleNo = 'RJ14GB1234') =>
  press<{ state: string }>(w.manager, departDispatch, { entityId: E, dispatchId, vehicleNo });

/** The payment of the order asked for before dispatch, and the press that lets the goods go. */
async function balanceOf(order: LifeOrder): Promise<PaymentMilestoneDto> {
  const { milestones } = await paymentsOf(order);
  const balance = milestones.find((m) => m.dueRule === 'before_dispatch');
  if (balance === undefined) throw new Error('the order has no payment before dispatch');
  return balance;
}
const letGoInput = ({ id, state, amount, paidAmount }: PaymentMilestoneDto) => ({
  entityId: E,
  milestoneId: id,
  reason: 'An old customer who pays',
  seen: { state, amount, paidAmount },
});

describe('a dealer inside the limit', () => {
  it('gets the goods and pays by their own days after each invoice', async () => {
    const who = await dealer(w, 'Thirty days', { days: 30 });
    const o = await ordered('77307.66', who);
    expect(await planOf(o)).toEqual(['On credit: pending 0.00/77307.66 -']);
    expect(await money(who, o)).toEqual({ gate: 'clear', owed: '0.00', reminders: [] });

    // The first half leaves with nothing paid, and is invoiced 30 days ago.
    const first = await ready(w, o, 1);
    await leave(w, first);
    await arrive(w, first);
    await tally(w, 'sales', '38654.00', o, day(-30));
    await follow(o);
    expect(await planOf(o)).toEqual([
      'On credit: pending 0.00/38653.66 -',
      `On credit: due 0.00/38654.00 ${day(0)}`,
    ]);
    // The second half stands ready: the first one's invoice does not hold it back.
    expect(await money(who, o)).toEqual({
      gate: 'clear',
      owed: '38654.00',
      reminders: ['38654.00'],
    });
    const second = await ready(w, o);
    await leave(w, second);
    await arrive(w, second);
    await tally(w, 'sales', '38653.66', o, day(-3));
    await follow(o);
    expect(await money(who, o)).toMatchObject({ owed: '38654.00' });
    await tally(w, 'receipt', '77307.66', o);
    expect(await planOf(o)).toEqual([
      'On credit: paid 38653.66/38653.66 -',
      `On credit: paid 38654.00/38654.00 ${day(0)}`,
    ]);
    expect(await stateOf(o)).toBe('closed');
  });

  it('with no days at all owes on the day of the invoice', async () => {
    const who = await dealer(w, 'Cash dealer', { days: 0 });
    const o = await ordered('5000.00', who);
    const { milestones } = await paymentsOf(o);
    expect(milestones).toMatchObject([
      { key: 'on_credit', label: 'On credit', dueRule: 'days_after_invoice', dueDays: 0 },
    ]);
    const d = await ready(w, o);
    await leave(w, d);
    await arrive(w, d);
    await tally(w, 'sales', '5000.00', o);
    await follow(o);
    expect(await money(who, o)).toMatchObject({ owed: '5000.00', reminders: ['5000.00'] });
  });

  it('keeps the days an order was planned with, whatever is agreed later', async () => {
    const who = await dealer(w, 'New days', { days: 45 });
    const o = await ordered('5000.00', who);
    await press(w.accounts, setDealerTerms, {
      entityId: E,
      accountId: who,
      creditLimit: '900000.00',
      creditDays: 10,
      seen: { creditLimit: '900000.00', creditDays: 45 },
    });
    const later = await ordered('6000.00', who);
    const days = async (order: LifeOrder) => (await paymentsOf(order)).milestones[0]?.dueDays;
    expect([await days(o), await days(later)]).toEqual([45, 10]);
  });
});

describe('whose terms an order follows', () => {
  /** Terms published for Dealers, as Settings writes them, for as long as `then` runs. */
  async function publishedForDealers(then: () => Promise<void>): Promise<void> {
    const id = newId();
    const steps = JSON.stringify([
      {
        key: 'whole',
        label: 'Whole amount',
        percent: '100.00',
        amount: null,
        dueRule: 'before_dispatch',
        dueDays: null,
        loanGate: 'none',
      },
    ]);
    await asMigrator(
      (
        m,
      ) => m`insert into payment_milestone_templates (id, entity_id, segment, version, steps_json, created_by)
        values (${id}, ${E}, 'dealer_wholesale',
                (select coalesce(max(version), 0) + 1 from payment_milestone_templates
                  where entity_id = ${E} and segment = 'dealer_wholesale'), ${steps}::text::jsonb, ${w.exec.id})`,
    );
    try {
      await then();
    } finally {
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`update payment_milestones set template_id = null where template_id = ${id}`;
          await tx`delete from payment_milestone_templates where id = ${id}`;
        }),
      );
    }
  }

  it('the terms published for Dealers come before a dealer’s own days, and hold for dealers alone', async () => {
    const who = await dealer(w, 'Published');
    const farmer = await customer(w, 'No lead');
    await publishedForDealers(async () => {
      const o = await ordered('5000.00', who);
      expect(await planOf(o)).toEqual(['Whole amount: pending 0.00/5000.00 -']);
      expect(await money(who, o)).toMatchObject({ gate: 'open' });
      // A farmer whose order came without a lead is no dealer: the standard terms.
      const his = await ordered('5000.00', farmer);
      expect(await planOf(his)).toEqual([
        `Advance: due 0.00/2500.00 ${day(0)}`,
        'Balance: pending 0.00/2500.00 -',
      ]);
    });
  });

  it('a dealer with a limit and no days is not planned, waits, and is as soon as Accounts set them', async () => {
    const who = await dealer(w, 'Days forgotten', { days: null });
    const o = await draft(w, '5000.00', 2, who);
    await press(w.lc, confirmSalesOrder, { entityId: E, orderId: o.id });
    // Before the platform has looked, and after.
    expect(await paymentsOf(o)).toMatchObject({ dispatchGate: 'open', planFailure: null });
    expect(await planByPlatform(o)).toEqual({ outcome: 'failed', count: 0 });
    expect(await paymentsOf(o)).toMatchObject({
      dispatchGate: 'open',
      planFailure: 'dealer_days_missing',
      canPlan: true,
    });
    const byHand = () => press(w.accounts, planMilestonesByHand, { entityId: E, orderId: o.id });
    expect(await refusal(byHand())).toBe('dealer_days_missing');
    await press(w.accounts, setDealerTerms, {
      entityId: E,
      accountId: who,
      creditLimit: '900000.00',
      creditDays: 21,
      seen: { creditLimit: '900000.00', creditDays: null },
    });
    await byHand();
    expect(await paymentsOf(o)).toMatchObject({
      dispatchGate: 'clear',
      planFailure: null,
      milestones: [{ dueDays: 21, state: 'pending' }],
    });
  });

  it('the database takes a dealer’s plan only by the dealer’s own days', async () => {
    const who = await dealer(w, 'Held to it', { days: 30 });
    const o = await draft(w, '5000.00', 2, who);
    await press(w.lc, confirmSalesOrder, { entityId: E, orderId: o.id });
    const write = (over: object) =>
      asPrincipal(workers(), ({ tx }) =>
        tx.execute(
          sql`select app.record_order_milestones(${o.id}::uuid, null, ${JSON.stringify([
            {
              id: newId(),
              key: 'on_credit',
              label: 'On credit',
              percent: '100.00',
              amount: '5000.00',
              dueRule: 'days_after_invoice',
              dueDays: 30,
              loanGate: 'none',
              state: 'pending',
              dueOn: null,
              ...over,
            },
          ])}::jsonb)`,
        ),
      ).then(
        () => 'written',
        () => 'refused',
      );
    expect(await write({ dueDays: 60 })).toBe('refused');
    expect(await write({ dueRule: 'before_dispatch', dueDays: null })).toBe('refused');
    expect(await write({})).toBe('written');
  });
});

describe('a dealer released on credit (sales.credit.release)', () => {
  const held = async (who: string) => {
    const o = await draft(w, '5000.00', 2, who);
    expect(
      (await press<{ outcome: string }>(w.lc, confirmSalesOrder, { entityId: E, orderId: o.id }))
        .outcome,
    ).toBe('held');
    return o;
  };
  const release = (o: LifeOrder, seen: object, creditDays?: number) =>
    press<SalesOrderDto>(w.exec, releaseCredit, {
      entityId: E,
      orderId: o.id,
      reason: 'An old customer who pays',
      seen: {
        owesWithOrder: '5000.00',
        limit: null,
        creditDays: null,
        oldestInvoiceNo: null,
        ...seen,
      },
      ...(creditDays === undefined ? {} : { creditDays }),
    });
  const termsOf = (who: string) =>
    asMigrator(
      (m) => m<{ limit: string | null; days: number | null; by: string }[]>`
        select credit_limit::text as limit, credit_days as days, created_by as by
          from dealer_terms where account_id = ${who} and entity_id = ${E} order by created_at, id`,
    );

  it('without credit days is given them by the Executive, and they stay the dealer’s', async () => {
    const who = await dealer(w, 'No terms', { limit: null, days: null });
    const o = await held(who);
    expect(await refusal(release(o, {}))).toBe('credit_days_missing');
    expect(await refusal(release(o, {}, 366))).toBe('validation_failed');
    expect(await termsOf(who)).toEqual([]);
    await release(o, {}, 15);
    expect(await termsOf(who)).toEqual([{ limit: null, days: 15, by: w.exec.id }]);
    await press(w.lc, confirmSalesOrder, { entityId: E, orderId: o.id });
    expect((await planByPlatform(o)).outcome).toBe('planned');
    expect(await paymentsOf(o)).toMatchObject({
      dispatchGate: 'clear',
      milestones: [{ dueDays: 15 }],
    });
    // The next order is held as before, and asks for no days.
    const next = await held(who);
    await release(next, { owesWithOrder: '10000.00', creditDays: 15 });
    expect(await termsOf(who)).toHaveLength(1);
  });

  it('with a limit but no days keeps the limit', async () => {
    const who = await dealer(w, 'Over it', { limit: '10.00', days: null });
    const o = await held(who);
    await release(o, { limit: '10.00' }, 0);
    expect((await termsOf(who)).at(-1)).toEqual({ limit: '10.00', days: 0, by: w.exec.id });
  });

  it('days Accounts entered meanwhile are shown before anything is released', async () => {
    const who = await dealer(w, 'Meanwhile', { limit: null, days: null });
    const o = await held(who);
    await press(w.accounts, setDealerTerms, {
      entityId: E,
      accountId: who,
      creditLimit: null,
      creditDays: 7,
      seen: { creditLimit: null, creditDays: null },
    });
    expect(await refusal(release(o, {}, 15))).toBe('changed_since_read');
    expect((await termsOf(who)).map((t) => t.days)).toEqual([7]);
  });
});

describe('finance.milestone.let_go', () => {
  it('the goods leave, and the same sum stays to be paid, due from that day', async () => {
    const farmer = await customer(w, 'Let go');
    const o = await confirmed(w, '40000.00', { steps: HALVES, accountId: farmer });
    await tally(w, 'receipt', '20000.00', o);
    const d = await ready(w, o);
    expect(await refusal(depart(d))).toBe('payment_milestone_open');
    const balance = await balanceOf(o);
    const input = letGoInput(balance);
    for (const who of [w.accounts, w.gm, w.lc, w.manager]) {
      expect(await refusal(press(who, letGoMilestone, input)), who.roleKey).toBe('forbidden');
    }
    // Nor an Executive who works in another company.
    expect(await refusal(press({ ...w.exec, entityIds: [1] }, letGoMilestone, input))).toBe(
      'forbidden',
    );
    const gone = await press<PaymentMilestoneDto>(w.exec, letGoMilestone, input);
    expect(gone).toMatchObject({
      state: 'due',
      amount: '20000.00',
      paidAmount: '0.00',
      dueOn: day(0),
      letGoReason: 'An old customer who pays',
      waivedAt: null,
    });
    expect(await money(farmer, o)).toEqual({
      gate: 'clear',
      owed: '20000.00',
      reminders: ['20000.00'],
    });
    expect((await depart(d)).state).toBe('in_transit');
    // Once is enough, and the payment on confirmation never held the goods.
    expect(await refusal(press(w.exec, letGoMilestone, letGoInput(await balanceOf(o))))).toBe(
      'payment_not_holding_goods',
    );
    // Told apart from a waiver wherever it is read again.
    const [told] = await asMigrator(
      (m) => m<{ payload: unknown; reason: string }[]>`
        select e.payload_json as payload, a.after_json ->> 'letGoReason' as reason
          from outbox_events e
          join audit_logs a on a.aggregate_id = e.aggregate_id and a.command = 'finance.milestone.let_go'
         where e.type = 'finance.milestone.let_go' and e.aggregate_id = ${balance.id}`,
    );
    expect(told).toEqual({ payload: { v: 1, orderId: o.id }, reason: 'An old customer who pays' });
    // Paid at last, as any other payment.
    await tally(w, 'receipt', '20000.00', o);
    expect(await planOf(o)).toEqual([
      `Advance: paid 20000.00/20000.00 ${day(0)}`,
      `Balance: paid 20000.00/20000.00 ${day(0)}`,
    ]);
  });

  it('one paid in part keeps what is paid and asks for the rest; the page is asked again when a part came meanwhile', async () => {
    const farmer = await customer(w, 'Paid a part');
    const o = await confirmed(w, '40000.00', { steps: HALVES, accountId: farmer });
    const shown = letGoInput(await balanceOf(o));
    await tally(w, 'receipt', '25000.00', o);
    expect(await refusal(press(w.exec, letGoMilestone, shown))).toBe('changed_since_read');
    await press(w.exec, letGoMilestone, letGoInput(await balanceOf(o)));
    expect(await planOf(o)).toEqual([
      `Advance: paid 20000.00/20000.00 ${day(0)}`,
      `Balance: part_paid 5000.00/20000.00 ${day(0)}`,
    ]);
    expect(await money(farmer, o)).toEqual({
      gate: 'clear',
      owed: '15000.00',
      reminders: ['15000.00'],
    });
  });

  it('is no agent’s, and nobody writes it straight into the table', async () => {
    const o = await confirmed(w, '4000.00', { steps: HALVES });
    const balance = await balanceOf(o);
    const agent: Principal = {
      ...principalFor('agent:chief', [E]),
      permissions: w.exec.permissions,
    };
    expect(await refusal(press(agent, letGoMilestone, letGoInput(balance)))).toBe('people_only');
    const straight = (who: Principal, query: ReturnType<typeof sql>) =>
      asPrincipal(who, ({ tx }) => tx.execute(query)).then(
        () => 'written',
        () => 'refused',
      );
    expect(
      await straight(agent, sql`select app.payment_let_go(${balance.id}::uuid, 'By itself')`),
    ).toBe('refused');
    expect(
      await straight(w.accounts, sql`select app.payment_let_go(${balance.id}::uuid, 'By itself')`),
    ).toBe('refused');
    expect(
      await straight(
        w.exec,
        sql`update payment_milestones set let_go_at = now(), let_go_by = ${w.exec.id}, let_go_reason = 'x',
                   due_on = current_date, updated_by = ${w.exec.id} where id = ${balance.id}`,
      ),
    ).toBe('refused');
    expect((await balanceOf(o)).letGoAt).toBeNull();
  });
});

describe('two at once', () => {
  async function waitingToLeave() {
    const o = await confirmed(w, '4000.00', { steps: HALVES });
    const d = await ready(w, o);
    return { o, d, input: letGoInput(await balanceOf(o)) };
  }
  const count = async (o: LifeOrder, d: string) => {
    const [row] = await asMigrator(
      (m) => m<{ let_go: number; sent: number; told: number }[]>`
        select (select count(*)::int from payment_milestones
                 where sales_order_id = ${o.id} and let_go_at is not null) as let_go,
               (select count(*)::int from dispatches where id = ${d} and state = 'in_transit') as sent,
               (select count(*)::int from outbox_events e join payment_milestones m on m.id::text = e.aggregate_id
                 where e.type = 'finance.milestone.let_go' and m.sales_order_id = ${o.id}) as told`,
    );
    return row;
  };

  it('let go, then sent off: the goods wait until it is so, and go on the next press', async () => {
    const { o, d, input } = await waitingToLeave();
    const met = await meets(await heldCommand(w.exec, letGoMilestone, input), () => depart(d));
    // Whoever sent off before the answer stood is refused, and never waits for it.
    expect([met.refused, met.other?.state]).toContain(
      met.other === undefined ? 'payment_milestone_open' : 'in_transit',
    );
    if (met.other === undefined) expect((await depart(d)).state).toBe('in_transit');
    expect(await count(o, d)).toEqual({ let_go: 1, sent: 1, told: 1 });
  });

  it('sent off, then let go: refused without the payment, and gone after it', async () => {
    const { o, d, input } = await waitingToLeave();
    expect(await refusal(depart(d))).toBe('payment_milestone_open');
    await press(w.exec, letGoMilestone, input);
    // The goods are on their way out as somebody lets them go again.
    const met = await meets(
      await heldCommand(w.manager, departDispatch, {
        entityId: E,
        dispatchId: d,
        vehicleNo: 'RJ14GB1234',
      }),
      async () => press(w.exec, letGoMilestone, letGoInput(await balanceOf(o))),
    );
    expect(met.refused).toBe('payment_not_holding_goods');
    expect(await count(o, d)).toEqual({ let_go: 1, sent: 1, told: 1 });
  });

  it('two Executives let the same goods go: once', async () => {
    const { o, d, input } = await waitingToLeave();
    const met = await meets(await heldCommand(w.exec, letGoMilestone, input), () =>
      press(w.exec, letGoMilestone, input),
    );
    expect([met.waited, met.refused]).toEqual([true, 'changed_since_read']);
    expect(await count(o, d)).toEqual({ let_go: 1, sent: 0, told: 1 });
  });

  it.each([
    ['let go', () => letGoMilestone],
    ['waived', () => waiveMilestone],
  ])(
    '%s as its receipt is matched, from both sides: neither waits for the other for ever',
    async (_, command) => {
      for (const first of ['person', 'receipt'] as const) {
        const { o, input } = await waitingToLeave();
        await fromTally(w, [{ type: 'receipt', amount: '4000.00', buyerOrderNo: o.soNo }]);
        const decide = () => press(w.exec, command(), input);
        const match = () => press(workers(), reconcileVouchers, { entityId: E });
        if (first === 'person') {
          const met = await meets(await heldCommand(w.exec, command(), input), match);
          expect(met.refused).toBeUndefined();
          await match();
        } else {
          const met = await meets(
            await heldCommand(workers(), reconcileVouchers, { entityId: E }),
            decide,
          );
          expect([met.waited, met.refused]).toEqual([true, 'changed_since_read']);
        }
        const plan = await planOf(o);
        expect(plan[0]).toBe(`Advance: paid 2000.00/2000.00 ${day(0)}`);
        expect(plan[1]).toMatch(
          first === 'person' && command() === waiveMilestone
            ? /^Balance: waived 0.00\/2000.00/
            : /^Balance: paid 2000.00\/2000.00/,
        );
      }
    },
  );

  it('let go as the order is cancelled: the one that comes second is told', async () => {
    const o = await confirmed(w, '4000.00', { steps: HALVES });
    const input = letGoInput(await balanceOf(o));
    const cancel = {
      entityId: E,
      orderId: o.id,
      reason: 'Not needed',
      seen: { state: 'confirmed' },
    };
    const met = await meets(await heldCommand(w.exec, letGoMilestone, input), () =>
      press(w.gm, cancelSalesOrder, cancel),
    );
    expect([met.waited, met.refused]).toEqual([true, undefined]);
    expect(await stateOf(o)).toBe('cancelled');
  });
});
