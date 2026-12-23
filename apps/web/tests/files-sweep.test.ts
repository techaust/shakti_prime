import {
  ErrorEnvelope,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type Principal,
} from '@shakti/contracts';
import { asMigrator, closeDb, createTestPrincipal, principalFor } from '@shakti/db/testing';
import {
  executeCommand,
  memoryFileStore,
  recordRenderedFile,
  retireRenderedFiles,
  sha256Hex,
  uploadKey,
  type FileStore,
} from '@shakti/domain';
import { createHash, createHmac } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as PurgeImports from '../src/workers/files/purge-imports';

// The sweep of abandoned uploads (docs/03-roadmap-appendix/phase1.md §6.3) outside a Next.js request: the file
// store is a stand-in; the upload command, the sweep, its query and the database are real.
const state = vi.hoisted((): { store: FileStore | undefined; purgeFails: boolean } => ({
  store: undefined,
  purgeFails: false,
}));
vi.mock('../src/files/store', () => ({ fileStore: () => state.store }));
// The import purge is the real one, unless a test has it fail.
vi.mock('../src/workers/files/purge-imports', async (importOriginal) => {
  const real = await importOriginal<typeof PurgeImports>();
  return {
    ...real,
    purgeImports: (deps: Parameters<typeof real.purgeImports>[0]) =>
      state.purgeFails
        ? Promise.reject(new Error('the import purge failed'))
        : real.purgeImports(deps),
  };
});

const { presignUpload } = await import('../src/files/uploads');
const { RETIRED_AFTER_MS, RETIRED_REFUSALS_PER_COMPANY, sweepRetiredFiles } =
  await import('../src/workers/files/sweep-retired');
const { sweepAbandonedUploads } = await import('../src/workers/files/sweep-uploads');
const { POST } = await import('../src/app/api/v1/workers/files/sweep/route');

let gm: Principal;
let files: ReturnType<typeof memoryFileStore>;

beforeAll(async () => {
  gm = await createTestPrincipal('general_manager', [1]);
});
afterAll(async () => {
  await closeDb();
});
beforeEach(() => {
  files = memoryFileStore();
  state.store = files;
});

/** An upload begun and never completed, its bytes landed or not, begun `hoursAgo` hours ago. */
async function pendingUpload(hoursAgo: number, landed: boolean) {
  const bytes = new TextEncoder().encode(`Name,Mobile\nSweep ${newId()},9876543210\n`);
  const slot = await presignUpload(
    gm,
    {
      entityId: 1,
      purpose: 'import',
      name: 'never-finished.csv',
      contentType: 'text/csv',
      size: bytes.length,
      sha256: sha256Hex(bytes),
    } as never,
    { requestId: newId(), options: {} },
    files,
  );
  const key = new URL(slot.uploadUrl).pathname.slice(1);
  if (landed) await files.put(key, bytes, 'text/csv');
  await asMigrator(
    (m) => m`update files set created_at = now() - make_interval(hours => ${hoursAgo})
              where id = ${slot.fileId}`,
  );
  return { fileId: slot.fileId, key };
}

async function fileOf(id: string) {
  const [row] = await asMigrator(
    (m) => m<{ status: string; reason: string | null }[]>`
      select status, scan_result ->> 'rejectReason' as reason from files where id = ${id}`,
  );
  return row;
}

describe('the sweep of abandoned uploads', () => {
  it('refuses an upload still pending a day after it began and deletes the bytes that landed', async () => {
    const stale = await pendingUpload(25, true);
    const staleNoBytes = await pendingUpload(30, false);
    const fresh = await pendingUpload(1, true);

    const swept = await sweepAbandonedUploads({ store: files, requestId: newId() });
    expect(swept.companies).toBeGreaterThanOrEqual(1);
    expect(swept.abandoned).toBeGreaterThanOrEqual(2);

    expect(await fileOf(stale.fileId)).toEqual({
      status: 'rejected',
      reason: 'file_upload_abandoned',
    });
    expect(await fileOf(staleNoBytes.fileId)).toEqual({
      status: 'rejected',
      reason: 'file_upload_abandoned',
    });
    expect(files.objects.has(stale.key)).toBe(false);
    // An upload that may still be going is left alone, with its bytes.
    expect(await fileOf(fresh.fileId)).toEqual({ status: 'pending', reason: null });
    expect(files.objects.has(fresh.key)).toBe(true);

    const [audit] = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from audit_logs
                                 where command = 'files.upload.sweep' and aggregate_id = ${stale.fileId}`,
    );
    expect(audit?.n).toBe(1);
  });

  it('leaves the records right when a deletion fails, and a second run finds nothing more', async () => {
    const stale = await pendingUpload(26, true);
    const failing: FileStore = {
      ...files,
      delete: () => Promise.reject(new Error('the store is down')),
    };
    const lines: string[] = [];
    await sweepAbandonedUploads({
      store: failing,
      requestId: newId(),
      logger: {
        log: (_level, event) => {
          lines.push(event);
        },
      },
    });
    expect(await fileOf(stale.fileId)).toMatchObject({ status: 'rejected' });
    expect(lines).toContain('files.sweep_delete_failed');

    const again = await sweepAbandonedUploads({ store: files, requestId: newId() });
    expect(await fileOf(stale.fileId)).toMatchObject({ status: 'rejected' });
    expect(again.abandoned).toBe(0);
  });
});

const PAGE = new TextEncoder().encode('%PDF-1.4 a proof page');

/** A company's earlier proof page, replaced by a newer one, whose bytes were never deleted. */
async function replacedProofIn(store: FileStore, entityId = 1) {
  const workers = principalFor('system:workers', [entityId], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
  const page = async () => {
    const id = newId();
    const key = uploadKey(entityId, 'print_proof', id, 'application/pdf');
    await store.put(key, PAGE, 'application/pdf');
    await executeCommand(
      workers,
      { entityIds: [entityId], requestId: newId() },
      recordRenderedFile,
      {
        entityId,
        fileId: id,
        purpose: 'print_proof',
        bucket: store.bucket,
        key,
        name: 'Proof page.pdf',
        size: PAGE.length,
        sha256: sha256Hex(PAGE),
      },
    );
    return { id, key };
  };
  const [earlier, newer] = [await page(), await page()];
  await executeCommand(
    workers,
    { entityIds: [entityId], requestId: newId() },
    retireRenderedFiles,
    {
      entityId,
      purpose: 'print_proof',
      keepFileId: newer.id,
    },
  );
  return { earlier, newer };
}

describe('the sweep of retired files', () => {
  /** The clock of a run past the hour a retired file waits. */
  const later = () => new Date(Date.now() + RETIRED_AFTER_MS + 60_000);
  let store: ReturnType<typeof memoryFileStore>;

  beforeEach(() => {
    store = memoryFileStore(`retired-${newId()}`);
  });

  const replacedProof = (entityId?: number) => replacedProofIn(store, entityId);

  async function deletedAt(id: string) {
    const [row] = await asMigrator(
      (m) => m<{ at: Date | null }[]>`select deleted_at as at from files where id = ${id}`,
    );
    return row?.at;
  }

  it('tries a refused deletion again every run until the store does it, then records it', async () => {
    const { earlier, newer } = await replacedProof();
    const lines: { event: string; fields: string }[] = [];
    const logger = {
      log: (_level: string, event: string, fields?: unknown) => {
        lines.push({ event, fields: JSON.stringify(fields) });
      },
    };
    const refusing: FileStore = {
      ...store,
      delete: () => Promise.reject(new Error('the store is down')),
    };
    const refused = await sweepRetiredFiles({
      store: refusing,
      requestId: newId(),
      logger,
      now: later,
    });
    expect(refused).toMatchObject({ deleted: 0, failures: 1 });
    // Logged by its ids alone: neither the file's name nor its key.
    const [line] = lines.filter((l) => l.event === 'files.retired_delete_failed');
    expect(line?.fields).toContain(earlier.id);
    expect(line?.fields).not.toContain('Proof page');
    expect(line?.fields).not.toContain(earlier.key);
    // Never recorded deleted while the bytes remain.
    expect(await deletedAt(earlier.id)).toBeNull();
    expect(store.objects.has(earlier.key)).toBe(true);

    const run = await sweepRetiredFiles({ store, requestId: newId(), logger, now: later });
    expect(run).toMatchObject({ deleted: 1, failures: 0 });
    expect(store.objects.has(earlier.key)).toBe(false);
    expect(await deletedAt(earlier.id)).toBeInstanceOf(Date);
    // The page in use keeps its bytes and its record.
    expect(store.objects.has(newer.key)).toBe(true);
    expect(await deletedAt(newer.id)).toBeNull();
    expect(await fileOf(newer.id)).toMatchObject({ status: 'ready' });

    const again = await sweepRetiredFiles({ store, requestId: newId(), logger, now: later });
    expect(again).toMatchObject({ deleted: 0, failures: 0 });
  });

  it('leaves a file retired within the hour, and does nothing without a store', async () => {
    const { earlier } = await replacedProof();
    expect(await sweepRetiredFiles({ store, requestId: newId() })).toMatchObject({ deleted: 0 });
    expect(await sweepRetiredFiles({ store: undefined, requestId: newId(), now: later })).toEqual({
      companies: 0,
      deleted: 0,
      failures: 0,
    });
    expect(store.objects.has(earlier.key)).toBe(true);
    expect(await deletedAt(earlier.id)).toBeNull();
  });

  it('never deletes bytes a live file was made from, until it is live no more', async () => {
    const { earlier } = await replacedProof();
    const sharing = newId();
    await asMigrator(
      (m) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                  sha256, status, scan_result, created_by)
               values (${sharing}, 2, 'letterhead', ${store.bucket},
                       ${uploadKey(2, 'letterhead', sharing, 'application/pdf')},
                       'Shared.pdf', 'application/pdf', ${PAGE.length}, ${sha256Hex(PAGE)},
                       'ready', ${m.json({ originalKey: earlier.key })}, ${gm.id})`,
    );
    expect(await sweepRetiredFiles({ store, requestId: newId(), now: later })).toMatchObject({
      deleted: 0,
    });
    expect(store.objects.has(earlier.key)).toBe(true);
    expect(await deletedAt(earlier.id)).toBeNull();

    await asMigrator((m) => m`update files set status = 'rejected' where id = ${sharing}`);
    expect(await sweepRetiredFiles({ store, requestId: newId(), now: later })).toMatchObject({
      deleted: 1,
    });
    expect(store.objects.has(earlier.key)).toBe(false);
  });

  it('deletes only from its own bucket: a live file of the same key in another keeps its bytes', async () => {
    const { earlier } = await replacedProof();
    const other = memoryFileStore(`${store.bucket}-2`);
    await other.put(earlier.key, PAGE, 'application/pdf');
    const live = newId();
    await asMigrator(
      (m) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                  sha256, status, created_by)
               values (${live}, 2, 'letterhead', ${other.bucket}, ${earlier.key}, 'Shared.pdf',
                       'application/pdf', ${PAGE.length}, ${sha256Hex(PAGE)}, 'ready', ${gm.id})`,
    );
    for (const swept of [store, other]) {
      await sweepRetiredFiles({ store: swept, requestId: newId(), now: later });
    }
    expect(store.objects.has(earlier.key)).toBe(false);
    expect(await deletedAt(earlier.id)).toBeInstanceOf(Date);
    expect(other.objects.has(earlier.key)).toBe(true);
    expect(await deletedAt(live)).toBeNull();
  });

  const HOUR_MS = 60 * 60 * 1000;
  const silent = { log: () => undefined };

  it('reaches every company within as many hours as there are, whichever refuses slowly', async () => {
    // Company 1 holds more refused files than one run tries, each refusal taking two seconds:
    // its turn alone uses the whole budget.
    for (let i = 0; i < 2; i += 1) await replacedProof(1);
    const { earlier } = await replacedProof(2);
    const [row] = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from entities`,
    );
    let clock = later().getTime();
    const slow: FileStore = {
      ...store,
      delete: (key) => {
        if (!key.startsWith('1/')) return store.delete(key);
        clock += 2_000;
        return Promise.reject(new Error('the store refuses this file'));
      },
    };
    const start = clock;
    for (let hour = 0; hour < (row?.n ?? 0); hour += 1) {
      clock = start + hour * HOUR_MS;
      await sweepRetiredFiles({
        store: slow,
        requestId: newId(),
        logger: silent,
        budgetMs: 5_000,
        now: () => new Date(clock),
      });
    }
    expect(store.objects.has(earlier.key)).toBe(false);
    expect(await deletedAt(earlier.id)).toBeInstanceOf(Date);
  });

  it('leaves a company after a few refusals, and still comes to its files behind them', async () => {
    // Five retired files of company 1, the store refusing all but the newest.
    for (let i = 0; i < 2; i += 1) await replacedProof(1);
    const { earlier: newest } = await replacedProof(1);
    const refusing: FileStore = {
      ...store,
      delete: (key) =>
        key === newest.key
          ? store.delete(key)
          : Promise.reject(new Error('the store refuses this file')),
    };
    const start = later().getTime();
    let hours = 0;
    for (; hours < 200 && store.objects.has(newest.key); hours += 1) {
      const run = await sweepRetiredFiles({
        store: refusing,
        requestId: newId(),
        logger: silent,
        now: () => new Date(start + hours * HOUR_MS),
      });
      expect(run.failures).toBe(RETIRED_REFUSALS_PER_COMPANY);
    }
    expect(store.objects.has(newest.key)).toBe(false);
    expect(await deletedAt(newest.id)).toBeInstanceOf(Date);
  });
});

const CURRENT_KEY = 'files-sweep-route-test-current-signing-key';
const ROUTE_URL = 'http://localhost:3000/api/v1/workers/files/sweep';
const QSTASH_ENV = ['QSTASH_TOKEN', 'QSTASH_CURRENT_SIGNING_KEY', 'QSTASH_NEXT_SIGNING_KEY'];

describe('POST /api/v1/workers/files/sweep', () => {
  const saved = new Map<string, string | undefined>();
  beforeEach(() => {
    for (const name of [...QSTASH_ENV, 'BETTER_AUTH_URL']) saved.set(name, process.env[name]);
    process.env.QSTASH_TOKEN = 'files-sweep-route-test-token';
    process.env.QSTASH_CURRENT_SIGNING_KEY = CURRENT_KEY;
    process.env.QSTASH_NEXT_SIGNING_KEY = 'files-sweep-route-test-next-signing-key';
    process.env.BETTER_AUTH_URL = 'http://localhost:3000';
  });
  afterEach(() => {
    for (const [name, value] of saved) {
      if (value === undefined) Reflect.deleteProperty(process.env, name);
      else process.env[name] = value;
    }
  });

  const base64url = (value: string | Buffer) => Buffer.from(value).toString('base64url');

  /** A signature as QStash makes it: an HS256 token naming the route and the body's hash. */
  function sign(body: string, url = ROUTE_URL): string {
    const now = Math.floor(Date.now() / 1000);
    const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const claims = base64url(
      JSON.stringify({
        iss: 'Upstash',
        sub: url,
        iat: now,
        nbf: now,
        exp: now + 300,
        jti: newId(),
        body: createHash('sha256').update(body).digest('base64url'),
      }),
    );
    const signature = createHmac('sha256', CURRENT_KEY)
      .update(`${header}.${claims}`)
      .digest('base64url');
    return `${header}.${claims}.${signature}`;
  }

  function call(body: string, signature?: string): Promise<Response> {
    const headers = new Headers({ 'content-type': 'application/json' });
    if (signature !== undefined) headers.set('upstash-signature', signature);
    return POST(new Request(ROUTE_URL, { method: 'POST', headers, body }));
  }

  it('refuses a call with no signature, or one signed for another route, sweeping nothing', async () => {
    const stale = await pendingUpload(25, true);
    const unsigned = await call('{}');
    expect(unsigned.status).toBe(401);
    expect(ErrorEnvelope.parse(await unsigned.json()).error.code).toBe('unauthorized');
    const elsewhere = await call(
      '{}',
      sign('{}', 'http://localhost:3000/api/v1/workers/imports/commit'),
    );
    expect(elsewhere.status).toBe(401);
    expect(await fileOf(stale.fileId)).toMatchObject({ status: 'pending' });
  });

  it('answers 503 where the queue is not configured', async () => {
    Reflect.deleteProperty(process.env, 'QSTASH_CURRENT_SIGNING_KEY');
    const response = await call('{}', sign('{}'));
    expect(response.status).toBe(503);
  });

  it('sweeps for a signed call and answers the counts', async () => {
    const stale = await pendingUpload(25, true);
    const response = await call('{}', sign('{}'));
    expect(response.status).toBe(200);
    const answer = (await response.json()) as {
      companies: number;
      abandoned: number;
      retired: { companies: number; deleted: number; failures: number };
    };
    expect(answer.abandoned).toBeGreaterThanOrEqual(1);
    expect(answer.retired.companies).toBeGreaterThanOrEqual(1);
    expect(await fileOf(stale.fileId)).toMatchObject({ status: 'rejected' });
    expect(files.objects.has(stale.key)).toBe(false);
  });

  it('takes the replaced files first, so a later step that fails never costs them the hour', async () => {
    const { earlier } = await replacedProofIn(files);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + RETIRED_AFTER_MS + 60_000 });
    state.purgeFails = true;
    try {
      const response = await call('{}', sign('{}'));
      expect(response.status).toBe(500);
    } finally {
      state.purgeFails = false;
      vi.useRealTimers();
    }
    expect(files.objects.has(earlier.key)).toBe(false);
  });
});
