import {
  AGENT_PRINCIPAL_IDS,
  hasGrant,
  newId,
  type Principal,
  type ReturnChangedDto,
  STAFF_ROLE_KEYS,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  asPrincipalOn,
  closeDb,
  createTestPrincipal,
  principalFor,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cancelStockCount, startStockCount } from '../../src/commands/inventory/counts';
import {
  createReturn,
  disposeReturn,
  receiveReturn,
  sendReturn,
} from '../../src/commands/inventory/returns';
import { logSurplus } from '../../src/commands/inventory/surplus';
import { listLeftovers } from '../../src/queries/inventory/leftovers';
import { listReturnWork } from '../../src/queries/inventory/return-work';
import { reservationFixture } from '../stock/reservation-fixture';
import {
  deliveredOrder,
  dispatchLinesOf,
  freshItem,
  receivedOrder,
  type ReturnsWorld,
  run,
} from '../stock/returns-fixture';
import { stockFixture } from '../stock/stock-fixture';
import { everyPage } from '../stock/work-fixture';
import { returnReceived, returnSeen } from '../fixtures/seen';

// The search over the returns and the leftovers (vs-returns): by the customer or the vendor, a
// serial number or the return's number, in the list's own order. It tells no more than the rows
// do: no name of another company's customer, and no serial that a live count hides.

const [ONE, TWO] = [1, 2];

let exec: Principal;
let both: Principal;
/** Two customers of the first company and one of the second, in one hub. */
let near: ReturnsWorld;
let far: ReturnsWorld;
let theirs: ReturnsWorld;
let pump = '';
const ids: Record<string, string> = {};
const numbers = new Map<string, number>();
const no = (n: number) => `WS-${near.f.tag}-${String(n)}`;
const named = (rows: readonly { id: string }[]) =>
  rows.map((r) => Object.keys(ids).find((name) => ids[name] === r.id) ?? r.id);

const returns = async (q: string, view = 'to_do', who = both, more = {}) =>
  named(
    (
      await asPrincipal(who, (ctx) =>
        listReturnWork(ctx, { limit: 100, hubId: near.s.hub, view, q, ...more }),
      )
    ).items,
  );
const lots = async (q: string, who = both, more = {}) =>
  (
    await asPrincipal(who, (ctx) =>
      listLeftovers(ctx, { limit: 100, hubId: near.s.hub, q, ...more }),
    )
  ).items.map((r) => r.serialNo ?? r.qty);

async function returned(w: ReturnsWorld, serialNo: string): Promise<string> {
  const { dispatchId } = await deliveredOrder(w, [
    { itemId: pump, qty: '1', unitCost: '10.00', serialNos: [serialNo] },
  ]);
  const [line] = await dispatchLinesOf(dispatchId);
  const made = await run<ReturnChangedDto>(w.manager, createReturn, {
    entityId: w.E,
    kind: 'customer',
    dispatchId,
    reason: 'The wrong size was sent',
    lines: [{ sourceLineId: line?.id, serialNos: [serialNo] }],
  });
  return made.returnId;
}

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  both = await createTestPrincipal('inventory_manager', [ONE, TWO]);
  const s = await stockFixture(exec.id);
  const [quarantine, surplus] = [newId(), newId()];
  await asMigrator(
    (m) => m`insert into bins (id, warehouse_id, code, kind, created_by) values
      (${quarantine}, ${s.hub}, 'Q1', 'quarantine', ${exec.id}),
      (${surplus}, ${s.hub}, 'S1', 'surplus', ${exec.id})`,
  );
  const world = async (e: number, pin: string): Promise<ReturnsWorld> => {
    const manager = await createTestPrincipal('inventory_manager', [e]);
    const lc = await createTestPrincipal('tele_caller_lc', [e]);
    const f = await reservationFixture(e, lc.id, pin);
    const vendor = newId();
    await asMigrator(
      (m) => m`insert into vendors (id, name, state_code, created_by)
        values (${vendor}, ${`Search vendor ${f.tag}`}, '08', ${exec.id})`,
    );
    return {
      E: e,
      s,
      f,
      quarantine,
      surplus,
      manager,
      lc,
      exec,
      checker: await createTestPrincipal('inventory_manager', [e]),
      vendor,
    };
  };
  near = await world(ONE, '302195');
  far = await world(ONE, '302196');
  theirs = await world(TWO, '302197');
  await asMigrator(async (m) => {
    await m`update accounts set name = ${`Kesar Bai ${near.f.tag}`} where id = ${near.f.account}`;
    await m`update accounts set name = ${`Mohan Lal ${far.f.tag}`} where id = ${far.f.account}`;
    await m`update accounts set name = ${`Kesar Bai ${theirs.f.tag}`} where id = ${theirs.f.account}`;
  });
  pump = await freshItem(near, true);

  ids.near = await returned(near, no(101));
  ids.far = await returned(far, no(202));
  ids.theirs = await returned(theirs, no(303));
  // To a vendor, and one that is finished: its product went to the leftovers.
  const bought = await receivedOrder(near, [
    { itemId: pump, qty: '1', rate: '10.00', serialNos: [no(404)] },
  ]);
  const back = await run<ReturnChangedDto>(near.manager, createReturn, {
    entityId: ONE,
    kind: 'supplier',
    goodsReceiptId: bought.receiptId,
    reason: 'Broken in the box',
    lines: [{ sourceLineId: bought.receiptLines[pump], serialNos: [no(404)] }],
  });
  ids.toVendor = back.returnId;
  ids.done = await returned(near, no(505));
  await run(near.manager, receiveReturn, await returnReceived(near.manager, ONE, ids.done));
  const [line] = await asMigrator(
    (m) => m<{ id: string }[]>`
      select id from stock_return_lines where return_id = ${ids.done ?? ''}`,
  );
  await run(near.manager, disposeReturn, {
    entityId: ONE,
    returnId: ids.done,
    lineId: line?.id,
    decision: 'surplus',
    serialNos: [no(505)],
  });
  // Leftovers of a delivery to the other customer, and of an order of his.
  const spare = await deliveredOrder(far, [
    { itemId: pump, qty: '1', unitCost: '10.00', serialNos: [no(606)] },
  ]);
  await run(far.manager, logSurplus, {
    entityId: ONE,
    source: 'dispatch',
    dispatchId: spare.dispatchId,
    lines: [{ itemId: pump, serialNos: [no(606)] }],
  });
  const cable = await freshItem(far);
  const order = await deliveredOrder(far, [{ itemId: cable, qty: '9', unitCost: '10.00' }]);
  await run(far.manager, logSurplus, {
    entityId: ONE,
    source: 'order',
    salesOrderId: order.orderId,
    hubId: far.s.hub,
    lines: [{ itemId: cable, qty: '7' }],
  });
  const rows = await asMigrator(
    (m) => m<{ id: string; no: number }[]>`
      select id, return_no as no from stock_returns where warehouse_id = ${s.hub}`,
  );
  for (const [name, id] of Object.entries(ids)) {
    numbers.set(name, rows.find((r) => r.id === id)?.no ?? 0);
  }
}, 240_000);

afterAll(async () => {
  await asMigrator(
    (m) => m`update items set archived_at = now()
              where archived_at is null
                and (sku like ${`RT-${near.f.tag}-%`} or sku like ${`RT-${far.f.tag}-%`})`,
  );
  await closeDb();
});

describe('the search over the returns', () => {
  it('finds them by the customer or the vendor, in the list’s own order', async () => {
    expect(await returns('kesar bai')).toEqual(['near', 'theirs']);
    expect(await returns(`Mohan Lal ${far.f.tag}`)).toEqual(['far']);
    expect(await returns(`search VENDOR ${near.f.tag}`)).toEqual(['toVendor']);
    expect(await returns(`Kesar Bai ${near.f.tag}`, 'finished')).toEqual(['done']);
  });

  it('finds one by a serial number on it, or by its own number', async () => {
    expect(await returns(no(101).toLowerCase())).toEqual(['near']);
    expect(await returns(no(404))).toEqual(['toVendor']);
    expect(await returns(no(505))).toEqual([]);
    expect(await returns(no(505), 'finished')).toEqual(['done']);
    const number = String(numbers.get('far'));
    for (const q of [number, `Return ${number}`, `return${number}`]) {
      expect(await returns(q, 'to_do', both, { entityId: ONE }), q).toContain('far');
    }
    expect(await returns(`Return ${number}`, 'to_do', both, { entityId: ONE })).toEqual(['far']);
  });

  it('keeps to the other filters, and reads no wildcard', async () => {
    expect(await returns('kesar bai', 'to_do', both, { entityId: TWO })).toEqual(['theirs']);
    expect(await returns('kesar bai', 'to_do', both, { kind: 'supplier' })).toEqual([]);
    expect(await returns('kesar%bai')).toEqual([]);
    expect(await returns('___')).toEqual([]);
    expect(await returns('No such customer')).toEqual([]);
  });

  it('pages what it finds, the same on both pools', async () => {
    for (const pool of ['app_user', 'app_reader'] as const) {
      const rows = await everyPage((cursor) =>
        asPrincipalOn(both, pool, (ctx) =>
          listReturnWork(ctx, {
            view: 'to_do',
            q: 'kesar bai',
            hubId: near.s.hub,
            limit: 1,
            cursor,
          }),
        ),
      );
      expect(named(rows), pool).toEqual(['near', 'theirs']);
    }
  });

  it('says nothing of another company’s customer', async () => {
    expect(await returns('kesar bai', 'to_do', near.manager)).toEqual(['near']);
    expect(await returns(no(303), 'to_do', near.manager)).toEqual([]);
  });
});

describe('the search over the leftovers', () => {
  it('finds them by the item, its serial, the customer and the return', async () => {
    expect(await lots(no(505))).toEqual([no(505)]);
    expect(await lots(`Kesar Bai ${near.f.tag}`)).toEqual([no(505)]);
    // Of a delivery, and of an order.
    expect(await lots(`Mohan Lal ${far.f.tag}`)).toEqual([no(606), '7.000']);
    expect(await lots(`Return ${String(numbers.get('done'))}`, both, { entityId: ONE })).toEqual([
      no(505),
    ]);
    expect(await lots(`RT-${far.f.tag}`)).toEqual(['7.000']);
    expect(await lots(`return item ${near.f.tag}`)).toEqual([no(505), no(606)]);
    expect(await lots('No such customer')).toEqual([]);
  });

  it('names no customer of an order to who is not told whose it is', async () => {
    for (const role of STAFF_ROLE_KEYS) {
      const who = principalFor(role, [ONE], { id: exec.id });
      if (!hasGrant(who.permissions, 'inventory.stock.read', 'entity')) continue;
      const { items } = await asPrincipal(who, (ctx) =>
        listLeftovers(ctx, { limit: 100, hubId: near.s.hub }),
      );
      const told = items.filter((r) => r.source.customerName?.startsWith('Mohan Lal') === true);
      const found = await asPrincipal(who, (ctx) =>
        listLeftovers(ctx, { limit: 100, hubId: near.s.hub, q: `Mohan Lal ${far.f.tag}` }),
      );
      expect(
        found.items.map((r) => r.id),
        role,
      ).toEqual(told.map((r) => r.id));
    }
  });

  it('finds nothing by what a live count hides, for the counter alone', async () => {
    const store = await createTestPrincipal('store_manager', [ONE]);
    expect(await lots(no(505), store)).toEqual([no(505)]);
    const count = await run<{ id: string }>(near.manager, startStockCount, {
      entityId: ONE,
      hubId: near.s.hub,
      scope: 'items',
      itemIds: [pump],
    });
    try {
      for (const q of [no(505), `Kesar Bai ${near.f.tag}`, `return item ${near.f.tag}`]) {
        expect(await lots(q, store), q).toEqual([]);
        expect((await lots(q, near.manager)).length, q).toBeGreaterThan(0);
      }
      // A return stays for them to receive; a serial that stands in the counted bins finds none.
      expect(await returns(no(505), 'finished', store)).toEqual([]);
      expect(await returns(no(404), 'to_do', store)).toEqual([]);
      expect(await returns(no(505), 'finished', near.manager)).toEqual(['done']);
      expect(await returns(`Kesar Bai ${near.f.tag}`, 'to_do', store)).toEqual(['near']);
    } finally {
      await run(near.manager, cancelStockCount, { countId: count.id, cancelReason: 'Checked' });
    }
  });
});

describe('app.returned_from_customer()', () => {
  const asked = (who: Principal, text: string) =>
    asPrincipal(who, async ({ tx }) => {
      const rows = (await tx.execute(
        sql`select source_kind as kind, source_id as id from app.returned_from_customer(${text})`,
      )) as unknown as { kind: string; id: string }[];
      return rows;
    });

  it('tells the dispatches of the request’s companies, and orders to who sends goods alone', async () => {
    const text = `Mohan Lal ${far.f.tag}`;
    for (const role of STAFF_ROLE_KEYS) {
      const who = principalFor(role, [ONE], { id: exec.id });
      const sends = hasGrant(who.permissions, 'inventory.dispatch.write', 'entity');
      if (!sends && !hasGrant(who.permissions, 'inventory.stock.read', 'entity')) {
        await expect(asked(who, text), role).rejects.toThrow();
        continue;
      }
      const kinds = (await asked(who, text)).map((r) => r.kind);
      expect(kinds.filter((k) => k === 'dispatch').length, role).toBe(2);
      expect(kinds.includes('order'), role).toBe(sends);
      expect(await asked(who, `Kesar Bai ${theirs.f.tag}`), role).toEqual([]);
    }
  });

  it('is for a person, and finds nothing by a letter', async () => {
    expect(await asked(near.manager, 'm')).toEqual([]);
    expect(await asked(near.manager, ' ')).toEqual([]);
    await expect(
      asked(
        {
          ...principalFor('agent:chief', [ONE], { id: AGENT_PRINCIPAL_IDS['agent:chief'] }),
          permissions: near.manager.permissions,
        },
        'Mohan',
      ),
    ).rejects.toThrow();
  });
});

describe('a return that was sent', () => {
  it('is found by the product that went', async () => {
    await run(near.manager, sendReturn, await returnSeen(near.manager, ONE, ids.toVendor ?? ''));
    expect(await returns(no(404), 'finished')).toEqual(['toVendor']);
  });
});
