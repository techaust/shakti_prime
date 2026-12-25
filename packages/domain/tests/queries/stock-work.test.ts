import {
  hasGrant,
  newId,
  type Principal,
  STAFF_ROLE_KEYS,
  type StaffRoleKey,
  TAB_COUNT_LIMIT,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  asPrincipalOn,
  closeDb,
  createTestPrincipal,
  principalFor,
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type EntityGrants, intersectGrants } from '../../src/auth/resolve-principal';
import { startStockCount } from '../../src/commands/inventory/counts';
import { extendReservation } from '../../src/commands/inventory/reservations';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { getHub, listHubNames, listHubs } from '../../src/queries/inventory/hubs';
import { readInventoryHome } from '../../src/queries/inventory/home';
import { readItemOrders } from '../../src/queries/inventory/item-orders';
import { listReservations } from '../../src/queries/inventory/reservations';
import { readStockOnHand } from '../../src/queries/inventory/reports';
import { readItemValue, readStockValuation } from '../../src/queries/inventory/stock';
import {
  listRunningLow,
  listStockItems,
  readStockTabs,
} from '../../src/queries/inventory/stock-lists';
import {
  listItemVendorRates,
  listItemVendors,
  readQuoteComparison,
} from '../../src/queries/procurement/vendor-queries';
import { reservationFixture } from '../stock/reservation-fixture';
import { confirmedOrder, run, type ReturnsWorld } from '../stock/returns-fixture';
import { stockFixture } from '../stock/stock-fixture';
import {
  everyPage,
  namedItem,
  orderOf,
  reorderLevel,
  stockIn,
  vendorNamed,
} from '../stock/work-fixture';

// The Stock screen's lists and the item's page (vs-stock): what each role reads, over one company
// and over all a person holds, what an item that runs low needs, and that no plain answer carries a
// rate, a value or, to a counter, what a live count hides.

const [ONE, TWO, THREE] = [1, 2, 3];
const TAG = testTag(8).toUpperCase();

let exec: Principal;
let manager: Principal;
let store: Principal;
let both: Principal;
let w: ReturnsWorld;
let vendor: string;
let orderId: string;
let late: { id: string; poNo: string };
let draft: { id: string; poNo: string };
const item: Record<string, string> = {};

const read = <T>(who: Principal, query: (ctx: RequestContext) => Promise<T>) =>
  asPrincipal(who, query);
const itemsOf = (who: Principal, input: Record<string, unknown> = {}) =>
  read(who, (ctx) => listStockItems(ctx, { search: TAG, limit: 100, ...input }));
const lowOf = (who: Principal, input: Record<string, unknown> = {}) =>
  read(who, (ctx) => listRunningLow(ctx, { search: TAG, limit: 100, ...input }));
/** A person's rights in one company, as their sign-in reads them. */
const grantsIn = (entityId: number, role: Principal): EntityGrants => ({
  entityId,
  entityName: `Company ${String(entityId)}`,
  roleKey: role.roleKey as StaffRoleKey,
  teamId: null,
  grants: role.permissions,
});
const named = (rows: readonly { itemName: string; entityId: number }[]) =>
  rows.map((r) => `${r.itemName.replace(`${TAG} `, '')} ${String(r.entityId)}`);

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  manager = await createTestPrincipal('inventory_manager', [ONE]);
  store = await createTestPrincipal('store_manager', [ONE]);
  both = await createTestPrincipal('inventory_manager', [ONE, TWO]);
  const lc = await createTestPrincipal('tele_caller_lc', [ONE]);
  const s = await stockFixture(exec.id);
  const f = await reservationFixture(ONE, lc.id, '302077');
  vendor = await vendorNamed(exec.id, `${TAG} Pumps`);
  w = { E: ONE, s, f, quarantine: '', surplus: '', manager, lc, exec, checker: manager, vendor };
  for (const name of ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel']) {
    item[name] = await namedItem(TAG, name, name === 'golf' ? 'cable' : 'pump');
  }
  const of = (name: string) => item[name] ?? '';
  // Company one: alpha in two hubs; bravo short for an order; charlie to foxtrot below their
  // level with nothing ordered, a late order, a draft and one on its way; golf above its level;
  // hotel received and not yet put away, so none of it is free.
  await stockIn(exec, ONE, s.binA, of('alpha'), '10');
  await stockIn(exec, ONE, s.otherBin, of('alpha'), '4');
  await stockIn(exec, ONE, s.binA, of('bravo'), '3');
  ({ orderId } = await confirmedOrder(w, [{ itemId: of('bravo'), qty: '5', total: '500.00' }]));
  await stockIn(exec, ONE, s.binA, of('charlie'), '2');
  for (const name of ['charlie', 'delta', 'echo', 'foxtrot', 'golf']) {
    await reorderLevel(exec.id, ONE, s.hub, of(name), '5');
  }
  await stockIn(exec, ONE, s.binA, of('golf'), '10');
  await stockIn(exec, ONE, s.receiving, of('hotel'), '6');
  const order = { entityId: ONE, vendorId: vendor, hubId: s.hub };
  late = await orderOf(exec.id, {
    ...order,
    itemId: of('delta'),
    qty: '4',
    state: 'approved',
    expectedIn: -20,
  });
  draft = await orderOf(exec.id, { ...order, itemId: of('echo'), qty: '10', state: 'draft' });
  await orderOf(exec.id, {
    ...order,
    itemId: of('foxtrot'),
    qty: '3',
    unitFactor: '10',
    state: 'approved',
    expectedIn: 3,
  });
  // Company two holds some alpha and lacks charlie; company three's alpha is nobody's here.
  await stockIn(exec, TWO, s.binA, of('alpha'), '7');
  await reorderLevel(exec.id, TWO, s.hub, of('charlie'), '5');
  await stockIn(exec, THREE, s.binA, of('alpha'), '9');
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`delete from po_lines where created_by = ${exec.id}`;
      await tx`delete from purchase_orders where created_by = ${exec.id}`;
      await tx`delete from reorder_rules where created_by = ${exec.id}`;
    }),
  );
  await closeDb();
});

describe('All items', () => {
  it('shows an item once in each company, with its quantities and the hubs it stands in', async () => {
    const { items, nextCursor, hiddenHubs } = await itemsOf(manager);
    expect(nextCursor).toBeNull();
    expect(hiddenHubs).toEqual([]);
    expect(named(items)).toEqual(['alpha 1', 'bravo 1', 'charlie 1', 'golf 1', 'hotel 1']);
    const [alpha, bravo, charlie, golf, hotel] = items;
    expect(alpha).toMatchObject({ onHand: '14.000', held: '0.000', free: '14.000' });
    expect(alpha?.places.map((p) => [p.hubId, p.onHand])).toEqual([
      [w.s.hub, '10.000'],
      [w.s.otherHub, '4.000'],
    ]);
    expect(bravo).toMatchObject({ onHand: '3.000', held: '3.000', free: '0.000' });
    // Stock in a receiving bin is on hand and not free.
    expect(hotel).toMatchObject({ onHand: '6.000', free: '0.000' });
    expect([alpha, bravo, charlie, golf, hotel].map((r) => r?.runningLow)).toEqual([
      false,
      true,
      true,
      false,
      false,
    ]);
  });

  it('reads one company, or every company of the request, and never another', async () => {
    expect(named((await itemsOf(both)).items)).toEqual([
      'alpha 1',
      'alpha 2',
      'bravo 1',
      'charlie 1',
      'golf 1',
      'hotel 1',
    ]);
    expect(named((await itemsOf(both, { entityId: TWO })).items)).toEqual(['alpha 2']);
    await expect(itemsOf(both, { entityId: THREE })).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('is narrowed by hub, by category and by the start of a stock code', async () => {
    const other = (await itemsOf(manager, { hubId: w.s.otherHub })).items;
    expect(named(other)).toEqual(['alpha 1']);
    expect(other[0]).toMatchObject({ onHand: '4.000', free: '4.000' });
    expect(other[0]?.places).toHaveLength(1);
    expect(named((await itemsOf(manager, { category: 'cable' })).items)).toEqual(['golf 1']);
    expect(named((await itemsOf(manager, { search: `w${TAG}-br` })).items)).toEqual(['bravo 1']);
    expect((await itemsOf(manager, { search: `${TAG}%` })).items).toEqual([]);
  });

  it('pages without repeating or losing a row while stock moves', async () => {
    const rows = await everyPage(
      (cursor) => itemsOf(both, { limit: 2, cursor }),
      async (page) => {
        // Behind the reader and before them: neither changes the rows that were there.
        if (page === 1) await stockIn(exec, ONE, w.s.binB, item.alpha ?? '', '1');
      },
    );
    expect(named(rows)).toEqual(named((await itemsOf(both)).items));
  });
});

describe('Running low', () => {
  it('says what each item needs, the most pressing first', async () => {
    const { items, count } = await lowOf(manager);
    expect(count).toBe(5);
    expect(items.map((r) => [named([r])[0], r.need])).toEqual([
      ['bravo 1', 'order_waiting'],
      ['charlie 1', 'nothing_ordered'],
      ['delta 1', 'order_late'],
      ['echo 1', 'order_drafted'],
      ['foxtrot 1', 'due_in'],
    ]);
    const [bravo, charlie, delta, echo, foxtrot] = items;
    // An order waits for it, and it has no reorder level.
    expect(bravo).toMatchObject({
      free: '0.000',
      held: '3.000',
      waiting: { orders: 1, qty: '2.000' },
      lowAt: [],
    });
    expect(charlie).toMatchObject({
      free: '2.000',
      waiting: { orders: 0, qty: '0.000' },
      hasPreferredVendor: false,
      lowAt: [{ hubId: w.s.hub, free: '2.000', reorderLevel: '5.000' }],
    });
    expect(delta?.supply).toMatchObject({
      dueIn: '4.000',
      nextDueOn: null,
      nextOrder: null,
      lateOrder: { id: late.id, poNo: late.poNo },
      draftOrder: null,
    });
    // A draft brings nothing until it is approved.
    expect(echo?.supply).toEqual({
      dueIn: '0.000',
      nextDueOn: null,
      nextOrder: null,
      lateOrder: null,
      draftOrder: { id: draft.id, poNo: draft.poNo, expectedAt: null },
    });
    // Due in is in the stock unit: 3 boxes of 10.
    expect(foxtrot?.supply.dueIn).toBe('30.000');
    expect(foxtrot?.supply.nextDueOn).toBe(
      istCalendarDate(new Date(Date.now() + 3 * 24 * 3_600_000)),
    );
    expect(foxtrot?.supply.nextOrder).toMatchObject({ expectedAt: foxtrot?.supply.nextDueOn });
  });

  it('answers for one item, on its own page: its row when it runs low, else none', async () => {
    const { items } = await lowOf(manager);
    const [first] = items;
    expect((await lowOf(manager, { itemId: first?.itemId })).items).toEqual([first]);
    const all = (await itemsOf(manager)).items;
    const well = all.find((r) => !r.runningLow);
    expect(well).toBeDefined();
    expect((await lowOf(manager, { itemId: well?.itemId })).items).toEqual([]);
  });

  it('covers every company of the request, each with its own levels and orders', async () => {
    expect(named((await lowOf(both)).items)).toEqual([
      'bravo 1',
      'charlie 1',
      'charlie 2',
      'delta 1',
      'echo 1',
      'foxtrot 1',
    ]);
    expect(named((await lowOf(both, { entityId: TWO })).items)).toEqual(['charlie 2']);
    await expect(lowOf(both, { entityId: THREE })).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('at another hub lists only what an order waits for, whose stock may come from any hub', async () => {
    const { items } = await lowOf(manager, { hubId: w.s.otherHub });
    expect(named(items)).toEqual(['bravo 1']);
    expect(items[0]).toMatchObject({ free: '0.000', held: '0.000' });
  });

  it('pages without repeating or losing a row while orders are placed', async () => {
    const before = named((await lowOf(both)).items);
    const other = await namedItem(TAG, 'india');
    const rows = await everyPage(
      (cursor) => lowOf(both, { limit: 2, cursor }),
      async (page) => {
        // A new item runs low, ahead of the reader.
        if (page === 1) await reorderLevel(exec.id, TWO, w.s.hub, other, '1');
      },
    );
    expect(named(rows).filter((n) => !n.startsWith('india'))).toEqual(before);
    expect(new Set(named(rows)).size).toBe(rows.length);
    await asMigrator((m) => m`delete from reorder_rules where item_id = ${other}`);
  });

  it('counts for the tabs what the lists hold, up to 100, and only the tab asked for', async () => {
    const all = async (cursor: string | undefined) =>
      read(both, (ctx) => listRunningLow(ctx, { limit: 100, cursor }));
    const first = await all(undefined);
    const total = (await everyPage(all)).length;
    const tabs = await read(both, (ctx) => readStockTabs(ctx, { tabs: ['running_low', 'items'] }));
    expect(tabs.runningLow).toBe(Math.min(total, TAB_COUNT_LIMIT));
    expect(first.count).toBe(tabs.runningLow);
    const [held] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(distinct (entity_id, item_id))::int as n from stock_balances
         where entity_id in (${ONE}, ${TWO}) and (qty_on_hand > 0 or qty_reserved > 0)`,
    );
    expect(tabs.items).toBe(Math.min(held?.n ?? 0, TAB_COUNT_LIMIT));
    expect(await read(both, (ctx) => readStockTabs(ctx, { tabs: ['items'] }))).toEqual({
      runningLow: null,
      items: tabs.items,
    });
    const second = await all(first.nextCursor ?? undefined).catch(() => undefined);
    if (first.nextCursor !== null) expect(second?.count).toBeNull();
  });
});

describe('an item: who waits, who holds and what is due in', () => {
  it('tells the queue and the holds, with the customer where the reader may read the order', async () => {
    const input = { entityId: ONE, itemId: item.bravo };
    const answer = await read(exec, (ctx) => readItemOrders(ctx, input));
    const customer = `Reservation farm ${w.f.tag}`;
    expect(answer.waiting).toEqual({ orders: 1, qty: '2.000' });
    expect(answer.waiters).toHaveLength(1);
    expect(answer.waiters[0]).toMatchObject({
      orderId,
      customerName: customer,
      needed: '5.000',
      backordered: '2.000',
    });
    expect(answer.waiters[0]?.soNo).toMatch(/^R/);
    expect(answer.holds).toHaveLength(1);
    expect(answer.holds[0]).toMatchObject({
      orderId,
      customerName: customer,
      hubId: w.s.hub,
      binCode: 'A1',
      qty: '3.000',
      extended: false,
      endsSoon: false,
    });
    // The Inventory Manager sends every order, so they are told of it, without its prices.
    for (const row of [
      ...(await read(w.manager, (ctx) => readItemOrders(ctx, input))).waiters,
      ...(await read(w.manager, (ctx) => readItemOrders(ctx, input))).holds,
    ]) {
      expect(row).toMatchObject({ orderId, customerName: customer });
      expect(row.soNo).toMatch(/^R/);
      expect(Object.keys(row).filter((k) => /price|value|amount|rate|total/i.test(k))).toEqual([]);
    }
    // The Store Manager reads neither this order nor its customer: the row stays, without them.
    const plain = await read(store, (ctx) => readItemOrders(ctx, input));
    expect(plain.waiters[0]).toMatchObject({ soNo: null, customerName: null, needed: '5.000' });
    expect(plain.holds[0]).toMatchObject({ soNo: null, customerName: null, qty: '3.000' });
  });

  it('says when a hold is near its day and when it was held longer once', async () => {
    const input = { entityId: ONE, itemId: item.bravo };
    const [hold] = (await read(exec, (ctx) => readItemOrders(ctx, input))).holds;
    const ends = new Date(hold?.expiresAt ?? '').getTime();
    const at = async (time: number) => {
      const now = new Date(time);
      const ofItem = (await read(exec, (ctx) => readItemOrders(ctx, input, now))).holds[0]
        ?.endsSoon;
      // The order's page says it of the same hold.
      const { items } = await read(exec, (ctx) => listReservations(ctx, input, now));
      expect(items.find((r) => r.id === hold?.id)?.endsSoon).toBe(ofItem);
      return ofItem;
    };
    const day = 24 * 3_600_000;
    expect(await at(ends - 2 * day - 1000)).toBe(false);
    expect(await at(ends - 2 * day)).toBe(true);
    await run(exec, extendReservation, {
      entityId: ONE,
      reservationId: hold?.id,
      authority: 'stock',
      reason: 'The customer asked for a week',
    });
    const after = (await read(exec, (ctx) => readItemOrders(ctx, input))).holds[0];
    expect(after?.extended).toBe(true);
  });

  it('is not there for an unknown item, and refuses another company', async () => {
    await expect(
      read(manager, (ctx) => readItemOrders(ctx, { entityId: ONE, itemId: newId() })),
    ).rejects.toMatchObject({ code: 'not_found' });
    await expect(
      read(manager, (ctx) => readItemOrders(ctx, { entityId: TWO, itemId: item.alpha })),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('an item: its vendors, their rates and its value', () => {
  let cheap: string;
  let archived: string;

  beforeAll(async () => {
    cheap = await vendorNamed(exec.id, `${TAG} Cheaper pumps`, 9);
    archived = await vendorNamed(exec.id, `${TAG} Closed pumps`);
    const it = item.alpha ?? '';
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`update vendors set is_active = false where id = ${archived}`;
        for (const [v, preferred] of [
          [vendor, true],
          [cheap, false],
          [archived, false],
        ] as const) {
          await tx`insert into item_vendors (id, item_id, vendor_id, is_preferred, created_by)
            values (${newId()}, ${it}, ${v}, ${preferred}, ${exec.id})`;
        }
        const quote = (
          v: string,
          entity: number | null,
          rate: string,
          from: number,
          until: number,
        ) =>
          tx`insert into vendor_quotes (id, vendor_id, item_id, entity_id, rate, valid_from, valid_until, recorded_by)
            values (${newId()}, ${v}, ${it}, ${entity}, ${rate},
                    (now() at time zone 'Asia/Kolkata')::date + ${from}::int,
                    (now() at time zone 'Asia/Kolkata')::date + ${until}::int, ${exec.id})`;
        await quote(vendor, null, '120.0000', -5, 0);
        await quote(vendor, ONE, '110.5000', -5, 20);
        await quote(cheap, ONE, '99.5000', -5, 20);
        await quote(cheap, null, '99.5000', -5, 30);
        // Not of use to company one today: ended, not started, another company's, a closed vendor's.
        await quote(cheap, ONE, '10.0000', -9, -1);
        await quote(cheap, ONE, '11.0000', 1, 20);
        await quote(cheap, TWO, '12.0000', -5, 20);
        await quote(archived, ONE, '13.0000', -5, 20);
      }),
    );
  });

  it('tells every reader of stock who supplies it, the preferred one first, and no rate', async () => {
    const answer = await read(store, (ctx) => listItemVendors(ctx, { itemId: item.alpha }));
    expect(answer.vendors).toEqual([
      {
        vendorId: vendor,
        vendorName: `${TAG} Pumps`,
        vendorItemCode: null,
        isPreferred: true,
        leadTimeDays: 5,
      },
      {
        vendorId: cheap,
        vendorName: `${TAG} Cheaper pumps`,
        vendorItemCode: null,
        isPreferred: false,
        leadTimeDays: 9,
      },
    ]);
  });

  it('shows a rate reader every live quote, the lowest marked as the comparison marks it', async () => {
    const input = { entityId: ONE, itemId: item.alpha };
    const { rates, unit } = await read(manager, (ctx) => listItemVendorRates(ctx, input));
    expect(unit).toBe('nos');
    expect(rates.map((r) => [r.vendorName, r.entityId, r.rate, r.isLowest])).toEqual([
      [`${TAG} Cheaper pumps`, null, '99.5000', true],
      [`${TAG} Cheaper pumps`, ONE, '99.5000', true],
      [`${TAG} Pumps`, ONE, '110.5000', false],
      [`${TAG} Pumps`, null, '120.0000', false],
    ]);
    // Compare quotes shows the vendor's best live quote and marks the same rate lowest.
    let cells: { vendorId: string; rate: string; isLowest: boolean }[] | undefined;
    let cursor: string | undefined;
    do {
      const page = await read(manager, (ctx) =>
        readQuoteComparison(ctx, { entityId: ONE, category: 'pump', cursor }),
      );
      cells = page.rows.find((r) => r.itemId === item.alpha)?.cells;
      cursor = page.nextCursor ?? undefined;
    } while (cells === undefined && cursor !== undefined);
    const lowest = (list: typeof cells) => [
      ...new Set(list?.filter((c) => c.isLowest).map((c) => `${c.vendorId} ${c.rate}`)),
    ];
    expect(lowest(cells)).toEqual(lowest(rates));
    expect(lowest(cells)).toHaveLength(1);
  });

  it('refuses the rates and the value to every role without the grant', async () => {
    const input = { entityId: ONE, itemId: item.alpha };
    for (const role of STAFF_ROLE_KEYS) {
      const who = principalFor(role, [ONE], { id: exec.id });
      const holds = (key: 'procurement.rate.read' | 'finance.cost.read') =>
        hasGrant(who.permissions, key, 'entity');
      const rates = read(who, (ctx) => listItemVendorRates(ctx, input));
      if (holds('procurement.rate.read')) expect((await rates).rates).toHaveLength(4);
      else await expect(rates, role).rejects.toMatchObject({ code: 'forbidden' });
      const value = read(who, (ctx) => readItemValue(ctx, input));
      if (holds('finance.cost.read')) expect((await value).rows).not.toEqual([]);
      else await expect(value, role).rejects.toMatchObject({ code: 'forbidden' });
    }
    await expect(
      read(both, (ctx) => listItemVendorRates(ctx, { ...input, entityId: THREE })),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('values the item at each hub as the valuation does for its category', async () => {
    const own = await namedItem(TAG, 'valued', 'structure');
    const accounts = await createTestPrincipal('accounts', [THREE]);
    const at = async () =>
      read(accounts, (ctx) =>
        readStockValuation(ctx, { entityId: THREE, asOf: istCalendarDate(new Date()) }),
      );
    await stockIn(exec, THREE, w.s.binA, own, '3', '12.50');
    await stockIn(exec, THREE, w.s.binB, own, '1', '20.00');
    await stockIn(exec, THREE, w.s.otherBin, own, '2', '9.99');
    const value = await read(accounts, (ctx) =>
      readItemValue(ctx, { entityId: THREE, itemId: own }),
    );
    expect(value.rows.map((r) => [r.hubId, r.qty, r.avgCost, r.value])).toEqual([
      [w.s.hub, '4.000', '14.3750', '57.50'],
      [w.s.otherHub, '2.000', '9.9900', '19.98'],
    ]);
    expect(value.total).toBe('77.48');
    const structures = (await at()).rows.filter(
      (r) => r.category === 'structure' && [w.s.hub, w.s.otherHub].includes(r.hubId),
    );
    expect(structures.map((r) => [r.hubId, r.value])).toEqual([
      [w.s.hub, '57.50'],
      [w.s.otherHub, '19.98'],
    ]);
  });
});

describe('who reads the lists', () => {
  it('a role that reads the company’s stock, and nobody else', async () => {
    const reads: ((ctx: RequestContext) => Promise<unknown>)[] = [
      (ctx: RequestContext) => listStockItems(ctx, { search: TAG }),
      (ctx: RequestContext) => listRunningLow(ctx, { search: TAG }),
      (ctx: RequestContext) => readStockTabs(ctx, { tabs: ['running_low'] }),
      (ctx: RequestContext) => readItemOrders(ctx, { entityId: ONE, itemId: item.bravo }),
    ];
    const readers: string[] = [];
    for (const role of STAFF_ROLE_KEYS) {
      const who = principalFor(role, [ONE], { id: exec.id });
      for (const query of reads) {
        if (hasGrant(who.permissions, 'inventory.stock.read', 'entity')) {
          await read(who, query);
          readers.push(role);
        } else {
          await expect(read(who, query), role).rejects.toMatchObject({ code: 'forbidden' });
        }
      }
    }
    expect([...new Set(readers)].sort()).toEqual([
      'accounts',
      'executive',
      'general_manager',
      'inventory_manager',
      'project_manager',
      'store_manager',
    ]);
  });

  it('in All companies, only a person whose roles read stock in every one of them', async () => {
    const as = (one: Principal, two: Principal) =>
      principalFor('inventory_manager', [ONE, TWO], {
        id: exec.id,
        permissions: intersectGrants([grantsIn(ONE, one), grantsIn(TWO, two)]),
      });
    const stock = principalFor('inventory_manager', [ONE]);
    const accounts = principalFor('accounts', [TWO]);
    const caller = principalFor('tele_caller_cc', [TWO]);
    expect(named((await itemsOf(as(stock, accounts))).items)).toContain('alpha 2');
    // Accounts read the cost; the Inventory Manager does not, so nobody does over both.
    await expect(
      read(as(stock, accounts), (ctx) => readItemValue(ctx, { entityId: TWO, itemId: item.alpha })),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(itemsOf(as(stock, caller))).rejects.toMatchObject({ code: 'forbidden' });
    await expect(lowOf(as(stock, caller))).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('answers the reader pool as it answers app_user', async () => {
    const queries: Record<string, (ctx: RequestContext) => Promise<unknown>> = {
      items: (ctx: RequestContext) => listStockItems(ctx, { search: TAG }),
      low: (ctx: RequestContext) => listRunningLow(ctx, { search: TAG }),
      orders: (ctx: RequestContext) => readItemOrders(ctx, { entityId: ONE, itemId: item.bravo }),
      rates: (ctx: RequestContext) =>
        listItemVendorRates(ctx, { entityId: ONE, itemId: item.alpha }),
    };
    for (const [name, query] of Object.entries(queries)) {
      const own = await asPrincipalOn(manager, 'app_user', query);
      expect(await asPrincipalOn(manager, 'app_reader', query), name).toEqual(own);
    }
  });
});

describe('while a hub is counted', () => {
  it('hides its stock from the counter, says so, and calls nothing low for it', async () => {
    const before = await lowOf(manager);
    await run(manager, startStockCount, { entityId: ONE, hubId: w.s.hub, scope: 'hub' });
    const hidden = [{ entityId: ONE, hubId: w.s.hub, hubName: `Hub ${w.s.tag}` }];

    const items = await itemsOf(store);
    expect(items.hiddenHubs).toContainEqual(hidden[0]);
    // Only what the other hub holds is there, and no figure of the counted one.
    expect(named(items.items)).toEqual(['alpha 1']);
    expect(items.items[0]).toMatchObject({ onHand: '4.000' });
    expect(items.items[0]?.places.map((p) => p.hubId)).toEqual([w.s.otherHub]);

    const low = await lowOf(store);
    expect(low.hiddenHubs).toContainEqual(hidden[0]);
    // The levels of the counted hub are left out: its stock cannot be compared with them.
    expect(named(low.items)).toEqual(['bravo 1']);
    expect(low.items[0]).toMatchObject({ need: 'order_waiting', hiddenByCount: true });
    const orders = await read(store, (ctx) =>
      readItemOrders(ctx, { entityId: ONE, itemId: item.bravo }),
    );
    expect(orders.holds).toEqual([]);

    // The stock report and the overview's figure leave the counted hub's levels out as well, and
    // both say that a count hides stock; for the Inventory Manager they stand.
    const report = async (who: Principal) =>
      read(who, (ctx) =>
        readStockOnHand(ctx, { entityId: ONE, hubId: w.s.hub, belowReorder: true, limit: 100 }),
      );
    const figure = async (who: Principal) =>
      read(who, (ctx) => readInventoryHome(ctx, { entityId: ONE, figures: ['belowReorder'] }));
    expect(await report(store)).toMatchObject({ rows: [], hiddenByCount: true });
    const seen = await report(manager);
    expect(seen.rows.length).toBeGreaterThan(0);
    expect(seen.hiddenByCount).toBe(false);
    expect((await figure(manager)).figures.belowReorder).toBeGreaterThan(
      (await figure(store)).figures.belowReorder ?? 0,
    );
    expect((await figure(store)).hiddenByCount).toBe(true);

    // Nobody else is told, and nobody else's list changes.
    const own = await lowOf(manager);
    expect(own).toEqual(before);
    expect((await itemsOf(manager)).hiddenHubs).toEqual([]);
  });
});

describe('hubs by name, and one hub with its bins', () => {
  it('lists the hubs in use with no bin', async () => {
    const { hubs } = await read(store, (ctx) => listHubNames(ctx));
    expect(hubs.find((h) => h.id === w.s.hub)).toEqual({
      id: w.s.hub,
      code: `H${w.s.tag}`,
      name: `Hub ${w.s.tag}`,
      kind: 'godown',
    });
    const all = (await read(store, (ctx) => listHubs(ctx, {}))).hubs;
    expect(hubs.map((h) => h.id)).toEqual(all.map((h) => h.id));
    const caller = principalFor('tele_caller_cc', [ONE], { id: exec.id });
    await expect(read(caller, (ctx) => listHubNames(ctx))).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(read(caller, (ctx) => getHub(ctx, { hubId: w.s.hub }))).rejects.toMatchObject({
      code: 'forbidden',
    });
  });

  it('pages one hub’s bins by code, the archived ones only when asked', async () => {
    const all = (await read(store, (ctx) => listHubs(ctx, {}))).hubs.find((h) => h.id === w.s.hub);
    const pageOf = (cursor: string | undefined, includeArchived = false) =>
      read(store, async (ctx) => {
        const page = await getHub(ctx, { hubId: w.s.hub, limit: 2, cursor, includeArchived });
        expect(page.hub).toMatchObject({ id: w.s.hub, name: `Hub ${w.s.tag}` });
        return { items: page.bins, nextCursor: page.nextCursor };
      });
    expect(await everyPage((cursor) => pageOf(cursor))).toEqual(all?.bins);
    const withArchived = await everyPage((cursor) => pageOf(cursor, true));
    expect(withArchived.map((b) => b.code)).toEqual(['A1', 'B1', 'DISPATCH', 'RECEIVING', 'Z9']);
    await expect(read(store, (ctx) => getHub(ctx, { hubId: newId() }))).rejects.toMatchObject({
      details: { reason: 'hub_missing' },
    });
  });
});

describe('what the overview counts', () => {
  it('is the list each figure opens: running low, not moved, in quarantine', async () => {
    // The ledger is append-only, so the days pass here instead of the movements.
    const later = new Date(Date.now() + 366 * 86_400_000);
    const quarantine = newId();
    await asMigrator(
      (m) => m`insert into bins (id, warehouse_id, code, kind, created_by)
        values (${quarantine}, ${w.s.otherHub}, ${`Q${TAG}`}, 'quarantine', ${exec.id})`,
    );
    const broken = await namedItem(TAG, 'tango');
    await stockIn(exec, ONE, quarantine, broken, '2');
    const items = async (only: string, by: Date, search?: string) =>
      everyPage((cursor) =>
        read(manager, (ctx) =>
          listStockItems(ctx, { entityId: ONE, limit: 100, only, cursor, search }, by),
        ),
      );
    expect(named(await items('no_movement', new Date(), TAG))).toEqual([]);
    expect(named(await items('no_movement', later, TAG))).toContain('tango 1');
    expect(named(await items('in_quarantine', later, TAG))).toEqual(['tango 1']);

    const low = await everyPage((cursor) =>
      read(manager, (ctx) => listRunningLow(ctx, { entityId: ONE, limit: 100, cursor }, later)),
    );
    const { figures } = await read(manager, (ctx) =>
      readInventoryHome(
        ctx,
        { entityId: ONE, figures: ['belowReorder', 'noMovement', 'inQuarantine'] },
        later,
      ),
    );
    expect(figures).toEqual({
      belowReorder: low.length,
      noMovement: (await items('no_movement', later)).length,
      inQuarantine: (await items('in_quarantine', later)).length,
    });
  });
});
