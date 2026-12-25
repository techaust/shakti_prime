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
  list: () => [],
};

type Answer = (result: { value?: undefined }) => void;

/**
 * Closes the app: at its nth write from `closeAt(n)`, or with `close()` at the next one. That write
 * and every later one of the run never end, until the next run is opened with `open()`. A write is
 * one transaction of the store, as on the phone: each batch and each local value, those inside one
 * `database.write()` too, which is only a queue. (On SQLite itself: `jobs/signature-kept.test.ts`.)
 */
function closable(database: Database) {
  let left = Infinity;
  const store = database.adapter.underlyingAdapter;
  const real = {
    batch: store.batch.bind(store),
    setLocal: store.setLocal.bind(store),
    removeLocal: store.removeLocal.bind(store),
  };
  const gate = (write: () => void) => {
    left -= 1;
    if (left > 0) write();
  };
  store.batch = (operations, answer: Answer) => {
    gate(() => {
      real.batch(operations, answer);
    });
  };
  store.setLocal = (key, value, answer: Answer) => {
    gate(() => {
      real.setLocal(key, value, answer);
    });
  };
  store.removeLocal = (key, answer: Answer) => {
    gate(() => {
      real.removeLocal(key, answer);
    });
  };
  return {
    closeAt(last: number) {
      left = last;
    },
    close() {
      left = 0;
    },
    open() {
      left = Infinity;
    },
  };
}

/** The modules as a new run of the app has them: nothing of the last run is in memory. */
function nextRun() {
  jest.resetModules();
  (
    jest.requireActual('@nozbe/watermelondb/utils/common/logger') as { default: typeof logger }
  ).default.silence();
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
  return { office, database, engineOf, app: closable(database) };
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
        const { office, database, engineOf, app } = phone();
        const run = nextRun();
        app.closeAt(last);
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
        const { office, database, engineOf, app } = phone();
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

        app.closeAt(last);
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

/** Numbers that come again in the same order for the same `seed` (mulberry32). */
function dice(seed: number) {
  let a = seed;
  return (sides: number) => {
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return Math.floor((((x ^ (x >>> 14)) >>> 0) / 4294967296) * sides);
  };
}

/** Played each time; a longer range by hand: `CLOSED_DAYS=200`. */
const DAYS = Number(process.env.CLOSED_DAYS ?? 12);
const STEPS = 9;

/** A day of check-ins and signatures, the app closed at any write of any of it, answers lost. */
async function playDay(seed: number): Promise<string[]> {
  const roll = dice(seed);
  const { office, database, engineOf, app: closer } = phone();
  const steps: string[] = [];
  const open = () => {
    const run = nextRun();
    const engine = run.uploads.withUploads(engineOf(run), office.transport().photos, {
      now: office.now,
    });
    return { run, engine };
  };
  let app = open();
  /** What the person did, by the moment of the press, and whether the app said that it is kept. */
  const pressed: { at: string; what: 'check-in' | 'signature'; id?: string; kept: boolean }[] = [];
  const place = () =>
    new Promise<Position | undefined>((resolve) =>
      setTimeout(() => {
        resolve(roll(2) === 0 ? HERE : undefined);
      }, roll(4)),
    );
  const sign = (id: string) => {
    const { run, engine } = app;
    const at = new Date(office.now()).toISOString();
    const one: (typeof pressed)[number] = { at, what: 'signature', id, kept: false };
    pressed.push(one);
    const form = { kind: 'signature', projectId: id };
    let signatureId = '';
    run.drafts.changeDraft<SignatureDraft>(engine, form, (now) => {
      signatureId = now?.signatureId ?? engine.newRecordId();
      return { strokes: STROKES, name: 'Bhanwar Lal', signatureId };
    });
    void run.actions
      .recordSignature(engine, files, {
        entityId: ENTITY,
        projectId: id,
        signatureId,
        handoverStepId: id,
        strokes: STROKES,
        pad: { width: 100, height: 50 },
        signerName: 'Bhanwar Lal',
        position: place,
        at,
      })
      .then(() => {
        run.drafts.changeDraft(engine, form, () => undefined);
        one.kept = true;
      });
  };
  const acts = {
    checkIn() {
      const at = new Date(office.now()).toISOString();
      const one: (typeof pressed)[number] = { at, what: 'check-in', kept: false };
      pressed.push(one);
      const photo = {
        uri: `file:///photos/${at}.jpg`,
        contentType: 'image/jpeg' as const,
        size: 9,
        sha256: 'f'.repeat(64),
      };
      void app.run.checkIn
        .recordCheckIn(app.engine, {
          type: pressed.length % 2 === 0 ? 'office_out' : 'office_in',
          entityId: ENTITY,
          photo,
          position: place(),
          at,
        })
        .then(() => {
          one.kept = true;
        });
    },
    sign: () => {
      sign(officeId());
    },
    sync: () => void app.engine.syncOnce().catch(() => undefined),
    loseAnswer() {
      office.loseNextAnswer();
      void app.engine.syncOnce().catch(() => undefined);
    },
  };
  const names = Object.keys(acts) as (keyof typeof acts)[];
  /** What the app does as it opens and the person goes on: a signature on its pad is saved again. */
  const goOn = async () => {
    await app.run.checkIn.sendLeftCheckIns(app.engine);
    for (const draft of await app.run.drafts.keptDrafts(app.engine)) {
      if (draft.kind === 'signature' && draft.projectId !== null) sign(draft.projectId);
    }
  };
  for (let i = 0; i < STEPS; i += 1) {
    office.advance(60_000);
    // The app is closed at one of the next writes, or stays open.
    const closes = roll(2) === 0;
    if (closes) closer.closeAt(1 + roll(8));
    const name = names[roll(names.length)] ?? 'sync';
    steps.push(closes ? `${name}, closed` : name);
    acts[name]();
    if (roll(3) === 0) acts.sync();
    await pass();
    if (!closes) continue;
    // Closed at the latest now, whatever is still on its way.
    closer.close();
    await pass();
    closer.open();
    app = open();
    await goOn();
    await pass();
  }
  for (let i = 0; i < 4; i += 1) {
    office.advance(61_000);
    await app.engine.syncOnce();
    await goOn();
    await pass();
  }
  const wrong: string[] = [];
  const is = (ok: boolean, what: string) => {
    if (!ok) wrong.push(`${String(seed)}: ${what} (${steps.join('; ')})`);
  };
  const times = [...office.checkIns.values()].map((c) => String(c.deviceAt));
  is(new Set(times).size === times.length, 'a check-in twice');
  for (const { at, what, id, kept } of pressed) {
    if (what === 'check-in') is(!kept || times.includes(at), `the check-in of ${at} is lost`);
    else {
      const there = [...office.signatures.values()].filter((s) => s.projectId === id);
      const drafts = await app.run.drafts.keptDrafts(app.engine);
      const onPad = drafts.some((d) => d.kind === 'signature' && d.projectId === id);
      is(there.length + (onPad ? 1 : 0) <= 1, `the signature of ${at} twice`);
      is(!kept || there.length === 1, `the signature of ${at} is lost`);
    }
  }
  const presses = new Set(pressed.map((p) => p.at));
  is(
    times.every((at) => presses.has(at)),
    'a check-in at another time than its press',
  );
  is((await app.engine.toCheck()).length === 0, 'something refused');
  is((await outbox(database)).length === 0, 'something never sent');
  return wrong;
}

describe('the app closed again and again, with answers lost', () => {
  it('leaves each check-in and signature once, at the time of its press', async () => {
    const wrong: string[] = [];
    for (let seed = 1; seed <= DAYS; seed += 1) wrong.push(...(await playDay(seed)));
    expect(wrong).toEqual([]);
  }, 240_000);
});
