import { newId, type Principal, type ReturnChangedDto } from '@shakti/contracts';
import { adjustStock } from '../../src/commands/inventory/stock';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AnyCommand } from '../../src/command/define-command';
import {
  cancelStockCount,
  recordStockCount,
  startStockCount,
  submitStockCount,
} from '../../src/commands/inventory/counts';
import {
  cancelDispatch,
  departDispatch,
  pickDispatch,
  readyDispatch,
} from '../../src/commands/inventory/dispatch';
import { updateBin } from '../../src/commands/inventory/hubs';
import {
  answerReturn,
  cancelReturn,
  createReturn,
  disposeReturn,
  receiveReturn,
  sendReturn,
  updateReturn,
} from '../../src/commands/inventory/returns';
import {
  logSurplus,
  reuseSurplus,
  scrapSurplus,
  unholdSurplus,
} from '../../src/commands/inventory/surplus';
import { setSerialDcrCertificate } from '../../src/commands/inventory/serial-dcr';
import { closePurchaseOrder } from '../../src/commands/procurement/orders';
import { cancelSalesOrder } from '../../src/commands/sales/cancel-order';
import { getStockCountReview } from '../../src/queries/inventory/counts';
import { readDispatchGates } from '../../src/queries/inventory/dispatch-gates';
import { listLeftovers } from '../../src/queries/inventory/leftovers';
import { listReturnSources, listReturnWork } from '../../src/queries/inventory/return-work';
import {
  listSurplusSuggestions,
  readReturnSheet,
  readReturnSource,
} from '../../src/queries/inventory/returns';
import { getSerial } from '../../src/queries/inventory/stock';
import { stockMove } from '../../src/stock/move';
import { WORKSHOP_DEFAULTS } from '../../src/workshop-defaults';
import { heldCommand, meets } from '../held-command';
import { balanceOf, reservationFixture, reservationsOf } from '../stock/reservation-fixture';
import {
  averageOf,
  completeDispatch,
  confirmedOrder,
  costsOf,
  deliveredOrder,
  dispatchLinesOf,
  draftDispatch,
  freshItem,
  gain,
  ledgerMismatches,
  lotsOf,
  poolMismatches,
  receivedOrder,
  run,
  serialOf,
  type ReturnsWorld,
} from '../stock/returns-fixture';
import { stockFixture } from '../stock/stock-fixture';
import { executeCommand, executeQuery } from '../../src/command/execute';
import { expectHeldToPage } from '../held-to-page';
import { returnReceived, returnSeen, returnShown } from '../fixtures/seen';

afterAll(closeDb);

/**
 * R2 (docs/03-roadmap-appendix/phase3.md §9.1, docs/runs/phase3/r2-returns-surplus.md): leftover
 * stock stays at zero value by every path and never moves the moving average; a customer return
 * enters quarantine at the cost it left with, the order's delivered quantity falls and the order
 * moves back, each decision keeps the ledger equal to its movements; an order is cancelled after
 * dispatch only once everything delivered is back, with no reservation restored; a supplier return
 * lowers the purchase order's received quantity; leftovers held for a dispatch leave with it at
 * zero cost and a cancelled dispatch puts them back; the pool equals the surplus bins throughout.
 */

const E = 2;
let w: ReturnsWorld;
let gm: Principal;
let managerOther: Principal;
let store: Principal;

/** The order's need of an item: needed and backordered. */
async function needOf(orderId: string, itemId: string): Promise<{ needed: string; back: string }> {
  const [row] = await asMigrator(
    (m) => m<{ needed: string; back: string }[]>`
      select qty_needed::text as needed, qty_backordered::text as back from reservation_needs
       where sales_order_id = ${orderId} and item_id = ${itemId}`,
  );
  if (!row) throw new Error('no need');
  return row;
}

async function orderState(orderId: string): Promise<string | undefined> {
  const [row] = await asMigrator(
    (m) => m<{ state: string }[]>`select state from sales_orders where id = ${orderId}`,
  );
  return row?.state;
}

async function poState(poId: string): Promise<{ state: string; received: string[] }> {
  const rows = await asMigrator(
    (m) => m<{ state: string; received: string }[]>`
      select p.state, l.qty_received::text as received
        from purchase_orders p join po_lines l on l.po_id = p.id
       where p.id = ${poId} order by l.line_no`,
  );
  return { state: rows[0]?.state ?? '', received: rows.map((r) => r.received) };
}

async function returnLines(
  returnId: string,
): Promise<
  { id: string; itemId: string; qty: string; storage: string; surplus: string; scrapped: string }[]
> {
  return asMigrator(
    (m) => m<
      {
        id: string;
        itemId: string;
        qty: string;
        storage: string;
        surplus: string;
        scrapped: string;
      }[]
    >`
      select id, item_id as "itemId", qty::text as qty, qty_to_storage::text as storage,
             qty_to_surplus::text as surplus, qty_scrapped::text as scrapped
        from stock_return_lines where return_id = ${returnId} order by position`,
  );
}

function eventsOf(aggregateId: string) {
  return asOutboxPublisher(
    (m) => m<{ type: string; payload_json: Record<string, unknown> }[]>`
      select type, payload_json from outbox_events where aggregate_id = ${aggregateId}
       order by created_at, id`,
  );
}

function stock(principal: Principal, lines: Parameters<typeof stockMove>[1]): Promise<string[]> {
  return asPrincipal(principal, ({ tx }) => stockMove(tx, lines));
}

/** The reason a definer called straight (not through its command) refused with, if any. */
async function definerRefusal(principal: Principal, query: SQL): Promise<string | undefined> {
  try {
    await asPrincipal(principal, ({ tx }) => tx.execute(query));
    return undefined;
  } catch (error) {
    const e = error as { constraint_name?: string; cause?: { constraint_name?: string } };
    return e.constraint_name ?? e.cause?.constraint_name ?? String(error);
  }
}

let serialSeq = 0;
function serialNo(): string {
  serialSeq += 1;
  return `RS-${w.f.tag}-${String(serialSeq)}`;
}

// The run's own items leave the catalogue once it is done.
afterAll(async () => {
  await asMigrator(
    (m) => m`update items set archived_at = now()
              where archived_at is null and sku like ${`RT-${w.f.tag}-%`}`,
  );
});

beforeAll(async () => {
  const exec = await createTestPrincipal('executive');
  const manager = await createTestPrincipal('inventory_manager', [E]);
  const checker = await createTestPrincipal('inventory_manager', [E]);
  const lc = await createTestPrincipal('tele_caller_lc', [E]);
  gm = await createTestPrincipal('general_manager', [E]);
  store = await createTestPrincipal('store_manager', [E]);
  managerOther = await createTestPrincipal('inventory_manager', [3]);
  const s = await stockFixture(exec.id);
  const f = await reservationFixture(E, lc.id, '302044');
  const quarantine = newId();
  const surplus = newId();
  const vendor = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into bins (id, warehouse_id, code, kind, created_by) values
        (${quarantine}, ${s.hub}, 'Q1', 'quarantine', ${exec.id}),
        (${surplus}, ${s.hub}, 'S1', 'surplus', ${exec.id})`;
      await tx`insert into vendors (id, name, state_code, created_by)
        values (${vendor}, ${`Return vendor ${f.tag}`}, '08', ${exec.id})`;
    }),
  );
  w = { E, s, f, quarantine, surplus, manager, lc, exec, checker, vendor };
});

describe('leftover stock at zero value (point 2)', () => {
  it('a leftover, a count gain and loss, an adjustment and a write-off leave the averages, and a later receipt averages the costed stock only', async () => {
    const item = await freshItem(w);
    const { dispatchId } = await deliveredOrder(w, [{ itemId: item, qty: '4', unitCost: '100' }]);
    await gain(w, w.s.binA, item, '6', '100');
    const before = await averageOf(E, item);
    expect(before).toEqual({ avg: '100.0000', last: '100.0000' });

    // Leftovers back from the dispatch, into the hub's surplus bin at zero.
    const logged = await run<{ qty: string; movementCount: number }>(w.manager, logSurplus, {
      entityId: E,
      source: 'dispatch',
      dispatchId,
      lines: [{ itemId: item, qty: '3' }],
    });
    expect(logged).toMatchObject({ qty: '3.000', movementCount: 1 });
    const surplusIn = (await costsOf('dispatch', dispatchId)).filter(
      (c) => c.reason === 'surplus_in',
    );
    expect(surplusIn.map((c) => c.cost)).toEqual(['0.0000']);
    expect(await averageOf(E, item)).toEqual(before);

    // A count's gain and loss, an adjustment gain at a cost given, all at zero in the surplus bin.
    await stock(w.manager, [
      { reason: 'count', entityId: E, itemId: item, toBinId: w.surplus, qty: '2' },
    ]);
    await stock(w.manager, [
      { reason: 'count', entityId: E, itemId: item, fromBinId: w.surplus, qty: '1' },
    ]);
    const [adjusted] = await stock(w.manager, [
      {
        reason: 'adjust_gain',
        entityId: E,
        itemId: item,
        toBinId: w.surplus,
        qty: '1',
        unitCost: '999.0000',
      },
    ]);
    expect(await averageOf(E, item)).toEqual(before);
    const [adjustCost] = await asMigrator(
      (m) => m<{ c: string }[]>`select unit_cost::text as c from stock_movement_costs
                                 where movement_id = ${adjusted ?? ''}`,
    );
    expect(adjustCost?.c).toBe('0.0000');

    // The count's loss took the oldest available lot's unit (the dispatch's), split off as its
    // own row; a write-off of part of the lot splits it again.
    const lots = await lotsOf(item);
    const fromDispatch = lots.find((l) => l.sourceKind === 'dispatch' && l.parentId === null);
    expect(fromDispatch).toMatchObject({ qty: '2.000', state: 'available' });
    expect(lots.map((l) => [l.sourceKind, l.state]).sort()).toEqual([
      ['adjustment', 'available'],
      ['count', 'available'],
      ['dispatch', 'available'],
      ['dispatch', 'scrapped'],
    ]);
    await run(w.manager, scrapSurplus, {
      entityId: E,
      lotId: fromDispatch?.id,
      qty: '1',
      reason: 'Cracked in the yard',
    });
    const after = await lotsOf(item);
    expect(after.find((l) => l.id === fromDispatch?.id)).toMatchObject({
      qty: '1.000',
      state: 'available',
    });
    expect(
      after.filter((l) => l.parentId === fromDispatch?.id).map((l) => [l.qty, l.state]),
    ).toEqual([
      ['1.000', 'scrapped'],
      ['1.000', 'scrapped'],
    ]);
    expect(await averageOf(E, item)).toEqual(before);

    // A later receipt: 6 costed units at ₹100 and 6 more at ₹130 average ₹115, whatever the
    // surplus bin holds (3 + 2 - 1 + 1 - 1 = 4 units at zero).
    expect((await balanceOf(E, w.surplus, item)).onHand).toBe('4.000');
    await gain(w, w.s.binA, item, '6', '130');
    expect(await averageOf(E, item)).toEqual({ avg: '115.0000', last: '115.0000' });
    expect(await ledgerMismatches(E, item)).toEqual([]);
    expect(await poolMismatches()).toEqual([]);
  });

  it('values a live count’s variance in a surplus bin at zero, as its posting will be', async () => {
    const item = await freshItem(w);
    const { dispatchId } = await deliveredOrder(w, [{ itemId: item, qty: '2', unitCost: '100' }]);
    await run(w.manager, logSurplus, {
      entityId: E,
      source: 'dispatch',
      dispatchId,
      lines: [{ itemId: item, qty: '2' }],
    });
    expect((await averageOf(E, item)).avg).toBe('100.0000');
    const count = await run<{ id: string }>(w.manager, startStockCount, {
      entityId: E,
      hubId: w.s.hub,
      scope: 'items',
      itemIds: [item],
    });
    await run(store, recordStockCount, {
      countId: count.id,
      binId: w.surplus,
      itemId: item,
      qty: '1',
    });
    await run(w.manager, submitStockCount, { countId: count.id });
    const seen = await asPrincipal({ ...w.exec, entityIds: [E] }, (ctx) =>
      getStockCountReview(ctx, { countId: count.id }),
    );
    expect(seen.showsValues).toBe(true);
    expect(seen.lines.find((l) => l.binId === w.surplus)?.value).toBe('0.00');
    expect(seen.netValue).toBe('0.00');
    await run(w.manager, cancelStockCount, { countId: count.id, cancelReason: 'Checked only' });
  });

  it('refuses a move between a surplus bin and a costed one, a reversal touching one, leftovers posted outside their screens, and a bin holding stock changing to or from surplus', async () => {
    const item = await freshItem(w);
    await gain(w, w.s.binA, item, '5', '100');
    const [inSurplus] = await stock(w.manager, [
      { reason: 'adjust_gain', entityId: E, itemId: item, toBinId: w.surplus, qty: '2' },
    ]);
    const refused = (lines: Parameters<typeof stockMove>[1]) =>
      expect(stock(w.exec, lines)).rejects.toMatchObject({
        details: { reason: 'stock_surplus_bin' },
      });
    await refused([
      {
        reason: 'transfer',
        entityId: E,
        itemId: item,
        fromBinId: w.s.binA,
        toBinId: w.surplus,
        qty: '1',
      },
    ]);
    await refused([
      {
        reason: 'transfer',
        entityId: E,
        itemId: item,
        fromBinId: w.surplus,
        toBinId: w.s.binA,
        qty: '1',
      },
    ]);
    await refused([
      { reason: 'surplus_in', entityId: E, itemId: item, toBinId: w.s.binA, qty: '1' },
    ]);
    await refused([
      { reason: 'surplus_out', entityId: E, itemId: item, fromBinId: w.s.binA, qty: '1' },
    ]);
    await refused([{ reason: 'reversal', reversesId: inSurplus ?? '' }]);
    await expect(
      stock(w.exec, [
        { reason: 'surplus_in', entityId: E, itemId: item, toBinId: w.surplus, qty: '1' },
      ]),
    ).rejects.toMatchObject({ details: { reason: 'stock_surplus_only' } });
    // A surplus bin holding stock keeps its kind; a storage bin holding stock never becomes one.
    await expect(
      run(w.exec, updateBin, { binId: w.surplus, code: 'S1', kind: 'storage' }),
    ).rejects.toMatchObject({ details: { reason: 'bin_holds_stock' } });
    await expect(
      run(w.exec, updateBin, { binId: w.s.binA, code: 'A1', kind: 'surplus' }),
    ).rejects.toMatchObject({ details: { reason: 'bin_holds_stock' } });
    expect(await poolMismatches()).toEqual([]);
  });

  it('refuses a loss that would take leftovers held for a dispatch', async () => {
    const item = await freshItem(w);
    const { dispatchId } = await deliveredOrder(w, [{ itemId: item, qty: '2', unitCost: '50' }]);
    await run(w.manager, logSurplus, {
      entityId: E,
      source: 'dispatch',
      dispatchId,
      lines: [{ itemId: item, qty: '2' }],
    });
    await gain(w, w.s.binA, item, '2', '50');
    const { orderId } = await confirmedOrder(w, [{ itemId: item, qty: '2', total: '100.00' }]);
    const draft = await draftDispatch(w, orderId);
    const [line] = await dispatchLinesOf(draft);
    const [lot] = await lotsOf(item);
    await run(w.manager, reuseSurplus, {
      entityId: E,
      dispatchId: draft,
      lineId: line?.id,
      lots: [{ lotId: lot?.id, qty: '2' }],
    });
    await expect(
      stock(w.manager, [
        { reason: 'adjust_loss', entityId: E, itemId: item, fromBinId: w.surplus, qty: '1' },
      ]),
    ).rejects.toMatchObject({ details: { reason: 'surplus_lot_held' } });
    expect(await poolMismatches()).toEqual([]);
  });
});

describe('customer returns (point 4)', () => {
  let pump: string;
  let panel: string;
  let serials: string[];
  let orderId: string;
  let dispatchId: string;
  let returnId: string;

  it('enters quarantine at the cost its issue left with; the order’s delivered quantity falls, it moves back and the quantity is back on order', async () => {
    pump = await freshItem(w, true);
    panel = await freshItem(w);
    serials = [serialNo(), serialNo()];
    ({ orderId, dispatchId } = await deliveredOrder(w, [
      { itemId: pump, qty: '2', unitCost: '500', serialNos: serials },
      { itemId: panel, qty: '5', unitCost: '40' },
    ]));
    expect(await orderState(orderId)).toBe('dispatched');
    const lines = await dispatchLinesOf(dispatchId);
    const pumpLine = lines.find((l) => l.itemId === pump);
    const panelLine = lines.find((l) => l.itemId === panel);

    const made = await run<ReturnChangedDto>(w.manager, createReturn, {
      entityId: E,
      kind: 'customer',
      dispatchId,
      reason: 'Customer sent back the extra',
      lines: [
        { sourceLineId: pumpLine?.id, serialNos: [serials[0]] },
        { sourceLineId: panelLine?.id, qty: '3' },
      ],
    });
    expect(made).toMatchObject({ kind: 'customer', state: 'draft', orderState: null });
    returnId = made.returnId;

    const received = await run<ReturnChangedDto>(
      w.manager,
      receiveReturn,
      await returnReceived(w.manager, E, returnId),
    );
    expect(received).toMatchObject({ state: 'received', orderState: 'partially_dispatched' });
    expect(await orderState(orderId)).toBe('partially_dispatched');

    // At the cost each issue left with: the serial's own, the panels' at ₹40.
    // In the order of the return's lines.
    expect((await costsOf('stock_return', returnId)).map((c) => [c.reason, c.qty, c.cost])).toEqual(
      [
        ['return_customer', '1.000', '500.0000'],
        ['return_customer', '3.000', '40.0000'],
      ],
    );
    // The cost is read only with finance.cost.read: the Inventory Manager reads none of it.
    const seen = await asPrincipal(w.manager, async ({ tx }) =>
      tx.execute(sql`select c.unit_cost from stock_movement_costs c
                       join stock_movements m on m.id = c.movement_id
                      where m.ref_type = 'stock_return' and m.ref_id = ${returnId}`),
    );
    expect(seen).toHaveLength(0);
    expect(await serialOf(pump, serials[0] ?? '')).toMatchObject({
      state: 'faulty',
      binId: w.quarantine,
    });

    // Back on order, and the order's dispatched quantity is delivered less returned.
    expect(await needOf(orderId, pump)).toEqual({ needed: '2.000', back: '1.000' });
    expect(await needOf(orderId, panel)).toEqual({ needed: '5.000', back: '3.000' });
    const availability = (await asPrincipal(w.manager, ({ tx }) =>
      tx.execute(sql`select qty_dispatched::text as d from app.line_availability('order', ${orderId}::uuid)
                      order by line_position`),
    )) as unknown as { d: string }[];
    expect(availability.map((a) => Number(a.d))).toEqual([1, 2]);
    expect(await ledgerMismatches(E, pump)).toEqual([]);
    expect(await ledgerMismatches(E, panel)).toEqual([]);
    const events = (await eventsOf(returnId)).map((e) => e.type);
    expect(events).toContain('inventory.return.received');
    const payload = (await eventsOf(returnId)).find((e) => e.type === 'inventory.return.received');
    expect(payload?.payload_json).toMatchObject({
      returnId,
      dispatchId,
      salesOrderId: orderId,
      qty: '4.000',
    });
  });

  it('decides each line: a serial to storage, part to leftover stock, the rest written off, then closes', async () => {
    const lines = await returnLines(returnId);
    const pumpLine = lines.find((l) => l.itemId === pump);
    const panelLine = lines.find((l) => l.itemId === panel);
    const dispose = (input: Record<string, unknown>) =>
      run<ReturnChangedDto>(w.manager, disposeReturn, { entityId: E, returnId, ...input });

    await dispose({
      lineId: pumpLine?.id,
      decision: 'storage',
      serialNos: [serials[0]],
      binId: w.s.binB,
    });
    expect(await serialOf(pump, serials[0] ?? '')).toMatchObject({
      state: 'in_stock',
      binId: w.s.binB,
      accountId: null,
    });
    await expect(
      dispose({ lineId: panelLine?.id, decision: 'surplus', qty: '4' }),
    ).rejects.toMatchObject({ details: { reason: 'return_dispose_exceeds' } });
    const before = await averageOf(E, panel);
    await dispose({ lineId: panelLine?.id, decision: 'surplus', qty: '1' });
    expect(await averageOf(E, panel)).toEqual(before);
    const lots = await lotsOf(panel);
    expect(lots).toMatchObject([{ qty: '1.000', state: 'available', sourceKind: 'return' }]);
    // A write-off says why, by the definer too.
    expect(
      await definerRefusal(
        w.manager,
        sql`select app.stock_return_dispose(${returnId}::uuid, ${panelLine?.id ?? ''}::uuid, 'scrapped',
                   1, null, null, null)`,
      ),
    ).toBe('return_note_required');
    const closed = await dispose({
      lineId: panelLine?.id,
      decision: 'scrapped',
      qty: '2',
      note: 'Cracked frames',
    });
    expect(closed.state).toBe('closed');
    expect((await returnLines(returnId)).map((l) => [l.storage, l.surplus, l.scrapped])).toEqual([
      ['1.000', '0.000', '0.000'],
      ['0.000', '1.000', '2.000'],
    ]);
    const types = (await eventsOf(returnId)).map((e) => e.type);
    expect(types).toContain('inventory.return.closed');
    expect(types).toContain('inventory.surplus.logged');
    expect(await ledgerMismatches(E, pump)).toEqual([]);
    expect(await ledgerMismatches(E, panel)).toEqual([]);
    expect(await poolMismatches()).toEqual([]);
  });

  it('lists each of 60 units sent to leftover stock in one step as in it last, never as out of quarantine', async () => {
    const item = await freshItem(w, true);
    const units = Array.from({ length: 60 }, () => serialNo());
    const sent = await deliveredOrder(w, [
      { itemId: item, qty: '60', unitCost: '500', serialNos: units },
    ]);
    const [line] = await dispatchLinesOf(sent.dispatchId);
    const made = await run<ReturnChangedDto>(w.manager, createReturn, {
      entityId: E,
      kind: 'customer',
      dispatchId: sent.dispatchId,
      reason: 'The site was given up',
      lines: [{ sourceLineId: line?.id, serialNos: units }],
    });
    await run(w.manager, receiveReturn, await returnReceived(w.manager, E, made.returnId));
    const [returned] = await returnLines(made.returnId);
    await run(w.manager, disposeReturn, {
      entityId: E,
      returnId: made.returnId,
      lineId: returned?.id,
      decision: 'surplus',
      serialNos: units,
    });
    const ids = await asMigrator(
      (m) => m<{ id: string }[]>`select id from serials where item_id = ${item}`,
    );
    const newest = await asPrincipal(w.manager, async (ctx) => {
      const lines: (string | null)[] = [];
      for (const { id } of ids) {
        const serial = await getSerial(ctx, { entityId: E, serialId: id });
        lines.push(serial.movements[0]?.to?.id ?? null);
      }
      return lines;
    });
    expect(newest).toEqual(units.map(() => w.surplus));
  });

  it('refuses more than the customer holds, a serial of another dispatch, a dispatch not delivered and a hub with no quarantine bin', async () => {
    const lines = await dispatchLinesOf(dispatchId);
    const panelLine = lines.find((l) => l.itemId === panel);
    const pumpLine = lines.find((l) => l.itemId === pump);
    const create = (extra: Record<string, unknown>) =>
      run<ReturnChangedDto>(w.manager, createReturn, {
        entityId: E,
        kind: 'customer',
        dispatchId,
        reason: 'Customer sent back the extra',
        ...extra,
      });
    // 5 delivered, 3 back: 2 left with the customer.
    await expect(
      create({ lines: [{ sourceLineId: panelLine?.id, qty: '3' }] }),
    ).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'return_exceeds_delivered' },
    });
    // The serial already back, and one never on this dispatch.
    await expect(
      create({ lines: [{ sourceLineId: pumpLine?.id, serialNos: [serials[0]] }] }),
    ).rejects.toMatchObject({ details: { reason: 'return_serial_invalid' } });
    await expect(
      create({ lines: [{ sourceLineId: pumpLine?.id, serialNos: ['NOT-ON-IT'] }] }),
    ).rejects.toMatchObject({ details: { reason: 'return_serial_invalid' } });
    // A dispatch not yet delivered.
    const item = await freshItem(w);
    await gain(w, w.s.binA, item, '1', '10');
    const { orderId: open } = await confirmedOrder(w, [{ itemId: item, qty: '1', total: '10.00' }]);
    const draft = await draftDispatch(w, open);
    await expect(
      run(w.manager, createReturn, {
        entityId: E,
        kind: 'customer',
        dispatchId: draft,
        reason: 'Customer sent back the extra',
        lines: [{ sourceLineId: (await dispatchLinesOf(draft))[0]?.id, qty: '1' }],
      }),
    ).rejects.toMatchObject({ details: { reason: 'return_dispatch_invalid' } });

    // The hub with no quarantine bin in use: nothing comes back at a cost until it has one.
    const keptId = (await create({ lines: [{ sourceLineId: panelLine?.id, qty: '1' }] })).returnId;
    const setQuarantineKind = (kind: string) =>
      asMigrator((m) => m`update bins set kind = ${kind} where id = ${w.quarantine}`);
    await setQuarantineKind('storage');
    try {
      await expect(
        run(w.manager, receiveReturn, await returnReceived(w.manager, E, keptId)),
      ).rejects.toMatchObject({ details: { reason: 'return_quarantine_bin_missing' } });
    } finally {
      await setQuarantineKind('quarantine');
    }
    await run(w.manager, cancelReturn, {
      entityId: E,
      returnId: keptId,
      kind: 'customer',
      reason: 'Kept by the customer',
    });
  });
});

describe('cancellation after dispatch (BLUEPRINT §16)', () => {
  it('is refused while anything delivered stays with the customer, then allowed, with the needs released and no reservation restored', async () => {
    const item = await freshItem(w);
    const { orderId, dispatchId } = await deliveredOrder(w, [
      { itemId: item, qty: '2', unitCost: '70' },
    ]);
    const cancel = () =>
      run(gm, cancelSalesOrder, { entityId: E, orderId, reason: 'Customer withdrew the order' });
    // Wholly dispatched: no cancel from there, whatever the guard.
    await expect(cancel()).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'sales_order_transition_not_allowed' },
    });
    expect(
      (
        await asPrincipal(gm, ({ tx }) =>
          tx.execute(sql`select app.order_dispatch_active(${orderId}::uuid) as active`),
        )
      )[0],
    ).toEqual({ active: true });
    const [line] = await dispatchLinesOf(dispatchId);
    const made = await run<ReturnChangedDto>(w.manager, createReturn, {
      entityId: E,
      kind: 'customer',
      dispatchId,
      reason: 'Customer withdrew the order',
      lines: [{ sourceLineId: line?.id, qty: '2' }],
    });
    const received = await run<ReturnChangedDto>(
      w.manager,
      receiveReturn,
      await returnReceived(w.manager, E, made.returnId),
    );
    expect(received.orderState).toBe('confirmed');
    expect(await orderState(orderId)).toBe('confirmed');
    expect(
      (
        await asPrincipal(gm, ({ tx }) =>
          tx.execute(sql`select app.order_dispatch_active(${orderId}::uuid) as active`),
        )
      )[0],
    ).toEqual({ active: false });
    expect(await needOf(orderId, item)).toEqual({ needed: '2.000', back: '2.000' });
    // Confirmed again, the order takes no return until it is dispatched again.
    await expect(
      run(w.manager, createReturn, {
        entityId: E,
        kind: 'customer',
        dispatchId,
        reason: 'Customer withdrew the order',
        lines: [{ sourceLineId: line?.id, qty: '1' }],
      }),
    ).rejects.toMatchObject({ details: { reason: 'return_order_state' } });

    await cancel();
    expect(await orderState(orderId)).toBe('cancelled');
    expect(await needOf(orderId, item)).toMatchObject({ back: '0.000' });
    expect((await reservationsOf(orderId)).filter((r) => r.state === 'active')).toEqual([]);
    // The goods stay in quarantine until the Inventory Manager decides; the ledger holds.
    expect((await balanceOf(E, w.quarantine, item)).onHand).toBe('2.000');
    expect(await ledgerMismatches(E, item)).toEqual([]);
  });
});

describe('supplier returns (point 5)', () => {
  it('sets each serial aside and sends it, sends an untracked line from its bin, lowers the received quantity and leaves the average', async () => {
    const pump = await freshItem(w, true);
    const cable = await freshItem(w);
    const serials = [serialNo(), serialNo()];
    const { poId, receiptId, receiptLines } = await receivedOrder(w, [
      { itemId: pump, qty: '2', rate: '1000', serialNos: serials },
      { itemId: cable, qty: '10', rate: '50' },
    ]);
    expect(await poState(poId)).toEqual({ state: 'received', received: ['2.000', '10.000'] });
    const pumpAvg = await averageOf(E, pump);
    const cableAvg = await averageOf(E, cable);

    const made = await run<ReturnChangedDto>(w.manager, createReturn, {
      entityId: E,
      kind: 'supplier',
      goodsReceiptId: receiptId,
      reason: 'Wrong rating supplied',
      lines: [
        { sourceLineId: receiptLines[pump], serialNos: [serials[0]] },
        { sourceLineId: receiptLines[cable], qty: '4' },
      ],
    });
    const sent = await run<ReturnChangedDto>(
      w.manager,
      sendReturn,
      await returnSeen(w.manager, E, made.returnId),
    );
    expect(sent.state).toBe('sent');
    expect((await costsOf('stock_return', made.returnId)).map((c) => c.reason)).toEqual([
      'return_supplier',
      'return_supplier',
      'return_supplier',
    ]);
    expect(await serialOf(pump, serials[0] ?? '')).toMatchObject({
      state: 'with_supplier',
      binId: null,
    });
    expect(await poState(poId)).toEqual({
      state: 'partially_received',
      received: ['1.000', '6.000'],
    });
    expect(await averageOf(E, pump)).toEqual(pumpAvg);
    expect(await averageOf(E, cable)).toEqual(cableAvg);
    expect(await ledgerMismatches(E, pump)).toEqual([]);
    expect(await ledgerMismatches(E, cable)).toEqual([]);
    expect((await eventsOf(made.returnId)).map((e) => e.type)).toContain('inventory.return.sent');
  });

  it('is refused beyond what the receipt brought in, for reserved stock, and against a closed order', async () => {
    const cable = await freshItem(w);
    const { poId, receiptId, receiptLines } = await receivedOrder(w, [
      { itemId: cable, qty: '5', rate: '50' },
    ]);
    const create = (qty: string) =>
      run<ReturnChangedDto>(w.manager, createReturn, {
        entityId: E,
        kind: 'supplier',
        goodsReceiptId: receiptId,
        reason: 'Wrong rating supplied',
        lines: [{ sourceLineId: receiptLines[cable], qty }],
      });
    await expect(create('6')).rejects.toMatchObject({
      details: { reason: 'return_exceeds_received' },
    });
    // Every unit reserved for an order: the return is refused when it would leave.
    await confirmedOrder(w, [{ itemId: cable, qty: '5', total: '250.00' }]);
    const made = await create('1');
    await expect(
      run(w.manager, sendReturn, await returnSeen(w.manager, E, made.returnId)),
    ).rejects.toMatchObject({ details: { reason: 'stock_reserved_insufficient' } });
    await run(w.manager, cancelReturn, {
      entityId: E,
      returnId: made.returnId,
      kind: 'supplier',
      reason: 'Kept for the order',
    });
    await run(w.manager, closePurchaseOrder, { purchaseOrderId: poId, reason: 'Short-closed' });
    await expect(create('1')).rejects.toMatchObject({ details: { reason: 'return_order_closed' } });
  });

  it('passes the e-way bill gate above the threshold only with the bill and the vehicle', async () => {
    const pump = await freshItem(w, true);
    const serials = [serialNo()];
    const { receiptId, receiptLines } = await receivedOrder(w, [
      { itemId: pump, qty: '1', rate: '60000', serialNos: serials },
    ]);
    const made = await run<ReturnChangedDto>(w.manager, createReturn, {
      entityId: E,
      kind: 'supplier',
      goodsReceiptId: receiptId,
      reason: 'Dead on arrival',
      lines: [{ sourceLineId: receiptLines[pump], serialNos: serials }],
    });
    const seen = await returnSeen(w.manager, E, made.returnId);
    const send = (extra: Record<string, unknown>) =>
      run(w.manager, sendReturn, { ...seen, ...extra });
    const until = new Date(Date.now() + 24 * 3_600_000).toISOString();
    await expect(send({})).rejects.toMatchObject({ details: { reason: 'eway_bill_required' } });
    await expect(send({ ewbNo: '281234567891', ewbValidUntil: until })).rejects.toMatchObject({
      details: { reason: 'vehicle_required' },
    });
    await expect(
      send({ ewbNo: '281234567891', ewbValidUntil: until, vehicleNo: 'RJ14AB1234' }),
    ).resolves.toMatchObject({ state: 'sent' });
  });
  it('sends a serial received into the hub’s quarantine bin from where it is', async () => {
    const pump = await freshItem(w, true);
    const serials = [serialNo(), serialNo()];
    const { poId, receiptId, receiptLines } = await receivedOrder(w, [
      { itemId: pump, qty: '2', rate: '1000', serialNos: serials, binId: w.quarantine },
    ]);
    expect(await serialOf(pump, serials[0] ?? '')).toMatchObject({
      state: 'in_stock',
      binId: w.quarantine,
    });
    const source = await asPrincipal(w.manager, (ctx) =>
      readReturnSource(ctx, { entityId: E, kind: 'supplier', goodsReceiptId: receiptId }),
    );
    expect(source.lines[0]?.serials).toEqual([...serials].sort());
    const made = await run<ReturnChangedDto>(w.manager, createReturn, {
      entityId: E,
      kind: 'supplier',
      goodsReceiptId: receiptId,
      reason: 'Dead on arrival',
      lines: [{ sourceLineId: receiptLines[pump], serialNos: serials }],
    });
    const sent = await run<ReturnChangedDto>(
      w.manager,
      sendReturn,
      await returnSeen(w.manager, E, made.returnId),
    );
    expect(sent.state).toBe('sent');
    // One movement each, out of the quarantine bin: no set-aside into the bin it is already in.
    const moves = await asMigrator(
      (m) => m<{ reason: string; from: string | null; to: string | null }[]>`
        select reason, from_bin_id as from, to_bin_id as to from stock_movements
         where ref_type = 'stock_return' and ref_id = ${made.returnId}`,
    );
    expect(moves).toEqual([
      { reason: 'return_supplier', from: w.quarantine, to: null },
      { reason: 'return_supplier', from: w.quarantine, to: null },
    ]);
    for (const no of serials) {
      expect(await serialOf(pump, no)).toMatchObject({ state: 'with_supplier', binId: null });
    }
    expect(await poState(poId)).toEqual({ state: 'partially_received', received: ['0.000'] });
    expect(await ledgerMismatches(E, pump)).toEqual([]);
  });
});

describe('reuse through the dispatch (point 7)', () => {
  /** An item with 2 leftovers logged from a delivered dispatch and 6 in storage. */
  async function withLeftovers(): Promise<{ item: string; lotId: string }> {
    const item = await freshItem(w);
    const { dispatchId } = await deliveredOrder(w, [{ itemId: item, qty: '3', unitCost: '100' }]);
    await run(w.manager, logSurplus, {
      entityId: E,
      source: 'dispatch',
      dispatchId,
      lines: [{ itemId: item, qty: '2' }],
    });
    await gain(w, w.s.binA, item, '6', '100');
    const [lot] = await lotsOf(item);
    if (!lot) throw new Error('no lot');
    return { item, lotId: lot.id };
  }

  it('holds the lots for the line, frees as much of its reservation, keeps its need whole and issues them at zero on departure', async () => {
    const { item, lotId } = await withLeftovers();
    const { orderId } = await confirmedOrder(w, [{ itemId: item, qty: '4', total: '400.00' }]);
    expect((await balanceOf(E, w.s.binA, item)).reserved).toBe('4.000');
    const draft = await draftDispatch(w, orderId);
    const [line] = await dispatchLinesOf(draft);
    const reused = await run<{ qty: string }>(w.manager, reuseSurplus, {
      entityId: E,
      dispatchId: draft,
      lineId: line?.id,
      lots: [{ lotId, qty: '2' }],
    });
    expect(reused.qty).toBe('2.000');
    expect((await dispatchLinesOf(draft))[0]).toMatchObject({ qty: '4.000', qtyPicked: '2.000' });
    expect((await balanceOf(E, w.s.binA, item)).reserved).toBe('2.000');
    expect(await needOf(orderId, item)).toEqual({ needed: '4.000', back: '0.000' });
    expect((await lotsOf(item))[0]).toMatchObject({ state: 'held' });
    expect(await poolMismatches()).toEqual([]);

    const avg = await averageOf(E, item);
    await completeDispatch(w, draft);
    const out = (await costsOf('dispatch', draft)).filter((c) => c.reason === 'surplus_out');
    expect(out.map((c) => [c.qty, c.cost])).toEqual([['2.000', '0.0000']]);
    expect((await lotsOf(item))[0]).toMatchObject({ state: 'reused' });
    expect(await averageOf(E, item)).toEqual(avg);
    expect(await orderState(orderId)).toBe('dispatched');
    expect(await ledgerMismatches(E, item)).toEqual([]);
    expect(await poolMismatches()).toEqual([]);
    expect((await eventsOf(draft)).map((e) => e.type)).toContain('inventory.surplus.reused');
  });

  it('puts held lots back and the need they covered back on order when the dispatch is cancelled, or the lots are released', async () => {
    const { item, lotId } = await withLeftovers();
    const { orderId } = await confirmedOrder(w, [{ itemId: item, qty: '3', total: '300.00' }]);
    const draft = await draftDispatch(w, orderId);
    const [line] = await dispatchLinesOf(draft);
    await run(w.manager, reuseSurplus, {
      entityId: E,
      dispatchId: draft,
      lineId: line?.id,
      lots: [{ lotId, qty: '1' }],
    });
    // A lot taken in part keeps the rest available; the part held is its own row.
    expect((await lotsOf(item)).map((l) => [l.qty, l.state])).toEqual([
      ['1.000', 'available'],
      ['1.000', 'held'],
    ]);
    const released = await run<{ qty: string }>(w.manager, unholdSurplus, {
      entityId: E,
      dispatchId: draft,
      lineId: line?.id,
      seen: { qty: '1.000' },
    });
    expect(released.qty).toBe('1.000');
    expect((await dispatchLinesOf(draft))[0]).toMatchObject({ qtyPicked: '0.000' });
    expect(await needOf(orderId, item)).toEqual({ needed: '3.000', back: '1.000' });

    const [heldAgain] = (await lotsOf(item)).filter((l) => l.state === 'available');
    await run(w.manager, reuseSurplus, {
      entityId: E,
      dispatchId: draft,
      lineId: line?.id,
      lots: [{ lotId: heldAgain?.id, qty: '1' }],
    });
    await run(w.manager, pickDispatch, {
      entityId: E,
      dispatchId: draft,
      lineId: line?.id,
      qty: '1.000',
    });
    await run(w.manager, cancelDispatch, {
      entityId: E,
      dispatchId: draft,
      reason: 'Truck not available',
    });
    expect((await lotsOf(item)).every((l) => l.state === 'available')).toBe(true);
    expect(await needOf(orderId, item)).toEqual({ needed: '3.000', back: '2.000' });
    expect(await ledgerMismatches(E, item)).toEqual([]);
    expect(await poolMismatches()).toEqual([]);
  });
});

describe('one bound on what comes back from a customer (review fix 1)', () => {
  it('lets a return and leftovers together take back no more than was delivered, from either side, by the command and by the definer', async () => {
    const item = await freshItem(w);
    const { orderId, dispatchId } = await deliveredOrder(w, [
      { itemId: item, qty: '4', unitCost: '30' },
    ]);
    const [line] = await dispatchLinesOf(dispatchId);
    const lineId = line?.id ?? '';
    const logFromOrder = (qty: string, hubId = w.s.hub) =>
      run(w.manager, logSurplus, {
        entityId: E,
        source: 'order',
        salesOrderId: orderId,
        hubId,
        lines: [{ itemId: item, qty }],
      });
    const returnOf = (qty: string) =>
      run<ReturnChangedDto>(w.manager, createReturn, {
        entityId: E,
        kind: 'customer',
        dispatchId,
        reason: 'Customer sent back the extra',
        lines: [{ sourceLineId: lineId, qty }],
      });
    const logByDefiner = (kind: 'order' | 'dispatch', qty: number) =>
      definerRefusal(
        w.manager,
        sql`select app.surplus_log(${E}::smallint, ${kind}, ${kind === 'order' ? orderId : dispatchId}::uuid,
                   ${kind === 'order' ? w.s.hub : null}::uuid,
                   ${JSON.stringify([{ item_id: item, qty }])}::jsonb, null)`,
      );
    const returnByDefiner = (qty: number) =>
      definerRefusal(
        w.manager,
        sql`select app.stock_return_create(${newId()}::uuid, ${E}::smallint, 'customer', ${dispatchId}::uuid,
                   'Customer sent back the extra',
                   ${JSON.stringify([{ source_line_id: lineId, qty }])}::jsonb)`,
      );

    // A leftover needs the hub's surplus bin: the other hub has none.
    await expect(logFromOrder('1', w.s.otherHub)).rejects.toMatchObject({
      details: { reason: 'surplus_bin_missing' },
    });
    // 3 of the 4 delivered logged as leftovers against the order: one is left to come back.
    await logFromOrder('3');
    await expect(returnOf('2')).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'return_exceeds_delivered' },
    });
    expect(await returnByDefiner(2)).toBe('return_exceeds_delivered');
    const source = await asPrincipal(w.manager, (ctx) =>
      readReturnSource(ctx, { entityId: E, kind: 'customer', dispatchId }),
    );
    expect(source.lines.map((l) => l.available)).toEqual(['1.000']);

    // A draft return of the last one counts: no leftover from the order or the dispatch now.
    const draft = await returnOf('1');
    await expect(logFromOrder('1')).rejects.toMatchObject({
      details: { reason: 'surplus_exceeds_delivered' },
    });
    await expect(
      run(w.manager, logSurplus, {
        entityId: E,
        source: 'dispatch',
        dispatchId,
        lines: [{ itemId: item, qty: '1' }],
      }),
    ).rejects.toMatchObject({ details: { reason: 'surplus_exceeds_delivered' } });
    expect(await logByDefiner('order', 1)).toBe('surplus_exceeds_delivered');
    expect(await logByDefiner('dispatch', 1)).toBe('surplus_exceeds_delivered');

    // Received, 3 leftovers and 1 back make the 4 delivered; the order keeps 3 delivered.
    const received = await run<ReturnChangedDto>(
      w.manager,
      receiveReturn,
      await returnReceived(w.manager, E, draft.returnId),
    );
    expect(received).toMatchObject({ state: 'received', orderState: 'partially_dispatched' });
    const fromOrder = (await lotsOf(item)).filter((l) => l.sourceKind === 'order');
    expect(fromOrder.reduce((sum, l) => sum + Number(l.qty), 0)).toBe(3);
    expect(await returnByDefiner(1)).toBe('return_exceeds_delivered');
    expect(await ledgerMismatches(E, item)).toEqual([]);
    expect(await poolMismatches()).toEqual([]);
  });
});

describe('a leftover that went out with a dispatch comes back as leftover stock (review fix 2)', () => {
  it('brings the costed part into quarantine at its issue’s cost and the leftover part into the surplus bin at zero, and moves no average', async () => {
    const item = await freshItem(w);
    const pump = await freshItem(w, true);
    const [left, kept] = [serialNo(), serialNo()];
    // Leftovers of 2 units and one serial, from an earlier delivery.
    const { dispatchId: earlier } = await deliveredOrder(w, [
      { itemId: item, qty: '3', unitCost: '100' },
      { itemId: pump, qty: '1', unitCost: '500', serialNos: [left] },
    ]);
    await run(w.manager, logSurplus, {
      entityId: E,
      source: 'dispatch',
      dispatchId: earlier,
      lines: [
        { itemId: item, qty: '2' },
        { itemId: pump, serialNos: [left] },
      ],
    });
    await gain(w, w.s.binA, item, '6', '100');
    await gain(w, w.s.binA, pump, '1', '500', [kept]);

    // A later order of 4 units and a pump: 2 units and the pump from leftover stock.
    const { orderId } = await confirmedOrder(w, [
      { itemId: item, qty: '4', total: '400.00' },
      { itemId: pump, qty: '1', total: '500.00' },
    ]);
    const dispatchId = await draftDispatch(w, orderId);
    const lines = await dispatchLinesOf(dispatchId);
    const itemLine = lines.find((l) => l.itemId === item)?.id ?? '';
    const pumpLine = lines.find((l) => l.itemId === pump)?.id ?? '';
    const lots = await lotsOf(item);
    const [pumpLot] = await lotsOf(pump);
    await run(w.manager, reuseSurplus, {
      entityId: E,
      dispatchId,
      lineId: itemLine,
      lots: [{ lotId: lots[0]?.id, qty: '2' }],
    });
    await run(w.manager, reuseSurplus, {
      entityId: E,
      dispatchId,
      lineId: pumpLine,
      lots: [{ lotId: pumpLot?.id, qty: '1' }],
    });
    // A held serial leaves the line only with the dispatch's cancellation.
    await expect(
      run(w.manager, unholdSurplus, {
        entityId: E,
        dispatchId,
        lineId: pumpLine,
        seen: { qty: '1.000' },
      }),
    ).rejects.toMatchObject({ details: { reason: 'surplus_serial_on_dispatch' } });
    await completeDispatch(w, dispatchId);
    const itemAvg = await averageOf(E, item);
    const pumpAvg = await averageOf(E, pump);

    // 3 units and the reused pump back: 2 at the cost they were issued at, 1 and the pump as
    // leftover stock at zero.
    const first = await run<ReturnChangedDto>(w.manager, createReturn, {
      entityId: E,
      kind: 'customer',
      dispatchId,
      reason: 'Customer sent back the extra',
      lines: [
        { sourceLineId: itemLine, qty: '3' },
        { sourceLineId: pumpLine, serialNos: [left] },
      ],
    });
    const received = await run<ReturnChangedDto>(
      w.manager,
      receiveReturn,
      await returnReceived(w.manager, E, first.returnId),
    );
    expect(received.state).toBe('received');
    expect(
      (await costsOf('stock_return', first.returnId)).map((c) => [c.reason, c.qty, c.cost]).sort(),
    ).toEqual([
      ['return_customer', '2.000', '100.0000'],
      ['surplus_in', '1.000', '0.0000'],
      ['surplus_in', '1.000', '0.0000'],
    ]);
    expect(await averageOf(E, item)).toEqual(itemAvg);
    expect(await averageOf(E, pump)).toEqual(pumpAvg);
    expect(await serialOf(pump, left)).toMatchObject({
      state: 'in_stock',
      binId: w.surplus,
      accountId: null,
    });
    expect((await returnLines(first.returnId)).map((l) => [l.qty, l.surplus])).toEqual([
      ['3.000', '1.000'],
      ['1.000', '1.000'],
    ]);
    expect((await balanceOf(E, w.quarantine, item)).onHand).toBe('2.000');
    expect(
      [...(await lotsOf(item)), ...(await lotsOf(pump))]
        .filter((l) => l.sourceKind === 'return')
        .map((l) => [l.qty, l.state]),
    ).toEqual([
      ['1.000', 'available'],
      ['1.000', 'available'],
    ]);

    // The last unit is leftover stock too: nothing to decide, so the return closes on receipt.
    const second = await run<ReturnChangedDto>(w.manager, createReturn, {
      entityId: E,
      kind: 'customer',
      dispatchId,
      reason: 'Customer sent back the extra',
      lines: [{ sourceLineId: itemLine, qty: '1' }],
    });
    const closed = await run<ReturnChangedDto>(
      w.manager,
      receiveReturn,
      await returnReceived(w.manager, E, second.returnId),
    );
    expect(closed).toMatchObject({ state: 'closed', orderState: 'confirmed' });
    expect((await costsOf('stock_return', second.returnId)).map((c) => [c.reason, c.cost])).toEqual(
      [['surplus_in', '0.0000']],
    );
    const types = (await eventsOf(second.returnId)).map((e) => e.type);
    expect(types).toEqual(
      expect.arrayContaining([
        'inventory.return.received',
        'inventory.surplus.logged',
        'inventory.return.closed',
      ]),
    );
    expect(await averageOf(E, item)).toEqual(itemAvg);
    for (const id of [item, pump]) expect(await ledgerMismatches(E, id)).toEqual([]);
    expect(await poolMismatches()).toEqual([]);
  });
});

/** A valid input of each R2 command, for the guards' cases: none of the rows exists. */
function guardCases(): [AnyCommand, Record<string, unknown>][] {
  const someone = () => newId();
  return [
    [
      createReturn,
      {
        entityId: E,
        kind: 'customer',
        dispatchId: someone(),
        reason: 'Customer sent it back',
        lines: [{ sourceLineId: someone(), qty: '1' }],
      },
    ],
    [
      updateReturn,
      {
        entityId: E,
        returnId: someone(),
        kind: 'customer',
        reason: 'Changed reason',
        seen: { reason: 'Customer sent it back', lines: [] },
      },
    ],
    [
      receiveReturn,
      {
        entityId: E,
        returnId: someone(),
        answers: [{ lineId: someone(), answer: 'again' }],
        seen: { lines: [] },
      },
    ],
    [
      answerReturn,
      {
        entityId: E,
        returnId: someone(),
        lineId: someone(),
        answer: 'credited',
        seen: { answer: 'again' },
      },
    ],
    [
      disposeReturn,
      { entityId: E, returnId: someone(), lineId: someone(), decision: 'surplus', qty: '1' },
    ],
    [sendReturn, { entityId: E, returnId: someone(), seen: { lines: [] } }],
    [cancelReturn, { entityId: E, returnId: someone(), kind: 'supplier', reason: 'Not needed' }],
    [
      logSurplus,
      {
        entityId: E,
        source: 'dispatch',
        dispatchId: someone(),
        lines: [{ itemId: someone(), qty: '1' }],
      },
    ],
    [
      reuseSurplus,
      {
        entityId: E,
        dispatchId: someone(),
        lineId: someone(),
        lots: [{ lotId: someone(), qty: '1' }],
      },
    ],
    [unholdSurplus, { entityId: E, dispatchId: someone(), seen: { qty: '0.000' } }],
    [scrapSurplus, { entityId: E, lotId: someone(), qty: '1', reason: 'Broken in the yard' }],
  ];
}

describe('a leftover solar module leaves through J8’s DCR check (fix round 2)', () => {
  /** A DCR solar module of this run, tracked by serial, with its ALMM reference. */
  async function dcrModule(): Promise<string> {
    const id = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked, is_active,
                                    is_stocked, warranty_months, is_dcr, almm_ref)
          values (${id}, ${`RT-${w.f.tag}-DCR-${id.slice(-6)}`}, ${`Return panel ${w.f.tag}`},
                  'solar_module', '8541', 'nos', true, true, true, 12, true, 'ALMM-R2-SUITE')`;
        await tx`insert into tax_rates (id, item_id, rate_pct, effective_from)
          values (${newId()}, ${id}, 12, '2020-01-01')`;
      }),
    );
    return id;
  }

  /** A live project of the order under a DCR scheme, so its dispatches answer to the check. */
  async function dcrProject(orderId: string): Promise<void> {
    const scheme = WORKSHOP_DEFAULTS.sizing.dcrSchemes[0] ?? 'pm_surya_ghar';
    await asMigrator(
      (m) => m`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id,
                                     site_id, segment, scheme, flow, owner_id, created_by)
        values (${newId()}, ${E}, ${`R${w.f.tag}/PRJ/${orderId.slice(-6)}`}, '2098-99', ${orderId},
                ${w.f.account}, ${w.f.site}, 'residential_rooftop', ${scheme},
                ${scheme === 'pm_surya_ghar' ? 'surya_ghar' : 'standard'}, ${w.exec.id},
                ${w.exec.id})`,
    );
  }

  async function validatedAt(serialId: string): Promise<string | null> {
    const [row] = await asMigrator(
      (m) => m<{ at: string | null }[]>`
        select dcr_validated_at::text as at from serials where id = ${serialId}`,
    );
    return row?.at ?? null;
  }

  it('refuses a leftover DCR module without its certificate at Send off, by the command and by app.dispatch_depart(), and passes and stamps it with one', async () => {
    const panel = await dcrModule();
    const [left, stored] = [serialNo(), serialNo()];
    // The leftover went out to the customer on an earlier order with no DCR scheme, and came back.
    const { dispatchId: earlier } = await deliveredOrder(w, [
      { itemId: panel, qty: '1', unitCost: '9000', serialNos: [left] },
    ]);
    await run(w.manager, logSurplus, {
      entityId: E,
      source: 'dispatch',
      dispatchId: earlier,
      lines: [{ itemId: panel, serialNos: [left] }],
    });
    // A DCR order of one panel, reserved from storage (a serial with its certificate), takes the
    // leftover in its place.
    await gain(w, w.s.binA, panel, '1', '9000', [stored]);
    const storedId = (await serialOf(panel, stored)).id;
    await run(w.manager, setSerialDcrCertificate, {
      entityId: E,
      serialIds: [storedId],
      certificateNo: `DCR/R2/${w.f.tag}/1`,
      reason: 'Number read from the certificate',
    });
    const { orderId } = await confirmedOrder(w, [{ itemId: panel, qty: '1', total: '9000.00' }]);
    await dcrProject(orderId);
    const dispatchId = await draftDispatch(w, orderId);
    const [line] = await dispatchLinesOf(dispatchId);
    const [lot] = await lotsOf(panel);
    await run(w.manager, reuseSurplus, {
      entityId: E,
      dispatchId,
      lineId: line?.id,
      lots: [{ lotId: lot?.id, qty: '1' }],
    });
    await run(w.manager, readyDispatch, { entityId: E, dispatchId });
    const leftId = (await serialOf(panel, left)).id;

    // The sheet names the leftover serial, as it names a picked one.
    const gates = await asPrincipal(w.manager, (ctx) =>
      readDispatchGates(ctx, { entityId: E, dispatchId }),
    );
    expect(gates.dcr?.required).toBe(true);
    expect(gates.dcr?.problems.map((p) => [p.reason, p.serialNo])).toEqual([
      ['dcr_certificate_missing', left],
    ]);
    await expect(run(w.manager, departDispatch, { entityId: E, dispatchId })).rejects.toMatchObject(
      {
        code: 'conflict',
        details: {
          reason: 'dcr_serials_unvalidated',
          problems: [{ reason: 'dcr_certificate_missing', itemId: panel, serialNo: left }],
        },
      },
    );
    expect(
      await definerRefusal(
        w.manager,
        sql`select app.dispatch_depart(${dispatchId}::uuid, null, null, null)`,
      ),
    ).toBe('dcr_serials_unvalidated');
    expect((await lotsOf(panel))[0]).toMatchObject({ state: 'held' });
    expect(await validatedAt(leftId)).toBeNull();

    // With its certificate the leftover passes, leaves at zero and is stamped.
    await run(w.manager, setSerialDcrCertificate, {
      entityId: E,
      serialIds: [leftId],
      certificateNo: `DCR/R2/${w.f.tag}/2`,
      reason: 'Number read from the certificate',
    });
    const out = await run<{ state: string }>(w.manager, departDispatch, {
      entityId: E,
      dispatchId,
    });
    expect(out.state).toBe('in_transit');
    expect(await validatedAt(leftId)).not.toBeNull();
    expect((await serialOf(panel, left)).state).toBe('in_transit');
    expect((await lotsOf(panel))[0]).toMatchObject({ state: 'reused' });
    expect(
      (await costsOf('dispatch', dispatchId))
        .filter((c) => c.reason === 'surplus_out')
        .map((c) => [c.qty, c.cost]),
    ).toEqual([['1.000', '0.0000']]);
    expect(await ledgerMismatches(E, panel)).toEqual([]);
    expect(await poolMismatches()).toEqual([]);
  });
});

describe('a serial on an open return is not logged as a leftover (fix round 2)', () => {
  it('refuses a serial on a draft return by the command and by app.surplus_log(), then logs it once the return is cancelled; a serial logged is no longer returned', async () => {
    const pump = await freshItem(w, true);
    const serials = [serialNo(), serialNo()];
    const { dispatchId } = await deliveredOrder(w, [
      { itemId: pump, qty: '2', unitCost: '500', serialNos: serials },
    ]);
    const [line] = await dispatchLinesOf(dispatchId);
    const draft = await run<ReturnChangedDto>(w.manager, createReturn, {
      entityId: E,
      kind: 'customer',
      dispatchId,
      reason: 'Customer sent one back',
      lines: [{ sourceLineId: line?.id, serialNos: [serials[0]] }],
    });
    const logOf = (serial: string | undefined) =>
      run(w.manager, logSurplus, {
        entityId: E,
        source: 'dispatch',
        dispatchId,
        lines: [{ itemId: pump, serialNos: [serial] }],
      });
    await expect(logOf(serials[0])).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'surplus_serial_on_return', serialNo: serials[0] },
    });
    expect(
      await definerRefusal(
        w.manager,
        sql`select app.surplus_log(${E}::smallint, 'dispatch', ${dispatchId}::uuid, null,
                   ${JSON.stringify([{ item_id: pump, serial_nos: [serials[0]] }])}::jsonb, null)`,
      ),
    ).toBe('surplus_serial_on_return');
    // The return is still received whole.
    expect((await serialOf(pump, serials[0] ?? '')).state).toBe('with_customer');

    // The other serial is logged; no return takes it after.
    await logOf(serials[1]);
    await expect(
      run(w.manager, createReturn, {
        entityId: E,
        kind: 'customer',
        dispatchId,
        reason: 'Customer sent one back',
        lines: [{ sourceLineId: line?.id, serialNos: [serials[1]] }],
      }),
    ).rejects.toMatchObject({ details: { reason: 'return_serial_invalid' } });

    // Cancelled, the return lets its serial go to leftover stock.
    await run(w.manager, cancelReturn, {
      entityId: E,
      returnId: draft.returnId,
      kind: 'customer',
      reason: 'Customer kept it',
    });
    await logOf(serials[0]);
    expect((await serialOf(pump, serials[0] ?? '')).state).toBe('in_stock');
    expect(await ledgerMismatches(E, pump)).toEqual([]);
    expect(await poolMismatches()).toEqual([]);
  });
});

describe('a draft return and another write, on two connections', () => {
  const supplierDraft = (receiptId: string, lineId: string | undefined, serialNos: string[]) => ({
    entityId: E,
    kind: 'supplier',
    goodsReceiptId: receiptId,
    reason: 'Dead on arrival',
    lines: [{ sourceLineId: lineId, serialNos }],
  });
  const customerDraft = (dispatchId: string, lineId: string | undefined, serialNos: string[]) => ({
    entityId: E,
    kind: 'customer',
    dispatchId,
    reason: 'Customer sent it back',
    lines: [{ sourceLineId: lineId, serialNos }],
  });
  const loss = (itemId: string, serialNos: string[]) => ({
    entityId: E,
    itemId,
    binId: w.s.binA,
    adjustment: 'damage',
    note: 'Fell from the rack',
    serialNos,
  });
  async function received(itemId: string) {
    const serials = [serialNo(), serialNo(), serialNo()];
    const { receiptId, receiptLines } = await receivedOrder(w, [
      { itemId, qty: '3', rate: '500.00', serialNos: serials },
    ]);
    return { serials, receiptId, lineId: receiptLines[itemId] };
  }

  it('waits for a write-off that came first and takes no product it wrote off', async () => {
    const pump = await freshItem(w, true);
    const { serials, receiptId, lineId } = await received(pump);
    const lost = await heldCommand(w.manager, adjustStock, loss(pump, serials.slice(0, 1)));
    const met = await meets(lost, () =>
      run(w.manager, createReturn, supplierDraft(receiptId, lineId, serials)),
    );
    expect(met).toMatchObject({ waited: true, refused: 'return_serial_invalid' });
    // Without it, the other two are sent back.
    await run(w.manager, createReturn, supplierDraft(receiptId, lineId, serials.slice(1)));
  });

  it('is waited for by a write-off that comes after it', async () => {
    const pump = await freshItem(w, true);
    const { serials, receiptId, lineId } = await received(pump);
    const draft = await heldCommand(
      w.manager,
      createReturn,
      supplierDraft(receiptId, lineId, serials),
    );
    const met = await meets(draft, () =>
      run(w.manager, adjustStock, loss(pump, serials.slice(0, 1))),
    );
    expect(met).toMatchObject({ waited: true, refused: undefined });
    expect((await serialOf(pump, serials[0] ?? '')).state).toBe('scrapped');
  });

  it('never stops for good against a write-off that names the same products the other way round', async () => {
    const pump = await freshItem(w, true);
    for (let i = 0; i < 6; i += 1) {
      const { serials, receiptId, lineId } = await received(pump);
      const [draft, lost] = await Promise.allSettled([
        run(w.manager, createReturn, supplierDraft(receiptId, lineId, [...serials].reverse())),
        run(w.manager, adjustStock, loss(pump, serials)),
      ]);
      expect(lost).toMatchObject({ status: 'fulfilled' });
      if (draft.status === 'rejected') {
        expect(draft.reason).toMatchObject({ details: { reason: 'return_serial_invalid' } });
      }
    }
  });

  it('takes no product, while it is changed, that a draft of another order took first', async () => {
    // Delivered, back, and delivered again on a second order: both deliveries carried it.
    const pump = await freshItem(w, true);
    const [twice, other, third] = [serialNo(), serialNo(), serialNo()];
    const first = await deliveredOrder(w, [
      { itemId: pump, qty: '2', unitCost: '500', serialNos: [twice, other] },
    ]);
    const [firstLine] = await dispatchLinesOf(first.dispatchId);
    const back = await run<ReturnChangedDto>(
      w.manager,
      createReturn,
      customerDraft(first.dispatchId, firstLine?.id, [twice]),
    );
    await run(w.manager, receiveReturn, await returnReceived(w.manager, E, back.returnId));
    const [line] = await returnLines(back.returnId);
    await run(w.manager, disposeReturn, {
      entityId: E,
      returnId: back.returnId,
      lineId: line?.id,
      decision: 'storage',
      binId: w.s.binA,
      serialNos: [twice],
    });
    await gain(w, w.s.binA, pump, '1', '500', [third]);
    const { orderId } = await confirmedOrder(w, [{ itemId: pump, qty: '2', total: '1000.00' }]);
    const second = await draftDispatch(w, orderId);
    await completeDispatch(w, second, { [pump]: [twice, third] });
    const [secondLine] = await dispatchLinesOf(second);
    const changed = await run<ReturnChangedDto>(
      w.manager,
      createReturn,
      customerDraft(second, secondLine?.id, [third]),
    );

    const seen = await asPrincipal(w.manager, returnShown(E, changed.returnId));

    const draft = await heldCommand(
      w.manager,
      createReturn,
      customerDraft(first.dispatchId, firstLine?.id, [twice]),
    );
    const met = await meets(draft, () =>
      run(w.manager, updateReturn, {
        entityId: E,
        returnId: changed.returnId,
        kind: 'customer',
        lines: [{ sourceLineId: secondLine?.id, serialNos: [third, twice] }],
        seen,
      }),
    );
    expect(met).toMatchObject({ waited: true, refused: 'return_serial_invalid' });
  });
});

describe('the commands’ guards', () => {
  it('refuses every R2 command to a role without its grant', async () => {
    for (const [command, input] of guardCases()) {
      for (const who of [store, w.lc]) {
        await expect(run(who, command, input)).rejects.toMatchObject({ code: 'forbidden' });
      }
    }
  });

  it('refuses every R2 command for a company outside the request (company 2 to a manager of company 3)', async () => {
    for (const [command, input] of guardCases()) {
      await expect(run(managerOther, command, input)).rejects.toMatchObject({ code: 'forbidden' });
    }
  });
});

describe('the returns and leftover stock reads (point 9)', () => {
  it('lists, reads and sources returns, and lists and suggests leftover stock, with no cost and no customer for an agent', async () => {
    const pump = await freshItem(w, true);
    const panel = await freshItem(w);
    const serials = [serialNo(), serialNo()];
    const { dispatchId } = await deliveredOrder(w, [
      { itemId: pump, qty: '2', unitCost: '500', serialNos: serials },
      { itemId: panel, qty: '4', unitCost: '40' },
    ]);
    const read = <T>(
      who: Principal,
      fn: (ctx: Parameters<typeof readReturnSheet>[0]) => Promise<T>,
    ) => asPrincipal(who, (ctx) => fn(ctx));

    // What may come back: each line, its serials still with the customer.
    const source = await read(w.manager, (c) =>
      readReturnSource(c, { entityId: E, kind: 'customer', dispatchId }),
    );
    expect(source).toMatchObject({ kind: 'customer', open: true });
    const pumpLine = source.lines.find((l) => l.itemId === pump);
    const panelLine = source.lines.find((l) => l.itemId === panel);
    expect(pumpLine).toMatchObject({ available: '2.000', serials: [...serials].sort() });
    expect(panelLine).toMatchObject({ available: '4.000', serials: [] });

    const made = await run<ReturnChangedDto>(w.manager, createReturn, {
      entityId: E,
      kind: 'customer',
      dispatchId,
      reason: 'Customer sent back the extra',
      lines: [
        { sourceLineId: pumpLine?.sourceLineId, serialNos: [serials[0]] },
        { sourceLineId: panelLine?.sourceLineId, qty: '1' },
      ],
    });
    // The draft's serial and quantity are no longer offered to another return.
    const after = await read(w.manager, (c) =>
      readReturnSource(c, { entityId: E, kind: 'customer', dispatchId }),
    );
    expect(after.lines.find((l) => l.itemId === pump)?.serials).toEqual([serials[1]]);
    expect(after.lines.find((l) => l.itemId === panel)?.available).toBe('3.000');

    // What waits reads oldest first, so the newest is on the last page.
    const newestOpen = (kind?: 'supplier') =>
      read(w.manager, async (c) => {
        const input = { entityId: E, view: 'to_do', limit: 100, ...(kind ? { kind } : {}) };
        let page = await listReturnWork(c, input);
        while (page.nextCursor !== null) {
          page = await listReturnWork(c, { ...input, cursor: page.nextCursor });
        }
        return page.items;
      });
    expect((await newestOpen()).find((r) => r.id === made.returnId)).toMatchObject({
      kind: 'customer',
      state: 'draft',
      waitsFor: 'receive',
      lines: 2,
    });
    expect((await newestOpen('supplier')).some((r) => r.id === made.returnId)).toBe(false);

    const sheet = await read(w.manager, (c) =>
      readReturnSheet(c, { entityId: E, returnId: made.returnId }),
    );
    expect(sheet).toMatchObject({
      qty: '2.000',
      lineCount: 2,
      value: null,
      customerName: expect.any(String) as unknown,
    });
    expect(sheet.lines.map((l) => [l.itemId, l.qty])).toEqual([
      [pump, '1.000'],
      [panel, '1.000'],
    ]);
    // An agent that reads stock reads no customer's name or site (ADR 0020).
    const agent = await read(principalFor('agent:sizing', [E]), (c) =>
      readReturnSheet(c, { entityId: E, returnId: made.returnId }),
    );
    expect(agent).toMatchObject({ customerName: null, place: null, soNo: null });
    // What a return starts from names the customer to whoever reads them, and to no agent.
    expect(source.party).toBe(sheet.customerName);
    const agentSource = await read(principalFor('agent:sizing', [E]), (c) =>
      readReturnSource(c, { entityId: E, kind: 'customer', dispatchId }),
    );
    expect(agentSource.party).toBeNull();

    // Leftover stock: listed by state, suggested by hub for the item.
    await run(w.manager, logSurplus, {
      entityId: E,
      source: 'dispatch',
      dispatchId,
      lines: [{ itemId: panel, qty: '2' }],
    });
    const lots = await read(w.manager, (c) =>
      listLeftovers(c, { entityId: E, itemId: panel, state: 'available' }),
    );
    expect(lots.items.map((l) => [l.qty, l.source.kind, l.binCode])).toEqual([
      ['2.000', 'dispatch', 'S1'],
    ]);
    const suggested = await read(w.manager, (c) =>
      listSurplusSuggestions(c, { entityId: E, itemIds: [panel, pump] }),
    );
    expect(suggested.items).toMatchObject([{ itemId: panel, hubId: w.s.hub, qty: '2.000' }]);
    const [dispatch] = await asMigrator(
      (m) => m<{ no: number }[]>`select dispatch_no as no from dispatches where id = ${dispatchId}`,
    );
    const found = await read(w.manager, (c) =>
      listReturnSources(c, { entityId: E, kind: 'customer', q: String(dispatch?.no) }),
    );
    expect(found.items.map((s) => s.sourceId)).toContain(dispatchId);
  });

  it('shows a supplier return’s value only with procurement.rate.read', async () => {
    const cable = await freshItem(w);
    const { receiptId, receiptLines } = await receivedOrder(w, [
      { itemId: cable, qty: '10', rate: '50' },
    ]);
    const made = await run<ReturnChangedDto>(w.manager, createReturn, {
      entityId: E,
      kind: 'supplier',
      goodsReceiptId: receiptId,
      reason: 'Wrong gauge supplied',
      lines: [{ sourceLineId: receiptLines[cable], qty: '4' }],
    });
    const sheetOf = (who: Principal) =>
      asPrincipal(who, (ctx) => readReturnSheet(ctx, { entityId: E, returnId: made.returnId }));
    expect((await sheetOf(w.manager)).value).toBe('200.00');
    expect((await sheetOf(store)).value).toBeNull();
  });

  it('takes a return of an invoiced order, which is when a credit note is written, and none of a cancelled one', async () => {
    const item = await freshItem(w);
    const { orderId, dispatchId } = await deliveredOrder(w, [
      { itemId: item, qty: '1', unitCost: '10' },
    ]);
    await asMigrator((m) => m`update sales_orders set state = 'invoiced' where id = ${orderId}`);
    const [line] = await dispatchLinesOf(dispatchId);
    const back = {
      entityId: E,
      kind: 'customer',
      dispatchId,
      reason: 'Customer sent it back',
      lines: [{ sourceLineId: line?.id, qty: '1' }],
    };
    const made = await run<ReturnChangedDto>(w.manager, createReturn, back);
    expect(made.state).toBe('draft');
    await asMigrator(
      (m) =>
        m`update sales_orders set state = 'cancelled', cancel_reason = 'Not needed' where id = ${orderId}`,
    );
    await expect(run(w.manager, createReturn, back)).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'return_order_state' },
    });
  });
});

describe('what the page of a return showed (AGENTS.md §5)', () => {
  type Shown = Awaited<ReturnType<ReturnType<typeof returnShown>>>;
  const linesOnly = ({ lines }: Shown) => ({ lines });
  const linesStored = (returnId: string) => () =>
    asMigrator((m) => m`select * from stock_return_lines where return_id = ${returnId}`);

  /** A draft customer return of 1 of 5, and a colleague's press that makes it \`qty\`. */
  async function customerReturn() {
    const item = await freshItem(w);
    const { dispatchId } = await deliveredOrder(w, [{ itemId: item, qty: '5', unitCost: '40' }]);
    const [line] = await dispatchLinesOf(dispatchId);
    const { returnId } = await run<ReturnChangedDto>(w.manager, createReturn, {
      entityId: E,
      kind: 'customer',
      dispatchId,
      reason: 'One too many',
      lines: [{ sourceLineId: line?.id, qty: '1' }],
    });
    const lines = (qty: string) => [{ sourceLineId: line?.id ?? '', qty }];
    const makeIt = async (qty: string) => ({
      by: w.checker,
      command: updateReturn,
      input: {
        entityId: E,
        returnId,
        kind: 'customer',
        lines: lines(qty),
        seen: await asPrincipal(w.checker, returnShown(E, returnId)),
      },
    });
    return { returnId, lines, makeIt };
  }

  it('its lines changed meanwhile are not replaced unread', async () => {
    const { returnId, lines, makeIt } = await customerReturn();
    const { told } = await expectHeldToPage({
      reader: w.manager,
      page: returnShown(E, returnId),
      first: await makeIt('2'),
      second: () => makeIt('3'),
      press: (seen: Shown) =>
        executeCommand(w.manager, {}, updateReturn, {
          entityId: E,
          returnId,
          kind: 'customer',
          reason: 'All of them',
          lines: lines('5'),
          seen,
        }),
      record: linesStored(returnId),
    });
    expect(told).toMatchObject({
      changed: ['lines'],
      by: { kind: 'person' },
      now: { lines: [{ qty: '2.000' }] },
    });
    expect((await returnLines(returnId)).map((l) => l.qty)).toEqual(['5.000']);
    // The reason that the form opened with is a person's own words.
    const kept = await asMigrator(
      (m) => m<{ withSeen: boolean }[]>`
        select input_json ? 'seen' as "withSeen" from audit_logs
         where command = 'inventory.return.update' and outcome = 'ok'
           and actor_principal_id = ${w.manager.id} and input_json ->> 'returnId' = ${returnId}`,
    );
    expect(kept).toEqual([{ withSeen: false }]);
  });

  it('a customer’s goods are taken in as the page listed them', async () => {
    const { returnId, makeIt } = await customerReturn();
    const { told, answer } = await expectHeldToPage({
      reader: w.manager,
      page: returnShown(E, returnId),
      first: await makeIt('2'),
      second: () => makeIt('3'),
      press: async (seen: Shown) =>
        executeCommand(w.manager, {}, receiveReturn, {
          ...(await returnReceived(w.manager, E, returnId)),
          seen: linesOnly(seen),
        }),
      record: () => costsOf('stock_return', returnId),
    });
    expect(told.changed).toEqual(['lines']);
    expect(Object.keys(told.now)).toEqual(['lines']);
    expect(answer.state).toBe('received');
    expect((await costsOf('stock_return', returnId)).map((c) => c.qty)).toEqual(['3.000']);
  });

  it('goods go back to the vendor as the page listed them, by their serials', async () => {
    const pump = await freshItem(w, true);
    const serials = [serialNo(), serialNo(), serialNo()];
    const { receiptId, receiptLines } = await receivedOrder(w, [
      { itemId: pump, qty: '3', rate: '1000', serialNos: serials },
    ]);
    const line = (...n: number[]) => [
      { sourceLineId: receiptLines[pump], serialNos: n.map((i) => serials[i]) },
    ];
    const { returnId } = await run<ReturnChangedDto>(w.manager, createReturn, {
      entityId: E,
      kind: 'supplier',
      goodsReceiptId: receiptId,
      reason: 'Wrong rating supplied',
      lines: line(0),
    });
    const makeIt = async (...n: number[]) => ({
      by: w.checker,
      command: updateReturn,
      input: {
        entityId: E,
        returnId,
        kind: 'supplier',
        lines: line(...n),
        seen: await asPrincipal(w.checker, returnShown(E, returnId)),
      },
    });
    const { told } = await expectHeldToPage({
      reader: w.manager,
      page: returnShown(E, returnId),
      // One serial still, and another one.
      first: await makeIt(1),
      second: () => makeIt(2, 1),
      press: (seen: Shown) =>
        executeCommand(w.manager, {}, sendReturn, { entityId: E, returnId, seen: linesOnly(seen) }),
      record: () => costsOf('stock_return', returnId),
    });
    expect(told).toMatchObject({ now: { lines: [{ serialNos: [serials[1]] }] } });
    expect(await serialOf(pump, serials[0] ?? '')).not.toMatchObject({ state: 'with_supplier' });
    expect(await serialOf(pump, serials[2] ?? '')).toMatchObject({ state: 'with_supplier' });
  });

  it('a serial that reads as an identity number holds back no press that names it', async () => {
    const pump = await freshItem(w, true);
    const [long, other] = [serialNo(), serialNo()];
    const { receiptId, receiptLines } = await receivedOrder(w, [
      { itemId: pump, qty: '2', rate: '1000', serialNos: [long, other] },
    ]);
    const lines = (...serialNos: string[]) => [{ sourceLineId: receiptLines[pump], serialNos }];
    const { returnId } = await run<ReturnChangedDto>(w.manager, createReturn, {
      entityId: E,
      kind: 'supplier',
      goodsReceiptId: receiptId,
      reason: 'Wrong rating supplied',
      lines: lines(long, other),
    });
    // Twelve digits with the right check digit. Typed, they would be masked: put in by hand.
    const whole = '234567890124';
    const renumber = (from: string, to: string) =>
      asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`update serials set serial_no = ${to}
                    where item_id = ${pump} and serial_no = ${from}`;
        }),
      );
    const page = () => executeQuery(w.manager, {}, returnShown(E, returnId));

    await renumber(long, whole);
    const seen = await page();
    expect(seen.lines[0]?.serialNos).toContain(whole);
    await executeCommand(w.manager, {}, updateReturn, {
      entityId: E,
      returnId,
      kind: 'supplier',
      reason: 'Only one of them',
      lines: lines(other),
      seen,
    });

    await renumber(whole, long);
    await renumber(other, whole);
    const left = linesOnly(await page());
    expect(left.lines[0]?.serialNos).toEqual([whole]);
    const sent = await executeCommand(w.manager, {}, sendReturn, {
      entityId: E,
      returnId,
      seen: left,
    });
    expect(sent.state).toBe('sent');
  });

  it('leftovers a colleague added to the line are not put back unread', async () => {
    const item = await freshItem(w);
    const made = await deliveredOrder(w, [{ itemId: item, qty: '3', unitCost: '100' }]);
    await run(w.manager, logSurplus, {
      entityId: E,
      source: 'dispatch',
      dispatchId: made.dispatchId,
      lines: [{ itemId: item, qty: '3' }],
    });
    await gain(w, w.s.binA, item, '6', '100');
    const { orderId } = await confirmedOrder(w, [{ itemId: item, qty: '4', total: '400.00' }]);
    const dispatchId = await draftDispatch(w, orderId);
    const [line] = await dispatchLinesOf(dispatchId);
    const lineId = line?.id ?? '';
    const useOne = async () => {
      const lot = (await lotsOf(item)).find((l) => l.state === 'available');
      return {
        by: w.checker,
        command: reuseSurplus,
        input: { entityId: E, dispatchId, lineId, lots: [{ lotId: lot?.id, qty: '1' }] },
      };
    };
    const mine = await useOne();
    await run(w.manager, mine.command, mine.input);
    const { told, answer } = await expectHeldToPage({
      reader: w.manager,
      page: async (ctx) => {
        const { held } = await listSurplusSuggestions(ctx, {
          entityId: E,
          itemIds: [item],
          dispatchId,
        });
        return { qty: held.find((h) => h.lineId === lineId)?.qty ?? '0.000' };
      },
      first: await useOne(),
      second: useOne,
      press: (seen) =>
        executeCommand(w.manager, {}, unholdSurplus, { entityId: E, dispatchId, lineId, seen }),
      record: () => lotsOf(item),
    });
    expect(told).toEqual({ changed: ['qty'], now: { qty: '2.000' }, by: null, at: null });
    expect(answer.qty).toBe('3.000');
  });
});
