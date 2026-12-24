import {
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
  principalFor,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AnyCommand } from '../../src/command/define-command';
import { adjustStock } from '../../src/commands/inventory/stock';
import { postStockCount } from '../../src/commands/inventory/counts-post';
import {
  cancelStockCount,
  recordStockCount,
  recountStockCount,
  startStockCount,
  submitStockCount,
} from '../../src/commands/inventory/counts';
import {
  listCountWork,
  readCountDifferences,
  readCountTabs,
} from '../../src/queries/inventory/count-work';
import { getStockCountReview, getStockCountSheet } from '../../src/queries/inventory/counts';
import { countSeen } from '../fixtures/seen';
import { run } from '../stock/returns-fixture';
import { stockFixture, type StockFixture } from '../stock/stock-fixture';
import { everyPage, namedItem } from '../stock/work-fixture';

// The Stock counts list, its tabs and the differences read (vs-stock): how far a count has come
// for whoever counts, what a posted one corrected, and not one word of what the ledger expects, or
// of how many items differ, to a counter before it is posted.

const [ONE, TWO, THREE] = [1, 2, 3];

let exec: Principal;
let manager: Principal;
/** Counts and does not adjust: the counts are blind for him. */
let store: Principal;
let both: Principal;
/** One hub a count, since a hub has one live count. */
const hubs: StockFixture[] = [];
const ids: Record<string, string> = {};
const items: string[] = [];

const hub = (n: number): StockFixture => {
  const f = hubs[n];
  if (f === undefined) throw new Error(`no hub ${String(n)}`);
  return f;
};
const act = <T = { id: string }>(who: Principal, command: AnyCommand, input: unknown) =>
  run<T>(who, command, input);
const list = (who: Principal, input: Record<string, unknown>) =>
  asPrincipal(who, (ctx) => listCountWork(ctx, { limit: 100, ...input }));
const mine = <T extends { id: string }>(rows: readonly T[]) =>
  rows.filter((r) => Object.values(ids).includes(r.id));
const names = (rows: readonly { id: string }[]) =>
  mine(rows).map((r) => Object.keys(ids).find((name) => ids[name] === r.id));

const start = async (name: string, entityId: number, n: number, by: Principal) => {
  ids[name] = (await act(by, startStockCount, { entityId, hubId: hub(n).hub, scope: 'hub' })).id;
};
const count = (name: string, n: number, item: number, qty: string) =>
  act(name === 'two' ? exec : store, recordStockCount, {
    countId: ids[name],
    binId: hub(n).binA,
    itemId: items[item],
    qty,
  });

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  manager = await createTestPrincipal('inventory_manager', [ONE]);
  store = await createTestPrincipal('store_manager', [ONE]);
  both = await createTestPrincipal('inventory_manager', [ONE, TWO]);
  for (let i = 0; i < 4; i += 1) hubs.push(await stockFixture(exec.id));
  for (const name of ['one', 'two', 'three']) items.push(await namedItem(hub(0).tag, name));
  const gain = (entityId: number, n: number, item: number, qty: string) =>
    act(exec, adjustStock, {
      entityId,
      itemId: items[item],
      binId: hub(n).binA,
      adjustment: 'gain',
      qty,
      note: 'Stock for the count',
    });
  for (const n of [0, 1, 2, 3]) {
    for (const item of [0, 1, 2]) await gain(ONE, n, item, '47');
  }
  await gain(TWO, 0, 0, '47');
  // Posted: two of three items corrected. Then cancelled, being counted, in review, company two's.
  await start('posted', ONE, 0, manager);
  await count('posted', 0, 0, '46');
  await count('posted', 0, 1, '48');
  await count('posted', 0, 2, '47');
  await act(store, submitStockCount, { countId: ids.posted });
  await act(manager, postStockCount, {
    ...(await countSeen(manager, ids.posted ?? '')),
    note: 'Month-end count',
  });
  await start('cancelled', ONE, 1, manager);
  await act(manager, cancelStockCount, { countId: ids.cancelled, cancelReason: 'Wrong hub' });
  await start('counting', ONE, 2, manager);
  await count('counting', 2, 0, '47');
  await start('review', ONE, 3, manager);
  await count('review', 3, 0, '40');
  await count('review', 3, 1, '41');
  await count('review', 3, 2, '47');
  await act(store, submitStockCount, { countId: ids.review });
  await start('two', TWO, 0, exec);
}, 120_000);

afterAll(closeDb);

describe('the list', () => {
  it('shows the open counts with their progress, the newest started first', async () => {
    const { items: open } = await list(manager, { view: 'open' });
    expect(names(open)).toEqual(['review', 'counting']);
    const [review, counting] = mine(open);
    expect(counting).toMatchObject({
      state: 'counting',
      progress: { itemsInBins: 3, toCount: 2, recountOpen: 0 },
      itemsCorrected: null,
    });
    expect(review).toMatchObject({
      state: 'review',
      progress: { itemsInBins: 3, toCount: 0, recountOpen: 0 },
      itemsCorrected: null,
    });
  });

  it('shows the finished ones, the last first, with what each corrected', async () => {
    const { items: done } = await list(manager, { view: 'finished' });
    expect(names(done)).toEqual(['cancelled', 'posted']);
    expect(mine(done).map((r) => [r.itemsCorrected, r.progress])).toEqual([
      [null, null],
      [2, null],
    ]);
  });

  it('takes a state of its own tab, and refuses one of the other', async () => {
    expect(names((await list(manager, { view: 'open', state: 'review' })).items)).toEqual([
      'review',
    ]);
    expect(names((await list(manager, { view: 'finished', state: 'posted' })).items)).toEqual([
      'posted',
    ]);
    await expect(list(manager, { view: 'open', state: 'posted' })).rejects.toMatchObject({
      code: 'validation_failed',
    });
  });

  it('reads one company or all of the request’s, and no other', async () => {
    expect(names((await list(both, { view: 'open' })).items)).toEqual([
      'two',
      'review',
      'counting',
    ]);
    expect(names((await list(both, { view: 'open', entityId: TWO })).items)).toEqual(['two']);
    await expect(list(both, { view: 'open', entityId: THREE })).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(
      asPrincipal(manager, (ctx) => readCountTabs(ctx, { entityId: TWO })),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('pages without repeating or losing a row while a count starts', async () => {
    const extra = await stockFixture(exec.id);
    const before = (
      await everyPage((cursor) => list(both, { view: 'open', limit: 100, cursor }))
    ).map((r) => r.id);
    const rows = await everyPage(
      (cursor) => list(both, { view: 'open', limit: 1, cursor }),
      async (page) => {
        if (page !== 1) return;
        await act(manager, adjustStock, {
          entityId: ONE,
          itemId: items[0],
          binId: extra.binA,
          adjustment: 'gain',
          qty: '1',
          note: 'Stock for the count',
        });
        const { id } = await act(manager, startStockCount, {
          entityId: ONE,
          hubId: extra.hub,
          scope: 'hub',
        });
        await act(manager, cancelStockCount, { countId: id, cancelReason: 'Test over' });
      },
    );
    expect(rows.map((r) => r.id)).toEqual(before);
  });
});

describe('the tabs', () => {
  it('count the live ones and the finished ones, up to 100', async () => {
    const tabs = await asPrincipal(both, (ctx) => readCountTabs(ctx, {}));
    const [row] = await asMigrator(
      (m) => m<{ open: number; finished: number }[]>`
        select count(*) filter (where state in ('open', 'counting', 'review'))::int as open,
               count(*) filter (where state in ('posted', 'cancelled'))::int as finished
          from stock_counts where entity_id in (${ONE}, ${TWO})`,
    );
    expect(tabs).toEqual({
      open: Math.min(row?.open ?? 0, TAB_COUNT_LIMIT),
      finished: Math.min(row?.finished ?? 0, TAB_COUNT_LIMIT),
    });
  });
});

describe('the count stays blind', () => {
  it('tells a counter neither what is expected nor how many differ, on the list or the sheet', async () => {
    const { items: open } = await list(store, { view: 'open' });
    expect(names(open)).toEqual(['review', 'counting']);
    // Progress is his own work; nothing else of the count's result is there.
    expect(mine(open).map((r) => [r.progress?.toCount, r.itemsCorrected])).toEqual([
      [0, null],
      [2, null],
    ]);
    const sheets = await Promise.all(
      [ids.review, ids.counting].map((countId) =>
        asPrincipal(store, (ctx) => getStockCountSheet(ctx, { countId })),
      ),
    );
    for (const answer of [mine(open), ...sheets]) {
      const text = JSON.stringify(answer);
      expect(text).not.toMatch(/"[^"]*(expected|variance|differ|value|cost)[^"]*":/i);
    }
    // The bin he has not counted says nothing of the 47 in it.
    const uncounted = sheets[1]?.rows.filter((r) => r.countedQty === null) ?? [];
    expect(uncounted).toHaveLength(2);
    expect(JSON.stringify(uncounted)).not.toContain('47.000');
    await expect(
      asPrincipal(store, (ctx) => readCountDifferences(ctx, { countIds: [ids.review] })),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('gives whoever adjusts the number the review has, for counts in review alone', async () => {
    const differences = (countIds: (string | undefined)[], who = manager) =>
      asPrincipal(who, (ctx) => readCountDifferences(ctx, { countIds }));
    const { lines } = await asPrincipal(manager, (ctx) =>
      getStockCountReview(ctx, { countId: ids.review }),
    );
    const differ = lines.filter((l) => Number(l.variance ?? 0) !== 0);
    expect(differ).toHaveLength(2);
    const all = [ids.counting, ids.review, ids.posted, ids.two];
    expect((await differences(all)).counts).toEqual([{ countId: ids.review, itemsDiffer: 2 }]);
    // An item asked for again puts the count back with the counter, so there is nothing to review.
    await act(manager, recountStockCount, {
      countId: ids.review,
      binId: differ[0]?.binId,
      itemId: differ[0]?.itemId,
    });
    expect((await differences([ids.review])).counts).toEqual([]);
    const row = async () =>
      (await list(store, { view: 'open' })).items.find((r) => r.id === ids.review);
    expect(await row()).toMatchObject({ state: 'counting', progress: { recountOpen: 1 } });
    // Counted again as the ledger has it, only the other item differs; and it is found in a second
    // bin, where it is an item of its own, as in the count's progress.
    await count('review', 3, items.indexOf(differ[0]?.itemId ?? ''), '47');
    await act(store, recordStockCount, {
      countId: ids.review,
      binId: hub(3).binB,
      itemId: differ[1]?.itemId,
      qty: '2',
    });
    await act(store, submitStockCount, { countId: ids.review });
    expect((await differences([ids.review])).counts).toEqual([
      { countId: ids.review, itemsDiffer: 2 },
    ]);
  });

  it('reads every count of the page in one go', async () => {
    const statements: string[] = [];
    const answer = await asPrincipal(manager, (ctx) => {
      const tx = new Proxy(ctx.tx, {
        get(target, key, receiver) {
          const value: unknown = Reflect.get(target, key, receiver);
          if (key !== 'execute') return value;
          return (...args: Parameters<typeof target.execute>) => {
            statements.push(String(key));
            return target.execute(...args);
          };
        },
      });
      return readCountDifferences(
        { ...ctx, tx },
        { countIds: [ids.review, ids.two, ids.counting] },
      );
    });
    expect(answer.counts).toEqual([{ countId: ids.review, itemsDiffer: 2 }]);
    expect(statements).toHaveLength(1);
  });

  it('holds back a result while another count of the hub hides the ledger from a counter', async () => {
    const corrected = async (who: Principal) =>
      mine((await list(who, { view: 'finished', state: 'posted' })).items)[0]?.itemsCorrected;
    expect(await corrected(store)).toBe(2);
    const { id } = await act(manager, startStockCount, {
      entityId: ONE,
      hubId: hub(0).hub,
      scope: 'hub',
    });
    expect(await corrected(store)).toBeNull();
    expect(await corrected(manager)).toBe(2);
    await act(manager, cancelStockCount, { countId: id, cancelReason: 'Test over' });
    expect(await corrected(store)).toBe(2);
  });
});

describe('who reads the counts', () => {
  it('a role that reads the company’s stock or counts it, each for what it may know', async () => {
    for (const role of STAFF_ROLE_KEYS) {
      const who = principalFor(role, [ONE], { id: exec.id });
      const holds = (
        key: 'inventory.stock.read' | 'inventory.count.record' | 'inventory.stock.adjust',
      ) => hasGrant(who.permissions, key, 'entity');
      const answer = list(who, { view: 'open' });
      if (!holds('inventory.stock.read') && !holds('inventory.count.record')) {
        await expect(answer, role).rejects.toMatchObject({ code: 'forbidden' });
        continue;
      }
      const rows = mine((await answer).items);
      expect(names(rows), role).toEqual(['review', 'counting']);
      const counts = holds('inventory.count.record') || holds('inventory.stock.adjust');
      expect(
        rows.every((r) => (r.progress !== null) === counts),
        role,
      ).toBe(true);
      const differences = asPrincipal(who, (ctx) =>
        readCountDifferences(ctx, { countIds: [ids.review] }),
      );
      if (holds('inventory.stock.adjust')) expect((await differences).counts).toHaveLength(1);
      else await expect(differences, role).rejects.toMatchObject({ code: 'forbidden' });
    }
  });

  it('someone who only counts, without the ledger’s figures', async () => {
    const counter = await createTestPrincipal('store_manager', [ONE], {
      permissions: [{ key: 'inventory.count.record', scope: 'entity' }],
    });
    expect(mine((await list(counter, { view: 'open' })).items)[1]?.progress?.toCount).toBe(2);
    const done = mine((await list(counter, { view: 'finished' })).items);
    expect(done.map((r) => r.itemsCorrected)).toEqual([null, null]);
  });

  it('answers the reader pool as it answers app_user', async () => {
    const queries: Record<string, (ctx: RequestContext) => Promise<unknown>> = {
      open: (ctx) => listCountWork(ctx, { view: 'open' }),
      finished: (ctx) => listCountWork(ctx, { view: 'finished' }),
      tabs: (ctx) => readCountTabs(ctx, {}),
      differences: (ctx) => readCountDifferences(ctx, { countIds: [ids.review ?? newId()] }),
    };
    for (const [name, query] of Object.entries(queries)) {
      const own = await asPrincipalOn(manager, 'app_user', query);
      expect(await asPrincipalOn(manager, 'app_reader', query), name).toEqual(own);
    }
  });
});
