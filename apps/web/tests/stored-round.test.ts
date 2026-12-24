import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type FilePurpose,
  type StoredRoundCounts,
} from '@shakti/contracts';
import { asMigrator, closeDb, principalFor, testTag } from '@shakti/db/testing';
import {
  deleteUnheldFile,
  executeCommand,
  executeQuery,
  memoryFileStore,
  reserveFile,
  sha256Hex,
  storedKeysStanding,
  storeRowFirst,
  type FileStore,
} from '@shakti/domain';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Domain from '@shakti/domain';
import {
  ownsBucket,
  runStoredRound,
  type StoredRoundDeps,
} from '../src/workers/files/stored-round';

/*
 * The round that holds the store against the rows (docs/05-database.md §7). It deletes files, so
 * each reason it has to leave one is proved here: against the real database, on a store and a
 * bucket of each test's own.
 */

const state = vi.hoisted(() => ({
  /** What happens once the rows were asked for a page, before anything is done with the answer. */
  afterStanding: undefined as (() => Promise<void>) | undefined,
}));
vi.mock('@shakti/domain', async (importOriginal) => {
  const real = await importOriginal<typeof Domain>();
  const executeQuery: typeof real.executeQuery = async (principal, scope, query, options) => {
    const answer = await real.executeQuery(principal, scope, query, options);
    if (options?.name === 'files.round.standing') await state.afterStanding?.();
    return answer;
  };
  return { ...real, executeQuery };
});

afterAll(closeDb);
beforeEach(() => {
  state.afterStanding = undefined;
});

const DAY_MS = 24 * 60 * 60 * 1000;
const BYTES = new TextEncoder().encode('%PDF-1.4 a paper that names a customer');
const worker = (entityId: number) =>
  principalFor('system:workers', [entityId], { id: SYSTEM_WORKERS_PRINCIPAL_ID });

type Store = ReturnType<typeof memoryFileStore>;

/** Bytes under a key, stored `daysAgo` days ago. */
async function lay(store: Store, key: string, daysAgo = 3): Promise<string> {
  await store.put(key, BYTES, 'application/pdf');
  const object = store.objects.get(key);
  if (object === undefined) throw new Error('nothing stored');
  object.storedAt = new Date(Date.now() - daysAgo * DAY_MS);
  return key;
}

interface Row {
  id?: string;
  purpose?: FilePurpose;
  status?: string;
  reason?: string;
  original?: string;
  deleted?: boolean;
  due?: boolean;
  key?: string;
}
/** A file's row in the store's bucket; the key its id names unless another is given. */
async function rowIn(store: Store, row: Row = {}): Promise<string> {
  const id = row.id ?? newId();
  const purpose = row.purpose ?? 'quote_pdf';
  const key = row.key ?? `1/${purpose}/${id}.pdf`;
  const scan = {
    ...(row.reason === undefined ? {} : { rejectReason: row.reason }),
    ...(row.original === undefined ? {} : { originalKey: row.original }),
  };
  await asMigrator(
    (
      m,
    ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                status, scan_result, deleted_at, bytes_pending, created_by)
      values (${id}, 1, ${purpose}, ${store.bucket}, ${key}, 'a.pdf', 'application/pdf', 38,
              ${sha256Hex(BYTES)}, ${row.status ?? 'ready'}, ${m.json(scan)},
              ${row.deleted === true || row.due === true ? new Date() : null}, ${row.due === true},
              ${SYSTEM_WORKERS_PRINCIPAL_ID})`,
  );
  return key;
}

const silent = { log: () => undefined };
const round = (store: FileStore, more: Partial<StoredRoundDeps> = {}) =>
  runStoredRound({ store, requestId: newId(), owned: true, logger: silent, ...more });

/** A day goes by on this bucket's rounds, so the next one starts. */
const nextDay = (store: FileStore) =>
  asMigrator(
    (m) => m`update retention_runs set started_at = started_at - interval '1 day',
                    finished_at = finished_at - interval '1 day'
              where job = 'stored-files-round' and bucket = ${store.bucket}`,
  );

async function lastCounts(store: FileStore): Promise<StoredRoundCounts | undefined> {
  const [row] = await asMigrator(
    (m) => m<{ counts: StoredRoundCounts }[]>`
      select counts_json as counts from retention_runs
       where job = 'stored-files-round' and bucket = ${store.bucket}
       order by started_at desc, id desc limit 1`,
  );
  return row?.counts;
}

/** A store of its own with some files whose rows stand, so its rounds are trusted. */
async function storeWith(recorded = 6): Promise<Store> {
  const store = memoryFileStore(`round-${testTag(10).toLowerCase()}`);
  for (let n = 0; n < recorded; n += 1) await lay(store, await rowIn(store));
  return store;
}

const orphan = (purpose: FilePurpose = 'quote_pdf', extension = 'pdf') =>
  `1/${purpose}/${newId()}.${extension}`;

describe('the round of stored files', () => {
  it('only counts the first time, then deletes by kind what no row holds', async () => {
    const store = await storeWith();
    const quotes = [await lay(store, orphan()), await lay(store, orphan())];
    const recording = await lay(store, orphan('call_recording', 'mp3'));
    const first = await round(store);
    expect(first).toMatchObject({ round: 'finished', deletes: false, listed: 9, deleted: 0 });
    expect(store.objects.size).toBe(9);
    expect(await lastCounts(store)).toMatchObject({
      recorded: 6,
      unrecorded: { quote_pdf: 2, call_recording: 1 },
      deleted: {},
    });
    // The same day it rests.
    expect(await round(store)).toMatchObject({ round: 'resting', listed: 0 });

    await nextDay(store);
    expect(await round(store)).toMatchObject({ round: 'finished', deletes: true, deleted: 3 });
    for (const key of [...quotes, recording]) expect(await store.get(key), key).toBeUndefined();
    expect(store.objects.size).toBe(6);
    expect(await lastCounts(store)).toMatchObject({
      deleted: { quote_pdf: 2, call_recording: 1 },
    });
    // Each deletion is on the trail by the file's id and kind, never its key.
    const id = quotes[0]?.slice(12, 48) ?? '';
    const audited = await asMigrator(
      (m) => m<{ after: Record<string, unknown>; input: unknown }[]>`
        select after_json as after, input_json as input from audit_logs
         where command = 'files.unheld.delete' and aggregate_id = ${id}`,
    );
    expect(audited).toHaveLength(1);
    expect(audited[0]?.after).toMatchObject({ purpose: 'quote_pdf' });
  });

  it('leaves what is younger than two days, and what it does not know', async () => {
    const store = await storeWith();
    const young = await lay(store, orphan(), 1.9);
    const strange = [
      // No key the app makes: a name, a folder, a kind, a company or an ending of no file of its own.
      await lay(store, 'Ramesh-Kumar.pdf', 400),
      await lay(store, `1/quote_pdf/ramesh-kumar.pdf`, 400),
      await lay(store, `1/no_such_kind/${newId()}.pdf`, 400),
      await lay(store, `987/quote_pdf/${newId()}.pdf`, 400),
      await lay(store, `1/quote_pdf/${newId()}/copy.pdf`, 400),
      await lay(store, `backups/1/quote_pdf/${newId()}.pdf`, 400),
      // A printed paper is a PDF and has no checked copy; a recording is no picture.
      await lay(store, `1/quote_pdf/${newId()}.png`, 400),
      await lay(store, `1/quote_pdf/${newId()}-checked.pdf`, 400),
      await lay(store, `1/call_recording/${newId()}.jpg`, 400),
      await lay(store, `1/survey_photo/${newId()}-checked/p0001.jpg`, 400),
      await lay(store, 'malware-protection-resource-validation-object', 400),
    ];
    const lines: string[] = [];
    const logger = {
      log: (...line: unknown[]) => {
        lines.push(JSON.stringify(line));
      },
    };
    await round(store, { logger });
    await nextDay(store);
    expect(await round(store, { logger })).toMatchObject({ deletes: true, deleted: 0 });
    for (const key of [young, ...strange]) expect(await store.get(key), key).toBeDefined();
    expect(await lastCounts(store)).toMatchObject({ young: 1, unknown: 11, unrecorded: {} });
    // Nor does a line or a record say the name one of them carries.
    expect(lines.join()).not.toMatch(/ramesh/i);
    expect(JSON.stringify(await lastCounts(store))).not.toMatch(/ramesh/i);
  });

  it('leaves whatever a row still holds or has a sweep of its own, and takes what one let go', async () => {
    const store = await storeWith(12);
    const beside = async (row: Row, ending: string) => {
      const id = newId();
      await rowIn(store, { ...row, id });
      return lay(store, `1/${row.purpose ?? 'quote_pdf'}/${id}${ending}`, 30);
    };
    const kept = {
      waiting: await beside({ status: 'pending' }, '.pdf'),
      'a copy the checks just stored': await beside(
        { purpose: 'knowledge', status: 'scanned' },
        '-checked.jpg',
      ),
      'a masked page': await beside(
        { purpose: 'knowledge', status: 'not_scanned' },
        '-checked/p0001.json',
      ),
      'a replaced file': await beside({ status: 'rejected', reason: 'file_replaced' }, '.pdf'),
      'an erased file the store kept': await beside({ due: true }, '.pdf'),
      'a photo no record used, which has a sweep of its own': await beside(
        { purpose: 'survey_photo', status: 'rejected', reason: 'file_unused' },
        '.jpg',
      ),
      'the original of another file': await (async () => {
        const upload = `1/knowledge/${newId()}.pdf`;
        await rowIn(store, { purpose: 'knowledge', original: upload });
        return lay(store, upload, 30);
      })(),
      'a file whose row stands in another store': await (async () => {
        const id = newId();
        await rowIn(memoryFileStore(`elsewhere-${testTag(8).toLowerCase()}`), { id });
        return lay(store, `1/quote_pdf/${id}.pdf`, 30);
      })(),
      'the checked copy': await lay(
        store,
        await rowIn(store, {
          purpose: 'knowledge',
          status: 'rejected',
          reason: 'file_replaced',
        }),
      ),
    };
    const gone = {
      'a refused file': await beside({ status: 'rejected', reason: 'file_infected' }, '.pdf'),
      'a deleted file': await beside({ deleted: true }, '.pdf'),
      'the page of a file that is ready': await beside(
        { purpose: 'knowledge' },
        '-checked/p0003.jpg',
      ),
      'the upload a checked copy replaced': await (async () => {
        const id = newId();
        const upload = `1/whatsapp_media/${id}.jpg`;
        await lay(store, `1/whatsapp_media/${id}-checked.jpg`, 30);
        await rowIn(store, {
          id,
          purpose: 'whatsapp_media',
          key: `1/whatsapp_media/${id}-checked.jpg`,
          original: upload,
        });
        return lay(store, upload, 30);
      })(),
    };
    await round(store);
    await nextDay(store);
    expect(await round(store)).toMatchObject({ deleted: 4 });
    for (const [what, key] of Object.entries(kept))
      expect(await store.get(key), what).toBeDefined();
    for (const [what, key] of Object.entries(gone)) {
      expect(await store.get(key), what).toBeUndefined();
    }
  });

  it('goes on where it stopped, page by page, and leaves no key out', async () => {
    const store = await storeWith(9);
    const lost = [await lay(store, orphan()), await lay(store, orphan('import', 'csv'))];
    const small = { pages: 1, pageSize: 4 };
    const steps = async () => {
      const rounds: string[] = [];
      let listed = 0;
      let deleted = 0;
      do {
        const step = await round(store, small);
        rounds.push(step.round);
        listed += step.listed;
        deleted += step.deleted;
      } while (rounds.at(-1) !== 'finished' && rounds.length < 10);
      return { rounds, listed, deleted };
    };
    expect(await steps()).toEqual({
      rounds: ['under_way', 'under_way', 'finished'],
      listed: 11,
      deleted: 0,
    });
    await nextDay(store);
    expect(await steps()).toMatchObject({ listed: 11, deleted: 2 });
    expect(await lastCounts(store)).toMatchObject({ listed: 11, recorded: 9 });
    for (const key of lost) expect(await store.get(key)).toBeUndefined();
  });

  it('stops for time after the key in hand, and the next run goes on from there', async () => {
    const store = await storeWith(5);
    let clock = Date.now();
    // Every look at the clock takes a second: the run is out of time in the middle of a page.
    const now = () => new Date((clock += 1_000));
    const step = await round(store, { budgetMs: 4_500, now });
    expect(step.round).toBe('under_way');
    expect(step.listed).toBeGreaterThan(0);
    expect(step.listed).toBeLessThan(5);
    const rest = await round(store);
    expect(step.listed + rest.listed).toBe(5);
    expect(await lastCounts(store)).toMatchObject({ listed: 5, recorded: 5 });
  });
});

describe('it deletes nothing', () => {
  /** A store whose first round has only counted, with one file no row holds. */
  async function ready(): Promise<{ store: Store; lost: string }> {
    const store = await storeWith();
    const lost = await lay(store, orphan());
    await round(store);
    await nextDay(store);
    return { store, lost };
  }

  it('while the rows cannot be read in full', async () => {
    const { store, lost } = await ready();
    state.afterStanding = () => Promise.reject(new Error('the database went away'));
    await expect(round(store)).rejects.toThrow('the database went away');
    expect(await store.get(lost)).toBeDefined();

    // An answer that leaves out a key it was asked for is no answer.
    const keys = [...store.objects.keys()];
    const short = {
      tx: {
        execute: () =>
          Promise.resolve(keys.slice(1).map((key) => ({ key, standing: 'unrecorded' }))),
      },
    };
    await expect(storedKeysStanding(short as never, store.bucket, keys)).rejects.toThrow(
      'not read in full',
    );
    // The database itself refuses to answer where row security would hide a row from it: here the
    // question is handed to a role that row security holds, and all of it is taken back.
    const asked = asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`create role stored_round_reader nologin`;
        await tx`grant stored_round_reader to current_user`;
        await tx`grant usage, create on schema app to stored_round_reader`;
        await tx`grant usage on schema public to stored_round_reader`;
        await tx`grant select on all tables in schema public to stored_round_reader`;
        await tx`alter function app.stored_keys_standing(text, text[]) owner to stored_round_reader`;
        await tx`select set_config('app.user_id', ${SYSTEM_WORKERS_PRINCIPAL_ID}, true),
                        set_config('app.role', 'system:workers', true),
                        set_config('app.permissions', 'files.process:all,files.process:entity', true)`;
        return tx`select * from app.stored_keys_standing(${store.bucket}, ${keys})`;
      }),
    );
    await expect(asked).rejects.toThrow('the rows cannot be read in full');
  });

  it('of a page the store did not list: the run ends there, and the next asks for it again', async () => {
    const store = await storeWith(9);
    const [early, late] = [
      `1/call_recording/${newId()}.mp3`,
      `1/quote_pdf/ffffffff-ffff-7fff-8fff-${newId().slice(-12)}.pdf`,
    ];
    await lay(store, early);
    await lay(store, late);
    await round(store);
    await nextDay(store);
    const before = await lastCounts(store);
    // The very first page: nothing is deleted and nothing is recorded.
    const deaf: FileStore = {
      ...store,
      list: () => Promise.reject(new Error('the store did not answer a listing within 8000 ms')),
    };
    await expect(round(deaf)).rejects.toThrow('did not answer a listing');
    expect(store.objects.size).toBe(11);
    expect(await lastCounts(store)).toEqual(before);

    // The second page: what the first held is done, and nothing of the second is touched.
    let asked = 0;
    const failing: FileStore = {
      ...store,
      list: (prefix, options) => {
        asked += 1;
        return asked === 1
          ? store.list(prefix, options)
          : Promise.reject(new Error('the store did not answer a listing within 8000 ms'));
      },
    };
    await expect(round(failing, { pageSize: 5 })).rejects.toThrow('did not answer a listing');
    expect(await store.get(early)).toBeUndefined();
    expect(await store.get(late)).toBeDefined();
    expect(store.objects.size).toBe(10);
    expect(await round(store, { pageSize: 5 })).toMatchObject({
      round: 'finished',
      listed: 6,
      deleted: 1,
    });
    expect(await store.get(late)).toBeUndefined();
    expect(await lastCounts(store)).toMatchObject({
      listed: 11,
      deleted: { call_recording: 1, quote_pdf: 1 },
    });
  });

  it('in a bucket the environment does not own, however often it counts', async () => {
    const { store, lost } = await ready();
    for (let day = 0; day < 3; day += 1) {
      expect(await round(store, { owned: false })).toMatchObject({ deletes: false, deleted: 0 });
      await nextDay(store);
    }
    expect(await store.get(lost)).toBeDefined();
  });

  it('where the database knows fewer of the files than it does not: it is another’s', async () => {
    const store = await storeWith(2);
    const others = [
      await lay(store, orphan()),
      await lay(store, orphan()),
      await lay(store, orphan()),
    ];
    const lines: string[] = [];
    const logger = {
      log: (_level: string, event: string) => {
        lines.push(event);
      },
    };
    await round(store, { logger });
    expect(lines).toContain('files.round_not_trusted');
    await nextDay(store);
    expect(await round(store)).toMatchObject({ deletes: false, deleted: 0 });
    // Nor by the command asked for directly.
    expect(
      await executeCommand(
        worker(1),
        { entityIds: [1] },
        deleteUnheldFile,
        {
          entityId: 1,
          bucket: store.bucket,
          key: others[0],
          storedAt: new Date(Date.now() - 9 * DAY_MS).toISOString(),
        },
        { fileStore: store },
      ),
    ).toEqual({ deleted: false });
    expect(store.objects.size).toBe(5);
  });

  it('by the command alone: of a young key, another company’s, or a round’s first', async () => {
    const { store, lost } = await ready();
    const ask = (more: Record<string, unknown>, entityId = 1) =>
      executeCommand(
        worker(entityId),
        { entityIds: [entityId] },
        deleteUnheldFile,
        {
          entityId,
          bucket: store.bucket,
          key: lost,
          storedAt: new Date(Date.now() - 3 * DAY_MS).toISOString(),
          ...more,
        },
        { fileStore: store },
      );
    // An hour short of two days by the database's clock, whatever the round believed.
    expect(await ask({ storedAt: new Date(Date.now() - 47 * 3_600_000).toISOString() })).toEqual({
      deleted: false,
    });
    expect(await ask({}, 2)).toEqual({ deleted: false });
    await expect(ask({ entityId: 2 })).rejects.toMatchObject({ code: 'forbidden' });
    const fresh = await storeWith();
    const early = await lay(fresh, orphan());
    expect(
      await executeCommand(
        worker(1),
        { entityIds: [1] },
        deleteUnheldFile,
        {
          entityId: 1,
          bucket: fresh.bucket,
          key: early,
          storedAt: new Date(Date.now() - 9 * DAY_MS).toISOString(),
        },
        { fileStore: fresh },
      ),
    ).toEqual({ deleted: false });
    expect(await store.get(lost)).toBeDefined();
    expect(await ask({})).toEqual({ deleted: true });
  });

  it('of a kind whose own switch is off: those are counted', async () => {
    const store = await storeWith();
    const media = await lay(store, orphan('whatsapp_media', 'jpg'));
    const countOnly = new Set(['whatsapp_media'] as const);
    await round(store, { countOnly });
    await nextDay(store);
    expect(await round(store, { countOnly })).toMatchObject({ deletes: true, deleted: 0 });
    expect(await store.get(media)).toBeDefined();
    expect(await lastCounts(store)).toMatchObject({ unrecorded: { whatsapp_media: 1 } });
    await nextDay(store);
    expect(await round(store)).toMatchObject({ deleted: 1 });
  });
});

describe('a row written while the listing runs', () => {
  async function ready() {
    const store = await storeWith();
    const id = newId();
    const lost = await lay(store, `1/privacy_export/${id}.zip`);
    await round(store);
    await nextDay(store);
    return { store, id, lost };
  }

  it('saves its file: the rows are asked for again just before the deletion', async () => {
    const { store, id, lost } = await ready();
    state.afterStanding = async () => {
      state.afterStanding = undefined;
      await rowIn(store, { id, purpose: 'privacy_export', key: lost });
    };
    expect(await round(store)).toMatchObject({ deletes: true, deleted: 0 });
    expect(await store.get(lost)).toBeDefined();
  });

  it('saves its file when it is written and not yet committed: the deletion waits for it', async () => {
    const { store, id, lost } = await ready();
    let commit: () => void = () => undefined;
    const committed = new Promise<void>((done) => {
      commit = done;
    });
    let written: () => void = () => undefined;
    const inserted = new Promise<void>((done) => {
      written = done;
    });
    const writer = asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                    status, created_by)
          values (${id}, 1, 'privacy_export', ${store.bucket}, ${lost}, 'a.zip', 'application/zip', 38,
                  ${sha256Hex(BYTES)}, 'pending', ${SYSTEM_WORKERS_PRINCIPAL_ID})`;
        written();
        await committed;
      }),
    );
    await inserted;
    const running = round(store);
    await new Promise((done) => setTimeout(done, 300));
    commit();
    await writer;
    expect(await running).toMatchObject({ deletes: true, deleted: 0 });
    expect(await store.get(lost)).toBeDefined();
  });

  it('waits for a deletion under way, and then its writer stores the bytes anew', async () => {
    const { store, id, lost } = await ready();
    let deleting: () => void = () => undefined;
    const begun = new Promise<void>((done) => {
      deleting = done;
    });
    const slow: FileStore = {
      ...store,
      delete: async (key) => {
        deleting();
        await new Promise((done) => setTimeout(done, 400));
        await store.delete(key);
      },
    };
    const running = round(slow);
    await begun;
    // A delivery of the same file, by the one way anything is stored, beside the deletion.
    const file = {
      entityId: 1,
      fileId: id,
      purpose: 'privacy_export',
      bucket: store.bucket,
      key: lost,
      name: 'a.zip',
      contentType: 'application/zip',
      size: BYTES.length,
      sha256: sha256Hex(BYTES),
    } as const;
    const stored = await storeRowFirst({
      store,
      key: lost,
      bytes: BYTES,
      contentType: file.contentType,
      reserve: async () =>
        (await executeCommand(worker(1), { entityIds: [1] }, reserveFile, file)).reservation,
      record: () => Promise.resolve('recorded'),
    });
    expect(stored).toMatchObject({ outcome: 'stored' });
    expect(await running).toMatchObject({ deleted: 1 });
    // The row stands, and so do its bytes: the ones stored after the deletion.
    expect(await store.get(lost)).toEqual(BYTES);
  });
});

describe('under a legal hold', () => {
  const hold = (entityId: number | null, enabled = true) =>
    asMigrator(
      (m) => m`insert into feature_flags (id, key, entity_id, enabled)
        values (${newId()}, 'files.legal_hold', ${entityId}, ${enabled})`,
    );
  const lift = () => asMigrator((m) => m`delete from feature_flags where key = 'files.legal_hold'`);
  beforeEach(lift);
  afterEach(lift);

  /** A store past its first round, with a lost file of company 1 and one of company 2. */
  async function ready() {
    const store = await storeWith();
    const lost = {
      one: await lay(store, orphan()),
      two: await lay(store, `2/quote_pdf/${newId()}.pdf`),
    };
    await round(store);
    await nextDay(store);
    return { store, lost };
  }

  it('of one company, only the others’ go; lifted, its own do', async () => {
    const { store, lost } = await ready();
    await hold(1);
    expect(await round(store)).toMatchObject({ deletes: true, deleted: 1, held: 1 });
    expect(await store.get(lost.one)).toBeDefined();
    expect(await store.get(lost.two)).toBeUndefined();
    // Held, they are counted all the same.
    expect(await lastCounts(store)).toMatchObject({ unrecorded: { quote_pdf: 2 } });
    await lift();
    await nextDay(store);
    expect(await round(store)).toMatchObject({ deleted: 1, held: 0 });
    expect(await store.get(lost.one)).toBeUndefined();
  });

  it('of the whole group, nothing goes, though a company’s own row is off', async () => {
    const { store } = await ready();
    await hold(null);
    await hold(1, false);
    expect(await round(store)).toMatchObject({ deleted: 0, held: 2 });
    expect(store.objects.size).toBe(8);
  });

  it('set while the round runs, what is not gone yet stays', async () => {
    const { store, lost } = await ready();
    // The hold comes after the round read who is held, and before it deletes anything.
    state.afterStanding = async () => {
      state.afterStanding = undefined;
      await hold(1);
    };
    expect(await round(store)).toMatchObject({ deletes: true, deleted: 1, held: 0 });
    expect(await store.get(lost.one)).toBeDefined();
    expect(await store.get(lost.two)).toBeUndefined();
  });

  it('or none, a key that names no company of ours is never deleted', async () => {
    const store = await storeWith();
    const nobody = [
      await lay(store, `quote_pdf/${newId()}.pdf`, 400),
      await lay(store, `987/quote_pdf/${newId()}.pdf`, 400),
      await lay(store, `${newId()}.pdf`, 400),
    ];
    await round(store);
    for (const held of [true, false]) {
      await nextDay(store);
      if (held) await hold(2);
      else await lift();
      expect(await round(store), String(held)).toMatchObject({ deletes: true, deleted: 0 });
      for (const key of nobody) expect(await store.get(key), key).toBeDefined();
    }
  });
});

describe('what the store will not delete', () => {
  it('is counted by company and kind, tried again, and costs the others nothing', async () => {
    const store = await storeWith(12);
    const stuck = [];
    for (let n = 0; n < 5; n += 1) stuck.push(await lay(store, orphan('call_transcript', 'txt')));
    const other = await lay(store, `2/quote_pdf/${newId()}.pdf`);
    const refusing: FileStore = {
      ...store,
      delete: (key) =>
        key.startsWith('1/') ? Promise.reject(new Error('kept')) : store.delete(key),
    };
    await round(store);
    await nextDay(store);
    // Three refusals of a company, and the rest of its files wait for the next round.
    expect(await round(refusing)).toMatchObject({ refused: 3, deleted: 1 });
    expect(await store.get(other)).toBeUndefined();
    expect(await lastCounts(store)).toMatchObject({ refused: { '1:call_transcript': 3 } });
    await nextDay(store);
    expect(await round(store)).toMatchObject({ refused: 0, deleted: 5 });
  });
});

describe('ownsBucket', () => {
  const s3 = (bucket: string, environment?: string) =>
    ({
      FILES_BUCKET: bucket,
      FILES_KMS_KEY_ID: 'alias/any',
      ...(environment === undefined ? {} : { BOS_ENVIRONMENT: environment }),
    }) as unknown as NodeJS.ProcessEnv;

  it('takes only the bucket the environment’s files stack made', () => {
    const live = 'shakti-prime-production-files';
    expect(ownsBucket(live, s3(live, 'production'))).toBe(true);
    expect(ownsBucket(live, s3(live, 'preview'))).toBe(false);
    expect(ownsBucket(live, s3(live, 'local'))).toBe(false);
    expect(ownsBucket(live, s3(live))).toBe(false);
    expect(ownsBucket('shakti-prime--files', s3('shakti-prime--files', ''))).toBe(false);
    // A developer's folder.
    expect(ownsBucket('local', {} as NodeJS.ProcessEnv)).toBe(true);
  });
});

describe('who may ask', () => {
  it('is the worker alone, for how a key stands', async () => {
    for (const role of ['executive', 'general_manager', 'agent:concierge'] as const) {
      await expect(
        executeQuery(
          principalFor(role, [1]),
          { entityIds: [1] },
          (ctx) => storedKeysStanding(ctx, 'local', [orphan()]),
          { pool: 'app_user' },
        ),
      ).rejects.toMatchObject({ cause: { code: '42501' } });
    }
  });
});
