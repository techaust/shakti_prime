import { IMPLEMENTED_IMPORT_KINDS, newId, type Principal } from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  ALL_ENTITY_IDS,
  asMigrator,
  closeDb,
  createReadyImportFile,
  createTestPrincipal,
  testPhone,
} from '@shakti/db/testing';
import { createImportJob, executeCommand } from '@shakti/domain';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

// The buying screens' reads, the ready-made file and throwing an import away as server actions
// (vs-buying), outside a Next.js request as in list-actions.test.ts: the headers, the translations'
// request and the signed-in caller are stand-ins; the queries, the command and the database are
// real. What each read answers is tested in packages/domain.
const request = vi.hoisted((): { principal: Principal | undefined; headers: Headers } => ({
  principal: undefined,
  headers: new Headers(),
}));

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(request.headers),
  cookies: () => Promise.resolve({ get: () => undefined, set: () => undefined }),
}));

vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  const { default: messages } = await import('../messages/en.json');
  return {
    getTranslations: (namespace: 'imports') =>
      Promise.resolve(createTranslator({ locale: 'en', messages, namespace })),
  };
});

vi.mock('../src/auth/current-principal', () => ({
  ACTIVE_ENTITY_COOKIE: 'entity',
  TWO_FACTOR_PENDING_COOKIE: 'shakti.two_factor',
  currentPrincipal: () => Promise.resolve(request.principal),
  currentPrincipalQuietly: () => Promise.resolve(request.principal),
  currentSession: () => Promise.resolve(undefined),
  forgetPrincipal: () => Promise.resolve(),
}));

const buying = await import('../src/actions/buying');
const imports = await import('../src/actions/imports');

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

/** Every read of the buying screens, with an input its query takes. */
const CALLS: Record<keyof typeof buying, () => Promise<Outcome>> = {
  listPurchaseWork: () => buying.listPurchaseWork({ view: 'attention' }),
  readPurchaseTabs: () => buying.readPurchaseTabs({}),
  readPurchaseOrderWorth: () => buying.readPurchaseOrderWorth({ purchaseOrderIds: [newId()] }),
  readPurchaseArrivals: () => buying.readPurchaseArrivals({ purchaseOrderId: newId() }),
  listVendorWork: () => buying.listVendorWork({}),
  readVendorTabs: () => buying.readVendorTabs(),
};

/** What each read answers: `ok`, or the reason it was refused. */
async function outcomes(): Promise<Record<string, string>> {
  const found: Record<string, string> = {};
  for (const [name, call] of Object.entries(CALLS)) {
    const result = await call();
    found[name] = result.ok ? 'ok' : result.error;
  }
  return found;
}

describe('the buying screens’ reads as actions', () => {
  it('answer nobody who is not signed in', async () => {
    expect([...new Set(Object.values(await outcomes()))]).toEqual(['unauthorized']);
    for (const result of [
      await imports.listImportKinds(),
      await imports.getImportReadyFile({ kind: 'leads' }),
      await imports.discardImportJob({ entityId: 1, jobId: newId() }),
    ]) {
      expect(result).toMatchObject({ ok: false, error: 'unauthorized' });
    }
  });

  it('answer an Inventory Manager all of them, the totals too', async () => {
    request.principal = await createTestPrincipal('inventory_manager', [1, 2]);
    expect(await outcomes()).toEqual({
      listPurchaseWork: 'ok',
      readPurchaseTabs: 'ok',
      readPurchaseOrderWorth: 'ok',
      readPurchaseArrivals: 'purchase_order_missing',
      listVendorWork: 'ok',
      readVendorTabs: 'ok',
    });
  });

  it('refuse a General Manager and a Store Manager the totals alone', async () => {
    for (const role of ['general_manager', 'store_manager'] as const) {
      request.principal = await createTestPrincipal(role, [1]);
      const refused = Object.entries(await outcomes()).filter(([, o]) => o === 'forbidden');
      expect(
        refused.map(([name]) => name),
        role,
      ).toEqual(['readPurchaseOrderWorth']);
    }
  });

  it('refuse a caller of customers all of them', async () => {
    request.principal = await createTestPrincipal('tele_caller_cc', [1]);
    expect([...new Set(Object.values(await outcomes()))]).toEqual(['forbidden']);
  });

  it('refuse a company outside the caller’s, and an input that is not one', async () => {
    request.principal = await createTestPrincipal('inventory_manager', [1]);
    for (const input of [{ entityId: 2 }, { entityId: 'one' }, undefined, { limit: 5000 }]) {
      expect((await buying.listPurchaseWork(input)).ok).toBe(false);
    }
    expect((await buying.listPurchaseWork({ entityId: 1 })).ok).toBe(true);
    const many = Array.from({ length: 101 }, () => newId());
    expect((await buying.readPurchaseOrderWorth({ purchaseOrderIds: many })).ok).toBe(false);
  });
});

describe('the ready-made file as the screen asks for it', () => {
  it('is given to an Executive for every kind, as one line of headings', async () => {
    request.principal = await createTestPrincipal('executive', [...ALL_ENTITY_IDS]);
    for (const kind of IMPLEMENTED_IMPORT_KINDS) {
      const result = await imports.getImportReadyFile({ kind });
      if (!result.ok) throw new Error(`${kind}: ${result.error}`);
      expect(result.data.fileName).toMatch(/ to fill in\.csv$/);
      expect(result.data.csv.trimEnd().split('\r\n'), kind).toHaveLength(1);
      expect(result.data.csv, kind).not.toMatch(/imports\.|fields\./);
    }
  });

  it('is refused to a General Manager for the kinds they may not bring in', async () => {
    request.principal = await createTestPrincipal('general_manager', [1]);
    const given: string[] = [];
    for (const kind of IMPLEMENTED_IMPORT_KINDS) {
      const result = await imports.getImportReadyFile({ kind });
      if (result.ok) given.push(kind);
      else expect(result.error, kind).toBe('forbidden');
    }
    expect(given).toEqual(['leads', 'accounts']);
    expect(await imports.listImportKinds()).toEqual({ ok: true, data: given, inView: '1' });
  });

  it('is refused to whoever imports nothing, and for a kind there is not', async () => {
    request.principal = await createTestPrincipal('accounts', [1]);
    for (const kind of IMPLEMENTED_IMPORT_KINDS) {
      expect(await imports.getImportReadyFile({ kind }), kind).toMatchObject({
        error: 'forbidden',
      });
    }
    request.principal = await createTestPrincipal('executive', [...ALL_ENTITY_IDS]);
    for (const kind of ['tally_masters', '../leads', '', undefined]) {
      expect((await imports.getImportReadyFile({ kind })).ok).toBe(false);
    }
  });
});

describe('throwing an import away from its page', () => {
  it('ends the import, answers a repeated press as the first, and refuses anyone else', async () => {
    const gm = await createTestPrincipal('general_manager', [1]);
    const job = await executeCommand(gm, { entityIds: [1], requestId: newId() }, createImportJob, {
      entityId: 1,
      kind: 'leads',
      fileId: await createReadyImportFile(1, gm.id),
      format: 'csv',
      columns: ['Name', 'Mobile'],
      rows: [['Ram Lal', testPhone()]],
    });
    const input = { entityId: 1, jobId: job.id };

    request.principal = await createTestPrincipal('accounts', [1]);
    expect(await imports.discardImportJob(input, newId())).toMatchObject({ error: 'forbidden' });

    request.principal = gm;
    const key = newId();
    const first = await imports.discardImportJob(input, key);
    expect(first).toMatchObject({ ok: true, data: { id: job.id, state: 'discarded' } });
    expect(await imports.discardImportJob(input, key)).toEqual(first);
    expect(await imports.discardImportJob(input, newId())).toMatchObject({
      ok: false,
      error: 'import_job_transition_not_allowed',
    });
    const [left] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from import_rows
         where job_id = ${job.id} and raw_json <> '{}'::jsonb`,
    );
    expect(left?.n).toBe(0);
  });
});
