import { TOKEN_LIFETIMES } from '@shakti/contracts';
import * as SecureStore from 'expo-secure-store';
import { fakeApi, no, ok, tokenPair } from '../test/fake-api';
import type { Api } from './api';
import { createSession, PIN_TRIES, type Session, type SessionOptions } from './session';
import { createTokenStore } from './token-store';

// A sign-out the office has not heard of: made with no signal, with the answer lost, or as the app
// was closed. The ended sign-in's refresh token waits in the secure store alone until the office
// has answered it, and it goes before the next person's sign-in.

const native = SecureStore as unknown as {
  __values: Map<string, string>;
  setItemAsync: jest.Mock;
  deleteItemAsync: jest.Mock;
};
const values = native.__values;
const EMAIL = 'rakesh.meena@shaktisupreme.in';
const PASSWORD = 'monsoon pump 2026 river';
const PIN = '2468';
const TOKEN = tokenPair(1).refreshToken;
const LIFETIME = TOKEN_LIFETIMES.mobileRefresh * 1000;
const START = Date.parse('2026-11-27T10:00:00.000Z');

/** The token store of the app's latest start: a closed app's writes are none of the next one's. */
let tokenStore = createTokenStore();

function session(api: ReturnType<typeof fakeApi>, options?: SessionOptions): Session {
  tokenStore = createTokenStore();
  return createSession(api as unknown as Api, tokenStore, options);
}

/** The office's side of a sign-out: whether the phone's row is live, and what a token gets. */
function officeRow(token = TOKEN) {
  const row = { live: true, told: 0 };
  const revoke = (sent: string) => {
    if (sent !== token) return no('refresh_reused');
    if (!row.live) return no('device_revoked');
    row.live = false;
    row.told += 1;
    return ok({ revoked: true as const, deviceId: 'this-phone' });
  };
  return { row, revoke };
}

async function open(api: ReturnType<typeof fakeApi>, options?: SessionOptions): Promise<Session> {
  const s = session(api, options);
  await s.signIn(EMAIL, PASSWORD);
  await s.choosePin(PIN);
  expect(s.getState()).toMatchObject({ status: 'ready' });
  return s;
}

/** The phone's store writing as it does, or (`closed`) an app closed before a write is done. */
function writeStore(closed: () => boolean = () => false): void {
  const write = (run: () => void) => {
    if (closed()) return new Promise<void>(() => undefined);
    run();
    return Promise.resolve();
  };
  native.setItemAsync.mockImplementation((key: string, value: string) =>
    write(() => void values.set(key, value)),
  );
  native.deleteItemAsync.mockImplementation((key: string) => write(() => void values.delete(key)));
}

/** Lets everything that can go on do so. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 50; turn += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

/**
 * Once the office has answered, the token that ended is owed to it no more. It stays, marked told,
 * and nowhere else, to ask with whether the phone is to empty itself (`empty-phone.test.ts`).
 */
async function toldOnly(token: string): Promise<void> {
  expect(await tokenStore.owedSignOut()).toBeNull();
  expect(await tokenStore.endedSignIn()).toMatchObject({ refreshToken: token, told: true });
  const holding = [...values].filter(([, value]) => value.includes(token)).map(([key]) => key);
  expect(holding).toEqual(['shakti.owed_sign_out']);
}

beforeEach(() => {
  values.clear();
  writeStore();
});

describe('a sign-out the office has not heard of', () => {
  it('signs out here at once with no signal, and reaches the office when it returns', async () => {
    const api = fakeApi({ revoke: jest.fn(() => no('offline')) });
    const s = await open(api, { now: () => START });
    await s.signOut();
    expect(s.getState()).toEqual({ status: 'signedOut' });
    // The token waits in the secure store alone, readable only on this unlocked phone; nothing
    // else of the person is left there.
    expect(await tokenStore.owedSignOut()).toEqual({
      refreshToken: TOKEN,
      until: START + LIFETIME,
    });
    expect(native.setItemAsync).toHaveBeenCalledWith('shakti.owed_sign_out', expect.any(String), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    expect(await tokenStore.refreshToken()).toBeNull();
    expect([...values.values()].join(' ')).not.toContain(EMAIL);

    expect(await s.sendOwedSignOut()).toEqual({ kind: 'offline' });
    const office = officeRow();
    api.revoke.mockImplementation(office.revoke);
    expect(await s.sendOwedSignOut()).toEqual({ kind: 'done' });
    expect(office.row).toEqual({ live: false, told: 1 });
    expect(api.revoke).toHaveBeenCalledWith(TOKEN, await tokenStore.deviceId());
    await toldOnly(TOKEN);
    // Told once: nothing is sent again.
    const sent = api.revoke.mock.calls.length;
    expect(await s.sendOwedSignOut()).toEqual({ kind: 'done' });
    expect(api.revoke).toHaveBeenCalledTimes(sent);
  });

  it('goes on after the app was closed at any step of it, with the signal there or not', async () => {
    let closedDuringSignOut = 0;
    let steps = 0;
    for (const signal of ['there', 'gone', 'answer lost'] as const) {
      for (let step = 0; ; step += 1) {
        values.clear();
        const office = officeRow();
        const api = fakeApi({
          revoke: jest.fn((sent: string) => {
            if (signal === 'gone') return no('offline');
            const answer = office.revoke(sent);
            return signal === 'there' ? answer : no('offline');
          }),
        });
        const s = await open(api);
        // The app is closed at this write of the store: it and every later one never happen.
        const app = { written: 0, closed: false };
        writeStore(() => {
          app.closed ||= app.written === step;
          app.written += 1;
          return app.closed;
        });
        void s.signOut();
        await settle();
        writeStore();
        steps += 1;

        // Opened again with a signal.
        const next = session(fakeApi({ revoke: jest.fn(office.revoke) }));
        await next.start();
        if (step === 0) {
          // Closed before anything was written: the person is signed in, as they were.
          expect(next.getState()).toEqual({ status: 'locked', hasPin: true });
          expect(await tokenStore.owedSignOut()).toBeNull();
          expect(office.row.live).toBe(true);
          continue;
        }
        expect(next.getState()).toEqual({ status: 'signedOut' });
        expect(await tokenStore.refreshToken()).toBeNull();
        expect(await next.sendOwedSignOut()).toEqual({ kind: 'done' });
        expect(office.row).toEqual({ live: false, told: 1 });
        await toldOnly(TOKEN);
        if (!app.closed) break;
        closedDuringSignOut += 1;
      }
    }
    // The steps were really there to be closed at: the owed token, and each value removed.
    expect(closedDuringSignOut).toBeGreaterThan(20);
    expect(steps).toBeGreaterThan(closedDuringSignOut);
  });

  it('owes nothing after an answer that the sign-in has ended, and tries again on any other', async () => {
    for (const reason of ['device_revoked', 'refresh_reused', 'refresh_expired']) {
      const s = await open(fakeApi({ revoke: jest.fn(() => no(reason)) }));
      await s.signOut();
      expect(await tokenStore.owedSignOut()).toBeNull();
    }
    for (const reason of ['rate_limited', 'internal', 'unexpected', 'app_update_required']) {
      const api = fakeApi({
        revoke: jest.fn(() =>
          Promise.resolve({ ok: false as const, reason, retryAfterMs: 90_000 }),
        ),
      });
      const s = await open(api);
      await s.signOut();
      expect(await s.sendOwedSignOut()).toEqual({ kind: 'refused', reason, retryAfterMs: 90_000 });
      expect(await tokenStore.owedSignOut()).toMatchObject({ refreshToken: TOKEN });
      // Nor does the update gate come up over the sign-in screen.
      expect(s.getState()).toEqual({ status: 'signedOut' });
    }
  });

  it('is sent until the office answers, and for the token’s own life while it cannot', async () => {
    const clock = { at: START };
    const api = fakeApi({ revoke: jest.fn(() => no('offline')) });
    const s = await open(api, { now: () => clock.at });
    clock.at += 20 * 24 * 60 * 60 * 1000;
    await s.signOut();
    // Its life is counted from when the token was asked for.
    expect((await tokenStore.owedSignOut())?.until).toBe(START + LIFETIME);
    api.revoke.mockImplementation(() => no('internal'));
    clock.at = START + LIFETIME - 1;
    expect(await s.sendOwedSignOut()).toEqual({ kind: 'refused', reason: 'internal' });
    clock.at = START + LIFETIME;
    expect(await s.sendOwedSignOut()).toEqual({ kind: 'done' });
    await toldOnly(TOKEN);
  });

  it('is sent once the clock has been put right by years, however long ago it says it ended', async () => {
    const clock = { at: START };
    const api = fakeApi({ revoke: jest.fn(() => no('offline')) });
    const s = await open(api, { now: () => clock.at });
    await s.signOut();
    clock.at = START + 40 * LIFETIME;
    // No signal yet: the office has not heard, so it is still owed.
    expect(await s.sendOwedSignOut()).toEqual({ kind: 'offline' });
    const office = officeRow();
    api.revoke.mockImplementation(office.revoke);
    expect(await s.sendOwedSignOut()).toEqual({ kind: 'done' });
    expect(office.row).toEqual({ live: false, told: 1 });
    expect(await tokenStore.owedSignOut()).toBeNull();
  });

  it('goes on when the phone cannot write it down, and tells the office while the app is open', async () => {
    const api = fakeApi({ revoke: jest.fn(() => no('offline')) });
    const s = await open(api);
    native.setItemAsync.mockImplementation(() =>
      Promise.reject(new Error('database or disk is full')),
    );
    await s.signOut();
    expect(s.getState()).toEqual({ status: 'signedOut' });
    expect(await tokenStore.refreshToken()).toBeNull();
    const office = officeRow();
    api.revoke.mockImplementation(office.revoke);
    expect(await s.sendOwedSignOut()).toEqual({ kind: 'done' });
    expect(office.row).toEqual({ live: false, told: 1 });
    const sent = api.revoke.mock.calls.length;
    expect(await s.sendOwedSignOut()).toEqual({ kind: 'done' });
    expect(api.revoke).toHaveBeenCalledTimes(sent);
  });

  it('leaves nothing of the person on a phone closed at any step, whoever ended the sign-in', async () => {
    const ways: Record<string, (s: Session) => Promise<unknown>> = {
      own: (s) => s.signOut(),
      office: (s) => s.refused('device_revoked'),
      wrongPins: (s) => s.unlockWithPin('1111'),
    };
    // The installation's, the app's, and what the sign-out still has to do.
    const STAYS = /device_id|_version|owed_sign_out|alert_token_of/;
    for (const [way, end] of Object.entries(ways)) {
      let closedAt = 0;
      for (let step = 0; ; step += 1) {
        values.clear();
        const s = await open(fakeApi({ revoke: jest.fn(() => no('offline')) }));
        await tokenStore.savePinTries(PIN_TRIES - 1);
        const app = { written: 0, closed: false };
        writeStore(() => {
          app.closed ||= app.written === step;
          app.written += 1;
          return app.closed;
        });
        void end(s);
        await settle();
        writeStore();
        const next = session(fakeApi({ revoke: jest.fn(() => no('offline')) }));
        await next.start();
        if (next.getState().status === 'signedOut') {
          const left = [...values.keys()].filter((key) => !STAYS.test(key));
          expect([way, step, left]).toEqual([way, step, []]);
          closedAt += 1;
        }
        if (!app.closed) break;
      }
      expect(closedAt).toBeGreaterThan(5);
    }
  });

  it('goes on at the next start with the token the phone holds, when that is a newer one', async () => {
    // A refresh was answered as the phone signed out, and the app closed before the newer token
    // took the older one's place in what is owed.
    await open(fakeApi());
    await tokenStore.saveOwedSignOut({ refreshToken: TOKEN, until: START + LIFETIME });
    await tokenStore.saveRefreshToken(tokenPair(2).refreshToken, START + 2 * LIFETIME);
    const office = officeRow(tokenPair(2).refreshToken);
    const next = session(fakeApi({ revoke: jest.fn(office.revoke) }));
    await next.start();
    expect(next.getState()).toEqual({ status: 'signedOut' });
    expect(await tokenStore.refreshToken()).toBeNull();
    expect(await tokenStore.owedSignOut()).toEqual({
      refreshToken: tokenPair(2).refreshToken,
      until: START + 2 * LIFETIME,
    });
    expect(await next.sendOwedSignOut()).toEqual({ kind: 'done' });
    expect(office.row).toEqual({ live: false, told: 1 });
  });

  /**
   * A phone whose refresh was answered with a newer token as it signed out: `crossing` runs as the
   * new token is being kept, with the token store as the session has it.
   */
  async function crossed(
    crossing: (s: Session, keep: () => Promise<void>, store: typeof tokenStore) => Promise<void>,
  ) {
    const clock = { at: START };
    const store = { ...tokenStore };
    const api = fakeApi({ revoke: jest.fn(() => no('offline')) });
    const s = createSession(api as unknown as Api, store, { now: () => clock.at });
    await s.signIn(EMAIL, PASSWORD);
    await s.choosePin(PIN);
    clock.at += 20 * 60 * 1000;
    store.saveRefreshToken = (...kept) =>
      crossing(s, () => tokenStore.saveRefreshToken(...kept), store);
    expect(await s.withBearer((token) => ok(token))).toEqual({ ok: false, reason: 'sign_in_gone' });
    await settle();
    expect(s.getState()).toEqual({ status: 'signedOut' });
    expect(await tokenStore.refreshToken()).toBeNull();
    expect(await tokenStore.owedSignOut()).toMatchObject({
      refreshToken: tokenPair(2).refreshToken,
    });
  }

  it('leaves no newer token kept once the phone was already emptied', async () => {
    await crossed(async (s, keep) => {
      await s.signOut();
      await keep();
    });
  });

  it('is written down before a newer token that crossed it is taken away', async () => {
    await crossed(async (s, keep, store) => {
      await keep();
      // The sign-out begins, and the phone is slow to read it the token it holds.
      store.refreshToken = async () => {
        store.refreshToken = tokenStore.refreshToken;
        await settle();
        return tokenStore.refreshToken();
      };
      void s.signOut();
    });
  });

  it('sends a newer token written down while the office answered the older one', async () => {
    const api = fakeApi({ revoke: jest.fn(() => no('offline')) });
    const s = await open(api);
    await s.signOut();
    const newer = tokenPair(2).refreshToken;
    const office = officeRow(newer);
    api.revoke.mockImplementation(async (sent: string) => {
      if (sent === TOKEN) await tokenStore.saveOwedSignOut({ refreshToken: newer, until: START });
      return office.revoke(sent);
    });
    expect(await s.sendOwedSignOut()).toEqual({ kind: 'done' });
    expect(office.row).toEqual({ live: false, told: 1 });
    expect(await tokenStore.owedSignOut()).toBeNull();
  });

  it('ends the access token too: no call goes out under it', async () => {
    const s = await open(fakeApi());
    const calls: string[] = [];
    const send = (token: string) => {
      calls.push(token);
      return ok(token);
    };
    expect(await s.withBearer(send)).toMatchObject({ ok: true });
    await s.signOut();
    expect(await s.withBearer(send)).toMatchObject({ ok: false });
    expect(await s.accessToken()).toBeUndefined();
    expect(calls).toHaveLength(1);
  });

  it('never gives a call made before a sign-in the next person’s token', async () => {
    const store = { ...tokenStore };
    const api = fakeApi();
    const s = createSession(api as unknown as Api, store);
    await s.signIn(EMAIL, PASSWORD);
    await s.choosePin(PIN);
    await s.signOut();
    // The phone's store is slow to answer a call the earlier person's work still makes.
    let read: () => void = () => undefined;
    store.refreshToken = async () => {
      store.refreshToken = tokenStore.refreshToken;
      await new Promise<void>((resolve) => {
        read = resolve;
      });
      return tokenStore.refreshToken();
    };
    const calls: string[] = [];
    const send = (token: string) => {
      calls.push(token);
      return ok(token);
    };
    const late = s.withBearer(send);
    await settle();
    await s.signIn('sunita.rao@shaktisupreme.in', PASSWORD);
    read();
    expect(await late).toEqual({ ok: false, reason: 'sign_in_gone' });
    expect(calls).toEqual([]);
    expect(api.refresh).not.toHaveBeenCalled();
  });

  it('signs out a phone signed in before the token’s end was kept', async () => {
    const api = fakeApi({ revoke: jest.fn(() => no('offline')) });
    const s = await open(api, { now: () => START });
    values.delete('shakti.refresh_token_ends');
    await s.signOut();
    expect(await tokenStore.owedSignOut()).toEqual({
      refreshToken: TOKEN,
      until: START + LIFETIME,
    });
  });

  it('sends the newer token of a refresh answered after the sign-out', async () => {
    const api = fakeApi({ revoke: jest.fn(() => no('offline')) });
    let answer: (value: unknown) => void = () => undefined;
    const clock = { at: START };
    const s = await open(api, { now: () => clock.at });
    clock.at += 20 * 60 * 1000;
    api.refresh.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    const call = s.withBearer((token) => ok(token));
    await settle();
    await s.signOut();
    // The office had already changed the token; its answer comes only now.
    answer({ ok: true, data: tokenPair(2) });
    expect(await call).toEqual({ ok: false, reason: 'sign_in_gone' });
    expect(await tokenStore.refreshToken()).toBeNull();
    const office = officeRow(tokenPair(2).refreshToken);
    api.revoke.mockImplementation(office.revoke);
    expect(await s.sendOwedSignOut()).toEqual({ kind: 'done' });
    expect(office.row).toEqual({ live: false, told: 1 });
  });

  it('lets no call use the token while the store is being emptied', async () => {
    const clock = { at: START };
    const api = fakeApi();
    const s = await open(api, { now: () => clock.at });
    clock.at += 20 * 60 * 1000;
    const leaving = s.signOut();
    // The sync loop asks for a token in the same moment.
    expect(await s.withBearer((token) => ok(token))).toEqual({ ok: false, reason: 'sign_in_gone' });
    await leaving;
    expect(api.refresh).not.toHaveBeenCalled();
    expect(await tokenStore.refreshToken()).toBeNull();
  });

  it('is not undone by a fingerprint read as the last wrong PIN signs the phone out', async () => {
    const s = await open(fakeApi({ revoke: jest.fn(() => no('offline')) }));
    for (let tries = 1; tries < PIN_TRIES; tries += 1) await s.unlockWithPin('1111');
    const states: string[] = [];
    s.subscribe(() => states.push(s.getState().status));
    let read: (yes: boolean) => void = () => undefined;
    const confirm = () =>
      new Promise<boolean>((resolve) => {
        read = resolve;
      });
    const opening = s.unlockWithBiometric({ available: () => Promise.resolve(true), confirm }, '');
    const clear = tokenStore.clear.bind(tokenStore);
    const clearing = jest.spyOn(tokenStore, 'clear').mockImplementation(async () => {
      read(true);
      await settle();
      await clear();
    });
    await s.unlockWithPin('1111');
    await opening;
    clearing.mockRestore();
    expect(states).toEqual(['signedOut']);
  });

  it('goes before the next person’s sign-in, which forgets it once the office has taken them', async () => {
    const order: string[] = [];
    const api = fakeApi({ revoke: jest.fn(() => no('offline')) });
    const s = await open(api);
    await s.signOut();
    api.revoke.mockImplementation(() => {
      order.push('sign-out');
      return no('internal');
    });
    api.signIn.mockImplementation(() => {
      order.push('sign-in');
      return no('invalid_credentials');
    });
    // Not taken: the sign-out is still owed.
    expect(await s.signIn('sunita.rao@shaktisupreme.in', PASSWORD)).toMatchObject({ ok: false });
    expect(await tokenStore.owedSignOut()).toMatchObject({ refreshToken: TOKEN });
    api.signIn.mockImplementation(() => {
      order.push('sign-in');
      return ok(tokenPair(5));
    });
    expect(await s.signIn('sunita.rao@shaktisupreme.in', PASSWORD)).toEqual({ ok: true });
    expect(order).toEqual(['sign-out', 'sign-in', 'sign-out', 'sign-in']);
    expect(await tokenStore.owedSignOut()).toBeNull();
    expect(await tokenStore.refreshToken()).toBe(tokenPair(5).refreshToken);
    // The colleague's own sign-out is theirs alone.
    const sent = api.revoke.mock.calls.length;
    await s.signOut();
    expect(api.revoke.mock.calls.slice(sent).map(([token]) => token)).toEqual([
      tokenPair(5).refreshToken,
    ]);
  });

  it('never keeps the next person waiting for an office that does not answer it', async () => {
    const waits: number[] = [];
    const api = fakeApi({ revoke: jest.fn(() => new Promise(() => undefined)) });
    const s = await open(api, {
      pause: (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
    });
    void s.signOut();
    await settle();
    expect(await s.signIn('sunita.rao@shaktisupreme.in', PASSWORD)).toEqual({ ok: true });
    expect(waits).toEqual([10_000]);
  });

  it('is owed after too many wrong PINs too, and not when the office ended the sign-in itself', async () => {
    const offline = () => fakeApi({ revoke: jest.fn(() => no('offline')) });
    const locked = await open(offline());
    for (let tries = 0; tries < PIN_TRIES; tries += 1) await locked.unlockWithPin('1111');
    expect(locked.getState()).toEqual({ status: 'signedOut', notice: 'unlock.tooManyTries' });
    expect(await tokenStore.owedSignOut()).toMatchObject({ refreshToken: TOKEN });

    values.clear();
    const ended = await open(offline());
    await ended.refused('device_revoked');
    expect(ended.getState()).toEqual({ status: 'signedOut', notice: 'errors.device_revoked' });
    expect(await tokenStore.owedSignOut()).toBeNull();

    values.clear();
    const refused = await open(offline());
    await refused.refused('account_suspended');
    expect(await tokenStore.owedSignOut()).toMatchObject({ refreshToken: TOKEN });
  });
});
