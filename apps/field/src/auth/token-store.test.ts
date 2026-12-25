import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { createTokenStore, tokenStore } from './token-store';

const values = (SecureStore as unknown as { __values: Map<string, string> }).__values;

describe('the token store', () => {
  beforeEach(() => {
    values.clear();
    jest.clearAllMocks();
  });

  it('keeps the refresh token in the secure store, readable only on this unlocked phone', async () => {
    await tokenStore.saveRefreshToken('r'.repeat(43));
    expect(await tokenStore.refreshToken()).toBe('r'.repeat(43));
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith('shakti.refresh_token', 'r'.repeat(43), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  });

  it('makes the installation id once, from expo-crypto, and keeps it after a sign-out', async () => {
    const first = await tokenStore.deviceId();
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(Crypto.randomUUID).toHaveBeenCalledTimes(1);
    await tokenStore.saveRefreshToken('r'.repeat(43));
    await tokenStore.savePin('2468');
    await tokenStore.savePerson({ name: 'Rakesh Meena', email: 'rakesh.meena@shaktisupreme.in' });
    await tokenStore.clear();
    expect(await tokenStore.deviceId()).toBe(first);
    expect(await tokenStore.refreshToken()).toBeNull();
    expect(await tokenStore.hasPin()).toBe(false);
    expect(await tokenStore.person()).toBeNull();
  });

  it('keeps the PIN as a salted SHA-256, never as typed, and checks a PIN against it', async () => {
    expect(await tokenStore.hasPin()).toBe(false);
    expect(await tokenStore.pinMatches('2468')).toBe(false);
    await tokenStore.savePin('2468');
    const kept = values.get('shakti.pin') ?? '';
    expect(kept).toMatch(/^v1:[0-9a-f]{32}:[0-9a-f]{64}$/);
    expect(kept).not.toContain('2468');
    expect(await tokenStore.hasPin()).toBe(true);
    expect(await tokenStore.pinMatches('2468')).toBe(true);
    expect(await tokenStore.pinMatches('2469')).toBe(false);
    expect(await tokenStore.pinMatches('')).toBe(false);
    // The same PIN chosen again is kept under a new salt.
    await tokenStore.savePin('2468');
    expect(values.get('shakti.pin')).not.toBe(kept);
    expect(await tokenStore.pinMatches('2468')).toBe(true);
    // A value that is not a kept PIN never matches.
    values.set('shakti.pin', '2468');
    expect(await tokenStore.pinMatches('2468')).toBe(false);
  });

  it('counts wrong PINs and starts again when a PIN is chosen', async () => {
    // With no PIN there is no count; a PIN is never without one, unless the phone refused it.
    expect(await tokenStore.pinTries()).toBeNull();
    await tokenStore.savePinTries(3);
    expect(await tokenStore.pinTries()).toBe(3);
    await tokenStore.savePin('1357');
    expect(await tokenStore.pinTries()).toBe(0);
    await tokenStore.forgetPinTries();
    expect(await tokenStore.pinTries()).toBeNull();
  });

  it('keeps nothing while the phone empties itself but how far it is, and then again', async () => {
    const store = createTokenStore();
    await store.saveUserId('a person');
    await store.saveEndedSignIn({ refreshToken: 'r'.repeat(43), until: 1, told: true });
    const begun = {
      refreshToken: 'r'.repeat(43),
      deviceId: await store.deviceId(),
      changes: 2,
      photos: 1,
      empty: false,
    };
    // One already on its way lands, and is found; one asked for later never does.
    const late = store.saveRefreshToken('s'.repeat(43), 5);
    await store.beginEmptying(begun);
    await late;
    await store.savePin('2468');
    expect(await store.empty()).toBe(true);
    expect([...values.keys()]).toEqual(['shakti.emptying']);
    // As a new start of the app reads it.
    expect(await createTokenStore().emptying()).toEqual(begun);
    await store.emptied(begun);
    expect(await store.emptying()).toEqual({ ...begun, empty: true });
    await store.saveUserId('another person');
    await store.clear();
    expect(await store.emptying()).toEqual({ ...begun, empty: true });
    await store.forgetEmptying();
    expect(values.size).toBe(0);
  });

  it('is not empty while the phone’s alerts at Firebase are still to be dropped', async () => {
    const store = createTokenStore();
    await store.saveAlertTokenOf('a person');
    await store.beginEmptying({
      refreshToken: null,
      deviceId: await store.deviceId(),
      changes: 0,
      photos: 0,
      empty: false,
    });
    expect(await store.empty()).toBe(false);
    await store.forgetAlertTokenOf();
    expect(await store.empty()).toBe(true);
  });
});
