import { newId, type Principal, type ReceiptsToPutAwayDto } from '@shakti/contracts';
import { asMigrator, asPrincipal, closeDb, createTestPrincipal } from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { executeCommand } from '../../src/command/execute';
import { putAwayReceipt } from '../../src/commands/inventory/put-away';
import { reverseStock, transferStock } from '../../src/commands/inventory/stock';
import { listReceiptsToPutAway } from '../../src/queries/inventory/put-away';
import { readInventoryHome } from '../../src/queries/inventory/home';
import { listStockItems } from '../../src/queries/inventory/stock-lists';
import { stockMove } from '../../src/stock/move';
import { heldCommand, meets } from '../held-command';
import { balanceOf, reservationFixture } from '../stock/reservation-fixture';
import {
  freshItem,
  ledgerMismatches,
  receivedOrder,
  run,
  serialOf,
  type ReturnsWorld,
} from '../stock/returns-fixture';
import { stockFixture } from '../stock/stock-fixture';

afterAll(closeDb);

/**
 * Received goods onto their shelves (W8, docs/runs/phase7/fu-goods-and-money.md point 6): what of
 * a receipt still stands in receiving, and one press that moves all of it by the ledger's own
 * movements, once, also on a second press and with two people at one receipt.
 */

const E = 2;
let w: ReturnsWorld;
let store: Principal;
let gm: Principal;
let managerOther: Principal;
let second: Principal;

const read = (who: Principal, purchaseOrderId?: string): Promise<ReceiptsToPutAwayDto> =>
  asPrincipal(who, (ctx) =>
    listReceiptsToPutAway(ctx, {
      entityId: E,
      ...(purchaseOrderId === undefined ? {} : { purchaseOrderId }),
    }),
  );

/** The one receipt of a purchase order that waits, as the page shows it. */
async function waiting(poId: string) {
  const { receipts } = await read(w.manager, poId);
  expect(receipts).toHaveLength(1);
  const [receipt] = receipts;
  if (receipt === undefined) throw new Error('no receipt waits');
  return receipt;
}

type Waiting = Awaited<ReturnType<typeof waiting>>;

/** What the page sends for a receipt: each line as it stands, on the shelf chosen for it. */
const pressOf = (receipt: Waiting, shelf: string) => ({
  entityId: E,
  receiptId: receipt.receiptId,
  lines: receipt.lines.map((line) => ({
    receiptLineId: line.receiptLineId,
    qty: line.qty,
    binId: line.shelfId ?? shelf,
  })),
});

const intoReceiving = (itemId: string, qty: string, serialNos?: readonly string[]) => ({
  itemId,
  qty,
  rate: '100.0000',
  binId: w.s.receiving,
  ...(serialNos === undefined ? {} : { serialNos }),
});

const onHand = async (binId: string, itemId: string) => (await balanceOf(E, binId, itemId)).onHand;

const refusal = (reason: string) => ({ details: { reason } });

let serialSeq = 0;
const serials = (n: number) =>
  Array.from({ length: n }, () => `PA-${w.f.tag}-${String((serialSeq += 1))}`);

beforeAll(async () => {
  const exec = await createTestPrincipal('executive');
  const manager = await createTestPrincipal('inventory_manager', [E]);
  second = await createTestPrincipal('inventory_manager', [E]);
  const lc = await createTestPrincipal('tele_caller_lc', [E]);
  store = await createTestPrincipal('store_manager', [E]);
  gm = await createTestPrincipal('general_manager', [E]);
  managerOther = await createTestPrincipal('inventory_manager', [3]);
  const s = await stockFixture(exec.id);
  const f = await reservationFixture(E, lc.id, '302044');
  const vendor = newId();
  await asMigrator(
    (m) => m`insert into vendors (id, name, state_code, created_by)
      values (${vendor}, ${`Put away vendor ${f.tag}`}, '08', ${exec.id})`,
  );
  w = { E, s, f, quarantine: '', surplus: '', manager, lc, exec, checker: second, vendor };
});

afterAll(async () => {
  await asMigrator(
    (m) => m`update items set archived_at = now()
              where archived_at is null and sku like ${`RT-${w.f.tag}-%`}`,
  );
});

describe('one press for a whole receipt', () => {
  it('moves every line to its shelf by the movements a move by hand writes, once', async () => {
    const [cable, pump] = [await freshItem(w), await freshItem(w, true)];
    const [a = '', b = ''] = serials(2);
    // The cable stands on shelf B already, so that shelf is offered; the pump on none.
    await asPrincipal(w.exec, ({ tx }) =>
      stockMove(tx, [
        {
          reason: 'adjust_gain',
          entityId: E,
          itemId: cable,
          toBinId: w.s.binB,
          qty: '1',
          unitCost: '100',
        },
      ]),
    );
    const { poId } = await receivedOrder(w, [
      intoReceiving(cable, '8'),
      intoReceiving(pump, '2', [a, b]),
    ]);
    const receipt = await waiting(poId);
    expect(receipt.lines.map((l) => [l.itemId, l.qty, l.shelfId])).toEqual([
      [cable, '8.000', w.s.binB],
      [pump, '2.000', null],
    ]);
    expect(receipt.shelves.map((shelf) => shelf.id).sort()).toEqual([w.s.binA, w.s.binB].sort());

    const press = pressOf(receipt, w.s.binA);
    const { movementIds } = await run<{ movementIds: string[] }>(w.manager, putAwayReceipt, press);
    expect(movementIds).toHaveLength(3);
    const moved = await asMigrator(
      (m) => m<{ reason: string; from: string; to: string; qty: string; ref: string }[]>`
        select reason, from_bin_id as "from", to_bin_id as "to", qty::text as qty, ref_type as ref
          from stock_movements where id = any (${movementIds}) order by qty desc`,
    );
    expect(moved.map((m) => m.reason)).toEqual(['transfer', 'transfer', 'transfer']);
    expect(moved[0]).toMatchObject({ from: w.s.receiving, to: w.s.binB, qty: '8.000' });
    expect(await onHand(w.s.receiving, cable)).toBe('0.000');
    expect(await onHand(w.s.binB, cable)).toBe('9.000');
    for (const no of [a, b]) {
      expect(await serialOf(pump, no)).toMatchObject({ state: 'in_stock', binId: w.s.binA });
    }
    // Pressed again it moves nothing, and nothing waits any more.
    await expect(run(w.manager, putAwayReceipt, press)).rejects.toMatchObject({
      code: 'conflict',
      ...refusal('receipt_nothing_to_put_away'),
    });
    expect((await read(w.manager, poId)).receipts).toEqual([]);
    for (const item of [cable, pump]) expect(await ledgerMismatches(E, item)).toEqual([]);
    // A row in the audit trail for each movement, and no cost in any.
    const [audited] = await asMigrator(
      (m) => m<{ n: number; costs: number }[]>`
        select count(*)::int as n, count(*) filter (where after_json::text ~* 'cost|rate')::int as costs
          from audit_logs where aggregate_type = 'stock_movement' and aggregate_id = any (${movementIds})`,
    );
    expect(audited).toEqual({ n: 3, costs: 0 });
  });

  it('answers a repeated press with one key as the first', async () => {
    const item = await freshItem(w);
    const { poId } = await receivedOrder(w, [intoReceiving(item, '3')]);
    const press = pressOf(await waiting(poId), w.s.binA);
    const idempotencyKey = newId();
    const first = await executeCommand(w.manager, {}, putAwayReceipt, press, { idempotencyKey });
    expect(await executeCommand(w.manager, {}, putAwayReceipt, press, { idempotencyKey })).toEqual(
      first,
    );
    expect(await onHand(w.s.binA, item)).toBe('3.000');
  });

  it('is done once by two people at once, whoever is first', async () => {
    for (const [first, then] of [
      [w.manager, second],
      [second, w.manager],
    ] as const) {
      const [cable, pump] = [await freshItem(w), await freshItem(w, true)];
      const { poId } = await receivedOrder(w, [
        intoReceiving(cable, '5'),
        intoReceiving(pump, '1', serials(1)),
      ]);
      const press = pressOf(await waiting(poId), w.s.binA);
      const met = await meets(await heldCommand(first, putAwayReceipt, press), () =>
        executeCommand(then, {}, putAwayReceipt, { ...press }),
      );
      expect(met).toMatchObject({ waited: true, refused: 'receipt_nothing_to_put_away' });
      expect(await onHand(w.s.binA, cable)).toBe('5.000');
      expect(await onHand(w.s.receiving, cable)).toBe('0.000');
    }
  });

  it('and a move by hand at once never take a bin below nothing, in both orders', async () => {
    for (const handFirst of [true, false]) {
      const item = await freshItem(w);
      const { poId } = await receivedOrder(w, [intoReceiving(item, '5')]);
      const press = pressOf(await waiting(poId), w.s.binA);
      const byHand = {
        entityId: E,
        itemId: item,
        fromBinId: w.s.receiving,
        toBinId: w.s.binB,
        qty: '2',
      };
      const met = handFirst
        ? await meets(await heldCommand(second, transferStock, byHand), () =>
            executeCommand(w.manager, {}, putAwayReceipt, press),
          )
        : await meets(await heldCommand(w.manager, putAwayReceipt, press), () =>
            executeCommand(second, {}, transferStock, byHand),
          );
      expect(met).toMatchObject({ waited: true, refused: 'stock_insufficient' });
      const [receiving, a, b] = [
        await onHand(w.s.receiving, item),
        await onHand(w.s.binA, item),
        await onHand(w.s.binB, item),
      ];
      expect([receiving, a, b]).toEqual(
        handFirst ? ['3.000', '0.000', '2.000'] : ['0.000', '5.000', '0.000'],
      );
      // What the hand left waits still, and the page read again puts away exactly that.
      if (handFirst) {
        const left = await waiting(poId);
        expect(left.lines.map((l) => l.qty)).toEqual(['3.000']);
        await run(w.manager, putAwayReceipt, pressOf(left, w.s.binA));
      }
      expect(await onHand(w.s.receiving, item)).toBe('0.000');
      expect(await ledgerMismatches(E, item)).toEqual([]);
    }
  });

  it('moves all of it or nothing', async () => {
    const [cable, pipe] = [await freshItem(w), await freshItem(w)];
    const { poId } = await receivedOrder(w, [intoReceiving(cable, '4'), intoReceiving(pipe, '6')]);
    const receipt = await waiting(poId);
    const press = pressOf(receipt, w.s.binA);
    const [first, last] = press.lines;
    if (!first || !last) throw new Error('two lines were received');
    const archived = newId();
    await asMigrator(
      (m) => m`insert into bins (id, warehouse_id, code, kind, created_by, archived_at)
        values (${archived}, ${w.s.hub}, 'OLD-1', 'storage', ${w.exec.id}, now())`,
    );
    for (const [lines, reason] of [
      [[first, { ...last, qty: '7.000' }], 'receipt_put_away_changed'],
      [[first, { ...last, receiptLineId: newId() }], 'receipt_put_away_changed'],
      // Not a shelf, one of another hub, and one no longer in use.
      [[first, { ...last, binId: w.s.dispatch }], 'receipt_shelf_unusable'],
      [[first, { ...last, binId: w.s.otherBin }], 'receipt_shelf_unusable'],
      [[first, { ...last, binId: archived }], 'receipt_shelf_unusable'],
    ] as const) {
      await expect(run(w.manager, putAwayReceipt, { ...press, lines })).rejects.toMatchObject(
        refusal(reason),
      );
    }
    expect(await onHand(w.s.receiving, cable)).toBe('4.000');
    expect(await onHand(w.s.receiving, pipe)).toBe('6.000');
  });

  it('is refused without the grant, in another company, and of a receipt of another company', async () => {
    const item = await freshItem(w);
    const { poId } = await receivedOrder(w, [intoReceiving(item, '1')]);
    const press = pressOf(await waiting(poId), w.s.binA);
    for (const who of [store, gm]) {
      await expect(run(who, putAwayReceipt, press)).rejects.toMatchObject({ code: 'forbidden' });
    }
    await expect(run(managerOther, putAwayReceipt, press)).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(
      run(managerOther, putAwayReceipt, { ...press, entityId: 3 }),
    ).rejects.toMatchObject(refusal('receipt_nothing_to_put_away'));
    expect(await onHand(w.s.receiving, item)).toBe('1.000');
  });
});

describe('what of a receipt still stands in receiving', () => {
  it('counts the newest goods of a bin first, so receipts long put away do not come back', async () => {
    const item = await freshItem(w);
    const old = await receivedOrder(w, [intoReceiving(item, '8')]);
    const byHand = (qty: string) =>
      run(w.manager, transferStock, {
        entityId: E,
        itemId: item,
        fromBinId: w.s.receiving,
        toBinId: w.s.binA,
        qty,
      });
    // The old one was moved by hand, as it was before this button was there.
    await byHand('8');
    expect((await read(w.manager, old.poId)).receipts).toEqual([]);
    const fresh = await receivedOrder(w, [intoReceiving(item, '5')]);
    expect((await read(w.manager, old.poId)).receipts).toEqual([]);
    expect((await waiting(fresh.poId)).lines.map((l) => l.qty)).toEqual(['5.000']);
    // Two that wait: the newer put away first leaves the older whole.
    const third = await receivedOrder(w, [intoReceiving(item, '2')]);
    await run(w.manager, putAwayReceipt, pressOf(await waiting(third.poId), w.s.binA));
    expect((await read(w.manager, third.poId)).receipts).toEqual([]);
    const left = await waiting(fresh.poId);
    expect(left.lines.map((l) => [l.qty, l.shelfId])).toEqual([['5.000', w.s.binA]]);
    await run(w.manager, putAwayReceipt, pressOf(left, w.s.binA));
    expect(await onHand(w.s.receiving, item)).toBe('0.000');
  });

  it('waits again when its put-away is reversed, and never counts goods that came another way', async () => {
    const item = await freshItem(w);
    const { poId } = await receivedOrder(w, [intoReceiving(item, '4')]);
    const receipt = await waiting(poId);
    const { movementIds } = await run<{ movementIds: string[] }>(
      w.manager,
      putAwayReceipt,
      pressOf(receipt, w.s.binA),
    );
    // Three come into receiving by another way: they are the item's to move, not this receipt's.
    await asPrincipal(w.exec, ({ tx }) =>
      stockMove(tx, [
        {
          reason: 'adjust_gain',
          entityId: E,
          itemId: item,
          toBinId: w.s.receiving,
          qty: '3',
          unitCost: '100',
        },
      ]),
    );
    expect((await read(w.manager, poId)).receipts).toEqual([]);
    await run(w.manager, reverseStock, { entityId: E, movementId: movementIds[0] });
    expect((await waiting(poId)).lines.map((l) => l.qty)).toEqual(['4.000']);
  });

  it('is the figure of the overview and the list it opens, item by item', async () => {
    const [one, two] = [await freshItem(w), await freshItem(w)];
    const listed = async (who: Principal) => {
      const ids: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await asPrincipal(who, (ctx) =>
          listStockItems(ctx, {
            entityId: E,
            only: 'to_put_away',
            limit: 100,
            ...(cursor === undefined ? {} : { cursor }),
          }),
        );
        ids.push(...page.items.map((row) => row.itemId));
        cursor = page.nextCursor ?? undefined;
      } while (cursor !== undefined);
      return ids;
    };
    const figure = async (who: Principal) =>
      (
        await asPrincipal(who, (ctx) =>
          readInventoryHome(ctx, { entityId: E, figures: ['toPutAway'] }),
        )
      ).figures.toPutAway;
    const { poId } = await receivedOrder(w, [intoReceiving(one, '1'), intoReceiving(two, '1')]);
    // A Store Manager may not move stock and sees what waits all the same.
    for (const who of [w.manager, store]) {
      const items = await listed(who);
      expect(items).toEqual(expect.arrayContaining([one, two]));
      expect(await figure(who)).toBe(items.length);
    }
    await run(w.manager, putAwayReceipt, pressOf(await waiting(poId), w.s.binA));
    const after = await listed(w.manager);
    expect(after).not.toContain(one);
    expect(await figure(w.manager)).toBe(after.length);
  });

  it('is read with inventory.stock.read, in the company, and holds no rate or cost', async () => {
    const item = await freshItem(w);
    const { poId } = await receivedOrder(w, [intoReceiving(item, '1')]);
    const answer = await read(store, poId);
    expect(answer.receipts).toHaveLength(1);
    expect(JSON.stringify(answer)).not.toMatch(/rate|cost|price|100\.00/i);
    await expect(read(w.lc, poId)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(read(managerOther, poId)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('names the newest receipts first', async () => {
    const { receipts } = await read(w.manager);
    const days = receipts.map((r) => r.receivedAt);
    expect(days.length).toBeGreaterThan(1);
    expect(days).toEqual([...days].sort().reverse());
  });
});
