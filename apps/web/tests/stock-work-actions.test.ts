import { newId, type Principal, type StaffRoleKey } from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import { closeOutboxDb } from '@shakti/db/outbox';
import { closeDb, createTestPrincipal, principalFor } from '@shakti/db/testing';
import { principalForAll, principalForEntity, type UserAccess } from '@shakti/domain';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

// The reads of the stock, dispatch and stock count screens as server actions (vs-stock), outside a
// Next.js request as in list-actions.test.ts: the headers and the signed-in caller are stand-ins;
// the queries and the database are real. What each read answers is tested in packages/domain.
const request = vi.hoisted(
  (): {
    principal: Principal | undefined;
    /** The caller as they act in one company; undefined where they hold no role or do not view it. */
    within: (entityId: number) => Principal | undefined;
    headers: Headers;
  } => ({ principal: undefined, within: () => undefined, headers: new Headers() }),
);

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(request.headers),
  cookies: () => Promise.resolve({ get: () => undefined, set: () => undefined }),
}));

vi.mock('../src/auth/current-principal', () => ({
  ACTIVE_ENTITY_COOKIE: 'entity',
  TWO_FACTOR_PENDING_COOKIE: 'shakti.two_factor',
  currentPrincipal: () => Promise.resolve(request.principal),
  currentPrincipalQuietly: () => Promise.resolve(request.principal),
  currentPrincipalIn: (entityId: number) => Promise.resolve(request.within(entityId)),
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
  // One role in every company they view.
  request.within = (entityId) =>
    request.principal?.entityIds.includes(entityId) === true
      ? { ...request.principal, entityIds: [entityId] }
      : undefined;
  request.headers = new Headers();
});

type Outcome = { ok: true; data: unknown } | { ok: false; error: string };

const item = { entityId: 1, itemId: newId() };
/** Every action, with an input its query takes. */
const CALLS: Record<keyof typeof actions, () => Promise<Outcome>> = {
  listHubNames: () => actions.listHubNames(),
  listStockItems: () => actions.listStockItems({}),
  listReceiptsToPutAway: () => actions.listReceiptsToPutAway({ entityId: 1 }),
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

describe('for a person of one role in one company and another in the next', () => {
  const ROLES: [number, StaffRoleKey][] = [
    [1, 'accounts'],
    [2, 'store_manager'],
  ];
  let access: UserAccess;
  let person: Principal;
  /** Signs them in with All companies, or with one chosen in the header. */
  function choose(entityId?: number): void {
    const all = principalForAll(person, access);
    if (all === undefined) throw new Error('no company');
    const viewed = entityId === undefined ? all : principalForEntity(all, access, entityId);
    request.principal = viewed;
    request.within = (id) =>
      viewed === undefined ? undefined : principalForEntity(viewed, access, id);
  }
  beforeEach(async () => {
    person = await createTestPrincipal('accounts', [1, 2]);
    access = {
      status: 'active',
      theme: 'system',
      contrast: 'standard',
      name: 'Two roles',
      email: 'two-roles@example.test',
      twoFactorEnabled: true,
      entities: ROLES.map(([entityId, roleKey]) => ({
        entityId,
        entityName: `Company ${String(entityId)}`,
        roleKey,
        teamId: null,
        grants: principalFor(roleKey).permissions,
      })),
    };
    choose();
  });

  it('a read that names a company answers as their role there does, and no more', async () => {
    const two = { ...item, entityId: 2 };
    for (const view of [undefined, 1]) {
      choose(view);
      expect((await actions.readItemValue(item)).ok).toBe(true);
    }
    choose();
    for (const read of [actions.readItemValue, actions.listItemVendorRates]) {
      expect(await read(two)).toMatchObject({ ok: false, error: 'forbidden' });
    }
    expect((await actions.readDispatchTabs({ entityId: 2 })).ok).toBe(true);
    expect((await actions.listCountWork({ view: 'open', entityId: 1 })).ok).toBe(true);
  });

  it('nothing is told of a company they do not view', async () => {
    choose(1);
    for (const input of [{ entityId: 2 }, { entityId: 3 }]) {
      expect(await actions.listStockItems(input)).toMatchObject({ ok: false, error: 'forbidden' });
    }
  });
});
