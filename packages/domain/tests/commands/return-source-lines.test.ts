import { newId, type Principal, type ReturnChangedDto } from '@shakti/contracts';
import { asMigrator, asPrincipal, closeDb, createTestPrincipal } from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cancelReturn, createReturn } from '../../src/commands/inventory/returns';
import { logSurplus } from '../../src/commands/inventory/surplus';
import { readReturnSource } from '../../src/queries/inventory/returns';
import { reservationFixture } from '../stock/reservation-fixture';
import { deliveredOrder, freshItem, type ReturnsWorld, run } from '../stock/returns-fixture';
import { stockFixture } from '../stock/stock-fixture';

// One item on two lines of a delivery (vs-returns): what the forms of a return and of leftovers
// offer over the item's lines is what the commands take, no more and no less.

const E = 1;
let exec: Principal;
let w: ReturnsWorld;
let seq = 0;

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  const s = await stockFixture(exec.id);
  const [quarantine, surplus] = [newId(), newId()];
  await asMigrator(
    (m) => m`insert into bins (id, warehouse_id, code, kind, created_by) values
      (${quarantine}, ${s.hub}, 'Q1', 'quarantine', ${exec.id}),
      (${surplus}, ${s.hub}, 'S1', 'surplus', ${exec.id})`,
  );
  const manager = await createTestPrincipal('inventory_manager', [E]);
  const lc = await createTestPrincipal('tele_caller_lc', [E]);
  const f = await reservationFixture(E, lc.id, '302194');
  w = { E, s, f, quarantine, surplus, manager, lc, exec, checker: manager, vendor: newId() };
});

afterAll(async () => {
  await asMigrator(
    (m) => m`update items set archived_at = now()
              where archived_at is null and sku like ${`RT-${w.f.tag}-%`}`,
  );
  await closeDb();
});

const source = async (dispatchId: string) =>
  (
    await asPrincipal(w.manager, (ctx) =>
      readReturnSource(ctx, { entityId: E, kind: 'customer', dispatchId }),
    )
  ).lines;

type Asked = { qty: string } | { serialNos: readonly string[] };

const create = (dispatchId: string, lines: readonly ({ sourceLineId: string } & Asked)[]) =>
  run<ReturnChangedDto>(w.manager, createReturn, {
    entityId: E,
    kind: 'customer',
    dispatchId,
    reason: 'The wrong size was sent',
    lines,
  });

const log = (dispatchId: string, itemId: string, asked: Asked) =>
  run(w.manager, logSurplus, {
    entityId: E,
    source: 'dispatch',
    dispatchId,
    lines: [{ itemId, ...asked }],
  });

describe('an item on two lines of a delivery', () => {
  it('offers over its lines what is left of it, and the command takes just that', async () => {
    const item = await freshItem(w);
    const other = await freshItem(w);
    const { dispatchId } = await deliveredOrder(w, [
      { itemId: item, qty: '5', unitCost: '10.00' },
      { itemId: other, qty: '3', unitCost: '10.00' },
      { itemId: item, qty: '5', unitCost: '10.00' },
    ]);
    expect((await source(dispatchId)).map((l) => l.available)).toEqual(['5.000', '3.000', '5.000']);
    await log(dispatchId, item, { qty: '8' });

    const lines = await source(dispatchId);
    expect(lines.map((l) => l.available)).toEqual(['2.000', '3.000', '0.000']);
    const [first, , last] = lines;
    // More than is offered is refused, on the line, on the other, and as leftovers.
    await expect(
      create(dispatchId, [
        { sourceLineId: first?.sourceLineId ?? '', qty: '2' },
        { sourceLineId: last?.sourceLineId ?? '', qty: '1' },
      ]),
    ).rejects.toThrow();
    await expect(log(dispatchId, item, { qty: '3' })).rejects.toThrow();
    // What is offered is taken, and nothing of the item is offered after it.
    const made = await create(dispatchId, [
      { sourceLineId: first?.sourceLineId ?? '', qty: '2.000' },
    ]);
    expect((await source(dispatchId)).map((l) => l.available)).toEqual(['0.000', '3.000', '0.000']);
    await run(w.manager, cancelReturn, {
      entityId: E,
      returnId: made.returnId,
      kind: 'customer',
      reason: 'The customer keeps it',
    });
    await log(dispatchId, item, { qty: '2' });
    expect((await source(dispatchId)).map((l) => l.available)).toEqual(['0.000', '3.000', '0.000']);
  });

  it('counts a numbered product by the numbers still with the customer', async () => {
    const pump = await freshItem(w, true);
    const nos = Array.from({ length: 6 }, () => `SL-${w.f.tag}-${String((seq += 1))}`);
    const { dispatchId } = await deliveredOrder(w, [
      { itemId: pump, qty: '3', unitCost: '10.00', serialNos: nos.slice(0, 3) },
      { itemId: pump, qty: '3', unitCost: '10.00', serialNos: nos.slice(3) },
    ]);
    const before = await source(dispatchId);
    expect(before.map((l) => l.available)).toEqual(['3.000', '3.000']);
    // Two of the first line's are logged as left over: they are with the customer no more.
    await log(dispatchId, pump, { serialNos: (before[0]?.serials ?? []).slice(0, 2) });
    const lines = await source(dispatchId);
    for (const line of lines) expect(Number(line.available)).toBe(line.serials.length);
    expect(lines.map((l) => l.serials.length)).toEqual([1, 3]);
    // Every number offered comes back.
    await create(
      dispatchId,
      lines.map((l) => ({ sourceLineId: l.sourceLineId, serialNos: l.serials })),
    );
    expect((await source(dispatchId)).map((l) => l.available)).toEqual(['0.000', '0.000']);
  });
});
