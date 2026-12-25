import { newId, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  databaseNow,
  principalFor,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { listHubs } from '../../src/queries/inventory/hubs';
import { readMovements } from '../../src/queries/inventory/reports';
import {
  getSerial,
  getStockCard,
  listStockBalances,
  readStockValuation,
} from '../../src/queries/inventory/stock';
import { stockMove } from '../../src/stock/move';
import { serialOf, stockFixture, type StockFixture } from '../stock/stock-fixture';

afterAll(closeDb);

/**
 * H1's reads (docs/03-roadmap-appendix/phase3.md §6.2): balances by hub, bin and item with free
 * and reserved, an item's stock card, a serial's history, and the valuation for
 * `finance.cost.read` only.
 */

let f: StockFixture;
let exec: Principal;
let manager: Principal;
const serialNo = () => `Q-${f.tag}`;

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  manager = await createTestPrincipal('inventory_manager', [1]);
  f = await stockFixture(exec.id);
  await asPrincipal(exec, ({ tx }) =>
    stockMove(tx, [
      {
        reason: 'adjust_gain',
        entityId: 1,
        itemId: f.cable,
        toBinId: f.binA,
        qty: '10',
        unitCost: '100.0000',
      },
      {
        reason: 'adjust_gain',
        entityId: 1,
        itemId: f.cable,
        toBinId: f.dispatch,
        qty: '2',
        unitCost: '100.0000',
      },
      {
        reason: 'adjust_gain',
        entityId: 1,
        itemId: f.cable,
        toBinId: f.otherBin,
        qty: '4',
        unitCost: '160.0000',
      },
      {
        reason: 'adjust_gain',
        entityId: 1,
        itemId: f.pump,
        toBinId: f.binB,
        qty: '1',
        serialNo: serialNo(),
        unitCost: '5000.0000',
      },
      {
        reason: 'adjust_gain',
        entityId: 2,
        itemId: f.cable,
        toBinId: f.binA,
        qty: '7',
        unitCost: '90.0000',
      },
    ]),
  );
  // Taken out of bin A since: the card shows it first, the valuation counts it out.
  await asPrincipal(exec, ({ tx }) =>
    stockMove(tx, [
      { reason: 'adjust_loss', entityId: 1, itemId: f.cable, fromBinId: f.binA, qty: '1' },
    ]),
  );
});

describe('listStockBalances', () => {
  it('lists the company’s balances by hub, bin and item, with free stock in storage bins only', async () => {
    const page = await asPrincipal(manager, (ctx) =>
      listStockBalances(ctx, { entityId: 1, hubId: f.hub, limit: 50 }),
    );
    const mine = page.items.filter((r) => r.itemId === f.cable || r.itemId === f.pump);
    expect(mine.map((r) => [r.binCode, r.sku, r.onHand, r.free])).toEqual(
      expect.arrayContaining([
        ['A1', `SC-${f.tag}`, '9.000', '9.000'],
        ['DISPATCH', `SC-${f.tag}`, '2.000', null],
        ['B1', `SP-${f.tag}`, '1.000', '1.000'],
      ]),
    );
    // Another company's stock in the same bin is never listed.
    expect(mine.some((r) => r.onHand === '7.000')).toBe(false);
  });

  it('pages by keyset and filters by item, category and the item’s code', async () => {
    const first = await asPrincipal(manager, (ctx) =>
      listStockBalances(ctx, { entityId: 1, itemId: f.cable, limit: 2 }),
    );
    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();
    const second = await asPrincipal(manager, (ctx) =>
      listStockBalances(ctx, {
        entityId: 1,
        itemId: f.cable,
        limit: 2,
        cursor: first.nextCursor ?? undefined,
      }),
    );
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
    const ids = [...first.items, ...second.items].map((r) => r.binId);
    expect(new Set(ids).size).toBe(3);
    const bySku = await asPrincipal(manager, (ctx) =>
      listStockBalances(ctx, { entityId: 1, search: `sp-${f.tag}`, limit: 10 }),
    );
    expect(bySku.items.map((r) => r.itemId)).toEqual([f.pump]);
    const pumps = await asPrincipal(manager, (ctx) =>
      listStockBalances(ctx, { entityId: 1, hubId: f.hub, category: 'pump', limit: 50 }),
    );
    expect(pumps.items.every((r) => r.category === 'pump')).toBe(true);
  });

  it('is refused without inventory.stock.read for the company, and for another company', async () => {
    await expect(
      asPrincipal(principalFor('tele_caller_cc', [1]), (ctx) =>
        listStockBalances(ctx, { entityId: 1 }),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      asPrincipal(principalFor('field_engineer', [1]), (ctx) =>
        listStockBalances(ctx, { entityId: 1 }),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      asPrincipal(manager, (ctx) => listStockBalances(ctx, { entityId: 2 })),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('getStockCard and getSerial', () => {
  it('shows what each hub holds and the movements newest first, without a cost', async () => {
    const card = await asPrincipal(manager, (ctx) =>
      getStockCard(ctx, { entityId: 1, itemId: f.cable }),
    );
    expect(card.byHub.map((h) => [h.hubCode, h.onHand])).toEqual(
      [
        [`H${f.tag}`, '11.000'],
        [`O${f.tag}`, '4.000'],
      ].sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    );
    expect(card.movements[0]).toMatchObject({
      reason: 'adjust_loss',
      qty: '1.000',
      reversible: true,
    });
    expect(card.movements[0]?.from).toMatchObject({ code: 'A1', hubCode: `H${f.tag}` });
    expect(JSON.stringify(card)).not.toMatch(/cost|100\.0000/i);
    const inHub = await asPrincipal(manager, (ctx) =>
      getStockCard(ctx, { entityId: 1, itemId: f.cable, hubId: f.otherHub }),
    );
    expect(inHub.movements).toHaveLength(1);
    // A General Manager reads it and may reverse nothing.
    const gm = await asPrincipal(principalFor('general_manager', [1]), (ctx) =>
      getStockCard(ctx, { entityId: 1, itemId: f.cable }),
    );
    expect(gm.movements.every((m) => !m.reversible)).toBe(true);
  });

  it('pages movements made in the same microsecond across a page boundary, each once', async () => {
    // Five movements of the fixture's own unmoved item at one instant, with microseconds a
    // millisecond cannot hold, read two at a time, so pages end inside the group.
    const made = Array.from({ length: 5 }, () => newId());
    const batch = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        for (const id of made) {
          await tx`insert into stock_movements (id, entity_id, item_id, to_bin_id, qty, reason,
                                                batch_id, moved_at, moved_by)
                   values (${id}, 1, ${f.inactive}, ${f.binA}, 1, 'adjust_gain', ${batch},
                           '2031-04-05T06:07:08.123456Z', ${exec.id})`;
        }
      }),
    );
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 6; page++) {
      const card = await asPrincipal(manager, (ctx) =>
        getStockCard(ctx, { entityId: 1, itemId: f.inactive, limit: 2, cursor }),
      );
      seen.push(...card.movements.map((m) => m.id));
      if (card.nextCursor === null) break;
      cursor = card.nextCursor;
    }
    expect(new Set(seen).size).toBe(seen.length);
    expect([...seen].sort()).toEqual([...made].sort());
  });

  it('shows a serial where it is, with its history', async () => {
    const serial = await serialOf(f.pump, serialNo());
    const read = await asPrincipal(manager, (ctx) =>
      getSerial(ctx, { entityId: 1, serialId: serial?.id ?? '' }),
    );
    expect(read).toMatchObject({ serialNo: serialNo(), state: 'in_stock', bin: { code: 'B1' } });
    expect(read.movements).toHaveLength(1);
    await expect(
      asPrincipal(principalFor('inventory_manager', [2]), (ctx) =>
        getSerial(ctx, { entityId: 2, serialId: serial?.id ?? '' }),
      ),
    ).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('two movements of one batch', () => {
  /** Every id of a list read a page at a time, in the order listed. */
  async function pages(
    read: (cursor?: string) => Promise<{ ids: string[]; next: string | null }>,
  ): Promise<string[]> {
    const ids: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 500; page += 1) {
      const answer = await read(cursor);
      ids.push(...answer.ids);
      if (answer.next === null) return ids;
      cursor = answer.next;
    }
    throw new Error('the list never ended');
  }

  it('list newest first in the order given, on the card, the history and the report, across a page’s edge', async () => {
    // One serial moved to and fro 40 times in one batch: every movement carries one time, and many
    // of their ids are made in one millisecond.
    const no = `QB-${f.tag}`;
    await asPrincipal(exec, ({ tx }) =>
      stockMove(tx, [
        {
          reason: 'adjust_gain',
          entityId: 1,
          itemId: f.pump,
          toBinId: f.binA,
          qty: '1',
          serialNo: no,
          unitCost: '5000.0000',
        },
      ]),
    );
    const serial = await serialOf(f.pump, no);
    const given = await asPrincipal(exec, ({ tx }) =>
      stockMove(
        tx,
        Array.from({ length: 40 }, (_, i) => ({
          reason: 'transfer' as const,
          entityId: 1,
          itemId: f.pump,
          serialId: serial?.id ?? '',
          fromBinId: i % 2 === 0 ? f.binA : f.binB,
          toBinId: i % 2 === 0 ? f.binB : f.binA,
          qty: '1',
        })),
      ),
    );
    const newestFirst = [...given].reverse();
    const ours = (ids: readonly string[]) => ids.filter((id) => given.includes(id));

    const history = await asPrincipal(manager, (ctx) =>
      getSerial(ctx, { entityId: 1, serialId: serial?.id ?? '' }),
    );
    expect(ours(history.movements.map((m) => m.id))).toEqual(newestFirst);
    // The 40th movement put it back in A1, and its newest line says so.
    expect(history.bin?.code).toBe('A1');
    expect(history.movements[0]?.to?.code).toBe('A1');

    // The batch carries one time, so its day is the report's period.
    const day = istCalendarDate(new Date(history.movements[0]?.movedAt ?? 0));
    // Seven at a time, so pages end inside the batch.
    const card = await pages((cursor) =>
      asPrincipal(manager, async (ctx) => {
        const page = await getStockCard(ctx, { entityId: 1, itemId: f.pump, limit: 7, cursor });
        return { ids: page.movements.map((m) => m.id), next: page.nextCursor };
      }),
    );
    expect(ours(card)).toEqual(newestFirst);
    const report = await pages((cursor) =>
      asPrincipal(manager, async (ctx) => {
        const page = await readMovements(ctx, {
          entityId: 1,
          from: day,
          to: day,
          reason: 'transfer',
          limit: 7,
          cursor,
        });
        if (page.view !== 'movements') throw new Error('the report answered its reasons');
        return { ids: page.rows.map((m) => m.id), next: page.nextCursor };
      }),
    );
    expect(ours(report)).toEqual(newestFirst);
  });
});

describe('readStockValuation', () => {
  it('values each hub and category from the movements’ costs, for finance.cost.read only', async () => {
    const today = istCalendarDate(await databaseNow());
    const accounts = principalFor('accounts', [1]);
    const valuation = await asPrincipal(accounts, (ctx) =>
      readStockValuation(ctx, { entityId: 1, asOf: today }),
    );
    const hub = valuation.rows.find((r) => r.hubId === f.hub && r.category === 'cable');
    // 12 in at 100 and, in the other hub, 4 at 160: the company's average is 115, so the one
    // taken out leaves at 115 (the average is per company and item, question 2 (a)).
    expect(hub).toMatchObject({ qty: '11.000', value: '1085.00', avgCost: '98.6364' });
    const other = valuation.rows.find((r) => r.hubId === f.otherHub && r.category === 'cable');
    expect(other).toMatchObject({ qty: '4.000', value: '640.00' });
    // Yesterday held none of it.
    const before = await asPrincipal(accounts, (ctx) =>
      readStockValuation(ctx, { entityId: 1, asOf: '2020-01-01' }),
    );
    expect(before.rows.find((r) => r.hubId === f.hub)).toBeUndefined();
    for (const roleKey of ['inventory_manager', 'general_manager', 'store_manager'] as const) {
      await expect(
        asPrincipal(principalFor(roleKey, [1]), (ctx) =>
          readStockValuation(ctx, { entityId: 1, asOf: today }),
        ),
      ).rejects.toMatchObject({ code: 'forbidden' });
    }
  });
});

describe('listHubs', () => {
  it('lists hubs with their bins for any holder of inventory.stock.read, archived ones on request', async () => {
    const field = await asPrincipal(principalFor('field_engineer', [1]), (ctx) =>
      listHubs(ctx, {}),
    );
    const hub = field.hubs.find((h) => h.id === f.hub);
    expect(hub?.bins.map((b) => b.code)).toEqual(['A1', 'B1', 'DISPATCH', 'RECEIVING']);
    const all = await asPrincipal(manager, (ctx) => listHubs(ctx, { includeArchived: true }));
    expect(all.hubs.find((h) => h.id === f.hub)?.bins.map((b) => b.code)).toContain('Z9');
    await expect(
      asPrincipal(principalFor('tele_caller_cc', [1]), (ctx) => listHubs(ctx, {})),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});
