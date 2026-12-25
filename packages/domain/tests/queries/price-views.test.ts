import { newId, type OneInStockDto, type Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  asPrincipalOn,
  closeDb,
  createTestPrincipal,
  createTestVoicePrincipal,
  principalFor,
  SWEEP_POOLS,
  testTag,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type * as PriceReaders from '../../src/queries/pricing/price-readers';
import { listPrices } from '../../src/queries/pricing/list-prices';
import { listKitPrices, listPriceChanges } from '../../src/queries/pricing/price-history';
import { listPricedItems, listPricedKits } from '../../src/queries/pricing/priced-items';
import { readPriceLists, readPricesOnLists } from '../../src/queries/pricing/price-overview';
import { readPriceSheet } from '../../src/queries/pricing/price-sheet';

/** Whether the queries' own check is left out, to see what the database refuses by itself. */
const own = vi.hoisted(() => ({ check: true }));
vi.mock('../../src/queries/pricing/price-readers', async (original) => {
  const all = await original<typeof PriceReaders>();
  return {
    ...all,
    checkPriceReader: (...asked: Parameters<typeof all.checkPriceReader>) => {
      if (own.check) all.checkPriceReader(...asked);
    },
  };
});

// Prices and items: what every tier asks for an item, on whose list, and a list typed down. The
// catalogue is shared, so this file's rows carry a tag in their name and each read searches for it;
// its tiers are its own, beside the seeded ones, and are put away at the end.
const tag = testTag(8).toUpperCase();
const NOW = new Date('2026-11-20T06:00:00Z');
const E = 2;
const T = `Price view ${tag}`;

const items = {
  pump: newId(),
  cable: newId(),
  bare: newId(),
  half: newId(),
  stopped: newId(),
  put: newId(),
  service: newId(),
};
const kits = { set: newId(), spare: newId(), old: newId() };
const tiers = { a: newId(), b: newId(), c: newId(), retired: newId() };
const lists = {
  aGroup: newId(),
  aOwn: newId(),
  aOwnDraft: newId(),
  aGroupDraft: newId(),
  bGroup: newId(),
  bOwnEnded: newId(),
  bOwnNext: newId(),
  bOwnDraft: newId(),
  bOther: newId(),
  cArchived: newId(),
  cGroupDraft: newId(),
  retired: newId(),
};
const hub = { id: newId(), bin: newId() };
let exec: Principal;

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const item = async (
        id: string,
        n: string,
        o: { category?: string; active?: boolean; archived?: boolean; stocked?: boolean } = {},
      ) =>
        tx`insert into items (id, sku, name, category, hsn, unit, is_dcr, specs_json, is_active, archived_at, is_stocked, updated_at)
           values (${id}, ${`PV-${tag}-${n.toUpperCase()}`}, ${`${tag} ${n}`}, ${o.category ?? 'other'}, '8413', 'nos', false,
                   '{}'::jsonb, ${o.active ?? true}, ${o.archived === true ? NOW : null}, ${o.stocked ?? true},
                   ${new Date(NOW.getTime() - n.length * 1000)})`;
      await item(items.pump, 'pump', { category: 'pump' });
      await item(items.cable, 'cable');
      await item(items.bare, 'bare');
      await item(items.half, 'half 5%');
      await item(items.stopped, 'stopped', { active: false });
      await item(items.put, 'put', { active: false, archived: true });
      await item(items.service, 'service', { stocked: false });
      for (const [id, n, active] of [
        [kits.set, 'set', true],
        [kits.spare, 'spare', true],
        [kits.old, 'old', false],
      ] as const) {
        await tx`insert into kits (id, sku, name, is_active) values (${id}, ${`PV-${tag}-KIT-${n}`}, ${`${tag} kit ${n}`}, ${active})`;
      }
      const holds = (kit: string, held: string, qty: string) =>
        tx`insert into kit_components (id, kit_id, item_id, qty) values (${newId()}, ${kit}, ${held}, ${qty})`;
      await holds(kits.set, items.pump, '1');
      await holds(kits.set, items.cable, '30.5');
      await holds(kits.spare, items.pump, '2');
      for (const [code, id] of Object.entries(tiers)) {
        await tx`insert into price_tiers (id, code, name, is_active)
                 values (${id}, ${`pv_${code}_${tag.toLowerCase()}`}, ${`${T} ${code}`}, ${code !== 'retired'})`;
      }
      let version = 0;
      const list = (
        id: string,
        tier: string,
        o: { of?: number; from: string; to?: string; draft?: boolean; archived?: boolean },
      ) => {
        version += 1;
        const approved = o.draft !== true;
        return tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, effective_to, approved_by, approved_at, archived_at)
          values (${id}, ${tier}, ${o.of ?? null}, ${version}, ${o.from}, ${o.to ?? null},
                  ${approved ? exec.id : null}, ${approved ? NOW : null}, ${o.archived === true ? NOW : null})`;
      };
      await list(lists.aGroup, tiers.a, { from: '2026-04-01' });
      // Its own list starts on the very day.
      await list(lists.aOwn, tiers.a, { of: E, from: '2026-11-20' });
      await list(lists.aOwnDraft, tiers.a, { of: E, from: '2027-01-01', draft: true });
      await list(lists.aGroupDraft, tiers.a, { from: '2026-11-19', draft: true });
      await list(lists.bGroup, tiers.b, { from: '2026-04-01' });
      // An end day is not in the list.
      await list(lists.bOwnEnded, tiers.b, { of: E, from: '2026-04-01', to: '2026-11-20' });
      await list(lists.bOwnNext, tiers.b, { of: E, from: '2026-11-21' });
      await list(lists.bOwnDraft, tiers.b, { of: E, from: '2026-11-20', draft: true });
      await list(lists.bOther, tiers.b, { of: 1, from: '2026-04-01' });
      await list(lists.cArchived, tiers.c, { from: '2026-04-01', archived: true });
      await list(lists.cGroupDraft, tiers.c, { from: '2026-12-01', draft: true });
      await list(lists.retired, tiers.retired, { from: '2026-04-01' });
      const price = (on: string, what: { item?: string; kit?: string }, p: string) =>
        tx`insert into price_list_items (id, price_list_id, item_id, kit_id, price)
           values (${newId()}, ${on}, ${what.item ?? null}, ${what.kit ?? null}, ${p})`;
      await price(lists.aGroup, { item: items.pump }, '1000.00');
      await price(lists.aGroup, { item: items.cable }, '50.10');
      await price(lists.aGroup, { item: items.stopped }, '7.00');
      await price(lists.aGroup, { kit: kits.set }, '5000.00');
      await price(lists.aOwn, { item: items.pump }, '900.00');
      await price(lists.aOwn, { item: items.half }, '12.35');
      await price(lists.bGroup, { item: items.pump }, '1100.00');
      await price(lists.bGroup, { item: items.half }, '20.00');
      await price(lists.bOwnEnded, { item: items.pump }, '1.00');
      await price(lists.bOwnNext, { item: items.pump }, '1200.00');
      await price(lists.bOwnDraft, { item: items.pump }, '1300.00');
      await price(lists.bOther, { item: items.pump }, '2.00');
      await price(lists.cArchived, { item: items.pump }, '3.00');
      await price(lists.retired, { item: items.pump }, '4.00');
      // The draft of company 2, against its own list in use: up, down, new, the same.
      await price(lists.aOwnDraft, { item: items.pump }, '899.95');
      await price(lists.aOwnDraft, { item: items.half }, '12.35');
      await price(lists.aOwnDraft, { item: items.cable }, '55.00');
      await price(lists.aOwnDraft, { kit: kits.spare }, '100.00');
      await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by) values (${hub.id}, ${`PV${tag}`}, ${`${tag} hub`}, 'godown', '08', '302001', ${exec.id})`;
      await tx`insert into bins (id, warehouse_id, code, kind, created_by) values (${hub.bin}, ${hub.id}, 'B1', 'storage', ${exec.id})`;
      const stock = (what: string, qty: string) =>
        tx`insert into stock_balances (id, entity_id, warehouse_id, bin_id, item_id, qty_on_hand)
           values (${newId()}, ${E}, ${hub.id}, ${hub.bin}, ${what}, ${qty})`;
      await stock(items.pump, '3');
      await stock(items.cable, '100');
      await stock(items.half, '0.5');
    }),
  );
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from stock_balances where bin_id = ${hub.bin}`;
      await tx`delete from bins where id = ${hub.bin}`;
      await tx`delete from warehouses where id = ${hub.id}`;
      await tx`update price_lists set archived_at = now() where tier_id = any (${Object.values(tiers)}::uuid[]) and archived_at is null`;
      await tx`update price_tiers set is_active = false, archived_at = now() where id = any (${Object.values(tiers)}::uuid[])`;
      await tx`update items set is_active = false, archived_at = now() where id = any (${Object.values(items)}::uuid[])`;
      await tx`update kits set is_active = false, archived_at = now() where id = any (${Object.values(kits)}::uuid[])`;
    }),
  );
  await closeDb();
});

const nameOf = (id: string | null) =>
  Object.entries({ ...items, ...kits, ...lists }).find(([, v]) => v === id)?.[0] ?? null;

async function itemsPage(who: Principal, input: object = {}) {
  const page = await asPrincipal(who, (ctx) => listPricedItems(ctx, { q: tag, ...input }, NOW));
  const mine = page.tiers.flatMap((t, n) => (t.tierName.startsWith(T) ? [{ ...t, n }] : []));
  return {
    page,
    lists: mine.map((t) => nameOf(t.priceListId)),
    prices: Object.fromEntries(
      page.items.map((r) => [nameOf(r.itemId), mine.map((t) => r.prices[t.n])]),
    ) as Record<string, (string | null | undefined)[]>,
    stock: Object.fromEntries(page.items.map((r) => [nameOf(r.itemId), r.stock])) as Record<
      string,
      OneInStockDto | null
    >,
  };
}

describe('the items with every tier’s price', () => {
  it('take the company’s own list where one is in force, else the group’s', async () => {
    const { lists: used, prices } = await itemsPage(exec, { entityId: E });
    // Tier a: its own from today. Tier b: its own ended today, starts tomorrow or is a draft. Tier
    // c: archived or a draft, so none. A tier no longer in use has no column.
    expect(used).toEqual(['aOwn', 'bGroup', null]);
    expect(prices).toEqual({
      bare: [null, null, null],
      cable: [null, null, null],
      half: ['12.35', '20.00', null],
      pump: ['900.00', '1100.00', null],
      service: [null, null, null],
    });
    // Company 1 has its own list on tier b alone.
    const other = await itemsPage(exec, { entityId: 1 });
    expect(other.lists).toEqual(['aGroup', 'bOther', null]);
    expect(other.prices.pump).toEqual(['1000.00', '2.00', null]);
  });

  it('show the group’s prices with every company, and name those with a list of their own', async () => {
    const { page, lists: used, prices, stock } = await itemsPage(exec);
    expect(used).toEqual(['aGroup', 'bGroup', null]);
    expect(prices.pump).toEqual(['1000.00', '1100.00', null]);
    expect(page.ownListEntityIds).toEqual(expect.arrayContaining([1, 2]));
    expect(page.stockShown).toBe('none');
    expect(Object.values(stock).every((s) => s === null)).toBe(true);
    // A person of one company is told of their own alone.
    const caller = await createTestPrincipal('tele_caller_cc', [3]);
    expect((await itemsPage(caller)).page.ownListEntityIds).not.toContain(E);
    expect((await itemsPage(exec, { entityId: E })).page.ownListEntityIds).toEqual([]);
  });

  it('are searched by name or code, by category, and as not priced or no longer sold', async () => {
    const found = async (input: object) =>
      Object.keys((await itemsPage(exec, { entityId: E, ...input })).prices).sort();
    expect(await found({ category: 'pump' })).toEqual(['pump']);
    expect(await found({ q: `pv-${tag.toLowerCase()}-cab` })).toEqual(['cable']);
    expect(await found({ q: `${tag} half 5%` })).toEqual(['half']);
    expect(await found({ q: `${tag} h_lf` })).toEqual([]);
    // Every list in use must price it; a tier with no list in use is not asked.
    expect(await found({ notPriced: true })).toEqual(expect.arrayContaining(['bare', 'cable']));
    expect(await found({ notSold: true })).toEqual(['put', 'stopped']);
  });

  it('page by name, code or last change without a row lost or twice', async () => {
    const byName = ['bare', 'cable', 'half', 'pump', 'service'];
    for (const [sort, expected] of [
      [undefined, byName],
      [{ column: 'code', direction: 'desc' }, [...byName].reverse()],
      [{ column: 'updated', direction: 'desc' }, null],
    ] as const) {
      const seen: (string | null)[] = [];
      let cursor: string | null | undefined;
      do {
        const { page } = await itemsPage(exec, {
          limit: 2,
          ...(sort === undefined ? {} : { sort }),
          ...(cursor === undefined ? {} : { cursor }),
        });
        seen.push(...page.items.map((r) => nameOf(r.itemId)));
        cursor = page.nextCursor;
      } while (cursor !== null);
      if (expected === null) expect([...seen].sort()).toEqual(byName);
      else expect(seen).toEqual(expected);
    }
  });

  it('show how many are free to a reader of stock, whether there is any to who may quote', async () => {
    const counts = await itemsPage(exec, { entityId: E });
    expect(counts.page.stockShown).toBe('counts');
    expect(counts.stock).toMatchObject({
      pump: { status: 'covered', free: '3.000' },
      half: { status: 'partly_covered', free: '0.500' },
      bare: { status: 'short', free: '0.000' },
      service: null,
    });
    const quoter = await createTestPrincipal('tele_caller_lc', [E]);
    const status = await itemsPage(quoter, { entityId: E });
    expect(status.page.stockShown).toBe('status');
    expect(status.stock).toMatchObject({
      pump: { status: 'covered', free: null },
      half: { status: 'partly_covered', free: null },
      bare: { status: 'short', free: null },
    });
    const caller = await itemsPage(await createTestPrincipal('tele_caller_cc', [E]), {
      entityId: E,
    });
    expect(caller.page.stockShown).toBe('none');
    expect(caller.stock.pump).toBeNull();
    expect(caller.prices).toEqual(counts.prices);
    // The item's own page says the same of it as its row does.
    const alone = async (who: Principal, itemId: string, entityId?: number) => {
      const page = await asPrincipal(who, (ctx) =>
        readPricesOnLists(ctx, { itemId, ...(entityId === undefined ? {} : { entityId }) }, NOW),
      );
      return [page.stockShown, page.stock?.status ?? null, page.stock?.free ?? null];
    };
    expect(await alone(exec, items.pump, E)).toEqual(['counts', 'covered', '3.000']);
    expect(await alone(quoter, items.half, E)).toEqual(['status', 'partly_covered', null]);
    expect(await alone(exec, items.service, E)).toEqual(['counts', null, null]);
    expect(await alone(exec, items.pump)).toEqual(['none', null, null]);
  });
});

describe('the kits with every tier’s price', () => {
  it('say what each holds, its prices, and whether one can be made', async () => {
    const page = await asPrincipal(exec, (ctx) =>
      listPricedKits(ctx, { q: tag, entityId: E }, NOW),
    );
    expect(page.items.map((r) => [nameOf(r.kitId), r.holds.map((h) => [h.name, h.qty])])).toEqual([
      [
        'set',
        [
          [`${tag} cable`, '30.5'],
          [`${tag} pump`, '1'],
        ],
      ],
      ['spare', [[`${tag} pump`, '2']]],
    ]);
    const at = page.tiers.findIndex((t) => t.tierName === `${T} a`);
    // The company's own list does not price the kit, and the group's is not asked in its place.
    expect(page.items.map((r) => r.prices[at])).toEqual([null, null]);
    const group = await asPrincipal(exec, (ctx) => listPricedKits(ctx, { q: tag }, NOW));
    expect(group.items.map((r) => r.prices[at])).toEqual(['5000.00', null]);
    // Three pumps make three of the first or one of the second, not both at once.
    expect(page.items.map((r) => r.stock)).toEqual([
      { status: 'covered', free: '3.000' },
      { status: 'covered', free: '1.000' },
    ]);
  });
});

describe('a price list typed down', () => {
  const sheet = (who: Principal, list: string, input: object = {}) =>
    asPrincipal(who, (ctx) => readPriceSheet(ctx, { priceListId: list, q: tag, ...input }, NOW));
  const rows = (page: Awaited<ReturnType<typeof sheet>>) =>
    page.items.map((r) => [nameOf(r.id), r.today, r.price, r.change]);

  it('holds each price against the one a quote would use today, to the paisa', async () => {
    const changed = await sheet(exec, lists.aOwnDraft, { view: 'changed' });
    expect(nameOf(changed.todayList?.priceListId ?? null)).toBe('aOwn');
    expect(rows(changed)).toEqual([
      ['cable', null, '55.00', null],
      ['spare', null, '100.00', null],
      ['pump', '900.00', '899.95', '-0.05'],
    ]);
    expect(changed.counts).toEqual({ not_priced: 3, changed: 3, all: 7 });
    expect(rows(await sheet(exec, lists.aOwnDraft))).toEqual([
      ['bare', null, null, null],
      ['set', null, null, null],
      ['service', null, null, null],
    ]);
    const all = await sheet(exec, lists.aOwnDraft, { view: 'all' });
    expect(all.items).toHaveLength(7);
    expect(rows(all)).toContainEqual(['half', '12.35', '12.35', '0.00']);
    expect(all.items.find((r) => r.kind === 'kit')?.unit).toBe('set');
  });

  it('is held against the group’s where the company has no list in force, and against none', async () => {
    const own = await sheet(exec, lists.bOwnDraft, { view: 'changed' });
    expect(nameOf(own.todayList?.priceListId ?? null)).toBe('bGroup');
    expect(rows(own)).toEqual([['pump', '1100.00', '1300.00', '200.00']]);
    expect(own.startPassed).toBe(false);
    // The group's draft is held against the group's list, whatever a company sells from.
    const group = await sheet(exec, lists.aGroupDraft, { view: 'all', category: 'pump' });
    expect(nameOf(group.todayList?.priceListId ?? null)).toBe('aGroup');
    expect(rows(group)).toEqual([['pump', '1000.00', null, null]]);
    expect(group).toMatchObject({
      startPassed: true,
      list: { state: 'draft' },
      approvedByName: null,
    });
    // Whoever types on a list approved meanwhile is told by whom.
    expect(await sheet(exec, lists.aOwn)).toMatchObject({ approvedByName: 'test executive' });
    expect((await sheet(exec, lists.cGroupDraft)).todayList).toBeNull();
    // The list in use is held against itself.
    expect((await sheet(exec, lists.aOwn, { view: 'changed' })).counts?.changed).toBe(0);
  });

  it('counts what each view lists, by search and category, page after page', async () => {
    for (const input of [{}, { category: 'kit' }, { category: 'other' }, { q: `${tag} kit s` }]) {
      const { counts } = await sheet(exec, lists.aOwnDraft, input);
      for (const view of ['not_priced', 'changed', 'all'] as const) {
        const seen = new Set<string>();
        let cursor: string | null | undefined;
        do {
          const page = await sheet(exec, lists.aOwnDraft, {
            ...input,
            view,
            limit: 2,
            ...(cursor === undefined ? {} : { cursor }),
          });
          if (cursor !== undefined) expect(page.counts).toBeNull();
          for (const r of page.items) {
            expect(seen.has(r.id)).toBe(false);
            seen.add(r.id);
          }
          cursor = page.nextCursor;
        } while (cursor !== null);
        expect(seen.size, view).toBe(counts?.[view]);
      }
    }
  });

  it('gives one item alone with the counts of the whole search, as after a price is typed', async () => {
    const one = await sheet(exec, lists.aOwnDraft, { view: 'all', rowId: items.pump });
    expect(rows(one)).toEqual([['pump', '900.00', '899.95', '-0.05']]);
    expect(one.nextCursor).toBeNull();
    expect(one.counts).toEqual({ not_priced: 3, changed: 3, all: 7 });
    // Typed under another search than the page shows by now: found all the same, and only counted.
    for (const other of [{ q: `${tag} cable` }, { category: 'cable' }, { category: 'kit' }]) {
      const alone = await sheet(exec, lists.aOwnDraft, {
        view: 'all',
        rowId: items.pump,
        ...other,
      });
      expect(rows(alone)).toEqual([['pump', '900.00', '899.95', '-0.05']]);
      const { counts } = await sheet(exec, lists.aOwnDraft, { view: 'all', ...other });
      expect(alone.counts).toEqual(counts);
    }
  });

  it('is not found for a list of a company outside the request', async () => {
    const one = await createTestPrincipal('general_manager', [1]);
    await expect(sheet(one, lists.aOwnDraft)).rejects.toMatchObject({
      details: { reason: 'price_list_missing' },
    });
    expect((await sheet(one, lists.aGroupDraft)).list.id).toBe(lists.aGroupDraft);
  });
});

describe('the price lists', () => {
  it('come drafts first with how many items and kits have no price, ended ones without', async () => {
    const { lists: all } = await asPrincipal(exec, (ctx) =>
      readPriceLists(ctx, { entityId: E }, NOW),
    );
    const mine = all.filter((l) => l.tierName.startsWith(T));
    // The ended ones come last, where a hundred lists are all one answer holds.
    expect(all.filter((l) => l.state === 'ended').every((l) => l.notPriced === null)).toBe(true);
    expect(mine.filter((l) => l.state !== 'ended').map((l) => [nameOf(l.id), l.state])).toEqual([
      ['aOwnDraft', 'draft'],
      ['cGroupDraft', 'draft'],
      ['bOwnDraft', 'draft'],
      ['aGroupDraft', 'draft'],
      ['bOwnNext', 'scheduled'],
      ['aOwn', 'live'],
      ['aGroup', 'live'],
      ['bGroup', 'live'],
      ['retired', 'live'],
    ]);
    const missing = new Map(mine.map((l) => [nameOf(l.id), l.notPriced]));
    // Each figure is the sheet's own count of Not priced.
    for (const name of ['aOwnDraft', 'aGroup', 'bOwnNext', 'cGroupDraft'] as const) {
      const sheet = await asPrincipal(exec, (ctx) =>
        readPriceSheet(ctx, { priceListId: lists[name] }, NOW),
      );
      expect(missing.get(name), name).toBe(sheet.counts?.not_priced);
    }
    const everywhere = await asPrincipal(exec, (ctx) => readPriceLists(ctx, {}, NOW));
    expect(everywhere.lists.some((l) => l.id === lists.bOther)).toBe(true);
    expect(mine.some((l) => l.id === lists.bOther)).toBe(false);
  });

  it('show one item’s price today and on each list that may still change', async () => {
    const read = (who: Principal, input: object) =>
      asPrincipal(who, (ctx) => readPricesOnLists(ctx, input, NOW));
    const page = await read(exec, { itemId: items.pump, entityId: E });
    const today = page.today.filter((t) => t.tierName.startsWith(T));
    expect(today.map((t) => [nameOf(t.priceListId), t.listEntityId, t.price])).toEqual([
      ['aOwn', E, '900.00'],
      ['bGroup', null, '1100.00'],
      [null, null, null],
    ]);
    const on = page.lists.filter((l) => l.tierName.startsWith(T));
    // Not `aGroupDraft`: its day was yesterday, so it can never be approved.
    expect(on.map((l) => [nameOf(l.id), l.state, l.effectiveFrom, l.price])).toEqual([
      ['bOwnDraft', 'draft', '2026-11-20', '1300.00'],
      ['cGroupDraft', 'draft', '2026-12-01', null],
      ['aOwnDraft', 'draft', '2027-01-01', '899.95'],
      ['bOwnNext', 'scheduled', '2026-11-21', '1200.00'],
      ['aGroup', 'live', '2026-04-01', '1000.00'],
      ['bGroup', 'live', '2026-04-01', '1100.00'],
      ['retired', 'live', '2026-04-01', '4.00'],
      ['aOwn', 'live', '2026-11-20', '900.00'],
    ]);
    const kit = await read(exec, { kitId: kits.set });
    expect(kit.today.find((t) => t.tierName === `${T} a`)?.price).toBe('5000.00');
    expect(kit.ownListEntityIds).toEqual(expect.arrayContaining([1, 2]));
    await expect(read(exec, { itemId: newId() })).rejects.toMatchObject({
      details: { reason: 'catalogue_item_missing' },
    });
    await expect(read(exec, {})).rejects.toMatchObject({ code: 'validation_failed' });
  });
});

/** Each read of this file by name, asked for company 2. */
const READS: Record<string, (ctx: RequestContext) => Promise<unknown>> = {
  listPricedItems: (ctx) => listPricedItems(ctx, { entityId: E, q: tag }, NOW),
  listPricedKits: (ctx) => listPricedKits(ctx, { entityId: E, q: tag }, NOW),
  readPriceSheet: (ctx) => readPriceSheet(ctx, { priceListId: lists.aGroup, q: tag }, NOW),
  readPriceLists: (ctx) => readPriceLists(ctx, { entityId: E }, NOW),
  readPricesOnLists: (ctx) => readPricesOnLists(ctx, { itemId: items.pump, entityId: E }, NOW),
  listPriceChanges: (ctx) => listPriceChanges(ctx, { itemId: items.pump }),
  listPrices: (ctx) => listPrices(ctx, { priceListId: lists.aGroup, limit: 1 }),
  listKitPrices: (ctx) => listKitPrices(ctx, { priceListId: lists.aGroup, limit: 1 }),
};
/** These name an item or a list, whose company the rows' own policies ask about. */
const NAME_NO_COMPANY = new Set([
  'readPriceSheet',
  'listPriceChanges',
  'listPrices',
  'listKitPrices',
]);

describe('who reads the prices', () => {
  it('is every person who reads selling prices and their orders’ amounts, one answer for all', async () => {
    const answers = [];
    for (const role of [
      'executive',
      'general_manager',
      'sales_team_lead',
      'tele_caller_cc',
      'tele_caller_lc',
      'store_manager',
      'project_manager',
      'accounts',
    ] as const) {
      const who = await createTestPrincipal(role, role === 'executive' ? [1, 2, 3, 4] : [E]);
      answers.push((await itemsPage(who, { entityId: E })).prices);
      for (const [name, read] of Object.entries(READS)) {
        const answer = JSON.stringify(await asPrincipal(who, read));
        // No answer has a field for what it cost, a supplier or a margin.
        expect(answer, `${role} ${name}`).not.toMatch(/cost|rate|vendor|supplier|margin|purchase/i);
      }
    }
    expect(new Set(answers.map((a) => JSON.stringify(a))).size).toBe(1);
  });

  it('is never the Inventory Manager, whatever the role is granted, nor another role without', async () => {
    // The seeded role reads no price list; one an Executive customised before may still.
    const stock = await createTestPrincipal('inventory_manager', [E]);
    expect(stock.permissions.some((p) => p.key === 'pricing.read')).toBe(false);
    const pricing = { key: 'pricing.read', scope: 'entity' } as const;
    for (const who of [
      stock,
      { ...stock, permissions: [...stock.permissions, pricing] },
      await createTestPrincipal('field_engineer', [E]),
      await createTestPrincipal('hr_admin', [E]),
      await createTestVoicePrincipal('executive', [E]),
    ]) {
      for (const [name, read] of Object.entries(READS)) {
        await expect(asPrincipal(who, read), `${who.roleKey} ${name}`).rejects.toMatchObject({
          code: 'forbidden',
        });
      }
    }
  });

  it('is refused by the database too, on both pools, with no check of the query’s', async () => {
    const stock = await createTestPrincipal('inventory_manager', [E]);
    const granted: Principal = {
      ...stock,
      permissions: [...stock.permissions, { key: 'pricing.read', scope: 'entity' }],
    };
    const agent = principalFor('agent:sizing', [E]);
    const lc = await createTestPrincipal('tele_caller_lc', [E]);
    const asked = (ctx: RequestContext) =>
      ctx.tx.execute(sql`select * from app.price_lists_in_force(${E}::smallint, '2026-11-20')`);
    for (const pool of SWEEP_POOLS) {
      for (const who of [
        granted,
        agent,
        // Not the workers either, given every grant of an Executive.
        { ...principalFor('system:workers', [E]), permissions: exec.permissions },
        await createTestVoicePrincipal('executive', [E]),
        await createTestPrincipal('field_engineer', [E]),
      ]) {
        await expect(asPrincipalOn(who, pool, asked), who.roleKey).rejects.toMatchObject({
          cause: { code: '42501' },
        });
        await expect(
          asPrincipalOn(who, pool, (ctx) => ctx.tx.execute(sql`select app.require_price_reader()`)),
        ).rejects.toMatchObject({ cause: { code: '42501' } });
      }
      expect((await asPrincipalOn(lc, pool, asked)).length).toBeGreaterThanOrEqual(3);
      // A company outside the request is refused, not answered with the group's.
      await expect(
        asPrincipalOn(lc, pool, (ctx) =>
          ctx.tx.execute(sql`select * from app.price_lists_in_force(1::smallint, '2026-11-20')`),
        ),
      ).rejects.toMatchObject({ cause: { code: '42501' } });
    }
  });

  it('is refused in every read by the database alone, were the query to forget its check', async () => {
    const stock = await createTestPrincipal('inventory_manager', [E]);
    const granted: Principal = {
      ...stock,
      permissions: [...stock.permissions, { key: 'pricing.read', scope: 'entity' }],
    };
    own.check = false;
    try {
      for (const [name, read] of Object.entries(READS)) {
        await expect(asPrincipal(granted, read), name).rejects.toMatchObject({
          cause: { code: '42501' },
        });
      }
    } finally {
      own.check = true;
    }
  });

  it('keeps to the companies of the request', async () => {
    const one = await createTestPrincipal('general_manager', [1]);
    for (const [name, read] of Object.entries(READS)) {
      if (NAME_NO_COMPANY.has(name)) continue;
      await expect(asPrincipal(one, read), name).rejects.toMatchObject({ code: 'forbidden' });
    }
  });
});
