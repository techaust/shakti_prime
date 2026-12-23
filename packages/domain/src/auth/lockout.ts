import { DomainError, newId } from '@shakti/contracts';
import type { KeyValue } from '../ports/key-value';

/** Failures allowed before the first wait (docs/07-security.md §2). */
export const LOCKOUT_FREE_ATTEMPTS = 5;
export const LOCKOUT_FIRST_WAIT_SECONDS = 60;
export const LOCKOUT_MAX_WAIT_SECONDS = 60 * 60;
/**
 * How long a try holds its place while its password is checked. A try that never ends (its process
 * stopped) frees its place by itself after this; a password check takes well under a second.
 */
export const PLACE_SECONDS = 60;
/** The failure count covers a day from its first try, then starts again. */
export const LOCKOUT_COUNTER_TTL_SECONDS = 24 * 60 * 60;

/** Seconds the caller must wait after `failures` consecutive failures: 0, then 1 min doubling to 1 h. */
export function lockoutDelaySeconds(failures: number): number {
  if (failures < LOCKOUT_FREE_ATTEMPTS) return 0;
  const doublings = failures - LOCKOUT_FREE_ATTEMPTS;
  const seconds = LOCKOUT_FIRST_WAIT_SECONDS * 2 ** Math.min(doublings, 20);
  return Math.min(seconds, LOCKOUT_MAX_WAIT_SECONDS);
}

/** A stored whole number, or 0 for a missing or corrupt value. */
function wholeNumber(raw: string | null): number {
  const value = Number(raw ?? 0);
  return Number.isSafeInteger(value) && value > 0 ? value : 0;
}

/** A stretch of time that opens at its first try and lasts a fixed time, under a name of its own. */
interface Window {
  id: string;
  start: number;
}

const parseWindow = (value: string): Window => ({
  id: value,
  start: wholeNumber(value.split('|')[0] ?? null),
});

/**
 * The window `key` is in, opened now when none is. `setIfAbsent` lets one of many callers open it,
 * and the others read it. Whatever is counted in a window is kept under the window's own id, so a
 * place given back after it has ended changes a count nobody reads again, never the next one.
 */
async function windowOf(
  store: KeyValue,
  key: string,
  seconds: number,
  now: () => number,
): Promise<Window> {
  // A second turn only when the window ends between the two calls.
  for (let turn = 0; turn < 3; turn += 1) {
    const open = await store.get(key);
    if (open !== null) return parseWindow(open);
    const mine = `${String(now())}|${newId()}`;
    if (await store.setIfAbsent(key, mine, seconds)) return parseWindow(mine);
  }
  throw new Error('no sign-in window could be opened');
}

const locked = (retryAfterSeconds: number, scope: 'pair' | 'account') =>
  new DomainError('rate_limited', 'too many failed attempts', {
    reason: 'account_locked',
    retryAfterSeconds,
    scope,
  });

/** A try's place, taken before its password is checked. Exactly one of the two ends it. */
export interface LockoutPlace {
  /** The password was wrong: the place stays taken, and the wait is worked out from now. */
  failed(): Promise<void>;
  /** The try ended for any other reason: it leaves nothing behind. */
  giveBack(): Promise<void>;
}

/**
 * Exponential lockout for one key on top of `KeyValue`. `take` gives a try its place before the
 * password is checked, in one atomic step of the store, or throws `rate_limited` with
 * `details.retryAfterSeconds`; `reset` starts the key afresh after a success.
 *
 * The places are numbered. The first five are free, so of any number of tries that arrive together
 * five are let through. The place after `n` failures (five or more) opens once the wait for `n`
 * has passed since the latest failure, and one try gets it, so after a wait one try is let through.
 * `setIfAbsent` hands a place to one try only, and `delIfValue` lets only its holder give it back.
 */
export function createLockout(store: KeyValue, now: () => number = Date.now) {
  const windowKey = (k: string) => `lockout:${k}`;
  return {
    async take(k: string): Promise<LockoutPlace> {
      const { id } = await windowOf(store, windowKey(k), LOCKOUT_COUNTER_TTL_SECONDS, now);
      const countKey = `lockout:${k}:${id}:count`;
      const lastKey = `lockout:${k}:${id}:last`;
      const placeKey = (n: number) => `lockout:${k}:${id}:place:${String(n)}`;
      const holder = newId();
      const take = async (n: number): Promise<LockoutPlace | undefined> => {
        if (!(await store.setIfAbsent(placeKey(n), holder, PLACE_SECONDS))) return undefined;
        return {
          // The latest failure is written before the count: a try that reads the new count reads
          // the new time with it, so it can never find the longer wait already over.
          failed: async () => {
            await store.set(lastKey, String(now()), LOCKOUT_COUNTER_TTL_SECONDS);
            await store.incr(countKey, LOCKOUT_COUNTER_TTL_SECONDS);
            await store.set(placeKey(n), 'failed', LOCKOUT_COUNTER_TTL_SECONDS);
          },
          giveBack: async () => {
            await store.delIfValue(placeKey(n), holder);
          },
        };
      };

      const failures = wholeNumber(await store.get(countKey));
      if (failures < LOCKOUT_FREE_ATTEMPTS) {
        for (let n = 1; n <= LOCKOUT_FREE_ATTEMPTS; n += 1) {
          const place = await take(n);
          if (place !== undefined) return place;
        }
        // All five are with tries that arrived at the same moment.
        throw locked(LOCKOUT_FIRST_WAIT_SECONDS, 'pair');
      }
      const last = wholeNumber(await store.get(lastKey));
      const left = Math.ceil((last + lockoutDelaySeconds(failures) * 1000 - now()) / 1000);
      if (left > 0) throw locked(left, 'pair');
      const place = await take(failures + 1);
      if (place !== undefined) return place;
      throw locked(lockoutDelaySeconds(failures + 1), 'pair');
    },
    async reset(k: string): Promise<void> {
      await store.del(windowKey(k));
    },
  };
}

export type Lockout = ReturnType<typeof createLockout>;

/** Every this many failures on one account, from any address, the owner is told by email. */
export const SIGN_IN_NOTICE_EVERY = 10;
/**
 * The account-wide cap (the owner's decision of 01-12-2026 on SR1-M3, ASVS 2.2.1): at most this
 * many wrong passwords from all addresses together reach one account within an hour, counted from
 * its first try; then every sign-in to it waits until that hour ends, whatever the address. Not a
 * workshop default: a security decision of the owner.
 */
export const SIGN_IN_ACCOUNT_CAP = { max: 50, windowSeconds: 60 * 60 } as const;
/** Clearing a lock moves the account to a new generation of pair keys; this outlives them. */
const GENERATION_TTL_SECONDS = 30 * 24 * 60 * 60;

/** A sign-in's place on both counts, taken before its password is checked. */
export interface SignInPlace {
  /** The password was wrong: the place stays counted. `notify`: the owner should be told. */
  failed(): Promise<{ notify: boolean }>;
  /** The password was right, or the try ended without an answer on it: nothing is counted. */
  giveBack(): Promise<void>;
}

/**
 * The sign-in lockout policy (docs/07-security.md §2, AUDIT M6). The exponential lock applies to
 * one account from one address, so one office address is not locked for everyone behind it by one
 * person's typos. Above it, the account-wide cap (`SIGN_IN_ACCOUNT_CAP`, SR1-M3) bounds the
 * guesses at one account from many addresses to 50 an hour; a sign-in that succeeds does not reset
 * it. The account-wide count of the day only escalates: every tenth failure tells the owner.
 * Per-address request caps bound what one address can try across accounts.
 *
 * A sign-in takes its place before its password is checked, so tries that arrive together cannot
 * all pass before the first is counted. The pair comes first, and the account's hour is touched
 * only by a try the pair lets through: a burst from one address takes five of the hour's places.
 *
 * A refusal by the cap carries `details.scope: 'account'`, so the audit row can tell it from the
 * pair lock; the person is answered the same either way.
 */
export function createSignInGuard(store: KeyValue, now: () => number = Date.now) {
  const lockout = createLockout(store, now);
  const cap = SIGN_IN_ACCOUNT_CAP;
  const account = (email: string) => email.trim().toLowerCase();
  const generationKey = (acct: string) => `signin-gen:${acct}`;
  const failuresKey = (acct: string) => `signin-fail:${acct}`;
  const hourKey = (acct: string) => `signin-hour:${acct}`;
  const hourCountKey = (acct: string, hour: Window) => `signin-hour:${acct}:${hour.id}:count`;

  /** Seconds until the account's hour ends. */
  const hourLeft = (hour: Window): number =>
    Math.max(1, Math.ceil((hour.start + cap.windowSeconds * 1000 - now()) / 1000));

  async function pairKey(acct: string, address: string | undefined): Promise<string> {
    const generation = (await store.get(generationKey(acct))) ?? '0';
    return `pair:${acct}:${generation}|${address ?? 'unknown'}`;
  }

  /**
   * Throws the pair's refusal, or the cap's when the account is capped as well, with the longer
   * of the two waits. It only reads the hour: a try the pair refuses takes no place in it.
   */
  async function refusePair(acct: string, refusal: unknown): Promise<never> {
    const wait = refusal instanceof DomainError ? refusal.details?.retryAfterSeconds : undefined;
    const open = typeof wait === 'number' ? await store.get(hourKey(acct)) : null;
    if (typeof wait === 'number' && open !== null) {
      const hour = parseWindow(open);
      if (wholeNumber(await store.get(hourCountKey(acct, hour))) >= cap.max) {
        throw locked(Math.max(wait, hourLeft(hour)), 'account');
      }
    }
    throw refusal;
  }

  /**
   * One of the hour's 50 places, or a refusal. The count holds every try let through and, for a
   * moment, each one being refused, so it never reads lower than the tries let through. It
   * outlives its hour by a place's own time: a try that reads the hour just before it ends, and
   * counts in it just after, still finds the hour's places taken, never a count started again.
   */
  async function takeHour(acct: string): Promise<{ giveBack(): Promise<void> }> {
    const hour = await windowOf(store, hourKey(acct), cap.windowSeconds, now);
    const countKey = hourCountKey(acct, hour);
    const countSeconds = cap.windowSeconds + PLACE_SECONDS;
    const giveBack = async () => {
      await store.incrBy(countKey, -1, countSeconds);
    };
    if ((await store.incr(countKey, countSeconds)) <= cap.max) return { giveBack };
    await giveBack();
    throw locked(hourLeft(hour), 'account');
  }

  return {
    /**
     * Gives a sign-in its place before its password is checked, or throws `rate_limited` while
     * this account is locked from this address, or capped from every address
     * (`details.scope: 'account'`), with the longer of the two waits.
     */
    async take(email: string, address: string | undefined): Promise<SignInPlace> {
      const acct = account(email);
      let pair: LockoutPlace;
      try {
        pair = await lockout.take(await pairKey(acct, address));
      } catch (error) {
        return refusePair(acct, error);
      }
      let hour: { giveBack(): Promise<void> };
      try {
        hour = await takeHour(acct);
      } catch (error) {
        await pair.giveBack();
        throw error;
      }
      return {
        failed: async () => {
          await pair.failed();
          const total = await store.incr(failuresKey(acct), LOCKOUT_COUNTER_TTL_SECONDS);
          return { notify: total % SIGN_IN_NOTICE_EVERY === 0 };
        },
        giveBack: async () => {
          await pair.giveBack();
          await hour.giveBack();
        },
      };
    },
    /**
     * A completed sign-in (after the second factor, where there is one). It leaves the hour's
     * count alone, so the cap bounds failures an hour whatever else happens.
     */
    async succeeded(email: string, address: string | undefined): Promise<void> {
      const acct = account(email);
      await lockout.reset(await pairKey(acct, address));
      await store.del(failuresKey(acct));
    },
    /** An administrator lifts every lock on the account, from every address, and its cap. */
    async clear(email: string): Promise<void> {
      const acct = account(email);
      await store.incr(generationKey(acct), GENERATION_TTL_SECONDS);
      await store.del(failuresKey(acct));
      await store.del(hourKey(acct));
    },
  };
}

export type SignInGuard = ReturnType<typeof createSignInGuard>;
