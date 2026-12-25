import {
  AGENT_PRINCIPAL_IDS,
  type DispatchRowDto,
  type DispatchWorkRowDto,
  hasGrant,
  newId,
  type Principal,
  STAFF_ROLE_KEYS,
  TAB_COUNT_LIMIT,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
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
import { createCustomerLoan } from '../../src/commands/crm/loans-create';
import { rejectCustomerLoan } from '../../src/commands/crm/loans-reject';
import {
  createDispatch,
  departDispatch,
  pickDispatch,
  readyDispatch,
  recordEwayBill,
} from '../../src/commands/inventory/dispatch';
import { cancelStockCount, startStockCount } from '../../src/commands/inventory/counts';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { readInventoryHome } from '../../src/queries/inventory/home';
import { listLapsingDispatches } from '../../src/queries/inventory/dispatch';
import { readDispatchHolds } from '../../src/queries/inventory/dispatch-holds';
import {
  findDispatches,
  listDispatchWork,
  readDispatchTabs,
  readPickBins,
} from '../../src/queries/inventory/dispatch-work';
import { reservationFixture } from '../stock/reservation-fixture';
import {
  completeDispatch,
  confirmedOrder,
  dispatchLinesOf,
  draftDispatch,
  freshItem,
  gain,
  type ReturnsWorld,
  run,
} from '../stock/returns-fixture';
import { stockFixture } from '../stock/stock-fixture';
import { everyPage } from '../stock/work-fixture';

// The Dispatch screen's list, tabs, search and picking bins (vs-stock): each row's holds are what
// readDispatchHolds() tells the same reader, a page never repeats or loses a row, and nobody learns
// of a loan or a payment they may not read of.

const [ONE, TWO, THREE] = [1, 2, 3];
const HOUR = 3_600_000;
/** What tells of money, an amount of this file by itself: an id may hold its digits by chance. */
const MONEY = /value|amount|cost|lender|\b(?:60000|75000)\b/i;

let exec: Principal;
let lenderId: string;
const worlds = new Map<number, ReturnsWorld>();
const worldOf = (e: number): ReturnsWorld => {
  const w = worlds.get(e);
  if (w === undefined) throw new Error(`no world in ${String(e)}`);
  return w;
};

/** One hub's dispatches, so a list filtered by it answers this file's rows alone. */
const list = (who: Principal, input: Record<string, unknown>, now?: Date) =>
  asPrincipal(who, (ctx) =>
    listDispatchWork(ctx, { limit: 100, hubId: worldOf(ONE).s.hub, ...input }, now),
  );
const idsOf = (rows: readonly { id: string }[]) => rows.map((r) => r.id);

async function orderDispatch(e: number, total: string, qty = '1'): Promise<[string, string]> {
  const w = worldOf(e);
  const item = await freshItem(w);
  await gain(w, w.s.binA, item, qty, '10.00');
  const { orderId } = await confirmedOrder(w, [{ itemId: item, qty, total }]);
  return [await draftDispatch(w, orderId), orderId];
}

async function readied(e: number, total: string): Promise<[string, string]> {
  const w = worldOf(e);
  const [dispatchId, orderId] = await orderDispatch(e, total);
  const [line] = await dispatchLinesOf(dispatchId);
  await run(w.manager, pickDispatch, { entityId: e, dispatchId, lineId: line?.id, qty: '1.000' });
  await run(w.manager, readyDispatch, { entityId: e, dispatchId });
  return [dispatchId, orderId];
}

const bill = (e: number, dispatchId: string, hours: number, part: Record<string, unknown> = {}) =>
  run(exec, recordEwayBill, {
    entityId: e,
    dispatchId,
    ewbNo: String(100_000_000_000 + Math.floor(Math.random() * 899_999_999_999)),
    validFrom: new Date(Date.now() - HOUR).toISOString(),
    validUntil: new Date(Date.now() + hours * HOUR).toISOString(),
    vehicleNo: 'RJ14AB1234',
    linkedRefType: 'challan',
    linkedRef: 'DC-WORK/0001',
    ...part,
  });

async function sentOff(e: number, total: string, billHours?: number): Promise<string> {
  const [dispatchId] = await readied(e, total);
  if (billHours !== undefined) await bill(e, dispatchId, billHours);
  await run(worldOf(e).manager, departDispatch, {
    entityId: e,
    dispatchId,
    vehicleNo: 'RJ14AB1234',
  });
  return dispatchId;
}

const balanceDue = (e: number, orderId: string) =>
  asMigrator(
    (m) => m`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                                             paid_amount, due_rule, state, created_by)
      values (${newId()}, ${e}, ${orderId}, 2, 'balance', 'Balance', 1.00, 0, 'before_dispatch',
              'pending', ${exec.id})`,
  );

const ids: Record<string, string> = {};
const orders: Record<string, string> = {};

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  const s = await stockFixture(exec.id);
  for (const e of [ONE, TWO, THREE]) {
    const manager = await createTestPrincipal('inventory_manager', [e]);
    const lc = await createTestPrincipal('tele_caller_lc', [e]);
    const f = await reservationFixture(e, lc.id, `30205${String(e)}`);
    worlds.set(e, {
      E: e,
      s,
      f,
      quarantine: '',
      surplus: '',
      manager,
      lc,
      exec,
      checker: manager,
      vendor: '',
    });
  }
  lenderId = newId();
  await asMigrator(
    (m) => m`insert into lenders (id, entity_id, name, created_by)
      values (${lenderId}, ${ONE}, ${`Work suite bank ${worldOf(ONE).f.tag}`}, ${exec.id})`,
  );
  const make = async (name: string, made: Promise<[string, string]>) => {
    [ids[name], orders[name]] = await made;
  };
  // Company one, the oldest first: every hold there is, alone and together, and none.
  await make('toPick', orderDispatch(ONE, '1000.00'));
  await make('all', readied(ONE, '75000.00'));
  await balanceDue(ONE, orders.all ?? '');
  await run(exec, createCustomerLoan, {
    entityId: ONE,
    orderId: orders.all,
    lenderId,
    amount: '60000.00',
  });
  await make('noBill', readied(ONE, '80000.00'));
  await make('noVehicle', readied(ONE, '81000.00'));
  await bill(ONE, ids.noVehicle ?? '', 24, { vehicleNo: undefined });
  await make('future', readied(ONE, '82000.00'));
  await bill(ONE, ids.future ?? '', 48, {
    validFrom: new Date(Date.now() + 24 * HOUR).toISOString(),
  });
  await make('payment', readied(ONE, '1000.00'));
  await balanceDue(ONE, orders.payment ?? '');
  await make('free', readied(ONE, '1000.00'));
  // A transfer out of the hub: no order, so no loan and no payment. It arrives in the other hub's
  // receiving bin.
  await asMigrator(
    (m) => m`insert into bins (id, warehouse_id, code, kind, created_by)
      values (${newId()}, ${s.otherHub}, 'RECEIVING', 'receiving', ${exec.id})`,
  );
  const moved = await freshItem(worldOf(ONE));
  await gain(worldOf(ONE), s.binA, moved, '4', '10.00');
  await gain(worldOf(ONE), s.binB, moved, '9', '10.00');
  const transfer = await run<{ dispatchId: string }>(worldOf(ONE).manager, createDispatch, {
    entityId: ONE,
    kind: 'transfer',
    hubId: s.hub,
    toHubId: s.otherHub,
    lines: [{ itemId: moved, qty: '5.000' }],
  });
  ids.transfer = transfer.dispatchId;
  await make('two', readied(TWO, '1000.00'));
  await make('three', readied(THREE, '1000.00'));
  // On the road: without a bill, with one that holds, and with two that lapse.
  ids.roadPlain = await sentOff(ONE, '1000.00');
  ids.roadHolds = await sentOff(ONE, '75000.00', 48);
  ids.roadSoon = await sentOff(ONE, '75000.00', 5);
  ids.roadSooner = await sentOff(TWO, '75000.00', 1);
  for (const name of ['first', 'second', 'third']) {
    const [dispatchId] = await orderDispatch(name === 'second' ? TWO : ONE, '1000.00');
    await completeDispatch(worldOf(name === 'second' ? TWO : ONE), dispatchId);
    ids[name] = dispatchId;
  }
  // Delivered long ago, which today's list cannot reach.
  await asMigrator(
    (m) => m`update dispatches set departed_at = '2026-03-04T06:00:00Z',
               delivered_at = '2026-03-04T18:35:00Z', created_at = '2026-03-03T06:00:00Z'
              where id = ${ids.first ?? ''}`,
  );
}, 120_000);

afterAll(closeDb);

const names = (rows: readonly { id: string }[]) =>
  rows.map((r) => Object.keys(ids).find((name) => ids[name] === r.id) ?? r.id);

const both = () => createTestPrincipal('inventory_manager', [ONE, TWO]);

describe('To do', () => {
  it('holds what is to be picked and what is ready, whoever waits longest first', async () => {
    const { items } = await list(await both(), { view: 'to_do' });
    expect(names(items)).toEqual([
      'toPick',
      'all',
      'noBill',
      'noVehicle',
      'future',
      'payment',
      'free',
      'transfer',
      'two',
    ]);
    expect(items[0]).toMatchObject({ state: 'draft', lines: 1, linesPicked: 0, holds: [] });
    expect(items[1]).toMatchObject({
      state: 'ready',
      lines: 1,
      linesPicked: 1,
      customerName: `Reservation farm ${worldOf(ONE).f.tag}`,
      ewayLapsing: false,
    });
  });

  it('takes the bills that run out alone, as the overview counts them', async () => {
    const who = await both();
    const { items } = await list(who, { view: 'on_the_road', billEnds: true });
    expect(names(items)).toEqual(['roadSooner', 'roadSoon']);
    const counted = async (entityId: number) =>
      (
        await asPrincipal(who, (ctx) =>
          readInventoryHome(ctx, { entityId, figures: ['ewayLapsing'] }),
        )
      ).figures.ewayLapsing;
    for (const entityId of [ONE, TWO]) {
      const listed = await asPrincipal(who, (ctx) =>
        listDispatchWork(ctx, { entityId, view: 'on_the_road', billEnds: true, limit: 100 }),
      );
      expect(listed.items).toHaveLength((await counted(entityId)) ?? -1);
    }
    await expect(list(who, { view: 'to_do', billEnds: true })).rejects.toMatchObject({
      code: 'validation_failed',
    });
  });

  it('takes to pick or ready alone, as Home’s lines open them', async () => {
    const manager = worldOf(ONE).manager;
    const pick = await list(manager, { view: 'to_do', kind: 'to_pick' });
    expect(names(pick.items)).toEqual(['toPick', 'transfer']);
    const ready = await list(manager, { view: 'to_do', kind: 'ready' });
    expect(new Set(ready.items.map((r) => r.state))).toEqual(new Set(['ready']));
    expect(ready.items).toHaveLength(6);
    await expect(list(manager, { view: 'delivered', kind: 'ready' })).rejects.toMatchObject({
      code: 'validation_failed',
    });
  });

  it('says of each ready dispatch what its sheet says, for every role that opens it', async () => {
    const seen = new Set<string>();
    for (const role of STAFF_ROLE_KEYS) {
      const who = principalFor(role, [ONE], { id: exec.id });
      const opens =
        hasGrant(who.permissions, 'inventory.stock.read', 'entity') ||
        hasGrant(who.permissions, 'inventory.dispatch.write', 'entity');
      if (!opens) {
        await expect(list(who, { view: 'to_do' }), role).rejects.toMatchObject({
          code: 'forbidden',
        });
        continue;
      }
      const now = new Date();
      const { items } = await list(who, { view: 'to_do' }, now);
      expect(items).toHaveLength(8);
      const holds = async (row: DispatchRowDto) =>
        (
          await asPrincipal(who, (ctx) =>
            readDispatchHolds(ctx, { entityId: ONE, dispatchId: row.id }, now),
          )
        ).holds;
      for (const row of items) {
        expect(row.holds, `${role} ${names([row])[0] ?? ''}`).toEqual(await holds(row));
        row.holds.forEach((h) => seen.add(h));
      }
      // The payment and the loan are told to who may read of them, and to nobody else.
      const all = items.find((r) => r.id === ids.all)?.holds ?? [];
      const sends = hasGrant(who.permissions, 'inventory.dispatch.write', 'entity');
      expect(all.includes('payment_milestone_open'), role).toBe(
        sends || hasGrant(who.permissions, 'finance.read', 'entity'),
      );
      // The Store Manager is told that Accounts sees to something, and never what it is.
      if (role === 'store_manager') {
        expect(items.map((r) => [names([r])[0], r.holds])).toEqual([
          ['toPick', []],
          ['all', ['eway_bill_required', 'accounts_to_clear']],
          ['noBill', ['eway_bill_required']],
          ['noVehicle', ['vehicle_required']],
          ['future', ['eway_bill_not_yet_valid']],
          ['payment', ['accounts_to_clear']],
          ['free', []],
          ['transfer', []],
        ]);
      }
      if (role === 'inventory_manager') {
        expect(items.map((r) => [names([r])[0], r.holds])).toEqual([
          ['toPick', []],
          ['all', ['eway_bill_required', 'payment_milestone_open', 'loan_gate_pending']],
          ['noBill', ['eway_bill_required']],
          ['noVehicle', ['vehicle_required']],
          ['future', ['eway_bill_not_yet_valid']],
          ['payment', ['payment_milestone_open']],
          ['free', []],
          ['transfer', []],
        ]);
      }
    }
    expect([...seen].sort()).toEqual([
      'accounts_to_clear',
      'eway_bill_not_yet_valid',
      'eway_bill_required',
      'loan_gate_pending',
      'payment_milestone_open',
      'vehicle_required',
    ]);
  });

  it('reads one company or all of the request’s, and no other', async () => {
    const who = await both();
    expect(names((await list(who, { view: 'to_do', entityId: TWO })).items)).toEqual(['two']);
    await expect(list(who, { view: 'to_do', entityId: THREE })).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(names((await list(worldOf(THREE).manager, { view: 'to_do' })).items)).toEqual(['three']);
  });

  it('pages without repeating or losing a row while one leaves the list', async () => {
    const who = await both();
    const before = names((await list(who, { view: 'to_do' })).items);
    const [dispatchId] = await readied(ONE, '500.00');
    const rows = await everyPage(
      (cursor) => list(who, { view: 'to_do', limit: 2, cursor }),
      async (page) => {
        if (page !== 2) return;
        await run(worldOf(ONE).manager, departDispatch, { entityId: ONE, dispatchId });
      },
    );
    expect(names(rows)).toEqual(before);
    await asMigrator(
      (m) =>
        m`update dispatches set from_warehouse_id = ${worldOf(ONE).s.otherHub} where id = ${dispatchId}`,
    );
  });
});

describe('On the road', () => {
  it('puts first a bill that lapses, the soonest leading, then the longest on the road', async () => {
    const who = await both();
    const { items } = await list(who, { view: 'on_the_road' });
    expect(names(items)).toEqual(['roadSooner', 'roadSoon', 'roadPlain', 'roadHolds']);
    expect(items.map((r) => r.ewayLapsing)).toEqual([true, true, false, false]);
    // The same dispatches the lapsing list finds today.
    const lapsing = await asPrincipal(worldOf(ONE).manager, (ctx) =>
      listLapsingDispatches(ctx, { entityId: ONE }),
    );
    expect(idsOf(lapsing).includes(ids.roadSoon ?? '')).toBe(true);
    expect(idsOf(lapsing).includes(ids.roadHolds ?? '')).toBe(false);
  });

  it('keeps every row on one page while a bill comes near its end or is renewed', async () => {
    const who = await both();
    const start = Date.now();
    // Read 45 hours later, the third dispatch's bill lapses as well; and the first one's bill is
    // renewed between the pages. The later pages stay in the first one's order.
    let hours = 0;
    const rows = await everyPage(
      (cursor) =>
        list(who, { view: 'on_the_road', limit: 1, cursor }, new Date(start + hours * HOUR)),
      async (page) => {
        hours = 45;
        if (page === 1) await bill(ONE, ids.roadSoon ?? '', 72);
      },
    );
    expect(names(rows)).toEqual(['roadSooner', 'roadSoon', 'roadPlain', 'roadHolds']);
    // A new first page shows both changes.
    const later = await list(who, { view: 'on_the_road' }, new Date(start + 45 * HOUR));
    expect(names(later.items)).toEqual(['roadSooner', 'roadHolds', 'roadPlain', 'roadSoon']);
  });
});

describe('Delivered', () => {
  it('reaches any day, the newest first, over every company of the request', async () => {
    const who = await both();
    expect(names((await list(who, { view: 'delivered' })).items)).toEqual([
      'third',
      'second',
      'first',
    ]);
    const rows = await everyPage((cursor) => list(who, { view: 'delivered', limit: 1, cursor }));
    expect(names(rows)).toEqual(['third', 'second', 'first']);
    expect(names((await list(who, { view: 'delivered', entityId: TWO })).items)).toEqual([
      'second',
    ]);
  });

  it('is narrowed to days as India has them', async () => {
    const who = await both();
    const on = async (from?: string, to?: string) =>
      names((await list(who, { view: 'delivered', from, to })).items);
    // 18:35 in UTC is five past midnight of the next day in India.
    expect(await on('2026-03-05', '2026-03-05')).toEqual(['first']);
    expect(await on('2026-03-04', '2026-03-04')).toEqual([]);
    expect(await on(undefined, '2026-03-31')).toEqual(['first']);
    expect(await on(istCalendarDate(new Date()))).toEqual(['third', 'second']);
    await expect(on('2026-03-06', '2026-03-05')).rejects.toMatchObject({
      code: 'validation_failed',
    });
  });
});

describe('the tabs', () => {
  it('count each tab, up to 100, for the companies of the request', async () => {
    const who = await both();
    const tabs = await asPrincipal(who, (ctx) => readDispatchTabs(ctx, {}));
    const [row] = await asMigrator(
      (m) => m<{ todo: number; road: number; done: number }[]>`
        select count(*) filter (where state in ('draft', 'ready'))::int as todo,
               count(*) filter (where state = 'in_transit')::int as road,
               count(*) filter (where state = 'delivered')::int as done
          from dispatches where entity_id in (${ONE}, ${TWO})`,
    );
    const cap = (n = 0) => Math.min(n, TAB_COUNT_LIMIT);
    expect(tabs).toEqual({
      toDo: cap(row?.todo),
      onTheRoad: cap(row?.road),
      delivered: cap(row?.done),
    });
    await expect(
      asPrincipal(who, (ctx) => readDispatchTabs(ctx, { entityId: THREE })),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('the search', () => {
  const find = (who: Principal, q: string, part: Record<string, unknown> = {}) =>
    asPrincipal(who, (ctx) => findDispatches(ctx, { q, limit: 50, ...part }));
  const facts = async (name: string) => {
    const [row] = await asMigrator(
      (m) => m<{ no: number; challan: string | null; so: string }[]>`
        select d.dispatch_no as no, c.challan_no as challan, so.so_no as so
          from dispatches d left join delivery_challans c on c.dispatch_id = d.id
          left join sales_orders so on so.id = d.sales_order_id
         where d.id = ${ids[name] ?? ''}`,
    );
    if (row === undefined) throw new Error(`no dispatch ${name}`);
    return row;
  };

  it('finds a dispatch of any age by its number, its challan, its order or its customer', async () => {
    const who = worldOf(ONE).manager;
    const old = await facts('first');
    const customer = `Reservation farm ${worldOf(ONE).f.tag}`;
    expect(names((await find(who, String(old.no))).items)[0]).toBe('first');
    expect(names((await find(who, `Dispatch ${String(old.no)}`)).items)[0]).toBe('first');
    expect(names((await find(who, old.challan ?? '')).items)[0]).toBe('first');
    expect(names((await find(who, old.so)).items)[0]).toBe('first');
    const byName = (await find(who, customer)).items;
    expect(names(byName)).toEqual(expect.arrayContaining(['first', 'toPick', 'all', 'roadPlain']));
    expect(new Set(byName.map((r) => r.customerName))).toEqual(new Set([customer]));
    // Close in spelling: one letter of the tag is missing.
    const tag = worldOf(ONE).f.tag;
    const misspelt = `Reservation farm ${tag.slice(0, 3)}${tag.slice(4)}`;
    expect(names((await find(who, misspelt)).items)).toContain('first');
  });

  it('answers a row as the list does, its holds with it', async () => {
    const who = worldOf(ONE).manager;
    const listed = (await list(who, { view: 'to_do' })).items.find((r) => r.id === ids.all);
    const { so } = await facts('all');
    const found = (await find(who, so)).items.find((r) => r.id === ids.all);
    expect(found).toEqual(listed);
    expect(found?.holds).toContain('loan_gate_pending');
  });

  it('is narrowed to states, as a return looks among delivered ones, and to a company', async () => {
    const who = await both();
    const customer = `Reservation farm ${worldOf(ONE).f.tag}`;
    // The other company's customer has nearly the same name, so its delivery follows as a near match.
    const delivered = (await find(who, customer, { states: ['delivered'] })).items;
    expect(names(delivered.slice(0, 2)).sort()).toEqual(['first', 'third']);
    expect(names(delivered.slice(2))).toEqual(['second']);
    const own = (await find(who, customer, { states: ['delivered'], entityId: ONE })).items;
    expect(names(own).sort()).toEqual(['first', 'third']);
    const other = `Reservation farm ${worldOf(TWO).f.tag}`;
    expect(names((await find(who, other, { entityId: TWO })).items).sort()).toEqual([
      'roadSooner',
      'second',
      'two',
    ]);
    const { so } = await facts('two');
    expect((await find(who, so, { entityId: ONE })).items).toEqual([]);
    expect((await find(worldOf(ONE).manager, so)).items).toEqual([]);
    await expect(find(who, so, { entityId: THREE })).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('says when more match than it shows', async () => {
    const customer = `Reservation farm ${worldOf(ONE).f.tag}`;
    const few = await find(worldOf(ONE).manager, customer, { limit: 2 });
    expect(few.items).toHaveLength(2);
    expect(few.more).toBe(true);
    expect((await find(worldOf(ONE).manager, 'zzqx-nobody-9')).more).toBe(false);
  });
});

describe('the bins to pick from', () => {
  const bins = (who: Principal, dispatchId: string | undefined, entityId = ONE) =>
    asPrincipal(who, (ctx) => readPickBins(ctx, { entityId, dispatchId }));

  it('are those the order’s holds are in, and a transfer’s with free stock', async () => {
    const { manager, s } = worldOf(ONE);
    const [line] = await dispatchLinesOf(ids.toPick ?? '');
    expect((await bins(manager, ids.toPick)).lines).toEqual([
      { lineId: line?.id, bins: [{ binId: s.binA, code: 'A1', qty: '1.000' }], counted: false },
    ]);
    expect((await bins(manager, ids.transfer)).lines[0]?.bins).toEqual([
      { binId: s.binB, code: 'B1', qty: '9.000' },
      { binId: s.binA, code: 'A1', qty: '4.000' },
    ]);
    // Picked whole: nothing is left to walk to.
    expect((await bins(manager, ids.free)).lines[0]?.bins).toEqual([]);
  });

  it('are not there for another company or an unknown dispatch, nor for a caller', async () => {
    const { manager } = worldOf(TWO);
    await expect(bins(manager, ids.toPick, TWO)).rejects.toMatchObject({
      details: { reason: 'dispatch_missing' },
    });
    await expect(bins(manager, ids.toPick)).rejects.toMatchObject({ code: 'forbidden' });
    const caller = principalFor('tele_caller_lc', [ONE], { id: worldOf(ONE).lc.id });
    await expect(bins(caller, ids.toPick)).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('the holds that take a loan turned down, panels not checked or a day gone by', () => {
  it('are on the list as on the sheet, each for who may know of it', async () => {
    const [refused, refusedOrder] = await readied(ONE, '1000.00');
    const loan = await run<{ id: string }>(exec, createCustomerLoan, {
      entityId: ONE,
      orderId: refusedOrder,
      lenderId,
      amount: '900.00',
    });
    await run(exec, rejectCustomerLoan, {
      entityId: ONE,
      loanId: loan.id,
      reason: 'Income papers short',
      seen: { state: 'applied' },
    });
    // Panels of a subsidised job with no serial number, which nobody can have checked.
    const [panels, panelsOrder] = await readied(ONE, '1000.00');
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`update items set category = 'solar_module' where id in
                   (select item_id from dispatch_lines where dispatch_id = ${panels})`;
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                                       scheme, flow, owner_id, created_by)
          values (${newId()}, ${ONE}, ${`W/${worldOf(ONE).f.tag}`}, '2098-99', ${panelsOrder},
                  ${worldOf(ONE).f.account}, 'residential_rooftop', 'pm_surya_ghar', 'surya_ghar',
                  ${exec.id}, ${exec.id})`;
      }),
    );
    const [lapsed] = await readied(ONE, '75000.00');
    await bill(ONE, lapsed, 24);
    const tomorrow = new Date(Date.now() + 25 * HOUR);

    const expected: Record<string, Record<string, string[]>> = {
      inventory_manager: {
        [refused]: ['loan_rejected'],
        [panels]: ['dcr_serials_unvalidated'],
        [lapsed]: ['eway_bill_expired'],
      },
      // He reads no loan, and is told who sees to it; the bill and the panels are the store's own
      // work.
      store_manager: {
        [refused]: ['accounts_to_clear'],
        [panels]: ['dcr_serials_unvalidated'],
        [lapsed]: ['eway_bill_expired'],
      },
    };
    for (const role of ['inventory_manager', 'store_manager'] as const) {
      const who = principalFor(role, [ONE], { id: exec.id });
      const { items } = await list(who, { view: 'to_do', kind: 'ready' }, tomorrow);
      for (const [dispatchId, holds] of Object.entries(expected[role] ?? {})) {
        const sheet = await asPrincipal(who, (ctx) =>
          readDispatchHolds(ctx, { entityId: ONE, dispatchId }, tomorrow),
        );
        expect(items.find((r) => r.id === dispatchId)?.holds, role).toEqual(holds);
        expect(sheet.holds, role).toEqual(holds);
      }
    }
  });
});

describe('while its hub is counted', () => {
  it('says of a line that its bins are being counted, to whom the count is blind', async () => {
    const { manager, s } = worldOf(ONE);
    const store = await createTestPrincipal('store_manager', [ONE]);
    const linesFor = async (who: Principal, dispatchId: string | undefined) =>
      (await asPrincipal(who, (ctx) => readPickBins(ctx, { entityId: ONE, dispatchId }))).lines;
    const count = await run<{ id: string }>(manager, startStockCount, {
      entityId: ONE,
      hubId: s.hub,
      scope: 'hub',
    });
    for (const dispatchId of [ids.toPick, ids.transfer]) {
      expect(await linesFor(store, dispatchId)).toMatchObject([{ bins: [], counted: true }]);
      const [line] = await linesFor(manager, dispatchId);
      expect(line?.bins).not.toEqual([]);
      expect(line?.counted).toBe(false);
    }
    await run(manager, cancelStockCount, { countId: count.id, cancelReason: 'Not today' });
    expect((await linesFor(store, ids.toPick))[0]?.counted).toBe(false);
  });
});

describe('who opens it', () => {
  it('is for people: an agent and a voice session are refused, whatever they read', async () => {
    const reads: ((ctx: RequestContext) => Promise<unknown>)[] = [
      (ctx) => listDispatchWork(ctx, { view: 'to_do' }),
      (ctx) => readDispatchTabs(ctx, {}),
      (ctx) => findDispatches(ctx, { q: 'Reservation' }),
    ];
    const { permissions } = principalFor('executive', [ONE]);
    for (const who of [
      {
        ...principalFor('agent:chief', [ONE], { id: AGENT_PRINCIPAL_IDS['agent:chief'] }),
        permissions,
      },
      await createTestVoicePrincipal('executive', [ONE]),
    ]) {
      for (const query of reads) {
        await expect(asPrincipal(who, query)).rejects.toMatchObject({ code: 'forbidden' });
      }
    }
  });

  it('answers the reader pool as it answers app_user, with no value and no amount', async () => {
    const { manager, s, f } = worldOf(ONE);
    const now = new Date();
    const queries: Record<
      string,
      (ctx: RequestContext) => Promise<{ items: DispatchWorkRowDto[] }>
    > = {
      toDo: (ctx) => listDispatchWork(ctx, { view: 'to_do', hubId: s.hub }, now),
      road: (ctx) => listDispatchWork(ctx, { view: 'on_the_road', hubId: s.hub }, now),
      delivered: (ctx) => listDispatchWork(ctx, { view: 'delivered', hubId: s.hub }, now),
      found: (ctx) => findDispatches(ctx, { q: f.tag }, now),
    };
    for (const [name, query] of Object.entries(queries)) {
      const own = await asPrincipalOn(manager, 'app_user', query);
      expect(own.items, name).not.toEqual([]);
      expect(await asPrincipalOn(manager, 'app_reader', query), name).toEqual(own);
      expect(JSON.stringify(own), name).not.toMatch(MONEY);
    }
  });
});
