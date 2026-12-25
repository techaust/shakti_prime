import logger from '@nozbe/watermelondb/utils/common/logger';
import type { ApiResult } from '../auth/api';
import { recordCheckIn } from '../capture/check-in';
import { keepFieldPhoto } from '../jobs/job-actions';
import type { PhotoFiles } from '../jobs/photo-files';
import { createSyncEngine, type PhotoTransport, type SyncEngine } from '../sync/engine';
import type { PhotoModel } from '../sync/models';
import { PLACE_WAIT_MS, SYNC_TABLES } from '../sync/schema';
import { ENTITY, fakeOffice, PERSON, type FakeOffice } from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import { appUploader, forgetAppUploader } from './app-uploader';
import {
  backoffMs,
  createUploader,
  startUploadLoop,
  UPLOAD_REFUSED_CAP,
  UPLOAD_RETRY_FIRST_MS,
  UPLOAD_RETRY_MAX_MS,
  UPLOAD_TICK_MS,
  type UploaderOptions,
} from './uploader';

// F5 background uploads (docs/runs/phase4/f5-uploads-push.md point 4): each photo goes to the
// office once, as one completed file, through whatever the phone meets on the way: the app killed
// during the PUT, an address past its end, a lost answer to complete, a file the sweep refused,
// a photo gone from the phone. The office's side is played in memory (`test/fake-office.ts`).

logger.silence();
let n = 0;

const SHA = 'f'.repeat(64);
const takenPhoto = (name: string) => ({
  uri: `file:///photos/${name}.jpg`,
  contentType: 'image/jpeg',
  size: 120_000,
  sha256: SHA,
});

interface Phone {
  office: FakeOffice;
  engine: SyncEngine;
  photos: PhotoTransport;
  dropped: string[];
  files: PhotoFiles;
  uploader: (
    photos?: PhotoTransport,
    more?: Partial<UploaderOptions>,
  ) => ReturnType<typeof createUploader>;
}

function phone(): Phone {
  n += 1;
  const office = fakeOffice();
  const transport = office.transport(PERSON);
  const engine = createSyncEngine(memoryDatabase(`uploader-${String(n)}`), transport, {
    owner: PERSON,
    now: office.now,
  });
  const dropped: string[] = [];
  const files: PhotoFiles = {
    keep: (uri) => Promise.resolve(uri),
    write: () => Promise.resolve('file:///documents/photos/written'),
    drop: (uri) => {
      dropped.push(uri);
    },
    list: () => [],
  };
  return {
    office,
    engine,
    photos: transport.photos,
    dropped,
    files,
    uploader: (photos = transport.photos, more = {}) =>
      createUploader(engine.database, photos, { owner: PERSON, now: office.now, files, ...more }),
  };
}

async function checkIn(p: Phone, name = 'selfie'): Promise<string> {
  return recordCheckIn(p.engine, {
    type: 'office_in',
    entityId: ENTITY,
    photo: takenPhoto(name),
    position: { lat: 26.4508, lng: 74.6399, accuracyM: 12 },
    at: new Date(p.office.now()).toISOString(),
  });
}

const rows = (p: Phone) => p.engine.database.get<PhotoModel>(SYNC_TABLES.photos).query().fetch();

/** The office's files that completed (left `pending`), and those still pending. */
const completed = (office: FakeOffice) =>
  [...office.uploads.values()].filter((u) => u.status !== 'pending');

/** A transport whose step `key` answers `answer` once, then as the office does. */
function failOnce(
  photos: PhotoTransport,
  key: keyof PhotoTransport,
  answer: ApiResult<never>,
): PhotoTransport {
  let used = false;
  const first = <T>(real: () => Promise<T>): Promise<T> => {
    if (used) return real();
    used = true;
    return Promise.resolve(answer as unknown as T);
  };
  return {
    presign: (photo) =>
      key === 'presign' ? first(() => photos.presign(photo)) : photos.presign(photo),
    send: (signed, photo, onProgress) =>
      key === 'send'
        ? first(() => photos.send(signed, photo, onProgress))
        : photos.send(signed, photo, onProgress),
    complete: (fileId, purpose, completeKey) =>
      key === 'complete'
        ? first(() => photos.complete(fileId, purpose, completeKey))
        : photos.complete(fileId, purpose, completeKey),
  };
}

/**
 * A transport that holds each PUT until `release()`, and counts the steps going at once and the
 * steps taken while `locked()` says the app is locked.
 */
function heldSends(photos: PhotoTransport, locked: () => boolean) {
  let going = 0;
  const seen = { most: 0, whileLocked: 0, presign: 0, send: 0, complete: 0 };
  let release: () => void = () => undefined;
  const begin = (name: 'presign' | 'send' | 'complete') => {
    seen[name] += 1;
    if (locked()) seen.whileLocked += 1;
    going += 1;
    seen.most = Math.max(seen.most, going);
  };
  const end = <T>(answer: T): T => {
    going -= 1;
    return answer;
  };
  const transport: PhotoTransport = {
    presign: async (photo) => {
      begin('presign');
      return end(await photos.presign(photo));
    },
    send: async (signed, photo, onProgress) => {
      begin('send');
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return end(await photos.send(signed, photo, onProgress));
    },
    complete: async (fileId, purpose, completeKey) => {
      begin('complete');
      return end(await photos.complete(fileId, purpose, completeKey));
    },
  };
  return {
    transport,
    seen,
    release: () => {
      release();
    },
  };
}

/** Lets the stores and the held promises settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

/** A loop with no timers and no foreground, for runs started by hand. */
const quietLoop = (uploader: ReturnType<typeof createUploader>, runs: string[] = []) =>
  startUploadLoop(uploader, {
    onForeground: () => () => undefined,
    setTimer: () => 0,
    clearTimer: () => undefined,
    onRun: (run) => runs.push(run.kind),
  });

describe('the uploader', () => {
  it('sends a command only once each of its photos completed, never naming a file that did not', async () => {
    const p = phone();
    const id = await checkIn(p);
    // The engine alone holds the command while its photo waits.
    expect(await p.engine.syncOnce()).toMatchObject({ kind: 'done', sent: 0 });
    expect(p.office.checkIns.size).toBe(0);
    expect(p.office.effects).toEqual([]);

    expect(await p.uploader().runOnce()).toEqual({ kind: 'done', landed: 1, failed: 0 });
    expect(await p.engine.syncOnce()).toMatchObject({ kind: 'done', sent: 1 });
    const [file] = completed(p.office);
    expect(p.office.checkIns.get(id)?.selfieFileId).toBe(file?.fileId);
  });

  it('starts a killed PUT again from the first byte, under the same file', async () => {
    const p = phone();
    await checkIn(p);
    const progress: number[] = [];
    const first = p.uploader();
    first.subscribe(() => {
      const sending = first.getStatus().sending;
      if (sending !== null) progress.push(sending.sent);
    });
    p.office.killNextSend();
    await expect(first.runOnce()).rejects.toThrow();
    expect(progress).toContain(60_000);
    expect(p.office.uploads.size).toBe(1);
    expect(completed(p.office)).toEqual([]);

    // The app opened again: a new uploader over the same store.
    expect(await p.uploader().runOnce()).toMatchObject({ kind: 'done', landed: 1 });
    expect(p.office.uploads.size).toBe(1);
    expect(completed(p.office)).toHaveLength(1);
    // Two PUTs to two fresh addresses of the one file; the bytes landed once.
    expect(p.office.puts).toHaveLength(2);
    expect(new Set(p.office.puts.map((put) => put.url)).size).toBe(2);
    expect(p.office.sends).toHaveLength(1);
  });

  it('puts the bytes with exactly the headers the presign named', async () => {
    const p = phone();
    await checkIn(p);
    await p.uploader().runOnce();
    expect(p.office.puts.map((put) => put.headers)).toEqual([{ 'x-amz-checksum-sha256': SHA }]);
  });

  it('asks the same file for a fresh address after no signal, until the address has ended', async () => {
    const p = phone();
    await checkIn(p);
    const offline = failOnce(p.photos, 'send', { ok: false, reason: 'offline' });
    expect(await p.uploader(offline).runOnce()).toEqual({ kind: 'offline' });
    const [held] = await rows(p);
    expect(held?.uploadFileId).not.toBeNull();
    expect(held?.expiresAt).toBe(p.office.now() + 15 * 60_000);

    // Within the address's life the same key brings the same file.
    const again = failOnce(p.photos, 'send', { ok: false, reason: 'offline' });
    await p.uploader(again).runOnce();
    expect(p.office.uploads.size).toBe(1);

    // Past its end: a new file under a new key; the old one stays pending for the sweep.
    p.office.advance(16 * 60_000);
    expect(await p.uploader().runOnce()).toMatchObject({ kind: 'done', landed: 1 });
    expect(p.office.uploads.size).toBe(2);
    expect(completed(p.office)).toHaveLength(1);
    const [sent] = await rows(p);
    expect(sent?.uploadKey).not.toBe(sent?.id);
    expect(sent?.fileId).toBe(completed(p.office)[0]?.fileId);
  });

  it('begins a new file when the store refuses the address, and backs off first', async () => {
    const p = phone();
    await checkIn(p);
    p.office.refuseNextSend();
    const uploader = p.uploader();
    expect(await uploader.runOnce()).toEqual({ kind: 'done', landed: 0, failed: 1 });
    const [refused] = await rows(p);
    expect(refused?.tries).toBe(1);
    expect(refused?.lastReason).toBe('upload_refused');
    expect(refused?.nextTryAt).toBe(p.office.now() + UPLOAD_RETRY_FIRST_MS);
    expect(await uploader.nextDueAt()).toBe(p.office.now() + UPLOAD_RETRY_FIRST_MS);

    // Within the back-off nothing goes; Send now does not wait.
    expect(await uploader.runOnce()).toEqual({ kind: 'done', landed: 0, failed: 0 });
    expect(await uploader.runOnce(true)).toEqual({ kind: 'done', landed: 1, failed: 0 });
    expect(p.office.uploads.size).toBe(2);
    expect(completed(p.office)).toHaveLength(1);
    const [sent] = await rows(p);
    expect(sent).toMatchObject({ tries: 0, nextTryAt: null, lastReason: null });
    expect(await uploader.nextDueAt()).toBeNull();
  });

  it('completes again with the photo’s own key when the answer was lost, sending no bytes again', async () => {
    const p = phone();
    await checkIn(p);
    p.office.loseNextComplete();
    const uploader = p.uploader();
    expect(await uploader.runOnce()).toEqual({ kind: 'offline' });
    expect(p.dropped).toEqual([]);
    expect(await uploader.runOnce()).toMatchObject({ kind: 'done', landed: 1 });
    expect(p.office.sends).toHaveLength(1);
    expect(p.office.uploads.size).toBe(1);
  });

  it('begins a new file when the sweep refused the first before complete reached it', async () => {
    const p = phone();
    const id = await checkIn(p);
    const away = failOnce(p.photos, 'complete', { ok: false, reason: 'offline' });
    expect(await p.uploader(away).runOnce()).toEqual({ kind: 'offline' });
    const [first] = [...p.office.uploads.values()];
    expect(first?.stored).toBe(true);
    // A day passes with the phone away; the files sweep refuses the pending file.
    p.office.advance(25 * 60 * 60_000);
    p.office.sweep(first?.fileId ?? '');

    const uploader = p.uploader();
    expect(await uploader.runOnce()).toEqual({ kind: 'done', landed: 0, failed: 1 });
    expect((await rows(p))[0]?.lastReason).toBe('file_rejected');
    expect(await uploader.runOnce(true)).toMatchObject({ kind: 'done', landed: 1 });
    expect(p.office.uploads.size).toBe(2);
    await p.engine.syncOnce();
    const sentFile = p.office.checkIns.get(id)?.selfieFileId;
    expect(sentFile).not.toBe(first?.fileId);
    expect(completed(p.office).map((u) => u.fileId)).toContain(sentFile);
  });

  it('keeps a file the checks refused, so its command goes to To check rather than sending it again', async () => {
    const p = phone();
    await checkIn(p);
    p.office.loseNextComplete();
    expect(await p.uploader().runOnce()).toEqual({ kind: 'offline' });
    const [upload] = [...p.office.uploads.values()];
    p.office.checkFile(String(upload?.fileId), 'rejected');
    p.office.advance(60 * 60_000);
    expect(await p.uploader().runOnce()).toMatchObject({ kind: 'done', landed: 1 });
    expect(p.office.uploads.size).toBe(1);
    expect(p.office.sends).toHaveLength(1);
    await p.engine.syncOnce();
    expect(p.engine.getStatus()).toMatchObject({ waiting: 0, toCheck: 1 });
    expect(p.office.checkIns.size).toBe(0);
  });

  it('marks a photo gone from the phone, tries it no more, and its command goes to To check', async () => {
    const p = phone();
    await checkIn(p);
    p.office.loseOnPhone(takenPhoto('selfie').uri);
    const landed = jest.fn();
    const uploader = p.uploader(undefined, { onLanded: landed });
    expect(await uploader.runOnce()).toEqual({ kind: 'done', landed: 0, failed: 0 });
    expect(landed).toHaveBeenCalledTimes(1);
    expect((await rows(p))[0]?.lastReason).toBe('photo_missing');
    expect(uploader.getStatus().waiting).toBe(0);
    expect(await uploader.runOnce(true)).toEqual({ kind: 'done', landed: 0, failed: 0 });

    await p.engine.syncOnce();
    expect(p.engine.getStatus()).toMatchObject({ waiting: 0, toCheck: 1 });
    expect(completed(p.office)).toEqual([]);
    expect(p.office.checkIns.size).toBe(0);
  });

  it('deletes the local copy only after complete', async () => {
    const p = phone();
    await checkIn(p);
    const away = failOnce(p.photos, 'complete', { ok: false, reason: 'offline' });
    await p.uploader(away).runOnce();
    expect(p.dropped).toEqual([]);
    await p.uploader().runOnce();
    expect(p.dropped).toEqual([takenPhoto('selfie').uri]);
  });

  it('never lets one photo the office refuses hold the others', async () => {
    const p = phone();
    await checkIn(p, 'first');
    p.office.advance(1000);
    await checkIn(p, 'second');
    const busy = failOnce(p.photos, 'presign', {
      ok: false,
      reason: 'rate_limited',
      status: 429,
      retryAfterMs: 600_000,
    });
    expect(await p.uploader(busy).runOnce()).toEqual({ kind: 'done', landed: 1, failed: 1 });
    const first = (await rows(p)).find((r) => r.fileId === null);
    expect(first?.uri).toBe(takenPhoto('first').uri);
    // The server's wait is longer than the back-off, so it is the one kept.
    expect(first?.nextTryAt).toBe(p.office.now() + 600_000);
  });

  it('doubles its back-off from 30 seconds to at most 5 minutes', () => {
    expect([1, 2, 3, 4, 5, 9].map(backoffMs)).toEqual([
      30_000,
      60_000,
      120_000,
      240_000,
      UPLOAD_RETRY_MAX_MS,
      UPLOAD_RETRY_MAX_MS,
    ]);
  });

  it('sends nothing while the update gate is on, and stops at a refusal that ends the session', async () => {
    const p = phone();
    await checkIn(p);
    expect(await p.uploader(undefined, { blocked: () => true }).runOnce(true)).toEqual({
      kind: 'blocked',
    });
    expect(p.office.uploads.size).toBe(0);

    const gate = failOnce(p.photos, 'presign', {
      ok: false,
      reason: 'app_update_required',
      status: 403,
    });
    const uploader = p.uploader(gate, { endsSession: (r) => r === 'app_update_required' });
    expect(await uploader.runOnce()).toEqual({ kind: 'refused', reason: 'app_update_required' });
    expect((await rows(p))[0]?.tries).toBe(0);
  });

  it('waits for Send now after the store refused the photo three times in a row', async () => {
    const p = phone();
    await checkIn(p);
    const uploader = p.uploader();
    for (let i = 0; i < UPLOAD_REFUSED_CAP; i += 1) {
      p.office.advance(UPLOAD_RETRY_MAX_MS);
      p.office.refuseNextSend();
      expect(await uploader.runOnce()).toEqual({ kind: 'done', landed: 0, failed: 1 });
    }
    expect((await rows(p))[0]).toMatchObject({
      tries: UPLOAD_REFUSED_CAP,
      lastReason: 'upload_refused',
    });
    // Past its back-off it is still not tried, nor does the loop look again for it.
    p.office.advance(UPLOAD_RETRY_MAX_MS);
    expect(await uploader.runOnce()).toEqual({ kind: 'done', landed: 0, failed: 0 });
    expect(await uploader.nextDueAt()).toBeNull();
    expect(p.office.uploads.size).toBe(UPLOAD_REFUSED_CAP);
    // Send now tries it.
    expect(await uploader.runOnce(true)).toEqual({ kind: 'done', landed: 1, failed: 0 });
    expect(completed(p.office)).toHaveLength(1);
  });

  it('sends only the signed-in person’s photos, and says how many wait and since when', async () => {
    const p = phone();
    await checkIn(p);
    const someoneElse = p.uploader(undefined, { owner: 'someone.else@shaktisupreme.in' });
    expect(await someoneElse.runOnce()).toEqual({ kind: 'done', landed: 0, failed: 0 });
    expect(someoneElse.getStatus().waiting).toBe(0);

    const mine = p.uploader();
    await mine.refreshStatus();
    expect(mine.getStatus()).toMatchObject({
      waiting: 1,
      oldestTakenAt: new Date(p.office.now()).toISOString(),
      sending: null,
    });
    await mine.runOnce();
    const [photo] = await rows(p);
    expect(mine.getStatus()).toMatchObject({ waiting: 0, oldestTakenAt: null, sending: null });
    expect([...mine.getStatus().landed]).toEqual([photo?.id]);
  });
});

describe('a photo whose place is still being found', () => {
  const HERE = { lat: 26.5012, lng: 74.8503, accuracyM: 9 };
  const keepOne = (p: Phone, position: Parameters<typeof keepFieldPhoto>[1]['position']) =>
    keepFieldPhoto(p.engine, {
      purpose: 'arrival_photo',
      entityId: ENTITY,
      photo: takenPhoto('pump'),
      position,
      at: new Date(p.office.now()).toISOString(),
    });
  const places = (p: Phone) =>
    [...p.office.uploads.values()].map((u) => u.photo.capture?.lat ?? null);

  it('waits for it, Send now or not, while the photos after it go, and is sent with it', async () => {
    const p = phone();
    let found: (place: typeof HERE) => void = () => undefined;
    const photoId = await keepOne(p, () => new Promise((resolve) => (found = resolve)));
    await checkIn(p);
    const uploader = p.uploader();
    expect(await uploader.runOnce(true)).toMatchObject({ kind: 'done', landed: 1 });
    expect([...p.office.uploads.keys()].includes(photoId)).toBe(false);
    found(HERE);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await uploader.runOnce()).toMatchObject({ kind: 'done', landed: 1 });
    expect(p.office.uploads.get(photoId)?.photo.capture).toMatchObject(HERE);
  });

  it('goes without one at once when there is none, and after the wait when the app was closed', async () => {
    const none = phone();
    await keepOne(none, () => Promise.resolve(undefined));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await none.uploader().runOnce()).toMatchObject({ kind: 'done', landed: 1 });
    expect(places(none)).toEqual([null]);

    const closed = phone();
    await keepOne(closed, () => new Promise(() => undefined));
    expect(await closed.uploader().runOnce()).toMatchObject({ kind: 'done', landed: 0 });
    closed.office.advance(PLACE_WAIT_MS);
    expect(await closed.uploader().runOnce()).toMatchObject({ kind: 'done', landed: 1 });

    // A clock put back meanwhile does not hold the photo until it catches up.
    const back = phone();
    await keepOne(back, () => new Promise(() => undefined));
    back.office.advance(-24 * 60 * 60_000);
    expect(await back.uploader().runOnce()).toMatchObject({ kind: 'done', landed: 1 });
  });

  it('never leaves the phone once the person removed it, its place found or not', async () => {
    const p = phone();
    let found: (place: typeof HERE) => void = () => undefined;
    const photoId = await keepOne(p, () => new Promise((resolve) => (found = resolve)));
    await p.engine.removePhoto(photoId);
    found(HERE);
    await new Promise((resolve) => setTimeout(resolve, 0));
    p.office.advance(PLACE_WAIT_MS);
    const uploader = p.uploader();
    expect(await uploader.runOnce(true)).toMatchObject({ kind: 'done', landed: 0 });
    expect(p.office.uploads.size).toBe(0);
    expect(uploader.getStatus().waiting).toBe(0);
  });
});

describe('a lock during a PUT (one uploader for the app)', () => {
  beforeEach(() => {
    forgetAppUploader();
  });

  it('takes no step while locked, and after the unlock one runner completes the photo', async () => {
    const p = phone();
    await checkIn(p);
    let locked = false;
    const held = heldSends(p.photos, () => locked);
    const make = () =>
      appUploader(
        '',
        () => undefined,
        (onLanded) => p.uploader(held.transport, { blocked: () => locked, onLanded }),
      );
    const uploader = make();
    const before = quietLoop(uploader);
    await settle();
    expect(held.seen).toMatchObject({ presign: 1, send: 1, complete: 0 });

    // The lock takes the screens (and their loop) away while the PUT is going.
    locked = true;
    before.stop();
    held.release();
    await uploader.idle();
    expect(held.seen).toMatchObject({ send: 1, complete: 0, whileLocked: 0 });
    expect((await rows(p))[0]).toMatchObject({ sent: true, fileId: null });
    // While locked a run does nothing.
    expect(await uploader.runOnce(true)).toEqual({ kind: 'blocked' });

    // The unlock opens the screens again: the same uploader, one run, `complete` only.
    locked = false;
    const again = make();
    expect(again).toBe(uploader);
    const runs: string[] = [];
    const after = quietLoop(again, runs);
    await settle();
    after.stop();
    expect(runs).toEqual(['done']);
    expect(held.seen).toEqual({ most: 1, whileLocked: 0, presign: 1, send: 1, complete: 1 });
    expect(completed(p.office)).toHaveLength(1);
  });

  it('opened again before the PUT ended, waits for that run instead of starting a second', async () => {
    const p = phone();
    await checkIn(p);
    let locked = false;
    const held = heldSends(p.photos, () => locked);
    const make = () =>
      appUploader(
        '',
        () => undefined,
        (onLanded) => p.uploader(held.transport, { blocked: () => locked, onLanded }),
      );
    const before = quietLoop(make());
    await settle();
    locked = true;
    before.stop();
    locked = false;
    const runs: string[] = [];
    const after = quietLoop(make(), runs);
    await settle();
    // The new loop's run found the old one going, and waits for it.
    expect(runs).toEqual([]);
    expect(held.seen).toMatchObject({ presign: 1, send: 1 });

    held.release();
    await settle();
    after.stop();
    expect(runs).toEqual(['done']);
    expect(held.seen).toEqual({ most: 1, whileLocked: 0, presign: 1, send: 1, complete: 1 });
    expect(p.office.uploads.size).toBe(1);
    expect(completed(p.office)).toHaveLength(1);
  });

  it('gives another person an uploader of their own, and stops the one before for good', async () => {
    const p = phone();
    await checkIn(p);
    const first = appUploader(
      '',
      () => undefined,
      (onLanded) => p.uploader(undefined, { onLanded }),
    );
    const landed: string[] = [];
    // A later opening's `onLanded` is the one called.
    expect(
      appUploader(
        '',
        () => landed.push('second opening'),
        () => {
          throw new Error('made again');
        },
      ),
    ).toBe(first);
    expect(await first.runOnce()).toEqual({ kind: 'done', landed: 1, failed: 0 });
    expect(landed).toEqual(['second opening']);

    const other = appUploader(
      'someone.else@shaktisupreme.in',
      () => undefined,
      (onLanded) => p.uploader(undefined, { owner: 'someone.else@shaktisupreme.in', onLanded }),
    );
    expect(other).not.toBe(first);
    expect(await first.runOnce(true)).toEqual({ kind: 'blocked' });
  });
});

describe('the upload loop', () => {
  it('runs at once, on coming back to the screen, on a kick, and every 30 seconds while photos wait', async () => {
    const p = phone();
    await checkIn(p);
    const uploader = p.uploader(failOnce(p.photos, 'send', { ok: false, reason: 'offline' }));
    const runs: string[] = [];
    const timers: { fn: () => void; ms: number }[] = [];
    let foreground: () => void = () => undefined;
    const loop = startUploadLoop(uploader, {
      onForeground: (listener) => {
        foreground = listener;
        return () => {
          foreground = () => undefined;
        };
      },
      setTimer: (fn, ms) => {
        timers.push({ fn, ms });
        return timers.length;
      },
      clearTimer: () => undefined,
      onRun: (run) => runs.push(run.kind),
    });
    await settle();
    expect(runs).toEqual(['offline']);
    expect(timers.map((t) => t.ms)).toEqual([UPLOAD_TICK_MS]);

    timers[0]?.fn();
    await settle();
    expect(runs).toEqual(['offline', 'done']);
    // Nothing waits now: no further tick.
    expect(timers).toHaveLength(1);

    foreground();
    loop.kick(true);
    await settle();
    expect(runs.length).toBeGreaterThanOrEqual(3);
    loop.stop();
    foreground();
    loop.kick();
    await settle();
    const after = runs.length;
    await settle();
    expect(runs).toHaveLength(after);
  });
});
