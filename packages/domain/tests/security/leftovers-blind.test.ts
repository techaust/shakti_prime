import { newId, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  asPrincipalOn,
  closeDb,
  createTestPrincipal,
  principalFor,
  SWEEP_POOLS,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cancelStockCount, startStockCount } from '../../src/commands/inventory/counts';
import { logSurplus, reuseSurplus, scrapSurplus } from '../../src/commands/inventory/surplus';
import { listLeftovers } from '../../src/queries/inventory/leftovers';
import { listSurplus, listSurplusSuggestions } from '../../src/queries/inventory/returns';
import { reservationFixture } from '../stock/reservation-fixture';
import {
  completeDispatch,
  confirmedOrder,
  deliveredOrder,
  dispatchLinesOf,
  draftDispatch,
  freshItem,
  gain,
  lotsOf,
  poolMismatches,
  run,
  type ReturnsWorld,
} from '../stock/returns-fixture';
import { stockFixture } from '../stock/stock-fixture';

/**
 * While a live count holds a leftovers bin, whoever counts it reads no lot of it, on either pool
 * and through any read, as `stock_balances` hides the bin's balance (the lead's answer 4 to
 * vs-returns); who may correct stock, and every other reader, sees the lots as before. What works
 * on the lots through the definers still sees them all.
 */

const E = 1;
let w: ReturnsWorld;
let store: Principal;
let item: string;
let other: string;
let countId: string;

/** The lots of the two items, straight from the table, on one pool. */
const straight = (who: Principal, pool: (typeof SWEEP_POOLS)[number]) =>
  asPrincipalOn(who, pool, async ({ tx }) => {
    const rows = (await tx.execute(sql`
      select item_id as "itemId" from surplus_pool where item_id in (${item}, ${other})
       order by created_at, id`)) as unknown as { itemId: string }[];
    return rows.map((r) => (r.itemId === item ? 'counted' : 'other'));
  });

const listed = async (who: Principal, itemId: string) => {
  const input = { entityId: E, itemId, limit: 20 };
  const [old, suggested, now] = await asPrincipal(who, async (ctx) => [
    (await listSurplus(ctx, { ...input, state: 'available' })).items.length,
    (await listSurplusSuggestions(ctx, { entityId: E, itemIds: [itemId] })).items.length,
    (await listLeftovers(ctx, input)).items.length,
  ]);
  return { old, suggested, now };
};
const SEEN = { old: 1, suggested: 1, now: 1 };
const HIDDEN = { old: 0, suggested: 0, now: 0 };

async function leftOver(itemId: string, qty: string): Promise<void> {
  const { dispatchId } = await deliveredOrder(w, [{ itemId, qty, unitCost: '50.00' }]);
  await run(w.manager, logSurplus, {
    entityId: E,
    source: 'dispatch',
    dispatchId,
    lines: [{ itemId, qty }],
  });
}

const startCount = async () => {
  const count = await run<{ id: string }>(w.manager, startStockCount, {
    entityId: E,
    hubId: w.s.hub,
    scope: 'items',
    itemIds: [item],
  });
  countId = count.id;
};

beforeAll(async () => {
  const exec = await createTestPrincipal('executive');
  const s = await stockFixture(exec.id);
  const [quarantine, surplus] = [newId(), newId()];
  await asMigrator(
    (m) => m`insert into bins (id, warehouse_id, code, kind, created_by) values
      (${quarantine}, ${s.hub}, 'Q1', 'quarantine', ${exec.id}),
      (${surplus}, ${s.hub}, 'S1', 'surplus', ${exec.id})`,
  );
  const manager = await createTestPrincipal('inventory_manager', [E]);
  const lc = await createTestPrincipal('tele_caller_lc', [E]);
  const f = await reservationFixture(E, lc.id, '302191');
  w = { E, s, f, quarantine, surplus, manager, lc, exec, checker: manager, vendor: '' };
  store = await createTestPrincipal('store_manager', [E]);
  item = await freshItem(w);
  other = await freshItem(w);
  await leftOver(item, '3');
  await leftOver(other, '2');
}, 120_000);

afterAll(async () => {
  await asMigrator(
    (m) => m`update items set archived_at = now()
              where archived_at is null and sku like ${`RT-${w.f.tag}-%`}`,
  );
  await closeDb();
});

describe('leftover stock under a live count', () => {
  it('is read by every reader of the company’s stock while nothing is counted', async () => {
    for (const pool of SWEEP_POOLS) {
      expect(await straight(store, pool), pool).toEqual(['counted', 'other']);
    }
    expect(await listed(store, item)).toEqual(SEEN);
  });

  it('is hidden from the counter alone, on both pools and in every read', async () => {
    await startCount();
    for (const pool of SWEEP_POOLS) {
      expect(await straight(store, pool), pool).toEqual(['other']);
      for (const roleKey of [
        'executive',
        'inventory_manager',
        'general_manager',
        'project_manager',
        'accounts',
      ] as const) {
        expect(await straight(principalFor(roleKey, [E]), pool), `${pool} ${roleKey}`).toEqual([
          'counted',
          'other',
        ]);
      }
      // Who read none before reads none now, and another company's counter neither.
      expect(await straight(principalFor('tele_caller_lc', [E]), pool)).toEqual([]);
      expect(await straight(principalFor('store_manager', [2]), pool)).toEqual([]);
    }
    expect(await listed(store, item)).toEqual(HIDDEN);
    expect(await listed(store, other)).toEqual(SEEN);
    expect(await listed(w.manager, item)).toEqual(SEEN);
    await run(w.manager, cancelStockCount, { countId, cancelReason: 'Checked only' });
    expect(await listed(store, item)).toEqual(SEEN);
  });

  it('still goes out with a dispatch a counter picks, and is written off by who may', async () => {
    // A role the Executive has given both: it counts, and it picks.
    const picker: Principal = {
      ...store,
      permissions: [...store.permissions, { key: 'inventory.dispatch.write', scope: 'entity' }],
    };
    expect(await listed(picker, item)).toEqual(SEEN);
    await gain(w, w.s.binA, item, '4', '50.00');
    const { orderId } = await confirmedOrder(w, [{ itemId: item, qty: '2', total: '200.00' }]);
    const draft = await draftDispatch(w, orderId);
    const [line] = await dispatchLinesOf(draft);
    const [lot] = await lotsOf(item);
    await startCount();
    // The page was open before the count began: the lot it names is still found by the command.
    await run(picker, reuseSurplus, {
      entityId: E,
      dispatchId: draft,
      lineId: line?.id,
      lots: [{ lotId: lot?.id, qty: '1' }],
    });
    await run(w.manager, scrapSurplus, {
      entityId: E,
      lotId: lot?.id,
      qty: '1',
      reason: 'Cracked in the yard',
    });
    await run(w.manager, cancelStockCount, { countId, cancelReason: 'Checked only' });
    await completeDispatch(w, draft);
    expect((await lotsOf(item)).map((l) => [l.state, l.qty]).sort()).toEqual([
      ['available', '1.000'],
      ['reused', '1.000'],
      ['scrapped', '1.000'],
    ]);
    expect(await poolMismatches()).toEqual([]);
  });
});
