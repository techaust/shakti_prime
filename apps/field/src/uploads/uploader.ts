import { Q, type Database } from '@nozbe/watermelondb';
import * as Crypto from 'expo-crypto';
import { PHOTO_MISSING } from '../auth/api';
import type { PhotoFiles } from '../jobs/photo-files';
import { readRefusedAgain } from '../sync/database';
import type { PhotoTransport, PhotoUpload } from '../sync/engine';
import type { PhotoModel, PhotoPurpose } from '../sync/models';
import { doneWithCopy, sendAnew } from '../sync/photo-folder';
import { AWAITING_PLACE, PLACE_WAIT_MS, SYNC_TABLES } from '../sync/schema';

/*
 * F5 background uploads (docs/03-roadmap-appendix/phase4.md §9.2, docs/runs/phase4/
 * f5-uploads-push.md point 4): the photos kept on the phone go to the office beside the sync
 * engine, one at a time, the signed-in person's own, oldest first, through F4's three steps
 * (`presign`, `send`, `complete`). The queue is the `photos` table, so it survives the app being
 * closed or killed; each step is kept on the photo as it is answered:
 *   - an interrupted PUT starts again from the first byte (a pre-signed PUT has no partial resume);
 *   - an address past its end, or one the store refuses (403), begins a new file under a new key
 *     (the old pending file is refused by the files sweep after a day);
 *   - bytes sent but `complete`'s answer lost: `complete` again with the photo's own key;
 *   - `complete` answering that the file was refused: a new file under a new key when the sweep
 *     may have refused it (the phone began it 12 hours ago or more, or does not know when; the
 *     sweep takes an upload still pending a day after it began); otherwise the checks refused it,
 *     the photo keeps that file, and its command goes to To check when the office refuses it
 *     (F4's rule), so a photo the checks refuse is never sent again and again;
 *   - a photo gone from the phone: `photo_missing`, and its command goes to To check (F4's rule).
 * The engine sends a command only once each of its photos has the office's id, so no command ever
 * names a file that did not complete. The local copy is deleted only after `complete`, and a
 * receipt's only once its claim is at the office (`sync/photo-folder.ts`).
 */

/** F3: the field photos, which carry their place and time to the office (FLD-01). */
const FIELD_PHOTOS: ReadonlySet<PhotoPurpose> = new Set<PhotoPurpose>([
  'survey_photo',
  'qc_photo',
  'arrival_photo',
  'signature',
]);

/** After a failure the uploader waits 30 seconds, doubling to 5 minutes, as F2's loop does. */
export const UPLOAD_RETRY_FIRST_MS = 30_000;
export const UPLOAD_RETRY_MAX_MS = 5 * 60_000;
/** How often the uploader looks again while photos wait, since the app has no network listener. */
export const UPLOAD_TICK_MS = 30_000;
/**
 * A file the phone began this long ago or more may have been refused by the files sweep (which
 * takes uploads still pending after a day): half the sweep's day, for a phone clock that is off.
 */
export const UPLOAD_MAY_BE_SWEPT_MS = 12 * 60 * 60_000;
/**
 * After this many refusals by the store in a row a photo waits for Send now: the store refusing
 * fresh addresses again and again is not mended by trying every five minutes.
 */
export const UPLOAD_REFUSED_CAP = 3;
const UPLOAD_REFUSED = 'upload_refused';

/** What became of one photo's try. */
type Step =
  | { kind: 'landed'; fileId: string }
  | { kind: 'offline' }
  | { kind: 'missing' }
  /** The app was locked or signed out between two steps: the photo stays as its last step left it. */
  | { kind: 'halted' }
  | { kind: 'failed'; reason: string; retryAfterMs?: number | undefined };

/** What one run did: photos sent, stopped for want of a signal, or nothing to do now. */
export type UploadRun =
  | { kind: 'done'; landed: number; failed: number }
  | { kind: 'offline' }
  /** A refusal that ends the session (the update gate, a sign-out): the run stops there. */
  | { kind: 'refused'; reason: string }
  | { kind: 'blocked' }
  | { kind: 'busy' };

/** A photo being sent now, and how much of it. */
export interface UploadProgress {
  photoId: string;
  sent: number;
  total: number;
}

export interface UploadStatus {
  /** The person's photos waiting for the office. */
  waiting: number;
  /** When the oldest of them was taken (ISO 8601), or null with none. */
  oldestTakenAt: string | null;
  /** The photo being sent now, if any. */
  sending: UploadProgress | null;
  /** The photos the office has, by local id, since the app started (for the state lines). */
  landed: ReadonlySet<string>;
}

export interface UploaderOptions {
  /** Whose photos to send (the signed-in person's email, the photos' `owner`). */
  owner: string;
  now?: () => number;
  randomUUID?: () => string;
  /** Where the photos are kept until the office has them; their copy is deleted after `complete`. */
  files?: PhotoFiles;
  /** A photo landed: the engine's sync is nudged so its waiting command goes. */
  onLanded?: () => void;
  /**
   * True while nothing may be sent: the update gate, the app locked or signed out. A run already
   * going stops at its next step.
   */
  blocked?: () => boolean;
  /** Whether a refusal ends the session (`endsSession` of `auth/session.ts`): the run stops. */
  endsSession?: (reason: string) => boolean;
}

export function backoffMs(tries: number): number {
  return Math.min(UPLOAD_RETRY_FIRST_MS * 2 ** Math.max(0, tries - 1), UPLOAD_RETRY_MAX_MS);
}

export function createUploader(
  database: Database,
  transport: PhotoTransport,
  options: UploaderOptions,
) {
  const now = options.now ?? (() => Date.now());
  const randomUUID = options.randomUUID ?? (() => Crypto.randomUUID());
  const photos = database.get<PhotoModel>(SYNC_TABLES.photos);
  const mineWaiting = [
    Q.where('owner', options.owner),
    Q.where('file_id', null),
    Q.where('last_reason', Q.notEq(PHOTO_MISSING)),
  ];
  let running: Promise<UploadRun> | undefined;
  /** Set for good when another person's uploader takes this one's place. */
  let retired = false;
  const halted = () => retired || options.blocked?.() === true;
  let status: UploadStatus = { waiting: 0, oldestTakenAt: null, sending: null, landed: new Set() };
  const listeners = new Set<() => void>();

  function publish(patch: Partial<UploadStatus>): void {
    status = { ...status, ...patch };
    for (const listener of listeners) listener();
  }

  async function refreshStatus(): Promise<void> {
    const waiting = await photos.query(...mineWaiting, Q.sortBy('taken_at', Q.asc)).fetch();
    publish({ waiting: waiting.length, oldestTakenAt: waiting[0]?.takenAt ?? null });
  }

  const keep = (photo: PhotoModel, raw: Record<string, string | number | boolean | null>) =>
    database.write(() =>
      photo.update((p) => {
        for (const [name, value] of Object.entries(raw)) p._setRaw(name, value);
      }),
    );

  /** A new file for the photo: a new presign key and `complete` key, nothing sent under it yet. */
  const restart = (photo: PhotoModel) => keep(photo, sendAnew(randomUUID));

  function uploadOf(photo: PhotoModel): PhotoUpload {
    return {
      localId: photo.uploadKey,
      purpose: photo.purpose,
      entityId: photo.entityId,
      uri: photo.uri,
      name: photo.name,
      contentType: photo.contentType,
      size: photo.size,
      sha256: photo.sha256,
      ...(FIELD_PHOTOS.has(photo.purpose)
        ? {
            capture: {
              at: photo.takenAt,
              lat: photo.position?.lat ?? null,
              lng: photo.position?.lng ?? null,
              accuracyM: photo.position?.accuracyM ?? null,
            },
          }
        : {}),
    };
  }

  const stopped = (answer: { reason: string; retryAfterMs?: number }): Step =>
    answer.reason === 'offline'
      ? { kind: 'offline' }
      : answer.reason === PHOTO_MISSING
        ? { kind: 'missing' }
        : { kind: 'failed', reason: answer.reason, retryAfterMs: answer.retryAfterMs };

  /** Whether a refused file may be the sweep's: begun 12 hours ago or more, or at an unknown time. */
  const maybeSwept = (photo: PhotoModel) =>
    photo.beganAt === null || now() - photo.beganAt >= UPLOAD_MAY_BE_SWEPT_MS;

  /** The person took the photo off the phone while its try was under way. */
  const takenOff = (photo: PhotoModel) => photo.lastReason === PHOTO_MISSING;

  /** One photo's try, from wherever its last try stopped. */
  async function step(photo: PhotoModel): Promise<Step> {
    let fileId = photo.uploadFileId;
    if (!photo.sent || fileId === null) {
      // An address held past its end is not used again: a new file under a new key.
      if (fileId !== null && photo.expiresAt !== null && now() >= photo.expiresAt) {
        await restart(photo);
      }
      const upload = uploadOf(photo);
      const signed = await transport.presign(upload);
      if (!signed.ok) return stopped(signed);
      if (halted()) return { kind: 'halted' };
      const first = photo.uploadFileId === null;
      fileId = signed.data.fileId;
      const ends = Date.parse(signed.data.expiresAt);
      await keep(photo, {
        upload_file_id: fileId,
        sent: false,
        expires_at: Number.isFinite(ends) ? ends : null,
        // The file began with the key's first presign; a later one is the same file.
        ...(first ? { began_at: now() } : {}),
      });
      publish({ sending: { photoId: photo.id, sent: 0, total: photo.size } });
      const sent = await transport.send(signed.data, upload, (bytes, total) => {
        publish({ sending: { photoId: photo.id, sent: bytes, total } });
      });
      if (!sent.ok) {
        // The store refused the address (it ended on the way): a new file next time.
        if (sent.status === 403) {
          await restart(photo);
          return { kind: 'failed', reason: UPLOAD_REFUSED };
        }
        return stopped(sent);
      }
      await keep(photo, { sent: true });
      if (halted()) return { kind: 'halted' };
    }
    const completed = await transport.complete(fileId, photo.purpose, photo.completeKey);
    if (!completed.ok) {
      // The store holds other bytes than the photo declared: they are sent again next time.
      if (completed.reason === 'file_upload_mismatch') await keep(photo, { sent: false });
      return stopped(completed);
    }
    if (completed.data.status === 'rejected' && maybeSwept(photo)) {
      // The files sweep may have refused the file before `complete` reached it (the phone was
      // away a day): the photo begins again with a new file.
      await restart(photo);
      return { kind: 'failed', reason: 'file_rejected' };
    }
    await keep(photo, {
      file_id: completed.data.fileId,
      tries: 0,
      next_try_at: null,
      // Taken off by the person while it was on its way, it stays a photo that goes.
      ...(takenOff(photo) ? {} : { last_reason: null }),
    });
    // F3: the office has it; the copy kept in the documents folder is no longer needed, but a
    // receipt's, until its claim is there too.
    if (doneWithCopy(photo)) options.files?.drop(photo.uri);
    return { kind: 'landed', fileId: completed.data.fileId };
  }

  /**
   * Sends the person's waiting photos, oldest first, one at a time. A photo whose last try failed
   * waits its back-off unless `force` (Send now); one that fails now backs off and the next is
   * tried, so one photo the office refuses never holds the rest; no signal ends the run.
   */
  function runOnce(force = false): Promise<UploadRun> {
    if (halted()) return Promise.resolve({ kind: 'blocked' });
    if (running !== undefined) return Promise.resolve({ kind: 'busy' });
    const run = sendWaiting(force).finally(() => {
      running = undefined;
    });
    running = run;
    return run;
  }

  /** Whether a photo the store refused again and again waits for Send now. */
  const heldForSendNow = (photo: PhotoModel) =>
    photo.lastReason === UPLOAD_REFUSED && photo.tries >= UPLOAD_REFUSED_CAP;

  /**
   * Whether a photo just taken still waits for its place, Send now or not: sent before it, the
   * photo would never have one at the office. A wait longer than any the phone sets is its clock
   * put back, and holds nothing.
   */
  const awaitsPlace = (photo: PhotoModel) => {
    if (photo.lastReason !== AWAITING_PLACE || photo.nextTryAt === null) return false;
    const left = photo.nextTryAt - now();
    return left > 0 && left <= PLACE_WAIT_MS;
  };

  /** Whether a photo whose last try failed still waits its back-off. */
  const backingOff = (photo: PhotoModel) =>
    photo.lastReason !== AWAITING_PLACE && photo.nextTryAt !== null && now() < photo.nextTryAt;

  async function sendWaiting(force: boolean): Promise<UploadRun> {
    let landed = 0;
    let failed = 0;
    try {
      await readRefusedAgain(database);
      const queue = await photos.query(...mineWaiting, Q.sortBy('taken_at', Q.asc)).fetch();
      for (const photo of queue) {
        if (halted()) return { kind: 'blocked' };
        if (awaitsPlace(photo)) continue;
        if (!force && (heldForSendNow(photo) || backingOff(photo))) continue;
        const done = await step(photo);
        publish({ sending: null });
        if (done.kind === 'halted') return { kind: 'blocked' };
        if (done.kind === 'landed') {
          landed += 1;
          publish({ landed: new Set([...status.landed, photo.id]) });
          options.onLanded?.();
          continue;
        }
        if (done.kind === 'offline') return { kind: 'offline' };
        if (done.kind === 'missing') {
          // F4's rule: its command goes to To check at the next sync; the photo is not tried again.
          await keep(photo, { last_reason: PHOTO_MISSING });
          options.onLanded?.();
          continue;
        }
        if (options.endsSession?.(done.reason) === true) {
          return { kind: 'refused', reason: done.reason };
        }
        if (takenOff(photo)) continue;
        failed += 1;
        const tries = photo.tries + 1;
        await keep(photo, {
          tries,
          next_try_at: now() + Math.max(backoffMs(tries), done.retryAfterMs ?? 0),
          last_reason: done.reason,
        });
      }
      return { kind: 'done', landed, failed };
    } finally {
      publish({ sending: null });
      await refreshStatus();
    }
  }

  /**
   * When the earliest photo in back-off may be tried, or now when one may go now; a photo held for
   * Send now is not counted.
   */
  async function nextDueAt(): Promise<number | null> {
    const queue = (await photos.query(...mineWaiting).fetch()).filter((p) => !heldForSendNow(p));
    if (queue.length === 0) return null;
    return Math.min(...queue.map((p) => p.nextTryAt ?? 0));
  }

  return {
    runOnce,
    nextDueAt,
    refreshStatus,
    /** Settles once the run going now (if any) has ended. */
    idle: async (): Promise<void> => {
      await running?.catch(() => undefined);
    },
    /** Stops this uploader for good (another person signed in): a run going stops at its next step. */
    retire(): void {
      retired = true;
    },
    getStatus: (): UploadStatus => status,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export type Uploader = ReturnType<typeof createUploader>;

/** The timers and the app's coming back to the screen, given by the app or by a test. */
export interface UploadLoopDeps {
  onForeground(listener: () => void): () => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  onRun?: (run: UploadRun) => void;
}

/**
 * Runs the uploader while the person works: at once (the session is ready after a start or an
 * unlock), when the app comes back to the screen, when `kick()` is called (a photo was kept, or
 * Send now), and every 30 seconds while photos wait; no signal is tried again at the next tick.
 * Answers `kick` and the stop.
 */
export function startUploadLoop(
  uploader: Uploader,
  deps: UploadLoopDeps,
): { kick: (force?: boolean) => void; stop: () => void } {
  const setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer =
    deps.clearTimer ??
    ((handle) => {
      clearTimeout(handle as ReturnType<typeof setTimeout>);
    });
  let stopped = false;
  let timer: unknown;
  let again = false;
  let forced = false;
  let active = false;

  const schedule = () => {
    if (stopped) return;
    if (timer !== undefined) clearTimer(timer);
    timer = setTimer(() => {
      timer = undefined;
      kick();
    }, UPLOAD_TICK_MS);
  };

  function kick(force = false): void {
    if (stopped) return;
    forced = forced || force;
    if (active) {
      again = true;
      return;
    }
    active = true;
    const runForced = forced;
    forced = false;
    void runAfterOthers(runForced)
      .then((run) => {
        if (run !== undefined) deps.onRun?.(run);
      })
      .catch(() => {
        // A store or file error ends this run; the next tick tries again.
      })
      .finally(() => {
        active = false;
        if (again) {
          again = false;
          kick();
          return;
        }
        void uploader.nextDueAt().then((due) => {
          if (due !== null) schedule();
        });
      });
  }

  /**
   * One run; while a run this loop did not start is going (the app was locked during a PUT and
   * opened again before it ended), this one waits for it to end and then runs, so only one runs.
   */
  async function runAfterOthers(force: boolean): Promise<UploadRun | undefined> {
    let run = await uploader.runOnce(force);
    while (run.kind === 'busy') {
      await uploader.idle();
      if (stopped) return undefined;
      run = await uploader.runOnce(force);
    }
    return run;
  }

  const unsubscribe = deps.onForeground(() => {
    kick();
  });
  void uploader.refreshStatus();
  kick();
  return {
    kick,
    stop() {
      stopped = true;
      unsubscribe();
      if (timer !== undefined) clearTimer(timer);
    },
  };
}
