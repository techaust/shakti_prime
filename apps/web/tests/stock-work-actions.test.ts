import { newId, type Principal } from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import { closeOutboxDb } from '@shakti/db/outbox';
import { closeDb, createTestPrincipal } from '@shakti/db/testing';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

// The reads of the stock, dispatch and stock count screens as server actions (vs-stock), outside a
// Next.js request as in list-actions.test.ts: the headers and the signed-in caller are stand-ins;
// the queries and the database are real. What each read answers is tested in packages/domain.
const request = vi.hoisted((): { principal: Principal | undefined; headers: Headers } => ({
  principal: undefined,
  headers: new Headers(),
}));

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(request.headers),
  cookies: () => Promise.resolve({ get: () => undefined, set: () => undefined }),
}));

vi.mock('../src/auth/current-principal', () => ({
  ACTIVE_ENTITY_COOKIE: 'entity',
  TWO_FACTOR_PENDING_COOKIE: 'shakti.two_factor',
  currentPrincipal: () => Promise.resolve(request.principal),
  currentPrincipalQuietly: () => Promise.resolve(request.principal),
  currentSession: () => Promise.resolve(undefined),
  forgetPrincipal: () => Promise.resolve(),
}));

const actions = await import('../src/actions/stock-work');

afterAll(async () => {
  await closeAuthDb();
  await closeOutboxDb();
  await closeDb();
});
beforeEach(() => {
  request.principal = undefined;
  request.headers = new Headers();
});

type Outcome = { ok: true; data: unknown } | { ok: false; error: string };

const item = { entityId: 1, itemId: newId() };
/** Every action, with an input its query takes. */
const CALLS: Record<keyof typeof actions, () => Promise<Outcome>> = {
  listHubNames: () => actions.listHubNames(),
  listStockItems: () => actions.listStockItems({}),
  listRunningLow: () => actions.listRunningLow({ entityId: 1 }),
  readStockTabs: () => actions.readStockTabs({ tabs: ['items'] }),
  readItemOrders: () => actions.readItemOrders(item),
  listItemVendors: () => actions.listItemVendors({ itemId: item.itemId }),
  listItemVendorRates: () => actions.listItemVendorRates(item),
  readItemValue: () => actions.readItemValue(item),
  getHub: () => actions.getHub({ hubId: newId() }),
  listDispatchWork: () => actions.listDispatchWork({ view: 'to_do' }),
  readDispatchTabs: () => actions.readDispatchTabs({}),
  findDispatches: () => actions.findDispatches({ q: 'pump' }),
  readPickBins: () => actions.readPickBins({ entityId: 1, dispatchId: newId() }),
  listCountWork: () => actions.listCountWork({ view: 'open' }),
  readCountTabs: () => actions.readCountTabs({}),
  readCountDifferences: () => actions.readCountDifferences({ countIds: [newId()] }),
};
/** Those that name a record nobody has, and say it is not there. */
const NO_RECORD = [
  'readItemOrders',
  'listItemVendorRates',
  'readItemValue',
  'getHub',
  'readPickBins',
];

async function refusals(): Promise<Record<string, string | null>> {
  const found: Record<string, string | null> = {};
  for (const [name, call] of Object.entries(CALLS)) {
    const result = await call();
    found[name] = result.ok ? null : result.error;
  }
  return found;
}

describe('the stock screens’ reads as actions', () => {
  it('answer nobody who is not signed in', async () => {
    expect([...new Set(Object.values(await refusals()))]).toEqual(['unauthorized']);
  });

  it('answer an Inventory Manager, but for what the stock cost', async () => {
    request.principal = await createTestPrincipal('inventory_manager', [1, 2]);
    const refused = Object.entries(await refusals()).filter(([, words]) => words !== null);
    expect(refused.map(([name]) => name).filter((n) => !NO_RECORD.includes(n))).toEqual([]);
    expect(await actions.readItemValue(item)).toMatchObject({ ok: false, error: 'forbidden' });
    expect(await actions.readItemOrders(item)).toMatchObject({
      ok: false,
      error: 'stock_item_missing',
    });
  });

  it('refuse a caller of customers all of them', async () => {
    request.principal = await createTestPrincipal('tele_caller_cc', [1]);
    expect([...new Set(Object.values(await refusals()))]).toEqual(['forbidden']);
  });

  it('refuse a company outside the caller’s, and an input that is not one', async () => {
    request.principal = await createTestPrincipal('inventory_manager', [1]);
    for (const input of [{ entityId: 2 }, { entityId: 'one' }, undefined, { limit: 5000 }]) {
      expect((await actions.listStockItems(input)).ok).toBe(false);
    }
    expect((await actions.listStockItems({ entityId: 1 })).ok).toBe(true);
  });
});
