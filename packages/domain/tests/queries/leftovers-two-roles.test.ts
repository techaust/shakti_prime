import { newId, type Principal, type StaffRoleKey } from '@shakti/contracts';
import { asMigrator, closeDb, createTestPrincipal } from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cancelStockCount, startStockCount } from '../../src/commands/inventory/counts';
import { createReturn, receiveReturn } from '../../src/commands/inventory/returns';
import { logSurplus } from '../../src/commands/inventory/surplus';
import { listLeftovers } from '../../src/queries/inventory/leftovers';
import { listReturnWork, readReturnTabs } from '../../src/queries/inventory/return-work';
import { listSurplusSuggestions } from '../../src/queries/inventory/returns';
import { listStockBalances } from '../../src/queries/inventory/stock';
import { reservationFixture } from '../stock/reservation-fixture';
import {
  deliveredOrder,
  dispatchLinesOf,
  freshItem,
  run,
  type ReturnsWorld,
} from '../stock/returns-fixture';
import { stockFixture } from '../stock/stock-fixture';
import { person, read, type TwoRoles } from '../stock/two-roles';
import { returnReceived } from '../fixtures/seen';

// Leftover stock and the goods of a return for a person who counts stock in one company and has
// another role in the next (vs-returns). A request over both carries only the rights held in each,
// so it comes without the right to count, which is the one that also hides: what is being counted
// in the company they count for stays hidden from them there, over all their companies too.

const [ONE, TWO] = [1, 2];
const worlds: Record<number, ReturnsWorld> = {};
const counts: Record<number, string> = {};
const serials: Record<number, string> = {};
/** Left over from a delivery, and tracked: come back with a return that waits for a decision. */
let left = '';
let back = '';

const worldOf = (e: number): ReturnsWorld => {
  const w = worlds[e];
  if (w === undefined) throw new Error(`no company ${String(e)}`);
  return w;
};

/** Three pieces left over from one delivery, and one product of another come back and received. */
async function bringBack(e: number): Promise<void> {
  const w = worldOf(e);
  const first = await deliveredOrder(w, [{ itemId: left, qty: '3', unitCost: '50.00' }]);
  await run(w.manager, logSurplus, {
    entityId: e,
    source: 'dispatch',
    dispatchId: first.dispatchId,
    lines: [{ itemId: left, qty: '3' }],
  });
  const serialNo = `TWO${String(e)}${newId().slice(-10).toUpperCase()}`;
  serials[e] = serialNo;
  const second = await deliveredOrder(w, [
    { itemId: back, qty: '1', unitCost: '50.00', serialNos: [serialNo] },
  ]);
  const [line] = await dispatchLinesOf(second.dispatchId);
  const made = await run<{ returnId: string }>(w.manager, createReturn, {
    entityId: e,
    kind: 'customer',
    dispatchId: second.dispatchId,
    reason: 'The wrong size was sent',
    lines: [{ sourceLineId: line?.id, serialNos: [serialNo] }],
  });
  await run(w.manager, receiveReturn, await returnReceived(w.manager, e, made.returnId));
}

beforeAll(async () => {
  const exec = await createTestPrincipal('executive');
  const s = await stockFixture(exec.id);
  const [quarantine, surplus] = [newId(), newId()];
  await asMigrator(
    (m) => m`insert into bins (id, warehouse_id, code, kind, created_by) values
      (${quarantine}, ${s.hub}, 'Q1', 'quarantine', ${exec.id}),
      (${surplus}, ${s.hub}, 'S1', 'surplus', ${exec.id})`,
  );
  for (const e of [ONE, TWO]) {
    const manager = await createTestPrincipal('inventory_manager', [e]);
    const lc = await createTestPrincipal('tele_caller_lc', [e]);
    const f = await reservationFixture(e, lc.id, `30219${String(e)}`);
    worlds[e] = {
      E: e,
      s,
      f,
      quarantine,
      surplus,
      manager,
      lc,
      exec,
      checker: manager,
      vendor: '',
    };
  }
  left = await freshItem(worldOf(ONE));
  back = await freshItem(worldOf(ONE), true);
  for (const e of [ONE, TWO]) {
    await bringBack(e);
    // The hub's shelves are shared, and each company counts its own stock on them.
    const count = await run<{ id: string }>(worldOf(e).manager, startStockCount, {
      entityId: e,
      hubId: s.hub,
      scope: 'hub',
    });
    counts[e] = count.id;
  }
}, 120_000);

afterAll(async () => {
  await asMigrator(
    (m) => m`update items set archived_at = now()
              where archived_at is null and sku like ${`RT-${worldOf(ONE).f.tag}-%`}`,
  );
  await closeDb();
});

/** The companies whose lots the table itself shows, and those the lists do. */
async function seenBy(who: Principal, entityId?: number) {
  const scope = entityId === undefined ? {} : { entityId };
  const { hub } = worldOf(ONE).s;
  const straight = await read(who, async ({ tx }) => {
    const rows = (await tx.execute(sql`
      select entity_id as "entityId" from surplus_pool where item_id = ${left}
       order by entity_id`)) as unknown as { entityId: number }[];
    return rows.map((r) => r.entityId);
  });
  const lots = await read(who, (ctx) => listLeftovers(ctx, { ...scope, itemId: left, limit: 20 }));
  return {
    straight,
    listed: lots.items.map((l) => l.entityId).sort(),
    hidden: lots.hiddenHubs
      .filter((h) => h.hubId === hub)
      .map((h) => h.entityId)
      .sort(),
  };
}

/** What a read of one company offers of its leftovers and tells of the goods come back. */
async function inCompany(who: Principal, entityId: number) {
  const offered = await read(who, (ctx) =>
    listSurplusSuggestions(ctx, { entityId, itemIds: [left] }),
  );
  const goods = await read(who, (ctx) => listStockBalances(ctx, { entityId, itemId: back }));
  return {
    offered: offered.items.length,
    goods: goods.items.length,
    hiddenByCount: goods.hiddenByCount,
  };
}

/** Whether a search by the serial that came back to each company finds its return. */
async function foundBySerial(who: Principal, entityId?: number) {
  const found: number[] = [];
  for (const e of [ONE, TWO]) {
    const page = await read(who, (ctx) =>
      listReturnWork(ctx, {
        ...(entityId === undefined ? {} : { entityId }),
        view: 'to_do',
        q: serials[e],
        limit: 20,
      }),
    );
    found.push(...page.items.map((r) => r.entityId));
  }
  return found;
}

const leftoversIn = async (who: Principal) =>
  (await read(who, (ctx) => readReturnTabs(ctx, {}))).leftovers;

describe.each<[string, StaffRoleKey]>([
  ['who counts in one company and is General Manager of the next', 'general_manager'],
  ['who counts in one company and manages projects in the next', 'project_manager'],
  ['who counts in one company and is in Accounts in the next', 'accounts'],
])('a person %s', (_, role) => {
  let who: TwoRoles;
  beforeAll(async () => {
    who = await person('store_manager', role);
  });

  it('reads no leftover stock of the company they count for, over both companies', async () => {
    expect(await seenBy(who.all)).toEqual({ straight: [TWO], listed: [TWO], hidden: [ONE] });
  });

  it('nor in a read that names a company, with the rights of either or of both', async () => {
    const hidden = { offered: 0, goods: 0, hiddenByCount: true };
    const seen = { offered: 1, goods: 1, hiddenByCount: false };
    for (const rights of [who.all, { ...who.all, entityIds: [ONE] }, who.in(ONE)]) {
      expect(await inCompany(rights, ONE)).toEqual(hidden);
    }
    for (const rights of [who.all, { ...who.all, entityIds: [TWO] }, who.in(TWO)]) {
      expect(await inCompany(rights, TWO)).toEqual(seen);
    }
    expect(await seenBy(who.in(ONE), ONE)).toEqual({ straight: [], listed: [], hidden: [ONE] });
    expect(await seenBy(who.in(TWO), TWO)).toEqual({ straight: [TWO], listed: [TWO], hidden: [] });
  });

  it('finds a return by the serial that came back only where it is not being counted', async () => {
    expect(await foundBySerial(who.all)).toEqual([TWO]);
    expect(await foundBySerial(who.in(ONE), ONE)).toEqual([]);
    expect(await foundBySerial(who.in(TWO), TWO)).toEqual([TWO]);
  });

  it('counts beside the tab the leftovers they may read', async () => {
    const expected = await leftoversIn(who.in(TWO));
    // Company 1's count covers this file's hub alone: another suite's leftovers elsewhere are seen.
    const elsewhere = await leftoversIn(who.in(ONE));
    expect(await leftoversIn(who.all)).toBe(Math.min(100, expected + elsewhere));
  });
});

describe('who may correct stock in one company, or counts for neither', () => {
  it('counts blind over both when the other role counts, and reads their own company', async () => {
    const who = await person('store_manager', 'inventory_manager');
    expect(await seenBy(who.all)).toEqual({ straight: [], listed: [], hidden: [ONE, TWO] });
    expect(await seenBy(who.in(TWO), TWO)).toEqual({ straight: [TWO], listed: [TWO], hidden: [] });
  });

  it('reads the leftovers of both as before', async () => {
    const both = { straight: [ONE, TWO], listed: [ONE, TWO], hidden: [] };
    for (const [one, two] of [
      ['general_manager', 'accounts'],
      ['inventory_manager', 'project_manager'],
      ['inventory_manager', 'inventory_manager'],
    ] as const) {
      const who = await person(one, two);
      expect(await seenBy(who.all), `${one} and ${two}`).toEqual(both);
    }
  });
});

describe('when the count ends', () => {
  it('the counter of one company reads its leftovers again, over both companies', async () => {
    const who = await person('store_manager', 'general_manager');
    await run(worldOf(ONE).manager, cancelStockCount, {
      countId: counts[ONE],
      cancelReason: 'Checked only',
    });
    expect(await seenBy(who.all)).toEqual({
      straight: [ONE, TWO],
      listed: [ONE, TWO],
      hidden: [],
    });
    expect(await foundBySerial(who.all)).toEqual([ONE, TWO]);
  });
});
