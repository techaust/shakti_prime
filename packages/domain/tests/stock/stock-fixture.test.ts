import { newId, type Principal } from '@shakti/contracts';
import { asMigrator, asPrincipal, closeDb, createTestPrincipal } from '@shakti/db/testing';
import { afterAll, describe, expect, it } from 'vitest';
import { stockMove } from '../../src/stock/move';
import { removeStockFixtures, stockFixture, type StockFixture } from './stock-fixture';

afterAll(closeDb);

/** How many rows of the fixture, and of what was put in its hubs, each table still holds. */
async function left(f: StockFixture): Promise<Record<string, number>> {
  const hubs = [f.hub, f.otherHub, f.transitHub];
  const items = [f.cable, f.pump, f.inactive, f.archived];
  const [row] = await asMigrator(
    (m) => m<Record<string, number>[]>`
      select (select count(*)::int from warehouses where id = any(${hubs}::uuid[])) as hubs,
             (select count(*)::int from bins where warehouse_id = any(${hubs}::uuid[])) as bins,
             (select count(*)::int from items where id = any(${items}::uuid[])) as items,
             (select count(*)::int from stock_movements where item_id = any(${items}::uuid[])) as movements,
             (select count(*)::int from stock_balances where item_id = any(${items}::uuid[])) as balances,
             (select count(*)::int from serials where item_id = any(${items}::uuid[])) as serials,
             (select count(*)::int from item_costs where item_id = any(${items}::uuid[])) as costs`,
  );
  return row ?? {};
}

const stocked = (exec: Principal, f: StockFixture) =>
  asPrincipal(exec, ({ tx }) =>
    stockMove(tx, [
      {
        reason: 'adjust_gain',
        entityId: 1,
        itemId: f.cable,
        toBinId: f.binA,
        qty: '5',
        unitCost: '10.00',
      },
      {
        reason: 'adjust_gain',
        entityId: 1,
        itemId: f.pump,
        toBinId: f.otherBin,
        qty: '1',
        unitCost: '100.00',
        serialNo: `CLEAN-${f.tag}`,
      },
    ]),
  );

describe('removeStockFixtures', () => {
  it('removes the hubs and bins with all that was put in them, and the items', async () => {
    const exec = await createTestPrincipal('executive');
    const f = await stockFixture(exec.id);
    await stocked(exec, f);
    expect(await left(f)).toEqual({
      hubs: 3,
      bins: 7,
      items: 4,
      movements: 2,
      balances: 2,
      serials: 1,
      costs: 2,
    });
    await removeStockFixtures();
    expect(await left(f)).toEqual({
      hubs: 0,
      bins: 0,
      items: 0,
      movements: 0,
      balances: 0,
      serials: 0,
      costs: 0,
    });
  });

  it('keeps an item another record names, archived, and touches no other hub', async () => {
    const exec = await createTestPrincipal('executive');
    const f = await stockFixture(exec.id);
    await stocked(exec, f);
    const [hub, vendor, quote] = [newId(), newId(), newId()];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
          values (${hub}, ${`K${f.tag}`}, ${`Kept hub ${f.tag}`}, 'godown', '08', '302001', ${exec.id})`;
        await tx`insert into vendors (id, name, created_by) values (${vendor}, ${`Kept vendor ${f.tag}`}, ${exec.id})`;
        await tx`insert into vendor_quotes (id, purchase_unit, unit_factor, vendor_id, item_id, rate, valid_from, valid_until, recorded_by)
          values (${quote}, 'metre', 1, ${vendor}, ${f.cable}, 1.00, '2090-01-01', '2090-01-31', ${exec.id})`;
      }),
    );
    try {
      await removeStockFixtures();
      expect(await left(f)).toMatchObject({ hubs: 0, bins: 0, items: 1, movements: 0 });
      const [row] = await asMigrator(
        (m) => m<{ hubs: number; archived: boolean }[]>`
          select (select count(*)::int from warehouses where id = ${hub}) as hubs,
                 (select archived_at is not null from items where id = ${f.cable}) as archived`,
      );
      expect(row).toEqual({ hubs: 1, archived: true });
    } finally {
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`delete from vendor_quotes where id = ${quote}`;
          await tx`delete from vendors where id = ${vendor}`;
          await tx`delete from warehouses where id = ${hub}`;
          await tx`delete from item_costs where item_id = ${f.cable}`;
          await tx`delete from items where id = ${f.cable}`;
        }),
      );
    }
  });
});
