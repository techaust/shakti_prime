import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type DispatchChangedDto,
  type LabelSheetDto,
  type Principal,
} from '@shakti/contracts';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  onFormerNumber,
  principalFor,
  testPhone,
  whatsappChannel,
  withoutIds,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand, executeQuery } from '../../src/command/execute';
import { runCommand } from '../../src/command/run-command';
import {
  cancelDispatch,
  createDispatch,
  deliverDispatch,
  departDispatch,
  pickDispatch,
  readyDispatch,
  recordEwayBill,
} from '../../src/commands/inventory/dispatch';
import { printLabels, reprintLabels } from '../../src/commands/inventory/labels';
import { attachChallanPdf, watchEwayBills } from '../../src/commands/inventory/dispatch-jobs';
import { dispatchRefusal } from '../../src/commands/inventory/dispatch-shared';
import {
  sendWhatsAppMilestone,
  setWhatsAppMilestone,
} from '../../src/commands/messaging/milestones';
import { registerWhatsAppTemplate } from '../../src/commands/messaging/templates';
import { notifyEvent } from '../../src/commands/notifications/notify';
import {
  listDispatches,
  listLapsingDispatches,
  listOrderDispatches,
  readDispatchSheet,
  resolveDispatchScan,
} from '../../src/queries/inventory/dispatch';
import { loadChallanForPrint } from '../../src/queries/inventory/dispatch-print';
import { loadLabelsForPrint, resolveScannedCode } from '../../src/queries/inventory/labels';
import { readMilestoneSubject } from '../../src/queries/messaging/milestones';
import { readSalesOrder } from '../../src/queries/sales/order-dto';
import { cancelSalesOrder } from '../../src/commands/sales/cancel-order';
import { confirmSalesOrder } from '../../src/commands/sales/confirm-order';
import { labelPayload } from '../../src/labels/payload';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { readBefore, toldOf } from '../as-read-press';
import { heldCommand, meets } from '../held-command';
import { stockMove } from '../../src/stock/move';
import { WORKSHOP_DEFAULTS } from '../../src/workshop-defaults';
import {
  balanceOf,
  reservationFixture,
  reservationsOf,
  type ReservationFixture,
} from '../stock/reservation-fixture';
import { notPicked } from '../stock/returns-fixture';
import { serialOf, stockFixture, type StockFixture } from '../stock/stock-fixture';
import { asShown } from '../sales-shown';

afterAll(closeDb);

/**
 * D2 (docs/03-roadmap-appendix/phase3.md §8.1): a dispatch is made from an order's reservations in
 * one hub, picked by quantity or by serial (only a serial reserved for the order line), readied
 * with its challan numbered, given its e-way bill, and departs only through the gate (NFR-07,
 * INV-05) by every path, the definer called directly included; it is delivered with its photo and
 * moves its order; a cancelled one leaves the stock and reservations as they were; a split order
 * reaches `dispatched` only when every dispatch is delivered; a transfer goes through the transit
 * hub; and the ledger equals its movements throughout.
 */

const E = 2;
const PIN = '302044';
const HOUR = 3_600_000;
let s: StockFixture;
let f: ReservationFixture;
let exec: Principal;
let manager: Principal;
let managerOther: Principal;
let lc: Principal;
let accounts: Principal;
let gm: Principal;
/** The other hub's receiving and dispatch bins (the stock fixture gives it a storage bin only). */
let otherReceiving: string;
const workers = (): Principal => ({
  ...principalFor('system:workers', [E]),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
});
let otherDispatch: string;

async function run<T = DispatchChangedDto>(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
): Promise<T> {
  const pressed = await asShown(principal, {}, command, input);
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, pressed),
  ) as Promise<T>;
}

/** A definer called directly, as a person's own transaction would, its refusal as a domain error. */
function direct(principal: Principal, query: ReturnType<typeof sql>): Promise<unknown> {
  return asPrincipal(principal, async ({ tx }) => {
    try {
      return await tx.execute(query);
    } catch (e) {
      throw dispatchRefusal(e) ?? e;
    }
  });
}

async function gain(
  binId: string,
  itemId: string,
  qty: string,
  serialNo?: string,
  unitCost?: string,
): Promise<void> {
  await asPrincipal(manager, ({ tx }) =>
    stockMove(tx, [
      {
        reason: 'adjust_gain',
        entityId: E,
        itemId,
        toBinId: binId,
        qty,
        serialNo: serialNo ?? null,
        unitCost: unitCost ?? null,
      },
    ]),
  );
}

let itemSeq = 0;

/** A new item of this run, untracked or tracked by serial, with the warranty months given. */
async function freshItem(tracked = false, warrantyMonths: number | null = null): Promise<string> {
  const id = newId();
  itemSeq += 1;
  await asMigrator(
    (m) => m`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked, is_active,
                                is_stocked, warranty_months)
      values (${id}, ${`DX-${f.tag}-${String(itemSeq)}`}, ${`Dispatch item ${f.tag} ${String(itemSeq)}`},
              'pump', '8413', 'nos', ${tracked}, true, true, ${warrantyMonths})`,
  );
  return id;
}

let orderSeq = 0;

/**
 * A confirmed order of the fixture's customer with the lines given, each at its total with GST,
 * and its payments planned with nothing due before dispatch (one paid on confirmation), so FN1's
 * gate is clear unless a test opens it.
 */
async function confirmedOrder(
  lines: readonly { itemId: string; qty: string; total: string }[],
): Promise<{ orderId: string; lineIds: string[] }> {
  const orderId = newId();
  const lineIds = lines.map(() => newId());
  const seq = (orderSeq += 1);
  const grand = lines.reduce((sum, l) => sum + Number(l.total), 0).toFixed(2);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id, tier_id,
                 place_of_supply_state, supply_kind, subtotal, cgst, sgst, igst, tax_total, round_off,
                 grand_total, created_by)
        values (${orderId}, ${E}, ${`D${f.tag}/${String(seq)}`}, '2098-99', ${f.account}, 'farm',
                ${f.site}, ${f.tierId}, '08', 'intra', ${grand}, 0, 0, 0, 0, 0, ${grand}, ${lc.id})`;
      for (const [i, line] of lines.entries()) {
        await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku,
                   description, unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value, cgst,
                   sgst, igst, line_total)
          values (${lineIds[i] ?? ''}, ${E}, ${orderId}, ${i + 1}, ${line.itemId}, ${`DL-${f.tag}`},
                  'dispatch test line', 'nos', ${line.qty}, 0, '8413', ${f.taxRate}, 12.00,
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
  return { orderId, lineIds };
}

/** A ready arrival photo the person uploaded. */
async function photo(by: Principal, entityId = E): Promise<string> {
  const id = newId();
  await asMigrator(
    (
      m,
    ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                status, created_by)
      values (${id}, ${entityId}, 'arrival_photo', 'test', ${`test/${id}`}, 'arrival.jpg', 'image/jpeg',
              1, ${'b'.repeat(64)}, 'ready', ${by.id})`,
  );
  return id;
}

interface LineRow {
  id: string;
  itemId: string;
  qty: string;
  qtyPicked: string;
  value: string | null;
}

async function linesOf(dispatchId: string): Promise<LineRow[]> {
  return asMigrator(
    (m) => m<LineRow[]>`
      select id, item_id as "itemId", qty::text as qty, qty_picked::text as "qtyPicked",
             value::text as value
        from dispatch_lines where dispatch_id = ${dispatchId} order by position`,
  );
}

async function dispatchRow(
  id: string,
): Promise<{ state: string; consignmentValue: string | null; vehicleNo: string | null }> {
  const [row] = await asMigrator(
    (m) => m<{ state: string; consignmentValue: string | null; vehicleNo: string | null }[]>`
      select state, consignment_value::text as "consignmentValue", vehicle_no as "vehicleNo"
        from dispatches where id = ${id}`,
  );
  if (!row) throw new Error(`no dispatch ${id}`);
  return row;
}

async function orderState(orderId: string): Promise<string | undefined> {
  const [row] = await asMigrator(
    (m) => m<{ state: string }[]>`select state from sales_orders where id = ${orderId}`,
  );
  return row?.state;
}

/** Every balance of the item in the company equals the sum of its movements (INV-02). */
async function ledgerMismatches(itemId: string): Promise<unknown[]> {
  return asMigrator(
    (m) => m<{ bin_id: string }[]>`
      with moved as (
        select bin_id, sum(q) as q from (
          select to_bin_id as bin_id, qty as q from stock_movements
           where entity_id = ${E} and item_id = ${itemId} and to_bin_id is not null
          union all
          select from_bin_id, -qty from stock_movements
           where entity_id = ${E} and item_id = ${itemId} and from_bin_id is not null) x
         group by bin_id)
      select b.bin_id, b.qty_on_hand, coalesce(m.q, 0) as moved
        from stock_balances b
        full join moved m on m.bin_id = b.bin_id
       where (b.entity_id = ${E} and b.item_id = ${itemId} or b.bin_id is null)
         and coalesce(b.qty_on_hand, 0) <> coalesce(m.q, 0)`,
  );
}

/** Every bin's reserved quantity equals its active reservations (H2's invariant). */
async function reservedMismatches(itemId: string): Promise<unknown[]> {
  return asMigrator(
    (m) => m<{ bin_id: string }[]>`
      select b.bin_id, b.qty_reserved,
             (select coalesce(sum(r.qty), 0) from reservations r
               where r.entity_id = b.entity_id and r.bin_id = b.bin_id and r.item_id = b.item_id
                 and r.state = 'active') as active
        from stock_balances b
       where b.entity_id = ${E} and b.item_id = ${itemId}
         and b.qty_reserved <> (select coalesce(sum(r.qty), 0) from reservations r
                                 where r.entity_id = b.entity_id and r.bin_id = b.bin_id
                                   and r.item_id = b.item_id and r.state = 'active')`,
  );
}

function create(
  who: Principal,
  orderId: string,
  hubId: string = s.hub,
  entityId = E,
): Promise<DispatchChangedDto> {
  return run(who, createDispatch, { entityId, kind: 'delivery', salesOrderId: orderId, hubId });
}

function pick(
  who: Principal,
  dispatchId: string,
  lineId: string,
  pickOf: { qty: string } | { serialNos: string[] },
): Promise<{ qtyPicked: string; qty: string }> {
  return run(who, pickDispatch, { entityId: E, dispatchId, lineId, ...pickOf });
}

function ready(who: Principal, dispatchId: string, extra: Record<string, unknown> = {}) {
  return run(who, readyDispatch, { entityId: E, dispatchId, ...extra });
}

/**
 * An e-way bill number of its own: one bill covers one consignment, so a number already recorded on
 * another dispatch of the company is refused, and the suites never clean the table.
 */
function freshEwb(): string {
  return String(100_000_000_000 + Math.floor(Math.random() * 899_999_999_999));
}

function eway(
  who: Principal,
  dispatchId: string,
  bill: { ewbNo?: string; from?: Date; until?: Date; vehicleNo?: string },
) {
  const from = bill.from ?? new Date(Date.now() - HOUR);
  return run(who, recordEwayBill, {
    entityId: E,
    dispatchId,
    ewbNo: bill.ewbNo ?? freshEwb(),
    validFrom: from.toISOString(),
    validUntil: (bill.until ?? new Date(Date.now() + 24 * HOUR)).toISOString(),
    ...(bill.vehicleNo === undefined ? {} : { vehicleNo: bill.vehicleNo }),
    linkedRefType: 'challan',
    linkedRef: 'DC-TEST/0001',
  });
}

/** A dispatch made from a fresh order of one untracked line in the hub, picked whole and ready. */
async function readyDispatchOf(
  total: string,
  qty = '2.000',
): Promise<{
  orderId: string;
  dispatchId: string;
}> {
  const item = await freshItem();
  await gain(s.binA, item, qty);
  const { orderId } = await confirmedOrder([{ itemId: item, qty, total }]);
  const made = await create(manager, orderId);
  const [line] = await linesOf(made.dispatchId);
  if (!line) throw new Error('no line');
  await pick(manager, made.dispatchId, line.id, { qty });
  await ready(manager, made.dispatchId);
  return { orderId, dispatchId: made.dispatchId };
}

function eventsOf(aggregateId: string) {
  return asOutboxPublisher(
    (m) => m<{ type: string; payload_json: Record<string, unknown> }[]>`
      select type, payload_json from outbox_events where aggregate_id = ${aggregateId}
       order by created_at, id`,
  );
}

// The run's own items leave the catalogue once it is done, so the active catalogue the field app
// pulls (F2's `reference` collection) does not grow with every run of this file.
afterAll(async () => {
  await asMigrator(
    (m) => m`update items set archived_at = now()
              where archived_at is null
                and (sku like ${`DX-${f.tag}-%`} or sku in (${`SC-${s.tag}`}, ${`SP-${s.tag}`},
                     ${`RP-${f.tag}`}, ${`RI-${f.tag}`}))`,
  );
});

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  manager = await createTestPrincipal('inventory_manager', [E]);
  managerOther = await createTestPrincipal('inventory_manager', [3]);
  lc = await createTestPrincipal('tele_caller_lc', [E]);
  accounts = await createTestPrincipal('accounts', [E]);
  gm = await createTestPrincipal('general_manager', [E]);
  s = await stockFixture(exec.id);
  f = await reservationFixture(E, lc.id, PIN);
  otherReceiving = newId();
  otherDispatch = newId();
  await asMigrator(
    (m) => m`insert into bins (id, warehouse_id, code, kind, created_by) values
      (${otherReceiving}, ${s.otherHub}, 'RECEIVING', 'receiving', ${exec.id}),
      (${otherDispatch}, ${s.otherHub}, 'DISPATCH', 'dispatch', ${exec.id})`,
  );
});

describe('inventory.dispatch.create', () => {
  it('makes a draft from the order’s active reservations in the hub, one line per order line', async () => {
    const panel = await freshItem();
    const pump = await freshItem(true);
    await gain(s.binA, panel, '5');
    await gain(s.binA, pump, '1', `DP-${f.tag}-1`);
    const { orderId, lineIds } = await confirmedOrder([
      { itemId: panel, qty: '5', total: '5000.00' },
      { itemId: pump, qty: '1', total: '9000.00' },
    ]);
    // The order page offers Cancel order until a dispatch is made, as the command decides.
    const canCancel = async () =>
      (await asPrincipal(exec, (ctx) => readSalesOrder({ ...ctx, now: new Date() }, E, orderId)))
        .canCancel;
    expect(await canCancel()).toBe(true);
    const made = await create(manager, orderId);
    expect(made).toMatchObject({ state: 'draft', challanNo: null, orderState: null });
    expect(await canCancel()).toBe(false);
    expect(made.dispatchNo).toBeGreaterThanOrEqual(1);
    const lines = await linesOf(made.dispatchId);
    expect(lines.map((l) => [l.itemId, l.qty, l.qtyPicked])).toEqual([
      [panel, '5.000', '0.000'],
      [pump, '1.000', '0.000'],
    ]);
    const [row] = await asMigrator(
      (m) => m<{ lineIds: string[] }[]>`
        select array_agg(sales_order_line_id order by position) as "lineIds"
          from dispatch_lines where dispatch_id = ${made.dispatchId}`,
    );
    expect(row?.lineIds).toEqual(lineIds);
    // Another dispatch of the order from the hub, while this one has not left, is refused.
    await expect(create(manager, orderId)).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'dispatch_already_open' },
    });
    // A hub holding nothing of the order.
    await expect(create(manager, orderId, s.otherHub)).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'dispatch_nothing_reserved' },
    });
  });

  it('is refused without inventory.dispatch.write, and in a company outside the request', async () => {
    const item = await freshItem();
    await gain(s.binA, item, '1');
    const { orderId } = await confirmedOrder([{ itemId: item, qty: '1', total: '100.00' }]);
    await expect(create(lc, orderId)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(create(accounts, orderId)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(create(managerOther, orderId)).rejects.toMatchObject({ code: 'forbidden' });
    // The other company's manager names their own company: the order is not theirs.
    await expect(create(managerOther, orderId, s.hub, 3)).rejects.toMatchObject({
      code: 'not_found',
      details: { reason: 'dispatch_order_missing' },
    });
  });

  it('refuses an order not confirmed', async () => {
    const item = await freshItem();
    const orderId = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id, tier_id,
                 place_of_supply_state, supply_kind, subtotal, cgst, sgst, igst, tax_total, round_off,
                 grand_total, created_by)
        values (${orderId}, ${E}, ${`DD${f.tag}`}, '2098-99', ${f.account}, 'farm', ${f.site}, ${f.tierId},
                '08', 'intra', 0, 0, 0, 0, 0, 0, 0, ${lc.id})`,
    );
    expect(item).toBeTruthy();
    await expect(create(manager, orderId)).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'dispatch_order_not_open' },
    });
  });
});

describe('inventory.dispatch.pick', () => {
  it('moves reserved stock to the dispatch bin, a part of a reservation becoming its own', async () => {
    const item = await freshItem();
    await gain(s.binA, item, '5');
    const { orderId } = await confirmedOrder([{ itemId: item, qty: '5', total: '500.00' }]);
    const made = await create(manager, orderId);
    const [line] = await linesOf(made.dispatchId);
    if (!line) throw new Error('no line');
    expect(await balanceOf(E, s.binA, item)).toEqual({ onHand: '5.000', reserved: '5.000' });

    const picked = await pick(manager, made.dispatchId, line.id, { qty: '2.000' });
    expect(picked).toMatchObject({ qtyPicked: '2.000', qty: '5.000' });
    expect(await balanceOf(E, s.binA, item)).toEqual({ onHand: '3.000', reserved: '3.000' });
    expect(await balanceOf(E, s.dispatch, item)).toEqual({ onHand: '2.000', reserved: '0.000' });
    const held = await reservationsOf(orderId);
    expect(held.map((r) => [r.state, r.qty]).sort()).toEqual([
      ['active', '3.000'],
      ['picked', '2.000'],
    ]);
    // More than the line has open.
    await expect(pick(manager, made.dispatchId, line.id, { qty: '4.000' })).rejects.toMatchObject({
      code: 'validation_failed',
      details: { reason: 'dispatch_pick_exceeds' },
    });
    // A quantity for a line that takes serials, or the other way round, is the wrong shape.
    await expect(
      pick(manager, made.dispatchId, line.id, { serialNos: ['ANY'] }),
    ).rejects.toMatchObject({ details: { reason: 'dispatch_pick_shape' } });
    await pick(manager, made.dispatchId, line.id, { qty: '3.000' });
    expect((await reservationsOf(orderId)).every((r) => r.state === 'picked')).toBe(true);
    expect(await ledgerMismatches(item)).toEqual([]);
    expect(await reservedMismatches(item)).toEqual([]);
    // Picking is a stock movement: the reorder check and the fill hear of it.
    const moved = await asOutboxPublisher(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from outbox_events
         where type = 'inventory.stock.moved' and payload_json::text like ${`%${s.dispatch}%`}
           and payload_json::text like ${`%${item}%`}`,
    );
    expect(moved[0]?.n).toBe(2);
  });

  it('takes no part of a piece, but for the odd part that is all a line has left', async () => {
    const item = await freshItem();
    await gain(s.binA, item, '4.5');
    // An order made before pieces were checked holds a half.
    const { orderId } = await confirmedOrder([{ itemId: item, qty: '4.5', total: '450.00' }]);
    const made = await create(manager, orderId);
    const [line] = await linesOf(made.dispatchId);
    if (!line) throw new Error('no line');
    await expect(pick(manager, made.dispatchId, line.id, { qty: '1.500' })).rejects.toMatchObject({
      code: 'validation_failed',
      details: { reason: 'stock_qty_whole', field: 'qty' },
    });
    // More than is left is refused as that, whole or not.
    await expect(pick(manager, made.dispatchId, line.id, { qty: '9.500' })).rejects.toMatchObject({
      details: { reason: 'dispatch_pick_exceeds' },
    });
    await pick(manager, made.dispatchId, line.id, { qty: '4.000' });
    const last = await pick(manager, made.dispatchId, line.id, { qty: '0.500' });
    expect(last).toMatchObject({ qtyPicked: '4.500', qty: '4.500' });
    expect(await ledgerMismatches(item)).toEqual([]);
  });

  it('takes a part of what is measured, exactly as it is given', async () => {
    await gain(s.binA, s.cable, '12.5');
    const { orderId } = await confirmedOrder([{ itemId: s.cable, qty: '12.5', total: '1250.00' }]);
    const made = await create(manager, orderId);
    const [line] = await linesOf(made.dispatchId);
    const picked = await pick(manager, made.dispatchId, line?.id ?? '', { qty: '7.500' });
    expect(picked).toMatchObject({ qtyPicked: '7.500', qty: '12.500' });
  });

  it('takes only a serial reserved for the order line at the hub', async () => {
    const pump = await freshItem(true);
    // Two serials in bin A, one in bin B; the order reserves one (bin A holds the most free).
    await gain(s.binA, pump, '1', `RS-${f.tag}-A1`);
    await gain(s.binA, pump, '1', `RS-${f.tag}-A2`);
    const { orderId } = await confirmedOrder([{ itemId: pump, qty: '1', total: '9000.00' }]);
    await gain(s.binB, pump, '1', `RS-${f.tag}-B1`);
    const made = await create(manager, orderId);
    const [line] = await linesOf(made.dispatchId);
    if (!line) throw new Error('no line');
    // A serial in a bin with no reservation of the line, and one the company does not have.
    for (const serialNo of [`RS-${f.tag}-B1`, `RS-${f.tag}-NONE`]) {
      await expect(
        pick(manager, made.dispatchId, line.id, { serialNos: [serialNo] }),
      ).rejects.toMatchObject({
        code: 'conflict',
        details: { reason: 'dispatch_serial_not_reserved', serialNo },
      });
    }
    await pick(manager, made.dispatchId, line.id, { serialNos: [`rs-${f.tag}-a2`] });
    expect(await serialOf(pump, `RS-${f.tag}-A2`)).toMatchObject({
      state: 'picked',
      binId: s.dispatch,
    });
    expect(await serialOf(pump, `RS-${f.tag}-A1`)).toMatchObject({
      state: 'in_stock',
      binId: s.binA,
    });
    const [listed] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from dispatch_serials ds join serials x on x.id = ds.serial_id
         where ds.dispatch_id = ${made.dispatchId} and x.serial_no = ${`RS-${f.tag}-A2`}`,
    );
    expect(listed?.n).toBe(1);
    // The line is picked whole: a second serial is more than it has open.
    await expect(
      pick(manager, made.dispatchId, line.id, { serialNos: [`RS-${f.tag}-A1`] }),
    ).rejects.toMatchObject({ details: { reason: 'dispatch_pick_exceeds' } });
    expect(await ledgerMismatches(pump)).toEqual([]);
  });

  it('is refused without the grant, in another company, and directly through the ledger', async () => {
    const item = await freshItem();
    await gain(s.binA, item, '1');
    const { orderId } = await confirmedOrder([{ itemId: item, qty: '1', total: '100.00' }]);
    const made = await create(manager, orderId);
    const [line] = await linesOf(made.dispatchId);
    if (!line) throw new Error('no line');
    await expect(pick(lc, made.dispatchId, line.id, { qty: '1.000' })).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(
      run(managerOther, pickDispatch, {
        entityId: E,
        dispatchId: made.dispatchId,
        lineId: line.id,
        qty: '1.000',
      }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      run(managerOther, pickDispatch, {
        entityId: 3,
        dispatchId: made.dispatchId,
        lineId: line.id,
        qty: '1.000',
      }),
    ).rejects.toMatchObject({ code: 'not_found', details: { reason: 'dispatch_missing' } });
    // A pick or an issue posted to the ledger outside the dispatch's definers is refused, even
    // naming the dispatch: free stock picked straight into the dispatch bin, and stock picked by
    // the dispatch issued out of it while the dispatch has not left.
    await gain(s.binB, item, '1');
    await pick(manager, made.dispatchId, line.id, { qty: '1.000' });
    const ledger = (move: Record<string, unknown>) =>
      direct(
        manager,
        sql`select app.stock_move(${JSON.stringify([
          {
            entity_id: E,
            item_id: item,
            qty: '1',
            ref_type: 'dispatch',
            ref_id: made.dispatchId,
            ...move,
          },
        ])}::jsonb)`,
      );
    await expect(
      ledger({ reason: 'pick', from_bin_id: s.binB, to_bin_id: s.dispatch }),
    ).rejects.toMatchObject({ code: 'conflict', details: { reason: 'stock_dispatch_only' } });
    await expect(ledger({ reason: 'issue', from_bin_id: s.dispatch })).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'stock_dispatch_only' },
    });
    // The definer that posts for a dispatch is not open to a request.
    await expect(
      direct(manager, sql`select app.dispatch_post(${made.dispatchId}::uuid, '[]'::jsonb)`),
    ).rejects.toMatchObject({ cause: { code: '42501' } });
    // Nor is its hold: no request role writes the scope it keeps for the transaction.
    await expect(
      direct(
        manager,
        sql`insert into app.dispatch_posting_scope (tx, dispatch_id)
              values (pg_catalog.pg_current_xact_id(), ${made.dispatchId}::uuid)`,
      ),
    ).rejects.toMatchObject({ cause: { code: '42501' } });
    // A setting any session sets opens nothing (review finding 2): a dispatch of ₹100 leaves, and
    // in the same transaction an issue of free stock straight out of a storage bin, naming it and
    // the old setting, is refused.
    await ready(manager, made.dispatchId);
    await expect(
      asPrincipal(manager, async ({ tx }) => {
        await tx.execute(
          sql`select app.dispatch_depart(${made.dispatchId}::uuid, null, null, null)`,
        );
        await tx.execute(
          sql`select pg_catalog.set_config('app.dispatch_posting', ${made.dispatchId}, true)`,
        );
        try {
          return await tx.execute(
            sql`select app.stock_move(${JSON.stringify([
              {
                reason: 'issue',
                entity_id: E,
                item_id: item,
                qty: '1',
                from_bin_id: s.binB,
                ref_type: 'dispatch',
                ref_id: made.dispatchId,
              },
            ])}::jsonb)`,
          );
        } catch (e) {
          throw dispatchRefusal(e) ?? e;
        }
      }),
    ).rejects.toMatchObject({ code: 'conflict', details: { reason: 'stock_dispatch_only' } });
    expect(await balanceOf(E, s.binB, item)).toEqual({ onHand: '1.000', reserved: '0.000' });
    expect(await balanceOf(E, s.dispatch, item)).toEqual({ onHand: '1.000', reserved: '0.000' });
    expect(await ledgerMismatches(item)).toEqual([]);
  });
});

describe('what the page of a dispatch showed picked (AGENTS.md §5)', () => {
  /** A dispatch of two lines, 10 of 10 picked of the first and none of the 4 of the second. */
  async function halfPicked() {
    const [first, second] = [await freshItem(), await freshItem()];
    await gain(s.binA, first, '10');
    await gain(s.binA, second, '4');
    const { orderId } = await confirmedOrder([
      { itemId: first, qty: '10', total: '40000.00' },
      { itemId: second, qty: '4', total: '80000.00' },
    ]);
    const { dispatchId } = await create(manager, orderId);
    const [one, two] = await linesOf(dispatchId);
    if (!one || !two) throw new Error('two lines expected');
    await pick(manager, dispatchId, one.id, { qty: '10.000' });
    return { dispatchId, second: two.id };
  }
  const picked = (dispatchId: string) => async (ctx: Parameters<typeof readDispatchSheet>[0]) =>
    (await readDispatchSheet(ctx, { entityId: E, dispatchId })).lines.map((l) => ({
      lineId: l.id,
      qtyPicked: l.qtyPicked,
    }));
  const challans = async () =>
    asMigrator(async (m) => {
      const [row] = await m<{ n: number }[]>`
        select coalesce(sum(next_no), 0)::int as n from document_sequences
         where entity_id = ${E} and doc_type = 'challan'`;
      return row?.n;
    });

  it('a piece picked meanwhile is not sent to the challan unread, and no number is used', async () => {
    const other = await createTestPrincipal('inventory_manager', [E]);
    const { dispatchId, second } = await halfPicked();
    const lines = await readBefore(manager, picked(dispatchId), {
      by: other,
      command: pickDispatch,
      input: { entityId: E, dispatchId, lineId: second, qty: '1.000' },
    });
    expect(lines.map((l) => l.qtyPicked)).toEqual(['10.000', '0.000']);
    const press = async (shown: unknown) =>
      executeCommand(manager, {}, readyDispatch, {
        entityId: E,
        dispatchId,
        seen: shown as { lines: typeof lines },
        without: await notPicked(dispatchId),
      });
    const numbered = await challans();

    const told = await toldOf(press({ lines }));
    expect(told).toMatchObject({
      changed: ['lines'],
      by: null,
      now: { lines: [lines[0], { lineId: second, qtyPicked: '1.000' }] },
    });
    expect(await dispatchRow(dispatchId)).toMatchObject({ state: 'draft', consignmentValue: null });
    expect(await challans()).toBe(numbered);
    expect(await press(told.now)).toMatchObject({ state: 'ready' });
  });

  it('a pick being saved is waited for, and then told', async () => {
    const { dispatchId, second } = await halfPicked();
    const lines = await executeQuery(manager, {}, picked(dispatchId));
    const met = await meets(
      await heldCommand(manager, pickDispatch, {
        entityId: E,
        dispatchId,
        lineId: second,
        qty: '4.000',
      }),
      () =>
        executeCommand(manager, {}, readyDispatch, { entityId: E, dispatchId, seen: { lines } }),
    );
    expect(met).toMatchObject({ waited: true, refused: 'changed_since_read' });
  });

  it('a dispatch made ready meanwhile is not cancelled as a draft, and one being made ready is waited for', async () => {
    const other = await createTestPrincipal('inventory_manager', [E]);
    const shown = (dispatchId: string) => async (ctx: Parameters<typeof readDispatchSheet>[0]) => ({
      state: (await readDispatchSheet(ctx, { entityId: E, dispatchId })).state,
    });
    const press = (dispatchId: string, seen: { state: 'draft' }) =>
      executeCommand(manager, {}, cancelDispatch, {
        entityId: E,
        dispatchId,
        reason: 'Truck not available',
        seen,
      });
    const one = (await halfPicked()).dispatchId;
    const making = async (dispatchId: string) => ({
      by: other,
      command: readyDispatch,
      input: { entityId: E, dispatchId, without: await notPicked(dispatchId) },
    });
    const seen = (await readBefore(manager, shown(one), await making(one))) as { state: 'draft' };
    expect(seen).toEqual({ state: 'draft' });
    const told = await toldOf(press(one, seen));
    expect(told).toEqual({ changed: ['state'], now: { state: 'ready' }, by: null, at: null });
    expect(await dispatchRow(one)).toMatchObject({ state: 'ready' });
    expect(await press(one, told.now as typeof seen)).toMatchObject({ state: 'cancelled' });

    const two = (await halfPicked()).dispatchId;
    const next = await making(two);
    const met = await meets(await heldCommand(next.by, next.command, next.input), () =>
      press(two, { state: 'draft' }),
    );
    expect(met).toMatchObject({ waited: true, refused: 'changed_since_read' });
  });
});

describe('the e-way bill gate on depart (NFR-07, INV-05)', () => {
  const ABOVE = '67200.00';

  it('refuses a direct call of the definer with no, a vehicle-less or an expired e-way bill', async () => {
    const { dispatchId } = await readyDispatchOf(ABOVE);
    expect((await dispatchRow(dispatchId)).consignmentValue).toBe(ABOVE);
    const depart = () =>
      direct(manager, sql`select app.dispatch_depart(${dispatchId}::uuid, null, null, null)`);
    await expect(depart()).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'eway_bill_required' },
    });
    // A bill recorded before the vehicle is known.
    await eway(accounts, dispatchId, {});
    await expect(depart()).rejects.toMatchObject({ details: { reason: 'vehicle_required' } });
    // Its extension names the vehicle, but has already lapsed.
    await eway(accounts, dispatchId, {
      ewbNo: freshEwb(),
      from: new Date(Date.now() - 48 * HOUR),
      until: new Date(Date.now() - HOUR),
      vehicleNo: 'mh 15 ab 1234',
    });
    await expect(depart()).rejects.toMatchObject({ details: { reason: 'eway_bill_expired' } });
    // Naming another vehicle than the bill's, directly, is refused as a missing vehicle.
    await eway(accounts, dispatchId, { ewbNo: freshEwb(), vehicleNo: 'MH15AB1234' });
    await expect(
      direct(
        manager,
        sql`select app.dispatch_depart(${dispatchId}::uuid, 'RJ14CD9999', null, null)`,
      ),
    ).rejects.toMatchObject({ details: { reason: 'vehicle_required' } });
    expect((await dispatchRow(dispatchId)).state).toBe('ready');
    // With a valid bill naming the vehicle, it leaves.
    await depart();
    expect((await dispatchRow(dispatchId)).state).toBe('in_transit');
  });

  it('refuses the command alike, before the definer runs, and passes at the threshold itself', async () => {
    const { dispatchId } = await readyDispatchOf(ABOVE);
    const leave = (extra: Record<string, unknown> = {}) =>
      run(manager, departDispatch, { entityId: E, dispatchId, ...extra });
    await expect(leave()).rejects.toMatchObject({ details: { reason: 'eway_bill_required' } });
    await eway(manager, dispatchId, { vehicleNo: 'MH15AB1234' });
    await expect(leave({ vehicleNo: 'RJ14CD9999' })).rejects.toMatchObject({
      details: { reason: 'vehicle_required' },
    });
    const out = await leave({ driverName: 'Test driver', driverPhone: '98765 43210' });
    expect(out.state).toBe('in_transit');
    // A lapsed bill after departure is the watch's concern; departure happened once.
    await expect(leave()).rejects.toMatchObject({
      details: { reason: 'dispatch_transition_not_allowed' },
    });

    const threshold = (WORKSHOP_DEFAULTS.dispatch.ewayBillThresholdPaise / 100n).toString();
    const atThreshold = await readyDispatchOf(`${threshold}.00`);
    const gone = await run(manager, departDispatch, {
      entityId: E,
      dispatchId: atThreshold.dispatchId,
    });
    expect(gone.state).toBe('in_transit');
  });

  it('refuses a bill whose validity has not begun, in the command and in the definer', async () => {
    const { dispatchId } = await readyDispatchOf(ABOVE);
    await eway(accounts, dispatchId, {
      vehicleNo: 'MH15AB1234',
      from: new Date(Date.now() + 2 * HOUR),
      until: new Date(Date.now() + 26 * HOUR),
    });
    await expect(run(manager, departDispatch, { entityId: E, dispatchId })).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'eway_bill_not_yet_valid' },
    });
    await expect(
      direct(manager, sql`select app.dispatch_depart(${dispatchId}::uuid, null, null, null)`),
    ).rejects.toMatchObject({ details: { reason: 'eway_bill_not_yet_valid' } });
    expect((await dispatchRow(dispatchId)).state).toBe('ready');
  });

  it('lets one of two departs at once through, and a cancel racing a depart only one of them', async () => {
    const twice = await readyDispatchOf('100.00');
    const leave = () => run(manager, departDispatch, { entityId: E, dispatchId: twice.dispatchId });
    const departs = await Promise.allSettled([leave(), leave()]);
    expect(departs.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    expect(departs.find((o) => o.status === 'rejected')).toMatchObject({
      reason: { details: { reason: 'dispatch_transition_not_allowed' } },
    });
    const raced = await readyDispatchOf('100.00');
    const both = await Promise.allSettled([
      run(manager, departDispatch, { entityId: E, dispatchId: raced.dispatchId }),
      run(manager, cancelDispatch, {
        entityId: E,
        dispatchId: raced.dispatchId,
        reason: 'Customer asked to wait',
      }),
    ]);
    expect(both.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    const state = (await dispatchRow(raced.dispatchId)).state;
    expect(['in_transit', 'cancelled']).toContain(state);
    // Whichever won, the ledger equals its movements.
    const [line] = await linesOf(raced.dispatchId);
    expect(await ledgerMismatches(line?.itemId ?? '')).toEqual([]);
  });

  it('holds the threshold the definer reads equal to the named default', async () => {
    const [row] = (await asPrincipal(manager, ({ tx }) =>
      tx.execute(sql`select app.dispatch_eway_threshold()::text as t`),
    )) as unknown as { t: string }[];
    expect(row?.t).toBe(
      `${(WORKSHOP_DEFAULTS.dispatch.ewayBillThresholdPaise / 100n).toString()}.00`,
    );
  });

  it('reads FN1’s payment gate: a payment due before dispatch holds it', async () => {
    const { orderId, dispatchId } = await readyDispatchOf('1000.00');
    const milestone = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                                               due_rule, state, created_by)
        values (${milestone}, ${E}, ${orderId}, 2, 'balance', 'Balance', 1.00, 'before_dispatch',
                'pending', ${lc.id})`,
    );
    await expect(run(manager, departDispatch, { entityId: E, dispatchId })).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'payment_milestone_open' },
    });
    await expect(
      direct(manager, sql`select app.dispatch_depart(${dispatchId}::uuid, null, null, null)`),
    ).rejects.toMatchObject({ details: { reason: 'payment_milestone_open' } });
    await asMigrator(
      (m) =>
        m`update payment_milestones set state = 'paid', paid_amount = amount where id = ${milestone}`,
    );
    expect((await run(manager, departDispatch, { entityId: E, dispatchId })).state).toBe(
      'in_transit',
    );
  });

  it('is refused without the grant and in another company', async () => {
    const { dispatchId } = await readyDispatchOf('100.00');
    await expect(run(accounts, departDispatch, { entityId: E, dispatchId })).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(
      run(managerOther, departDispatch, { entityId: E, dispatchId }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      direct(lc, sql`select app.dispatch_depart(${dispatchId}::uuid, null, null, null)`),
    ).rejects.toMatchObject({ cause: { code: '42501' } });
  });
});

describe('inventory.dispatch.eway_record', () => {
  it('is recorded by Accounts or the Inventory Manager, never by a caller without the grant', async () => {
    const { dispatchId } = await readyDispatchOf('100.00');
    const bill = await eway(accounts, dispatchId, { vehicleNo: 'GJ01AA0001' });
    expect(bill).toMatchObject({ dispatchId });
    expect((await dispatchRow(dispatchId)).vehicleNo).toBe('GJ01AA0001');
    await expect(eway(lc, dispatchId, {})).rejects.toMatchObject({ code: 'forbidden' });
    await expect(eway(managerOther, dispatchId, {})).rejects.toMatchObject({ code: 'forbidden' });
    await expect(eway(manager, dispatchId, { ewbNo: '12345' })).rejects.toMatchObject({
      code: 'validation_failed',
    });
    // An extension is a new row; the bills are append-only.
    await eway(manager, dispatchId, { ewbNo: freshEwb(), vehicleNo: 'GJ01AA0001' });
    const [count] = await asMigrator(
      (m) =>
        m<
          { n: number }[]
        >`select count(*)::int as n from eway_bills where dispatch_id = ${dispatchId}`,
    );
    expect(count?.n).toBe(2);
  });

  it('refuses a number already recorded on another dispatch: one bill, one consignment', async () => {
    const first = await readyDispatchOf('100.00');
    const second = await readyDispatchOf('100.00');
    const number = freshEwb();
    await eway(accounts, first.dispatchId, { ewbNo: number, vehicleNo: 'GJ01AA0001' });
    await expect(eway(accounts, second.dispatchId, { ewbNo: number })).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'eway_bill_taken' },
    });
    // The definer refuses it alike when called directly.
    await expect(
      direct(
        accounts,
        sql`select app.dispatch_record_eway(${second.dispatchId}::uuid, ${number}, now() - interval '1 hour',
                   now() + interval '1 day', null, 'challan', 'DC-1')`,
      ),
    ).rejects.toMatchObject({ details: { reason: 'eway_bill_taken' } });
    // The same bill extended on its own dispatch is a new row of that dispatch.
    await eway(accounts, first.dispatchId, { ewbNo: number, vehicleNo: 'GJ01AA0001' });
    // Two dispatches taking one new number at once: one has it.
    const race = freshEwb();
    const outcomes = await Promise.allSettled([
      eway(accounts, first.dispatchId, { ewbNo: race }),
      eway(accounts, second.dispatchId, { ewbNo: race }),
    ]);
    expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    expect(outcomes.find((o) => o.status === 'rejected')).toMatchObject({
      reason: { details: { reason: 'eway_bill_taken' } },
    });
  });
});

describe('a split order across two hubs', () => {
  it('reaches dispatched only when both dispatches are delivered; the ledger equals its movements', async () => {
    const pump = await freshItem(true, 24);
    const panel = await freshItem();
    await gain(s.binA, panel, '3');
    await gain(s.otherBin, panel, '2');
    await gain(s.otherBin, pump, '1', `SP-${f.tag}-1`);
    const { orderId } = await confirmedOrder([
      { itemId: panel, qty: '5', total: '5000.00' },
      { itemId: pump, qty: '1', total: '20000.00' },
    ]);
    const first = await create(manager, orderId, s.hub);
    // The order is not cancelled while it has a dispatch other than a cancelled one.
    await expect(
      run(gm, cancelSalesOrder, { entityId: E, orderId, reason: 'Customer changed mind' }),
    ).rejects.toMatchObject({ code: 'conflict', details: { reason: 'order_already_dispatched' } });
    const second = await create(gm, orderId, s.otherHub);
    const [firstLine] = await linesOf(first.dispatchId);
    const secondLines = await linesOf(second.dispatchId);
    if (!firstLine) throw new Error('no line');
    expect(firstLine).toMatchObject({ itemId: panel, qty: '3.000' });
    expect(secondLines.map((l) => [l.itemId, l.qty])).toEqual([
      [panel, '2.000'],
      [pump, '1.000'],
    ]);
    await pick(manager, first.dispatchId, firstLine.id, { qty: '3.000' });
    for (const line of secondLines) {
      await pick(
        gm,
        second.dispatchId,
        line.id,
        line.itemId === pump ? { serialNos: [`SP-${f.tag}-1`] } : { qty: '2.000' },
      );
    }
    for (const d of [first, second]) {
      const readied = await ready(manager, d.dispatchId, {
        packages: [
          {
            weightKg: '12.5',
            lines: (await linesOf(d.dispatchId)).map((l) => ({ lineId: l.id, qty: l.qtyPicked })),
          },
        ],
      });
      expect(readied.challanNo).toMatch(/DC/);
      expect(
        (await run(manager, departDispatch, { entityId: E, dispatchId: d.dispatchId })).state,
      ).toBe('in_transit');
    }
    // The first line's value: 3 of 5 of the line's total; the second's, 2 of 5 and the pump.
    expect((await dispatchRow(first.dispatchId)).consignmentValue).toBe('3000.00');
    expect((await dispatchRow(second.dispatchId)).consignmentValue).toBe('22000.00');
    expect(await serialOf(pump, `SP-${f.tag}-1`)).toMatchObject({
      state: 'in_transit',
      binId: null,
    });

    const deliverOf = async (who: Principal, dispatchId: string) =>
      run(who, deliverDispatch, { entityId: E, dispatchId, arrivalPhotoFileId: await photo(who) });
    const one = await deliverOf(manager, first.dispatchId);
    expect(one).toMatchObject({ state: 'delivered', orderState: 'partially_dispatched' });
    expect(await orderState(orderId)).toBe('partially_dispatched');
    // A photo someone else uploaded does not confirm the arrival.
    await expect(
      run(gm, deliverDispatch, {
        entityId: E,
        dispatchId: second.dispatchId,
        arrivalPhotoFileId: await photo(manager),
      }),
    ).rejects.toMatchObject({ details: { reason: 'arrival_photo_missing' } });
    const two = await deliverOf(gm, second.dispatchId);
    expect(two).toMatchObject({ state: 'delivered', orderState: 'dispatched' });
    expect(await orderState(orderId)).toBe('dispatched');
    const serial = await asMigrator(
      (m) => m<{ state: string; accountId: string; warrantyUntil: string | null }[]>`
        select state, account_id as "accountId", warranty_until::text as "warrantyUntil"
          from serials where item_id = ${pump}`,
    );
    expect(serial[0]).toMatchObject({ state: 'with_customer', accountId: f.account });
    expect(serial[0]?.warrantyUntil).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const item of [panel, pump]) expect(await ledgerMismatches(item)).toEqual([]);
    expect(await balanceOf(E, s.dispatch, panel)).toEqual({ onHand: '0.000', reserved: '0.000' });
    expect(await balanceOf(E, otherDispatch, panel)).toEqual({
      onHand: '0.000',
      reserved: '0.000',
    });
    const events = await eventsOf(second.dispatchId);
    expect(events.map((e) => e.type)).toEqual([
      'print.document.requested',
      'inventory.dispatch.departed',
      'inventory.dispatch.delivered',
    ]);
    expect(events[2]?.payload_json).toMatchObject({
      dispatchId: second.dispatchId,
      salesOrderId: orderId,
      orderComplete: true,
    });
    // No value or cost rides in an event or an audit row.
    for (const e of events) expect(withoutIds(e.payload_json)).not.toMatch(/22000|value|cost/i);
    const audits = await asMigrator(
      (m) => m<{ after: unknown }[]>`
        select after_json as after from audit_logs
         where aggregate_id in (${first.dispatchId}, ${second.dispatchId})`,
    );
    for (const a of audits) expect(withoutIds(a.after)).not.toMatch(/22000|3000\.00|cost/i);
  });
});

describe('inventory.dispatch.cancel', () => {
  it('leaves balances and reservations as before the pick', async () => {
    const item = await freshItem();
    const pump = await freshItem(true);
    await gain(s.binA, item, '4');
    await gain(s.binA, pump, '1', `CP-${f.tag}-1`);
    const { orderId } = await confirmedOrder([
      { itemId: item, qty: '4', total: '400.00' },
      { itemId: pump, qty: '1', total: '900.00' },
    ]);
    const before = {
      item: await balanceOf(E, s.binA, item),
      pump: await balanceOf(E, s.binA, pump),
      reservations: (await reservationsOf(orderId)).map((r) => [r.binId, r.qty, r.state]),
    };
    const made = await create(manager, orderId);
    const [itemLine, pumpLine] = await linesOf(made.dispatchId);
    if (!itemLine || !pumpLine) throw new Error('no lines');
    await pick(manager, made.dispatchId, itemLine.id, { qty: '3.000' });
    await pick(manager, made.dispatchId, pumpLine.id, { serialNos: [`CP-${f.tag}-1`] });
    await ready(manager, made.dispatchId, { without: await notPicked(made.dispatchId) });
    await expect(
      run(manager, cancelDispatch, { entityId: E, dispatchId: made.dispatchId, reason: 'x' }),
    ).rejects.toMatchObject({ code: 'validation_failed' });
    await expect(
      run(lc, cancelDispatch, { entityId: E, dispatchId: made.dispatchId, reason: 'Not needed' }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      run(managerOther, cancelDispatch, {
        entityId: E,
        dispatchId: made.dispatchId,
        reason: 'Not needed',
      }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    const out = await run(manager, cancelDispatch, {
      entityId: E,
      dispatchId: made.dispatchId,
      reason: 'Customer asked to wait',
    });
    expect(out.state).toBe('cancelled');
    // Its challan was numbered, so the cancel asks for it again, marked: no other event names it.
    const [challan] = await asMigrator(
      (m) => m<{ id: string }[]>`
        select id from delivery_challans where dispatch_id = ${made.dispatchId}`,
    );
    expect(await eventsOf(challan?.id ?? '')).toEqual([]);
    expect((await eventsOf(made.dispatchId)).map((e) => [e.type, e.payload_json.version])).toEqual([
      ['print.document.requested', 1],
      ['inventory.dispatch.cancelled', undefined],
      ['print.document.requested', 2],
    ]);
    expect(
      (await eventsOf(made.dispatchId))
        .filter((e) => e.type === 'print.document.requested')
        .map((e) => [e.payload_json.documentType, e.payload_json.documentId]),
    ).toEqual([
      ['delivery_challan', challan?.id],
      ['delivery_challan', challan?.id],
    ]);
    expect(await balanceOf(E, s.binA, item)).toEqual(before.item);
    expect(await balanceOf(E, s.binA, pump)).toEqual(before.pump);
    expect(await balanceOf(E, s.dispatch, item)).toEqual({ onHand: '0.000', reserved: '0.000' });
    const after = await reservationsOf(orderId);
    expect(after.filter((r) => r.state === 'active').reduce((n, r) => n + Number(r.qty), 0)).toBe(
      5,
    );
    expect(after.every((r) => r.state === 'active')).toBe(true);
    expect(before.reservations.every(([, , state]) => state === 'active')).toBe(true);
    expect(await serialOf(pump, `CP-${f.tag}-1`)).toMatchObject({
      state: 'in_stock',
      binId: s.binA,
    });
    for (const i of [item, pump]) {
      expect(await ledgerMismatches(i)).toEqual([]);
      expect(await reservedMismatches(i)).toEqual([]);
    }
    // The order can be dispatched again from the same hub.
    const again = await create(manager, orderId);
    expect((await linesOf(again.dispatchId)).map((l) => l.qty)).toEqual(['4.000', '1.000']);
  });

  it('asks for the marked challan when the dispatch was made ready while it was being cancelled', async () => {
    const item = await freshItem();
    await gain(s.binA, item, '2.000');
    const { orderId } = await confirmedOrder([{ itemId: item, qty: '2.000', total: '100.00' }]);
    const { dispatchId } = await create(manager, orderId);
    const [line] = await linesOf(dispatchId);
    if (!line) throw new Error('no line');
    await pick(manager, dispatchId, line.id, { qty: '2.000' });
    // One person makes it ready; another, who still reads a draft with no challan, cancels it.
    const readied = await heldCommand<DispatchChangedDto>(manager, readyDispatch, {
      entityId: E,
      dispatchId,
    });
    const met = await meets(readied, () =>
      run(manager, cancelDispatch, { entityId: E, dispatchId, reason: 'Customer asked to wait' }),
    );
    expect(met).toMatchObject({
      held: { state: 'ready' },
      waited: true,
      other: { state: 'cancelled', challanNo: met.held.challanNo },
      refused: undefined,
    });
    const [challan] = await asMigrator(
      (m) => m<{ id: string }[]>`
        select id from delivery_challans where dispatch_id = ${dispatchId}`,
    );
    expect(
      (await eventsOf(dispatchId))
        .filter((e) => e.type === 'print.document.requested')
        .map((e) => [e.payload_json.documentId, e.payload_json.version]),
    ).toEqual([
      [challan?.id, 1],
      [challan?.id, 2],
    ]);
    // The trail says what was cancelled: a dispatch that was ready, not the draft read before.
    const [trail] = await asMigrator(
      (m) => m<{ before: unknown }[]>`
        select before_json as before from audit_logs
         where aggregate_id = ${dispatchId} and command = 'inventory.dispatch.cancel'`,
    );
    expect(trail?.before).toEqual({ dispatchState: 'ready' });
  });

  it('releases the reservations with the order’s cancellation when the order was cancelled', async () => {
    const item = await freshItem();
    await gain(s.binA, item, '2');
    const { orderId } = await confirmedOrder([{ itemId: item, qty: '2', total: '200.00' }]);
    const made = await create(manager, orderId);
    const [line] = await linesOf(made.dispatchId);
    if (!line) throw new Error('no line');
    await pick(manager, made.dispatchId, line.id, { qty: '2.000' });
    // The order's cancellation waits for the dispatch; the owner's write stands in for a path
    // that cancelled it first.
    await asMigrator(
      (m) =>
        m`update sales_orders set state = 'cancelled', cancel_reason = 'Owner test' where id = ${orderId}`,
    );
    await run(manager, cancelDispatch, {
      entityId: E,
      dispatchId: made.dispatchId,
      reason: 'Order cancelled',
    });
    // Cancelled while it was picked, before any challan: nothing is printed.
    expect((await eventsOf(made.dispatchId)).map((e) => e.type)).toEqual([
      'inventory.dispatch.cancelled',
    ]);
    const held = await reservationsOf(orderId);
    expect(held.map((r) => [r.state, r.releaseKind])).toEqual([['released', 'order_cancelled']]);
    expect(await balanceOf(E, s.binA, item)).toEqual({ onHand: '2.000', reserved: '0.000' });
    expect(await reservedMismatches(item)).toEqual([]);
  });
});

describe('a transfer between hubs', () => {
  it('moves stock into the transit hub on departure and into the receiving bin on arrival', async () => {
    const item = await freshItem();
    await gain(s.binA, item, '6', undefined, '250.00');
    const made = await run(manager, createDispatch, {
      entityId: E,
      kind: 'transfer',
      hubId: s.hub,
      toHubId: s.otherHub,
      lines: [{ itemId: item, qty: '4.000' }],
    });
    // The General Manager holds inventory.dispatch.write, not inventory.stock.move.
    await expect(
      run(gm, createDispatch, {
        entityId: E,
        kind: 'transfer',
        hubId: s.hub,
        toHubId: s.otherHub,
        lines: [{ itemId: item, qty: '1.000' }],
      }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    const [line] = await linesOf(made.dispatchId);
    if (!line) throw new Error('no line');
    await pick(manager, made.dispatchId, line.id, { qty: '4.000' });
    await ready(manager, made.dispatchId);
    expect(line.value).toBeNull();
    await run(manager, departDispatch, { entityId: E, dispatchId: made.dispatchId });
    expect(await balanceOf(E, s.transitBin, item)).toEqual({ onHand: '4.000', reserved: '0.000' });
    expect(await balanceOf(E, s.binA, item)).toEqual({ onHand: '2.000', reserved: '0.000' });
    const delivered = await run(manager, deliverDispatch, {
      entityId: E,
      dispatchId: made.dispatchId,
      arrivalPhotoFileId: await photo(manager),
    });
    expect(delivered).toMatchObject({ state: 'delivered', orderState: null });
    expect(await balanceOf(E, s.transitBin, item)).toEqual({ onHand: '0.000', reserved: '0.000' });
    expect(await balanceOf(E, otherReceiving, item)).toEqual({
      onHand: '4.000',
      reserved: '0.000',
    });
    expect(await ledgerMismatches(item)).toEqual([]);
    const events = await eventsOf(made.dispatchId);
    expect(
      events.find((e) => e.type === 'inventory.dispatch.departed')?.payload_json,
    ).toMatchObject({
      dispatchId: made.dispatchId,
      kind: 'transfer',
      salesOrderId: null,
    });
  });

  it('is not readied while an item has no cost above zero, so the gate never counts it as ₹0', async () => {
    const item = await freshItem();
    // Stock gained at no cost leaves the company's moving average at zero.
    await gain(s.binA, item, '3');
    const made = await run(manager, createDispatch, {
      entityId: E,
      kind: 'transfer',
      hubId: s.hub,
      toHubId: s.otherHub,
      lines: [{ itemId: item, qty: '3.000' }],
    });
    const [line] = await linesOf(made.dispatchId);
    if (!line) throw new Error('no line');
    await pick(manager, made.dispatchId, line.id, { qty: '3.000' });
    await expect(ready(manager, made.dispatchId)).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'dispatch_transfer_uncosted' },
    });
    expect((await dispatchRow(made.dispatchId)).state).toBe('draft');
  });
});

describe('every dispatch command', () => {
  it('is refused without its grant, and in another company', async () => {
    const { dispatchId } = await readyDispatchOf('100.00');
    const photoId = await photo(manager);
    const inputs: [AnyCommand, Record<string, unknown>][] = [
      [readyDispatch, { dispatchId }],
      [departDispatch, { dispatchId }],
      [deliverDispatch, { dispatchId, arrivalPhotoFileId: photoId }],
      [cancelDispatch, { dispatchId, reason: 'Refused cancel' }],
      [
        recordEwayBill,
        {
          dispatchId,
          ewbNo: '281234567890',
          validFrom: new Date(Date.now() - HOUR).toISOString(),
          validUntil: new Date(Date.now() + HOUR).toISOString(),
          linkedRefType: 'challan',
          linkedRef: 'DC-REFUSED',
        },
      ],
    ];
    for (const [command, input] of inputs) {
      await expect(run(lc, command, { entityId: E, ...input }), command.name).rejects.toMatchObject(
        {
          code: 'forbidden',
        },
      );
      // The other company's manager, for this company and for their own.
      await expect(
        run(managerOther, command, { entityId: E, ...input }),
        command.name,
      ).rejects.toMatchObject({ code: 'forbidden' });
      await expect(
        run(managerOther, command, { entityId: 3, ...input }),
        command.name,
      ).rejects.toMatchObject({ code: 'not_found', details: { reason: 'dispatch_missing' } });
    }
    expect((await dispatchRow(dispatchId)).state).toBe('ready');
  });
});

describe('the challan’s number', () => {
  it('comes from the company’s challan series with no gaps, a refused ready taking none', async () => {
    const one = await readyDispatchOf('100.00');
    const item = await freshItem();
    await gain(s.binA, item, '1');
    const { orderId } = await confirmedOrder([{ itemId: item, qty: '1', total: '100.00' }]);
    const unpicked = await create(manager, orderId);
    await expect(ready(manager, unpicked.dispatchId)).rejects.toMatchObject({
      details: { reason: 'dispatch_nothing_picked' },
    });
    const two = await readyDispatchOf('100.00');
    const three = await readyDispatchOf('100.00');
    const seqs = await asMigrator(
      (m) => m<{ seq: number; dispatchId: string }[]>`
        select seq, dispatch_id as "dispatchId" from delivery_challans
         where dispatch_id in (${one.dispatchId}, ${two.dispatchId}, ${three.dispatchId})
         order by seq`,
    );
    expect(seqs.map((r) => r.dispatchId)).toEqual([
      one.dispatchId,
      two.dispatchId,
      three.dispatchId,
    ]);
    const [a, b, c] = seqs.map((r) => r.seq);
    expect([b, c]).toEqual([(a ?? 0) + 1, (a ?? 0) + 2]);
  });

  it('keeps the series whole under concurrent readies', async () => {
    const drafts = await Promise.all(
      [0, 1, 2, 3].map(async () => {
        const item = await freshItem();
        await gain(s.binA, item, '1');
        const { orderId } = await confirmedOrder([{ itemId: item, qty: '1', total: '100.00' }]);
        const made = await create(manager, orderId);
        const [line] = await linesOf(made.dispatchId);
        if (!line) throw new Error('no line');
        await pick(manager, made.dispatchId, line.id, { qty: '1.000' });
        return made.dispatchId;
      }),
    );
    await Promise.all(drafts.map((id) => ready(manager, id)));
    const seqs = await asMigrator(
      (m) => m<{ seq: number }[]>`
        select seq from delivery_challans where dispatch_id in ${m(drafts)} order by seq`,
    );
    const first = seqs[0]?.seq ?? 0;
    expect(seqs.map((r) => r.seq)).toEqual([first, first + 1, first + 2, first + 3]);
    const [gap] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from generate_series(${first}::int, ${first + 3}::int) g(seq)
         where not exists (select 1 from delivery_challans c
                            where c.entity_id = ${E} and c.seq = g.seq
                              and c.fy = (select fy from delivery_challans where dispatch_id = ${drafts[0] ?? ''}))`,
    );
    expect(gap?.n).toBe(0);
  });
});

describe('the e-way bill watch (INV-05)', () => {
  it('tells the maker and the Inventory Managers once a stage of each bill, again for a new one', async () => {
    const { dispatchId } = await readyDispatchOf('67200.00');
    await eway(accounts, dispatchId, {
      vehicleNo: 'RJ14AB1234',
      until: new Date(Date.now() + 2 * HOUR),
    });
    await run(manager, departDispatch, { entityId: E, dispatchId });
    const alerts = async () =>
      (await eventsOf(dispatchId)).filter((e) => e.type === 'inventory.eway.alert');
    // The whole run, batch by batch as the worker takes it (other dispatches of the company may
    // be on the road too).
    const watch = async (): Promise<number> => {
      let alerted = 0;
      for (let batches = 0; batches < 500; batches += 1) {
        const batch = await run<{ alerted: number; more: boolean }>(workers(), watchEwayBills, {
          entityId: E,
        });
        alerted += batch.alerted;
        if (!batch.more) break;
      }
      return alerted;
    };
    expect(await watch()).toBeGreaterThanOrEqual(1);
    expect((await alerts()).map((e) => e.payload_json.stage)).toEqual(['lapsing']);
    // The lapsing dispatch is on top of the list.
    const lapsing = await asPrincipal(manager, (ctx) =>
      listLapsingDispatches(ctx, { entityId: E }),
    );
    expect(lapsing.map((r) => r.id)).toContain(dispatchId);
    // Once a stage: the next run says nothing more of it.
    await watch();
    expect(await alerts()).toHaveLength(1);
    // The bill lapses (an extension recorded already lapsed stands in for the clock): told again.
    await eway(accounts, dispatchId, {
      ewbNo: freshEwb(),
      vehicleNo: 'RJ14AB1234',
      from: new Date(Date.now() - 48 * HOUR),
      until: new Date(Date.now() - HOUR),
    });
    await watch();
    expect((await alerts()).map((e) => e.payload_json.stage)).toEqual(['lapsing', 'lapsed']);
    await watch();
    expect(await alerts()).toHaveLength(2);
    // The notice: the dispatch's maker and the company's Inventory Managers, not another company's.
    const maker = await createTestUser([{ entityId: E, roleKey: 'general_manager' }]);
    const keeper = await createTestUser([{ entityId: E, roleKey: 'inventory_manager' }]);
    const elsewhere = await createTestUser([{ entityId: 3, roleKey: 'inventory_manager' }]);
    const last = (await alerts()).at(-1);
    const input = {
      event: 'inventory.eway.alert',
      entityId: E,
      eventId: newId(),
      dispatchId,
      ewayBillId: String(last?.payload_json.ewayBillId),
      createdBy: maker.id,
      stage: 'lapsed',
    };
    await run(workers(), notifyEvent, input);
    await run(workers(), notifyEvent, input);
    const notices = await asMigrator(
      (m) => m<{ user_id: string; type: string; subject_type: string }[]>`
        select user_id, type, subject_type from notifications where subject_id = ${dispatchId}`,
    );
    expect(notices.filter((n) => n.user_id === maker.id)).toHaveLength(1);
    expect(notices.filter((n) => n.user_id === keeper.id)).toHaveLength(1);
    expect(notices.map((n) => n.user_id)).not.toContain(elsewhere.id);
    expect(new Set(notices.map((n) => `${n.type}/${n.subject_type}`))).toEqual(
      new Set(['eway_bill_lapsed/dispatch']),
    );
    // No value rides in the alert.
    for (const e of await alerts()) expect(withoutIds(e.payload_json)).not.toMatch(/67200/);
  });

  it('is the platform’s alone, and only in the company of the request', async () => {
    await expect(run(manager, watchEwayBills, { entityId: E })).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(run(workers(), watchEwayBills, { entityId: 3 })).rejects.toMatchObject({
      code: 'forbidden',
    });
  });
});

describe('goods left behind at Mark ready (W21)', () => {
  it('are named by exactly what is not picked, or the dispatch stays as it was', async () => {
    const [cable, pump] = [await freshItem(), await freshItem()];
    await gain(s.binA, cable, '5');
    await gain(s.binA, pump, '1');
    const { orderId } = await confirmedOrder([
      { itemId: cable, qty: '5', total: '500.00' },
      { itemId: pump, qty: '1', total: '900.00' },
    ]);
    const { dispatchId } = await create(manager, orderId);
    const [first, second] = await linesOf(dispatchId);
    if (!first || !second) throw new Error('no lines');
    await pick(manager, dispatchId, first.id, { qty: '2.000' });
    const left = [
      { lineId: first.id, qty: '3.000' },
      { lineId: second.id, qty: '1.000' },
    ];
    for (const without of [
      undefined,
      [],
      left.slice(0, 1),
      [left[0], { ...left[1], qty: '2.000' }],
    ]) {
      await expect(
        ready(manager, dispatchId, without === undefined ? {} : { without }),
      ).rejects.toMatchObject({
        code: 'conflict',
        details: { reason: 'dispatch_not_all_picked' },
      });
    }
    expect(await dispatchRow(dispatchId)).toMatchObject({ state: 'draft', consignmentValue: null });
    // One more is picked by a colleague after the question was read: it is asked again.
    await pick(manager, dispatchId, first.id, { qty: '1.000' });
    await expect(ready(manager, dispatchId, { without: left })).rejects.toMatchObject({
      details: { reason: 'dispatch_not_all_picked' },
    });
    const now = [{ lineId: first.id, qty: '2.000' }, left[1]];
    expect(await ready(manager, dispatchId, { without: now })).toMatchObject({ state: 'ready' });
  });

  it('is not asked of a dispatch picked whole, and refuses a question about nothing', async () => {
    const item = await freshItem();
    await gain(s.binA, item, '1');
    const { orderId } = await confirmedOrder([{ itemId: item, qty: '1', total: '900.00' }]);
    const { dispatchId } = await create(manager, orderId);
    const [line] = await linesOf(dispatchId);
    if (!line) throw new Error('no line');
    await pick(manager, dispatchId, line.id, { qty: '1.000' });
    await expect(
      ready(manager, dispatchId, { without: [{ lineId: line.id, qty: '1.000' }] }),
    ).rejects.toMatchObject({ details: { reason: 'dispatch_not_all_picked' } });
    expect(await ready(manager, dispatchId)).toMatchObject({ state: 'ready' });
  });
});

describe('a scanned code of another line (W22)', () => {
  it('answers the line it belongs to, the one in hand first', async () => {
    const [cable, pump, panel] = [await freshItem(), await freshItem(true), await freshItem(true)];
    await gain(s.binA, cable, '5');
    await gain(s.binA, pump, '1', `AL-${f.tag}-P`);
    await gain(s.binA, panel, '1', `AL-${f.tag}-S`);
    // The makers of two items may print one number.
    await gain(s.binA, pump, '1', `AL-${f.tag}-X`);
    await gain(s.binA, panel, '1', `AL-${f.tag}-X`);
    const elsewhere = await freshItem(true);
    await gain(s.binA, elsewhere, '1', `AL-${f.tag}-E`);
    const { orderId } = await confirmedOrder([
      { itemId: cable, qty: '5', total: '500.00' },
      { itemId: pump, qty: '2', total: '900.00' },
      { itemId: panel, qty: '2', total: '900.00' },
    ]);
    const { dispatchId } = await create(manager, orderId);
    const lines = await linesOf(dispatchId);
    const lineOf = (itemId: string) => lines.find((l) => l.itemId === itemId)?.id ?? '';
    const scan = (itemId: string, code: string, who = manager) =>
      asPrincipal(who, (ctx) =>
        resolveDispatchScan(ctx, { entityId: E, dispatchId, lineId: lineOf(itemId), code }),
      );
    // With the counted line in hand, and with another tracked one.
    for (const inHand of [cable, panel]) {
      expect(await scan(inHand, `al-${f.tag}-p`)).toEqual({
        verdict: 'known',
        value: `AL-${f.tag}-P`,
        lineId: lineOf(pump),
      });
    }
    for (const inHand of [pump, panel]) {
      expect(await scan(inHand, `AL-${f.tag}-X`)).toMatchObject({ lineId: lineOf(inHand) });
    }
    // A serial of an item that is not on this dispatch, by its number and by our label.
    expect(await scan(cable, `AL-${f.tag}-E`)).toEqual({ verdict: 'unknown' });
    const other = await serialOf(elsewhere, `AL-${f.tag}-E`);
    expect(await scan(cable, `SP1:S:${other?.id ?? ''}`)).toEqual({ verdict: 'wrong_pattern' });
    await expect(scan(cable, `AL-${f.tag}-P`, managerOther)).rejects.toMatchObject({
      code: 'forbidden',
    });
  });
});

describe('the dispatch screens’ reads', () => {
  it('list by section, read the sheet with the order’s facts, and resolve a scanned serial', async () => {
    const pump = await freshItem(true);
    await gain(s.binA, pump, '1', `RD-${f.tag}-1`);
    const { orderId } = await confirmedOrder([{ itemId: pump, qty: '1', total: '9000.00' }]);
    const tab = await asPrincipal(manager, (ctx) =>
      listOrderDispatches(ctx, { entityId: E, salesOrderId: orderId }),
    );
    expect(tab.hubs.map((h) => [h.hubId, h.lines])).toEqual([[s.hub, 1]]);
    const made = await create(manager, orderId);
    // To pick reads oldest first, so the newest dispatch is on the last page.
    const row = await asPrincipal(manager, async (ctx) => {
      let page = await listDispatches(ctx, { entityId: E, view: 'to_pick', limit: 100 });
      while (page.next !== null) {
        page = await listDispatches(ctx, {
          entityId: E,
          view: 'to_pick',
          limit: 100,
          after: page.next,
        });
      }
      return page.items.find((r) => r.id === made.dispatchId);
    });
    // The Inventory Manager reads no order, yet sees which order and customer it is for.
    expect(row).toMatchObject({
      customerName: expect.stringContaining('Reservation farm') as unknown,
    });
    expect(row?.soNo).toMatch(/^D/);
    const [line] = await linesOf(made.dispatchId);
    if (!line) throw new Error('no line');
    const scan = (code: string) =>
      asPrincipal(manager, (ctx) =>
        resolveDispatchScan(ctx, {
          entityId: E,
          dispatchId: made.dispatchId,
          lineId: line.id,
          code,
        }),
      );
    expect(await scan(`rd-${f.tag}-1`)).toEqual({
      verdict: 'known',
      value: `RD-${f.tag}-1`,
      lineId: line.id,
    });
    expect(await scan('NOT-A-SERIAL')).toEqual({ verdict: 'unknown' });
    const [serial] = await asMigrator(
      (m) => m<{ id: string }[]>`select id from serials where serial_no = ${`RD-${f.tag}-1`}`,
    );
    expect(await scan(`SP1:S:${serial?.id ?? ''}`)).toEqual({
      verdict: 'known',
      value: `RD-${f.tag}-1`,
      lineId: line.id,
    });
    expect(await scan(`SP1:B:${s.binA}`)).toEqual({ verdict: 'wrong_pattern' });
  });

  it('show a transfer’s value only to a holder of finance.cost.read', async () => {
    const item = await freshItem();
    await gain(s.binA, item, '2', undefined, '250.00');
    const made = await run(manager, createDispatch, {
      entityId: E,
      kind: 'transfer',
      hubId: s.hub,
      toHubId: s.otherHub,
      lines: [{ itemId: item, qty: '2.000' }],
    });
    const [line] = await linesOf(made.dispatchId);
    if (!line) throw new Error('no line');
    await pick(manager, made.dispatchId, line.id, { qty: '2.000' });
    await ready(manager, made.dispatchId);
    const read = (who: Principal) =>
      asPrincipal(who, (ctx) =>
        readDispatchSheet(ctx, { entityId: E, dispatchId: made.dispatchId }),
      );
    expect((await read(manager)).consignmentValue).toBeNull();
    expect((await read(manager)).lines.every((l) => l.value === null)).toBe(true);
    expect((await read(accounts)).consignmentValue).toBe('500.00');
    // The value is a cost: kept in dispatch_costs, never on the dispatch (review finding 7).
    expect((await dispatchRow(made.dispatchId)).consignmentValue).toBeNull();
    const [cost] = await asMigrator(
      (m) => m<{ v: string }[]>`
        select consignment_value::text as v from dispatch_costs where dispatch_id = ${made.dispatchId}`,
    );
    expect(cost?.v).toBe('500.00');
    // Whoever sends it learns whether it needs an e-way bill, never the value.
    expect((await read(manager)).needsEwayBill).toBe(false);
    // Nothing the dispatch emitted or audited carries it.
    for (const e of await eventsOf(made.dispatchId)) {
      expect(withoutIds(e.payload_json)).not.toMatch(/500(\.00)?\b/);
    }
    const audits = await asMigrator(
      (m) => m<{ row: string }[]>`
        select concat_ws(' ', input_json::text, before_json::text, after_json::text) as row
          from audit_logs where aggregate_id = ${made.dispatchId}`,
    );
    for (const a of audits) expect(a.row).not.toMatch(/"500(\.00)?"/);
  });

  it('holds a transfer above the threshold at the gate until its e-way bill is recorded', async () => {
    const item = await freshItem();
    // Two at ₹30,000 each: ₹60,000 at cost, above the ₹50,000 threshold.
    await gain(s.binA, item, '2', undefined, '30000.00');
    const made = await run(manager, createDispatch, {
      entityId: E,
      kind: 'transfer',
      hubId: s.hub,
      toHubId: s.otherHub,
      lines: [{ itemId: item, qty: '2.000' }],
    });
    const [line] = await linesOf(made.dispatchId);
    if (!line) throw new Error('no line');
    await pick(manager, made.dispatchId, line.id, { qty: '2.000' });
    await ready(manager, made.dispatchId);
    expect(
      (
        await asPrincipal(manager, (ctx) =>
          readDispatchSheet(ctx, { entityId: E, dispatchId: made.dispatchId }),
        )
      ).needsEwayBill,
    ).toBe(true);
    const leave = () => run(manager, departDispatch, { entityId: E, dispatchId: made.dispatchId });
    await expect(leave()).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'eway_bill_required' },
    });
    await expect(
      direct(manager, sql`select app.dispatch_depart(${made.dispatchId}::uuid, null, null, null)`),
    ).rejects.toMatchObject({ details: { reason: 'eway_bill_required' } });
    await eway(accounts, made.dispatchId, { vehicleNo: 'RJ14AB1234' });
    expect((await leave()).state).toBe('in_transit');
  });
});

describe('package labels (INV-07)', () => {
  interface Packed {
    dispatchId: string;
    challanNo: string;
    /** Its packages' ids, in their order. */
    packages: string[];
  }

  /** A dispatch of two packages of one item each, picked and ready. */
  async function packed(kind: 'delivery' | 'collect' | 'transfer'): Promise<Packed> {
    const item = await freshItem();
    await gain(s.binA, item, '2', undefined, '250.00');
    const made =
      kind === 'transfer'
        ? await run(manager, createDispatch, {
            entityId: E,
            kind,
            hubId: s.hub,
            toHubId: s.otherHub,
            lines: [{ itemId: item, qty: '2.000' }],
          })
        : await run(manager, createDispatch, {
            entityId: E,
            kind,
            hubId: s.hub,
            salesOrderId: (await confirmedOrder([{ itemId: item, qty: '2.000', total: '500.00' }]))
              .orderId,
          });
    const [line] = await linesOf(made.dispatchId);
    if (!line) throw new Error('no line');
    await pick(manager, made.dispatchId, line.id, { qty: '2.000' });
    const one = { lines: [{ lineId: line.id, qty: '1.000' }] };
    const { challanNo } = await ready(manager, made.dispatchId, { packages: [one, one] });
    const sheet = await asPrincipal(manager, (ctx) =>
      readDispatchSheet(ctx, { entityId: E, dispatchId: made.dispatchId }),
    );
    expect(sheet.packages.map((p) => p.packageNo)).toEqual([1, 2]);
    if (challanNo === null) throw new Error('no challan');
    return { dispatchId: made.dispatchId, challanNo, packages: sheet.packages.map((p) => p.id) };
  }

  const print = (who: Principal, ids: readonly string[], entityId = E) =>
    run<LabelSheetDto>(who, printLabels, { entityId, labelKind: 'package', ids });
  const load = (ids: readonly string[], entityId = E) =>
    asPrincipal({ ...workers(), entityIds: [entityId] }, (ctx) =>
      loadLabelsForPrint(ctx, 'package', ids),
    );

  it('are asked for on their own stock, and say where each package goes', async () => {
    const { packages, challanNo } = await packed('delivery');
    await asMigrator(
      (m) => m`update customer_sites set village = 'Rampura', tehsil = 'Chomu', district = 'Jaipur'
                where id = ${f.site}`,
    );
    const sheet = await print(manager, packages);
    expect(sheet).toMatchObject({ labelKind: 'package', size: '100x50', count: 2 });
    const [event] = await eventsOf(sheet.sheetId);
    expect(event).toMatchObject({
      type: 'print.labels.requested',
      payload_json: { labelKind: 'package', size: '100x50', ids: packages },
    });
    const label = {
      hubName: `Hub ${s.tag}`,
      hubCode: `H${s.tag}`,
      challanNo,
      packageCount: 2,
      toName: `Reservation farm ${f.tag}`,
      place: `Rampura, Chomu, Jaipur ${PIN}`,
    };
    // In the order asked, each once.
    expect(await load([...packages].reverse())).toEqual({
      labelKind: 'package',
      labels: [
        { id: packages[1], packageNo: 2, ...label },
        { id: packages[0], packageNo: 1, ...label },
      ],
    });
    // The label opens no record of its own when scanned.
    expect(
      await asPrincipal(manager, (ctx) =>
        resolveScannedCode(ctx, { code: labelPayload('package', packages[0] ?? '') }),
      ),
    ).toEqual({ outcome: 'unknown' });
  });

  it('name the receiving hub of a transfer, and no place for a customer who collects', async () => {
    const transfer = await packed('transfer');
    await asMigrator(
      (m) => m`update warehouses set address = 'Plot 9, Bagru' where id = ${s.otherHub}`,
    );
    expect((await load(transfer.packages)).labels[0]).toMatchObject({
      toName: `Other hub ${s.tag}`,
      place: 'Plot 9, Bagru, 302002',
    });
    const collected = await packed('collect');
    expect((await load(collected.packages)).labels[0]).toMatchObject({
      toName: `Reservation farm ${f.tag}`,
      place: null,
    });
  });

  it('are refused without the grant, in another company, and once the dispatch is cancelled', async () => {
    const { packages, dispatchId } = await packed('delivery');
    // The General Manager sends dispatches but does not print labels, as for serials and bins.
    for (const who of [gm, lc, accounts]) {
      await expect(print(who, packages)).rejects.toMatchObject({ code: 'forbidden' });
    }
    await expect(print(managerOther, packages)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(print(managerOther, packages, 3)).rejects.toMatchObject({
      details: { reason: 'label_target_missing' },
    });
    expect((await load(packages, 3)).labels).toEqual([]);
    await expect(
      asPrincipal(manager, (ctx) => loadLabelsForPrint(ctx, 'package', packages)),
    ).rejects.toMatchObject({ cause: { code: '42501' } });

    await run(manager, cancelDispatch, {
      entityId: E,
      dispatchId,
      reason: 'Customer asked to wait',
    });
    await expect(print(manager, packages)).rejects.toMatchObject({
      details: { reason: 'label_target_missing' },
    });
    expect((await load(packages)).labels).toEqual([]);
  });

  it('are printed again with why, audited on each package', async () => {
    const { packages } = await packed('delivery');
    await run(manager, reprintLabels, {
      entityId: E,
      labelKind: 'package',
      ids: packages,
      note: 'Label torn in loading',
    });
    const rows = await asMigrator(
      (m) => m<{ aggregate_type: string; entity_id: number; after_json: unknown }[]>`
        select aggregate_type, entity_id, after_json from audit_logs
         where command = 'inventory.label.reprint' and aggregate_id in ${m(packages)}`,
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      aggregate_type: 'package',
      entity_id: E,
      after_json: { labelKind: 'package', labelCount: 2, labelNote: 'Label torn in loading' },
    });
  });
});

describe('the delivery challan’s print', () => {
  it('prints a kit as the order’s kit line with its value, its parts under it without one', async () => {
    const kit = newId();
    const panel = await freshItem();
    const inverter = await freshItem(true);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into kits (id, sku, name) values (${kit}, ${`DK-${f.tag}`}, ${`Dispatch kit ${f.tag}`})`;
        await tx`insert into kit_components (id, kit_id, item_id, qty) values
          (${newId()}, ${kit}, ${panel}, 2), (${newId()}, ${kit}, ${inverter}, 1)`;
      }),
    );
    await gain(s.binA, panel, '2');
    await gain(s.binA, inverter, '1', `KI-${f.tag}-1`);
    // An order line of the kit, at its total with GST.
    const orderId = newId();
    const lineId = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id, tier_id,
                   place_of_supply_state, supply_kind, subtotal, cgst, sgst, igst, tax_total, round_off,
                   grand_total, created_by)
          values (${orderId}, ${E}, ${`DK${f.tag}`}, '2098-99', ${f.account}, 'farm', ${f.site}, ${f.tierId},
                  '08', 'intra', 47200, 0, 0, 0, 0, 0, 47200, ${lc.id})`;
        await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, kit_id, sku,
                   description, unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value, cgst,
                   sgst, igst, line_total)
          values (${lineId}, ${E}, ${orderId}, 1, ${kit}, ${`DK-${f.tag}`}, 'Dispatch test kit', 'set', 1, 0,
                  '8541', ${f.taxRate}, 12.00, 47200, 0, 0, 0, 47200)`;
      }),
    );
    await run(lc, confirmSalesOrder, { entityId: E, orderId });
    await asMigrator(
      (
        m,
      ) => m`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                                               paid_amount, due_rule, state, created_by)
        values (${newId()}, ${E}, ${orderId}, 1, 'advance', 'Advance', 47200, 47200, 'on_confirmation',
                'paid', ${lc.id})`,
    );
    const made = await create(manager, orderId);
    for (const l of await linesOf(made.dispatchId)) {
      await pick(
        manager,
        made.dispatchId,
        l.id,
        l.itemId === inverter ? { serialNos: [`KI-${f.tag}-1`] } : { qty: '2.000' },
      );
    }
    await ready(manager, made.dispatchId);
    const [challan] = await asMigrator(
      (m) =>
        m<
          { id: string }[]
        >`select id from delivery_challans where dispatch_id = ${made.dispatchId}`,
    );
    const printed = await asPrincipal(workers(), (ctx) =>
      loadChallanForPrint(ctx, challan?.id ?? ''),
    );
    // The hub the goods leave from, with its address as recorded.
    const [hub] = await asMigrator(
      (m) => m<
        { name: string; address: string | null; pin: string | null }[]
      >`select h.name, h.address, h.pin_code as pin
                 from dispatches d join warehouses h on h.id = d.from_warehouse_id
                where d.id = ${made.dispatchId}`,
    );
    expect(printed.fromHub).toMatchObject({
      name: hub?.name,
      address: hub?.address,
      pin: hub?.pin,
    });
    expect(printed.lines).toHaveLength(1);
    expect(printed.lines[0]).toMatchObject({
      kit: true,
      qty: '1',
      value: '47200.00',
      description: 'Dispatch test kit',
    });
    expect(printed.lines[0]?.components.map((c) => [c.qty, c.serials])).toEqual([
      ['2.000', []],
      ['1.000', [`KI-${f.tag}-1`]],
    ]);
    expect(printed.consignmentValue).toBe('47200.00');
    // Only the worker prints it; a person reads the challan's PDF, not this.
    await expect(
      asPrincipal(manager, (ctx) => loadChallanForPrint(ctx, challan?.id ?? '')),
    ).rejects.toBeTruthy();
    // The worker attaches the recorded PDF once; another file is refused.
    const pdf = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                  status, created_by)
        values (${pdf}, ${E}, 'challan_pdf', 'test', ${`test/${pdf}`}, 'challan.pdf', 'application/pdf',
                1, ${'c'.repeat(64)}, 'ready', ${SYSTEM_WORKERS_PRINCIPAL_ID})`,
    );
    const attach = { entityId: E, challanId: challan?.id ?? '', fileId: pdf, version: 1 };
    expect(await run(workers(), attachChallanPdf, attach)).toEqual({
      challanId: challan?.id,
      pdfFileId: pdf,
    });
    expect(await run(workers(), attachChallanPdf, attach)).toMatchObject({ pdfFileId: pdf });
    await expect(run(manager, attachChallanPdf, attach)).rejects.toMatchObject({
      code: 'forbidden',
    });
    // The workers act only for the company of the request: another company is refused.
    await expect(
      run(workers(), attachChallanPdf, { ...attach, entityId: 3 }),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('keeps both files of a dispatch cancelled after its challan was printed, the marked one once', async () => {
    const { dispatchId } = await readyDispatchOf('1000.00');
    const [challan] = await asMigrator(
      (m) => m<{ id: string }[]>`
        select id from delivery_challans where dispatch_id = ${dispatchId}`,
    );
    const challanId = challan?.id ?? '';
    const pdf = async () => {
      const id = newId();
      await asMigrator(
        (
          m,
        ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                    status, created_by)
          values (${id}, ${E}, 'challan_pdf', 'test', ${`test/${id}`}, 'challan.pdf', 'application/pdf',
                  1, ${'c'.repeat(64)}, 'ready', ${SYSTEM_WORKERS_PRINCIPAL_ID})`,
      );
      return id;
    };
    const attach = (fileId: string, version: number) =>
      run(workers(), attachChallanPdf, { entityId: E, challanId, fileId, version });
    const load = () => asPrincipal(workers(), (ctx) => loadChallanForPrint(ctx, challanId));
    const sheet = () =>
      asPrincipal(manager, (ctx) => readDispatchSheet(ctx, { entityId: E, dispatchId }));
    const [first, marked, third] = [await pdf(), await pdf(), await pdf()];
    await attach(first, 1);
    // A live dispatch has no marked challan.
    await expect(attach(marked, 2)).rejects.toMatchObject({ code: 'conflict' });
    expect(await load()).toMatchObject({ state: 'ready', cancelledAt: null });
    expect((await sheet()).challan).toMatchObject({ pdfFileId: first, cancelledPdfFileId: null });

    await run(manager, cancelDispatch, {
      entityId: E,
      dispatchId,
      reason: 'Customer asked to wait',
    });
    const printed = await load();
    const [stored] = await asMigrator(
      (m) => m<{ at: Date }[]>`
        select state_changed_at as at from dispatches where id = ${dispatchId}`,
    );
    expect(printed.state).toBe('cancelled');
    expect(new Date(printed.cancelledAt ?? '')).toEqual(stored?.at);
    // The goods it listed are still listed; why it was cancelled is never in the answer.
    expect(printed.lines).toHaveLength(1);
    expect(JSON.stringify(printed)).not.toContain('Customer asked to wait');

    expect(await attach(marked, 2)).toMatchObject({ pdfFileId: marked });
    expect(await attach(marked, 2)).toMatchObject({ pdfFileId: marked });
    await expect(attach(third, 2)).rejects.toMatchObject({ code: 'conflict' });
    await expect(attach(third, 1)).rejects.toMatchObject({ code: 'conflict' });
    expect((await sheet()).challan).toMatchObject({
      pdfFileId: first,
      cancelledPdfFileId: marked,
    });
  });
});

describe('the dispatched milestone (WA-01)', () => {
  it('goes to the customer’s chat, never to one on a number the company no longer uses', async () => {
    const template = await run<{ id: string }>(exec, registerWhatsAppTemplate, {
      entityId: E,
      name: `d2_dispatched_ok_${f.tag.toLowerCase()}`,
      label: 'D2 test dispatched, approved',
      category: 'utility',
      params: ['Order', 'Challan'],
    });
    await asMigrator(
      (m) => m`update whatsapp_templates set status = 'approved' where id = ${template.id}`,
    );
    await run(exec, setWhatsAppMilestone, {
      entityId: E,
      milestone: 'dispatched',
      templateId: template.id,
    });
    const channel = await whatsappChannel(E);
    const [contact, thread, phone] = [newId(), newId(), testPhone()];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into contacts (id, name, created_by)
          values (${contact}, 'D2 whatsapp contact', ${exec.id})`;
        await tx`insert into contact_phones (id, contact_id, e164, is_whatsapp, created_by)
          values (${newId()}, ${contact}, ${`+91${phone}`}, true, ${exec.id})`;
        await tx`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${f.account}, ${contact}, 'owner', ${exec.id})`;
        await tx`insert into consents (id, contact_id, channel, purpose, source, text_version,
                                       given_at, created_by)
          values (${newId()}, ${contact}, 'whatsapp', 'service', 'whatsapp_opt_in', 'd2-test', now(),
                  ${exec.id})`;
        await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id,
                                               last_inbound_at, created_by)
          values (${thread}, ${E}, ${channel.channelId}, ${`91${phone}`}, ${f.account}, now(),
                  ${exec.id})`;
      }),
    );
    const sendLeft = async () => {
      const { dispatchId } = await readyDispatchOf('1000.00');
      await run(manager, departDispatch, { entityId: E, dispatchId });
      return run<{ outcome: string; threadId: string | null }>(workers(), sendWhatsAppMilestone, {
        entityId: E,
        milestone: 'dispatched',
        subjectKind: 'dispatch',
        subjectId: dispatchId,
        threadId: null,
        values: ['SO', 'DC'],
      });
    };
    expect(await sendLeft()).toMatchObject({ outcome: 'queued', threadId: thread });
    await onFormerNumber(thread);
    expect(await sendLeft()).toMatchObject({ outcome: 'no_chat', threadId: null });
  });

  it('goes once for each delivery that left, never for a collection, with the order and challan numbers', async () => {
    const template = await run<{ id: string }>(exec, registerWhatsAppTemplate, {
      entityId: E,
      name: `d2_dispatched_${f.tag.toLowerCase()}`,
      label: 'D2 test dispatched',
      category: 'utility',
      params: ['Order', 'Challan'],
    });
    await run(exec, setWhatsAppMilestone, {
      entityId: E,
      milestone: 'dispatched',
      templateId: template.id,
    });
    const { dispatchId } = await readyDispatchOf('1000.00');
    const send = () =>
      run<{ outcome: string }>(workers(), sendWhatsAppMilestone, {
        entityId: E,
        milestone: 'dispatched',
        subjectKind: 'dispatch',
        subjectId: dispatchId,
        threadId: null,
        values: ['SO', 'DC'],
      });
    // Not yet left: not due.
    expect((await send()).outcome).toBe('not_due');
    await run(manager, departDispatch, { entityId: E, dispatchId });
    const subject = await asPrincipal(workers(), (ctx) =>
      readMilestoneSubject(ctx, {
        entityId: E,
        milestone: 'dispatched',
        subjectKind: 'dispatch',
        subjectId: dispatchId,
        threadId: null,
      }),
    );
    expect(subject).toMatchObject({ grandTotal: null, alreadySent: false });
    expect(subject?.ref).toMatch(/^D/);
    expect(subject?.detailRef).toMatch(/DC/);
    // The template is not approved: held, once; a repeat sends nothing.
    expect((await send()).outcome).toBe('held');
    expect((await send()).outcome).toBe('already');
    // A collection at the hub is not told.
    const item = await freshItem();
    await gain(s.binA, item, '1');
    const { orderId } = await confirmedOrder([{ itemId: item, qty: '1', total: '100.00' }]);
    const collect = await run(manager, createDispatch, {
      entityId: E,
      kind: 'collect',
      salesOrderId: orderId,
      hubId: s.hub,
    });
    const [line] = await linesOf(collect.dispatchId);
    if (!line) throw new Error('no line');
    await pick(manager, collect.dispatchId, line.id, { qty: '1.000' });
    await ready(manager, collect.dispatchId);
    await run(manager, departDispatch, { entityId: E, dispatchId: collect.dispatchId });
    expect(
      (
        await run<{ outcome: string }>(workers(), sendWhatsAppMilestone, {
          entityId: E,
          milestone: 'dispatched',
          subjectKind: 'dispatch',
          subjectId: collect.dispatchId,
          threadId: null,
          values: ['SO', 'DC'],
        })
      ).outcome,
    ).toBe('not_due');
  });
});
