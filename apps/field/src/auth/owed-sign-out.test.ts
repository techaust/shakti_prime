import { TOKEN_LIFETIMES } from '@shakti/contracts';
import * as SecureStore from 'expo-secure-store';
import { fakeApi, no, ok, tokenPair } from '../test/fake-api';
import type { Api } from './api';
import { createSession, PIN_TRIES, type Session, type SessionOptions } from './session';
import { tokenStore } from './token-store';

// A sign-out the office has not heard of: made with no signal, with the answer lost, or as the app
// was closed. The ended sign-in's refresh token waits in the secure store alone until the office
// has answered it or it ends by itself, and it goes before the next person's sign-in.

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

const session = (api: ReturnType<typeof fakeApi>, options?: SessionOptions) =>
  createSession(api as unknown as Api, undefined, options);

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
    expect([...values.values()].join(' ')).not.toContain(TOKEN);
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
        expect([...values.values()].join(' ')).not.toContain(TOKEN);
        if (!app.closed) break;
        closedDuringSignOut += 1;
      }
    }
    // The steps were really there to be closed at: the owed token, and each value removed.
    expect(closedDuringSignOut).toBeGreaterThan(20);
    expect(steps).toBeGreaterThan(closedDuringSignOut);
  });

  it('forgets the token on an answer that the sign-in has ended, and tries again on any other', async () => {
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

  it('is sent until the token ends by itself, counted from when the token was asked for', async () => {
    const clock = { at: START };
    const api = fakeApi({ revoke: jest.fn(() => no('offline')) });
    const s = await open(api, { now: () => clock.at });
    clock.at += 20 * 24 * 60 * 60 * 1000;
    await s.signOut();
    clock.at = START + LIFETIME - 1;
    const sent = api.revoke.mock.calls.length;
    expect(await s.sendOwedSignOut()).toEqual({ kind: 'offline' });
    expect(api.revoke).toHaveBeenCalledTimes(sent + 1);
    clock.at = START + LIFETIME;
    expect(await s.sendOwedSignOut()).toEqual({ kind: 'done' });
    expect(api.revoke).toHaveBeenCalledTimes(sent + 1);
    expect([...values.values()].join(' ')).not.toContain(TOKEN);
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
