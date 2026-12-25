import { newId, type Principal, type StaffRoleKey } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipalOn,
  closeDb,
  createTestPrincipal,
  createTestUser,
  principalFor,
  SWEEP_POOLS,
  testTag,
} from '@shakti/db/testing';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  principalForAll,
  principalForEntity,
  type UserAccess,
} from '../../src/auth/resolve-principal';
import { startStockCount } from '../../src/commands/inventory/counts';
import { listCountWork, readCountDifferences } from '../../src/queries/inventory/count-work';
import { listDispatchWork, readDispatchTabs } from '../../src/queries/inventory/dispatch-work';
import { readInventoryHome } from '../../src/queries/inventory/home';
import { readMovements, readStockOnHand } from '../../src/queries/inventory/reports';
import { getStockCard, readItemValue } from '../../src/queries/inventory/stock';
import { listRunningLow, listStockItems } from '../../src/queries/inventory/stock-lists';
import { listItemVendorRates } from '../../src/queries/procurement/vendor-queries';
import { run } from '../stock/returns-fixture';
import { stockFixture, type StockFixture } from '../stock/stock-fixture';
import { namedItem, reorderLevel, stockIn, vendorNamed } from '../stock/work-fixture';

// A person with one role in one company and another in the next, on the reads of the stock,
// dispatch and stock count screens (vs-stock): over all their companies they are told nothing of a
// company that their role there may not read. A right counts over several companies only when every
// role holds it, so it can never open too much; counting stock is the one right that also hides
// (the count is blind), and it hides in the company where the person counts whatever their other
// roles hold. The principals are worked out by the session's own functions, on both pools. The four
// tables a count hides (balances, movements, serial numbers, holds) are also read as they are, each
// under its own policy.

const [ONE, TWO] = [1, 2];
const TAG = testTag(8).toUpperCase();

let exec: Principal;
let hub: StockFixture;
let low = '';
let held = '';
let vendor = '';

interface TwoRoles {
  /** With All companies chosen. */
  all: Principal;
  /** In one company, as a read that names it runs. */
  in: (entityId: number) => Principal;
}

async function person(one: StaffRoleKey, two: StaffRoleKey): Promise<TwoRoles> {
  const roles = [
    { entityId: ONE, roleKey: one },
    { entityId: TWO, roleKey: two },
  ];
  const user = await createTestUser(roles);
  const access: UserAccess = {
    status: 'active',
    theme: 'system',
    contrast: 'standard',
    name: 'Two roles',
    email: user.email,
    twoFactorEnabled: true,
    entities: roles.map((r) => ({
      entityId: r.entityId,
      entityName: `Company ${String(r.entityId)}`,
      roleKey: r.roleKey,
      teamId: null,
      grants: principalFor(r.roleKey).permissions,
    })),
  };
  const start = { ...principalFor(one, [ONE, TWO]), id: user.id };
  const all = principalForAll(start, access);
  if (all === undefined) throw new Error('no company');
  return {
    all,
    in: (entityId) => {
      const there = principalForEntity(all, access, entityId);
      if (there === undefined) throw new Error('no role there');
      return there;
    },
  };
}

/** The same read on both pools, which answer alike. */
async function read<T>(who: Principal, query: (ctx: RequestContext) => Promise<T>): Promise<T> {
  const answers: T[] = [];
  for (const pool of SWEEP_POOLS) answers.push(await asPrincipalOn(who, pool, query));
  expect(answers[1]).toEqual(answers[0]);
  return answers[0] as T;
}
const refused = (who: Principal, query: (ctx: RequestContext) => Promise<unknown>) =>
  expect(asPrincipalOn(who, SWEEP_POOLS[0], query)).rejects.toMatchObject({ code: 'forbidden' });

const counts: Record<number, string> = {};

/**
 * A serial number and a hold on the shelf both companies count. Only the policies are asked of
 * them, so the hold names no order: the keys are off for its insert.
 */
const shelfRows = (entityId: number) =>
  asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into serials (id, entity_id, item_id, serial_no, state, bin_id, created_by)
        values (${newId()}, ${entityId}, ${hub.pump}, ${`${TAG}-${String(entityId)}`}, 'in_stock', ${hub.binA}, ${exec.id})`;
      await tx`insert into reservations (id, entity_id, sales_order_id, sales_order_line_id, item_id,
                 warehouse_id, bin_id, qty, state, expires_at, created_by)
        values (${newId()}, ${entityId}, ${newId()}, ${newId()}, ${held}, ${hub.hub}, ${hub.binA}, 1,
                'active', now() + interval '1 day', ${exec.id})`;
    }),
  );

/** The tables a live count hides, each by a policy of its own. */
const HIDDEN_TABLES = ['stock_balances', 'stock_movements', 'serials', 'reservations'] as const;

/** Whose rows a table shows of the shelf that both companies count. */
async function shelfOf(who: Principal, table: (typeof HIDDEN_TABLES)[number]): Promise<number[]> {
  const bin = sql.identifier(table === 'stock_movements' ? 'to_bin_id' : 'bin_id');
  return read(who, async ({ tx }) => {
    const rows = (await tx.execute(sql`
      select distinct entity_id as company from ${sql.identifier(table)}
       where ${bin} = ${hub.binA} order by 1`)) as unknown as { company: number }[];
    return rows.map((row) => row.company);
  });
}

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  hub = await stockFixture(exec.id);
  low = await namedItem(TAG, 'low');
  held = await namedItem(TAG, 'held');
  vendor = await vendorNamed(exec.id, `${TAG} Pumps`);
  for (const entityId of [ONE, TWO]) {
    await stockIn(exec, entityId, hub.binA, held, '7');
    await stockIn(exec, entityId, hub.binA, low, '2');
    await reorderLevel(exec.id, entityId, hub.hub, low, '5');
    await asMigrator(
      (
        m,
      ) => m`insert into vendor_quotes (id, purchase_unit, unit_factor, entity_id, vendor_id, item_id, rate, valid_from, valid_until, recorded_by)
        values (${newId()}, 'metre', 1, ${entityId}, ${vendor}, ${held}, ${String(100 + entityId)}, current_date, current_date + 30, ${exec.id})`,
    );
    await shelfRows(entityId);
    // The hub's shelves are shared, and each company counts its own stock on them.
    const manager = await createTestPrincipal('inventory_manager', [entityId]);
    counts[entityId] = (
      await run<{ id: string }>(manager, startStockCount, {
        entityId,
        hubId: hub.hub,
        scope: 'hub',
      })
    ).id;
  }
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`delete from reorder_rules where created_by = ${exec.id}`;
      await tx`delete from vendor_quotes where recorded_by = ${exec.id}`;
    }),
  );
  await closeDb();
});

const itemsOf = (who: Principal) =>
  read(who, (ctx) => listStockItems(ctx, { search: TAG, limit: 100 }));
const lowOf = (who: Principal) =>
  read(who, (ctx) => listRunningLow(ctx, { search: TAG, limit: 100 }));
/** In which companies the list says this file's hub is being counted. */
const hiddenFrom = (list: { hiddenHubs: readonly { entityId: number; hubId: string }[] }) =>
  list.hiddenHubs
    .filter((h) => h.hubId === hub.hub)
    .map((h) => h.entityId)
    .sort();
const where = (rows: readonly { itemName: string; entityId: number }[]) =>
  rows.map((r) => `${r.itemName.replace(`${TAG} `, '')} ${String(r.entityId)}`).sort();

describe.each<[string, StaffRoleKey]>([
  ['the General Manager', 'general_manager'],
  ['the Project Manager', 'project_manager'],
  ['Accounts', 'accounts'],
])('who counts stock in one company and is %s of the other', (_, other) => {
  let who: TwoRoles;
  beforeAll(async () => {
    who = await person('store_manager', other);
  });

  it('is told nothing of what they count, over both companies', async () => {
    const items = await itemsOf(who.all);
    expect(where(items.items)).toEqual(['held 2', 'low 2']);
    expect(hiddenFrom(items)).toEqual([ONE]);
    const running = await lowOf(who.all);
    expect(where(running.items)).toEqual(['low 2']);
    expect(running.items[0]).toMatchObject({ hiddenByCount: false });
    expect(hiddenFrom(running)).toEqual([ONE]);
  });

  it('nor by a read that names the company, with the rights of either or of both', async () => {
    for (const reader of [{ ...who.all, entityIds: [ONE] }, who.in(ONE)]) {
      const card = await read(reader, (ctx) =>
        getStockCard(ctx, { entityId: ONE, itemId: held, limit: 20 }),
      );
      expect(card).toMatchObject({ hiddenByCount: true });
      expect(JSON.stringify(card)).not.toContain('"7.000"');
      expect(
        await read(reader, (ctx) =>
          readStockOnHand(ctx, { entityId: ONE, hubId: hub.hub, limit: 100 }),
        ),
      ).toMatchObject({ rows: [], hiddenByCount: true });
      expect(
        await read(reader, (ctx) =>
          readInventoryHome(ctx, { entityId: ONE, figures: ['belowReorder'] }),
        ),
      ).toMatchObject({ hiddenByCount: true });
    }
  });

  it.each(HIDDEN_TABLES)('and no row of %s, by the policy of that table alone', async (table) => {
    expect(await shelfOf(who.all, table)).toEqual([TWO]);
    for (const reader of [{ ...who.all, entityIds: [ONE] }, who.in(ONE)])
      expect(await shelfOf(reader, table)).toEqual([]);
    expect(await shelfOf(who.in(TWO), table)).toEqual([TWO]);
  });

  it('and is told that the movements are not all there are', async () => {
    for (const filters of [{}, { reason: 'adjust_gain' as const }]) {
      for (const reader of [{ ...who.all, entityIds: [ONE] }, who.in(ONE)])
        expect(
          await read(reader, (ctx) => readMovements(ctx, { entityId: ONE, ...filters })),
        ).toMatchObject({ hiddenByCount: true });
      expect(
        await read(who.in(TWO), (ctx) => readMovements(ctx, { entityId: TWO, ...filters })),
      ).toMatchObject({ hiddenByCount: false });
    }
  });

  it('and reads the other company as its role there does', async () => {
    expect(where((await itemsOf(who.in(TWO))).items)).toEqual(['held 2', 'low 2']);
    expect(hiddenFrom(await itemsOf(who.in(TWO)))).toEqual([]);
  });
});

describe('who counts in one company and runs the stock of the other', () => {
  let who: TwoRoles;
  beforeAll(async () => {
    who = await person('store_manager', 'inventory_manager');
  });
  const differences = (ctx: RequestContext) =>
    readCountDifferences(ctx, { countIds: Object.values(counts) });

  it('counts blind over both, and is told how many items differ only where they correct stock', async () => {
    const items = await itemsOf(who.all);
    expect(items.items).toEqual([]);
    expect(hiddenFrom(items)).toEqual([ONE, TWO]);
    await refused(who.all, differences);
    await refused(who.in(ONE), differences);
    expect(await read(who.in(TWO), differences)).toEqual({ counts: [] });
    expect(where((await itemsOf(who.in(TWO))).items)).toEqual(['held 2', 'low 2']);
  });

  it.each(HIDDEN_TABLES)('reads the rows of %s where they correct stock', async (table) => {
    expect(await shelfOf(who.all, table)).toEqual([]);
    expect(await shelfOf(who.in(ONE), table)).toEqual([]);
    expect(await shelfOf(who.in(TWO), table)).toEqual([TWO]);
  });

  it('reads the counts of both, with how far each has come and nothing of what is expected', async () => {
    const list = await read(who.all, (ctx) => listCountWork(ctx, { view: 'open', limit: 100 }));
    const mine = list.items.filter((c) => Object.values(counts).includes(c.id));
    expect(mine.map((c) => c.entityId).sort()).toEqual([ONE, TWO]);
    expect(mine.every((c) => c.progress !== null && c.itemsCorrected === null)).toBe(true);
    expect(JSON.stringify(mine)).not.toMatch(/expected|differ/i);
  });
});

describe('rates and the value of an item', () => {
  const rates = (entityId: number) => (ctx: RequestContext) =>
    listItemVendorRates(ctx, { entityId, itemId: held });
  const value = (entityId: number) => (ctx: RequestContext) =>
    readItemValue(ctx, { entityId, itemId: held });

  it('are told only in the company whose role reads them, and only of that company', async () => {
    const who = await person('accounts', 'store_manager');
    for (const query of [rates(ONE), rates(TWO), value(ONE), value(TWO)]) {
      await refused(who.all, query);
      await refused({ ...who.all, entityIds: [ONE] }, query);
    }
    await refused(who.in(TWO), rates(TWO));
    await refused(who.in(TWO), value(TWO));
    await refused(who.in(ONE), rates(TWO));
    await refused(who.in(ONE), value(TWO));
    const told = JSON.stringify(await read(who.in(ONE), rates(ONE)));
    expect(told).toContain('101');
    expect(told).not.toContain('102');
    expect(await read(who.in(ONE), value(ONE))).toBeDefined();
  });
});

describe('the dispatches of two companies', () => {
  const tabs = (who: Principal, entityId?: number) =>
    read(who, (ctx) => readDispatchTabs(ctx, entityId === undefined ? {} : { entityId }));

  it('are counted for who may read them in both, each company’s own', async () => {
    const who = await person('store_manager', 'general_manager');
    const [both, one, two] = [
      await tabs(who.all),
      await tabs(who.in(ONE), ONE),
      await tabs(who.in(TWO), TWO),
    ];
    for (const tab of ['toDo', 'onTheRoad', 'delivered'] as const) {
      expect(both[tab]).toBe(Math.min(100, one[tab] + two[tab]));
    }
  });

  it('are refused over both to who may read them in one alone', async () => {
    const who = await person('store_manager', 'tele_caller_cc');
    await refused(who.all, (ctx) => readDispatchTabs(ctx, {}));
    await refused(who.all, (ctx) => listDispatchWork(ctx, { view: 'to_do' }));
    await refused(who.in(TWO), (ctx) => readDispatchTabs(ctx, {}));
    expect(await tabs(who.in(ONE))).toEqual(await tabs(who.in(ONE), ONE));
  });
});
