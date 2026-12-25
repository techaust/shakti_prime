import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

/**
 * What the app keeps between launches, all in expo-secure-store, which seals each value with a key
 * held in the Android Keystore (docs/07-security.md §2): the refresh token, the installation's id
 * (a random UUID from expo-crypto), the PIN as a salted SHA-256 and its wrong tries, and the
 * person's name and email for the screens while offline, and (F5) the oldest and newest app
 * versions the office named last, so the update gate holds after a restart with no network. A
 * phone signed out keeps the ended sign-in's refresh token here, and nowhere else, until someone
 * signs in on it: the office is told of the sign-out with it, and asked with it whether the phone
 * is to empty itself. It opens nothing. The access token lives in memory only, and nothing of a
 * person is kept in the app's plain storage.
 *
 * This is the only file that uses expo-secure-store, which cannot list what it holds: every key is
 * named here, so that a phone the office empties (`empty()`) leaves none behind.
 */
const KEYS = {
  refreshToken: 'shakti.refresh_token',
  // When that token ends, on this phone's clock.
  refreshTokenEnds: 'shakti.refresh_token_ends',
  // The ended sign-in, and whether the office has heard of its end; kept across `clear()`.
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
  // F5: the permission for alerts was asked once already on this phone.
  alertsAsked: 'shakti.alerts_asked',
  // The phone is emptying itself, or has and the office is still to hear of it.
  emptying: 'shakti.emptying',
} as const;

/** Every key the app may keep in the secure store. */
export const SECURE_KEYS: readonly string[] = Object.values(KEYS);

/** What stays on a phone that emptied itself: that it did, and the app's versions. */
const LEFT_WHEN_EMPTY: ReadonlySet<string> = new Set([
  KEYS.emptying,
  KEYS.minimumVersion,
  KEYS.latestVersion,
]);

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

/** The sign-in that ended on this phone; `told` once the office knows that it has. */
export interface EndedSignIn extends OwedSignOut {
  told: boolean;
}

/**
 * A phone the office ordered emptied (docs/07-security.md §2, Mobile): whose phone and which
 * installation it was, and what had not reached the office, counted before anything was removed.
 * From when this is written nothing opens, and the app goes on from it at its next start.
 */
export interface Emptying {
  /** The sign-in that ended with it; null on a phone that held none any more. */
  refreshToken: string | null;
  deviceId: string;
  /** Null when the phone could not count them. */
  changes: number | null;
  photos: number | null;
  /** Every store was looked at and holds nothing: only the office is still to hear. */
  empty: boolean;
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
const remove = (key: string) => SecureStore.deleteItemAsync(key, OPTIONS);

/** A kept value as the app wrote it, or null when there is none or it cannot be read. */
async function parsed<T>(key: string, read: (value: Partial<T>) => T | null): Promise<T | null> {
  const raw = await get(key);
  if (raw === null) return null;
  try {
    return read(JSON.parse(raw) as Partial<T>);
  } catch {
    return null;
  }
}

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

/** The phone's secure store as one run of the app uses it. */
export function createTokenStore() {
  /** The writes under way, so that an emptying waits for each before it removes and looks. */
  const writing = new Set<Promise<void>>();
  function underWay(write: Promise<void>): Promise<void> {
    writing.add(write);
    const done = () => writing.delete(write);
    write.then(done, done);
    return write;
  }
  /** While the phone empties itself nothing new is kept: a late write of work under way is dropped. */
  let closed = false;

  function set(key: string, value: string): Promise<void> {
    if (closed && !LEFT_WHEN_EMPTY.has(key)) return Promise.resolve();
    return underWay(SecureStore.setItemAsync(key, value, OPTIONS));
  }

  const endedSignIn = () =>
    parsed<EndedSignIn>(KEYS.owedSignOut, ({ refreshToken, until, told }) =>
      typeof refreshToken === 'string' && typeof until === 'number'
        ? { refreshToken, until, told: told === true }
        : null,
    );
  const saveEndedSignIn = ({ refreshToken, until, told }: EndedSignIn) =>
    set(KEYS.owedSignOut, JSON.stringify({ refreshToken, until, ...(told ? { told } : {}) }));

  return {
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
    saveRefreshToken(token: string, ends?: number): Promise<void> {
      const save = async () => {
        if (ends !== undefined) await set(KEYS.refreshTokenEnds, String(ends));
        await set(KEYS.refreshToken, token);
      };
      return underWay(save());
    },
    /** When the refresh token ends, or null on a phone signed in before the end was kept. */
    async refreshTokenEnds(): Promise<number | null> {
      const value = Number(await get(KEYS.refreshTokenEnds));
      return Number.isFinite(value) && value > 0 ? value : null;
    },
    forgetRefreshToken: () => remove(KEYS.refreshToken),
    /** The sign-in that ended here last, until someone signs in on the phone; null with none. */
    endedSignIn,
    saveEndedSignIn,
    forgetEndedSignIn: () => remove(KEYS.owedSignOut),
    /** The sign-out still to reach the office, or null. */
    async owedSignOut(): Promise<OwedSignOut | null> {
      const ended = await endedSignIn();
      return ended === null || ended.told
        ? null
        : { refreshToken: ended.refreshToken, until: ended.until };
    },
    saveOwedSignOut: (owed: OwedSignOut) => saveEndedSignIn({ ...owed, told: false }),
    /** Whether a PIN has been chosen on this phone since the person signed in. */
    hasPin: async () => (await get(KEYS.pin)) !== null,
    /**
     * Keeps the PIN as a salted SHA-256, never as typed, and starts its wrong tries again: the
     * count is written first, so that no PIN is ever without one (`pinTries`).
     */
    savePin(pin: string): Promise<void> {
      const salt = hex(Crypto.getRandomBytes(16));
      const save = async () => {
        await set(KEYS.pinTries, '0');
        await set(KEYS.pin, `v1:${salt}:${await pinDigest(salt, pin)}`);
      };
      return underWay(save());
    },
    /** Whether the PIN typed is the one chosen; false when none is kept or it cannot be read. */
    async pinMatches(pin: string): Promise<boolean> {
      const stored = PIN_FORMAT.exec((await get(KEYS.pin)) ?? '');
      if (stored === null) return false;
      const [, salt = '', digest = ''] = stored;
      return sameDigest(await pinDigest(salt, pin), digest);
    },
    /** The wrong PINs typed since the right one, or null when a count could not be kept. */
    async pinTries(): Promise<number | null> {
      const kept = await get(KEYS.pinTries);
      const value = Number(kept);
      return kept !== null && Number.isInteger(value) && value >= 0 ? value : null;
    },
    savePinTries: (tries: number) => set(KEYS.pinTries, String(tries)),
    /** The phone would not take a count: that there is none says so at the app's next start. */
    forgetPinTries: () => remove(KEYS.pinTries),
    person: () =>
      parsed<StoredPerson>(KEYS.person, ({ name, email }) =>
        typeof name === 'string' && typeof email === 'string' ? { name, email } : null,
      ),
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
    /** F5: whether this phone asked for the permission once (Android asks no more than twice). */
    alertsAsked: async () => (await get(KEYS.alertsAsked)) !== null,
    saveAlertsAsked: () => set(KEYS.alertsAsked, '1'),
    /** F5: the oldest version the office accepts, as last known, or null before any answer. */
    keptMinimum: () =>
      parsed<KeptMinimum>(KEYS.minimumVersion, ({ version, known }) =>
        typeof version === 'string' && typeof known === 'boolean' ? { version, known } : null,
      ),
    saveMinimum: (minimum: KeptMinimum) => set(KEYS.minimumVersion, JSON.stringify(minimum)),
    /** F5: the newest version on the Play Store, as `/me` named it last. */
    latestVersion: () => get(KEYS.latestVersion),
    saveLatestVersion: (version: string) => set(KEYS.latestVersion, version),
    /**
     * Signs the phone out: every value but the installation's id is removed, and (F5) the versions,
     * which are the app's, not the person's. What the sign-out still has to do stays too: the
     * ended sign-in, for the office (`endedSignIn`), and the Firebase token to drop
     * (`alertTokenOf`).
     */
    async clear(): Promise<void> {
      // After what is on its way in: a PIN being typed as the office ends the sign-in.
      await Promise.allSettled([...writing]);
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
    /** The phone emptying itself, or that has; null on any other. */
    emptying: () =>
      parsed<Emptying>(
        KEYS.emptying,
        ({ refreshToken = null, deviceId, changes = null, photos = null, empty }) =>
          typeof deviceId === 'string'
            ? { refreshToken, deviceId, changes, photos, empty: empty === true }
            : null,
      ),
    /**
     * Writes down that the phone empties itself, at each try of it: nothing else is kept from here
     * until `emptied()`.
     */
    beginEmptying(begun: Emptying): Promise<void> {
      closed = true;
      return set(KEYS.emptying, JSON.stringify(begun));
    },
    /**
     * Removes every key but `LEFT_WHEN_EMPTY`, and then looks: false while one is still there. The
     * Firebase token's is left to whoever drops that token (`push/alerts.ts`), so it is found here
     * for as long as an alert could still reach the phone.
     */
    async empty(): Promise<boolean> {
      await Promise.allSettled([...writing]);
      const keys = SECURE_KEYS.filter((key) => !LEFT_WHEN_EMPTY.has(key));
      await Promise.all(keys.filter((key) => key !== KEYS.alertTokenOf).map(remove));
      const left = await Promise.all(keys.map(get));
      return left.every((value) => value === null);
    },
    /**
     * The phone was looked at and is empty: the office is to hear, or, when it cannot know whose
     * phone it was, there is nothing left to do. The phone may be signed in on again.
     */
    async emptied(begun: Emptying): Promise<void> {
      if (begun.refreshToken === null) await remove(KEYS.emptying);
      else await set(KEYS.emptying, JSON.stringify({ ...begun, empty: true }));
      closed = false;
    },
    /** The office has heard that the phone is empty. */
    forgetEmptying: () => remove(KEYS.emptying),
  };
}

export const tokenStore = createTokenStore();
export type TokenStore = typeof tokenStore;
