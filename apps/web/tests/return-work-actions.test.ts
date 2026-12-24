import { newId, type Principal } from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import { closeOutboxDb } from '@shakti/db/outbox';
import { closeDb, createTestPrincipal } from '@shakti/db/testing';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

// The reads of the returns, leftovers and warranty claims screens as server actions (vs-returns), outside a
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
  // One role in every company, so the person acts in each as in all they view.
  currentPrincipalIn: (entityId: number) =>
    Promise.resolve(
      request.principal?.entityIds.includes(entityId) === true
        ? { ...request.principal, entityIds: [entityId] }
        : undefined,
    ),
  currentSession: () => Promise.resolve(undefined),
  forgetPrincipal: () => Promise.resolve(),
}));

const actions = await import('../src/actions/return-work');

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

const claim = { entityId: 1, claimId: newId() };
/** Every action, with an input its query takes. */
const CALLS: Record<keyof typeof actions, () => Promise<Outcome>> = {
  listReturnWork: () => actions.listReturnWork({ view: 'to_do' }),
  readReturnTabs: () => actions.readReturnTabs({}),
  listReturnSources: () => actions.listReturnSources({ kind: 'customer' }),
  readReturnWaiters: () => actions.readReturnWaiters({ entityId: 1, returnId: newId() }),
  listLeftovers: () => actions.listLeftovers({ entityId: 1 }),
  listClaimWork: () => actions.listClaimWork({ view: 'with_us' }),
  readClaimTabs: () => actions.readClaimTabs({}),
  listCustomerProducts: () => actions.listCustomerProducts({ accountId: newId() }),
  readClaimLog: () => actions.readClaimLog(claim),
  findClaimCustomers: () => actions.findClaimCustomers({ q: 'Ramesh' }),
  readCompanyHubs: () => actions.readCompanyHubs({ entityId: 1 }),
  readClaimBins: () => actions.readClaimBins({ entityId: 1, hubId: newId() }),
  readClaimVendors: () => actions.readClaimVendors({ entityId: 1 }),
  readReturnedItemBins: () => actions.readReturnedItemBins({ entityId: 1, itemId: newId() }),
};

async function refusals(): Promise<Record<string, string | null>> {
  const found: Record<string, string | null> = {};
  for (const [name, call] of Object.entries(CALLS)) {
    const result = await call();
    found[name] = result.ok ? null : result.error;
  }
  return found;
}

describe('the returns and claims screens’ reads as actions', () => {
  it('answer nobody who is not signed in', async () => {
    expect([...new Set(Object.values(await refusals()))]).toEqual(['unauthorized']);
  });

  it('answer an Inventory Manager, and say which record is not there', async () => {
    request.principal = await createTestPrincipal('inventory_manager', [1, 2]);
    const refused = Object.entries(await refusals()).filter(([, words]) => words !== null);
    expect(Object.fromEntries(refused)).toEqual({
      readReturnWaiters: 'return_missing',
      listCustomerProducts: 'account_missing',
      readClaimLog: 'warranty_claim_missing',
      readClaimBins: 'hub_missing',
    });
  });

  it('give a Store Manager the lists, and not what a return or a claim is started from', async () => {
    request.principal = await createTestPrincipal('store_manager', [1]);
    const refused = Object.entries(await refusals()).filter(([, words]) => words === 'forbidden');
    expect(refused.map(([name]) => name)).toEqual([
      'listReturnSources',
      'listCustomerProducts',
      'findClaimCustomers',
      'readClaimVendors',
    ]);
  });

  it('refuse a caller of customers all of them', async () => {
    request.principal = await createTestPrincipal('tele_caller_cc', [1]);
    expect([...new Set(Object.values(await refusals()))]).toEqual(['forbidden']);
  });

  it('refuse a company outside the caller’s, and an input that is not one', async () => {
    request.principal = await createTestPrincipal('inventory_manager', [1]);
    for (const input of [{ entityId: 2 }, { entityId: 'one' }, undefined, { limit: 5000 }]) {
      expect((await actions.listLeftovers(input)).ok).toBe(false);
    }
    expect((await actions.listLeftovers({ entityId: 1 })).ok).toBe(true);
  });
});
