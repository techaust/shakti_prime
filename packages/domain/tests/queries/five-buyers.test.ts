import {
  DomainError,
  newId,
  type DispatchHold,
  type OrderViewWait,
  type Principal,
} from '@shakti/contracts';
import { withRequestContext, type RequestContext } from '@shakti/db';
import { asMigrator, closeDb, createTestPrincipal, tierId } from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCustomerLoan } from '../../src/commands/crm/loans-create';
import { disburseCustomerLoan } from '../../src/commands/crm/loans-disburse';
import { sanctionCustomerLoan } from '../../src/commands/crm/loans-sanction';
import { letGoMilestone, planMilestonesByHand } from '../../src/commands/finance/index';
import {
  createDispatch,
  departDispatch,
  pickDispatch,
  readyDispatch,
  recordEwayBill,
} from '../../src/commands/inventory/dispatch';
import { setSerialDcrCertificate } from '../../src/commands/inventory/serial-dcr';
import { confirmSalesOrder } from '../../src/commands/sales/confirm-order';
import { releaseCredit } from '../../src/commands/sales/release-credit';
import { homeDispatches } from '../../src/queries/home/goods';
import { homeHeldOrders } from '../../src/queries/home/orders';
import {
  readDispatchGates,
  readOrderDispatchGates,
} from '../../src/queries/inventory/dispatch-gates';
import { readDispatchHolds } from '../../src/queries/inventory/dispatch-holds';
import { listDispatchWork } from '../../src/queries/inventory/dispatch-work';
import { listOrderViewWithoutPrices, readOrderWait } from '../../src/queries/sales/order-views';
import { getOrderWithoutPrices } from '../../src/queries/sales/orders-without-prices';
import { reservationFixture } from '../stock/reservation-fixture';
import { dispatchLinesOf, freshItem, gain, run, type ReturnsWorld } from '../stock/returns-fixture';
import { stockFixture } from '../stock/stock-fixture';

// May the goods leave, and what do they wait for? The five buyers of
// docs/runs/phase7/fu-goods-and-money.md §3, each taken through the app's own commands, and every
// place that answers: the dispatch's own page, the Dispatch list, the order (with its prices and
// without) and Home. All give one answer, which is the one Send off acts on.

const E = 3;
const HOUR = 3_600_000;
/** Above the e-way bill's threshold, for the subsidy project alone. */
const LARGE = '75000.00';
const SMALL = '1000.00';

let w: ReturnsWorld;
let accounts: Principal;
let store: Principal;
let gm: Principal;

interface Buyer {
  orderId: string;
  soNo: string;
  item: string;
  serials: readonly string[];
}

let orderSeq = 0;

/** A draft order of one item, with its stock in the hub: a farmer's, or a dealer's on credit. */
async function buyer(
  who: { farmer: true; total?: string } | { limit: string },
  panel = false,
): Promise<Buyer> {
  const total = ('total' in who ? who.total : undefined) ?? SMALL;
  const farmer = 'farmer' in who;
  const orderId = newId();
  const account = farmer ? w.f.account : newId();
  const soNo = `BUY${w.f.tag}/${String((orderSeq += 1))}`;
  const item = panel ? await dcrPanel() : await freshItem(w);
  const serials = panel ? [`BUY-${w.f.tag}-1`] : [];
  await gain(w, w.s.binA, item, '1', '10.00', serials);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      if (!farmer) {
        await tx`insert into accounts (id, type, name, created_by)
          values (${account}, 'dealer', ${`Buyers dealer ${soNo}`}, ${w.lc.id})`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${newId()}, ${account}, ${E}, ${w.lc.id}, ${w.lc.id})`;
        await tx`insert into dealer_terms (id, entity_id, account_id, credit_limit, credit_days, created_by)
          values (${newId()}, ${E}, ${account}, ${who.limit}, 30, ${accounts.id})`;
      }
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id, tier_id,
                 place_of_supply_state, supply_kind, subtotal, cgst, sgst, igst, tax_total, round_off,
                 grand_total, created_by)
        values (${orderId}, ${E}, ${soNo}, '2097-98', ${account}, ${farmer ? 'farm' : 'dealer'},
                ${farmer ? w.f.site : null}, ${farmer ? w.f.tierId : tierId('dealer')}, '08', 'intra',
                ${total}, 0, 0, 0, 0, 0, ${total}, ${w.lc.id})`;
      await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku, description,
                 unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value, cgst, sgst, igst, line_total)
        values (${newId()}, ${E}, ${orderId}, 1, ${item}, 'BUYERS', 'Buyers test line', 'nos', 1, ${total},
                '8413', ${w.f.taxRate}, 12.00, ${total}, 0, 0, 0, ${total})`;
    }),
  );
  return { orderId, soNo, item, serials };
}

/** A panel that must be made in India, whose serial numbers are checked for a subsidy. */
async function dcrPanel(): Promise<string> {
  const id = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked, is_active, is_stocked,
                                  is_dcr, almm_ref)
        values (${id}, ${`BUY-${w.f.tag}`}, ${`Buyers panel ${w.f.tag}`}, 'solar_module', '8541', 'nos', true,
                true, true, true, 'ALMM-BUYERS')`;
      await tx`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref)
        values (${newId()}, ${id}, 12.00, '2026-04-01', 'five buyers')`;
    }),
  );
  return id;
}

const confirm = ({ orderId }: Buyer) =>
  run<{ outcome: string }>(w.lc, confirmSalesOrder, { entityId: E, orderId });

/** Half on confirmation and half before dispatch, as the company's terms stand by default. */
const plan = ({ orderId }: Buyer) => run(accounts, planMilestonesByHand, { entityId: E, orderId });

const paid = ({ orderId }: Buyer) =>
  asMigrator(
    (m) => m`update payment_milestones set paid_amount = amount, state = 'paid'
              where sales_order_id = ${orderId}`,
  );

/** The order's dispatch, picked whole and ready. */
async function packed({ orderId, serials }: Buyer): Promise<string> {
  const { dispatchId } = await run<{ dispatchId: string }>(w.manager, createDispatch, {
    entityId: E,
    kind: 'delivery',
    salesOrderId: orderId,
    hubId: w.s.hub,
  });
  const [line] = await dispatchLinesOf(dispatchId);
  await run(w.manager, pickDispatch, {
    entityId: E,
    dispatchId,
    lineId: line?.id,
    ...(serials.length === 0 ? { qty: '1.000' } : { serialNos: serials }),
  });
  await run(w.manager, readyDispatch, { entityId: E, dispatchId });
  return dispatchId;
}

const as = <T>(who: Principal, read: (ctx: RequestContext) => Promise<T>): Promise<T> =>
  withRequestContext(who, { entityIds: [E] }, read);

/** Every page of what is ready to leave, for the row of this dispatch. */
async function listed(who: Principal, dispatchId: string): Promise<DispatchHold[] | undefined> {
  let cursor: string | null | undefined;
  do {
    const after = cursor;
    const page = await as(who, (ctx) =>
      listDispatchWork(ctx, {
        entityId: E,
        view: 'to_do',
        kind: 'ready',
        ...(after == null ? {} : { cursor: after }),
      }),
    );
    const row = page.items.find((r) => r.id === dispatchId);
    if (row !== undefined) return row.holds;
    cursor = page.nextCursor;
  } while (cursor !== null);
  return undefined;
}

/** What each place says of the goods, to one reader. */
async function said(who: Principal, order: Buyer, dispatchId: string) {
  const ref = { entityId: E, dispatchId };
  const gates = await as(who, (ctx) => readDispatchGates(ctx, ref));
  const { holds } = await as(who, (ctx) => readDispatchHolds(ctx, ref));
  // Home keeps a day's line short: the dispatch is moved to its front to be read there.
  await asMigrator(
    (m) => m`update dispatches set state_changed_at = '2001-01-01' where id = ${dispatchId}`,
  );
  const home = await as(who, (ctx) => homeDispatches(ctx));
  return {
    sheet: holds,
    list: await listed(who, dispatchId),
    home: home.toLeave.marks.find((m) => m.id === dispatchId)?.tone,
    // The sheet's checks, in the words of its holds.
    checks: [
      ...(gates.eway?.hold == null ? [] : [gates.eway.hold]),
      ...(gates.payment === 'open' ? ['payment_milestone_open'] : []),
      ...(gates.loan?.dispatch === 'pending' ? ['loan_gate_pending'] : []),
      ...(gates.dcr?.required === true && gates.dcr.problems.length > 0
        ? ['dcr_serials_unvalidated']
        : []),
      ...(gates.accounts ? ['accounts_to_clear'] : []),
    ],
    soNo: order.soNo,
  };
}

/** What the order says to its salesperson, and to the Inventory Manager without its prices. */
async function orderSaid({ orderId, soNo }: Buyer) {
  const ref = { entityId: E, orderId };
  const wait = await as(w.lc, (ctx) => readOrderWait(ctx, ref));
  const { payment, loan } = await as(w.lc, (ctx) => readOrderDispatchGates(ctx, ref));
  const sender = await as(w.manager, (ctx) => getOrderWithoutPrices(ctx, ref));
  const { items } = await as(w.manager, (ctx) =>
    listOrderViewWithoutPrices(ctx, { view: 'all', q: soNo, limit: 100 }),
  );
  const withoutPrices = items.find((r) => r.id === orderId)?.wait;
  expect(withoutPrices, 'the order without its prices waits for the same').toBe(wait.wait);
  return { wait: wait.wait, payment, loan: loan?.dispatch ?? null, sender: sender.waits };
}

/** What Send off itself answers: gone, or why not. */
async function sendOff(dispatchId: string): Promise<string> {
  try {
    const { state } = await run<{ state: string }>(w.manager, departDispatch, {
      entityId: E,
      dispatchId,
      vehicleNo: 'RJ14AB1234',
    });
    return state;
  } catch (e) {
    if (e instanceof DomainError) return String(e.details?.reason);
    throw e;
  }
}

/** What each reader is told of a payment and a loan: whoever may not know is sent to Accounts. */
function forStore(holds: readonly DispatchHold[]): DispatchHold[] {
  const money: DispatchHold[] = ['payment_milestone_open', 'loan_gate_pending'];
  const rest = holds.filter((h) => !money.includes(h));
  return rest.length === holds.length ? rest : [...rest, 'accounts_to_clear'];
}

/** Every place gives this answer, and Send off acts on it. */
async function expectOneAnswer(
  order: Buyer,
  dispatchId: string,
  holds: DispatchHold[],
  wait: OrderViewWait,
): Promise<void> {
  const tone = holds.length === 0 ? 'to_come' : 'late';
  const readers: [Principal, DispatchHold[]][] = [
    [w.manager, holds],
    [accounts, holds],
    [gm, holds],
    [store, forStore(holds)],
  ];
  for (const [who, told] of readers) {
    expect(await said(who, order, dispatchId), who.roleKey).toEqual({
      sheet: told,
      list: told,
      checks: told,
      home: tone,
      soNo: order.soNo,
    });
  }
  const open = holds.includes('payment_milestone_open');
  const loan = holds.includes('loan_gate_pending');
  const onOrder = await orderSaid(order);
  expect(onOrder).toMatchObject({ wait, payment: open ? 'open' : 'clear' });
  expect(onOrder.loan === 'pending').toBe(loan);
  expect(onOrder.sender).toEqual([...(open ? ['payment'] : []), ...(loan ? ['loan'] : [])]);
  if (holds.length > 0) expect(await sendOff(dispatchId)).toBe(holds[0]);
}

/** Whether Home has the order among those held for credit. */
async function heldOnHome({ orderId }: Buyer): Promise<boolean> {
  let cursor: string | null | undefined;
  do {
    const after = cursor;
    const page = await as(gm, (ctx) => homeHeldOrders(ctx, after == null ? {} : { cursor: after }));
    if (page.rows.some((r) => r.id === orderId)) return true;
    cursor = page.next;
  } while (cursor !== null);
  return false;
}

beforeAll(async () => {
  const exec = await createTestPrincipal('executive');
  const manager = await createTestPrincipal('inventory_manager', [E]);
  const lc = await createTestPrincipal('tele_caller_lc', [E]);
  accounts = await createTestPrincipal('accounts', [E]);
  store = await createTestPrincipal('store_manager', [E]);
  gm = await createTestPrincipal('general_manager', [E]);
  const s = await stockFixture(exec.id);
  const f = await reservationFixture(E, lc.id, '302091');
  w = { E, s, f, quarantine: '', surplus: '', manager, lc, exec, checker: manager, vendor: '' };
});

afterAll(async () => {
  await asMigrator(
    (m) => m`update items set archived_at = now()
              where archived_at is null and sku = ${`BUY-${w.f.tag}`}`,
  );
  await closeDb();
});

describe('whether the goods may leave has one answer everywhere', () => {
  /** Confirmed at once, held by the payment before dispatch, and gone once it is in. */
  async function wholePriceFirst(order: Buyer): Promise<void> {
    await plan(order);
    const dispatchId = await packed(order);
    expect(await heldOnHome(order)).toBe(false);
    await expectOneAnswer(order, dispatchId, ['payment_milestone_open'], 'payment');
    await paid(order);
    await expectOneAnswer(order, dispatchId, [], 'ready');
    expect(await sendOff(dispatchId)).toBe('in_transit');
  }

  it('a farmer on the standard terms: the whole price first', async () => {
    const farmer = await buyer({ farmer: true });
    expect((await confirm(farmer)).outcome).toBe('confirmed');
    await wholePriceFirst(farmer);
  });

  /** Confirmed at once, and gone at once: a dealer pays by their own days after the invoice. */
  async function goodsFirst(order: Buyer): Promise<void> {
    await plan(order);
    const dispatchId = await packed(order);
    expect(await heldOnHome(order)).toBe(false);
    await expectOneAnswer(order, dispatchId, [], 'ready');
    expect(await sendOff(dispatchId)).toBe('in_transit');
  }

  it('a farmer on the standard terms whose goods are let go: they leave, and the price is still owed', async () => {
    const farmer = await buyer({ farmer: true });
    expect((await confirm(farmer)).outcome).toBe('confirmed');
    await plan(farmer);
    const dispatchId = await packed(farmer);
    await expectOneAnswer(farmer, dispatchId, ['payment_milestone_open'], 'payment');
    const owed = () =>
      asMigrator(
        (m) => m<{ id: string; state: string; amount: string; paid: string }[]>`
          select id, state, amount::text as amount, paid_amount::text as paid from payment_milestones
           where sales_order_id = ${farmer.orderId} and due_rule = 'before_dispatch'`,
      );
    const [balance] = await owed();
    await run(w.exec, letGoMilestone, {
      entityId: E,
      milestoneId: balance?.id,
      reason: 'He pays when the pump runs',
      seen: { state: balance?.state, amount: balance?.amount, paidAmount: balance?.paid },
    });
    await expectOneAnswer(farmer, dispatchId, [], 'ready');
    expect(await sendOff(dispatchId)).toBe('in_transit');
    expect(await owed()).toEqual([{ ...balance, state: 'due' }]);
  });

  it('a dealer inside the limit: the goods first, by the dealer’s own days', async () => {
    const dealer = await buyer({ limit: '5000.00' });
    expect((await confirm(dealer)).outcome).toBe('confirmed');
    await goodsFirst(dealer);
  });

  it('a dealer over the limit: no, until an Executive releases it, then as inside it', async () => {
    const dealer = await buyer({ limit: '10.00' });
    expect((await confirm(dealer)).outcome).toBe('held');
    const waits = (wait: OrderViewWait) => ({
      wait,
      payment: null,
      loan: null,
      sender: [wait],
    });
    expect(await orderSaid(dealer)).toEqual(waits('credit'));
    expect(await heldOnHome(dealer)).toBe(true);
    await expect(packed(dealer)).rejects.toMatchObject({ code: 'conflict' });

    await run(w.exec, releaseCredit, {
      entityId: E,
      orderId: dealer.orderId,
      reason: 'An old customer who pays',
    });
    // Released is not confirmed: nothing may leave before the second press.
    expect(await orderSaid(dealer)).toEqual(waits('confirmation'));
    expect(await heldOnHome(dealer)).toBe(false);
    await expect(packed(dealer)).rejects.toMatchObject({ code: 'conflict' });
    expect((await confirm(dealer)).outcome).toBe('confirmed');
    await goodsFirst(dealer);
  });

  it('a subsidy project: the price, the loan paid out, the panels’ numbers and the e-way bill', async () => {
    const farmer = await buyer({ farmer: true, total: LARGE }, true);
    expect((await confirm(farmer)).outcome).toBe('confirmed');
    await plan(farmer);
    const { orderId } = farmer;
    const lenderId = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id, segment,
                   scheme, flow, owner_id, created_by)
          values (${newId()}, ${E}, ${`BUY${w.f.tag}/PRJ`}, '2097-98', ${orderId}, ${w.f.account}, ${w.f.site},
                  'residential_rooftop', 'pm_surya_ghar', 'surya_ghar', ${gm.id}, ${gm.id})`;
        await tx`insert into lenders (id, entity_id, name, created_by)
          values (${lenderId}, ${E}, ${`Buyers bank ${w.f.tag}`}, ${w.exec.id})`;
      }),
    );
    const loan = await run<{ id: string }>(w.exec, createCustomerLoan, {
      entityId: E,
      orderId,
      lenderId,
      amount: '60000.00',
    });
    const dispatchId = await packed(farmer);
    const held = (holds: DispatchHold[], wait: OrderViewWait) =>
      expectOneAnswer(farmer, dispatchId, holds, wait);

    const panels = 'dcr_serials_unvalidated';
    await held(
      ['eway_bill_required', 'payment_milestone_open', 'loan_gate_pending', panels],
      'payment',
    );
    await run(accounts, recordEwayBill, {
      entityId: E,
      dispatchId,
      ewbNo: String(100_000_000_000 + Math.floor(Math.random() * 899_999_999_999)),
      validFrom: new Date(Date.now() - HOUR).toISOString(),
      validUntil: new Date(Date.now() + 24 * HOUR).toISOString(),
      vehicleNo: 'RJ14AB1234',
      linkedRefType: 'challan',
      linkedRef: 'DC-BUYERS/0001',
    });
    await held(['payment_milestone_open', 'loan_gate_pending', panels], 'payment');
    await paid(farmer);
    await held(['loan_gate_pending', panels], 'loan');
    const ref = { entityId: E, loanId: loan.id };
    await run(w.exec, sanctionCustomerLoan, { ...ref, sanctionedAmount: '60000.00' });
    await held(['loan_gate_pending', panels], 'loan');
    await run(w.exec, disburseCustomerLoan, ref);
    // The panels are the dispatch's own check: its order says only that a dispatch stands ready.
    await held([panels], 'ready');
    const [serial] = await asMigrator(
      (m) => m<{ id: string }[]>`select id from serials where item_id = ${farmer.item}`,
    );
    await run(w.manager, setSerialDcrCertificate, {
      entityId: E,
      serialIds: [serial?.id],
      certificateNo: `DCR-BUYERS-${w.f.tag}`,
      reason: 'Number read from the certificate',
    });
    await held([], 'ready');
    expect(await sendOff(dispatchId)).toBe('in_transit');
  });

  it('a Store Manager is told of the payment by name where the order is their own customer’s', async () => {
    const farmer = await buyer({ farmer: true });
    await confirm(farmer);
    await plan(farmer);
    const dispatchId = await packed(farmer);
    const { soNo } = farmer;
    const told = (hold: DispatchHold) => ({
      sheet: [hold],
      list: [hold],
      checks: [hold],
      home: 'late',
      soNo,
    });
    expect(await said(store, farmer, dispatchId)).toEqual(told('accounts_to_clear'));
    await asMigrator(
      (m) => m`update account_entities set owner_id = ${store.id}
                where account_id = (select account_id from sales_orders where id = ${farmer.orderId})`,
    );
    expect(await said(store, farmer, dispatchId)).toEqual(told('payment_milestone_open'));
  });
});
