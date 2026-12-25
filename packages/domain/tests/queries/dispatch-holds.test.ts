import { newId, type DispatchHold, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  asPrincipalOn,
  closeDb,
  createTestPrincipal,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCustomerLoan } from '../../src/commands/crm/loans-create';
import { rejectCustomerLoan } from '../../src/commands/crm/loans-reject';
import { waiveLoanGates } from '../../src/commands/crm/loans-waive';
import {
  departDispatch,
  pickDispatch,
  readyDispatch,
  recordEwayBill,
} from '../../src/commands/inventory/dispatch';
import { readDispatchGates } from '../../src/queries/inventory/dispatch-gates';
import { readDispatchHolds } from '../../src/queries/inventory/dispatch-holds';
import { reservationFixture } from '../stock/reservation-fixture';
import {
  confirmedOrder,
  dispatchLinesOf,
  draftDispatch,
  freshItem,
  gain,
  run,
  type ReturnsWorld,
} from '../stock/returns-fixture';
import { stockFixture } from '../stock/stock-fixture';

// What keeps a ready dispatch from leaving, for its sheet (inventory finding 5 of the audit of
// 23-12-2026): every hold at once, the same reasons `inventory.dispatch.depart` refuses with, none
// once the gate would let it go, and to each reader only what they may know.

afterAll(closeDb);

const E = 3;
const HOUR = 3_600_000;
let w: ReturnsWorld;
let accounts: Principal;
let store: Principal;
let lenderId: string;

beforeAll(async () => {
  const exec = await createTestPrincipal('executive');
  const manager = await createTestPrincipal('inventory_manager', [E]);
  const lc = await createTestPrincipal('tele_caller_lc', [E]);
  accounts = await createTestPrincipal('accounts', [E]);
  store = await createTestPrincipal('store_manager', [E]);
  const s = await stockFixture(exec.id);
  const f = await reservationFixture(E, lc.id, '302089');
  w = { E, s, f, quarantine: '', surplus: '', manager, lc, exec, checker: manager, vendor: '' };
  lenderId = newId();
  await asMigrator(
    (m) => m`insert into lenders (id, entity_id, name, created_by)
      values (${lenderId}, ${E}, ${`Holds suite bank ${f.tag}`}, ${exec.id})`,
  );
});

/** An order of one untracked item, its dispatch picked whole and, unless told not to, ready. */
async function dispatchOf(total: string, ready = true) {
  const item = await freshItem(w);
  await gain(w, w.s.binA, item, '1', '10.00');
  const { orderId } = await confirmedOrder(w, [{ itemId: item, qty: '1', total }]);
  const dispatchId = await draftDispatch(w, orderId);
  const [line] = await dispatchLinesOf(dispatchId);
  await run(w.manager, pickDispatch, { entityId: E, dispatchId, lineId: line?.id, qty: '1.000' });
  if (ready) await run(w.manager, readyDispatch, { entityId: E, dispatchId });
  return { orderId, dispatchId };
}

const holdsFor = async (
  who: Principal,
  dispatchId: string,
  now: Date = new Date(),
): Promise<DispatchHold[]> =>
  (await asPrincipal(who, (ctx) => readDispatchHolds(ctx, { entityId: E, dispatchId }, now))).holds;

const depart = (dispatchId: string) =>
  run<{ state: string }>(w.manager, departDispatch, {
    entityId: E,
    dispatchId,
    vehicleNo: 'RJ14AB1234',
  });

const recordBill = (dispatchId: string, part: Record<string, unknown> = {}) =>
  run(accounts, recordEwayBill, {
    entityId: E,
    dispatchId,
    ewbNo: String(100_000_000_000 + Math.floor(Math.random() * 899_999_999_999)),
    validFrom: new Date(Date.now() - HOUR).toISOString(),
    validUntil: new Date(Date.now() + 24 * HOUR).toISOString(),
    vehicleNo: 'RJ14AB1234',
    linkedRefType: 'challan',
    linkedRef: 'DC-HOLDS/0001',
    ...part,
  });

/** A payment due before dispatch that is not in. */
async function balanceDue(orderId: string): Promise<void> {
  await asMigrator(
    (m) => m`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                                             paid_amount, due_rule, state, created_by)
      values (${newId()}, ${E}, ${orderId}, 2, 'balance', 'Balance', 1.00, 0, 'before_dispatch',
              'pending', ${w.lc.id})`,
  );
}

describe('what keeps a ready dispatch from leaving', () => {
  it('names the e-way bill, the payment and the loan together, each until it is settled', async () => {
    const { orderId, dispatchId } = await dispatchOf('75000.00');
    await balanceDue(orderId);
    const loan = await run<{ id: string }>(w.exec, createCustomerLoan, {
      entityId: E,
      orderId,
      lenderId,
      amount: '60000.00',
    });
    expect(await holdsFor(w.manager, dispatchId)).toEqual([
      'eway_bill_required',
      'payment_milestone_open',
      'loan_gate_pending',
    ]);
    await run(w.exec, rejectCustomerLoan, {
      entityId: E,
      loanId: loan.id,
      reason: 'Income papers short',
      seen: { state: 'applied' },
    });
    await recordBill(dispatchId);
    const left = await holdsFor(w.manager, dispatchId);
    expect(left).toEqual(['payment_milestone_open', 'loan_rejected']);
    // The command refuses with the first of them.
    await expect(depart(dispatchId)).rejects.toMatchObject({ details: { reason: left[0] } });

    await asMigrator(
      (m) => m`update payment_milestones set paid_amount = amount, state = 'paid'
                where sales_order_id = ${orderId} and seq = 2`,
    );
    await run(w.exec, waiveLoanGates, {
      entityId: E,
      loanId: loan.id,
      reason: 'The customer pays in cash',
    });
    expect(await holdsFor(w.manager, dispatchId)).toEqual([]);
    expect((await depart(dispatchId)).state).toBe('in_transit');
    // On the road nothing is asked again.
    expect(await holdsFor(w.manager, dispatchId)).toEqual([]);
  });

  it('tells a bill without its vehicle, one not valid yet and one that has lapsed', async () => {
    const { dispatchId } = await dispatchOf('75000.00');
    await recordBill(dispatchId, { vehicleNo: undefined });
    expect(await holdsFor(w.manager, dispatchId)).toEqual(['vehicle_required']);
    await recordBill(dispatchId);
    expect(await holdsFor(w.manager, dispatchId)).toEqual([]);
    expect(await holdsFor(w.manager, dispatchId, new Date(Date.now() - 2 * HOUR))).toEqual([
      'eway_bill_not_yet_valid',
    ]);
    expect(await holdsFor(w.manager, dispatchId, new Date(Date.now() + 25 * HOUR))).toEqual([
      'eway_bill_expired',
    ]);
  });

  it('names nothing for one still being picked, or below the threshold and paid', async () => {
    const draft = await dispatchOf('75000.00', false);
    expect(await holdsFor(w.manager, draft.dispatchId)).toEqual([]);
    const small = await dispatchOf('1000.00');
    expect(await holdsFor(w.manager, small.dispatchId)).toEqual([]);
  });

  it('tells each reader only the holds they may know, on both pools', async () => {
    const { orderId, dispatchId } = await dispatchOf('75000.00');
    await balanceDue(orderId);
    // Accounts read the company's payments; the Store Manager reads stock, and of the payments
    // only their own customers'.
    expect(await holdsFor(accounts, dispatchId)).toEqual([
      'eway_bill_required',
      'payment_milestone_open',
    ]);
    expect(await holdsFor(store, dispatchId)).toEqual(['eway_bill_required', 'accounts_to_clear']);
    const onReader = await asPrincipalOn(w.manager, 'app_reader', (ctx) =>
      readDispatchHolds(ctx, { entityId: E, dispatchId }),
    );
    expect(onReader).toEqual({
      dispatchId,
      holds: ['eway_bill_required', 'payment_milestone_open'],
    });
  });

  it('says on the sheet that Accounts sees to something, to who may not know what', async () => {
    const gates = (who: Principal, dispatchId: string) =>
      asPrincipal(who, (ctx) => readDispatchGates(ctx, { entityId: E, dispatchId }));
    // Before it is ready as well, so nobody packs goods that cannot go.
    const { orderId, dispatchId } = await dispatchOf('1000.00', false);
    expect(await gates(store, dispatchId)).toMatchObject({ accounts: false });
    await balanceDue(orderId);
    expect(await gates(store, dispatchId)).toMatchObject({
      accounts: true,
      payment: null,
      loan: null,
    });
    // Whoever is told what it is needs no other word for it.
    expect(await gates(w.manager, dispatchId)).toMatchObject({ accounts: false, payment: 'open' });
    expect(await gates(accounts, dispatchId)).toMatchObject({ accounts: false, payment: 'open' });
  });

  it('answers the store yes or no in SQL too, for its own companies and until the goods have left', async () => {
    const waits = (who: Principal, dispatchId: string) =>
      asPrincipal(who, async (ctx) => {
        const [row] = (await ctx.tx.execute(
          sql`select app.dispatch_waits_on_accounts(${dispatchId}::uuid) as waits`,
        )) as unknown as { waits: boolean | null }[];
        return row?.waits;
      });
    const { orderId, dispatchId } = await dispatchOf('1000.00');
    expect(await waits(store, dispatchId)).toBe(false);
    // The customer's loan alone holds it, too.
    const loan = await run<{ id: string }>(w.exec, createCustomerLoan, {
      entityId: E,
      orderId,
      lenderId,
      amount: '900.00',
    });
    expect(await waits(store, dispatchId)).toBe(true);
    const elsewhere = await createTestPrincipal('store_manager', [1]);
    const withoutStock = await createTestPrincipal('hr_admin', [E]);
    expect(await waits(elsewhere, dispatchId)).toBe(false);
    expect(await waits(withoutStock, dispatchId)).toBe(false);
    expect(await waits(store, newId())).toBe(false);
    await run(w.exec, rejectCustomerLoan, {
      entityId: E,
      loanId: loan.id,
      reason: 'Income papers short',
      seen: { state: 'applied' },
    });
    await run(w.exec, waiveLoanGates, {
      entityId: E,
      loanId: loan.id,
      reason: 'The customer pays in cash',
    });
    expect(await waits(store, dispatchId)).toBe(false);
    await depart(dispatchId);
    await balanceDue(orderId);
    expect(await waits(store, dispatchId)).toBe(false);
  });

  it('is not there for another company, and refuses one outside the request', async () => {
    const { dispatchId } = await dispatchOf('1000.00');
    const elsewhere = await createTestPrincipal('inventory_manager', [1]);
    await expect(
      asPrincipal(elsewhere, (ctx) => readDispatchHolds(ctx, { entityId: 1, dispatchId })),
    ).rejects.toMatchObject({ code: 'not_found', details: { reason: 'dispatch_missing' } });
    await expect(
      asPrincipal(elsewhere, (ctx) => readDispatchHolds(ctx, { entityId: E, dispatchId })),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});
