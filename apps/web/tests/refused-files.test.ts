import { newId, SYSTEM_WORKERS_PRINCIPAL_ID, type FilePurpose } from '@shakti/contracts';
import { asMigrator, closeDb, principalFor, testTag } from '@shakti/db/testing';
import {
  dropFileBytes,
  executeCommand,
  memoryFileStore,
  memoryKeyValue,
  recordRefusedFiles,
  sha256Hex,
  type FileStore,
} from '@shakti/domain';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryAlertSink } from '../src/observability/alerts';
import { sweepCalls } from '../src/workers/calls/sweep-calls';
import { expireSelfies } from '../src/workers/files/expire-selfies';
import { purgeImports } from '../src/workers/files/purge-imports';
import { tellRefusedFiles } from '../src/workers/files/refused-notice';
import { sweepRetiredFiles } from '../src/workers/files/sweep-retired';
import { sweepAbandonedUploads } from '../src/workers/files/sweep-uploads';
import { sweepErasedFiles } from '../src/workers/privacy/erased-files-event';
import { sweepPrivacyExports } from '../src/workers/privacy/sweep-exports';

/*
 * A file the store will not delete (docs/04-architecture.md §9): every sweep that is refused marks
 * the file, and once a mark is two days old whoever looks after the system is told, once for each
 * company and kind, on the notice of the hourly files sweep.
 */

afterAll(closeDb);

const BYTES = new TextEncoder().encode('%PDF-1.4 a name');
type Store = ReturnType<typeof memoryFileStore>;
let store: Store;
let refusing: FileStore;
beforeEach(async () => {
  // What earlier suites left due in stores of their own is not this one's to wait for.
  await asMigrator(
    (m) => m`update files set bytes_pending = false where bytes_pending and deleted_at is not null`,
  );
  store = memoryFileStore(`refused-${testTag(10).toLowerCase()}`);
  refusing = { ...store, delete: () => Promise.reject(new Error('the store kept it')) };
});

afterEach(async () => {
  // What the store kept to the end is no later suite's to meet.
  await asMigrator((m) => m`delete from files where bucket = ${store.bucket}`);
});

interface Row {
  entityId?: number;
  status?: string;
  reason?: string;
  daysAgo?: number;
  deleted?: boolean;
  due?: boolean;
}
/** A file whose bytes are due by its own kind's rule, bytes and row. */
async function file(purpose: FilePurpose, row: Row = {}): Promise<string> {
  const id = newId();
  const entityId = row.entityId ?? 1;
  const key = `${String(entityId)}/${purpose}/${id}.pdf`;
  await store.put(key, BYTES, 'application/pdf');
  const gone = row.deleted === true || row.due === true;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                  status, scan_result, deleted_at, bytes_pending, created_at, updated_at, created_by)
        values (${id}, ${entityId}, ${purpose}, ${store.bucket}, ${key}, 'Ramesh.pdf', 'application/pdf',
                ${BYTES.length}, ${sha256Hex(BYTES)}, ${row.status ?? 'ready'},
                ${row.reason === undefined ? null : tx.json({ rejectReason: row.reason })},
                ${gone ? new Date() : null}, ${row.due === true},
                now() - make_interval(days => ${row.daysAgo ?? 0}),
                now() - make_interval(days => ${row.daysAgo ?? 0}), ${SYSTEM_WORKERS_PRINCIPAL_ID})`;
    }),
  );
  return id;
}

const marked = async (id: string) => {
  const [row] = await asMigrator(
    (m) => m<{ marked: boolean }[]>`
      select delete_refused_since is not null as marked from files where id = ${id}`,
  );
  return row?.marked;
};

/** The marks on these files are `hours` old. */
const since = (ids: readonly string[], hours: number) =>
  asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`select set_config('app.permissions', 'files.process:entity', true)`;
      await tx`update files set delete_refused_since = now() - make_interval(hours => ${hours})
                where id = any(${[...ids]}::uuid[])`;
    }),
  );

const logger = { log: () => undefined };
const call = (from: FileStore) => ({ store: from, requestId: newId(), logger });
/** The hour's sweeps, each of its own kind of file. */
async function hour(from: FileStore): Promise<void> {
  await sweepRetiredFiles(call(from));
  await sweepAbandonedUploads(call(from));
  await purgeImports(call(from));
  await sweepCalls(call(from));
  await sweepPrivacyExports(call(from));
  await sweepErasedFiles(call(from));
  await expireSelfies(call(from));
}

describe('a file the store will not delete', () => {
  it('is marked by the sweep of its kind, whichever it is, and unmarked once it is gone', async () => {
    const files = {
      'a replaced file': await file('print_proof', {
        status: 'rejected',
        reason: 'file_replaced',
        daysAgo: 1,
      }),
      'package labels': await file('package_label_sheet', { daysAgo: 31 }),
      'an upload never finished': await file('signed_quote', { status: 'pending', daysAgo: 2 }),
      'an import file': await file('import', { daysAgo: 30 }),
      'a call’s recording': await file('call_recording', { daysAgo: 500 }),
      'a call’s transcript': await file('call_transcript', { daysAgo: 500 }),
      'an export': await file('privacy_export', { daysAgo: 30 }),
      'an erased file': await file('quote_pdf', { due: true }),
      'a selfie': await file('attendance_selfie', { daysAgo: 100 }),
    };
    await hour(refusing);
    for (const [what, id] of Object.entries(files)) expect(await marked(id), what).toBe(true);
    expect(store.objects.size).toBe(Object.keys(files).length);

    // The next hour the store lets them go. The sweep of left-overs then takes the last marks.
    await hour(store);
    await hour(store);
    expect(store.objects.size).toBe(0);
    for (const [what, id] of Object.entries(files)) expect(await marked(id), what).toBe(false);
  }, 60_000);

  it('never holds the others of its kind back, however many of them the store keeps for good', async () => {
    const kinds: readonly [string, FilePurpose, Row][] = [
      ['an erased file', 'quote_pdf', { due: true }],
      ['an export', 'privacy_export', {}],
      ['a selfie', 'attendance_selfie', {}],
      ['a call’s recording', 'call_recording', {}],
      ['an import file', 'import', {}],
    ];
    // The replaced files, the package labels and the left-overs come in an order of each hour's own
    // instead (`files-sweep.test.ts`), which a test inside one hour cannot see turn.
    const stuck = new Set<string>();
    const others: [string, string][] = [];
    for (const [what, purpose, row] of kinds) {
      // The oldest of the kind, more of them than a sweep tries in an hour.
      for (let n = 0; n < 5; n += 1) stuck.add(await file(purpose, { ...row, daysAgo: 600 }));
      for (let n = 0; n < 3; n += 1) {
        others.push([what, await file(purpose, { ...row, daysAgo: 550 - n })]);
      }
    }
    const partly: FileStore = {
      ...store,
      delete: (key) =>
        [...stuck].some((id) => key.includes(id))
          ? Promise.reject(new Error('the store kept it'))
          : store.delete(key),
    };
    // Two hours meet and mark the five, three refusals at a time; the third comes to every other.
    for (let run = 0; run < 3; run += 1) await hour(partly);
    const left = [...store.objects.keys()];
    for (const [what, id] of others) {
      expect(
        left.filter((key) => key.includes(id)),
        what,
      ).toEqual([]);
    }
    expect(left).toHaveLength(stuck.size);
  }, 60_000);

  const tell = async (sink: ReturnType<typeof memoryAlertSink>, keyValue = kept) => {
    await tellRefusedFiles({ store, requestId: newId(), alerts: sink, keyValue });
    return sink.alerts.splice(0);
  };
  let kept = memoryKeyValue();
  beforeEach(() => {
    kept = memoryKeyValue();
  });
  const codes = async () =>
    new Map(
      (
        await asMigrator((m) => m<{ id: number; code: string }[]>`select id, code from entities`)
      ).map((e) => [e.id, e.code] as const),
    );

  it('is told once after two days, by company and kind and how many, and again only when it has been well', async () => {
    const sink = memoryAlertSink();
    const one = [
      await file('attendance_selfie', { daysAgo: 100 }),
      await file('attendance_selfie', { daysAgo: 100 }),
    ];
    const two = [await file('quote_pdf', { entityId: 2, due: true })];
    await hour(refusing);
    // Not on the first day.
    expect(await tell(sink)).toEqual([]);
    await since([...one, ...two], 49);
    const company = await codes();
    const told = [
      {
        name: 'job.failing',
        fields: {
          job: 'files-sweep',
          subject: `${company.get(1) ?? ''}:attendance_selfie`,
          company: company.get(1),
          kind: 'attendance_selfie',
          files: 2,
        },
      },
      {
        name: 'job.failing',
        fields: {
          job: 'files-sweep',
          subject: `${company.get(2) ?? ''}:erased`,
          company: company.get(2),
          kind: 'erased',
          files: 1,
        },
      },
    ];
    const first = await tell(sink);
    expect(first).toHaveLength(2);
    expect(first).toEqual(expect.arrayContaining(told));
    // Never a name, a key or an id of a file.
    expect(JSON.stringify(first)).not.toMatch(/Ramesh|\.pdf|[0-9a-f]{8}-/);
    // Hour after hour, nothing more; a third file of a kind told of is no new notice either.
    expect(await tell(sink)).toEqual([]);
    const third = await file('attendance_selfie', { daysAgo: 100 });
    await hour(refusing);
    await since([third], 49);
    expect(await tell(sink)).toEqual([]);

    // The first company's go, the second's stay: only the first is new when it comes again.
    const workers = principalFor('system:workers', [1], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
    await expireSelfies(call(store));
    await sweepAbandonedUploads(call(store));
    expect(await tell(sink)).toEqual([]);
    const again = await file('attendance_selfie', { daysAgo: 100 });
    await executeCommand(workers, { entityIds: [1] }, recordRefusedFiles, {
      entityId: 1,
      fileIds: [again],
    });
    await since([again], 49);
    expect(await tell(sink)).toMatchObject([{ fields: { kind: 'attendance_selfie', files: 1 } }]);
  }, 60_000);

  it('is not told again after a week or a month that it lasts', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const sink = memoryAlertSink();
      const id = await file('quote_pdf', { due: true });
      await sweepErasedFiles(call(refusing));
      await since([id], 49);
      const start = Date.now();
      expect(await tell(sink)).toHaveLength(1);
      // Every day's run renews what was told; the entry alone would last a week.
      for (let day = 1; day <= 30; day += 1) {
        vi.setSystemTime(start + day * 24 * 60 * 60 * 1000);
        expect(await tell(sink), `day ${String(day)}`).toEqual([]);
      }
    } finally {
      vi.useRealTimers();
    }
  }, 60_000);

  it('is told rather than not when what was told cannot be read, and the sweep goes on', async () => {
    const sink = memoryAlertSink();
    const id = await file('quote_pdf', { due: true });
    await sweepErasedFiles(call(refusing));
    await since([id], 49);
    const down = () => Promise.reject(new Error('no store'));
    const broken = { ...memoryKeyValue(), get: down, set: down, del: down };
    expect(await tell(sink, broken)).toHaveLength(1);
    expect(await tell(sink, broken)).toHaveLength(1);
  });

  it('counts what the last whole round of the store found with no row and could not delete', async () => {
    const counts = {
      listed: 4,
      recorded: 1,
      young: 0,
      unknown: 0,
      unrecorded: { quote_pdf: 3 },
      deleted: {},
      refused: { '1:quote_pdf': 3 },
    };
    await asMigrator(
      (
        m,
      ) => m`insert into retention_runs (id, job, started_at, finished_at, rows_affected, bucket, counts_json)
        values (${newId()}, 'stored-files-round', now(), now(), 0, ${store.bucket}, ${m.json(counts)})`,
    );
    const sink = memoryAlertSink();
    const company = await codes();
    expect(await tell(sink)).toMatchObject([
      {
        fields: { company: company.get(1), kind: 'quote_pdf', files: 3 },
      },
    ]);
  });

  it('keeps one hour’s run from another’s time: a store that never answers is three refusals a company', async () => {
    for (let n = 0; n < 5; n += 1) await file('quote_pdf', { due: true });
    let asked = 0;
    const slow: FileStore = {
      ...store,
      delete: () => {
        asked += 1;
        return Promise.reject(new Error('the store did not answer a deletion within 8000 ms'));
      },
    };
    await sweepErasedFiles(call(slow));
    expect(asked).toBe(3);
  });
});

describe('files.file.drop_bytes after a refusal', () => {
  it('leaves the row as it was when the store refuses, for the next hour', async () => {
    const id = await file('signed_quote', { status: 'rejected', reason: 'file_infected' });
    const workers = principalFor('system:workers', [1], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
    const drop = (from: FileStore) =>
      executeCommand(
        workers,
        { entityIds: [1] },
        dropFileBytes,
        { entityId: 1, fileId: id },
        { fileStore: from },
      );
    await expect(drop(refusing)).rejects.toThrow('the store kept it');
    expect(store.objects.size).toBe(1);
    expect(await drop(store)).toMatchObject({ dropped: true });
    expect(store.objects.size).toBe(0);
  });
});
