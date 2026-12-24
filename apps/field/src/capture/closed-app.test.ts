import type { Database } from '@nozbe/watermelondb';
import logger from '@nozbe/watermelondb/utils/common/logger';
import type { PhotoFiles } from '../jobs/photo-files';
import type { Stroke } from '../jobs/png';
import type * as Engine from '../sync/engine';
import type { SyncEngine } from '../sync/engine';
import type * as Uploads from '../test/with-uploads';
import type * as Actions from '../jobs/job-actions';
import type * as CheckIn from './check-in';
import type * as Drafts from './drafts';
import type { OutboxModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import { ENTITY, fakeOffice, officeId, PERSON } from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import type { Position } from './capture';
import type { SignatureDraft } from './draft-kinds';

// The app closed at every step between the press and the end of the search for the place, for a
// check-in and for a signature: at each write of the store in turn, nothing of that run goes on.
// The next run leaves one record with the time of the press, or the work still open, never two and
// never neither.

logger.silence();
const AT = '2026-11-28T04:30:00.000Z';
const HERE: Position = { lat: 26.4508, lng: 74.6399, accuracyM: 12 };
const STROKES: Stroke[] = [
  [
    { x: 10, y: 10 },
    { x: 90, y: 40 },
  ],
];
/** Two runs of the app for each step, every module of it read afresh. */
const TEST_MS = 60_000;
let n = 0;

const files: PhotoFiles = {
  keep: (uri) => Promise.resolve(uri),
  write: (_bytes, name) => Promise.resolve(`file:///documents/${name}`),
  drop: () => undefined,
};

/** Closes the app at its `last`th write from now: that one and every later one never end. */
function closeAt(database: Database, last: number) {
  let writes = 0;
  let closed = false;
  const never = new Promise<never>(() => undefined);
  const store = database.localStorage;
  const real = { write: database.write.bind(database), set: store.set.bind(store) };
  const gate = <T>(work: () => Promise<T>): Promise<T> => {
    writes += 1;
    if (writes >= last) closed = true;
    return closed ? never : work();
  };
  let inside = 0;
  // A write inside another is part of it: it is done with it, or not at all.
  database.write = <T>(work: () => Promise<T>) =>
    gate(() =>
      real.write(async () => {
        inside += 1;
        try {
          return await work();
        } finally {
          inside -= 1;
        }
      }),
    );
  store.set = ((key: string, value: unknown) =>
    inside > 0 ? real.set(key, value) : gate(() => real.set(key, value))) as typeof store.set;
  return {
    wasClosed: () => closed,
    open() {
      database.write = real.write;
      store.set = real.set;
    },
  };
}

/** The modules as a new run of the app has them: nothing of the last run is in memory. */
function nextRun() {
  jest.resetModules();
  return {
    checkIn: jest.requireActual('./check-in') as typeof CheckIn,
    drafts: jest.requireActual('./drafts') as typeof Drafts,
    engine: jest.requireActual('../sync/engine') as typeof Engine,
    actions: jest.requireActual('../jobs/job-actions') as typeof Actions,
    uploads: jest.requireActual('../test/with-uploads') as typeof Uploads,
  };
}
type Run = ReturnType<typeof nextRun>;

function phone() {
  n += 1;
  const office = fakeOffice();
  const database = memoryDatabase(`closed-${String(n)}`);
  const engineOf = (run: Run) =>
    run.engine.createSyncEngine(database, office.transport(), { owner: PERSON, now: office.now });
  return { office, database, engineOf };
}
const outbox = (database: Database) =>
  database.get<OutboxModel>(SYNC_TABLES.outbox).query().fetch();
/** Everything the last run would still have done, if it had not been closed. */
const pass = () => new Promise((resolve) => setTimeout(resolve, 15));

/** Far more writes than either takes: the last ones leave the app open. */
const MOST_WRITES = 14;
const everyWrite = Array.from({ length: MOST_WRITES }, (_, i) => i + 1);

describe('the app closed at each step of a check-in', () => {
  it.each([[true], [false]])(
    'leaves it once, or its photo untaken (place found: %s)',
    async (found) => {
      const seen: string[] = [];
      for (const last of everyWrite) {
        const { office, database, engineOf } = phone();
        const run = nextRun();
        const app = closeAt(database, last);
        let kept = false;
        void run.checkIn
          .recordCheckIn(engineOf(run), {
            type: 'office_in',
            entityId: ENTITY,
            photo: {
              uri: 'file:///photos/selfie.jpg',
              contentType: 'image/jpeg',
              size: 120_000,
              sha256: 'f'.repeat(64),
            },
            position: new Promise((resolve) =>
              setTimeout(() => {
                resolve(found ? HERE : undefined);
              }, 3),
            ),
            at: AT,
          })
          .then(() => {
            kept = true;
          });
        await pass();
        app.open();

        const next = nextRun();
        const engine = next.uploads.withUploads(engineOf(next), office.transport().photos, {
          now: office.now,
        });
        await next.checkIn.sendLeftCheckIns(engine);
        await next.checkIn.sendLeftCheckIns(engine);
        await engine.syncOnce();
        await engine.syncOnce();
        const sent = [...office.checkIns.values()];
        // Closed before the photo was on the phone, the person has not checked in yet, nor was told so.
        if (sent.length === 0) expect(kept).toBe(false);
        for (const one of sent) expect(one).toMatchObject({ at: AT, type: 'office_in' });
        expect(await outbox(database)).toEqual([]);
        seen.push(`${String(sent.length)}${sent.some((s) => 'geo' in s) ? ' with its place' : ''}`);
      }
      // The two first writes are the photo and the draft that names it; from there on it is one record.
      expect(new Set(seen)).toEqual(new Set(['0', '1', ...(found ? ['1 with its place'] : [])]));
      expect(seen.slice(seen.indexOf('1')).every((s) => s.startsWith('1'))).toBe(true);
      expect(seen.indexOf('1')).toBeLessThanOrEqual(3);
      expect(seen.at(-1)).toBe(found ? '1 with its place' : '1');
    },
    TEST_MS,
  );
});

describe('the app closed at each step of a signature', () => {
  it.each([[true], [false]])(
    'leaves it once, or still on the pad (place found: %s)',
    async (found) => {
      const seen: string[] = [];
      for (const last of everyWrite) {
        const { office, database, engineOf } = phone();
        const [projectId, stepId] = [officeId(), officeId()];
        const form = { kind: 'signature', projectId };
        // Drawn and named, as the screen keeps it; then Save, which gives it its id first.
        const run = nextRun();
        const engine = engineOf(run);
        const signatureId = engine.newRecordId();
        run.drafts.changeDraft<SignatureDraft>(engine, form, () => ({
          strokes: STROKES,
          name: 'Bhanwar Lal',
        }));
        expect(await run.drafts.draftsWritten(engine)).toBe(true);

        const app = closeAt(database, last);
        const sign = (by: SyncEngine, id: string) =>
          run.actions.recordSignature(by, files, {
            entityId: ENTITY,
            projectId,
            signatureId: id,
            handoverStepId: stepId,
            strokes: STROKES,
            pad: { width: 100, height: 50 },
            signerName: 'Bhanwar Lal',
            position: () =>
              new Promise((resolve) =>
                setTimeout(() => {
                  resolve(found ? HERE : undefined);
                }, 3),
              ),
            at: AT,
          });
        run.drafts.changeDraft<SignatureDraft>(engine, form, (now) => ({
          strokes: now?.strokes ?? [],
          name: now?.name ?? '',
          signatureId,
        }));
        void sign(engine, signatureId).then(() => {
          run.drafts.changeDraft(engine, form, () => undefined);
        });
        await pass();
        app.open();

        const next = nextRun();
        const again = next.uploads.withUploads(engineOf(next), office.transport().photos, {
          now: office.now,
        });
        const left = (await next.drafts.keptDrafts(again)).find((d) => d.kind === 'signature');
        const waits = await outbox(database);
        // Recorded or on the pad, one of the two and never both.
        expect(waits.length + (left === undefined ? 0 : 1)).toBe(1);
        if (left !== undefined) {
          expect(left.value).toMatchObject({ strokes: STROKES, name: 'Bhanwar Lal' });
        }
        const [row] = waits;
        if (row !== undefined) expect(row.input).toMatchObject({ signerName: 'Bhanwar Lal' });
        // The office's side: a photo waits a minute at most for a place that never comes.
        office.advance(61_000);
        await again.syncOnce();
        const [upload] = [...office.uploads.values()];
        if (row !== undefined) expect(upload?.photo.capture?.at).toBe(AT);
        seen.push(
          left !== undefined
            ? 'on the pad'
            : typeof upload?.photo.capture?.lat === 'number'
              ? 'placed'
              : 'kept',
        );
      }
      expect(seen[0]).toBe('on the pad');
      expect(seen).toContain('kept');
      expect(seen.lastIndexOf('on the pad')).toBeLessThan(seen.indexOf('kept'));
      expect(seen.at(-1)).toBe(found ? 'placed' : 'kept');
    },
    TEST_MS,
  );
});
