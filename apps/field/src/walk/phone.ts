import type { Database } from '@nozbe/watermelondb';
import { createApi } from '../auth/api';
import type * as CheckIn from '../capture/check-in';
import { keptDrafts } from '../capture/drafts';
import type { PhotoFiles } from '../jobs/photo-files';
import { readSigned } from '../jobs/signed';
import { createSyncEngine, type PhotoTransport, type SyncEngine } from '../sync/engine';
import type { OutboxModel, PhotoModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import { sqliteDatabase, type StoreTrouble } from '../test/sqlite-database';
import { createUploader, type Uploader } from '../uploads/uploader';

/*
 * A phone with its real store (`test/sqlite-database.ts`) and the office's real routes, for the
 * walks of this folder. They are no part of the app's own tests, which have no office: the office
 * is served by `apps/web/tests/field-walk.test.ts` on Postgres, which starts them.
 *
 * Every step a run of the app takes out of itself is counted in one row: each transaction of the
 * store, each file written or removed, each call. A plan says what befalls the n-th.
 */

/** The company of every person of the walk. */
export const ENTITY = 2;
const HERE = { lat: 26.4508, lng: 74.6399, accuracyM: 12 };

interface HttpAnswer {
  statusCode: number;
  on: (event: 'data' | 'end', listener: (chunk: Uint8Array) => void) => void;
}
interface NodeHttp {
  request: (
    options: Record<string, unknown>,
    answered: (answer: HttpAnswer) => void,
  ) => {
    on: (event: 'error', listener: (e: Error) => void) => void;
    end: (body?: unknown) => void;
  };
}
const { request } = jest.requireActual('node:http') as NodeHttp;
const { createHash } = jest.requireActual('node:crypto') as {
  createHash: (name: string) => { update: (data: Uint8Array) => { digest: (as: 'hex') => string } };
};

const node = process as unknown as {
  env: Readonly<Record<string, string | undefined>>;
  stdout: { write: (text: string) => void };
};
/** What the walk was told, by whoever started it. */
export const setting = (name: string): string | undefined => node.env[name];
/** A line of the walk's own, past jest's report. */
export const say = (line: string): void => {
  node.stdout.write(`${line}\n`);
};
const port = () => Number(setting('WALK_PORT'));

function call(
  method: string,
  path: string,
  headers: Record<string, string>,
  body?: string | Uint8Array,
): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    const sent = request({ host: '127.0.0.1', port: port(), method, path, headers }, (answer) => {
      let text = '';
      const decoder = new TextDecoder();
      answer.on('data', (chunk) => {
        text += decoder.decode(chunk, { stream: true });
      });
      answer.on('end', () => {
        resolve({ status: answer.statusCode, body: JSON.parse(text) as unknown });
      });
    });
    sent.on('error', reject);
    sent.end(body);
  });
}

/** What only the office can do for the walk: people, jobs, and a look at what it has. */
export async function office<T>(what: string, body: Record<string, unknown> = {}): Promise<T> {
  const answer = await call(
    'POST',
    `/office/${what}`,
    { 'content-type': 'application/json' },
    JSON.stringify(body),
  );
  if (answer.status !== 200) throw new Error(`office ${what}: ${JSON.stringify(answer.body)}`);
  return answer.body as T;
}

export interface Person {
  userId: string;
  /** The step that has a checklist, and that checklist. */
  qcStep: string;
  checklistId: string;
}
export interface Job {
  id: string;
  steps: Record<string, string>;
}

/** What the office has of a person, and of their jobs. */
export interface AtOffice {
  checkIns: { id: string; at: string }[];
  claims: {
    id: string;
    state: string;
    lines: { description: string; receiptFileId: string | null }[];
  }[];
  surveys: { state: string; answers: Record<string, unknown> }[];
  surveyPhotos: number;
  checks: number;
  signatures: number;
}
export const atOffice = (userId: string, jobIds: readonly string[] = []): Promise<AtOffice> =>
  office<AtOffice>('made', { userId, jobIds });

export type Trouble = StoreTrouble | 'offline' | 'lost';
export type Kind = 'store' | 'file' | 'net';
export type Plan = (count: number, kind: Kind, step: string) => Trouble | undefined;
const NO_TROUBLE: Plan = () => undefined;

/** A run of the app on a phone. */
export interface App {
  phone: Phone;
  owner: string;
  database: Database;
  engine: SyncEngine;
  uploader: Uploader;
  files: PhotoFiles;
  checkIn: typeof CheckIn;
  /** The steps it has taken, and what befell one, in words, since `plan` was set. */
  count: () => number;
  befell: () => string | undefined;
  plan: (plan: Plan) => void;
  open: () => boolean;
  close: () => void;
}

export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));
const never = <T>() => new Promise<T>(() => undefined);

/** `check-in.ts` read afresh: it keeps in memory which check-ins this run is finding the place of. */
function freshCheckIn(): typeof CheckIn {
  let fresh: typeof CheckIn | undefined;
  const drafts = jest.requireActual('../capture/drafts');
  jest.isolateModules(() => {
    jest.doMock('../capture/drafts', () => drafts);
    fresh = jest.requireActual('../capture/check-in') as typeof CheckIn;
  });
  if (fresh === undefined) throw new Error('no check-in');
  return fresh;
}

let phones = 0;
let photos = 0;

export class Phone {
  /** The app's documents folder and the camera's cache: what each file holds, by its address. */
  readonly documents = new Map<string, Uint8Array>();
  private readonly cache = new Map<string, Uint8Array>();
  /** How far the walk has put the phone's clock on. */
  skew = 0;
  private readonly path: string;

  constructor(folder: string) {
    phones += 1;
    this.path = `${folder}/walk-${String(phones)}.db`;
  }

  readonly now = () => Date.now() + this.skew;

  /** A photo as the camera leaves it. */
  shoot(name: string) {
    photos += 1;
    const uri = `file:///cache/${name}-${String(photos)}.jpg`;
    const bytes = new TextEncoder().encode(`${name} ${String(photos)} ${String(Math.random())}`);
    this.cache.set(uri, bytes);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    return { uri, contentType: 'image/jpeg' as const, size: bytes.length, sha256 };
  }

  /** Opens the app as `owner`: nothing of the runs before is in memory. */
  async open(owner: string): Promise<App> {
    let plan = NO_TROUBLE;
    let count = 0;
    let befell: string | undefined;
    const meet = (kind: Kind, step: string): Trouble | undefined => {
      count += 1;
      const trouble = plan(count, kind, step);
      if (trouble !== undefined)
        befell ??= `${trouble} at ${step === '' ? 'nothing to write' : step.replace(/[0-9a-f-]{36}/g, '…')}`;
      return trouble;
    };
    const store = await sqliteDatabase(this.path, (step) => {
      const trouble = meet('store', step);
      return trouble === 'offline' || trouble === 'lost' ? undefined : trouble;
    });
    const { open } = store;
    const act = async <T>(
      kind: 'file' | 'net',
      step: string,
      work: () => Promise<T>,
      unanswered: () => T,
    ): Promise<T> => {
      if (!open()) return never<T>();
      const trouble = meet(kind, step);
      if (trouble === 'closedBefore') {
        store.close();
        return never<T>();
      }
      if (trouble === 'full' && kind === 'file') throw new Error('no space left on device');
      if (trouble === 'offline' && kind === 'net') return unanswered();
      const result = await work();
      if (trouble === 'closedAfter') store.close();
      if (!open()) return never<T>();
      return trouble === 'lost' && kind === 'net' ? unanswered() : result;
    };
    const none = (): never => {
      throw new Error('a file is always answered');
    };
    const offline = () => ({ ok: false as const, reason: 'offline' });
    const put = (name: string, bytes: Uint8Array) => {
      const uri = `file:///documents/photos/${name}`;
      this.documents.set(uri, bytes);
      return uri;
    };
    const files: PhotoFiles = {
      keep: (from, name) =>
        act(
          'file',
          'copy a photo',
          () => {
            const bytes = this.cache.get(from);
            if (bytes === undefined) return Promise.reject(new Error('no such photo'));
            this.cache.delete(from);
            return Promise.resolve(put(name, bytes));
          },
          none,
        ),
      write: (bytes, name) =>
        act('file', 'write a signature', () => Promise.resolve(put(name, bytes)), none),
      drop: (uri) => {
        if (!open()) return;
        const trouble = meet('file', 'remove a photo');
        if (trouble !== 'closedBefore') this.documents.delete(uri);
        if (trouble === 'closedBefore' || trouble === 'closedAfter') store.close();
      },
      list: () => [...this.documents.keys()],
    };
    const api = createApi((async (url: string, init: RequestInit) => {
      const { pathname, search } = new URL(url);
      const answer = await call(
        init.method ?? 'GET',
        `/app${pathname}${search}`,
        { ...(init.headers as Record<string, string>), 'x-walk-user': owner },
        init.body as string | undefined,
      );
      return {
        ok: answer.status >= 200 && answer.status < 300,
        status: answer.status,
        json: () => Promise.resolve(answer.body),
        headers: new Headers(),
      };
    }) as unknown as typeof fetch);
    const uploads: PhotoTransport = {
      presign: (photo) =>
        act('net', 'begin a photo', () => api.presignPhoto('walk', photo), offline),
      send: (signed, photo) =>
        act(
          'net',
          'send a photo',
          async () => {
            const bytes = this.documents.get(photo.uri);
            if (bytes?.length !== photo.size) return { ok: false, reason: 'photo_missing' };
            await call('PUT', `/store/${signed.fileId}`, { 'content-type': 'image/jpeg' }, bytes);
            return { ok: true, data: null };
          },
          offline,
        ),
      complete: (fileId, purpose, key) =>
        act(
          'net',
          'complete a photo',
          () => api.completePhoto('walk', fileId, purpose, key),
          offline,
        ),
    };
    const { database } = store;
    const engine = createSyncEngine(
      database,
      {
        pull: (since, limit, status) =>
          act('net', 'pull', () => api.syncPull('walk', since, limit, status), offline),
        push: (key, commands) =>
          act('net', 'push', () => api.syncPush('walk', key, commands), offline),
      },
      { owner, now: this.now, files },
    );
    const uploader = createUploader(database, uploads, {
      owner,
      now: this.now,
      files,
      onLanded: () => void engine.syncOnce().catch(() => undefined),
    });
    return {
      phone: this,
      owner,
      database,
      engine,
      uploader,
      files,
      checkIn: freshCheckIn(),
      count: () => count,
      befell: () => befell,
      plan: (next) => {
        plan = next;
        befell = undefined;
      },
      open,
      close: store.close,
    };
  }
}

/** Where the person is, found a moment after it is asked. */
export const place = (): Promise<typeof HERE> => sleep(3).then(() => HERE);

export type Ended<T> = { how: 'done'; value: T } | { how: 'failed' } | { how: 'closed' };

/** Ends when the work does, or once the app was closed under it. */
export async function during<T>(app: App, work: () => Promise<T>): Promise<Ended<T>> {
  let ended: Ended<T> | undefined;
  const going = work().then(
    (value) => {
      ended = { how: 'done', value };
    },
    () => {
      ended = { how: 'failed' };
    },
  );
  while (ended === undefined && app.open()) await Promise.race([going, sleep(2)]);
  return ended ?? { how: 'closed' };
}

/** What the app does by itself: the photos beside the sync, and the sync once more after them. */
export async function sync(app: App, times = 1): Promise<void> {
  for (let i = 0; i < times && app.open(); i += 1) {
    await during(app, async () => {
      const synced = () => app.engine.syncOnce().catch(() => undefined);
      await Promise.all([app.uploader.runOnce(true), synced()]);
      await synced();
      while (app.engine.getStatus().running) await sleep(1);
    });
  }
}

export async function onPhone(app: App) {
  const { database, engine, phone } = app;
  const photoRows = await database.get<PhotoModel>(SYNC_TABLES.photos).query().fetch();
  const named = JSON.stringify([
    (await database.get<OutboxModel>(SYNC_TABLES.outbox).query().fetch()).map((c) => c.photos),
    await keptDrafts(engine),
  ]);
  const waits = new Set(
    photoRows
      .filter((p) =>
        p.fileId === null
          ? p.lastReason !== 'photo_missing'
          : p.purpose === 'expense_receipt' && named.includes(p.id),
      )
      .map((p) => p.uri),
  );
  return {
    outbox: (await database.get<OutboxModel>(SYNC_TABLES.outbox).query().fetch()).map((c) => ({
      name: c.name,
      status: c.status,
      reason: c.reason,
      owner: c.owner,
      input: c.input,
    })),
    kept: await keptDrafts(engine),
    signatures: await database.get(SYNC_TABLES.signatures).query().fetchCount(),
    signed: await readSigned(database),
    /** Files of the folder that nothing here sends or needs. */
    leftFiles: [...phone.documents.keys()].filter((uri) => !waits.has(uri)),
    lostFiles: photoRows.filter(
      (p) => p.fileId === null && p.lastReason !== 'photo_missing' && !phone.documents.has(p.uri),
    ).length,
  };
}
export type OnPhone = Awaited<ReturnType<typeof onPhone>>;
