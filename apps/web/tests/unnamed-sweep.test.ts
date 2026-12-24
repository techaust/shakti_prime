import {
  FILES_LEGAL_HOLD_FLAG,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type FilePurpose,
  type RenderedFilePurpose,
} from '@shakti/contracts';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  entityMatrixFixture,
  principalFor,
  recordNaming,
  removeEntityMatrixFixture,
} from '@shakti/db/testing';
import {
  executeCommand,
  memoryFileStore,
  recordRenderedFile,
  sha256Hex,
  uploadKey,
  type FileStore,
} from '@shakti/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Domain from '@shakti/domain';

// The sweep of what no record and no file row names (docs/05-database.md §7), outside a Next.js
// request: the file store is a stand-in; the commands, the queries and the database are real.
const state = vi.hoisted((): { fails: (name: string, entityId: number) => boolean } => ({
  fails: () => false,
}));
vi.mock('@shakti/domain', async (importOriginal) => {
  const real = await importOriginal<typeof Domain>();
  const executeCommand: typeof real.executeCommand = (principal, scope, command, ...rest) =>
    state.fails(command.name, scope.entityIds?.[0] ?? 0)
      ? Promise.reject(new Error('the command failed'))
      : real.executeCommand(principal, scope, command, ...rest);
  const executeQuery: typeof real.executeQuery = (principal, scope, query, options) =>
    state.fails(options?.name ?? '', scope.entityIds?.[0] ?? 0)
      ? Promise.reject(new Error('the list failed'))
      : real.executeQuery(principal, scope, query, options);
  return { ...real, executeCommand, executeQuery };
});
const { PRINTED_PAGES_PER_COMPANY, sweepUnnamed } =
  await import('../src/workers/files/sweep-unnamed');
const { RETIRED_AFTER_MS, RETIRED_REFUSALS_PER_COMPANY } =
  await import('../src/workers/files/sweep-retired');

const HOUR_MS = 60 * 60 * 1000;
const BYTES = new TextEncoder().encode('bytes');
const silent = { log: () => undefined };
/** The clock of a run past the hour a refused file waits. */
const later = () => new Date(Date.now() + RETIRED_AFTER_MS + 60_000);

let store: ReturnType<typeof memoryFileStore>;
let person: string;

beforeAll(async () => {
  await removeEntityMatrixFixture();
  await entityMatrixFixture();
  person = (await createTestPrincipal('field_engineer', [1])).id;
  // What an earlier suite left that no record names goes first, so the counts are of this one's.
  await sweepUnnamed({
    store: memoryFileStore(`unnamed-${newId()}`),
    requestId: newId(),
    logger: silent,
  });
});
beforeEach(async () => {
  store = memoryFileStore(`unnamed-${newId()}`);
  state.fails = () => false;
  await asMigrator(
    (m) =>
      m`delete from retention_runs where job in ('field-files-unused', 'printed-files-unnamed')`,
  );
});
afterAll(async () => {
  await removeEntityMatrixFixture();
  await closeDb();
});

const sweep = (more: Partial<Parameters<typeof sweepUnnamed>[0]> = {}) =>
  sweepUnnamed({ store, requestId: newId(), logger: silent, ...more });

/** A photo as its checks left it, which came `age` ago, with the upload it was made from. */
async function photo(purpose: FilePurpose = 'survey_photo', entityId = 1, age = '61 days') {
  const id = newId();
  const key = `${String(entityId)}/${purpose}/${id}-checked.jpg`;
  const original = uploadKey(entityId, purpose, id, 'image/jpeg');
  await store.put(key, BYTES, 'image/jpeg');
  await store.put(original, BYTES, 'image/jpeg');
  await asMigrator(
    (
      m,
    ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status,
                              scan_result, created_by, created_at, updated_at)
      values (${id}, ${entityId}, ${purpose}, ${store.bucket}, ${key}, 'Gate of Ramesh.jpg', 'image/jpeg',
              ${BYTES.length}, ${sha256Hex(BYTES)}, 'ready', ${m.json({ originalKey: original })}, ${person},
              now() - ${age}::interval, now() - ${age}::interval)`,
  );
  return { id, key, original };
}
async function rowOf(id: string) {
  const [row] = await asMigrator(
    (m) => m<{ status: string; gone: boolean }[]>`
      select status, deleted_at is not null as gone from files where id = ${id}`,
  );
  return row;
}

/** A print stored `hours` ago whose file was never recorded. */
async function lostPrint(purpose: RenderedFilePurpose = 'quote_pdf', entityId = 1, hours = 25) {
  const id = newId();
  const key = uploadKey(entityId, purpose, id, 'application/pdf');
  await store.put(key, BYTES, 'application/pdf');
  const object = store.objects.get(key);
  if (object === undefined) throw new Error('the bytes were not stored');
  object.storedAt = new Date(Date.now() - hours * HOUR_MS);
  return { id, key };
}
/** The same print, recorded as the render worker records it. */
async function record(print: { id: string; key: string }, purpose: RenderedFilePurpose) {
  const workers = principalFor('system:workers', [1], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
  await executeCommand(workers, { entityIds: [1], requestId: newId() }, recordRenderedFile, {
    entityId: 1,
    fileId: print.id,
    purpose,
    bucket: store.bucket,
    key: print.key,
    name: 'Paper.pdf',
    size: BYTES.length,
    sha256: sha256Hex(BYTES),
  });
}

describe('the photos and signatures no record names', () => {
  it('are refused first and deleted at a later run, both copies, in every company', async () => {
    const [mine, theirs] = [await photo(), await photo('attendance_selfie', 2)];
    const named = await photo('expense_receipt');
    await asMigrator((m) => m.begin((tx) => recordNaming(tx, 'expense_receipt', 1, named.id)));
    const young = await photo('qc_photo', 1, '59 days');

    const first = await sweep();
    expect(first.unusedFiles).toMatchObject({ retired: 2, deleted: 0, failures: 0, failed: 0 });
    expect(await rowOf(mine.id)).toEqual({ status: 'rejected', gone: false });
    expect(store.objects.has(mine.key)).toBe(true);
    // Within the hour nothing goes.
    expect((await sweep()).unusedFiles).toMatchObject({ retired: 0, deleted: 0 });

    const second = await sweep({ now: later });
    expect(second.unusedFiles).toMatchObject({ retired: 0, deleted: 2, failures: 0, waiting: 0 });
    for (const file of [mine, theirs]) {
      expect(await rowOf(file.id)).toEqual({ status: 'rejected', gone: true });
      expect(store.objects.has(file.key)).toBe(false);
      expect(store.objects.has(file.original)).toBe(false);
    }
    for (const file of [named, young]) {
      expect(await rowOf(file.id)).toEqual({ status: 'ready', gone: false });
      expect(store.objects.has(file.key)).toBe(true);
    }
  });

  it('wait while the store refuses, never recorded gone while a copy remains', async () => {
    const file = await photo();
    await sweep();
    const lines: { event: string; fields: string }[] = [];
    // The checked copy goes and the upload's does not.
    const half: FileStore = {
      ...store,
      delete: (key) =>
        key === file.original ? Promise.reject(new Error('the store is down')) : store.delete(key),
    };
    const refused = await sweep({
      store: half,
      now: later,
      logger: { log: (_l, event, fields) => lines.push({ event, fields: JSON.stringify(fields) }) },
    });
    expect(refused.unusedFiles).toMatchObject({ deleted: 0, failures: 1, waiting: 1 });
    expect(await rowOf(file.id)).toEqual({ status: 'rejected', gone: false });
    const [line] = lines.filter((l) => l.event === 'files.unused_delete_failed');
    expect(line?.fields).toContain(file.id);
    expect(line?.fields).not.toContain('Ramesh');

    expect((await sweep({ now: later })).unusedFiles).toMatchObject({ deleted: 1, failures: 0 });
    expect(await rowOf(file.id)).toEqual({ status: 'rejected', gone: true });
  });

  it('go on where a run ran out of time, or could not record what it deleted', async () => {
    const files = [await photo(), await photo(), await photo()];
    await sweep();
    const start = later().getTime();
    let clock = start;
    const slow: FileStore = {
      ...store,
      delete: (key) => {
        clock += 1_000;
        return store.delete(key);
      },
    };
    // Two thirds of six seconds are the photos': two of them, of two copies each.
    const run = await sweep({ store: slow, budgetMs: 6_000, now: () => new Date(clock) });
    expect(run.unusedFiles).toMatchObject({ deleted: 2, waiting: 1 });

    state.fails = (name, entityId) => entityId === 1 && name === 'files.unused.record_deleted';
    expect((await sweep({ now: later })).unusedFiles).toMatchObject({ deleted: 0, failed: 1 });
    state.fails = () => false;
    // Its bytes are gone already, which is no error to the store.
    expect((await sweep({ now: later })).unusedFiles).toMatchObject({ deleted: 1, failed: 0 });
    for (const file of files) expect(await rowOf(file.id)).toMatchObject({ gone: true });
  });

  it('cost no other company its turn when one company’s pass fails', async () => {
    const [mine, theirs] = [await photo(), await photo('signature', 2)];
    state.fails = (name, entityId) => entityId === 1 && name === 'files.unused.retire';
    expect((await sweep()).unusedFiles).toMatchObject({ retired: 1, failed: 1 });
    expect(await rowOf(mine.id)).toMatchObject({ status: 'ready' });
    expect(await rowOf(theirs.id)).toMatchObject({ status: 'rejected' });
  });
});

describe('the prints whose file was never recorded', () => {
  it('lose their bytes a day after they were stored, and one with a row never does', async () => {
    const lost = [
      await lostPrint('quote_pdf'),
      await lostPrint('challan_pdf'),
      await lostPrint('role_guide', 2),
    ];
    const young = await lostPrint('quote_pdf', 1, 23);
    const kept = await lostPrint('proforma_pdf', 1, 9_000);
    await record(kept, 'proforma_pdf');
    // What is no printed paper's is not looked at, whoever put it there.
    const others = [
      `1/survey_photo/${newId()}.jpg`,
      `1/salary_sheet/${newId()}.xlsx`,
      `1/quote_pdf/${newId()}.png`,
    ];
    for (const key of others) {
      await store.put(key, BYTES, 'image/jpeg');
      const object = store.objects.get(key);
      if (object !== undefined) object.storedAt = new Date(0);
    }
    const listed: string[] = [];
    const watched: FileStore = {
      ...store,
      list: (prefix, options) => {
        listed.push(prefix);
        return store.list(prefix, options);
      },
    };
    const run = await sweep({ store: watched });
    expect(run.printedKeys).toMatchObject({ deleted: 3, failures: 0, failed: 0 });
    for (const { key } of lost) expect(store.objects.has(key)).toBe(false);
    for (const key of [young.key, kept.key, ...others]) expect(store.objects.has(key)).toBe(true);
    expect(listed.every((prefix) => /^\d+\/[a-z_]+\/$/.test(prefix))).toBe(true);
    expect(new Set(listed.map((prefix) => prefix.split('/')[1]))).toEqual(
      new Set([
        'quote_pdf',
        'print_proof',
        'label_sheet',
        'package_label_sheet',
        'purchase_order_pdf',
        'proforma_pdf',
        'role_guide',
        'challan_pdf',
        'handover_kit_pdf',
        'discom_pack_pdf',
      ]),
    );
    expect((await sweep()).printedKeys).toMatchObject({ deleted: 0, failures: 0 });
  });

  it('keep one whose file is recorded while the run looks at it', async () => {
    const [first, second] = [await lostPrint('quote_pdf'), await lostPrint('quote_pdf')];
    // The queue sends the second print's job again while the first one's bytes are deleted.
    const racing: FileStore = {
      ...store,
      delete: async (key) => {
        await store.delete(key);
        if (key === first.key) await record(second, 'quote_pdf');
      },
    };
    expect((await sweep({ store: racing })).printedKeys).toMatchObject({ deleted: 1 });
    expect(store.objects.has(second.key)).toBe(true);
  });

  it('are looked at from where the last run stopped, then from the start again', async () => {
    // One key a page: a run stops at its most pages, one short of the end of the quotes.
    const paged: FileStore = {
      ...store,
      list: (prefix, options) => store.list(prefix, { ...options, limit: 1 }),
    };
    const prints: { id: string; key: string }[] = [];
    // The folders before the quotes take a page each.
    const before = 8;
    for (let i = 0; i <= PRINTED_PAGES_PER_COMPANY - before; i += 1) {
      prints.push(await lostPrint('quote_pdf'));
    }
    const held = () => prints.filter((p) => store.objects.has(p.key)).length;
    await sweep({ store: paged });
    expect(held()).toBe(1);
    await sweep({ store: paged });
    expect(held()).toBe(0);
    // The run after that starts at the first folder.
    const early = await lostPrint('challan_pdf');
    await sweep({ store: paged });
    await sweep({ store: paged });
    expect(store.objects.has(early.key)).toBe(false);
  });

  it('leave a company after a few refusals, and meet them again', async () => {
    const prints = [];
    for (let i = 0; i < 5; i += 1) prints.push(await lostPrint('quote_pdf'));
    const theirs = await lostPrint('quote_pdf', 2);
    const down: FileStore = {
      ...store,
      delete: (key) =>
        key.startsWith('1/') ? Promise.reject(new Error('the store is down')) : store.delete(key),
    };
    const run = await sweep({ store: down });
    expect(run.printedKeys).toMatchObject({ deleted: 1, failures: RETIRED_REFUSALS_PER_COMPANY });
    expect(store.objects.has(theirs.key)).toBe(false);
    for (let hour = 0; hour < 3; hour += 1) await sweep();
    expect(prints.filter((p) => store.objects.has(p.key))).toEqual([]);
  });
});

it('nothing goes under a legal hold, nor without a store', async () => {
  const file = await photo();
  const print = await lostPrint();
  await asMigrator(
    (m) => m`insert into feature_flags (id, key, entity_id, enabled)
      values (${newId()}, ${FILES_LEGAL_HOLD_FLAG}, null, true)`,
  );
  try {
    const held = await sweep();
    expect(held.unusedFiles).toMatchObject({ retired: 0, deleted: 0 });
    expect(held.printedKeys).toMatchObject({ deleted: 0 });
  } finally {
    await asMigrator((m) => m`delete from feature_flags where key = ${FILES_LEGAL_HOLD_FLAG}`);
  }
  const none = await sweep({ store: undefined });
  expect(none.unusedFiles).toMatchObject({ companies: 0, retired: 0 });
  expect(await rowOf(file.id)).toEqual({ status: 'ready', gone: false });
  expect(store.objects.has(print.key)).toBe(true);
});
