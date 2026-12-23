import {
  compareSemver,
  TOKEN_LIFETIMES,
  type MeResponse,
  type MobileTokenResponse,
} from '@shakti/contracts';
import { appVersion, phoneDetails, type PhoneDetails } from '../config';
import type { MessageKey, MessageValues } from '../i18n';
import { errorKey } from '../i18n';
import type { LoopOutcome } from '../sync/loop';
import type { Api, ApiResult } from './api';
import { tokenStore, type KeptMinimum, type OwedSignOut, type StoredPerson } from './token-store';

/**
 * Where the app stands with the person (docs/03-roadmap-appendix/phase4.md §6.4): signed out, locked
 * behind the PIN or fingerprint, ready, asked for the authenticator code again (SR1-M1, every 12
 * hours for a person with an app), or held by the update gate. The controller is plain
 * TypeScript, so the screens and the tests share it; `SessionProvider` hands it to the screens.
 */
export type SessionState =
  | { status: 'loading' }
  | { status: 'signedOut'; notice?: MessageKey }
  | { status: 'locked'; hasPin: boolean }
  | {
      status: 'ready';
      /** Whose work the phone keeps from now on: the person's id, as the sign-in answered it. */
      userId: string;
      /** Their name and email, or null before the office has once answered `/me`. */
      person: StoredPerson | null;
      offline: boolean;
      /** F5: a newer version on the Play Store, as `/me` named it last; never blocks. */
      newerVersion?: string;
    }
  | { status: 'codeDue' }
  | { status: 'updateRequired'; minimum?: string };

/**
 * SR1-M1: the refresh's answer when the person's authenticator code is due again. The phone stays
 * signed in, its refresh token unspent, and asks for the code; it never ends the session.
 */
export const CODE_DUE = 'second_factor_due';

/** Wrong PINs before the phone is signed out. */
export const PIN_TRIES = 5;

/** Time in the background after which the app asks for the PIN or fingerprint again. */
export const LOCK_AFTER_BACKGROUND_MS = 5 * 60 * 1000;

/**
 * How long before its expiry the access token is replaced: a call made with a token about to end
 * would be refused on the way. The expiry is counted on the phone's own clock from when the token
 * was asked for, with the lifetime the server gives every access token, since a phone's clock may
 * be minutes away from the server's, and the answer may be long on its way.
 */
export const REFRESH_BEFORE_EXPIRY_MS = 60 * 1000;

/** How long a sign-in waits for the sign-out before it to reach the office. */
export const OWED_SIGN_OUT_WAIT_MS = 10 * 1000;

/**
 * Answers saying the office holds no sign-in the token can end: the phone need not tell it. Any
 * other refusal of a sign-out (no signal, the office's own trouble, the update gate) is tried again.
 */
const ENDED_AT_OFFICE = new Set(['refresh_expired', 'refresh_reused', 'device_revoked']);

/** Reasons that end the phone's sign-in: the person signs in again with their password. */
const SIGNED_OUT = new Set([
  'refresh_expired',
  'refresh_reused',
  'device_revoked',
  'account_suspended',
  'totp_setup_required',
  'unauthorized',
]);

/**
 * F5: the version just above `version` (its next patch): the least an `app_update_required`
 * answer that named no minimum can mean, kept so the gate holds offline after a restart.
 */
export function nextPatch(version: string): string {
  const [major = 0, minor = 0, patch = 0] = version.split('.').map((part) => Number(part) || 0);
  return `${String(major)}.${String(minor)}.${String(patch + 1)}`;
}

/** Whether a refusal is the session's to act on (the update gate, or signing the phone out). */
export function endsSession(reason: string): boolean {
  return reason === 'app_update_required' || SIGNED_OUT.has(reason);
}

/** Answers that do not say whether the code was accepted: none came, or the office failed on it. */
const MAYBE_ACCEPTED = new Set(['offline', 'unexpected', 'internal']);

/** What a refusal says on the screen: a sentence of the catalogue, with its values. */
export interface RefusalWords {
  error: MessageKey;
  values?: MessageValues;
}

/** The sentences that name the wait, in whole minutes, when the office gave one. */
const WAIT_SENTENCES: Readonly<Record<string, MessageKey>> = {
  account_locked: 'errors.account_locked_wait',
  rate_limited: 'errors.rate_limited_wait',
};

/** A refusal in the catalogue's words, with the wait the office gave rounded up to a minute. */
export function refusalWords(refusal: { reason: string; retryAfterMs?: number }): RefusalWords {
  const wait = WAIT_SENTENCES[refusal.reason];
  return wait === undefined || refusal.retryAfterMs === undefined
    ? { error: errorKey(refusal.reason) }
    : { error: wait, values: { minutes: Math.ceil(refusal.retryAfterMs / 60_000) } };
}

export type SignInOutcome = { ok: true } | ({ ok: false; needsCode: boolean } & RefusalWords);

/** The code given again: accepted, or why not, in the sign-in screen's words. */
export type CodeOutcome = { ok: true } | ({ ok: false } & RefusalWords);

export interface Biometrics {
  available(): Promise<boolean>;
  confirm(prompt: string): Promise<boolean>;
}

type Store = typeof tokenStore;

/** An access token, with the time on this phone's clock it stops being used. */
interface Access {
  token: string;
  useUntil: number;
}

/** The bearer for a call, or why the phone has none: the reason its refresh was answered with. */
type Bearer = { ok: true; data: Access } | Refusal;
type Refusal = Extract<ApiResult<never>, { ok: false }>;

/**
 * The sign-in a call was made under ended before its answer came (the person signed out, or
 * signed in again): the answer says nothing of the phone as it stands now, so nothing acts on it.
 */
const SIGN_IN_GONE: Refusal = { ok: false, reason: 'sign_in_gone' };

export interface SessionOptions {
  /** The phone's clock, in milliseconds. */
  now?: () => number;
  /** The phone's model and Android version, sent with a sign-in so Team members can tell phones apart. */
  phone?: () => PhoneDetails;
  /** Waits that many milliseconds. */
  pause?: (ms: number) => Promise<void>;
}

export function createSession(api: Api, store: Store = tokenStore, options: SessionOptions = {}) {
  const now = options.now ?? (() => Date.now());
  const phone = options.phone ?? phoneDetails;
  const pause =
    options.pause ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  let state: SessionState = { status: 'loading' };
  /** The access token, in memory only. */
  let access: Access | undefined;
  let refreshing: Promise<Bearer> | undefined;
  let backgroundSince: number | undefined;
  /**
   * While the PIN or fingerprint is opening the app, which is when a due code is asked: `closed` as
   * it stood then. An app that closed since needs them again, however late the opening ends.
   */
  let openingSince: number | undefined;
  /** The app opening once the code is no longer due; one at a time, however many ask. */
  let openingAfterCode: Promise<void> | undefined;
  /** The sign-out on its way to the office; one at a time, however many ask. */
  let sendingSignOut: Promise<LoopOutcome> | undefined;
  /** While the phone signs out and its store still holds the token: nothing uses it, or opens. */
  let leaving = false;
  /** The sign-out under way, or the last one: done once the store holds nothing of the person. */
  let signingOut: Promise<void> = Promise.resolve();
  /** The person's name and id on their way into the store; a sign-out empties it after them. */
  let keepingPerson: Promise<unknown> = Promise.resolve();
  /** An owed sign-out the phone's store refused to keep, for as long as the app is open. */
  let unwritten: OwedSignOut | undefined;
  /** Counts the phone's sign-ins and sign-outs, so a late answer is known for an earlier one's. */
  let signIn = 0;
  /** Counts the times the app closed (locked or signed out), so a late answer never opens it. */
  let closed = 0;
  const listeners = new Set<() => void>();

  /** Keeps the access token of a pair asked for at `askedAt`. */
  const keepAccess = (pair: MobileTokenResponse, askedAt: number): Access => {
    access = {
      token: pair.accessToken,
      useUntil: askedAt + TOKEN_LIFETIMES.mobileAccess * 1000 - REFRESH_BEFORE_EXPIRY_MS,
    };
    return access;
  };

  /** Whether the PIN or fingerprint is opening the app now, with nothing having closed it since. */
  const opening = () => openingSince === closed;

  const setState = (next: SessionState) => {
    state = next;
    for (const listener of listeners) listener();
  };

  /** When a refresh token asked for at `askedAt` ends, on this phone's clock. */
  const endOf = (askedAt: number) => askedAt + TOKEN_LIFETIMES.mobileRefresh * 1000;

  /**
   * Ends the sign-in on this phone. Unless the office ended it first, the office is owed the
   * sign-out: its token moves to where `sendOwedSignOut()` finds it before anything is removed, so
   * an app closed in between still signs out at its next start.
   */
  async function signOutHere(
    notice?: MessageKey,
    office: 'owed' | 'knows' = 'owed',
  ): Promise<void> {
    access = undefined;
    signIn += 1;
    closed += 1;
    leaving = true;
    const emptying = (async () => {
      try {
        if (office === 'owed') await oweSignOut();
        await keepingPerson.catch(() => undefined);
        await store.clear();
      } finally {
        leaving = false;
      }
    })();
    signingOut = emptying.catch(() => undefined);
    await emptying;
    setState(notice === undefined ? { status: 'signedOut' } : { status: 'signedOut', notice });
  }

  /**
   * Writes down that the office is owed a sign-out, with the token the phone holds. A phone that
   * cannot write it (it is full) signs out all the same, and tells the office while the app is open.
   */
  async function oweSignOut(): Promise<void> {
    const refreshToken = await store.refreshToken();
    if (refreshToken === null) return;
    await keepOwed({ refreshToken, until: (await store.refreshTokenEnds()) ?? endOf(now()) });
  }

  async function keepOwed(owed: OwedSignOut): Promise<void> {
    unwritten = undefined;
    try {
      await store.saveOwedSignOut(owed);
    } catch {
      unwritten = owed;
    }
  }

  /** The sign-out the office is owed, or null. */
  const owedSignOut = async (): Promise<OwedSignOut | null> =>
    (await store.owedSignOut()) ?? unwritten ?? null;

  /**
   * Keeps the refresh token of a pair that `from` was exchanged for, asked at `askedAt` under the
   * sign-in `at`; false when that sign-in ended meanwhile. The office then holds the new token as
   * the phone's own, so once the sign-out has written down what it owes, the new one takes the old
   * one's place there, and none is left behind.
   */
  async function keepRefreshToken(
    from: string,
    pair: MobileTokenResponse,
    at: number,
    askedAt: number,
  ): Promise<boolean> {
    const until = endOf(askedAt);
    if (signIn === at) {
      await store.saveRefreshToken(pair.refreshToken, until);
      if (signIn === at) return true;
      await signingOut;
      if ((await store.refreshToken()) === pair.refreshToken) await store.forgetRefreshToken();
    }
    await signingOut;
    if ((await owedSignOut())?.refreshToken === from) {
      await keepOwed({ refreshToken: pair.refreshToken, until });
    }
    return false;
  }

  /**
   * Tells the office of a sign-out it has not heard of, until it answers, and then forgets the
   * token. One that has ended by the phone's clock, which can be wrong or put right by years, is
   * sent too, and forgotten whatever the office says of it. The office ends only the sign-in whose
   * token this is, so one that arrives late, after someone else signed in on the phone, changes
   * nothing.
   */
  async function tellOffice(): Promise<LoopOutcome> {
    for (;;) {
      const owed = await owedSignOut();
      if (owed === null) return { kind: 'done' };
      const answer = await api.revoke(owed.refreshToken, await store.deviceId());
      // A refresh answered meanwhile put a newer token here: that one is sent as well.
      const held = await owedSignOut();
      if (held?.refreshToken !== owed.refreshToken) continue;
      if (!answer.ok && answer.reason === 'offline') return { kind: 'offline' };
      if (!answer.ok && !ENDED_AT_OFFICE.has(answer.reason) && now() < owed.until) {
        const { reason, retryAfterMs } = answer;
        return {
          kind: 'refused',
          reason,
          ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
        };
      }
      unwritten = undefined;
      await store.forgetOwedSignOut();
      return { kind: 'done' };
    }
  }

  function sendOwedSignOut(): Promise<LoopOutcome> {
    sendingSignOut ??= tellOffice().finally(() => {
      sendingSignOut = undefined;
    });
    return sendingSignOut;
  }

  /**
   * F5: the update gate, with the minimum kept on the phone: a kept minimum only rises here (an
   * answer that names none keeps at least the next patch above this app), so the gate holds after
   * a restart with no network; only `/me` may lower it.
   */
  async function gate(named?: string): Promise<void> {
    const kept = await store.keptMinimum();
    const floor = named ?? nextPatch(appVersion());
    const minimum: KeptMinimum =
      kept !== null && compareSemver(kept.version, floor) >= 0
        ? kept
        : { version: floor, known: named !== undefined };
    await store.saveMinimum(minimum);
    setState(
      minimum.known
        ? { status: 'updateRequired', minimum: minimum.version }
        : { status: 'updateRequired' },
    );
  }

  /**
   * SR1-M1: the code is due again, as a refresh just heard: asked once the PIN or fingerprint has
   * opened the app; a phone still locked is asked at its unlock, whose refresh hears the same.
   */
  function askForCode(): void {
    access = undefined;
    if (state.status === 'codeDue') return;
    if (state.status !== 'locked' || opening()) setState({ status: 'codeDue' });
  }

  /**
   * Acts on a refusal any call can give: the update gate, or the end of the phone's sign-in. A
   * code due again was acted on by the refresh that heard it, the only call that can: by the time
   * another caller passes the reason on, the code may already have been given.
   */
  async function refused(reason: string): Promise<boolean> {
    if (reason === CODE_DUE) return true;
    if (reason === 'app_update_required') {
      await gate();
      return true;
    }
    if (SIGNED_OUT.has(reason)) {
      // Already signed out: the sign-in screen keeps the reason it was given first.
      if (state.status !== 'signedOut') {
        await signOutHere(errorKey(reason), ENDED_AT_OFFICE.has(reason) ? 'knows' : 'owed');
      }
      return true;
    }
    return false;
  }

  /**
   * One rotation of the refresh token. The answer acts only while the phone still holds the token
   * it was sent with: one that comes after a sign-out changes nothing, and one that comes after
   * the code was accepted (which hands out a pair of its own) gives way to that pair.
   */
  async function rotate(): Promise<Bearer> {
    if (leaving) return SIGN_IN_GONE;
    const at = signIn;
    const token = await store.refreshToken();
    if (token === null) return { ok: false, reason: 'unauthorized' };
    const deviceId = await store.deviceId();
    // Read as someone signed in: their token is not for a call made before.
    if (signIn !== at) return SIGN_IN_GONE;
    const askedAt = now();
    const answer = await api.refresh(token, deviceId);
    const held = await store.refreshToken();
    if (signIn !== at || held === null) {
      if (answer.ok) await keepRefreshToken(token, answer.data, at, askedAt);
      return SIGN_IN_GONE;
    }
    if (held !== token) return freshAccess() ?? rotate();
    if (answer.ok) {
      if (!(await keepRefreshToken(token, answer.data, at, askedAt))) return SIGN_IN_GONE;
      return { ok: true, data: keepAccess(answer.data, askedAt) };
    }
    if (answer.reason === CODE_DUE) askForCode();
    else await refused(answer.reason);
    return answer;
  }

  /**
   * A new access token from the refresh token; one refresh at a time, however many ask. One that
   * succeeds while the code is asked for means the office has the code (its answer was lost on the
   * way) or asks for none any more, so the app opens (SR1-M1).
   */
  function refresh(): Promise<Bearer> {
    refreshing ??= (async () => {
      let bearer: Bearer;
      try {
        bearer = await rotate();
      } finally {
        refreshing = undefined;
      }
      if (bearer.ok) void openAfterCode();
      return bearer;
    })();
    return refreshing;
  }

  /** The access token in memory, while it has more than a minute left. */
  const freshAccess = (): Bearer | undefined =>
    access !== undefined && now() < access.useUntil ? { ok: true, data: access } : undefined;

  /** The access token while it has more than a minute left, else a new one. */
  const currentToken = (): Promise<Bearer> => {
    const fresh = freshAccess();
    return fresh === undefined ? refresh() : Promise.resolve(fresh);
  };

  /**
   * A bearer call with a token that has time left. A refusal with no reason (the token ended
   * sooner than this phone's clock said) is answered by one refresh and one more try before
   * anything else; only a second refusal signs the phone out. A token whose time ran out while the
   * call was on its way (the phone put the app to sleep) says nothing of the sign-in, so its
   * refusal never counts as the second. A call that never went, because the phone has no token for
   * it, answers why (`offline`, `second_factor_due`, `rate_limited` and the rest), so only a reason
   * that ends the sign-in ever signs the phone out.
   *
   * An answer that comes after the sign-in ended is for nobody here, unless `yesStands`: a push the
   * office took settles the person's own changes, which stay on the phone under them.
   */
  async function withBearer<T>(
    send: (token: string) => Promise<ApiResult<T>>,
    { yesStands = false, at = signIn }: { yesStands?: boolean; at?: number } = {},
  ): Promise<ApiResult<T>> {
    if (signIn !== at) return SIGN_IN_GONE;
    let bearer = await currentToken();
    for (let refreshed = false; ; refreshed = true) {
      if (!bearer.ok) return bearer;
      const answer = await send(bearer.data.token);
      if (signIn !== at) return answer.ok && yesStands ? answer : SIGN_IN_GONE;
      if (answer.ok) return answer;
      if (answer.reason !== 'unauthorized') return answer;
      if (refreshed && now() < bearer.data.useUntil) return answer;
      access = undefined;
      bearer = await refresh();
    }
  }

  async function readMe(): Promise<MeResponse | 'offline' | 'refused'> {
    const answer = await withBearer((token) => api.me(token));
    if (answer.ok) return answer.data;
    if (await refused(answer.reason)) return 'refused';
    return 'offline';
  }

  /** SR1-M1: opens the app from the code screen. */
  function openAfterCode(): Promise<void> {
    if (state.status !== 'codeDue') return Promise.resolve();
    openingAfterCode ??= opened().finally(() => {
      openingAfterCode = undefined;
    });
    return openingAfterCode;
  }

  /**
   * After the PIN or fingerprint, or the code: the person and the version gate, or offline work.
   * An app that was locked or signed out meanwhile, or is signing out, stays closed.
   */
  async function opened(): Promise<void> {
    if (leaving) return;
    const at = closed;
    openingSince = at;
    let me: Awaited<ReturnType<typeof readMe>>;
    try {
      me = await readMe();
    } finally {
      // Another opening, after a lock, may be under way by now.
      if (openingSince === at) openingSince = undefined;
    }
    if (me === 'refused' || closed !== at) return;
    if (me === 'offline') {
      // F5: offline, the minimum kept from the last answer still holds the gate.
      const kept = await store.keptMinimum();
      if (kept !== null && compareSemver(appVersion(), kept.version) < 0) {
        setState(
          kept.known
            ? { status: 'updateRequired', minimum: kept.version }
            : { status: 'updateRequired' },
        );
        return;
      }
      const userId = await store.userId();
      const known = await store.person();
      const offered = await newer();
      if (closed !== at) return;
      if (userId === null) {
        // Work kept now would be nobody's. Every sign-in keeps the id before its token, so this
        // is a store that lost it: the person signs in again.
        await signOutHere('errors.unauthorized');
        return;
      }
      setState({ status: 'ready', userId, person: known, offline: true, ...offered });
      return;
    }
    // F5: `/me` names the versions exactly, so it may lower a kept minimum as well as raise it.
    await store.saveMinimum({ version: me.minimumAppVersion, known: true });
    await store.saveLatestVersion(me.latestAppVersion);
    if (compareSemver(appVersion(), me.minimumAppVersion) < 0) {
      setState({ status: 'updateRequired', minimum: me.minimumAppVersion });
      return;
    }
    if (closed !== at) return;
    const person = { name: me.principal.name, email: me.principal.email ?? '' };
    keepingPerson = Promise.all([store.savePerson(person), store.saveUserId(me.principal.id)]);
    await keepingPerson;
    const offered = await newer();
    if (closed !== at) return;
    setState({
      status: 'ready',
      userId: me.principal.id,
      person,
      offline: false,
      ...offered,
    });
  }

  /** F5: the newer version on the Play Store, when the office named one above this app. */
  async function newer(): Promise<{ newerVersion?: string }> {
    const latest = await store.latestVersion();
    return latest !== null && compareSemver(appVersion(), latest) < 0
      ? { newerVersion: latest }
      : {};
  }

  return {
    getState: () => state,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async start(): Promise<void> {
      const token = await store.refreshToken();
      // A sign-in forgets the sign-out before it, so one still owed beside a token means the app
      // was closed while it signed out. It goes on from there, with the token the phone holds: a
      // refresh answered as it signed out may have replaced the one written down.
      const closedHalfway = token !== null && (await store.owedSignOut()) !== null;
      if (closedHalfway) await oweSignOut();
      if (closedHalfway || token === null) {
        // An app closed as it signed out can have left the PIN or the person's name behind.
        await store.clear();
        setState({ status: 'signedOut' });
        return;
      }
      setState({ status: 'locked', hasPin: await store.hasPin() });
    },

    async signIn(email: string, password: string, totpCode?: string): Promise<SignInOutcome> {
      const deviceId = await store.deviceId();
      // The sign-out before this sign-in goes first, unless the office is slow to answer it.
      if ((await owedSignOut()) !== null) {
        await Promise.race([
          sendOwedSignOut().catch(() => undefined),
          pause(OWED_SIGN_OUT_WAIT_MS),
        ]);
      }
      const askedAt = now();
      const answer = await api.signIn({
        email,
        password,
        ...(totpCode === undefined || totpCode === '' ? {} : { totpCode }),
        device: {
          deviceId,
          platform: 'android',
          ...phone(),
          appVersion: appVersion(),
        },
      });
      if (!answer.ok) {
        if (answer.reason === 'app_update_required') {
          await gate();
          return { ok: true };
        }
        return {
          ok: false,
          ...refusalWords(answer),
          needsCode: answer.reason === 'totp_required' || answer.reason === 'totp_invalid',
        };
      }
      signIn += 1;
      // The office ended the sign-in before this one as it took this one.
      unwritten = undefined;
      await store.forgetOwedSignOut();
      await store.clear();
      // Whose work it is comes first: no phone is signed in without knowing.
      await store.saveUserId(answer.data.userId);
      await store.saveRefreshToken(answer.data.refreshToken, endOf(askedAt));
      keepAccess(answer.data, askedAt);
      setState({ status: 'locked', hasPin: false });
      return { ok: true };
    },

    /**
     * SR1-M1: the authenticator code given again, with the refresh token kept on the phone. Once
     * accepted the app opens as after the PIN, back where it was; the phone's unsent work is left
     * as it is throughout. The answer acts only while the phone still holds the token it was sent
     * with, and a phone locked or signing out meanwhile keeps the new pair but stays closed.
     */
    async giveCode(code: string): Promise<CodeOutcome> {
      const at = signIn;
      const token = await store.refreshToken();
      if (token === null) {
        await signOutHere();
        return { ok: false, error: 'errors.unauthorized' };
      }
      const deviceId = await store.deviceId();
      const askedAt = now();
      const answer = await api.secondFactor(token, deviceId, code.trim());
      const held = await store.refreshToken();
      // Signed out, or opened by a refresh, meanwhile: the code screen is gone.
      if (signIn !== at || held !== token) {
        if (answer.ok && signIn !== at) await keepRefreshToken(token, answer.data, at, askedAt);
        return { ok: true };
      }
      if (answer.ok) {
        if (!(await keepRefreshToken(token, answer.data, at, askedAt))) return { ok: true };
        keepAccess(answer.data, askedAt);
        await openAfterCode();
        return { ok: true };
      }
      // An answer lost on the way may have been a yes: the refresh then hands out the same pair,
      // where the same code typed again would be a used one.
      if (MAYBE_ACCEPTED.has(answer.reason) && (await refresh()).ok) {
        await openAfterCode();
        return { ok: true };
      }
      await refused(answer.reason);
      // The sign-in screen's sentence for this names the email and password, which are not here.
      return answer.reason === 'validation_failed'
        ? { ok: false, error: 'codeAgain.sixDigits' }
        : { ok: false, ...refusalWords(answer) };
    },

    async choosePin(pin: string): Promise<void> {
      await store.savePin(pin);
      await opened();
    },

    /** The PIN typed; answers the tries left after a wrong one, or none when it opened. */
    async unlockWithPin(pin: string): Promise<{ triesLeft: number } | undefined> {
      if (await store.pinMatches(pin)) {
        await store.savePinTries(0);
        await opened();
        return undefined;
      }
      const tries = (await store.pinTries()) + 1;
      if (tries >= PIN_TRIES) {
        await signOutHere('unlock.tooManyTries');
        return { triesLeft: 0 };
      }
      await store.savePinTries(tries);
      return { triesLeft: PIN_TRIES - tries };
    },

    async unlockWithBiometric(biometrics: Biometrics, prompt: string): Promise<boolean> {
      if (!(await biometrics.confirm(prompt))) return false;
      await opened();
      return true;
    },

    /**
     * Signs this phone out at once, from any screen, and then tells the office. With no signal the
     * office hears later: `sendOwedSignOut()` is called again while the sign-in screen shows, at
     * the app's next start and before the next sign-in.
     */
    async signOut(): Promise<void> {
      await signOutHere();
      await sendOwedSignOut();
    },

    /** Sends the office a sign-out it has not heard of; `done` when it is owed none. */
    sendOwedSignOut,

    /** The access token for a call: the one in memory while it has time left, else a new one. */
    accessToken: async (): Promise<string | undefined> => {
      const bearer = await currentToken();
      return bearer.ok ? bearer.data.token : undefined;
    },

    /** A bearer call made elsewhere (the sync engine), with the same refresh and one retry. */
    withBearer,

    /**
     * `withBearer` for as long as this sign-in lasts: work begun for a person who then signed out
     * never goes on under the next person's token.
     */
    bearerOfThisSignIn() {
      const at = signIn;
      return <T>(
        send: (token: string) => Promise<ApiResult<T>>,
        options: { yesStands?: boolean } = {},
      ) => withBearer(send, { ...options, at });
    },

    /**
     * Acts on a refusal such a call gave: the update gate, or the end of the phone's sign-in;
     * answers whether the reason is the session's to act on.
     */
    refused,

    /** The app went to the background (React Native's `AppState`). */
    wentToBackground(): void {
      backgroundSince ??= now();
    },

    /** The app came back: after five minutes away, the PIN or fingerprint is asked again. */
    async cameToForeground(): Promise<void> {
      const since = backgroundSince;
      backgroundSince = undefined;
      if (since === undefined || now() - since < LOCK_AFTER_BACKGROUND_MS) return;
      // SR1-M1: a code screen left open locks too; the unlock asks for the code again. So does an
      // app still opening when it was left: its PIN was typed before the five minutes.
      if (state.status !== 'ready' && state.status !== 'codeDue' && !opening()) return;
      const at = signIn;
      const hasPin = await store.hasPin();
      // A phone being signed out just now holds no token, or shows the sign-in screen already.
      const signedIn = (await store.refreshToken()) !== null;
      if (signIn !== at || !signedIn || state.status === 'signedOut') return;
      // F5: the access token is dropped with the lock; the unlock's `/me` fetches a new one.
      access = undefined;
      closed += 1;
      setState({ status: 'locked', hasPin });
    },
  };
}

export type Session = ReturnType<typeof createSession>;
