import * as SecureStore from 'expo-secure-store';
import { fakeApi, me, no, ok, tokenPair } from '../test/fake-api';
import type { Api } from './api';
import {
  createSession,
  endsSession,
  LOCK_AFTER_BACKGROUND_MS,
  nextPatch,
  PIN_TRIES,
  REFRESH_BEFORE_EXPIRY_MS,
  type SessionOptions,
} from './session';
import { tokenStore } from './token-store';

const values = (SecureStore as unknown as { __values: Map<string, string> }).__values;
const session = (api: ReturnType<typeof fakeApi>, options?: SessionOptions) =>
  createSession(api as unknown as Api, undefined, options);

/** A phone's clock the test moves by hand. */
function phoneClock() {
  let at = Date.parse('2026-11-27T10:00:00.000Z');
  return {
    now: () => at,
    pass: (ms: number) => {
      at += ms;
    },
  };
}

/** An answer the test gives when it chooses. */
function later<T>() {
  let give: (answer: T) => void = () => undefined;
  const answer = new Promise<T>((resolve) => {
    give = resolve;
  });
  return { answer, give };
}

/** Waits until a call was sent. */
async function untilSent(call: jest.Mock): Promise<void> {
  for (let turn = 0; turn < 100 && call.mock.calls.length === 0; turn += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  expect(call).toHaveBeenCalled();
}

const ACCESS_MS = 15 * 60 * 1000;

beforeEach(() => {
  values.clear();
});

describe('the session', () => {
  it('starts signed out, signs in to choose a PIN, and keeps only the refresh token', async () => {
    const api = fakeApi();
    const s = session(api);
    await s.start();
    expect(s.getState()).toEqual({ status: 'signedOut' });
    expect(await s.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river')).toEqual({
      ok: true,
    });
    expect(s.getState()).toEqual({ status: 'locked', hasPin: false });
    expect(await tokenStore.refreshToken()).toBe(tokenPair(1).refreshToken);
    expect([...values.values()].join(' ')).not.toContain(tokenPair(1).accessToken);
    const sent = api.signIn.mock.calls[0]?.[0] as {
      device: { deviceId: string; appVersion: string };
    };
    expect(sent.device).toMatchObject({ platform: 'android', appVersion: '1.0.0' });
    expect(Object.keys(sent.device)).not.toContain('model');
    await s.choosePin('2468');
    expect(s.getState()).toEqual({
      status: 'ready',
      userId: tokenPair(1).userId,
      person: { name: 'Rakesh Meena', email: 'rakesh.meena@shaktisupreme.in' },
      offline: false,
    });
  });

  it('knows whose work it is with no signal since the sign-in, and never opens without', async () => {
    const s = session(fakeApi({ me: jest.fn(() => no('offline')) }));
    await s.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    await s.choosePin('2468');
    expect(s.getState()).toEqual({
      status: 'ready',
      userId: tokenPair(1).userId,
      person: null,
      offline: true,
    });
    // The id is on the phone before the token: an app closed in between is not signed in.
    const native = SecureStore as unknown as { setItemAsync: jest.Mock };
    const written = native.setItemAsync.mock.calls.map(([key]) => key as string);
    expect(written.lastIndexOf('shakti.user_id')).toBeLessThan(
      written.lastIndexOf('shakti.refresh_token'),
    );
    // A store that lost it: signed out, and the office told, rather than work kept for nobody.
    values.delete('shakti.user_id');
    const lost = session(fakeApi({ refresh: jest.fn(() => no('offline')) }));
    await lost.start();
    await lost.unlockWithPin('2468');
    expect(lost.getState()).toEqual({ status: 'signedOut', notice: 'errors.unauthorized' });
    expect(await tokenStore.refreshToken()).toBeNull();
    expect(await tokenStore.owedSignOut()).toMatchObject({
      refreshToken: tokenPair(1).refreshToken,
    });
  });

  it('asks for the authenticator code when the server does', async () => {
    const s = session(fakeApi({ signIn: jest.fn(() => no('totp_required')) }));
    expect(await s.signIn('exec@shaktisupreme.in', 'monsoon pump 2026 river')).toEqual({
      ok: false,
      error: 'errors.totp_required',
      needsCode: true,
    });
  });

  it('opens with the PIN after a restart, refreshing first, and works offline when it must', async () => {
    const api = fakeApi();
    await session(api).signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    await tokenStore.savePin('2468');
    await tokenStore.savePerson({ name: 'Rakesh Meena', email: 'rakesh.meena@shaktisupreme.in' });
    const offline = fakeApi({ refresh: jest.fn(() => no('offline')) });
    const restarted = session(offline);
    await restarted.start();
    expect(restarted.getState()).toEqual({ status: 'locked', hasPin: true });
    expect(await restarted.unlockWithPin('2468')).toBeUndefined();
    expect(restarted.getState()).toMatchObject({
      status: 'ready',
      offline: true,
      person: { name: 'Rakesh Meena' },
    });
  });

  it('signs the phone out after too many wrong PINs', async () => {
    const s = session(fakeApi());
    await s.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    await tokenStore.savePin('2468');
    for (let left = PIN_TRIES - 1; left > 0; left -= 1) {
      expect(await s.unlockWithPin('1111')).toEqual({ triesLeft: left });
    }
    expect(await s.unlockWithPin('1111')).toEqual({ triesLeft: 0 });
    expect(s.getState()).toEqual({ status: 'signedOut', notice: 'unlock.tooManyTries' });
    expect(await tokenStore.refreshToken()).toBeNull();
  });

  describe('on a phone too full to keep the count of wrong PINs', () => {
    const native = SecureStore as unknown as { setItemAsync: jest.Mock };
    const keeps = (key: string, value: string) => Promise.resolve(void values.set(key, value));
    /** The phone refuses the count, or takes it again. */
    const full = (refuses: boolean) => {
      native.setItemAsync.mockImplementation((key: string, value: string) =>
        refuses && key === 'shakti.pin_tries'
          ? Promise.reject(new Error('database or disk is full'))
          : keeps(key, value),
      );
    };
    afterEach(() => {
      full(false);
    });
    async function locked() {
      const s = session(fakeApi());
      await s.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
      await tokenStore.savePin('2468');
      const again = session(fakeApi());
      await again.start();
      return again;
    }
    const out = { status: 'signedOut', notice: 'unlock.tooManyTries' };

    it('gives as many as on any other', async () => {
      const s = await locked();
      full(true);
      for (let left = PIN_TRIES - 1; left >= 0; left -= 1) {
        expect(await s.unlockWithPin('1111')).toEqual({ triesLeft: left });
      }
      expect(s.getState()).toEqual(out);
    });

    it('gives no more for closing the app: the next wrong one is the last', async () => {
      const s = await locked();
      full(true);
      expect(await s.unlockWithPin('1111')).toEqual({ triesLeft: PIN_TRIES - 1 });
      const next = session(fakeApi());
      await next.start();
      expect(next.getState()).toEqual({ status: 'locked', hasPin: true });
      expect(await next.unlockWithPin('1111')).toEqual({ triesLeft: 0 });
      expect(next.getState()).toEqual(out);
    });

    it('goes on from its own count once the phone takes one again', async () => {
      const s = await locked();
      full(true);
      await s.unlockWithPin('1111');
      await s.unlockWithPin('1111');
      full(false);
      expect(await s.unlockWithPin('1111')).toEqual({ triesLeft: PIN_TRIES - 3 });
      const next = session(fakeApi());
      await next.start();
      expect(await next.unlockWithPin('1111')).toEqual({ triesLeft: PIN_TRIES - 4 });
      // The higher count holds, whichever of the two it is.
      await tokenStore.savePinTries(1);
      expect(await next.unlockWithPin('1111')).toEqual({ triesLeft: 0 });
      expect(next.getState()).toEqual(out);
    });

    it('opens for the right PIN all the same, which starts the count again', async () => {
      const s = await locked();
      full(true);
      await s.unlockWithPin('1111');
      await s.unlockWithPin('1111');
      expect(await s.unlockWithPin('2468')).toBeUndefined();
      expect(s.getState()).toMatchObject({ status: 'ready' });
      expect(await s.unlockWithPin('1111')).toEqual({ triesLeft: PIN_TRIES - 1 });
    });
  });

  it('signs out here when the server has signed the phone out', async () => {
    const api = fakeApi({
      me: jest.fn(() => no('device_revoked')),
      refresh: jest.fn(() => no('device_revoked')),
    });
    const s = session(api);
    await s.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    await s.choosePin('2468');
    expect(s.getState()).toEqual({ status: 'signedOut', notice: 'errors.device_revoked' });
    expect(await tokenStore.refreshToken()).toBeNull();
  });

  it('holds at the update gate below the minimum version', async () => {
    const s = session(fakeApi({ me: jest.fn(() => ok(me('1.2.0'))) }));
    await s.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    await s.choosePin('2468');
    expect(s.getState()).toEqual({ status: 'updateRequired', minimum: '1.2.0' });
    const refused = session(fakeApi({ signIn: jest.fn(() => no('app_update_required')) }));
    await refused.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    // F5: the minimum `/me` named is kept on the phone, so a refusal naming none still shows it.
    expect(refused.getState()).toEqual({ status: 'updateRequired', minimum: '1.2.0' });
    values.clear();
    const fresh = session(fakeApi({ signIn: jest.fn(() => no('app_update_required')) }));
    await fresh.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    expect(fresh.getState()).toEqual({ status: 'updateRequired' });
  });

  describe('the update gate kept on the phone (F5)', () => {
    const signedIn = async (api: ReturnType<typeof fakeApi>) => {
      const s = session(api);
      await s.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
      await s.choosePin('2468');
      return s;
    };
    /** The phone restarted with no signal, opened with its PIN. */
    const offlineRestart = async () => {
      const s = session(fakeApi({ refresh: jest.fn(() => no('offline')) }));
      await s.start();
      await s.unlockWithPin('2468');
      return s;
    };

    it('takes the next patch above this app as the least an unnamed refusal means', () => {
      expect(nextPatch('1.0.0')).toBe('1.0.1');
      expect(nextPatch('2.13.9')).toBe('2.13.10');
      expect(nextPatch('1.4')).toBe('1.4.1');
    });

    it('still holds at the gate after a restart with no signal', async () => {
      await signedIn(fakeApi({ me: jest.fn(() => ok(me('1.2.0'))) }));
      expect(await tokenStore.keptMinimum()).toEqual({ version: '1.2.0', known: true });
      expect((await offlineRestart()).getState()).toEqual({
        status: 'updateRequired',
        minimum: '1.2.0',
      });
    });

    it('holds offline after a refusal that named no version, without showing one', async () => {
      const s = await signedIn(fakeApi());
      expect(await s.refused('app_update_required')).toBe(true);
      expect(s.getState()).toEqual({ status: 'updateRequired' });
      expect(await tokenStore.keptMinimum()).toEqual({ version: '1.0.1', known: false });
      expect((await offlineRestart()).getState()).toEqual({ status: 'updateRequired' });
    });

    it('never lowers a known minimum on a refusal that named none', async () => {
      const s = await signedIn(fakeApi({ me: jest.fn(() => ok(me('1.3.0'))) }));
      await s.refused('app_update_required');
      expect(await tokenStore.keptMinimum()).toEqual({ version: '1.3.0', known: true });
      expect(s.getState()).toEqual({ status: 'updateRequired', minimum: '1.3.0' });
    });

    it('lets the office lower the minimum again, and works offline once it has', async () => {
      await signedIn(fakeApi({ me: jest.fn(() => ok(me('1.2.0'))) }));
      const back = await signedIn(fakeApi());
      expect(back.getState()).toMatchObject({ status: 'ready', offline: false });
      expect(await tokenStore.keptMinimum()).toEqual({ version: '1.0.0', known: true });
      expect((await offlineRestart()).getState()).toMatchObject({ status: 'ready', offline: true });
    });

    it('says a newer version is on the Play Store without holding the person', async () => {
      const newer = { ...me('1.0.0'), latestAppVersion: '1.1.0' };
      const s = await signedIn(fakeApi({ me: jest.fn(() => ok(newer)) }));
      expect(s.getState()).toMatchObject({ status: 'ready', newerVersion: '1.1.0' });
      expect((await offlineRestart()).getState()).toMatchObject({
        status: 'ready',
        offline: true,
        newerVersion: '1.1.0',
      });
      const same = await signedIn(fakeApi());
      expect(same.getState()).not.toHaveProperty('newerVersion');
    });

    it('keeps the minimum across a sign-out, and forgets the person’s id and alert token', async () => {
      const s = await signedIn(fakeApi({ me: jest.fn(() => ok(me('1.2.0'))) }));
      expect(await tokenStore.userId()).toBe(tokenPair(1).userId);
      await tokenStore.saveSentAlertToken('fcm-token-of-this-phone');
      await s.signOut();
      expect(await tokenStore.userId()).toBeNull();
      expect(await tokenStore.sentAlertToken()).toBeNull();
      expect(await tokenStore.keptMinimum()).toEqual({ version: '1.2.0', known: true });
    });
  });

  it('sends one refresh however many calls ask for a token at once', async () => {
    const api = fakeApi();
    await session(fakeApi()).signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    const restarted = session(api);
    await restarted.start();
    const tokens = await Promise.all([
      restarted.accessToken(),
      restarted.accessToken(),
      restarted.accessToken(),
    ]);
    expect(api.refresh).toHaveBeenCalledTimes(1);
    expect(new Set(tokens)).toEqual(new Set([tokenPair(2).accessToken]));
    expect(await tokenStore.refreshToken()).toBe(tokenPair(2).refreshToken);
  });

  it('signs out at the server and here', async () => {
    const api = fakeApi();
    const s = session(api);
    await s.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    await s.signOut();
    expect(api.revoke).toHaveBeenCalledWith(tokenPair(1).refreshToken, await tokenStore.deviceId());
    expect(s.getState()).toEqual({ status: 'signedOut' });
    expect(await tokenStore.owedSignOut()).toBeNull();
  });

  it('leaves the next sign-in alone when the answer to a Sign out from before it comes', async () => {
    const api = fakeApi();
    const s = session(api, { pause: () => Promise.resolve() });
    await s.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    await s.choosePin('2468');
    const late = later<Awaited<ReturnType<typeof no>>>();
    api.revoke.mockImplementation(() => late.answer);
    const leaving = s.signOut();
    await untilSent(api.revoke);
    // Signed out here at once; the office is slow, and a colleague signs in meanwhile.
    expect(s.getState()).toEqual({ status: 'signedOut' });
    api.signIn.mockImplementation(() => ok(tokenPair(5)));
    await s.signIn('sunita.rao@shaktisupreme.in', 'monsoon pump 2026 river');
    // The app opens although the old Sign out still waits.
    await s.choosePin('1357');
    expect(s.getState()).toMatchObject({ status: 'ready' });
    late.give(await no('device_revoked'));
    await leaving;
    expect(s.getState()).toMatchObject({ status: 'ready' });
    expect(await tokenStore.refreshToken()).toBe(tokenPair(5).refreshToken);
    expect(await tokenStore.pinMatches('1357')).toBe(true);
    // The new sign-in's own Sign out ends it as ever.
    api.revoke.mockImplementation(() => no('offline'));
    await s.signOut();
    expect(s.getState()).toEqual({ status: 'signedOut' });
    expect(await tokenStore.refreshToken()).toBeNull();
  });

  it('names the phone’s model and Android version at sign-in, so its owner’s phones differ', async () => {
    const api = fakeApi();
    const s = session(api, { phone: () => ({ model: 'Galaxy M14', osVersion: '14' }) });
    await s.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    expect(api.signIn).toHaveBeenCalledWith(
      expect.objectContaining({
        device: expect.objectContaining({ model: 'Galaxy M14', osVersion: '14' }),
      }),
    );
  });

  it('uses the access token while it has more than a minute left, and refreshes it before then', async () => {
    const clock = phoneClock();
    const api = fakeApi();
    const s = session(api, { now: clock.now });
    await s.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    clock.pass(ACCESS_MS - REFRESH_BEFORE_EXPIRY_MS - 1000);
    expect(await s.accessToken()).toBe(tokenPair(1).accessToken);
    expect(api.refresh).not.toHaveBeenCalled();
    clock.pass(1000);
    expect(await s.accessToken()).toBe(tokenPair(2).accessToken);
    expect(api.refresh).toHaveBeenCalledTimes(1);
    // The new token counts its own fifteen minutes from when it arrived.
    clock.pass(ACCESS_MS - REFRESH_BEFORE_EXPIRY_MS - 1000);
    expect(await s.accessToken()).toBe(tokenPair(2).accessToken);
    expect(api.refresh).toHaveBeenCalledTimes(1);
  });

  it('refreshes once and tries again when a call is refused with no reason, before signing out', async () => {
    const clock = phoneClock();
    const meCall = jest
      .fn()
      .mockImplementation((token: string) =>
        token === tokenPair(1).accessToken ? no('unauthorized') : ok(me()),
      );
    const api = fakeApi({ me: meCall });
    const s = session(api, { now: clock.now });
    await s.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    await s.choosePin('2468');
    expect(api.refresh).toHaveBeenCalledTimes(1);
    expect(meCall.mock.calls.map((c) => c[0])).toEqual([
      tokenPair(1).accessToken,
      tokenPair(2).accessToken,
    ]);
    expect(s.getState()).toMatchObject({ status: 'ready', offline: false });

    // Refused again after the refresh: the phone's sign-in has ended.
    const refusedTwice = session(fakeApi({ me: jest.fn(() => no('unauthorized')) }));
    await refusedTwice.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    await refusedTwice.choosePin('2468');
    expect(refusedTwice.getState()).toEqual({
      status: 'signedOut',
      notice: 'errors.unauthorized',
    });
  });

  it('refreshes again, signing nobody out, when the new token ran out on its way to the phone', async () => {
    const clock = phoneClock();
    const api = fakeApi();
    const s = session(api, { now: clock.now });
    await s.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    await s.choosePin('2468');
    let n = 2;
    // The phone puts the app to sleep while the first refresh is answered.
    api.refresh.mockImplementation(() => {
      if (n === 2) clock.pass(ACCESS_MS);
      return ok(tokenPair(n++));
    });
    const send = (token: string) =>
      token === tokenPair(3).accessToken ? ok(me()) : no('unauthorized');
    expect(await s.withBearer(send)).toMatchObject({ ok: true });
    expect(api.refresh).toHaveBeenCalledTimes(2);
    expect(s.getState()).toMatchObject({ status: 'ready' });
    // The time is counted from when the token was asked for, not from when it came.
    n = 2;
    clock.pass(ACCESS_MS);
    expect(await s.accessToken()).toBe(tokenPair(2).accessToken);
    expect(await s.accessToken()).toBe(tokenPair(3).accessToken);
  });

  it('refreshes again, signing nobody out, when the new token ran out on its way to the office', async () => {
    const clock = phoneClock();
    const api = fakeApi();
    const s = session(api, { now: clock.now });
    await s.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    await s.choosePin('2468');
    let n = 2;
    api.refresh.mockImplementation(() => ok(tokenPair(n++)));
    const send = jest.fn((token: string) => {
      if (token === tokenPair(3).accessToken) return ok(me());
      clock.pass(ACCESS_MS);
      return no('unauthorized');
    });
    expect(await s.withBearer((token) => send(token as never))).toMatchObject({ ok: true });
    expect(send).toHaveBeenCalledTimes(3);
    expect(s.getState()).toMatchObject({ status: 'ready' });
  });

  it('signs out with its refresh token alone, however old the access token is', async () => {
    const clock = phoneClock();
    const api = fakeApi();
    const s = session(api, { now: clock.now });
    await s.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    clock.pass(ACCESS_MS + 60_000);
    await s.signOut();
    expect(api.refresh).not.toHaveBeenCalled();
    expect(api.revoke).toHaveBeenCalledWith(tokenPair(1).refreshToken, await tokenStore.deviceId());
    expect(s.getState()).toEqual({ status: 'signedOut' });
    expect(await tokenStore.refreshToken()).toBeNull();
  });

  it('drops an answer that comes after the sign-in it was asked under has ended', async () => {
    const s = session(fakeApi());
    await s.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    const late = later<{ ok: true; data: string }>();
    const sent = jest.fn();
    const call = s.withBearer(() => {
      sent();
      return late.answer;
    });
    await untilSent(sent);
    await s.signOut();
    late.give({ ok: true, data: 'the work of the person signed out' });
    expect(await call).toEqual({ ok: false, reason: 'sign_in_gone' });
  });

  it('never opens, for the next person, what the one before was opening as they signed out', async () => {
    const api = fakeApi();
    const s = session(api);
    await s.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    const late = later<{ ok: false; reason: string }>();
    api.me.mockImplementation(() => late.answer);
    const opening = s.choosePin('2468');
    await untilSent(api.me);
    await s.signOut();
    await s.signIn('sunita.rao@shaktisupreme.in', 'monsoon pump 2026 river');
    late.give({ ok: false, reason: 'offline' });
    await opening;
    expect(s.getState()).toEqual({ status: 'locked', hasPin: false });
  });

  it('asks for the PIN again after five minutes in the background, not after less', async () => {
    const clock = phoneClock();
    const s = session(fakeApi(), { now: clock.now });
    await s.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    await s.choosePin('2468');
    expect(s.getState()).toMatchObject({ status: 'ready' });
    s.wentToBackground();
    clock.pass(LOCK_AFTER_BACKGROUND_MS - 1000);
    await s.cameToForeground();
    expect(s.getState()).toMatchObject({ status: 'ready' });
    s.wentToBackground();
    clock.pass(LOCK_AFTER_BACKGROUND_MS);
    await s.cameToForeground();
    expect(s.getState()).toEqual({ status: 'locked', hasPin: true });
    expect(await s.unlockWithPin('2468')).toBeUndefined();
    expect(s.getState()).toMatchObject({ status: 'ready' });
  });

  it('shows the sign-in screen, never the unlock, when the sign-in ends as the app comes back', async () => {
    const readPin = tokenStore.hasPin;
    for (const endsFirst of [true, false]) {
      const clock = phoneClock();
      const s = session(fakeApi(), { now: clock.now });
      await s.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
      await s.choosePin('2468');
      const states: string[] = [];
      s.subscribe(() => states.push(s.getState().status));
      s.wentToBackground();
      clock.pass(LOCK_AFTER_BACKGROUND_MS);
      const slow = later<undefined>();
      const read = jest.spyOn(tokenStore, 'hasPin').mockImplementation(async () => {
        await slow.answer;
        return readPin();
      });
      // The sign-in ends before the PIN is looked up, or while it is.
      const ending = endsFirst ? s.refused('device_revoked') : undefined;
      const back = s.cameToForeground();
      const endingNow = ending ?? s.refused('device_revoked');
      await endingNow;
      slow.give(undefined);
      await back;
      read.mockRestore();
      expect(states).toEqual(['signedOut']);
      expect(s.getState()).toEqual({ status: 'signedOut', notice: 'errors.device_revoked' });
    }
  });

  it('drops the access token with the lock, so the unlock fetches a new one (F5)', async () => {
    const clock = phoneClock();
    const api = fakeApi();
    const s = session(api, { now: clock.now });
    await s.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    await s.choosePin('2468');
    expect(api.refresh).not.toHaveBeenCalled();
    s.wentToBackground();
    clock.pass(LOCK_AFTER_BACKGROUND_MS);
    await s.cameToForeground();
    expect(s.getState()).toEqual({ status: 'locked', hasPin: true });
    // Five minutes away leaves the token ten minutes, yet it is not used after the lock.
    expect(await s.unlockWithPin('2468')).toBeUndefined();
    expect(api.refresh).toHaveBeenCalledTimes(1);
    expect(api.me.mock.calls.at(-1)?.[0]).toBe(tokenPair(2).accessToken);
  });

  it('keeps the person’s id from `/me`, for a phone signed in before alerts (F5)', async () => {
    await session(fakeApi()).signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
    await tokenStore.savePin('2468');
    values.delete('shakti.user_id'); // as a phone signed in before F5 kept it
    expect(await tokenStore.userId()).toBeNull();
    const restarted = session(fakeApi());
    await restarted.start();
    expect(await restarted.unlockWithPin('2468')).toBeUndefined();
    expect(await tokenStore.userId()).toBe(me().principal.id);
  });

  describe('the authenticator code asked again every 12 hours (SR1-M1)', () => {
    const due = () => no('second_factor_due');

    it('asks for the code after the PIN, never ending the sign-in, and opens once it is given', async () => {
      await session(fakeApi()).signIn('exec@shaktisupreme.in', 'monsoon pump 2026 river');
      await tokenStore.savePin('2468');
      const api = fakeApi({ refresh: jest.fn(due) });
      const restarted = session(api);
      await restarted.start();
      expect(restarted.getState()).toEqual({ status: 'locked', hasPin: true });
      expect(api.refresh).not.toHaveBeenCalled();
      expect(await restarted.unlockWithPin('2468')).toBeUndefined();
      expect(restarted.getState()).toEqual({ status: 'codeDue' });
      expect(endsSession('second_factor_due')).toBe(false);
      // The refresh token is kept: the code goes with it.
      expect(await tokenStore.refreshToken()).toBe(tokenPair(1).refreshToken);

      expect(await restarted.giveCode(' 492039 ')).toEqual({ ok: true });
      expect(api.secondFactor).toHaveBeenCalledWith(
        tokenPair(1).refreshToken,
        await tokenStore.deviceId(),
        '492039',
      );
      expect(await tokenStore.refreshToken()).toBe(tokenPair(3).refreshToken);
      expect(restarted.getState()).toMatchObject({ status: 'ready', offline: false });
      expect(await restarted.accessToken()).toBe(tokenPair(3).accessToken);
    });

    it('keeps asking after a wrong code, and acts on a refusal that ends the sign-in', async () => {
      await session(fakeApi()).signIn('exec@shaktisupreme.in', 'monsoon pump 2026 river');
      await tokenStore.savePin('2468');
      const api = fakeApi({
        refresh: jest.fn(due),
        secondFactor: jest.fn(() => no('totp_invalid')),
      });
      const s = session(api);
      await s.start();
      await s.unlockWithPin('2468');
      expect(await s.giveCode('000000')).toEqual({ ok: false, error: 'errors.totp_invalid' });
      expect(s.getState()).toEqual({ status: 'codeDue' });
      api.secondFactor.mockImplementation(() => no('account_locked'));
      expect(await s.giveCode('000001')).toEqual({ ok: false, error: 'errors.account_locked' });
      expect(s.getState()).toEqual({ status: 'codeDue' });
      expect(await tokenStore.refreshToken()).toBe(tokenPair(1).refreshToken);

      api.secondFactor.mockImplementation(() => no('device_revoked'));
      await s.giveCode('000002');
      expect(s.getState()).toEqual({ status: 'signedOut', notice: 'errors.device_revoked' });
      expect(await tokenStore.refreshToken()).toBeNull();
    });

    it('asks while the app is open, at the next refresh, and leaves a locked phone to its unlock', async () => {
      const clock = phoneClock();
      const api = fakeApi();
      const s = session(api, { now: clock.now });
      await s.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
      await s.choosePin('2468');
      api.refresh.mockImplementation(due);
      clock.pass(ACCESS_MS);
      expect(await s.accessToken()).toBeUndefined();
      expect(s.getState()).toEqual({ status: 'codeDue' });
      // Another call hears why it has no token: the same screen, nothing ended.
      expect(await s.withBearer(() => ok(me()))).toEqual({
        ok: false,
        reason: 'second_factor_due',
      });
      expect(s.getState()).toEqual({ status: 'codeDue' });

      // Five minutes away locks the code screen too; a call made while locked leaves it locked.
      s.wentToBackground();
      clock.pass(LOCK_AFTER_BACKGROUND_MS);
      await s.cameToForeground();
      expect(s.getState()).toEqual({ status: 'locked', hasPin: true });
      expect(await s.refused('second_factor_due')).toBe(true);
      expect(s.getState()).toEqual({ status: 'locked', hasPin: true });
      await s.unlockWithPin('2468');
      expect(s.getState()).toEqual({ status: 'codeDue' });
    });

    it('works offline as before, asking for nothing until the office answers', async () => {
      await session(fakeApi()).signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
      await tokenStore.savePin('2468');
      const api = fakeApi({ refresh: jest.fn(() => no('offline')) });
      const s = session(api);
      await s.start();
      await s.unlockWithPin('2468');
      expect(s.getState()).toMatchObject({ status: 'ready', offline: true });
      expect(api.secondFactor).not.toHaveBeenCalled();
    });

    type PairAnswer = Awaited<ReturnType<typeof ok<ReturnType<typeof tokenPair>>>>;
    const pair = (n: number): PairAnswer => ({ ok: true, data: tokenPair(n) });

    /** An open app whose next refresh is told the code is due; `clock` moves its time. */
    async function codeDuePhone() {
      const clock = phoneClock();
      const api = fakeApi();
      const s = session(api, { now: clock.now });
      await s.signIn('exec@shaktisupreme.in', 'monsoon pump 2026 river');
      await s.choosePin('2468');
      api.refresh.mockImplementation(due);
      clock.pass(ACCESS_MS);
      await s.accessToken();
      expect(s.getState()).toEqual({ status: 'codeDue' });
      return { api, clock, s };
    }

    it('stays locked when the yes comes after five minutes away, and opens with the new pair', async () => {
      const { api, clock, s } = await codeDuePhone();
      const late = later<PairAnswer>();
      api.secondFactor.mockImplementation(() => late.answer);
      const given = s.giveCode('492039');
      s.wentToBackground();
      clock.pass(LOCK_AFTER_BACKGROUND_MS);
      await s.cameToForeground();
      expect(s.getState()).toEqual({ status: 'locked', hasPin: true });
      late.give(pair(3));
      expect(await given).toEqual({ ok: true });
      expect(s.getState()).toEqual({ status: 'locked', hasPin: true });
      // The pair is kept, so the unlock asks for no second code.
      expect(await tokenStore.refreshToken()).toBe(tokenPair(3).refreshToken);
      api.refresh.mockImplementation(() => ok(tokenPair(4)));
      await s.unlockWithPin('2468');
      expect(s.getState()).toMatchObject({ status: 'ready', offline: false });
    });

    it('stays signed out when the yes comes after Sign out, or while the phone signs out', async () => {
      const first = await codeDuePhone();
      const late = later<PairAnswer>();
      first.api.secondFactor.mockImplementation(() => late.answer);
      const given = first.s.giveCode('492039');
      await first.s.signOut();
      late.give(pair(3));
      expect(await given).toEqual({ ok: true });
      expect(first.s.getState()).toEqual({ status: 'signedOut' });
      expect(await tokenStore.refreshToken()).toBeNull();

      const second = await codeDuePhone();
      const refreshed = later<Awaited<ReturnType<typeof due>>>();
      second.api.refresh.mockImplementation(() => refreshed.answer);
      const states: string[] = [];
      second.s.subscribe(() => states.push(second.s.getState().status));
      const call = second.s.withBearer((token) => ok(token));
      await untilSent(second.api.refresh);
      const code = second.s.giveCode('492039');
      const leaving = second.s.signOut();
      expect(await code).toEqual({ ok: true });
      refreshed.give(await due());
      await Promise.all([leaving, call]);
      expect(states).toEqual(['signedOut']);
      expect(await tokenStore.refreshToken()).toBeNull();
    });

    it('ignores a due code heard by a refresh sent before the code was accepted', async () => {
      const { api, s } = await codeDuePhone();
      const stale = later<Awaited<ReturnType<typeof due>>>();
      api.refresh.mockImplementation(() => stale.answer);
      const call = s.withBearer((token) => ok(token));
      expect(await s.giveCode('492039')).toEqual({ ok: true });
      expect(s.getState()).toMatchObject({ status: 'ready' });
      stale.give(await due());
      // The call goes on with the accepted code's own token.
      expect(await call).toEqual({ ok: true, data: tokenPair(3).accessToken });
      expect(s.getState()).toMatchObject({ status: 'ready' });
      // Nor does the sync loop, passing the same reason on later, ask again.
      expect(await s.refused('second_factor_due')).toBe(true);
      expect(s.getState()).toMatchObject({ status: 'ready' });
      expect(await tokenStore.refreshToken()).toBe(tokenPair(3).refreshToken);
    });

    it('ignores a refresh answered after Sign out, a yes and a refusal alike', async () => {
      for (const answer of [pair(2), { ok: false as const, reason: 'device_revoked' }]) {
        const clock = phoneClock();
        const api = fakeApi();
        const s = session(api, { now: clock.now });
        await s.signIn('rakesh.meena@shaktisupreme.in', 'monsoon pump 2026 river');
        await s.choosePin('2468');
        const late = later<typeof answer>();
        api.refresh.mockImplementation(() => late.answer);
        clock.pass(ACCESS_MS);
        const call = s.withBearer((token) => ok(token));
        // The office signs the phone out meanwhile, as another call hears.
        await s.refused('device_revoked');
        await s.signIn('sunita.rao@shaktisupreme.in', 'monsoon pump 2026 river');
        late.give(answer);
        expect(await call).toMatchObject({ ok: false });
        expect(s.getState()).toEqual({ status: 'locked', hasPin: false });
        expect(await tokenStore.refreshToken()).toBe(tokenPair(1).refreshToken);
      }
    });

    it('stays locked when the code is found due after five minutes away, and asks once the PIN is typed again', async () => {
      const clock = phoneClock();
      const api = fakeApi();
      const s = session(api, { now: clock.now });
      await s.signIn('exec@shaktisupreme.in', 'monsoon pump 2026 river');
      await tokenStore.savePin('2468');
      clock.pass(ACCESS_MS);
      const late = later<Awaited<ReturnType<typeof due>>>();
      api.refresh.mockImplementation(() => late.answer);
      const unlock = s.unlockWithPin('2468');
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(api.refresh).toHaveBeenCalledTimes(1);
      s.wentToBackground();
      clock.pass(LOCK_AFTER_BACKGROUND_MS);
      await s.cameToForeground();
      late.give(await due());
      await unlock;
      expect(s.getState()).toEqual({ status: 'locked', hasPin: true });
      api.refresh.mockImplementation(due);
      await s.unlockWithPin('2468');
      expect(s.getState()).toEqual({ status: 'codeDue' });
    });

    it('asks for the code when a PIN typed after the lock hears the refresh sent before it', async () => {
      const clock = phoneClock();
      const api = fakeApi();
      const s = session(api, { now: clock.now });
      await s.signIn('exec@shaktisupreme.in', 'monsoon pump 2026 river');
      await tokenStore.savePin('2468');
      clock.pass(ACCESS_MS);
      const late = later<Awaited<ReturnType<typeof due>>>();
      api.refresh.mockImplementation(() => late.answer);
      const first = s.unlockWithPin('2468');
      await new Promise((resolve) => setTimeout(resolve, 0));
      s.wentToBackground();
      clock.pass(LOCK_AFTER_BACKGROUND_MS);
      await s.cameToForeground();
      const second = s.unlockWithPin('2468');
      await new Promise((resolve) => setTimeout(resolve, 0));
      late.give(await due());
      await Promise.all([first, second]);
      expect(api.refresh).toHaveBeenCalledTimes(1);
      expect(s.getState()).toEqual({ status: 'codeDue' });
    });

    it('stays locked when the person’s details come after five minutes away', async () => {
      const { api, clock, s } = await codeDuePhone();
      const late = later<Awaited<ReturnType<typeof ok<ReturnType<typeof me>>>>>();
      api.me.mockImplementation(() => late.answer);
      const given = s.giveCode('492039');
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(api.me).toHaveBeenCalledTimes(2);
      s.wentToBackground();
      clock.pass(LOCK_AFTER_BACKGROUND_MS);
      await s.cameToForeground();
      late.give({ ok: true, data: me() });
      await given;
      expect(s.getState()).toEqual({ status: 'locked', hasPin: true });
    });

    it('tries the refresh first when the answer to the code is lost, and opens with its pair', async () => {
      const { api, s } = await codeDuePhone();
      const used = tokenPair(1).refreshToken;
      expect(await tokenStore.refreshToken()).toBe(used);
      api.secondFactor.mockImplementation(() => no('offline'));
      api.refresh.mockImplementation(() => ok(tokenPair(3)));
      expect(await s.giveCode('492039')).toEqual({ ok: true });
      expect(api.secondFactor).toHaveBeenCalledTimes(1);
      expect(api.refresh.mock.calls.at(-1)?.[0]).toBe(used);
      expect(s.getState()).toMatchObject({ status: 'ready', offline: false });
      expect(await tokenStore.refreshToken()).toBe(tokenPair(3).refreshToken);
    });

    it('says there is no connection when neither gets through, and keeps asking', async () => {
      const { api, s } = await codeDuePhone();
      api.secondFactor.mockImplementation(() => no('offline'));
      api.refresh.mockImplementation(() => no('offline'));
      expect(await s.giveCode('492039')).toEqual({ ok: false, error: 'errors.offline' });
      expect(s.getState()).toEqual({ status: 'codeDue' });
      expect(await tokenStore.refreshToken()).toBe(tokenPair(1).refreshToken);
    });

    it('opens the app when a refresh succeeds while the code is asked for', async () => {
      const { api, s } = await codeDuePhone();
      api.refresh.mockImplementation(() => ok(tokenPair(3)));
      expect(await s.accessToken()).toBe(tokenPair(3).accessToken);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(s.getState()).toMatchObject({ status: 'ready', offline: false });
      expect(api.secondFactor).not.toHaveBeenCalled();
    });
  });
});
