import {
  newId,
  type DispatchChangedDto,
  type DomainError,
  type Principal,
  type SubsidyFlowDto,
  type SubsidyScheme,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  withoutIds,
} from '@shakti/db/testing';
import { withRequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { createCustomerLoan } from '../../src/commands/crm/loans-create';
import { disburseCustomerLoan } from '../../src/commands/crm/loans-disburse';
import { rejectCustomerLoan } from '../../src/commands/crm/loans-reject';
import { sanctionCustomerLoan } from '../../src/commands/crm/loans-sanction';
import { waiveLoanGates } from '../../src/commands/crm/loans-waive';
import {
  createDispatch,
  departDispatch,
  pickDispatch,
  readyDispatch,
  recordEwayBill,
} from '../../src/commands/inventory/dispatch';
import { setSerialDcrCertificate } from '../../src/commands/inventory/serial-dcr';
import {
  approvePurchaseOrder,
  createPurchaseOrder,
  sendPurchaseOrder,
} from '../../src/commands/procurement/orders';
import { postGoodsReceipt } from '../../src/commands/procurement/receipts';
import { deliverSubsidyMaterial, openSubsidy } from '../../src/commands/projects/subsidy-flow';
import { confirmSalesOrder } from '../../src/commands/sales/confirm-order';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import {
  readDispatchGates,
  readOrderDispatchGates,
} from '../../src/queries/inventory/dispatch-gates';
import { getOrderWithoutPrices } from '../../src/queries/sales/orders-without-prices';
import { dcrSerialCheck, type DcrLine } from '../../src/sizing/dcr-serials';
import { stockMove } from '../../src/stock/move';
import { WORKSHOP_DEFAULTS } from '../../src/workshop-defaults';
import { orderSeen, receivedSeen } from '../fixtures/seen';
import { reservationFixture, type ReservationFixture } from '../stock/reservation-fixture';
import { stockFixture, type StockFixture } from '../stock/stock-fixture';

afterAll(closeDb);

/**
 * J8 (docs/03-roadmap-appendix/phase4.md §8.1, PRD PRJ-02 and CRM-08): a delivery waits for the
 * order's loan and a DCR project's dispatch for its panels' serials, by the command as by the
 * definer; D2's own gates still hold; `material.delivered` checks the serials that went out; the
 * receipt records a DCR line's certificate number; and the correction is people's, of the
 * company, recorded with the number before and after. The SQL rule answers the TypeScript rule's
 * cases.
 */

const E = 3;
const PIN = '302087';
const HOUR = 3_600_000;
let s: StockFixture;
let f: ReservationFixture;
let exec: Principal;
let manager: Principal;
let managerOther: Principal;
let checker: Principal;
let pm: Principal;
let lc: Principal;

function run<T = DispatchChangedDto>(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ) as Promise<T>;
}

let itemSeq = 0;

/** A solar module of this run: DCR or not, with an ALMM reference or none, tracked or not. */
async function module(
  facts: { isDcr?: boolean; almmRef?: string | null; tracked?: boolean } = {},
): Promise<string> {
  const id = newId();
  itemSeq += 1;
  await asMigrator(
    (m) => m`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked, is_active,
                                is_stocked, is_dcr, almm_ref)
      values (${id}, ${`J8-${f.tag}-${String(itemSeq)}`}, ${`DCR panel ${f.tag} ${String(itemSeq)}`},
              'solar_module', '8541', 'nos', ${facts.tracked ?? true}, true, true,
              ${facts.isDcr ?? true}, ${facts.almmRef === undefined ? 'ALMM-J8-SUITE' : facts.almmRef})`,
  );
  await asMigrator(
    (m) => m`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref)
      values (${newId()}, ${id}, 12.00, '2026-04-01', 'J8 suite')`,
  );
  return id;
}

/** Serials of the item into the hub's first storage bin. */
async function gain(itemId: string, serialNos: readonly string[]): Promise<void> {
  await asPrincipal(manager, ({ tx }) =>
    stockMove(
      tx,
      serialNos.map((serialNo) => ({
        reason: 'adjust_gain' as const,
        entityId: E,
        itemId,
        toBinId: s.binA,
        qty: '1',
        serialNo,
        unitCost: null,
      })),
    ),
  );
}

/** A quantity of an untracked item, at a cost, so a transfer of it has a value. */
async function gainQty(itemId: string, qty: string): Promise<void> {
  await asPrincipal(manager, ({ tx }) =>
    stockMove(tx, [
      { reason: 'adjust_gain', entityId: E, itemId, toBinId: s.binA, qty, unitCost: '10.00' },
    ]),
  );
}

let orderSeq = 0;

/**
 * A confirmed order of the fixture's customer with the lines given, below the e-way bill
 * threshold, its payment taken on confirmation so FN1's gate is clear.
 */
async function confirmedOrder(
  lines: readonly { itemId: string; qty: string; total: string }[],
): Promise<string> {
  const orderId = newId();
  const seq = (orderSeq += 1);
  const grand = lines.reduce((sum, l) => sum + Number(l.total), 0).toFixed(2);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id, tier_id,
                 place_of_supply_state, supply_kind, subtotal, cgst, sgst, igst, tax_total, round_off,
                 grand_total, created_by)
        values (${orderId}, ${E}, ${`J8${f.tag}/${String(seq)}`}, '2098-99', ${f.account}, 'farm',
                ${f.site}, ${f.tierId}, '08', 'intra', ${grand}, 0, 0, 0, 0, 0, ${grand}, ${lc.id})`;
      for (const [i, line] of lines.entries()) {
        await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku,
                   description, unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value, cgst,
                   sgst, igst, line_total)
          values (${newId()}, ${E}, ${orderId}, ${i + 1}, ${line.itemId}, ${`JL-${f.tag}`},
                  'J8 test line', 'nos', ${line.qty}, 0, '8541', ${f.taxRate}, 12.00,
                  ${line.total}, 0, 0, 0, ${line.total})`;
      }
    }),
  );
  const out = await run<{ outcome: string }>(lc, confirmSalesOrder, { entityId: E, orderId });
  expect(out.outcome).toBe('confirmed');
  await asMigrator(
    (m) => m`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                                             paid_amount, due_rule, state, created_by)
      values (${newId()}, ${E}, ${orderId}, 1, 'advance', 'Advance', ${grand}, ${grand},
              'on_confirmation', 'paid', ${lc.id})`,
  );
  return orderId;
}

let projectSeq = 0;

/** A live project of the order under the scheme, the Project Manager its owner. */
async function project(orderId: string, scheme: SubsidyScheme): Promise<string> {
  const id = newId();
  projectSeq += 1;
  await asMigrator(
    (
      m,
    ) => m`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
               segment, scheme, flow, owner_id, created_by)
      values (${id}, ${E}, ${`J8${f.tag}/PRJ/${String(projectSeq)}`}, '2098-99', ${orderId}, ${f.account},
              ${f.site}, 'residential_rooftop', ${scheme},
              ${scheme === 'pm_surya_ghar' ? 'surya_ghar' : 'standard'}, ${pm.id}, ${pm.id})`,
  );
  return id;
}

/** The order's dispatch from the hub, every line picked (by serial for a tracked item) and ready. */
async function readyDispatchOf(
  orderId: string,
  picks: Record<string, readonly string[] | string>,
): Promise<string> {
  const made = await run(manager, createDispatch, {
    entityId: E,
    kind: 'delivery',
    salesOrderId: orderId,
    hubId: s.hub,
  });
  const lines = await asMigrator(
    (m) => m<{ id: string; itemId: string }[]>`
      select id, item_id as "itemId" from dispatch_lines where dispatch_id = ${made.dispatchId}
       order by position`,
  );
  for (const line of lines) {
    const pick = picks[line.itemId];
    if (pick === undefined) continue;
    await run(manager, pickDispatch, {
      entityId: E,
      dispatchId: made.dispatchId,
      lineId: line.id,
      ...(typeof pick === 'string' ? { qty: pick } : { serialNos: pick }),
    });
  }
  await run(manager, readyDispatch, { entityId: E, dispatchId: made.dispatchId });
  return made.dispatchId;
}

const depart = (dispatchId: string, who: Principal = manager) =>
  run(who, departDispatch, { entityId: E, dispatchId });

/** The definer called directly, as a person's own transaction would. */
const departDirect = (dispatchId: string) =>
  asPrincipal(manager, ({ tx }) =>
    tx.execute(sql`select app.dispatch_depart(${dispatchId}::uuid, null, null, null)`),
  );

function constraintOf(e: unknown): string | undefined {
  const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
  return (cause as { constraint_name?: string }).constraint_name;
}

async function directRefusal(dispatchId: string): Promise<string | undefined> {
  try {
    await departDirect(dispatchId);
    return undefined;
  } catch (e) {
    return constraintOf(e);
  }
}

async function dispatchState(id: string): Promise<string | undefined> {
  const [row] = await asMigrator(
    (m) => m<{ state: string }[]>`select state from dispatches where id = ${id}`,
  );
  return row?.state;
}

const setCertificate = (who: Principal, serialIds: string[], certificateNo: string, entityId = E) =>
  run<{ changed: string[] }>(who, setSerialDcrCertificate, {
    entityId,
    serialIds,
    certificateNo,
    reason: 'Number read again from the certificate',
  });

async function serialIdsOf(itemId: string): Promise<Map<string, string>> {
  const rows = await asMigrator(
    (m) => m<{ id: string; serialNo: string }[]>`
      select id, serial_no as "serialNo" from serials where item_id = ${itemId}`,
  );
  return new Map(rows.map((r) => [r.serialNo, r.id]));
}

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  manager = await createTestPrincipal('inventory_manager', [E]);
  managerOther = await createTestPrincipal('inventory_manager', [1]);
  checker = await createTestPrincipal('inventory_manager', [E]);
  pm = await createTestPrincipal('project_manager', [E]);
  lc = await createTestPrincipal('tele_caller_lc', [E]);
  s = await stockFixture(exec.id);
  f = await reservationFixture(E, lc.id, PIN);
});

// The run's own items leave the catalogue once it is done.
afterAll(async () => {
  await asMigrator(
    (m) => m`update items set archived_at = now()
              where archived_at is null and sku like ${`J8-${f.tag}-%`}`,
  );
});

describe('the dispatch waits for the order’s loan (CRM-08)', () => {
  let item: string;
  let lenderId: string;
  beforeAll(async () => {
    item = await module({ isDcr: false, tracked: false });
    lenderId = newId();
    await asMigrator(
      (m) => m`insert into lenders (id, entity_id, name, created_by)
        values (${lenderId}, ${E}, ${`J8 suite bank ${f.tag}`}, ${exec.id})`,
    );
  });

  async function loanOrder(): Promise<{ orderId: string; dispatchId: string; loanId: string }> {
    await gainQty(item, '1');
    const orderId = await confirmedOrder([{ itemId: item, qty: '1', total: '1000.00' }]);
    const loan = await run<{ id: string }>(exec, createCustomerLoan, {
      entityId: E,
      orderId,
      lenderId,
      amount: '150000.00',
    });
    const dispatchId = await readyDispatchOf(orderId, { [item]: '1.000' });
    return { orderId, dispatchId, loanId: loan.id };
  }

  it('is refused while the loan is applied for or sanctioned, and leaves after the payout', async () => {
    const { dispatchId, loanId } = await loanOrder();
    await expect(depart(dispatchId)).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'loan_gate_pending' },
    });
    expect(await directRefusal(dispatchId)).toBe('loan_gate_pending');
    await run(exec, sanctionCustomerLoan, { entityId: E, loanId, sanctionedAmount: '150000.00' });
    await expect(depart(dispatchId)).rejects.toMatchObject({
      details: { reason: 'loan_gate_pending' },
    });
    // The sheet tells the state and the answer only: no amount, lender or reference.
    const gates = await asPrincipal(manager, (ctx) =>
      readDispatchGates(ctx, { entityId: E, dispatchId }),
    );
    expect(gates.loan).toEqual({ dispatch: 'pending', loanState: 'sanctioned', reason: null });
    expect(withoutIds(gates)).not.toMatch(/150000|J8 suite bank|lender/i);
    await run(exec, disburseCustomerLoan, { entityId: E, loanId });
    const out = await depart(dispatchId);
    expect(out.state).toBe('in_transit');
  });

  it('is held after a turn-down until the loan is waived', async () => {
    const { dispatchId, loanId } = await loanOrder();
    await run(exec, rejectCustomerLoan, {
      entityId: E,
      loanId,
      reason: 'Income papers short',
      seen: { state: 'applied' },
    });
    await expect(depart(dispatchId)).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'loan_rejected' },
    });
    expect(await directRefusal(dispatchId)).toBe('loan_rejected');
    await run(exec, waiveLoanGates, { entityId: E, loanId, reason: 'The customer pays in cash' });
    expect((await depart(dispatchId)).state).toBe('in_transit');
  });
});

describe('D2’s own gates still hold', () => {
  it('the e-way bill above the threshold, the payment due before dispatch, and a transfer departs', async () => {
    const item = await module({ isDcr: false, tracked: false });
    await gainQty(item, '1');
    const orderId = await confirmedOrder([{ itemId: item, qty: '1', total: '75000.00' }]);
    const dispatchId = await readyDispatchOf(orderId, { [item]: '1.000' });
    await expect(depart(dispatchId)).rejects.toMatchObject({
      details: { reason: 'eway_bill_required' },
    });
    await run(manager, recordEwayBill, {
      entityId: E,
      dispatchId,
      ewbNo: String(100_000_000_000 + Math.floor(Math.random() * 899_999_999_999)),
      validFrom: new Date(Date.now() - HOUR).toISOString(),
      validUntil: new Date(Date.now() + 24 * HOUR).toISOString(),
      vehicleNo: 'RJ14AB1234',
      linkedRefType: 'challan',
      linkedRef: 'DC-J8/0001',
    });
    // A payment due before dispatch is open.
    await asMigrator(
      (
        m,
      ) => m`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                                               paid_amount, due_rule, state, created_by)
        values (${newId()}, ${E}, ${orderId}, 2, 'balance', 'Balance', 1.00, 0,
                'before_dispatch', 'pending', ${lc.id})`,
    );
    await expect(depart(dispatchId)).rejects.toMatchObject({
      details: { reason: 'payment_milestone_open' },
    });
    await asMigrator(
      (m) => m`update payment_milestones set paid_amount = amount, state = 'paid'
                where sales_order_id = ${orderId} and seq = 2`,
    );
    expect((await depart(dispatchId)).state).toBe('in_transit');

    // A transfer has no order: neither the loan nor the panels are asked. The other hub takes
    // goods in through its receiving bin.
    await asMigrator(
      (m) => m`insert into bins (id, warehouse_id, code, kind, created_by) values
        (${newId()}, ${s.otherHub}, 'RECEIVING', 'receiving', ${exec.id}),
        (${newId()}, ${s.otherHub}, 'DISPATCH', 'dispatch', ${exec.id})`,
    );
    const panel = await module({ isDcr: false, almmRef: null, tracked: false });
    await gainQty(panel, '2');
    const transfer = await run(manager, createDispatch, {
      entityId: E,
      kind: 'transfer',
      hubId: s.hub,
      toHubId: s.otherHub,
      lines: [{ itemId: panel, qty: '2.000' }],
    });
    const [line] = await asMigrator(
      (m) =>
        m<
          { id: string }[]
        >`select id from dispatch_lines where dispatch_id = ${transfer.dispatchId}`,
    );
    await run(manager, pickDispatch, {
      entityId: E,
      dispatchId: transfer.dispatchId,
      lineId: line?.id,
      qty: '2.000',
    });
    await run(manager, readyDispatch, { entityId: E, dispatchId: transfer.dispatchId });
    expect(
      await asPrincipal(manager, (ctx) =>
        readDispatchGates(ctx, { entityId: E, dispatchId: transfer.dispatchId }),
      ),
    ).toMatchObject({ eway: { hold: null }, payment: null, loan: null });
    expect((await depart(transfer.dispatchId)).state).toBe('in_transit');
  });
});

describe('every reason a dispatch waits is named before Send off', () => {
  const sheet = (dispatchId: string, who: Principal = manager) =>
    asPrincipal(who, (ctx) => readDispatchGates(ctx, { entityId: E, dispatchId }));
  /** Asked by a dispatcher who reads the order, as the Project Manager does. */
  const orderGates = (orderId: string, who: Principal = pm) =>
    asPrincipal(who, (ctx) => readOrderDispatchGates(ctx, { entityId: E, orderId }));
  /** What the Inventory Manager is told instead, with the order they open without its prices. */
  const waitsOf = async (orderId: string) =>
    (await asPrincipal(manager, (ctx) => getOrderWithoutPrices(ctx, { entityId: E, orderId })))
      .waits;

  /** The order's balance, due before its dispatch. */
  const balanceDue = (orderId: string, amount: string) =>
    asMigrator(
      (
        m,
      ) => m`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                                             paid_amount, due_rule, state, created_by)
        values (${newId()}, ${E}, ${orderId}, 2, 'balance', 'Balance', ${amount}, 0,
                'before_dispatch', 'pending', ${lc.id})`,
    );
  const balancePaid = (orderId: string) =>
    asMigrator(
      (m) => m`update payment_milestones set paid_amount = amount, state = 'paid'
                where sales_order_id = ${orderId} and seq = 2`,
    );

  it('the payment, on the order before a dispatch is made and on the dispatch before it is picked', async () => {
    const item = await module({ isDcr: false, tracked: false });
    await gainQty(item, '1');
    const orderId = await confirmedOrder([{ itemId: item, qty: '1', total: '4321.00' }]);
    await balanceDue(orderId, '1234.56');

    // The warehouse holds no finance.read: it learns that a payment is due, never how much.
    const none = { dispatch: 'none', loanState: null, reason: null };
    expect(await orderGates(orderId)).toEqual({
      entityId: E,
      orderId,
      payment: 'open',
      loan: none,
    });
    expect(await waitsOf(orderId)).toEqual(['payment']);
    const { dispatchId } = await run(manager, createDispatch, {
      entityId: E,
      kind: 'delivery',
      salesOrderId: orderId,
      hubId: s.hub,
    });
    expect(await dispatchState(dispatchId)).toBe('draft');
    const waiting = await sheet(dispatchId);
    expect(waiting).toMatchObject({ payment: 'open', loan: none, eway: null });
    expect(withoutIds([waiting, await orderGates(orderId)])).not.toMatch(/1234|4321|amount/i);
    const onReader = await withRequestContext(
      manager,
      {},
      async (ctx) => [
        await readDispatchGates(ctx, { entityId: E, dispatchId }),
        (await getOrderWithoutPrices(ctx, { entityId: E, orderId })).waits,
      ],
      { reader: true },
    );
    expect(onReader).toEqual([waiting, ['payment']]);
    const orderOnReader = await withRequestContext(
      pm,
      {},
      (ctx) => readOrderDispatchGates(ctx, { entityId: E, orderId }),
      { reader: true },
    );
    expect(orderOnReader).toEqual(await orderGates(orderId));

    await balancePaid(orderId);
    expect((await orderGates(orderId)).payment).toBe('clear');
    expect(await waitsOf(orderId)).toEqual([]);
    expect((await sheet(dispatchId)).payment).toBe('clear');
  });

  it('the e-way bill of a ready dispatch, as Send off then refuses it, and nothing once it left', async () => {
    const item = await module({ isDcr: false, tracked: false });
    await gainQty(item, '1');
    const orderId = await confirmedOrder([{ itemId: item, qty: '1', total: '75000.00' }]);
    const dispatchId = await readyDispatchOf(orderId, { [item]: '1.000' });
    const bill = (validFrom: number, validUntil: number, vehicleNo?: string) =>
      run(manager, recordEwayBill, {
        entityId: E,
        dispatchId,
        ewbNo: String(100_000_000_000 + Math.floor(Math.random() * 899_999_999_999)),
        validFrom: new Date(Date.now() + validFrom * HOUR).toISOString(),
        validUntil: new Date(Date.now() + validUntil * HOUR).toISOString(),
        ...(vehicleNo === undefined ? {} : { vehicleNo }),
        linkedRefType: 'challan',
        linkedRef: 'DC-J8/0002',
      });
    const heldBy = async (hold: string) => {
      expect((await sheet(dispatchId)).eway).toEqual({ hold });
      await expect(depart(dispatchId)).rejects.toMatchObject({ details: { reason: hold } });
    };
    await heldBy('eway_bill_required');
    await bill(-1, 24);
    await heldBy('vehicle_required');
    await bill(2, 24, 'RJ14AB1234');
    await heldBy('eway_bill_not_yet_valid');
    await bill(-1, 24, 'RJ14AB1234');
    expect((await sheet(dispatchId)).eway).toEqual({ hold: null });
    // Two reasons at once are both named, though Send off names one at a time.
    await balanceDue(orderId, '1.00');
    const lapsed = await asPrincipal(manager, (ctx) =>
      readDispatchGates(ctx, { entityId: E, dispatchId }, new Date(Date.now() + 25 * HOUR)),
    );
    expect(lapsed).toMatchObject({ eway: { hold: 'eway_bill_expired' }, payment: 'open' });

    await balancePaid(orderId);
    expect((await depart(dispatchId)).state).toBe('in_transit');
    expect(await sheet(dispatchId)).toMatchObject({ eway: null, payment: null });
    // The whole order is on the road: it has nothing left to send, so nothing waits.
    await asMigrator((m) => m`update sales_orders set state = 'dispatched' where id = ${orderId}`);
    expect(await orderGates(orderId)).toMatchObject({ payment: null, loan: null });
    expect(await waitsOf(orderId)).toEqual([]);
  });

  it('with a way to the order only for a reader of it: with its lead, or with its dealer and the leads', async () => {
    const item = await module({ isDcr: false, tracked: false });
    await gainQty(item, '1');
    const orderId = await confirmedOrder([{ itemId: item, qty: '1', total: '500.00' }]);
    const { dispatchId } = await run(manager, createDispatch, {
      entityId: E,
      kind: 'delivery',
      salesOrderId: orderId,
      hubId: s.hub,
    });
    // The Inventory Manager, who reads no lead, opens it without its prices, which has no loan to open.
    expect((await sheet(dispatchId)).orderReadable).toBe(false);
    expect((await sheet(dispatchId, pm)).orderReadable).toBe(true);

    const [lead, quote, priceList] = [newId(), newId(), newId()];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into opportunities (id, entity_id, account_id, site_id, pipeline_id, stage_id,
                   owner_id, team_id, created_by)
          select ${lead}, ae.entity_id, ae.account_id, ${f.site}, st.pipeline_id, st.id, ae.owner_id,
                 ae.team_id, ${lc.id}
            from account_entities ae
            join lateral (select id, pipeline_id from pipeline_stages
                           where kind = 'open' order by position, id limit 1) st on true
           where ae.account_id = ${f.account} and ae.entity_id = ${E}`;
        // A price list of its own, so another suite's can be taken away with this quote left behind.
        await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
          select ${priceList}, ${f.tierId}, ${E}, coalesce(max(version), 9400) + 1, '2090-01-01', now()
            from price_lists`;
        await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, site_id,
                   tier_id, price_list_id, scheme, place_of_supply_state, supply_kind, valid_until,
                   subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
          values (${quote}, ${E}, ${`J8${f.tag}/Q/1`}, '2098-99', ${lead}, ${f.account}, ${f.site},
                  ${f.tierId}, ${priceList}, 'none', '08', 'intra',
                  now() + interval '15 days', 0, 0, 0, 0, 0, 0, 0, ${lc.id})`;
        await tx`update sales_orders set quote_id = ${quote}, opportunity_id = ${lead}
                  where id = ${orderId}`;
      }),
    );
    // The warehouse still learns what the dispatch waits for, and is offered no order to open.
    expect(await sheet(dispatchId)).toMatchObject({
      salesOrderId: orderId,
      orderReadable: false,
      payment: 'clear',
    });
    await expect(orderGates(orderId, manager)).rejects.toMatchObject({ code: 'not_found' });
    expect((await sheet(dispatchId, pm)).orderReadable).toBe(true);
    expect((await sheet(dispatchId, exec)).orderReadable).toBe(true);
  });

  it('only to those who may know: each role, and another company', async () => {
    const item = await module({ isDcr: false, tracked: false });
    await gainQty(item, '1');
    const orderId = await confirmedOrder([{ itemId: item, qty: '1', total: '900.00' }]);
    await balanceDue(orderId, '800.00');
    const { dispatchId } = await run(manager, createDispatch, {
      entityId: E,
      kind: 'delivery',
      salesOrderId: orderId,
      hubId: s.hub,
    });
    const store = await createTestPrincipal('store_manager', [E]);
    const accounts = await createTestPrincipal('accounts', [E]);
    const otherLc = await createTestPrincipal('tele_caller_lc', [E]);
    // A dispatcher, and a reader of the order's payments, are answered on both.
    for (const who of [manager, pm, exec, accounts]) {
      expect((await sheet(dispatchId, who)).payment, who.roleKey).toBe('open');
    }
    for (const who of [pm, exec, accounts]) {
      expect((await orderGates(orderId, who)).payment, who.roleKey).toBe('open');
    }
    // The Inventory Manager does not read the order itself, and is told with its other form.
    await expect(orderGates(orderId, manager)).rejects.toMatchObject({ code: 'not_found' });
    expect(await waitsOf(orderId)).toEqual(['payment']);
    expect((await orderGates(orderId, lc)).payment).toBe('open');
    // The Store Manager reads the stock and its dispatch, and neither payments nor dispatches it.
    expect(await sheet(dispatchId, store)).toMatchObject({ payment: null, eway: null });
    // Once the customer is theirs they read the order, and learn that a payment is awaited: yes or
    // no, never how much.
    const ownedBy = (owner: string) =>
      asMigrator(
        (m) => m`update account_entities set owner_id = ${owner}
                  where account_id = ${f.account} and entity_id = ${E}`,
      );
    await ownedBy(store.id);
    try {
      expect(await sheet(dispatchId, store)).toMatchObject({ payment: 'open' });
      const told = await orderGates(orderId, store);
      expect(told.payment).toBe('open');
      expect(JSON.stringify(told)).not.toContain('800');
    } finally {
      await ownedBy(lc.id);
    }
    // Another caller's customer, and another company's warehouse, are answered nothing.
    await expect(orderGates(orderId, otherLc)).rejects.toMatchObject({
      code: 'not_found',
      details: { reason: 'order_missing' },
    });
    await expect(orderGates(orderId, managerOther)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      asPrincipal(managerOther, (ctx) => readOrderDispatchGates(ctx, { entityId: 1, orderId })),
    ).rejects.toMatchObject({ code: 'not_found' });
    await expect(sheet(dispatchId, managerOther)).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('a DCR project’s dispatch waits for its panels (PRJ-02)', () => {
  it('is refused for a serial without its certificate, by the command and the definer, and leaves once recorded', async () => {
    const panel = await module();
    const numbers = [`J8-${f.tag}-A1`, `J8-${f.tag}-A2`];
    await gain(panel, numbers);
    const orderId = await confirmedOrder([{ itemId: panel, qty: '2', total: '2000.00' }]);
    await project(orderId, 'pm_surya_ghar');
    const dispatchId = await readyDispatchOf(orderId, { [panel]: numbers });

    const refused = depart(dispatchId);
    await expect(refused).rejects.toMatchObject({
      code: 'conflict',
      details: {
        reason: 'dcr_serials_unvalidated',
        problems: numbers.map((serialNo) => ({
          reason: 'dcr_certificate_missing',
          itemId: panel,
          serialNo,
        })),
      },
    });
    expect(await directRefusal(dispatchId)).toBe('dcr_serials_unvalidated');
    expect(await dispatchState(dispatchId)).toBe('ready');

    const gates = await asPrincipal(manager, (ctx) =>
      readDispatchGates(ctx, { entityId: E, dispatchId }),
    );
    expect(gates.dcr?.required).toBe(true);
    expect(gates.dcr?.problems.map((p) => p.serialNo)).toEqual(numbers);
    // On the read-only pool too.
    const onReader = await withRequestContext(
      manager,
      {},
      (ctx) => readDispatchGates(ctx, { entityId: E, dispatchId }),
      { reader: true },
    );
    expect(onReader).toEqual(gates);

    const ids = await serialIdsOf(panel);
    await setCertificate(manager, [ids.get(numbers[0] ?? '') ?? ''], 'DCR/J8/2026/001');
    await expect(depart(dispatchId)).rejects.toMatchObject({
      details: { problems: [{ serialNo: numbers[1] }] },
    });
    await setCertificate(manager, [...ids.values()], 'DCR/J8/2026/001');
    expect((await depart(dispatchId)).state).toBe('in_transit');
    const stamped = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from serials
         where item_id = ${panel} and dcr_validated_at is not null`,
    );
    expect(stamped[0]?.n).toBe(2);
  });

  it('refuses a panel that is not DCR, has no ALMM reference or is not tracked', async () => {
    for (const [facts, reason] of [
      [{ isDcr: false }, 'dcr_module_not_dcr'],
      [{ almmRef: null }, 'dcr_almm_missing'],
      [{ tracked: false }, 'dcr_module_untracked'],
    ] as const) {
      const panel = await module(facts);
      const tracked = !('tracked' in facts);
      if (tracked) await gain(panel, [`J8-${f.tag}-${reason}`]);
      else await gainQty(panel, '1');
      const orderId = await confirmedOrder([{ itemId: panel, qty: '1', total: '1000.00' }]);
      await project(orderId, 'pm_kusum');
      const dispatchId = await readyDispatchOf(orderId, {
        [panel]: tracked ? [`J8-${f.tag}-${reason}`] : '1.000',
      });
      const refused = (await depart(dispatchId).then(
        () => undefined,
        (e: unknown) => e,
      )) as { details?: { reason?: string; problems?: { reason: string }[] } } | undefined;
      expect(refused?.details?.reason).toBe('dcr_serials_unvalidated');
      // A DCR serial without its number is named too; the line's own reason always.
      expect(refused?.details?.problems?.map((p) => p.reason)).toContain(reason);
    }
  });
});

describe('projects.subsidy.material.deliver checks the serials that went out', () => {
  /** The project's subsidy flow, opened and moved on to `material` as the migrator. */
  async function atMaterial(orderId: string): Promise<string> {
    const projectId = await project(orderId, 'pm_surya_ghar');
    await run(pm, openSubsidy, { entityId: E, projectId });
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update subsidy_applications set state = 'material' where project_id = ${projectId}`;
      }),
    );
    return projectId;
  }

  const deliver = (projectId: string) =>
    run<SubsidyFlowDto>(pm, deliverSubsidyMaterial, { entityId: E, projectId });

  it('is refused while no module serial of the order has gone out', async () => {
    const panel = await module();
    await gain(panel, [`J8-${f.tag}-N1`]);
    const orderId = await confirmedOrder([{ itemId: panel, qty: '1', total: '1000.00' }]);
    const projectId = await atMaterial(orderId);
    // Its own reason and sentence, not the unchecked serials' (review finding 2).
    const refused = await deliver(projectId).catch((e: unknown) => e);
    expect(refused).toMatchObject({ code: 'conflict', details: { reason: 'dcr_serials_none' } });
    expect((refused as DomainError).details).not.toHaveProperty('problems');
    // A ready dispatch has not gone out.
    await readyDispatchOf(orderId, { [panel]: [`J8-${f.tag}-N1`] });
    await expect(deliver(projectId)).rejects.toMatchObject({
      details: { reason: 'dcr_serials_none' },
    });
  });

  it('is refused with a serial missing its number, and passes once every one is valid', async () => {
    const panel = await module();
    const number = `J8-${f.tag}-M1`;
    await gain(panel, [number]);
    // The material left before the order's project was made, so its dispatch was not held.
    const orderId = await confirmedOrder([{ itemId: panel, qty: '1', total: '1000.00' }]);
    const dispatchId = await readyDispatchOf(orderId, { [panel]: [number] });
    expect((await depart(dispatchId)).state).toBe('in_transit');
    const projectId = await atMaterial(orderId);
    await expect(deliver(projectId)).rejects.toMatchObject({
      code: 'conflict',
      details: {
        reason: 'dcr_serials_unvalidated',
        problems: [{ reason: 'dcr_certificate_missing', itemId: panel, serialNo: number }],
      },
    });
    const ids = await serialIdsOf(panel);
    await setCertificate(manager, [...ids.values()], 'DCR/J8/2026/002');
    expect((await deliver(projectId)).stage).toBe('installation');
  });
});

describe('the receipt records a DCR line’s certificate number', () => {
  let vendor: string;
  beforeAll(async () => {
    vendor = newId();
    await asMigrator(
      (m) => m`insert into vendors (id, name, state_code, created_by)
        values (${vendor}, ${`J8 vendor ${f.tag}`}, '08', ${manager.id})`,
    );
  });

  async function sentOrder(lines: unknown[]): Promise<{ id: string }> {
    const po = await run<{ id: string }>(manager, createPurchaseOrder, {
      entityId: E,
      vendorId: vendor,
      deliverToWarehouseId: s.hub,
      lines,
    });
    await run(checker, approvePurchaseOrder, await orderSeen(checker, po.id));
    return run<{ id: string }>(manager, sendPurchaseOrder, {
      purchaseOrderId: po.id,
      via: 'by_hand',
    });
  }

  it('writes the number on every serial of a DCR line, and refuses one on a line that is not DCR', async () => {
    const panel = await module();
    const plain = await module({ isDcr: false });
    const po = await sentOrder([
      { itemId: panel, qty: '2', rate: '900' },
      { itemId: plain, qty: '1', rate: '900' },
    ]);
    const lines = Object.fromEntries(
      (
        await asMigrator(
          (m) => m<{ id: string; itemId: string }[]>`
            select id, item_id as "itemId" from po_lines where po_id = ${po.id}`,
        )
      ).map((l) => [l.itemId, l.id]),
    );
    await expect(
      run(manager, postGoodsReceipt, {
        purchaseOrderId: po.id,
        seen: await receivedSeen(po.id),
        lines: [
          {
            poLineId: lines[plain],
            qty: '1',
            serialNos: [`J8-${f.tag}-P1`],
            dcrCertificateNo: 'DCR/J8/2026/003',
          },
        ],
      }),
    ).rejects.toMatchObject({ details: { reason: 'dcr_certificate_not_dcr_item' } });
    await run(manager, postGoodsReceipt, {
      purchaseOrderId: po.id,
      seen: await receivedSeen(po.id),
      lines: [
        {
          poLineId: lines[panel],
          qty: '2',
          serialNos: [`J8-${f.tag}-R1`, `J8-${f.tag}-R2`],
          dcrCertificateNo: '  DCR/J8/2026/003 ',
        },
        { poLineId: lines[plain], qty: '1', serialNos: [`J8-${f.tag}-P1`] },
      ],
    });
    const rows = await asMigrator(
      (m) => m<{ serialNo: string; no: string | null }[]>`
        select serial_no as "serialNo", dcr_certificate_no as no from serials
         where item_id in (${panel}, ${plain}) order by serial_no`,
    );
    expect(rows).toEqual([
      { serialNo: `J8-${f.tag}-P1`, no: null },
      { serialNo: `J8-${f.tag}-R1`, no: 'DCR/J8/2026/003' },
      { serialNo: `J8-${f.tag}-R2`, no: 'DCR/J8/2026/003' },
    ]);
  });

  it('app.serial_dcr_receipt() takes only the caller’s own receipt, and only serials without a number', async () => {
    const panel = await module();
    const po = await sentOrder([{ itemId: panel, qty: '2', rate: '900' }]);
    const [poLine] = await asMigrator(
      (m) => m<{ id: string }[]>`select id from po_lines where po_id = ${po.id}`,
    );
    const receipt = await run<{ id: string }>(manager, postGoodsReceipt, {
      purchaseOrderId: po.id,
      seen: await receivedSeen(po.id),
      lines: [{ poLineId: poLine?.id, qty: '2', serialNos: [`J8-${f.tag}-S1`, `J8-${f.tag}-S2`] }],
    });
    const [line] = await asMigrator(
      (m) =>
        m<{ id: string }[]>`select id from goods_receipt_lines where receipt_id = ${receipt.id}`,
    );
    const ids = await serialIdsOf(panel);
    await setCertificate(manager, [ids.get(`J8-${f.tag}-S1`) ?? ''], 'DCR/J8/2026/004');
    const call = (who: Principal) =>
      asPrincipal(who, ({ tx }) =>
        tx.execute(
          sql`select app.serial_dcr_receipt(${receipt.id}::uuid,
                     ${JSON.stringify({ [line?.id ?? '']: 'DCR/J8/2026/005' })}::jsonb) as ids`,
        ),
      );
    // Another Inventory Manager of the company did not receive it.
    await expect(call(checker)).rejects.toMatchObject({
      cause: { code: '42501', message: 'the receipt is not one the caller posted' },
    });
    const [written] = (await call(manager)) as unknown as { ids: string[] }[];
    expect(written?.ids).toEqual([ids.get(`J8-${f.tag}-S2`)]);
    const rows = await asMigrator(
      (m) => m<{ serialNo: string; no: string }[]>`
        select serial_no as "serialNo", dcr_certificate_no as no from serials
         where item_id = ${panel} order by serial_no`,
    );
    expect(rows.map((r) => r.no)).toEqual(['DCR/J8/2026/004', 'DCR/J8/2026/005']);
  });
});

describe('inventory.serial.dcr_certificate.set', () => {
  let ids: string[];
  beforeAll(async () => {
    const panel = await module();
    await gain(panel, [`J8-${f.tag}-C1`, `J8-${f.tag}-C2`]);
    ids = [...(await serialIdsOf(panel)).values()];
  });

  it('is denied without inventory.stock.adjust', async () => {
    for (const who of [lc, pm]) {
      await expect(setCertificate(who, ids, 'DCR/J8/2026/006')).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
  });

  it('is refused for a company outside the request, and for serials of another company', async () => {
    await expect(setCertificate(manager, ids, 'DCR/J8/2026/006', 1)).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(setCertificate(managerOther, ids, 'DCR/J8/2026/006', 1)).rejects.toMatchObject({
      details: { reason: 'dcr_serial_missing' },
    });
  });

  it('is refused to an agent', async () => {
    await expect(
      setCertificate(principalFor('agent:orchestrator', [E]), ids, 'DCR/J8/2026/006'),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('records each serial’s number before and after, the number kept whole', async () => {
    const first = await setCertificate(manager, ids, 'DCR/J8/2026/006');
    expect(first.changed.sort()).toEqual([...ids].sort());
    const second = await setCertificate(manager, ids, 'DCR/J8/2026/007');
    expect(second.changed).toHaveLength(2);
    const rows = await asMigrator(
      (m) => m<{ before: unknown; after: unknown }[]>`
        select before_json as before, after_json as after
          from audit_logs
         where command = 'inventory.serial.dcr_certificate.set' and aggregate_id = ${ids[0] ?? ''}
         order by created_at, id`,
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]?.before).toMatchObject({ dcrCertificateNo: null });
    expect(rows[0]?.after).toMatchObject({ dcrCertificateNo: 'DCR/J8/2026/006' });
    expect(rows[1]?.before).toMatchObject({ dcrCertificateNo: 'DCR/J8/2026/006' });
    expect(rows[1]?.after).toMatchObject({
      dcrCertificateNo: 'DCR/J8/2026/007',
      reason: 'Number read again from the certificate',
    });
    // The same number again changes nothing.
    expect((await setCertificate(manager, ids, 'DCR/J8/2026/007')).changed).toEqual([]);
    // A number of twelve digits that passes the Aadhaar check is a reference, kept whole.
    await setCertificate(manager, ids, '234567890124');
    const kept = await asMigrator(
      (m) => m<{ no: string }[]>`
        select dcr_certificate_no as no from serials where id = ${ids[0] ?? ''}`,
    );
    expect(kept[0]?.no).toBe('234567890124');
  });
});

describe('the DCR rule in SQL answers as dcrSerialCheck()', () => {
  const ITEM = '01990000-0000-7000-8000-0000000000a1';
  const OTHER = '01990000-0000-7000-8000-0000000000a2';
  const line = (over: Partial<DcrLine> = {}): DcrLine => ({
    itemId: ITEM,
    category: 'solar_module',
    isDcr: true,
    almmRef: 'ALMM-1',
    serialTracked: true,
    serials: [
      { serialId: 's1', serialNo: 'P1', certificateNo: 'C1' },
      { serialId: 's2', serialNo: 'P2', certificateNo: null },
    ],
    ...over,
  });
  const CASES: { scheme: SubsidyScheme; lines: DcrLine[] }[] = [
    { scheme: 'pm_surya_ghar', lines: [line()] },
    { scheme: 'pm_surya_ghar', lines: [line({ isDcr: false })] },
    { scheme: 'pm_kusum', lines: [line({ almmRef: null }), line({ itemId: OTHER, almmRef: ' ' })] },
    { scheme: 'pm_surya_ghar', lines: [line({ serialTracked: false, serials: [] })] },
    {
      scheme: 'pm_surya_ghar',
      lines: [line({ isDcr: false, almmRef: null, serialTracked: false, serials: [] })],
    },
    { scheme: 'none', lines: [line({ isDcr: false })] },
    {
      scheme: 'pm_surya_ghar',
      lines: [line({ category: 'pump', isDcr: false }), line({ itemId: OTHER })],
    },
    { scheme: 'pm_surya_ghar', lines: [] },
  ];

  it.each(CASES.map((c, i) => [i, c] as const))('case %i', async (_i, c) => {
    const [row] = await asMigrator(
      (m) => m<{ check: unknown }[]>`
        select app.dcr_serial_check(${c.scheme}, ${JSON.stringify(c.lines)}::text::jsonb) as check`,
    );
    expect(row?.check).toEqual(dcrSerialCheck({ scheme: c.scheme, lines: c.lines }));
  });

  it('app.dcr_schemes() equals WORKSHOP_DEFAULTS.sizing.dcrSchemes', async () => {
    const [row] = await asMigrator(
      (m) => m<{ schemes: string[] }[]>`select app.dcr_schemes() as schemes`,
    );
    expect(row?.schemes).toEqual([...WORKSHOP_DEFAULTS.sizing.dcrSchemes]);
  });
});
