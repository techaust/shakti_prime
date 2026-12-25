import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

/**
 * What the app keeps between launches, all in expo-secure-store, which seals each value with a key
 * held in the Android Keystore (docs/07-security.md §2): the refresh token, the installation's id
 * (a random UUID from expo-crypto), the PIN as a salted SHA-256 and its wrong tries, and the
 * person's name and email for the screens while offline, and (F5) the oldest and newest app
 * versions the office named last, so the update gate holds after a restart with no network. A
 * sign-out the office has not heard of keeps the ended sign-in's refresh token here, and nowhere
 * else, until it has. The
 * access token lives in memory only, and nothing is kept in the app's plain storage.
 */
const KEYS = {
  refreshToken: 'shakti.refresh_token',
  // When that token ends, on this phone's clock.
  refreshTokenEnds: 'shakti.refresh_token_ends',
  // A sign-out still to reach the office; kept across `clear()`.
  owedSignOut: 'shakti.owed_sign_out',
  deviceId: 'shakti.device_id',
  pin: 'shakti.pin',
  pinTries: 'shakti.pin_tries',
  person: 'shakti.person',
  // F5: the signed-in person's id, so an alert for someone else opens Today.
  userId: 'shakti.user_id',
  // F5: the phone's alert token the office last accepted, so it is sent only when it changes.
  alertToken: 'shakti.alert_token',
  // Whose sign-in the phone's Firebase token was fetched under; kept until the token is dropped.
  alertTokenOf: 'shakti.alert_token_of',
  // F5: the versions the office named last; kept across a sign-out, since they are the app's.
  minimumVersion: 'shakti.minimum_version',
  latestVersion: 'shakti.latest_version',
} as const;

/**
 * F5: the oldest app version the office accepts, as last known: from `/me` (`known`), or a bound
 * just above this app's version from an `app_update_required` answer that named none.
 */
export interface KeptMinimum {
  version: string;
  known: boolean;
}

/** A sign-out the office has not heard of: the ended sign-in's token, and when it ends by itself. */
export interface OwedSignOut {
  refreshToken: string;
  /** On this phone's clock, in milliseconds. */
  until: number;
}

/** Readable only while the phone is unlocked, and never copied to another phone by a backup. */
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export interface StoredPerson {
  name: string;
  email: string;
}

const get = (key: string) => SecureStore.getItemAsync(key, OPTIONS);
const set = (key: string, value: string) => SecureStore.setItemAsync(key, value, OPTIONS);
const remove = (key: string) => SecureStore.deleteItemAsync(key, OPTIONS);

/** The PIN's stored form: a random salt and the SHA-256 of the salt and the PIN, in hex. */
const PIN_FORMAT = /^v1:([0-9a-f]{32}):([0-9a-f]{64})$/;

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

const pinDigest = (salt: string, pin: string) =>
  Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${salt}:${pin}`, {
    encoding: Crypto.CryptoEncoding.HEX,
  });

/** Two hex digests compared in full, whatever their first difference. */
function sameDigest(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i += 1) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

export const tokenStore = {
  /** The installation's id, made on first use and kept until the app is removed. */
  async deviceId(): Promise<string> {
    const existing = await get(KEYS.deviceId);
    if (existing !== null) return existing;
    const made = Crypto.randomUUID();
    await set(KEYS.deviceId, made);
    return made;
  },
  refreshToken: () => get(KEYS.refreshToken),
  /** Keeps the refresh token with its end, which is written first, so no token is without one. */
  saveRefreshToken: async (token: string, ends?: number) => {
    if (ends !== undefined) await set(KEYS.refreshTokenEnds, String(ends));
    await set(KEYS.refreshToken, token);
  },
  /** When the refresh token ends, or null on a phone signed in before the end was kept. */
  async refreshTokenEnds(): Promise<number | null> {
    const value = Number(await get(KEYS.refreshTokenEnds));
    return Number.isFinite(value) && value > 0 ? value : null;
  },
  forgetRefreshToken: () => remove(KEYS.refreshToken),
  /** The sign-out still to reach the office, or null. */
  async owedSignOut(): Promise<OwedSignOut | null> {
    const raw = await get(KEYS.owedSignOut);
    if (raw === null) return null;
    try {
      const value = JSON.parse(raw) as Partial<OwedSignOut>;
      return typeof value.refreshToken === 'string' && typeof value.until === 'number'
        ? { refreshToken: value.refreshToken, until: value.until }
        : null;
    } catch {
      return null;
    }
  },
  saveOwedSignOut: (owed: OwedSignOut) => set(KEYS.owedSignOut, JSON.stringify(owed)),
  forgetOwedSignOut: () => remove(KEYS.owedSignOut),
  /** Whether a PIN has been chosen on this phone since the person signed in. */
  hasPin: async () => (await get(KEYS.pin)) !== null,
  /** Keeps the PIN as a salted SHA-256, never as typed, and starts its wrong tries again. */
  savePin: async (pin: string) => {
    const salt = hex(Crypto.getRandomBytes(16));
    await set(KEYS.pin, `v1:${salt}:${await pinDigest(salt, pin)}`);
    await remove(KEYS.pinTries);
  },
  /** Whether the PIN typed is the one chosen; false when none is kept or it cannot be read. */
  async pinMatches(pin: string): Promise<boolean> {
    const stored = PIN_FORMAT.exec((await get(KEYS.pin)) ?? '');
    if (stored === null) return false;
    const [, salt = '', digest = ''] = stored;
    return sameDigest(await pinDigest(salt, pin), digest);
  },
  async pinTries(): Promise<number> {
    const value = Number(await get(KEYS.pinTries));
    return Number.isInteger(value) && value > 0 ? value : 0;
  },
  savePinTries: (tries: number) => set(KEYS.pinTries, String(tries)),
  async person(): Promise<StoredPerson | null> {
    const raw = await get(KEYS.person);
    if (raw === null) return null;
    try {
      const value = JSON.parse(raw) as Partial<StoredPerson>;
      return typeof value.name === 'string' && typeof value.email === 'string'
        ? { name: value.name, email: value.email }
        : null;
    } catch {
      return null;
    }
  },
  savePerson: (person: StoredPerson) => set(KEYS.person, JSON.stringify(person)),
  /** F5: the signed-in person's id, as the sign-in answered it. */
  userId: () => get(KEYS.userId),
  saveUserId: (userId: string) => set(KEYS.userId, userId),
  /** F5: the alert token the office last accepted for this phone, or null. */
  sentAlertToken: () => get(KEYS.alertToken),
  saveSentAlertToken: (token: string) => set(KEYS.alertToken, token),
  /** F5: the office was told this phone has no alerts token (the permission was taken back). */
  forgetSentAlertToken: () => remove(KEYS.alertToken),
  /** Whose sign-in this phone's Firebase token was fetched under, or null when it holds none. */
  alertTokenOf: () => get(KEYS.alertTokenOf),
  saveAlertTokenOf: (userId: string) => set(KEYS.alertTokenOf, userId),
  forgetAlertTokenOf: () => remove(KEYS.alertTokenOf),
  /** F5: the oldest version the office accepts, as last known, or null before any answer. */
  async keptMinimum(): Promise<KeptMinimum | null> {
    const raw = await get(KEYS.minimumVersion);
    if (raw === null) return null;
    try {
      const value = JSON.parse(raw) as Partial<KeptMinimum>;
      return typeof value.version === 'string' && typeof value.known === 'boolean'
        ? { version: value.version, known: value.known }
        : null;
    } catch {
      return null;
    }
  },
  saveMinimum: (minimum: KeptMinimum) => set(KEYS.minimumVersion, JSON.stringify(minimum)),
  /** F5: the newest version on the Play Store, as `/me` named it last. */
  latestVersion: () => get(KEYS.latestVersion),
  saveLatestVersion: (version: string) => set(KEYS.latestVersion, version),
  /**
   * Signs the phone out: every value but the installation's id is removed, and (F5) the versions,
   * which are the app's, not the person's. What the sign-out still has to do stays too: the
   * office to tell (`owedSignOut`) and the Firebase token to drop (`alertTokenOf`).
   */
  async clear(): Promise<void> {
    await Promise.all([
      remove(KEYS.refreshToken),
      remove(KEYS.refreshTokenEnds),
      remove(KEYS.pin),
      remove(KEYS.pinTries),
      remove(KEYS.person),
      remove(KEYS.userId),
      // F5: signed out, the office keeps no token for the phone; the next person sends theirs.
      remove(KEYS.alertToken),
    ]);
  },
};
