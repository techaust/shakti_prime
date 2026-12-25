import type { Database } from '@nozbe/watermelondb';
import logger from '@nozbe/watermelondb/utils/common/logger';
import * as Sentry from '@sentry/react-native';
import * as FileSystem from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import type { DraftLine } from '../capture/capture';
import { recordCheckIn } from '../capture/check-in';
import { giveUpRefused, openRefusedClaim } from '../capture/claims';
import { changeDraft, draftsWritten } from '../capture/drafts';
import { recordSignature } from '../jobs/job-actions';
import { devicePhotoFiles, phoneFiles } from '../jobs/photo-files';
import type { StoreInside } from '../sync/native-database';
import { createSyncEngine } from '../sync/engine';
import { SYNC_TABLES } from '../sync/schema';
import { StoreEmptiedError } from '../sync/store-emptied';
import { fakeApi, no, ok, tokenPair } from '../test/fake-api';
import {
  ENTITY,
  fakeOffice,
  milestoneRecord,
  officeId,
  projectRecord,
  siteRecord,
} from '../test/fake-office';
import {
  alerts,
  CACHE,
  files,
  fillFiles,
  fillHandedOver,
  fillKeys,
  fillStore,
  leftOn,
  newPhone,
  PHOTOS,
  stuckFiles,
  values,
} from '../test/full-phone';
import { memoryDatabase, memoryStoreInside } from '../test/memory-database';
import { createUploader } from '../uploads/uploader';
import type { Api } from './api';
import { phoneStores, type Unsent } from './empty-phone';
import { createSession } from './session';
import { signedOutWork } from './signed-out-work';
import { createTokenStore } from './token-store';

// A phone the office ordered emptied (docs/03-roadmap-appendix/phase4.md §6.4): everything goes, for
// everyone who used it, whatever is under way and wherever the app is closed; the office hears that
// it is done only once nothing is left; and without an order nobody's work goes.

logger.silence();
jest.mock('@sentry/react-native', () => ({ captureMessage: jest.fn() }));

const { readdirSync, readFileSync } = jest.requireActual('node:fs') as {
  readdirSync: (path: string, options: { recursive: true }) => string[];
  readFileSync: (path: string, encoding: 'utf8') => string;
};
const reported = Sentry.captureMessage as unknown as jest.Mock;
/** The phone's secure store, whose calls a test holds up or refuses. */
const secure = SecureStore as unknown as Record<
  'getItemAsync' | 'setItemAsync' | 'deleteItemAsync',
  jest.Mock
>;
const native = {
  getItemAsync: (key: string) => Promise.resolve(values.get(key) ?? null),
  setItemAsync: (key: string, value: string) => Promise.resolve(void values.set(key, value)),
  deleteItemAsync: (key: string) => Promise.resolve(void values.delete(key)),
};
const phoneAsItIs = () => {
  secure.getItemAsync.mockImplementation(native.getItemAsync);
  secure.setItemAsync.mockImplementation(native.setItemAsync);
  secure.deleteItemAsync.mockImplementation(native.deleteItemAsync);
};
const EMAIL = 'rakesh.meena@shaktisupreme.in';
const PHRASE = 'monsoon pump 2026 river';
const PIN = '2468';
const NO_SIGNAL = 'E_UNREGISTER_FOR_NOTIFICATIONS_FAILED';
let n = 0;

beforeEach(() => {
  newPhone();
  jest.clearAllMocks();
});

/** The office's side of the question: whether it signed the phone out, ordered it, and heard. */
function office({ ended = true, ordered = true } = {}) {
  const row = {
    ended,
    ordered,
    signal: true,
    asked: [] as { from: string; phone: string }[],
    emptied: [] as ({ from: string; phone: string } & Unsent)[],
  };
  const check = (from: string, phone: string, emptied?: Unsent) => {
    if (!row.signal) return no('offline');
    if (emptied !== undefined) {
      row.emptied.push({ from, phone, ...emptied });
      row.ordered = false;
    } else row.asked.push({ from, phone });
    return ok({ ended: row.ended, empty: row.ordered });
  };
  return { row, check, api: fakeApi({ check: jest.fn(check) }) };
}

/** A call held back until `go()`. */
function held() {
  let go: () => void = () => undefined;
  const until = new Promise<void>((resolve) => {
    go = resolve;
  });
  return {
    until,
    go: () => {
      go();
    },
  };
}

type Counted = (result: { value: number } | { error: Error }) => void;
interface Counting {
  count: (query: unknown, answer: Counted) => void;
}

/** The store's own counting, which a query's `fetchCount()` asks. */
const countingOf = (database: Database) =>
  (database.adapter as unknown as { underlyingAdapter: Counting }).underlyingAdapter;

interface Parts {
  inside?: StoreInside;
  files?: { empty(): Promise<boolean> };
}

/** The app as a new run of it has it, on what the phone holds. */
function run(api: ReturnType<typeof fakeApi>, database: Database, parts: Parts = {}) {
  const stores = phoneStores({
    database: () => database,
    inside: parts.inside ?? memoryStoreInside,
    files: parts.files ?? phoneFiles,
  });
  const session = createSession(api as unknown as Api, createTokenStore(), {
    pause: () => Promise.resolve(),
    stores,
  });
  return { session, look: () => signedOutWork(session, database, { files: devicePhotoFiles }) };
}

/** A phone someone signed in on, locked, with something in every place the app keeps anything. */
async function fullPhone(api: ReturnType<typeof fakeApi>, parts?: Parts) {
  n += 1;
  const database = memoryDatabase(`empty-${String(n)}`);
  const first = run(api, database, parts);
  await first.session.signIn(EMAIL, PHRASE);
  await first.session.choosePin(PIN);
  await fillStore(database);
  fillFiles();
  fillKeys();
  const phone = values.get('shakti.device_id') ?? '';
  const next = run(api, database, parts);
  await next.session.start();
  expect(next.session.getState()).toEqual({ status: 'locked', hasPin: true });
  return { database, phone, ...next };
}

const marker = () => JSON.parse(values.get('shakti.emptying') ?? 'null') as unknown;

describe('a phone the office ordered emptied', () => {
  it('keeps nothing in any of its stores, and says once what went', async () => {
    const { row, api } = office();
    const { database, phone, session } = await fullPhone(api);
    expect((await leftOn(database)).length).toBeGreaterThan(30);
    expect(await session.checkWithOffice()).toEqual({ kind: 'done' });
    expect(await leftOn(database)).toEqual([]);
    // Nor the marker, once the office has heard; the app's versions are not the person's.
    expect([...values.keys()].sort()).toEqual(['shakti.latest_version', 'shakti.minimum_version']);
    expect(alerts.dropped).toBe(1);
    expect(session.getState()).toEqual({ status: 'signedOut', notice: 'signIn.emptied' });
    const from = tokenPair(1).refreshToken;
    expect(row.asked).toEqual([{ from, phone }]);
    expect(row.emptied).toEqual([{ from, phone, changes: 1, photos: 1 }]);
    // It has nothing left to ask with, and says nothing twice.
    expect(await session.checkWithOffice()).toEqual({ kind: 'done' });
    expect(api.check).toHaveBeenCalledTimes(2);
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it('counts everyone’s changes and photos the office lacks, the ones to check too', async () => {
    const { row, api } = office();
    const { database, session } = await fullPhone(api);
    await database.write(async () => {
      const change = (status: string, owner: string) =>
        database.get(SYNC_TABLES.outbox).create((r) => {
          r._setRaw('status', status);
          r._setRaw('owner', owner);
        });
      const photo = (raw: Record<string, string>) =>
        database.get(SYNC_TABLES.photos).create((r) => {
          for (const [name, value] of Object.entries(raw)) r._setRaw(name, value);
        });
      for (const status of ['pending', 'conflict', 'rejected']) await change(status, 'another');
      // The office has these: a change whose record is on its way back, and a photo.
      await change('sent', 'first');
      await photo({ owner: 'first', file_id: 'at the office' });
      // And this one the person took away again.
      await photo({ owner: 'first', last_reason: 'photo_missing' });
      await photo({ owner: 'another' });
    });
    await session.checkWithOffice();
    expect(row.emptied).toMatchObject([{ changes: 4, photos: 2 }]);
  });

  it('counts what was handed over and stands in a draft: a refused claim, a check-in', async () => {
    const { row, api } = office();
    const { database, session } = await fullPhone(api);
    const claimId = await fillHandedOver(database);
    // The app was closed as it opened the claim again: its command is still there, and is the same.
    await database.write(() =>
      database.get(SYNC_TABLES.outbox).create((r) => {
        r._setRaw('status', 'rejected');
        r._setRaw('record_id', claimId);
      }),
    );
    await session.checkWithOffice();
    // With the one change and photo of a full phone; the forms begun are not counted.
    expect(row.emptied).toMatchObject([{ changes: 3, photos: 4 }]);
    expect(await leftOn(database)).toEqual([]);
  });

  it('never says that nothing went when what is unsent cannot be counted', async () => {
    const { row, api } = office();
    const { database, session } = await fullPhone(api);
    const count = jest
      .spyOn(countingOf(database), 'count')
      .mockImplementation((_query: unknown, answer: Counted) => {
        answer({ error: new Error('database disk image is malformed') });
      });
    stuckFiles.add(`${PHOTOS}/site.jpg`);
    expect(await session.checkWithOffice()).toEqual({ kind: 'offline' });
    count.mockRestore();
    // Nor after the app was closed halfway: what is left by then is not what there was.
    const next = run(api, database);
    await next.session.start();
    expect(next.session.getState()).toEqual({ status: 'signedOut', notice: 'signIn.emptying' });
    stuckFiles.clear();
    expect(await next.look()).toEqual({ kind: 'done' });
    expect(await leftOn(database)).toEqual([]);
    expect(row.emptied).toMatchObject([{ changes: null, photos: null }]);
  });

  it('hears it signed out as well, long after the office answered the sign-out', async () => {
    const { row, api } = office({ ordered: false });
    const { database, session } = await fullPhone(api);
    expect(await session.unlockWithPin(PIN)).toBeUndefined();
    await session.signOut();
    // The sign-out is told, and the token that ended stays for the question alone.
    const revoked = api.revoke.mock.calls.length;
    const later = run(api, database);
    await later.session.start();
    expect(await later.look()).toEqual({ kind: 'done' });
    expect(api.revoke).toHaveBeenCalledTimes(revoked);
    expect(files.size).toBeGreaterThan(0);
    row.ordered = true;
    // The rest of a look was stopped with the store it was in; the next one finds nothing to do.
    await later.look();
    expect(await leftOn(database)).toEqual([]);
    expect(await later.look()).toEqual({ kind: 'done' });
    expect(row.emptied).toHaveLength(1);
  });

  it('is still asked for once a full phone that signed out has room again and was closed', async () => {
    const { row, api } = office({ ordered: false });
    const { database, session } = await fullPhone(api);
    expect(await session.unlockWithPin(PIN)).toBeUndefined();
    values.delete('shakti.owed_sign_out');
    let full = true;
    secure.setItemAsync.mockImplementation((key: string, value: string) =>
      full && key === 'shakti.owed_sign_out'
        ? Promise.reject(new Error('database or disk is full'))
        : native.setItemAsync(key, value),
    );
    await session.signOut();
    await session.checkWithOffice();
    expect(values.has('shakti.owed_sign_out')).toBe(false);
    full = false;
    await session.checkWithOffice();
    phoneAsItIs();
    // Closed with nothing left to ask with, it would hear of no order till somebody signed in.
    const later = run(api, database);
    await later.session.start();
    row.ordered = true;
    await later.session.checkWithOffice();
    expect(await leftOn(database)).toEqual([]);
    expect(row.emptied).toHaveLength(1);
  });

  it('removes nothing with no signal, and does once it is back', async () => {
    const { row, api } = office();
    const { database, session } = await fullPhone(api);
    const before = await leftOn(database);
    row.signal = false;
    expect(await session.checkWithOffice()).toEqual({ kind: 'offline' });
    expect(session.getState()).toEqual({ status: 'locked', hasPin: true });
    expect(await leftOn(database)).toEqual(before);
    row.signal = true;
    expect(await session.checkWithOffice()).toEqual({ kind: 'done' });
    expect(await leftOn(database)).toEqual([]);
  });

  it('removes nothing on any answer that is not the order', async () => {
    const answers = ['internal', 'rate_limited', 'unexpected', 'device_revoked', 'offline'];
    for (const reason of answers) {
      newPhone();
      const { database, session } = await fullPhone(fakeApi({ check: jest.fn(() => no(reason)) }));
      const before = await leftOn(database);
      expect((await session.checkWithOffice()).kind).toBe(
        reason === 'offline' ? 'offline' : 'refused',
      );
      expect(await leftOn(database)).toEqual(before);
    }
  });

  it('signs a locked phone out that the office signed out, and keeps its unsent work', async () => {
    const { api } = office({ ordered: false });
    const { database, session } = await fullPhone(api);
    expect(await session.checkWithOffice()).toEqual({ kind: 'done' });
    expect(session.getState()).toEqual({ status: 'signedOut', notice: 'errors.device_revoked' });
    expect(await database.get(SYNC_TABLES.outbox).query().fetchCount()).toBe(1);
    expect(await database.get(SYNC_TABLES.signatures).query().fetchCount()).toBe(1);
    expect(files.has(`${PHOTOS}/site.jpg`)).toBe(true);
    expect(values.has('shakti.pin')).toBe(false);
    expect(values.has('shakti.refresh_token')).toBe(false);
    // The office knows: it is not told, only asked on.
    await session.sendOwedSignOut();
    expect(api.revoke).not.toHaveBeenCalled();
  });

  it('leaves nothing of a PIN typed as the office signs the locked phone out', async () => {
    const { row, api } = office({ ordered: false, ended: false });
    const { session } = await fullPhone(api);
    const signingOut = held();
    const pinRead = held();
    secure.setItemAsync.mockImplementation(async (key: string, value: string) => {
      if (key === 'shakti.owed_sign_out') await signingOut.until;
      return native.setItemAsync(key, value);
    });
    secure.getItemAsync.mockImplementation(async (key: string) => {
      const value = values.get(key) ?? null;
      if (key === 'shakti.pin') await pinRead.until;
      return value;
    });
    row.ended = true;
    const asking = session.checkWithOffice();
    await new Promise((resolve) => setTimeout(resolve, 10));
    const typed = session.unlockWithPin(PIN);
    signingOut.go();
    await asking;
    pinRead.go();
    expect(await typed).toBeUndefined();
    phoneAsItIs();
    expect(session.getState()).toMatchObject({ status: 'signedOut' });
    expect([...values.keys()].filter((key) => /pin|token$/.test(key))).toEqual([]);
  });

  it('takes a late word that the sign-in had ended for the one it was asked of', async () => {
    const { row, api, check } = office({ ordered: false });
    const { session } = await fullPhone(api);
    const late = held();
    api.check.mockImplementationOnce(async (from: string, phone: string) => {
      const answer = await check(from, phone);
      await late.until;
      return answer;
    });
    const asking = session.checkWithOffice();
    await new Promise((resolve) => setTimeout(resolve, 10));
    await session.unlockWithPin(PIN);
    await session.signOut();
    row.ended = false;
    api.signIn.mockImplementation(() => ok(tokenPair(5)));
    expect(await session.signIn(EMAIL, PHRASE)).toEqual({ ok: true });
    await session.choosePin(PIN);
    late.go();
    expect(await asking).toEqual({ kind: 'done' });
    expect(session.getState()).toMatchObject({ status: 'ready' });
    // The office is asked again, of the sign-in the phone holds now.
    expect(row.asked.at(-1)?.from).toBe(tokenPair(5).refreshToken);
  });

  it('leaves a phone alone that the office has signed in', async () => {
    const { api } = office({ ordered: false, ended: false });
    const { database, session } = await fullPhone(api);
    const before = await leftOn(database);
    expect(await session.checkWithOffice()).toEqual({ kind: 'done' });
    expect(session.getState()).toEqual({ status: 'locked', hasPin: true });
    expect(await leftOn(database)).toEqual(before);
  });
});

describe('something that will not go', () => {
  const inside: StoreInside = {
    ...memoryStoreInside,
    settle: () => Promise.reject(new Error('disk I/O error')),
  };
  const WAYS: Record<string, { parts?: Parts; stick: () => void; free: () => void }> = {
    'a photo the phone will not delete': {
      stick: () => void stuckFiles.add(`${PHOTOS}/site.jpg`),
      free: () => {
        stuckFiles.clear();
      },
    },
    'the alerts, with Firebase not reached': {
      stick: () => {
        alerts.dropFails = NO_SIGNAL;
      },
      free: () => {
        alerts.dropFails = undefined;
      },
    },
    'the store’s file': {
      parts: { inside },
      stick: () => undefined,
      free: () => {
        inside.settle = () => Promise.resolve();
      },
    },
  };
  for (const [what, { parts, stick, free }] of Object.entries(WAYS)) {
    it(`${what}: the office is not told, nobody signs in, and it is tried again`, async () => {
      const { row, api } = office();
      const { database, session } = await fullPhone(api, parts);
      stick();
      expect(await session.checkWithOffice()).toEqual({ kind: 'offline' });
      expect(await session.checkWithOffice()).toEqual({ kind: 'offline' });
      expect(row.emptied).toEqual([]);
      expect(session.getState()).toEqual({ status: 'signedOut', notice: 'signIn.emptying' });
      const signIns = api.signIn.mock.calls.length;
      expect(await session.signIn(EMAIL, PHRASE)).toEqual({
        ok: false,
        needsCode: false,
        error: 'errors.phone_to_empty',
      });
      expect(api.signIn).toHaveBeenCalledTimes(signIns);
      // The developers hear it once, with nothing of the phone in it.
      expect(reported.mock.calls).toEqual([
        ['The phone could not remove everything the office asked it to remove'],
      ]);
      // Nor after the app was closed and opened: it shows no PIN.
      const next = run(api, database, parts);
      await next.session.start();
      expect(next.session.getState()).toEqual({ status: 'signedOut', notice: 'signIn.emptying' });
      expect(await next.look()).toEqual({ kind: 'offline' });
      free();
      expect(await next.look()).toEqual({ kind: 'done' });
      expect(await leftOn(database)).toEqual([]);
      expect(row.emptied).toHaveLength(1);
    });
  }

  it('goes on when the phone is too full to write down that it began', async () => {
    const { row, api } = office();
    const { database, session } = await fullPhone(api);
    secure.setItemAsync.mockImplementationOnce(() =>
      Promise.reject(new Error('database or disk is full')),
    );
    expect(await session.checkWithOffice()).toEqual({ kind: 'done' });
    expect(await leftOn(database)).toEqual([]);
    expect(row.emptied).toHaveLength(1);
  });

  it('never says it is empty in an app that was given nothing to look at', async () => {
    const { row, api } = office();
    const session = createSession(api as unknown as Api, createTokenStore());
    await session.signIn(EMAIL, PHRASE);
    expect(await session.checkWithOffice()).toEqual({ kind: 'offline' });
    expect(row.emptied).toEqual([]);
  });
});

describe('the app closed at every step', () => {
  /**
   * Every call the app makes of the phone or the office: from the `last`th on none is made. What
   * waits for one is then failed by `end()`, which touches nothing on the phone either: a new start
   * of the app has none of it, where a test's modules would go on waiting (`dropAlertToken()`).
   */
  function closeAt(last: number) {
    const app = { calls: 0, closed: false, end: (): void => undefined };
    const ended = new Promise<never>((_resolve, reject) => {
      app.end = () => {
        reject(new Error('the app was closed'));
      };
    });
    ended.catch(() => undefined);
    const step =
      <A extends unknown[], T>(call: (...args: A) => Promise<T>) =>
      (...args: A): Promise<T> => {
        app.calls += 1;
        if (app.calls >= last) app.closed = true;
        return app.closed ? ended : call(...args);
      };
    return { app, step };
  }
  afterEach(phoneAsItIs);
  const settle = async () => {
    for (let turn = 0; turn < 60; turn += 1) {
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
  };

  it.each([['with a signal at once'], ['with no signal at the next start']])(
    'never opens again, ends empty and tells the office once (%s)',
    async (way) => {
      let closedHalfway = 0;
      for (let last = 1; ; last += 1) {
        newPhone();
        const { row, api, check } = office();
        const { database, phone } = await fullPhone(api);
        const { app, step } = closeAt(last);
        secure.getItemAsync.mockImplementation(step(native.getItemAsync));
        secure.setItemAsync.mockImplementation(step(native.setItemAsync));
        secure.deleteItemAsync.mockImplementation(step(native.deleteItemAsync));
        const write = database.write.bind(database);
        const closing = run({ ...api, check: jest.fn(step(check)) }, database, {
          inside: {
            names: step((from: Database) => memoryStoreInside.names(from)),
            settle: step((from: Database) => memoryStoreInside.settle(from)),
          },
          files: { empty: step(() => phoneFiles.empty()) },
        });
        database.write = step<Parameters<typeof write>, unknown>(write) as typeof write;
        const running = closing.session
          .start()
          .then(() => closing.session.checkWithOffice())
          .catch(() => undefined);
        await settle();
        if (app.closed) app.end();
        await running;
        database.write = write;
        phoneAsItIs();
        if (!app.closed) break;

        // Opened again. Were it to open, or to ask for its PIN once it had begun, this says so.
        const begun = marker() !== null;
        closedHalfway += begun ? 1 : 0;
        row.signal = way === 'with a signal at once';
        const next = run(api, database);
        await next.session.start();
        const told = row.emptied.length > 0;
        const at = [last, begun, told];
        if (begun || told) expect([at, next.session.getState().status]).toEqual([at, 'signedOut']);
        if (!row.signal) {
          await next.look();
          row.signal = true;
        }
        expect(await next.session.checkWithOffice()).toEqual({ kind: 'done' });
        expect([at, next.session.getState().status]).toEqual([at, 'signedOut']);
        expect([at, await leftOn(database)]).toEqual([at, []]);
        expect(marker()).toBeNull();
        // Its answer lost with the app, it is said again: the same words, for the same phone.
        const from = tokenPair(1).refreshToken;
        expect(new Set(row.emptied.map((said) => JSON.stringify(said)))).toEqual(
          new Set([JSON.stringify({ from, phone, changes: 1, photos: 1 })]),
        );
        expect(row.emptied.length).toBeLessThan(3);
      }
      expect(closedHalfway).toBeGreaterThan(20);
    },
    120_000,
  );
});

describe('a sign-in on a phone to be emptied', () => {
  /** The office refuses the installation that is to empty itself, before it reads the password. */
  function refusing() {
    const held: { database?: Database } = {};
    const { row, api } = office();
    const seen: { phone: string; left: number }[] = [];
    api.signIn.mockImplementation(async (body: { device: { deviceId: string } }) => {
      const phone = body.device.deviceId;
      const left = held.database === undefined ? 0 : (await leftOn(held.database)).length;
      seen.push({ phone, left });
      if (row.ordered && phone === seen[0]?.phone) return no('phone_to_empty');
      row.ended = false;
      return ok(tokenPair(5));
    });
    return { row, api, seen, held };
  }

  it('empties the phone first, and is sent once more under a new installation', async () => {
    const { row, api, seen, held } = refusing();
    const quiet = office({ ordered: false }).api;
    const phone = await fullPhone(quiet);
    const { database } = phone;
    held.database = database;
    // Signed out with no signal since, so the token that ended is still there.
    values.set(
      'shakti.owed_sign_out',
      JSON.stringify({ refreshToken: tokenPair(1).refreshToken, until: 1, told: true }),
    );
    values.delete('shakti.refresh_token');
    const { session } = run(api, database);
    await session.start();
    expect(await session.signIn(EMAIL, PHRASE)).toEqual({ ok: true });
    expect(seen).toHaveLength(2);
    expect(seen[0]?.phone).toBe(phone.phone);
    expect(seen[1]?.phone).not.toBe(phone.phone);
    // The new installation's id is all there is by then.
    expect(seen[1]?.left).toBe(1);
    expect(session.getState()).toEqual({ status: 'locked', hasPin: false });
    expect(await session.checkWithOffice()).toEqual({ kind: 'done' });
    expect(row.emptied).toEqual([
      { from: tokenPair(1).refreshToken, phone: phone.phone, changes: 1, photos: 1 },
    ]);
    expect(values.get('shakti.refresh_token')).toBe(tokenPair(5).refreshToken);
  });

  it('empties a phone that holds no sign-in any more, which then has nobody to tell of it', async () => {
    const { row, api, seen, held } = refusing();
    n += 1;
    const database = memoryDatabase(`empty-${String(n)}`);
    held.database = database;
    await fillStore(database);
    fillFiles();
    const { session } = run(api, database);
    await session.start();
    expect(await session.checkWithOffice()).toEqual({ kind: 'done' });
    expect(api.check).not.toHaveBeenCalled();
    expect(await session.signIn(EMAIL, PHRASE)).toEqual({ ok: true });
    expect(seen.map(({ left }) => left)).toEqual([expect.any(Number), 1]);
    expect(marker()).toBeNull();
    expect(row.emptied).toEqual([]);
  });

  it('goes ahead while the office is still to hear, and is not undone at the next start', async () => {
    const { row, api, check } = office();
    const { database, session } = await fullPhone(api);
    api.check.mockImplementation((from: string, phone: string, emptied?: object) =>
      emptied === undefined ? check(from, phone) : no('offline'),
    );
    expect(await session.checkWithOffice()).toEqual({ kind: 'offline' });
    expect(await leftOn(database)).toEqual([]);
    expect(session.getState()).toEqual({ status: 'signedOut', notice: 'signIn.emptied' });
    row.ordered = false;
    api.signIn.mockImplementation(() => ok(tokenPair(5)));
    expect(await session.signIn(EMAIL, PHRASE)).toEqual({ ok: true });
    await session.choosePin(PIN);
    const engine = createSyncEngine(database, fakeOffice().transport(), { owner: EMAIL });
    await engine.enqueue({
      recordId: officeId(),
      collection: 'project_milestones',
      name: 'projects.milestone.complete',
      input: {},
    });

    row.ended = false;
    api.check.mockImplementation(check);
    const next = run(api, database);
    await next.session.start();
    expect(next.session.getState()).toEqual({ status: 'locked', hasPin: true });
    expect(await next.session.checkWithOffice()).toEqual({ kind: 'done' });
    expect(row.emptied).toHaveLength(1);
    expect(marker()).toBeNull();
    expect(await engine.waitingCommands()).toHaveLength(1);
    expect(next.session.getState()).toEqual({ status: 'locked', hasPin: true });
  });
});

describe('a phone lost again before the office heard that it is empty', () => {
  it('says so of the second time too, however late the first answer comes', async () => {
    const { row, api, check } = office();
    const { database, session } = await fullPhone(api);
    const late = held();
    const saidFirst = held();
    api.check.mockImplementation(async (from: string, phone: string, emptied?: Unsent) => {
      const answer = await check(from, phone, emptied);
      if (emptied !== undefined && row.emptied.length === 1) {
        saidFirst.go();
        await late.until;
      }
      return answer;
    });
    const asking = session.checkWithOffice();
    await saidFirst.until;
    api.signIn.mockImplementation(() => ok(tokenPair(5)));
    expect(await session.signIn(EMAIL, PHRASE)).toEqual({ ok: true });
    const second = values.get('shakti.device_id');
    // Lost once more, and refused as it signs in.
    values.delete('shakti.refresh_token');
    api.signIn.mockImplementationOnce(() => no('phone_to_empty'));
    values.set(
      'shakti.owed_sign_out',
      JSON.stringify({ refreshToken: tokenPair(5).refreshToken, until: 1, told: true }),
    );
    expect(await session.signIn(EMAIL, PHRASE)).toEqual({ ok: true });
    late.go();
    await asking;
    expect(await session.checkWithOffice()).toEqual({ kind: 'done' });
    expect(row.emptied.map(({ phone }) => phone).at(-1)).toBe(second);
    expect(row.emptied).toHaveLength(2);
    expect(await database.get(SYNC_TABLES.outbox).query().fetchCount()).toBe(0);
    expect(marker()).toBeNull();
  });
});

describe('work under way as the phone empties itself', () => {
  const PHOTO = {
    purpose: 'qc_photo',
    entityId: ENTITY,
    uri: `${CACHE}/ImageManipulator/taken.jpg`,
    name: 'taken.jpg',
    contentType: 'image/jpeg',
    size: 90_000,
    sha256: 'f'.repeat(64),
    takenAt: '2026-11-28T04:30:00.000Z',
  } as const;

  /** A phone open and at work, with one job, on an office that then orders it emptied. */
  async function working() {
    const { row, api } = office({ ordered: false });
    const jobs = fakeOffice();
    const siteId = officeId();
    const projectId = officeId();
    const stepId = officeId();
    jobs.put('customer_sites', siteId, siteRecord(officeId()));
    jobs.put('projects', projectId, projectRecord(siteId));
    jobs.put('project_milestones', stepId, milestoneRecord(projectId, 1));
    n += 1;
    const database = memoryDatabase(`empty-${String(n)}`);
    const { session } = run(api, database);
    await session.signIn(EMAIL, PHRASE);
    await session.choosePin(PIN);
    const engine = createSyncEngine(database, jobs.transport(), {
      owner: EMAIL,
      now: jobs.now,
      files: devicePhotoFiles,
    });
    const change = {
      recordId: stepId,
      collection: 'project_milestones' as const,
      name: 'projects.milestone.complete',
      input: { entityId: ENTITY, projectId, milestoneKey: 'step_1' },
    };
    const empty = async () => {
      row.ordered = true;
      expect(await session.checkWithOffice()).toEqual({ kind: 'done' });
      expect(row.emptied).toHaveLength(1);
    };
    files.set(PHOTO.uri, { size: PHOTO.size, sha256: PHOTO.sha256 });
    return { row, jobs, database, session, engine, change, projectId, stepId, empty };
  }
  const nothing = async (database: Database) => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await leftOn(database)).toEqual([]);
  };

  it('takes no change, photo, signature or typed form made afterwards', async () => {
    const { database, engine, change, projectId, stepId, empty } = await working();
    changeDraft(engine, { kind: 'step', projectId }, () => ({ note: 'Asked for a second panel' }));
    expect(await draftsWritten(engine)).toBe(true);
    await empty();
    await nothing(database);
    await expect(engine.enqueue(change)).rejects.toThrow(StoreEmptiedError);
    files.set(PHOTO.uri, { size: PHOTO.size, sha256: PHOTO.sha256 });
    await expect(engine.addPhoto(PHOTO)).rejects.toThrow(StoreEmptiedError);
    await expect(
      recordSignature(engine, devicePhotoFiles, {
        entityId: ENTITY,
        projectId,
        signatureId: officeId(),
        handoverStepId: stepId,
        strokes: [
          [
            { x: 1, y: 1 },
            { x: 9, y: 9 },
          ],
        ],
        pad: { width: 10, height: 10 },
        signerName: 'Mohan Lal',
        position: undefined,
        at: PHOTO.takenAt,
      }),
    ).rejects.toThrow(StoreEmptiedError);
    changeDraft(engine, { kind: 'step', projectId }, () => ({ note: 'And a third' }));
    expect(await engine.syncOnce()).toEqual({ kind: 'refused', reason: 'sign_in_gone' });
    await nothing(database);
  });

  it('counts every change it took: one saved as they are counted is refused, not lost unsaid', async () => {
    const { row, database, engine, change, empty } = await working();
    await engine.enqueue(change);
    const { until, go } = held();
    const counting = held();
    const store = countingOf(database);
    const count = store.count.bind(store);
    const slow = jest
      .spyOn(store, 'count')
      .mockImplementation((query: unknown, answer: Counted) => {
        count(query, (rows) => {
          counting.go();
          void until.then(() => {
            answer(rows);
          });
        });
      });
    const emptying = empty();
    await counting.until;
    const saved = engine.enqueue(change).then(
      () => 1,
      (error: unknown) => {
        expect(error).toBeInstanceOf(StoreEmptiedError);
        return 0;
      },
    );
    await new Promise((resolve) => setTimeout(resolve, 10));
    go();
    await emptying;
    slow.mockRestore();
    expect(row.emptied).toMatchObject([{ changes: 1 + (await saved), photos: 0 }]);
    await nothing(database);
  });

  /** A claim of one spend the office refused, with its receipt. */
  async function refusedClaimOn({ database, engine }: Awaited<ReturnType<typeof working>>) {
    const claimId = officeId();
    const receipt = await engine.addPhoto({ ...PHOTO, purpose: 'expense_receipt' });
    const line: DraftLine = {
      id: officeId(),
      category: 'fuel',
      spentOn: '27-11-2026',
      amount: '640',
      description: 'Diesel',
      receiptFileId: receipt,
      projectId: null,
    };
    await engine.enqueue({
      recordId: claimId,
      collection: 'expense_claims',
      name: 'finance.expense.claim.create',
      input: { id: claimId, entityId: ENTITY, lines: [{ ...line, spentOn: '2026-11-27' }] },
      photos: [receipt],
    });
    const [command] = await database.get(SYNC_TABLES.outbox).query().fetch();
    await database.write(async () => {
      await command?.update((r) => {
        r._setRaw('status', 'rejected');
        r._setRaw('reason', 'expense_project_missing');
      });
    });
    return claimId;
  }

  it('counts a refused claim opened again, and a check-in whose place is not found yet', async () => {
    const phone = await working();
    const { row, database, engine, empty } = phone;
    const claimId = await refusedClaimOn(phone);
    expect(await openRefusedClaim(engine, claimId)).toBe(true);
    expect(await database.get(SYNC_TABLES.outbox).query().fetchCount()).toBe(0);
    files.set(PHOTO.uri, { size: PHOTO.size, sha256: PHOTO.sha256 });
    const place = held();
    const checkedIn = recordCheckIn(engine, {
      type: 'office_in',
      entityId: ENTITY,
      at: PHOTO.takenAt,
      photo: PHOTO,
      position: place.until.then(() => undefined),
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    await empty();
    expect(row.emptied).toMatchObject([{ changes: 2, photos: 2 }]);
    // The place comes after: nothing is written of it any more.
    place.go();
    await checkedIn;
    await nothing(database);
  });

  it.each([
    ['opened again', openRefusedClaim],
    ['given up', giveUpRefused],
  ])(
    'counts a refused claim being %s as it empties itself, and leaves none of it',
    async (_, act) => {
      const phone = await working();
      const { row, database, engine, empty } = phone;
      const claimId = await refusedClaimOn(phone);
      const { until, go } = held();
      const counting = held();
      const store = countingOf(database);
      const count = store.count.bind(store);
      const slow = jest
        .spyOn(store, 'count')
        .mockImplementation((query: unknown, answer: Counted) => {
          count(query, (rows) => {
            counting.go();
            void until.then(() => {
              answer(rows);
            });
          });
        });
      const emptying = empty();
      await counting.until;
      const refused = expect(act(engine, claimId)).rejects.toThrow(StoreEmptiedError);
      await new Promise((resolve) => setTimeout(resolve, 10));
      go();
      await refused;
      await emptying;
      slow.mockRestore();
      expect(row.emptied).toMatchObject([{ changes: 1, photos: 1 }]);
      await nothing(database);
    },
  );

  it('keeps no photo whose file was being copied, nor its file', async () => {
    const { database, engine, empty } = await working();
    const { until, go } = held();
    const copy = jest.spyOn(FileSystem.File.prototype, 'copy').mockImplementation(async function (
      this: { uri: string },
      to: { uri: string },
    ) {
      await until;
      files.set(to.uri, { size: PHOTO.size, sha256: PHOTO.sha256 });
    });
    const photo = engine.addPhoto(PHOTO);
    const refused = expect(photo).rejects.toThrow(StoreEmptiedError);
    const emptying = empty();
    await new Promise((resolve) => setTimeout(resolve, 10));
    go();
    await refused;
    await emptying;
    copy.mockRestore();
    await nothing(database);
  });

  it('writes nothing of a form whose change was on its way to the phone’s store', async () => {
    const { database, engine, projectId, empty } = await working();
    const typing = setInterval(() => {
      changeDraft(engine, { kind: 'step', projectId }, (now) => ({
        note: `${String((now as { note?: string } | undefined)?.note)}.`,
      }));
    }, 0);
    await new Promise((resolve) => setTimeout(resolve, 10));
    await empty().finally(() => {
      clearInterval(typing);
    });
    await nothing(database);
  });

  it('writes nothing of a pull, a push or an upload answered afterwards', async () => {
    for (const call of ['pull', 'push', 'presign', 'send', 'complete'] as const) {
      newPhone();
      const { jobs, database, engine, change, empty } = await working();
      const { until, go } = held();
      const transport = jobs.transport();
      const reached = held();
      /** The office's `call` answers, and the phone hears it only after `go()`. */
      const slow = <T extends object>(office: T): T => {
        const work = Reflect.get(office, call) as (...args: unknown[]) => Promise<unknown>;
        const late = async (...args: unknown[]) => {
          const answer = await work(...args);
          reached.go();
          await until;
          return answer;
        };
        return { ...office, [call]: late };
      };
      await engine.syncOnce();
      await engine.enqueue(change);
      await engine.addPhoto(PHOTO);
      const options = { owner: EMAIL, now: jobs.now, files: devicePhotoFiles };
      const at =
        call === 'pull' || call === 'push'
          ? createSyncEngine(database, slow(transport), options).syncOnce()
          : createUploader(database, slow(transport.photos), options).runOnce(true);
      const ended = at.catch(() => undefined);
      await reached.until;
      await empty();
      go();
      await ended;
      await nothing(database);
    }
  });

  it('drops what the session was still to keep: a new token, a PIN, a name', async () => {
    const { database, session, empty } = await working();
    const { until, go } = held();
    secure.setItemAsync.mockImplementation(async (key: string, value: string) => {
      if (key === 'shakti.pin') await until;
      return native.setItemAsync(key, value);
    });
    const choosing = session.choosePin('1357');
    const emptying = empty();
    await new Promise((resolve) => setTimeout(resolve, 10));
    go();
    await Promise.all([choosing, emptying]);
    phoneAsItIs();
    await nothing(database);
    expect(session.getState()).toMatchObject({ status: 'signedOut' });
  });
});

describe('the places the app keeps anything in', () => {
  /** Each package that stores something on the phone, and the files that may use it. */
  const STORES: Record<string, readonly string[]> = {
    'expo-secure-store': ['auth/token-store.ts'],
    'expo-file-system': ['auth/api.ts', 'jobs/photo-files.ts', 'uploads/compress.ts'],
    'expo-sqlite': ['look-store.ts'],
    'watermelondb/adapters': ['sync/database.ts', 'sync/native-database.ts'],
    'async-storage': [],
  };
  // Jest runs in the app's folder (`pnpm --filter @shakti/field test`).
  const root = `${(process as unknown as { cwd(): string }).cwd()}/src`;
  const sources = readdirSync(root, { recursive: true })
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$|^test\//.test(file));

  it.each(Object.entries(STORES))('%s is used only where an emptying reaches', (store, known) => {
    const using = sources.filter((file) =>
      new RegExp(`from '[^']*${store}`).test(readFileSync(`${root}/${file}`, 'utf8')),
    );
    expect(using.sort()).toEqual(known);
  });

  it('is written by the sync through its guarded write alone, which ends as the phone is emptied', () => {
    const engine = readFileSync(`${root}/sync/engine.ts`, 'utf8');
    const [, made] = engine.split('export function createSyncEngine(');
    expect(made).toContain('writesUntilEmptied(database)');
    expect(made).not.toContain('database.write(');
  });
});
