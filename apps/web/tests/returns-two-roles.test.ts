import {
  newId,
  type Principal,
  type StaffRoleKey,
  type WarrantyClaimChangedDto,
} from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import { closeOutboxDb } from '@shakti/db/outbox';
import { asMigrator, closeDb, createTestPrincipal, principalFor } from '@shakti/db/testing';
import { principalForAll, principalForEntity, type UserAccess } from '@shakti/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// A person with one role in one company and another in the next (vs-returns): what every action of
// the returns, leftovers and claims screens does for them with All companies chosen is what it does
// with the record's company chosen, no more and no less. The signed-in caller is a stand-in worked
// out by the session's own functions; the commands, the queries and the database are real.
const request = vi.hoisted(
  (): {
    principal: Principal | undefined;
    within: (entityId: number) => Principal | undefined;
  } => ({ principal: undefined, within: () => undefined }),
);

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined, set: () => undefined }),
}));
vi.mock('../src/workers/outbox', () => ({ nudgeOutbox: () => undefined }));
vi.mock('../src/auth/current-principal', () => ({
  ACTIVE_ENTITY_COOKIE: 'entity',
  TWO_FACTOR_PENDING_COOKIE: 'shakti.two_factor',
  currentPrincipal: () => Promise.resolve(request.principal),
  currentPrincipalQuietly: () => Promise.resolve(request.principal),
  currentPrincipalIn: (entityId: number) => Promise.resolve(request.within(entityId)),
  currentSession: () => Promise.resolve(undefined),
  forgetPrincipal: () => Promise.resolve(),
}));

const returns = await import('../src/actions/returns');
const claims = await import('../src/actions/warranty');
const reads = await import('../src/actions/return-work');

const [ONE, TWO, THREE] = [1, 2, 3];
/** The Inventory Manager of the first company, who runs the stores of the second. */
const ROLES: Record<number, StaffRoleKey> = { [ONE]: 'inventory_manager', [TWO]: 'store_manager' };

let person: Principal;
let access: UserAccess;
/** A customer of each company, and one of the third. */
const customers = new Map<number, { id: string; name: string }>();

beforeAll(async () => {
  person = await createTestPrincipal('inventory_manager', [ONE, TWO]);
  access = {
    status: 'active',
    theme: 'system',
    contrast: 'standard',
    name: 'Two roles',
    email: 'two-roles@example.test',
    twoFactorEnabled: true,
    entities: Object.entries(ROLES).map(([id, roleKey]) => ({
      entityId: Number(id),
      entityName: `Company ${id}`,
      roleKey,
      teamId: null,
      grants: principalFor(roleKey).permissions,
    })),
  };
  for (const entityId of [ONE, TWO, THREE]) {
    const id = newId();
    const name = `Twofold ${id.slice(-8)} customer`;
    await asMigrator(async (m) => {
      await m`insert into accounts (id, type, name, created_by) values (${id}, 'farm', ${name}, ${person.id})`;
      await m`insert into account_entities (id, account_id, entity_id, created_by)
        values (${newId()}, ${id}, ${entityId}, ${person.id})`;
    });
    customers.set(entityId, { id, name });
  }
});

afterAll(async () => {
  await Promise.all([closeDb(), closeAuthDb(), closeOutboxDb()]);
});

/** Signs the person in, with a company chosen in the header or with All companies. */
function choose(entityId?: number): void {
  const all = principalForAll(person, access);
  if (all === undefined) throw new Error('no company');
  request.principal = entityId === undefined ? all : principalForEntity(all, access, entityId);
  const viewed = request.principal;
  request.within = (id) =>
    viewed === undefined ? undefined : principalForEntity(viewed, access, id);
}

beforeEach(() => {
  choose();
});

type Outcome = { ok: true; data: unknown } | { ok: false; error: string };
type Call = (entityId: number) => Promise<Outcome>;

const [record, other, line] = [newId(), newId(), newId()];
const reason = 'The wrong size was sent';

/** Every change of these screens, on a record that is not there: past its rights it says so. */
const CHANGES: Record<Exclude<keyof typeof returns | keyof typeof claims, ReadName>, Call> = {
  createReturn: (entityId) =>
    returns.createReturn({
      entityId,
      kind: 'customer',
      dispatchId: record,
      reason,
      lines: [{ sourceLineId: line, qty: '1' }],
    }),
  updateReturn: (entityId) =>
    returns.updateReturn({
      entityId,
      returnId: record,
      kind: 'customer',
      reason,
      seen: { reason, lines: [] },
    }),
  receiveReturn: (entityId) =>
    returns.receiveReturn({
      entityId,
      returnId: record,
      answers: [{ lineId: line, answer: 'again' }],
      seen: { lines: [] },
    }),
  answerReturn: (entityId) =>
    returns.answerReturn({
      entityId,
      returnId: record,
      lineId: line,
      answer: 'credited',
      seen: { answer: 'again' },
    }),
  disposeReturn: (entityId) =>
    returns.disposeReturn({
      entityId,
      returnId: record,
      lineId: line,
      decision: 'surplus',
      qty: '1',
    }),
  sendReturn: (entityId) => returns.sendReturn({ entityId, returnId: record, seen: { lines: [] } }),
  cancelReturn: (entityId) =>
    returns.cancelReturn({ entityId, returnId: record, kind: 'customer', reason }),
  logSurplus: (entityId) =>
    returns.logSurplus({
      entityId,
      source: 'dispatch',
      dispatchId: record,
      lines: [{ itemId: other, qty: '1' }],
    }),
  reuseSurplus: (entityId) =>
    returns.reuseSurplus({
      entityId,
      dispatchId: record,
      lineId: line,
      lots: [{ lotId: other, qty: '1' }],
    }),
  unholdSurplus: (entityId) =>
    returns.unholdSurplus({ entityId, dispatchId: record, seen: { qty: '0.000' } }),
  scrapSurplus: (entityId) =>
    returns.scrapSurplus({ entityId, lotId: record, qty: '1', reason: 'Cracked in the yard' }),
  raiseWarrantyClaim: (entityId) =>
    claims.raiseWarrantyClaim({ entityId, serialId: record, reportedFault: 'No water' }),
  identifyWarrantySerial: (entityId) =>
    claims.identifyWarrantySerial({ entityId, claimId: record, serialId: other }),
  rejectWarrantyClaim: (entityId) =>
    claims.rejectWarrantyClaim({ entityId, claimId: record, rejectedReason: 'It was dropped' }),
  replaceWarranty: (entityId) =>
    claims.replaceWarranty({
      entityId,
      claimId: record,
      fromBinId: other,
      replacementSerialNo: 'NOT-THERE',
    }),
  raiseWarrantyRma: (entityId) =>
    claims.raiseWarrantyRma({
      entityId,
      claimId: record,
      vendorId: other,
      supplierRmaRef: 'VE-1',
    }),
  settleWarrantyClaim: (entityId) =>
    claims.settleWarrantyClaim({
      entityId,
      claimId: record,
      settlement: 'credit',
      creditAmount: '10.00',
    }),
};

type ReadName =
  | 'readReturnSheet'
  | 'readReturnSource'
  | 'listSurplusSuggestions'
  | 'getWarrantyClaim'
  | 'readWarrantyClaimCosts';

/** Every read of theirs, of one company. */
const READS: Record<ReadName | keyof typeof reads, Call> = {
  readReturnSheet: (entityId) => returns.readReturnSheet({ entityId, returnId: record }),
  readReturnSource: (entityId) =>
    returns.readReturnSource({ entityId, kind: 'customer', dispatchId: record }),
  listSurplusSuggestions: (entityId) =>
    returns.listSurplusSuggestions({ entityId, itemIds: [other] }),
  getWarrantyClaim: (entityId) => claims.getWarrantyClaim({ entityId, claimId: record }),
  readWarrantyClaimCosts: (entityId) =>
    claims.readWarrantyClaimCosts({ entityId, claimId: record }),
  listReturnWork: (entityId) => reads.listReturnWork({ entityId, view: 'to_do' }),
  readReturnTabs: (entityId) => reads.readReturnTabs({ entityId }),
  listReturnSources: (entityId) => reads.listReturnSources({ entityId, kind: 'customer' }),
  readReturnWaiters: (entityId) => reads.readReturnWaiters({ entityId, returnId: record }),
  listLeftovers: (entityId) => reads.listLeftovers({ entityId }),
  listClaimWork: (entityId) => reads.listClaimWork({ entityId, view: 'with_us' }),
  readClaimTabs: (entityId) => reads.readClaimTabs({ entityId }),
  findClaimCustomers: () => reads.findClaimCustomers({ q: 'Twofold' }),
  listCustomerProducts: (entityId) =>
    reads.listCustomerProducts({ entityId, accountId: customers.get(entityId)?.id }),
  readClaimLog: (entityId) => reads.readClaimLog({ entityId, claimId: record }),
  readCompanyHubs: (entityId) => reads.readCompanyHubs({ entityId }),
  readClaimBins: (entityId) => reads.readClaimBins({ entityId, hubId: record }),
  readClaimVendors: (entityId) => reads.readClaimVendors({ entityId }),
  readReturnedItemBins: (entityId) => reads.readReturnedItemBins({ entityId, itemId: other }),
};

async function answers(calls: Record<string, Call>, entityId: number) {
  const found: Record<string, string> = {};
  for (const [name, call] of Object.entries(calls)) {
    const result = await call(entityId);
    found[name] = result.ok ? 'done' : result.error;
  }
  return found;
}
const refused = (found: Record<string, string>) =>
  Object.keys(found).filter((name) => found[name] === 'forbidden');

describe('a person of two roles, over all their companies', () => {
  it('changes in each company what they change with it chosen, and nothing by the other’s right', async () => {
    const all = { one: await answers(CHANGES, ONE), two: await answers(CHANGES, TWO) };
    choose(ONE);
    expect(all.one).toEqual(await answers(CHANGES, ONE));
    choose(TWO);
    expect(all.two).toEqual(await answers(CHANGES, TWO));

    expect(refused(all.one)).toEqual([]);
    // The stores of the second are read there, and nothing of them is changed.
    expect(refused(all.two)).toEqual(Object.keys(CHANGES));
  });

  it('reads in each what they read with it chosen', async () => {
    const all = { one: await answers(READS, ONE), two: await answers(READS, TWO) };
    choose(ONE);
    const one = await answers(READS, ONE);
    choose(TWO);
    const two = await answers(READS, TWO);
    // Which customers a claim is started for is asked of no one company; the Store Manager starts
    // none, so it is the first company's answer.
    expect(all.one).toEqual(one);
    expect(all.two).toEqual({ ...two, findClaimCustomers: 'done' });
    expect(two.findClaimCustomers).toBe('forbidden');
    expect(refused(all.one)).toEqual(['readWarrantyClaimCosts']);
  });

  it('starts a claim for a customer of the company they may, found without choosing it', async () => {
    const found = await reads.findClaimCustomers({ q: 'Twofold', limit: 20 });
    const names = found.ok ? found.data.items.map((each) => each.name) : [];
    expect(names).toContain(customers.get(ONE)?.name);
    expect(names).not.toContain(customers.get(TWO)?.name);
    expect(names).not.toContain(customers.get(THREE)?.name);

    const accountId = customers.get(ONE)?.id ?? '';
    expect(await reads.listCustomerProducts({ accountId })).toEqual({
      ok: true,
      data: { accountId, entityIds: [ONE], products: [], more: false },
    });
    expect(await reads.listCustomerProducts({ accountId: customers.get(TWO)?.id })).toMatchObject({
      ok: false,
      error: 'account_missing',
    });

    const claim = await claims.raiseWarrantyClaim({
      entityId: ONE,
      accountId,
      reportedFault: 'No water comes up',
    });
    expect(claim).toMatchObject({ ok: true });
    const made: WarrantyClaimChangedDto | undefined = claim.ok ? claim.data : undefined;
    const theirs = await reads.listClaimWork({ entityId: ONE, view: 'with_us', q: made?.claimNo });
    expect(theirs.ok ? theirs.data.items.map((row) => row.id) : []).toEqual([made?.id]);
    // The same for the second company's customer is not theirs to start.
    expect(
      await claims.raiseWarrantyClaim({
        entityId: TWO,
        accountId: customers.get(TWO)?.id,
        reportedFault: 'No water comes up',
      }),
    ).toMatchObject({ ok: false, error: 'forbidden' });
  });

  it('does nothing in a company they do not view, and nothing signed out', async () => {
    choose(ONE);
    for (const call of [...Object.values(CHANGES), READS.listLeftovers, READS.readCompanyHubs]) {
      expect(await call(TWO)).toMatchObject({ ok: false, error: 'forbidden' });
      expect(await call(THREE)).toMatchObject({ ok: false, error: 'forbidden' });
    }
    request.principal = undefined;
    for (const call of [...Object.values(CHANGES), ...Object.values(READS)]) {
      expect(await call(ONE)).toMatchObject({ ok: false, error: 'unauthorized' });
    }
  });
});
