import {
  newId,
  type LineAvailabilityDto,
  type Principal,
  type ReturnChangedDto,
} from '@shakti/contracts';
import { asMigrator, asPrincipal, closeDb, createTestPrincipal } from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cancelStockCount, startStockCount } from '../../src/commands/inventory/counts';
import {
  deliverDispatch,
  departDispatch,
  pickDispatch,
  readyDispatch,
} from '../../src/commands/inventory/dispatch';
import { createReturn, receiveReturn } from '../../src/commands/inventory/returns';
import { logSurplus, reuseSurplus } from '../../src/commands/inventory/surplus';
import { confirmSalesOrder } from '../../src/commands/sales/confirm-order';
import { readLineAvailability } from '../../src/queries/inventory/availability';
import {
  draftOrder,
  reservationFixture,
  type ReservationFixture,
} from '../stock/reservation-fixture';
import {
  confirmedOrder,
  deliveredOrder,
  dispatchLinesOf,
  draftDispatch,
  freshItem,
  gain,
  lotsOf,
  notPicked,
  photo,
  run,
  type ReturnsWorld,
} from '../stock/returns-fixture';
import { stockFixture } from '../stock/stock-fixture';
import { returnSeen } from '../fixtures/seen';

/**
 * A confirmed order's line (`app.line_availability()`, docs/03-roadmap-appendix/phase3.md §7.1):
 * what is held, what waits and what is dispatched come to what was ordered at every stage, so goods
 * that left are never read as held.
 */

const E = 2;
let w: ReturnsWorld;
let store: Principal;
/** The kit's own customer and items, whose orders are numbered apart from the world's. */
let kits: ReservationFixture;

beforeAll(async () => {
  const exec = await createTestPrincipal('executive');
  const manager = await createTestPrincipal('inventory_manager', [E]);
  const checker = await createTestPrincipal('inventory_manager', [E]);
  const lc = await createTestPrincipal('tele_caller_lc', [E]);
  store = await createTestPrincipal('store_manager', [E]);
  const s = await stockFixture(exec.id);
  const f = await reservationFixture(E, lc.id, '302046');
  kits = await reservationFixture(E, lc.id, '302047');
  const quarantine = newId();
  const surplus = newId();
  await asMigrator(
    (m) => m`insert into bins (id, warehouse_id, code, kind, created_by) values
      (${quarantine}, ${s.hub}, 'Q1', 'quarantine', ${exec.id}),
      (${surplus}, ${s.hub}, 'S1', 'surplus', ${exec.id})`,
  );
  w = { E, s, f, quarantine, surplus, manager, lc, exec, checker, vendor: '' };
});

// The run's own items leave the catalogue once it is done.
afterAll(async () => {
  await asMigrator(
    (m) => m`update items set archived_at = now()
              where archived_at is null and (sku like ${`RT-${w.f.tag}-%`}
                 or id = any(${[w.f, kits].flatMap((k) => [k.panel, k.inverter, k.service])}::uuid[]))`,
  );
  await closeDb();
});

function availability(who: Principal, orderId: string): Promise<LineAvailabilityDto> {
  return asPrincipal(who, (ctx) =>
    readLineAvailability(ctx, { entityId: E, kind: 'order', id: orderId }),
  );
}

/** Each line's held, waiting and dispatched quantities, as the Inventory Manager reads them. */
async function counts(orderId: string): Promise<[held: number, waiting: number, sent: number][]> {
  const read = await availability(w.manager, orderId);
  if (!read.withCounts) throw new Error('the Inventory Manager reads the quantities');
  return read.lines.map((l) => [Number(l.reserved), Number(l.backordered), Number(l.dispatched)]);
}

/** Picks a line of the draft dispatch: a quantity, or the serials given. */
function pick(dispatchId: string, lineId: string | undefined, what: Record<string, unknown>) {
  return run(w.manager, pickDispatch, { entityId: E, dispatchId, lineId, ...what });
}

const ready = async (dispatchId: string) =>
  run(w.manager, readyDispatch, {
    entityId: E,
    dispatchId,
    packages: [],
    without: await notPicked(dispatchId),
  });
const depart = (dispatchId: string) => run(w.manager, departDispatch, { entityId: E, dispatchId });
const deliver = async (dispatchId: string) =>
  run(w.manager, deliverDispatch, {
    entityId: E,
    dispatchId,
    arrivalPhotoFileId: await photo(w.manager, E),
  });

describe('a confirmed order’s stock, stage by stage', () => {
  it('counts goods as held until they leave, then as dispatched, on the road and delivered, and as waiting once back', async () => {
    const item = await freshItem(w);
    await gain(w, w.s.binA, item, '4', '100');
    const { orderId } = await confirmedOrder(w, [{ itemId: item, qty: '5', total: '500.00' }]);
    const stages: Record<string, unknown> = { confirmed: await counts(orderId) };
    const dispatchId = await draftDispatch(w, orderId);
    const [line] = await dispatchLinesOf(dispatchId);
    await pick(dispatchId, line?.id, { qty: '3.000' });
    stages.picked = await counts(orderId);
    await ready(dispatchId);
    stages.ready = await counts(orderId);
    await depart(dispatchId);
    stages.onTheRoad = await counts(orderId);
    await deliver(dispatchId);
    stages.delivered = await counts(orderId);
    const made = await run<ReturnChangedDto>(w.manager, createReturn, {
      entityId: E,
      kind: 'customer',
      dispatchId,
      reason: 'Two too many',
      lines: [{ sourceLineId: line?.id, qty: '2' }],
    });
    stages.returnDrafted = await counts(orderId);
    await run(w.manager, receiveReturn, await returnSeen(w.manager, E, made.returnId));
    stages.returned = await counts(orderId);
    expect(stages).toEqual({
      confirmed: [[4, 1, 0]],
      picked: [[4, 1, 0]],
      ready: [[4, 1, 0]],
      onTheRoad: [[1, 1, 3]],
      delivered: [[1, 1, 3]],
      returnDrafted: [[1, 1, 3]],
      returned: [[1, 3, 1]],
    });
  });

  it('counts an item tracked by serial and a leftover reused alike', async () => {
    const pump = await freshItem(w, true);
    const units = [1, 2, 3].map((n) => `LA-${w.f.tag}-${String(n)}`);
    await gain(w, w.s.binA, pump, '3', '500', units);
    const cable = await freshItem(w);
    const before = await deliveredOrder(w, [{ itemId: cable, qty: '3', unitCost: '100' }]);
    await run(w.manager, logSurplus, {
      entityId: E,
      source: 'dispatch',
      dispatchId: before.dispatchId,
      lines: [{ itemId: cable, qty: '2' }],
    });
    await gain(w, w.s.binA, cable, '4', '100');
    const { orderId } = await confirmedOrder(w, [
      { itemId: pump, qty: '3', total: '1500.00' },
      { itemId: cable, qty: '4', total: '400.00' },
    ]);
    const dispatchId = await draftDispatch(w, orderId);
    const lines = await dispatchLinesOf(dispatchId);
    const cableLine = lines.find((l) => l.itemId === cable)?.id;
    await pick(dispatchId, lines.find((l) => l.itemId === pump)?.id, {
      serialNos: units.slice(0, 2),
    });
    // Two leftovers and one from storage.
    const [lot] = await lotsOf(cable);
    await run(w.manager, reuseSurplus, {
      entityId: E,
      dispatchId,
      lineId: cableLine,
      lots: [{ lotId: lot?.id, qty: '2' }],
    });
    await pick(dispatchId, cableLine, { qty: '1.000' });
    expect(await counts(orderId)).toEqual([
      [3, 0, 0],
      [4, 0, 0],
    ]);
    await ready(dispatchId);
    await depart(dispatchId);
    const sent = [
      [1, 0, 2],
      [1, 0, 3],
    ];
    expect(await counts(orderId)).toEqual(sent);
    await deliver(dispatchId);
    expect(await counts(orderId)).toEqual(sent);
  });

  it('counts a kit whole: held while only one of its parts has left', async () => {
    await gain(w, w.s.binA, kits.panel, '4', '100');
    await gain(w, w.s.binA, kits.inverter, '2', '100');
    const { orderId } = await draftOrder(kits, w.lc.id, [{ kitId: kits.kit, qty: '2' }]);
    await run(w.lc, confirmSalesOrder, { entityId: E, orderId });
    // Nothing is owed before dispatch.
    await asMigrator(
      (
        m,
      ) => m`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                                               paid_amount, due_rule, state, created_by)
        values (${newId()}, ${E}, ${orderId}, 1, 'advance', 'Advance', 1, 1, 'on_confirmation',
                'paid', ${w.lc.id})`,
    );
    expect(await counts(orderId)).toEqual([[2, 0, 0]]);
    const first = await draftDispatch(w, orderId);
    const lines = await dispatchLinesOf(first);
    await pick(first, lines.find((l) => l.itemId === kits.panel)?.id, { qty: '4.000' });
    await ready(first);
    await depart(first);
    expect(await counts(orderId)).toEqual([[2, 0, 0]]);
    const second = await draftDispatch(w, orderId);
    const rest = await dispatchLinesOf(second);
    await pick(second, rest.find((l) => l.itemId === kits.inverter)?.id, { qty: '1.000' });
    await ready(second);
    await depart(second);
    // One kit has left whole; the second waits for its inverter.
    expect(await counts(orderId)).toEqual([[1, 0, 1]]);
  });

  it('gives no quantity to a reader without the stock grant, nor of an item under a live count to a counter', async () => {
    const item = await freshItem(w);
    await gain(w, w.s.binA, item, '3', '100');
    const { orderId } = await confirmedOrder(w, [{ itemId: item, qty: '3', total: '300.00' }]);
    const dispatchId = await draftDispatch(w, orderId);
    const [line] = await dispatchLinesOf(dispatchId);
    await pick(dispatchId, line?.id, { qty: '2.000' });
    await ready(dispatchId);
    await depart(dispatchId);

    const bare = await availability(w.lc, orderId);
    expect(bare.withCounts).toBe(false);
    expect(bare.lines.map((l) => [Object.keys(l).sort(), l.status])).toEqual([
      [['expectedOn', 'lineId', 'position', 'status'], 'covered'],
    ]);
    // Nor from the definer itself, asked for every column.
    const raw = await asPrincipal(w.lc, ({ tx }) =>
      tx.execute(sql`select qty_free, qty_reserved, qty_backordered, qty_dispatched
                       from app.line_availability('order', ${orderId}::uuid)`),
    );
    expect(raw).toEqual([
      { qty_free: null, qty_reserved: null, qty_backordered: null, qty_dispatched: null },
    ]);

    const stored = async () => {
      const read = await availability(store, orderId);
      return read.withCounts
        ? read.lines.map((l) => [l.reserved, l.backordered, l.dispatched])
        : undefined;
    };
    expect(await stored()).toEqual([['1.000', '0.000', '2.000']]);
    const count = await run<{ id: string }>(w.manager, startStockCount, {
      entityId: E,
      hubId: w.s.hub,
      scope: 'items',
      itemIds: [item],
    });
    expect(await stored()).toEqual([[null, null, null]]);
    expect(await counts(orderId)).toEqual([[1, 0, 2]]);
    await run(w.manager, cancelStockCount, { countId: count.id, cancelReason: 'Test over' });
  });
});
