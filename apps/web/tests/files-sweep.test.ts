import {
  ErrorEnvelope,
  newId,
  PACKAGE_LABELS_SWEEP_LIMIT,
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
import type * as Domain from '@shakti/domain';
import type * as PurgeImports from '../src/workers/files/purge-imports';

// The sweep of abandoned uploads (docs/03-roadmap-appendix/phase1.md §6.3) outside a Next.js request: the file
// store is a stand-in; the upload command, the sweep, its query and the database are real.
const state = vi.hoisted(
  (): {
    store: FileStore | undefined;
    purgeFails: boolean;
    /** Whether a command of the sweep, or a list it reads, fails for a company. */
    fails: (name: string, entityId: number) => boolean;
  } => ({ store: undefined, purgeFails: false, fails: () => false }),
);
vi.mock('../src/files/store', () => ({
  fileStore: () => state.store,
  // No S3 here: the store is this test's own.
  s3Settings: () => undefined,
}));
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
// So are the lists and the records of the replaced files and the package labels.
vi.mock('@shakti/domain', async (importOriginal) => {
  const real = await importOriginal<typeof Domain>();
  const executeCommand: typeof real.executeCommand = (principal, scope, command, ...rest) =>
    state.fails(command.name, scope.entityIds?.[0] ?? 0)
      ? Promise.reject(new Error('the record failed'))
      : real.executeCommand(principal, scope, command, ...rest);
  const executeQuery: typeof real.executeQuery = (principal, scope, query, options) =>
    state.fails(options?.name ?? '', scope.entityIds?.[0] ?? 0)
      ? Promise.reject(new Error('the list failed'))
      : real.executeQuery(principal, scope, query, options);
  return { ...real, executeCommand, executeQuery };
});

const { presignUpload } = await import('../src/files/uploads');
const { RETIRED_AFTER_MS, sweepRetiredFiles } = await import('../src/workers/files/sweep-retired');
const { REFUSALS_PER_COMPANY } = await import('../src/workers/files/refusals');
const { sweepAbandonedUploads } = await import('../src/workers/files/sweep-uploads');
const { defaultAuthDeps } = await import('../src/auth/deps');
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
  state.fails = () => false;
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

/** The counts of a run that did nothing. */
const NONE = { companies: 0, deleted: 0, failures: 0, failed: 0, waiting: 0 };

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
      { fileStore: store },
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

/** A sheet of package labels as the render worker stores it, printed `age` ago. */
async function packageLabelsIn(store: FileStore, entityId = 1, age = '31 days') {
  const workers = principalFor('system:workers', [entityId], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
  const id = newId();
  const key = uploadKey(entityId, 'package_label_sheet', id, 'application/pdf');
  await store.put(key, PAGE, 'application/pdf');
  await executeCommand(
    workers,
    { entityIds: [entityId], requestId: newId() },
    recordRenderedFile,
    {
      entityId,
      fileId: id,
      purpose: 'package_label_sheet',
      bucket: store.bucket,
      key,
      name: '3 labels.pdf',
      size: PAGE.length,
      sha256: sha256Hex(PAGE),
    },
    { fileStore: store },
  );
  // The days run by the database's clock, so a test ages the file, never the sweep's clock.
  await asMigrator(
    (m) => m`update files set created_at = now() - ${age}::interval where id = ${id}`,
  );
  return { id, key };
}

async function deletedAt(id: string) {
  const [row] = await asMigrator(
    (m) => m<{ at: Date | null }[]>`select deleted_at as at from files where id = ${id}`,
  );
  return row?.at;
}

describe('the sweep of retired files', () => {
  /** The clock of a run past the hour a retired file waits. */
  const later = () => new Date(Date.now() + RETIRED_AFTER_MS + 60_000);
  let store: ReturnType<typeof memoryFileStore>;

  beforeEach(() => {
    store = memoryFileStore(`retired-${newId()}`);
  });

  const replacedProof = (entityId?: number) => replacedProofIn(store, entityId);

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
      ...NONE,
      packageLabels: NONE,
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
      expect(run.failures).toBe(REFUSALS_PER_COMPANY);
    }
    expect(store.objects.has(newest.key)).toBe(false);
    expect(await deletedAt(newest.id)).toBeInstanceOf(Date);
  });
});

describe('the sweep of package labels', () => {
  const HOUR_MS = 60 * 60 * 1000;
  const silent = { log: () => undefined };
  /** The clock of a run past the hour a retired file waits. */
  const later = () => new Date(Date.now() + RETIRED_AFTER_MS + 60_000);
  let store: ReturnType<typeof memoryFileStore>;
  beforeEach(() => {
    store = memoryFileStore(`labels-${newId()}`);
  });

  /** The store, refusing every key `refuses` names; each deletion it is asked for is noted. */
  function refusing(refuses: (key: string) => boolean, asked: string[] = []): FileStore {
    return {
      ...store,
      delete: (key) => {
        asked.push(key);
        return refuses(key)
          ? Promise.reject(new Error('the store refuses this file'))
          : store.delete(key);
      },
    };
  }
  const isLabel = (key: string) => key.includes('/package_label_sheet/');
  const companyCount = async () => {
    const [row] = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from entities`,
    );
    return row?.n ?? 0;
  };

  it('deletes a sheet past its days, in every company, once the store has let its bytes go', async () => {
    const [mine, theirs] = [await packageLabelsIn(store, 1), await packageLabelsIn(store, 2)];
    const fresh = await packageLabelsIn(store, 1, '29 days 23 hours');
    const lines: { event: string; fields: string }[] = [];
    const logger = {
      log: (_level: string, event: string, fields?: unknown) => {
        lines.push({ event, fields: JSON.stringify(fields) });
      },
    };
    const refused = await sweepRetiredFiles({
      store: refusing((key) => key === mine.key),
      requestId: newId(),
      logger,
    });
    expect(refused).toMatchObject({ deleted: 0, failures: 0 });
    expect(refused.packageLabels).toMatchObject({ deleted: 1, failures: 1 });
    // Logged by its ids alone: neither the file's name nor its key.
    const [line] = lines.filter((l) => l.event === 'files.package_labels_delete_failed');
    expect(line?.fields).toContain(mine.id);
    expect(line?.fields).not.toContain('3 labels');
    expect(line?.fields).not.toContain(mine.key);
    // The refused sheet is not recorded deleted while its bytes remain; the other company's is.
    expect(await deletedAt(mine.id)).toBeNull();
    expect(store.objects.has(mine.key)).toBe(true);
    expect(await deletedAt(theirs.id)).toBeInstanceOf(Date);
    expect(store.objects.has(theirs.key)).toBe(false);

    const run = await sweepRetiredFiles({ store, requestId: newId(), logger });
    expect(run.packageLabels).toMatchObject({ deleted: 1, failures: 0 });
    expect(store.objects.has(mine.key)).toBe(false);
    expect(await deletedAt(mine.id)).toBeInstanceOf(Date);
    // The row stays as it was, and the younger sheet keeps its bytes.
    expect(await fileOf(mine.id)).toEqual({ status: 'ready', reason: null });
    expect(store.objects.has(fresh.key)).toBe(true);
    expect(await deletedAt(fresh.id)).toBeNull();
    const again = await sweepRetiredFiles({ store, requestId: newId(), logger });
    expect(again.packageLabels).toMatchObject({ deleted: 0, failures: 0 });

    const audited = await asMigrator(
      (m) => m<{ entity: number; id: string }[]>`
        select entity_id as entity, aggregate_id as id from audit_logs
         where command = 'files.package_label.expire' and aggregate_id in ${m([mine.id, theirs.id, fresh.id])}
         order by entity_id`,
    );
    expect(audited).toEqual([
      { entity: 1, id: mine.id },
      { entity: 2, id: theirs.id },
    ]);
  });

  it('deletes no younger sheet, however far ahead the app’s own clock runs', async () => {
    const fresh = await packageLabelsIn(store, 1, '29 days 23 hours');
    const run = await sweepRetiredFiles({
      store,
      requestId: newId(),
      now: () => new Date(Date.now() + 365 * 24 * HOUR_MS),
    });
    expect(run.packageLabels).toMatchObject({ deleted: 0, failures: 0 });
    expect(store.objects.has(fresh.key)).toBe(true);
    expect(await deletedAt(fresh.id)).toBeNull();
  });

  it('counts the refusals of each kind of file apart, and of each company', async () => {
    // Five replaced proof pages of company 1, and four sheets of labels in each of two companies.
    for (let i = 0; i < 3; i += 1) await replacedProofIn(store, 1);
    const sheets: { id: string; key: string }[] = [];
    for (let i = 0; i < 4; i += 1) {
      sheets.push(await packageLabelsIn(store, 1), await packageLabelsIn(store, 2));
    }
    const kept = () => sheets.filter((s) => store.objects.has(s.key)).map((s) => s.key[0]);

    // The store refuses every proof page: company 1's labels go all the same. It refuses company
    // 2's labels: that company is left after three.
    const run = await sweepRetiredFiles({
      store: refusing((key) => !isLabel(key) || key.startsWith('2/')),
      requestId: newId(),
      logger: silent,
      now: later,
    });
    expect(run).toMatchObject({ deleted: 0, failures: REFUSALS_PER_COMPANY });
    expect(run.packageLabels).toMatchObject({ deleted: 4, failures: REFUSALS_PER_COMPANY });
    expect(kept()).toEqual(['2', '2', '2', '2']);
  });

  it('takes the replaced files of every company first, then the labels in the time left', async () => {
    const start = later().getTime();
    let clock = start;
    for (let i = 0; i < 2; i += 1) {
      await replacedProofIn(store, 1);
      await replacedProofIn(store, 2);
      await packageLabelsIn(store, 1);
      await packageLabelsIn(store, 2);
    }
    // Three replaced pages and two sheets in each company; a deletion takes two seconds.
    const asked: string[] = [];
    const slow = refusing(() => false, asked);
    const slowly: FileStore = {
      ...slow,
      delete: (key) => {
        clock += 2_000;
        return slow.delete(key);
      },
    };
    const sweep = (budgetMs?: number) =>
      sweepRetiredFiles({
        store: slowly,
        requestId: newId(),
        logger: silent,
        now: () => new Date(clock),
        ...(budgetMs === undefined ? {} : { budgetMs }),
      });
    // Five seconds: the replaced files stop at the third, the labels have the two that are left.
    expect(await sweep(5_000)).toMatchObject({ deleted: 2, packageLabels: { deleted: 1 } });
    expect(asked.map(isLabel)).toEqual([false, false, true]);
    // With no limit, everything left, both companies' replaced files before any label.
    asked.length = 0;
    expect(await sweep()).toMatchObject({ deleted: 4, packageLabels: { deleted: 3 } });
    expect(asked.map(isLabel)).toEqual([false, false, false, false, true, true, true]);
  });

  it('comes to the labels every hour, however slowly the store refuses the replaced files', async () => {
    await replacedProofIn(store, 1);
    const sheets = [await packageLabelsIn(store, 1), await packageLabelsIn(store, 2)];
    const start = later().getTime();
    let clock = start;
    // One refusal takes twice the run's whole time.
    const stuck: FileStore = {
      ...store,
      delete: (key) => {
        if (isLabel(key)) return store.delete(key);
        clock += 10_000;
        return Promise.reject(new Error('the store refuses this file'));
      },
    };
    for (let hour = 0; hour < (await companyCount()); hour += 1) {
      clock = start + hour * HOUR_MS;
      await sweepRetiredFiles({
        store: stuck,
        requestId: newId(),
        logger: silent,
        budgetMs: 5_000,
        now: () => new Date(clock),
      });
    }
    for (const sheet of sheets) expect(await deletedAt(sheet.id)).toBeInstanceOf(Date);
  });

  it('costs no other company its turn when one company’s record or list fails, hour after hour', async () => {
    const { earlier } = await replacedProofIn(store, 1);
    const mine = await packageLabelsIn(store, 1);
    const theirs = await packageLabelsIn(store, 2);
    const lines: { event: string; fields: string }[] = [];
    const logger = {
      log: (_level: string, event: string, fields?: unknown) => {
        lines.push({ event, fields: JSON.stringify(fields) });
      },
    };
    const sweep = () => sweepRetiredFiles({ store, requestId: newId(), logger, now: later });

    // Company 1's replaced page cannot be recorded, nor its labels listed.
    state.fails = (name, entityId) =>
      entityId === 1 &&
      (name === 'files.document.record_deleted' || name === 'files.package_labels.due');
    expect(await sweep()).toMatchObject({
      deleted: 0,
      failures: 0,
      failed: 1,
      waiting: 1,
      packageLabels: { deleted: 1, failures: 0, failed: 1 },
    });
    expect(await deletedAt(theirs.id)).toBeInstanceOf(Date);
    expect(store.objects.has(theirs.key)).toBe(false);
    expect(await deletedAt(earlier.id)).toBeNull();
    // Its labels were never listed, so nothing of them was touched.
    expect(store.objects.has(mine.key)).toBe(true);
    // Each failure is logged by its company and step, never by a name or a key.
    const failed = lines.filter((l) => l.event.endsWith('_company_failed'));
    expect(failed.map((l) => l.event)).toEqual([
      'files.retired_company_failed',
      'files.package_labels_company_failed',
    ]);
    expect(failed[0]?.fields).toContain('"entityId":1,"step":"record"');
    expect(failed[1]?.fields).toContain('"entityId":1,"step":"list"');
    expect(failed.map((l) => l.fields).join()).not.toContain(earlier.key);

    // Once it can be, both are done; nothing waits.
    state.fails = () => false;
    expect(await sweep()).toMatchObject({
      deleted: 1,
      failed: 0,
      waiting: 0,
      packageLabels: { deleted: 1, failed: 0, waiting: 0 },
    });
    expect(await deletedAt(mine.id)).toBeInstanceOf(Date);
  });

  it('says in how many companies files still wait, so a backlog is no quiet hour', async () => {
    for (let i = 0; i < 2; i += 1) await packageLabelsIn(store, 1);
    await packageLabelsIn(store, 2);
    const lines: { event: string; fields: Record<string, unknown> }[] = [];
    const logger = {
      log: (_level: string, event: string, fields?: Record<string, unknown>) => {
        lines.push({ event, fields: fields ?? {} });
      },
    };
    const refused = await sweepRetiredFiles({
      store: refusing((key) => key.startsWith('1/')),
      requestId: newId(),
      logger,
    });
    expect(refused.packageLabels).toMatchObject({ deleted: 1, failures: 2, failed: 0, waiting: 1 });
    expect(lines.find((l) => l.event === 'files.package_labels_run')?.fields).toMatchObject({
      waiting: 1,
    });
    const done = await sweepRetiredFiles({ store, requestId: newId(), logger });
    expect(done.packageLabels).toMatchObject({ deleted: 2, waiting: 0 });
  });

  it('says so too when a company has more than one run lists', async () => {
    // As many sheets as one list answers, and one more.
    const first = await packageLabelsIn(store, 1);
    const ids = Array.from({ length: PACKAGE_LABELS_SWEEP_LIMIT }, () => newId());
    await asMigrator(
      (
        m,
      ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                  status, created_at, created_by)
               select n.id, 1, 'package_label_sheet', f.bucket, '1/package_label_sheet/' || n.id || '.pdf',
                      f.name, f.content_type, f.size, f.sha256, 'ready', f.created_at, f.created_by
                 from files f, unnest(${ids}::uuid[]) as n(id)
                where f.id = ${first.id}`,
    );
    const sweep = async () =>
      (await sweepRetiredFiles({ store, requestId: newId(), logger: silent })).packageLabels;
    expect(await sweep()).toMatchObject({ deleted: PACKAGE_LABELS_SWEEP_LIMIT, waiting: 1 });
    expect(await sweep()).toMatchObject({ deleted: 1, waiting: 0 });
  });

  it('reaches every company’s labels, whichever company’s the store refuses slowly', async () => {
    for (let i = 0; i < 3; i += 1) await packageLabelsIn(store, 1);
    const theirs = await packageLabelsIn(store, 2);
    const start = later().getTime();
    let clock = start;
    const slow: FileStore = {
      ...store,
      delete: (key) => {
        if (key.startsWith('2/')) return store.delete(key);
        clock += 2_000;
        return Promise.reject(new Error('the store refuses this file'));
      },
    };
    for (let hour = 0; hour < (await companyCount()); hour += 1) {
      clock = start + hour * HOUR_MS;
      await sweepRetiredFiles({
        store: slow,
        requestId: newId(),
        logger: silent,
        budgetMs: 5_000,
        now: () => new Date(clock),
      });
    }
    expect(await deletedAt(theirs.id)).toBeInstanceOf(Date);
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

  it('tells of what the store refuses before any step, so a step that fails keeps it from no one', async () => {
    const { fileId } = await pendingUpload(1, true);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`select set_config('app.permissions', 'files.process:entity', true)`;
        await tx`update files set delete_refused_since = now() - interval '3 days' where id = ${fileId}`;
      }),
    );
    const { keyValue } = defaultAuthDeps();
    await keyValue.del('files:refused:told');
    // Every step fails: none reads a list or records anything.
    let told: string | undefined;
    state.purgeFails = true;
    state.fails = (name) => {
      if (name !== 'files.refused') told ??= name;
      return name !== 'files.refused';
    };
    try {
      expect((await call('{}', sign('{}'))).status).toBe(500);
    } finally {
      state.purgeFails = false;
      state.fails = () => false;
    }
    expect(told).toBeDefined();
    expect(await keyValue.get('files:refused:told')).toMatch(/:import/);
  });

  it('answers the package labels’ counts beside the replaced files’', async () => {
    const sheet = await packageLabelsIn(files);
    const response = await call('{}', sign('{}'));
    expect(response.status).toBe(200);
    const answer = (await response.json()) as Record<string, Record<string, unknown>>;
    expect(answer.packageLabels?.deleted).toBeGreaterThanOrEqual(1);
    expect(answer.packageLabels?.failures).toBe(0);
    expect(answer.packageLabels).toMatchObject({ failed: 0, waiting: 0 });
    expect(Object.keys(answer.retired ?? {}).sort()).toEqual(Object.keys(NONE).sort());
    expect(files.objects.has(sheet.key)).toBe(false);
  });

  it('holds the store against the rows last of all, and only counts the first time', async () => {
    const lost = uploadKey(1, 'quote_pdf', newId(), 'application/pdf');
    files = memoryFileStore(`sweep-${newId().slice(-12)}`);
    state.store = files;
    await files.put(lost, PAGE, 'application/pdf');
    const object = files.objects.get(lost);
    if (object !== undefined) object.storedAt = new Date(Date.now() - 9 * 24 * 60 * 60 * 1000);
    const response = await call('{}', sign('{}'));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      storedRound: { round: 'finished', deletes: false, listed: 1, deleted: 0, refused: 0 },
      notDeleted: 0,
    });
    expect(files.objects.has(lost)).toBe(true);
  });

  it('counts the hour as failed when the store does not list its files, every other step done', async () => {
    files = memoryFileStore(`sweep-${newId().slice(-12)}`);
    const sheet = await packageLabelsIn(files);
    state.store = {
      ...files,
      list: () => Promise.reject(new Error('the store did not answer a listing')),
    };
    expect((await call('{}', sign('{}'))).status).toBe(500);
    expect(await deletedAt(sheet.id)).toBeInstanceOf(Date);
  });

  it('records a sheet the next hour when its bytes went but the record failed', async () => {
    const sheet = await packageLabelsIn(files);
    // An upload begun a day ago, which a later step of the same run refuses.
    const stale = await pendingUpload(25, true);
    state.fails = (name) => name === 'files.package_label.expire';
    expect((await call('{}', sign('{}'))).status).toBe(500);
    state.fails = () => false;
    // The later steps had their turn all the same.
    expect(await fileOf(stale.fileId)).toMatchObject({ status: 'rejected' });
    expect(files.objects.has(stale.key)).toBe(false);
    expect(files.objects.has(sheet.key)).toBe(false);
    expect(await deletedAt(sheet.id)).toBeNull();
    // A key already gone is no error to the store, so the next run records it.
    expect((await call('{}', sign('{}'))).status).toBe(200);
    expect(await deletedAt(sheet.id)).toBeInstanceOf(Date);
  });
});
