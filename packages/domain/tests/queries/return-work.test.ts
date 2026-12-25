import {
  AGENT_PRINCIPAL_IDS,
  hasGrant,
  newId,
  type Principal,
  type ReturnChangedDto,
  STAFF_ROLE_KEYS,
  TAB_COUNT_LIMIT,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  asPrincipalOn,
  closeDb,
  createTestPrincipal,
  createTestVoicePrincipal,
  principalFor,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cancelStockCount, startStockCount } from '../../src/commands/inventory/counts';
import { createDispatch } from '../../src/commands/inventory/dispatch';
import {
  cancelReturn,
  createReturn,
  disposeReturn,
  receiveReturn,
  sendReturn,
} from '../../src/commands/inventory/returns';
import { logSurplus, reuseSurplus, scrapSurplus } from '../../src/commands/inventory/surplus';
import { closePurchaseOrder } from '../../src/commands/procurement/orders';
import { listLeftovers } from '../../src/queries/inventory/leftovers';
import {
  listReturnSources,
  listReturnWork,
  readReturnTabs,
  readReturnWaiters,
} from '../../src/queries/inventory/return-work';
import { readReturnSource } from '../../src/queries/inventory/returns';
import { reservationFixture } from '../stock/reservation-fixture';
import {
  confirmedOrder,
  deliveredOrder,
  dispatchLinesOf,
  draftDispatch,
  freshItem,
  gain,
  lotsOf,
  receivedOrder,
  type ReturnsWorld,
  run,
} from '../stock/returns-fixture';
import { stockFixture } from '../stock/stock-fixture';
import { everyPage } from '../stock/work-fixture';
import { returnReceived, returnSeen } from '../fixtures/seen';

// The Returns and leftovers screen's reads (vs-returns): what each return waits for, what a return
// can be started from, the orders that wait for a returned item and the dispatches that could use a
// leftover; for every role, over one company and several, with no value for anyone.

const [ONE, TWO, THREE] = [1, 2, 3];

let exec: Principal;
let both: Principal;
const worlds = new Map<number, ReturnsWorld>();
const worldOf = (e: number): ReturnsWorld => {
  const w = worlds.get(e);
  if (w === undefined) throw new Error(`no world in ${String(e)}`);
  return w;
};
const ids: Record<string, string> = {};
const names = (rows: readonly { id: string }[]) =>
  rows.map((r) => Object.keys(ids).find((name) => ids[name] === r.id) ?? r.id);
const id = (name: string): string => {
  const found = ids[name];
  if (found === undefined) throw new Error(`no ${name}`);
  return found;
};

/** One hub's returns, so a list filtered by it answers this file's rows alone. */
const list = (who: Principal, input: Record<string, unknown>) =>
  asPrincipal(who, (ctx) =>
    listReturnWork(ctx, { limit: 100, hubId: worldOf(ONE).s.hub, ...input }),
  );
const leftovers = (who: Principal, input: Record<string, unknown> = {}) =>
  asPrincipal(who, (ctx) =>
    listLeftovers(ctx, { limit: 100, hubId: worldOf(ONE).s.hub, ...input }),
  );
const sources = (who: Principal, input: Record<string, unknown>) =>
  asPrincipal(who, (ctx) => listReturnSources(ctx, input));

/** Every page of them: other suites deliver and receive goods of these companies later than this one. */
const allSources = async (who: Principal, input: Record<string, unknown>) => ({
  items: await everyPage((cursor) => sources(who, { limit: 50, cursor, ...input })),
});

const items: Record<string, string> = {};

async function delivered(e: number, itemIds: readonly string[], qty = '4') {
  return deliveredOrder(
    worldOf(e),
    itemIds.map((itemId) => ({ itemId, qty, unitCost: '10.00' })),
  );
}

/** A customer's return of `qty` of each line of the dispatch. */
async function customerReturn(e: number, dispatchId: string, qty: string): Promise<string> {
  const made = await run<ReturnChangedDto>(worldOf(e).manager, createReturn, {
    entityId: e,
    kind: 'customer',
    dispatchId,
    reason: 'The wrong size was sent',
    lines: (await dispatchLinesOf(dispatchId)).map((l) => ({ sourceLineId: l.id, qty })),
  });
  return made.returnId;
}

async function supplierReturn(e: number, receiptId: string, lineId: string, qty: string) {
  const made = await run<ReturnChangedDto>(worldOf(e).manager, createReturn, {
    entityId: e,
    kind: 'supplier',
    goodsReceiptId: receiptId,
    reason: 'Broken in the box',
    lines: [{ sourceLineId: lineId, qty }],
  });
  return made.returnId;
}

const linesOf = (returnId: string) =>
  asMigrator(
    (m) => m<{ id: string; itemId: string }[]>`
      select id, item_id as "itemId" from stock_return_lines where return_id = ${returnId}
       order by position`,
  );

const decide = (e: number, returnId: string, lineId: string, part: Record<string, unknown>) =>
  run<ReturnChangedDto>(worldOf(e).manager, disposeReturn, {
    entityId: e,
    returnId,
    lineId,
    ...part,
  });

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  both = await createTestPrincipal('inventory_manager', [ONE, TWO]);
  const s = await stockFixture(exec.id);
  const [quarantine, surplus] = [newId(), newId()];
  await asMigrator(
    (m) => m`insert into bins (id, warehouse_id, code, kind, created_by) values
      (${quarantine}, ${s.hub}, 'Q1', 'quarantine', ${exec.id}),
      (${surplus}, ${s.hub}, 'S1', 'surplus', ${exec.id}),
      (${newId()}, ${s.otherHub}, 'R1', 'receiving', ${exec.id})`,
  );
  for (const e of [ONE, TWO, THREE]) {
    const manager = await createTestPrincipal('inventory_manager', [e]);
    const checker = await createTestPrincipal('inventory_manager', [e]);
    const lc = await createTestPrincipal('tele_caller_lc', [e]);
    const f = await reservationFixture(e, lc.id, `30207${String(e)}`);
    const vendor = newId();
    await asMigrator(
      (m) => m`insert into vendors (id, name, state_code, created_by)
        values (${vendor}, ${`Return work vendor ${f.tag}`}, '08', ${exec.id})`,
    );
    worlds.set(e, { E: e, s, f, quarantine, surplus, manager, lc, exec, checker, vendor });
  }
  const w = worldOf(ONE);
  for (const name of ['pump', 'cable', 'panel']) items[name] = await freshItem(w);
  const pump = items.pump ?? '';
  const cable = items.cable ?? '';

  // Company one, the oldest first: to receive, to decide with one line of two decided, to send.
  const first = await delivered(ONE, [pump, cable]);
  ids.firstDelivery = first.dispatchId;
  ids.firstOrder = first.orderId;
  ids.toReceive = await customerReturn(ONE, first.dispatchId, '1');
  const second = await delivered(ONE, [pump, cable]);
  ids.secondDelivery = second.dispatchId;
  ids.toDecide = await customerReturn(ONE, second.dispatchId, '3');
  await run(w.manager, receiveReturn, await returnReceived(w.manager, ONE, ids.toDecide));
  const [, cableLine] = await linesOf(ids.toDecide);
  await decide(ONE, ids.toDecide, cableLine?.id ?? '', { decision: 'surplus', qty: '3' });
  const bought = await receivedOrder(w, [{ itemId: pump, qty: '6', rate: '10.00' }]);
  ids.receipt = bought.receiptId;
  ids.po = bought.poId;
  ids.toSend = await supplierReturn(ONE, bought.receiptId, bought.receiptLines[pump] ?? '', '2');

  // Finished: closed, sent and cancelled, in that order.
  const third = await delivered(ONE, [pump], '2');
  ids.thirdDelivery = third.dispatchId;
  ids.closed = await customerReturn(ONE, third.dispatchId, '2');
  await run(w.manager, receiveReturn, await returnReceived(w.manager, ONE, ids.closed));
  const [only] = await linesOf(ids.closed);
  await decide(ONE, ids.closed, only?.id ?? '', {
    decision: 'storage',
    qty: '1',
    binId: w.s.binA,
  });
  await decide(ONE, ids.closed, only?.id ?? '', {
    decision: 'scrapped',
    qty: '1',
    note: 'Burnt out',
  });
  const back = await receivedOrder(w, [{ itemId: cable, qty: '5', rate: '10.00' }]);
  ids.sentReceipt = back.receiptId;
  ids.sent = await supplierReturn(ONE, back.receiptId, back.receiptLines[cable] ?? '', '5');
  await run(w.manager, sendReturn, await returnSeen(w.manager, ONE, ids.sent));
  ids.cancelled = await customerReturn(ONE, first.dispatchId, '1');
  await run(w.manager, cancelReturn, {
    entityId: ONE,
    returnId: ids.cancelled,
    kind: 'customer',
    reason: 'The customer keeps it',
  });

  const two = await delivered(TWO, [pump]);
  ids.twoDelivery = two.dispatchId;
  ids.two = await customerReturn(TWO, two.dispatchId, '1');
  const three = await delivered(THREE, [pump]);
  ids.threeDelivery = three.dispatchId;
  ids.three = await customerReturn(THREE, three.dispatchId, '1');
}, 240_000);

afterAll(async () => {
  await asMigrator(
    (m) => m`update items set archived_at = now()
              where archived_at is null and sku like ${`RT-${worldOf(ONE).f.tag}-%`}`,
  );
  await closeDb();
});

/** Whether a role opens the screens: a person who reads the company's stock. */
const opens = (who: Principal) => hasGrant(who.permissions, 'inventory.stock.read', 'entity');

describe('To do', () => {
  it('says of each return whom it is from, why, since when and what it waits for', async () => {
    const { items: rows, nextCursor } = await list(both, { view: 'to_do' });
    expect(names(rows)).toEqual(['toReceive', 'toDecide', 'toSend', 'two']);
    expect(nextCursor).toBeNull();
    const farm = `Reservation farm ${worldOf(ONE).f.tag}`;
    expect(rows[0]).toMatchObject({
      entityId: ONE,
      kind: 'customer',
      state: 'draft',
      waitsFor: 'receive',
      party: farm,
      reason: 'The wrong size was sent',
      sourceId: ids.firstDelivery,
      lines: 2,
      linesToDecide: 0,
      cancelReason: null,
    });
    expect(rows[1]).toMatchObject({
      state: 'received',
      waitsFor: 'decide',
      party: farm,
      lines: 2,
      linesToDecide: 1,
    });
    expect(rows[2]).toMatchObject({
      kind: 'supplier',
      waitsFor: 'send',
      party: `Return work vendor ${worldOf(ONE).f.tag}`,
      sourceId: ids.receipt,
      lines: 1,
    });
    expect(rows[3]?.party).toBe(`Reservation farm ${worldOf(TWO).f.tag}`);
    const [item] = await asMigrator(
      (m) => m<{ name: string }[]>`select name from items where id = ${items.pump ?? ''}`,
    );
    expect(rows.map((r) => r.firstItem)).toEqual(Array(4).fill(item?.name));
    const [stamp] = await asMigrator(
      (m) => m<{ at: Date; no: number }[]>`
        select created_at as at, return_no as no from stock_returns where id = ${id('toReceive')}`,
    );
    expect(rows[0]).toMatchObject({ createdAt: stamp?.at.toISOString(), returnNo: stamp?.no });
  });

  it('is narrowed to a kind or a state of the tab', async () => {
    expect(names((await list(both, { view: 'to_do', kind: 'supplier' })).items)).toEqual([
      'toSend',
    ]);
    expect(names((await list(both, { view: 'to_do', state: 'received' })).items)).toEqual([
      'toDecide',
    ]);
    await expect(list(both, { view: 'to_do', state: 'closed' })).rejects.toMatchObject({
      code: 'validation_failed',
    });
  });

  it('pages without repeating or losing a row while a return on it is received', async () => {
    const rows = await everyPage(
      (cursor) => list(both, { view: 'to_do', limit: 1, cursor }),
      async (page) => {
        if (page !== 1) return;
        await asMigrator(
          (m) => m`update stock_returns set state_changed_at = now() where id = ${id('toReceive')}`,
        );
      },
    );
    expect(names(rows)).toEqual(['toReceive', 'toDecide', 'toSend', 'two']);
  });

  it('holds every open return of the company, as the table has them', async () => {
    const rows = await asMigrator(
      (m) => m<{ id: string; no: string }[]>`
        select r.id, coalesce(d.dispatch_no::text, g.grn_no) as no from stock_returns r
          left join dispatches d on d.id = r.dispatch_id
          left join goods_receipts g on g.id = r.goods_receipt_id
         where r.entity_id = ${ONE} and r.state in ('draft', 'received')
         order by r.created_at, r.id`,
    );
    const listed = await everyPage((cursor) =>
      asPrincipal(worldOf(ONE).manager, (ctx) =>
        listReturnWork(ctx, { view: 'to_do', limit: 100, cursor }),
      ),
    );
    expect(listed.map((r) => [r.id, r.sourceNo])).toEqual(rows.map((r) => [r.id, r.no]));
  });
});

describe('Finished', () => {
  it('has the last one to end first, with why a cancelled one was', async () => {
    const { items: rows } = await list(both, { view: 'finished' });
    expect(names(rows)).toEqual(['cancelled', 'sent', 'closed']);
    expect(rows.map((r) => [r.state, r.waitsFor, r.linesToDecide])).toEqual([
      ['cancelled', null, 0],
      ['sent', null, 0],
      ['closed', null, 0],
    ]);
    expect(rows[0]?.cancelReason).toBe('The customer keeps it');
    const paged = await everyPage((cursor) => list(both, { view: 'finished', limit: 1, cursor }));
    expect(names(paged)).toEqual(['cancelled', 'sent', 'closed']);
  });
});

describe('who reads the returns', () => {
  it('every staff role that reads the company’s stock, and no other', async () => {
    for (const role of STAFF_ROLE_KEYS) {
      const who = principalFor(role, [ONE], { id: exec.id });
      const calls = [
        () => list(who, { view: 'to_do' }),
        () => leftovers(who),
        () => asPrincipal(who, (ctx) => readReturnTabs(ctx, {})),
        () =>
          asPrincipal(who, (ctx) =>
            readReturnWaiters(ctx, { entityId: ONE, returnId: id('toDecide') }),
          ),
      ];
      for (const call of calls) {
        if (opens(who)) await expect(call(), role).resolves.toBeDefined();
        else await expect(call(), role).rejects.toMatchObject({ code: 'forbidden' });
      }
      if (!opens(who)) continue;
      const { items: rows } = await list(who, { view: 'to_do' });
      expect(names(rows), role).toEqual(['toReceive', 'toDecide', 'toSend']);
      // Whoever opens it is told the customer and the vendor, and nobody a value or a cost.
      expect(
        rows.every((r) => r.party !== null),
        role,
      ).toBe(true);
      expect(JSON.stringify([rows, await leftovers(who)]), role).not.toMatch(
        /cost|rate|value|amount|price/i,
      );
    }
  });

  it('in one company, in all of the request’s, and in none beside', async () => {
    expect(names((await list(both, { view: 'to_do', entityId: TWO })).items)).toEqual(['two']);
    expect(names((await list(worldOf(THREE).manager, { view: 'to_do' })).items)).toEqual(['three']);
    for (const call of [
      () => list(both, { view: 'to_do', entityId: THREE }),
      () => leftovers(both, { entityId: THREE }),
      () => sources(both, { kind: 'customer', entityId: THREE }),
      () => asPrincipal(both, (ctx) => readReturnTabs(ctx, { entityId: THREE })),
      () =>
        asPrincipal(both, (ctx) =>
          readReturnWaiters(ctx, { entityId: THREE, returnId: id('three') }),
        ),
    ]) {
      await expect(call()).rejects.toMatchObject({ code: 'forbidden' });
    }
    await expect(
      asPrincipal(both, (ctx) => readReturnWaiters(ctx, { entityId: ONE, returnId: id('three') })),
    ).rejects.toMatchObject({ code: 'not_found' });
  });

  it('no agent, whatever stock it reads', async () => {
    const permissions = principalFor('executive', [ONE]).permissions;
    for (const who of [
      {
        ...principalFor('agent:chief', [ONE], { id: AGENT_PRINCIPAL_IDS['agent:chief'] }),
        permissions,
      },
      await createTestVoicePrincipal('executive', [ONE]),
    ]) {
      for (const call of [
        () => list(who, { view: 'to_do' }),
        () => leftovers(who),
        () => sources(who, { kind: 'customer' }),
        () => asPrincipal(who, (ctx) => readReturnTabs(ctx, {})),
        () =>
          asPrincipal(who, (ctx) =>
            readReturnWaiters(ctx, { entityId: ONE, returnId: id('toDecide') }),
          ),
      ]) {
        await expect(call()).rejects.toMatchObject({ code: 'forbidden' });
      }
    }
  });

  it('the same on both pools', async () => {
    for (const pool of ['app_user', 'app_reader'] as const) {
      const answer = await asPrincipalOn(both, pool, (ctx) =>
        listReturnWork(ctx, { view: 'to_do', hubId: worldOf(ONE).s.hub }),
      );
      expect(names(answer.items), pool).toEqual(['toReceive', 'toDecide', 'toSend', 'two']);
    }
  });
});

describe('the tabs', () => {
  it('count the returns and the leftovers of the request’s companies, up to 100', async () => {
    const tabs = await asPrincipal(both, (ctx) => readReturnTabs(ctx, {}));
    const [row] = await asMigrator(
      (m) => m<{ todo: number; done: number; left: number }[]>`
        select (select count(*)::int from stock_returns where entity_id in (${ONE}, ${TWO})
                  and state in ('draft', 'received')) as todo,
               (select count(*)::int from stock_returns where entity_id in (${ONE}, ${TWO})
                  and state in ('closed', 'sent', 'cancelled')) as done,
               (select count(*)::int from surplus_pool where entity_id in (${ONE}, ${TWO})
                  and state = 'available') as left`,
    );
    const cap = (n = 0) => Math.min(n, TAB_COUNT_LIMIT);
    expect(tabs).toEqual({
      toDo: cap(row?.todo),
      leftovers: cap(row?.left),
      finished: cap(row?.done),
    });
  });
});

describe('what a return is started from', () => {
  const nameOf = (rows: readonly { sourceId: string }[]) =>
    names(rows.map((r) => ({ id: r.sourceId })));

  it('the last deliveries, the newest first, with the customer and the first item', async () => {
    const mine = new Set([
      'firstDelivery',
      'secondDelivery',
      'thirdDelivery',
      'twoDelivery',
      'threeDelivery',
    ]);
    const { items: rows } = await allSources(both, { kind: 'customer' });
    expect(nameOf(rows).filter((n) => mine.has(n))).toEqual([
      'twoDelivery',
      'thirdDelivery',
      'secondDelivery',
      'firstDelivery',
    ]);
    const second = rows.find((r) => r.sourceId === ids.secondDelivery);
    expect(second).toMatchObject({
      kind: 'customer',
      entityId: ONE,
      party: `Reservation farm ${worldOf(ONE).f.tag}`,
      lines: 2,
      nothingLeft: false,
      orderTakesReturn: true,
    });
    expect(second?.orderNo).toContain(worldOf(ONE).f.tag);
    expect(rows.every((r) => r.at !== '')).toBe(true);
    const first = await sources(both, { kind: 'customer', limit: 1 });
    expect(first.more).toBe(true);
    const next = await sources(both, { kind: 'customer', limit: 1, cursor: first.nextCursor });
    expect([first, next].map((p) => p.items[0]?.sourceId)).toEqual(
      rows.slice(0, 2).map((r) => r.sourceId),
    );
  });

  it('says that nothing is left on one that came back whole, as its form would', async () => {
    for (const who of [both, principalFor('executive', [ONE, TWO], { id: exec.id })]) {
      const { items: rows } = await allSources(who, { kind: 'customer' });
      for (const name of ['firstDelivery', 'secondDelivery', 'thirdDelivery']) {
        const row = rows.find((r) => r.sourceId === ids[name]);
        const form = await asPrincipal(who, (ctx) =>
          readReturnSource(ctx, { entityId: ONE, kind: 'customer', dispatchId: id(name) }),
        );
        expect(row?.nothingLeft, name).toBe(form.lines.every((l) => Number(l.available) === 0));
      }
      expect(rows.find((r) => r.sourceId === ids.thirdDelivery)?.nothingLeft).toBe(true);
    }
  });

  it('says that an order takes a return after its invoice, and none once it is cancelled, to who reads the order and who only sends it', async () => {
    const orderIs = (state: string) =>
      asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`update sales_orders set state = ${state} where id = ${id('firstOrder')}`;
        }),
      );
    for (const [state, takesOne] of [
      ['invoiced', true],
      ['closed', true],
      ['cancelled', false],
    ] as const) {
      await orderIs(state);
      for (const who of [both, principalFor('executive', [ONE, TWO], { id: exec.id })]) {
        const { items: rows } = await allSources(who, { kind: 'customer' });
        const takes = (name: string) =>
          rows.find((r) => r.sourceId === ids[name])?.orderTakesReturn;
        expect([takes('firstDelivery'), takes('secondDelivery')], state).toEqual([takesOne, true]);
      }
    }
    await expect(customerReturn(ONE, id('firstDelivery'), '1')).rejects.toMatchObject({
      details: { reason: 'return_order_state' },
    });
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update sales_orders set state = 'dispatched' where id = ${id('firstOrder')}`;
      }),
    );
  });

  it('a delivery is found by its customer, its order or its own number, a transfer never', async () => {
    const tag = worldOf(ONE).f.tag;
    const byName = await sources(both, { kind: 'customer', q: `Reservation farm ${tag}` });
    expect(nameOf(byName.items).slice(0, 3).sort()).toEqual([
      'firstDelivery',
      'secondDelivery',
      'thirdDelivery',
    ]);
    expect(byName.nextCursor).toBeNull();
    const [row] = await asMigrator(
      (m) => m<{ no: number; so: string }[]>`
        select d.dispatch_no as no, so.so_no as so from dispatches d
          join sales_orders so on so.id = d.sales_order_id where d.id = ${id('secondDelivery')}`,
    );
    const byOrder = await sources(both, { kind: 'customer', q: row?.so });
    expect(nameOf(byOrder.items)[0]).toBe('secondDelivery');
    const byNumber = await sources(both, {
      kind: 'customer',
      entityId: ONE,
      q: `Dispatch ${String(row?.no)}`,
    });
    expect(nameOf(byNumber.items)[0]).toBe('secondDelivery');
    // A transfer that arrived is no delivery to a customer, whatever number it has.
    const moved = await freshItem(worldOf(ONE));
    await gain(worldOf(ONE), worldOf(ONE).s.binA, moved, '2', '10.00');
    const transfer = await run<{ dispatchId: string }>(worldOf(ONE).manager, createDispatch, {
      entityId: ONE,
      kind: 'transfer',
      hubId: worldOf(ONE).s.hub,
      toHubId: worldOf(ONE).s.otherHub,
      lines: [{ itemId: moved, qty: '1.000' }],
    });
    const [no] = await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        return tx<{ no: number }[]>`
          update dispatches set state = 'delivered', departed_at = now(), delivered_at = now(),
                 arrival_photo_file_id = (select arrival_photo_file_id from dispatches
                                           where id = ${id('firstDelivery')})
           where id = ${transfer.dispatchId} returning dispatch_no as no`;
      }),
    );
    for (const input of [{ q: String(no?.no) }, {}]) {
      const { items: rows } = await allSources(both, { kind: 'customer', entityId: ONE, ...input });
      expect(rows.map((r) => r.sourceId)).not.toContain(transfer.dispatchId);
    }
    expect((await sources(both, { kind: 'customer', q: 'Nobody has this name' })).items).toEqual(
      [],
    );
  });

  it('the last receipts, for goods that go back to a vendor', async () => {
    const { items: rows } = await allSources(both, { kind: 'supplier' });
    const mine = rows.filter((r) => [ids.receipt, ids.sentReceipt].includes(r.sourceId));
    expect(nameOf(mine)).toEqual(['sentReceipt', 'receipt']);
    expect(mine[0]).toMatchObject({
      kind: 'supplier',
      party: `Return work vendor ${worldOf(ONE).f.tag}`,
      place: null,
      lines: 1,
      nothingLeft: true,
      orderTakesReturn: true,
    });
    expect(mine[1]).toMatchObject({ nothingLeft: false, orderTakesReturn: true });
    // The form that opens from it names the same vendor.
    const source = await asPrincipal(both, (ctx) =>
      readReturnSource(ctx, { entityId: ONE, kind: 'supplier', goodsReceiptId: id('receipt') }),
    );
    expect(source.party).toBe(mine[1]?.party);
    // Found by the receipt's number, the order's and the vendor.
    for (const q of [mine[1]?.sourceNo, mine[1]?.orderNo, mine[1]?.party]) {
      const found = await sources(both, { kind: 'supplier', q });
      expect(nameOf(found.items), String(q)).toContain('receipt');
    }
    const byOrder = await sources(both, { kind: 'supplier', q: mine[1]?.orderNo });
    expect(byOrder.items.map((r) => r.orderNo)).toEqual([mine[1]?.orderNo]);
    expect(JSON.stringify(rows)).not.toMatch(/cost|rate|value|amount|price/i);
  });

  it('says that a closed purchase order takes no return', async () => {
    const w = worldOf(ONE);
    const item = await freshItem(w);
    const bought = await receivedOrder(w, [{ itemId: item, qty: '2', rate: '10.00' }]);
    await run(w.manager, closePurchaseOrder, {
      purchaseOrderId: bought.poId,
      reason: 'All of it came',
    });
    const { items: rows } = await allSources(both, { kind: 'supplier' });
    expect(rows.find((r) => r.sourceId === bought.receiptId)).toMatchObject({
      nothingLeft: false,
      orderTakesReturn: false,
    });
    await expect(
      supplierReturn(ONE, bought.receiptId, bought.receiptLines[item] ?? '', '1'),
    ).rejects.toMatchObject({ details: { reason: 'return_order_closed' } });
  });

  it('answers who may start that kind of return, and nobody else', async () => {
    for (const role of STAFF_ROLE_KEYS) {
      const who = principalFor(role, [ONE], { id: exec.id });
      for (const [kind, grant] of [
        ['customer', 'inventory.stock.adjust'],
        ['supplier', 'procurement.grn.write'],
      ] as const) {
        const call = sources(who, { kind });
        if (opens(who) && hasGrant(who.permissions, grant, 'entity')) {
          await expect(call, `${role} ${kind}`).resolves.toBeDefined();
        } else {
          await expect(call, `${role} ${kind}`).rejects.toMatchObject({ code: 'forbidden' });
        }
      }
    }
  });
});

describe('an order that waits for a returned item', () => {
  const waiters = (returnId: string) =>
    asPrincipal(both, (ctx) => readReturnWaiters(ctx, { entityId: ONE, returnId }));

  it('is told on the lines still to decide, without the return’s own order, and holds nothing', async () => {
    const w = worldOf(ONE);
    const waiting = await freshItem(w);
    const { dispatchId } = await delivered(ONE, [waiting], '2');
    const returnId = await customerReturn(ONE, dispatchId, '2');
    await confirmedOrder(w, [{ itemId: waiting, qty: '3', total: '100.00' }]);
    await confirmedOrder(w, [{ itemId: waiting, qty: '1.5', total: '100.00' }]);
    const told = { returnId, items: [{ itemId: waiting, orders: 2, qty: '4.500' }] };
    expect(await waiters(returnId)).toEqual(told);
    // Received, its own order waits for the goods again, and that is no tip.
    await run(w.manager, receiveReturn, await returnReceived(w.manager, ONE, returnId));
    const before = await asMigrator(
      (m) =>
        m`select id, qty_backordered from reservation_needs where item_id = ${waiting} order by id`,
    );
    expect(before).toHaveLength(3);
    expect(await waiters(returnId)).toEqual(told);
    const after = await asMigrator(
      (m) =>
        m`select id, qty_backordered from reservation_needs where item_id = ${waiting} order by id`,
    );
    expect(after).toEqual(before);
    // Another company's order for the same item is none of its business.
    await confirmedOrder(worldOf(TWO), [{ itemId: waiting, qty: '9', total: '100.00' }]);
    expect(await waiters(returnId)).toEqual(told);
    // Decided whole, the line has no tip.
    const [line] = await linesOf(returnId);
    await decide(ONE, returnId, line?.id ?? '', {
      decision: 'scrapped',
      qty: '2',
      note: 'Broken',
    });
    expect(await waiters(returnId)).toEqual({ returnId, items: [] });
  });

  it('is not told of goods that go back to a vendor', async () => {
    const w = worldOf(ONE);
    await confirmedOrder(w, [{ itemId: items.pump ?? '', qty: '500', total: '100.00' }]);
    expect((await waiters(id('toSend'))).items).toEqual([]);
    // The two orders whose goods came back wait for them again.
    expect((await waiters(id('toReceive'))).items.map((i) => i.itemId).sort()).toEqual(
      [items.pump, items.cable].sort(),
    );
  });
});

describe('Leftovers', () => {
  const use: Record<string, string> = {};
  let item = '';

  beforeAll(async () => {
    const w = worldOf(ONE);
    item = await freshItem(w);
    ids.spareDelivery = (await delivered(ONE, [item], '6')).dispatchId;
    await run(w.manager, logSurplus, {
      entityId: ONE,
      source: 'dispatch',
      dispatchId: ids.spareDelivery,
      lines: [{ itemId: item, qty: '5' }],
      note: 'Left at the borewell',
    });
    const order = await delivered(ONE, [item], '3');
    ids.spareOrder = order.orderId;
    await run(w.manager, logSurplus, {
      entityId: ONE,
      source: 'order',
      salesOrderId: order.orderId,
      hubId: w.s.hub,
      lines: [{ itemId: item, qty: '1' }],
    });
    // Two dispatches being picked that need it, in the order they were made; one in another
    // company, and one of another item.
    await gain(w, w.s.binA, item, '8', '10.00');
    for (const [name, qty] of [
      ['small', '2'],
      ['large', '6'],
    ] as const) {
      const { orderId } = await confirmedOrder(w, [{ itemId: item, qty, total: '100.00' }]);
      use[name] = await draftDispatch(w, orderId);
    }
    const other = worldOf(TWO);
    await gain(other, other.s.binA, item, '1', '10.00');
    const { orderId } = await confirmedOrder(other, [{ itemId: item, qty: '1', total: '100.00' }]);
    await draftDispatch(other, orderId);
  }, 120_000);

  it('say where each came from, what is left and which dispatch being picked could use it', async () => {
    const { items: rows, hiddenHubs } = await leftovers(both, { itemId: item });
    const farm = `Reservation farm ${worldOf(ONE).f.tag}`;
    expect(hiddenHubs).toEqual([]);
    const numbers = await asMigrator(
      (m) => m<{ id: string; no: number }[]>`
        select id, dispatch_no as no from dispatches
         where id = any(${`{${[use.small, use.large, ids.spareDelivery].join(',')}}`}::uuid[])`,
    );
    const noOf = (dispatchId?: string) => numbers.find((n) => n.id === dispatchId)?.no;
    const [so] = await asMigrator(
      (m) =>
        m<{ no: string }[]>`select so_no as no from sales_orders where id = ${id('spareOrder')}`,
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      qty: '5.000',
      state: 'available',
      note: 'Left at the borewell',
      source: {
        kind: 'dispatch',
        id: ids.spareDelivery,
        no: String(noOf(ids.spareDelivery)),
        customerName: farm,
      },
      uses: [
        { dispatchId: use.small, dispatchNo: noOf(use.small), customerName: farm, qty: '2.000' },
        // No more than the lot has.
        { dispatchId: use.large, dispatchNo: noOf(use.large), customerName: farm, qty: '5.000' },
      ],
      moreUses: false,
      takenBy: null,
    });
    expect(rows[1]).toMatchObject({
      qty: '1.000',
      source: { kind: 'order', id: ids.spareOrder, no: so?.no, customerName: farm },
    });
    // The leftovers of the return decided above come from it.
    const back = await leftovers(both, { itemId: items.cable });
    expect(back.items).toHaveLength(1);
    expect(back.items[0]).toMatchObject({
      qty: '3.000',
      source: { kind: 'return', id: ids.toDecide, customerName: farm },
      uses: [],
    });
  });

  it('name only a dispatch that may take them, and the one that did', async () => {
    const w = worldOf(ONE);
    const [lot] = (await lotsOf(item)).filter((l) => l.qty === '5.000');
    const [line] = await dispatchLinesOf(use.small ?? '');
    await run(w.manager, reuseSurplus, {
      entityId: ONE,
      dispatchId: use.small,
      lineId: line?.id,
      lots: [{ lotId: lot?.id, qty: '2' }],
    });
    const { items: rows } = await leftovers(both, { itemId: item });
    expect(rows.find((r) => r.id === lot?.id)).toMatchObject({
      qty: '3.000',
      uses: [{ dispatchId: use.large, qty: '3.000' }],
    });
    const held = await leftovers(both, { itemId: item, state: 'held' });
    expect(held.items).toHaveLength(1);
    expect(held.items[0]).toMatchObject({
      qty: '2.000',
      uses: [],
      takenBy: { dispatchId: use.small },
    });
    // What is suggested may be taken: the line takes just that.
    const [large] = await dispatchLinesOf(use.large ?? '');
    await run(w.manager, reuseSurplus, {
      entityId: ONE,
      dispatchId: use.large,
      lineId: large?.id,
      lots: [{ lotId: lot?.id, qty: '3' }],
    });
    expect((await leftovers(both, { itemId: item })).items.map((r) => r.qty)).toEqual(['1.000']);
  });

  it('tell every reader of stock the order and customer they may know, and page to the last', async () => {
    const store = await createTestPrincipal('store_manager', [ONE]);
    const [row] = (await leftovers(store, { itemId: item })).items;
    // A Store Manager reads the customer of a dispatch, and no order of another person.
    expect(row?.source).toMatchObject({ kind: 'order', no: null, customerName: null });
    const all = await leftovers(both);
    const paged = await everyPage((cursor) => leftovers(both, { limit: 1, cursor }));
    expect(paged.map((r) => r.id)).toEqual(all.items.map((r) => r.id));
    expect(all.items.length).toBeGreaterThan(1);
    expect((await leftovers(worldOf(THREE).manager)).items).toEqual([]);
  });

  it('are hidden from a counter while their hub is counted, and from nobody else', async () => {
    const w = worldOf(ONE);
    const store = await createTestPrincipal('store_manager', [ONE]);
    const tabs = (who: Principal) => asPrincipal(who, (ctx) => readReturnTabs(ctx, {}));
    const before = await leftovers(store);
    expect(before.hiddenHubs).toEqual([]);
    const count = await run<{ id: string }>(w.manager, startStockCount, {
      entityId: ONE,
      hubId: w.s.hub,
      scope: 'items',
      itemIds: [item],
    });
    const during = await leftovers(store);
    expect(during.items.map((r) => r.itemId)).not.toContain(item);
    expect(during.items.length).toBe(before.items.length - 1);
    expect(during.hiddenHubs.map((h) => h.hubId)).toEqual([w.s.hub]);
    const manager = await leftovers(w.manager);
    expect(manager.items.map((r) => r.itemId)).toContain(item);
    expect(manager.hiddenHubs).toEqual([]);
    const [seen, all] = [await tabs(store), await tabs(w.manager)];
    if (all.leftovers < TAB_COUNT_LIMIT) expect(seen.leftovers).toBeLessThan(all.leftovers);
    await run(w.manager, cancelStockCount, { countId: count.id, cancelReason: 'Checked only' });
    expect((await leftovers(store)).items).toHaveLength(before.items.length);
  });

  it('written off, leave the tab for their own', async () => {
    const w = worldOf(ONE);
    const [lot] = (await leftovers(both, { itemId: item })).items;
    await run(w.manager, scrapSurplus, {
      entityId: ONE,
      lotId: lot?.id,
      qty: '1',
      reason: 'Cracked in the yard',
    });
    expect((await leftovers(both, { itemId: item })).items).toEqual([]);
    const gone = await leftovers(both, { itemId: item, state: 'scrapped' });
    expect(gone.items.map((r) => r.qty)).toEqual(['1.000']);
  });
});

describe('nothing to show', () => {
  it('is an empty page, not an error', async () => {
    const who = await createTestPrincipal('inventory_manager', [4]);
    const hubId = worldOf(ONE).s.hub;
    for (const view of ['to_do', 'finished']) {
      expect(await list(who, { view })).toEqual({ items: [], nextCursor: null });
    }
    expect(await leftovers(who)).toEqual({ items: [], nextCursor: null, hiddenHubs: [] });
    expect(await leftovers(both, { hubId, itemId: newId() })).toMatchObject({ items: [] });
  });
});
