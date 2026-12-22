import {
  compareSemver,
  TOKEN_LIFETIMES,
  type MeResponse,
  type MobileTokenResponse,
} from '@shakti/contracts';
import { appVersion, phoneDetails, type PhoneDetails } from '../config';
import type { MessageKey } from '../i18n';
import { errorKey } from '../i18n';
import type { Api, ApiResult } from './api';
import { tokenStore, type KeptMinimum, type StoredPerson } from './token-store';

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
 * arrived, with the lifetime the server gives every access token, since a phone's clock may be
 * minutes away from the server's.
 */
export const REFRESH_BEFORE_EXPIRY_MS = 60 * 1000;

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

export type SignInOutcome = { ok: true } | { ok: false; error: MessageKey; needsCode: boolean };

/** The code given again: accepted, or why not, in the sign-in screen's words. */
export type CodeOutcome = { ok: true } | { ok: false; error: MessageKey };

export interface Biometrics {
  available(): Promise<boolean>;
  confirm(prompt: string): Promise<boolean>;
}

type Store = typeof tokenStore;

/** The bearer for a call, or why the phone has none: the reason its refresh was answered with. */
type Bearer = { ok: true; data: string } | Refusal;
type Refusal = Extract<ApiResult<never>, { ok: false }>;

export interface SessionOptions {
  /** The phone's clock, in milliseconds. */
  now?: () => number;
  /** The phone's model and Android version, sent with a sign-in so Team members can tell phones apart. */
  phone?: () => PhoneDetails;
}

export function createSession(api: Api, store: Store = tokenStore, options: SessionOptions = {}) {
  const now = options.now ?? (() => Date.now());
  const phone = options.phone ?? phoneDetails;
  let state: SessionState = { status: 'loading' };
  /** The access token in memory only, with the time on this phone's clock it stops being used. */
  let access: { token: string; useUntil: number } | undefined;
  let refreshing: Promise<Bearer> | undefined;
  let backgroundSince: number | undefined;
  /** True while the PIN or fingerprint is opening the app, which is when a due code is asked. */
  let opening = false;
  const listeners = new Set<() => void>();

  const keepAccess = (pair: MobileTokenResponse) => {
    access = {
      token: pair.accessToken,
      useUntil: now() + TOKEN_LIFETIMES.mobileAccess * 1000 - REFRESH_BEFORE_EXPIRY_MS,
    };
  };

  const setState = (next: SessionState) => {
    state = next;
    for (const listener of listeners) listener();
  };

  async function signOutHere(notice?: MessageKey): Promise<void> {
    access = undefined;
    await store.clear();
    setState(notice === undefined ? { status: 'signedOut' } : { status: 'signedOut', notice });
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
   * Acts on a refusal any call can give: the update gate, the end of the phone's sign-in, or
   * (SR1-M1) the code due again, asked once the PIN or fingerprint has opened the app; a phone
   * still locked is asked at its unlock, whose refresh hears the same answer.
   */
  async function refused(reason: string): Promise<boolean> {
    if (reason === CODE_DUE) {
      access = undefined;
      if (state.status === 'codeDue') return true;
      if (state.status !== 'locked' || opening) setState({ status: 'codeDue' });
      return true;
    }
    if (reason === 'app_update_required') {
      await gate();
      return true;
    }
    if (SIGNED_OUT.has(reason)) {
      await signOutHere(errorKey(reason));
      return true;
    }
    return false;
  }

  /** A new access token from the refresh token; one refresh at a time, however many ask. */
  function refresh(): Promise<Bearer> {
    refreshing ??= (async () => {
      try {
        const token = await store.refreshToken();
        if (token === null) return { ok: false, reason: 'unauthorized' };
        const answer = await api.refresh(token, await store.deviceId());
        if (!answer.ok) {
          await refused(answer.reason);
          return answer;
        }
        await store.saveRefreshToken(answer.data.refreshToken);
        keepAccess(answer.data);
        return { ok: true, data: answer.data.accessToken };
      } finally {
        refreshing = undefined;
      }
    })();
    return refreshing;
  }

  /** The access token while it has more than a minute left, else a new one. */
  function currentToken(): Promise<Bearer> {
    return access !== undefined && now() < access.useUntil
      ? Promise.resolve({ ok: true, data: access.token })
      : refresh();
  }

  /**
   * A bearer call with a token that has time left. A refusal with no reason (the token ended
   * sooner than this phone's clock said) is answered by one refresh and one more try before
   * anything else; only a second refusal signs the phone out. A call that never went, because the
   * phone has no token for it, answers why (`offline`, `second_factor_due`, `rate_limited` and the
   * rest), so only a reason that ends the sign-in ever signs the phone out.
   */
  async function withBearer<T>(
    send: (token: string) => Promise<ApiResult<T>>,
  ): Promise<ApiResult<T>> {
    const bearer = await currentToken();
    if (!bearer.ok) return bearer;
    const answer = await send(bearer.data);
    if (answer.ok || answer.reason !== 'unauthorized') return answer;
    access = undefined;
    const fresh = await refresh();
    return fresh.ok ? send(fresh.data) : fresh;
  }

  async function readMe(): Promise<MeResponse | 'offline' | 'refused'> {
    const answer = await withBearer((token) => api.me(token));
    if (answer.ok) return answer.data;
    if (await refused(answer.reason)) return 'refused';
    return 'offline';
  }

  /** After the PIN or fingerprint: the person and the version gate, or offline work. */
  async function opened(): Promise<void> {
    opening = true;
    let me: Awaited<ReturnType<typeof readMe>>;
    try {
      me = await readMe();
    } finally {
      opening = false;
    }
    if (me === 'refused') return;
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
      setState({
        status: 'ready',
        person: await store.person(),
        offline: true,
        ...(await newer()),
      });
      return;
    }
    // F5: `/me` names the versions exactly, so it may lower a kept minimum as well as raise it.
    await store.saveMinimum({ version: me.minimumAppVersion, known: true });
    await store.saveLatestVersion(me.latestAppVersion);
    if (compareSemver(appVersion(), me.minimumAppVersion) < 0) {
      setState({ status: 'updateRequired', minimum: me.minimumAppVersion });
      return;
    }
    const person = { name: me.principal.name, email: me.principal.email ?? '' };
    await store.savePerson(person);
    // F5: an alert's tap compares its person with this one; a phone signed in before F5 lacks it.
    await store.saveUserId(me.principal.id);
    setState({ status: 'ready', person, offline: false, ...(await newer()) });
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
      if ((await store.refreshToken()) === null) {
        setState({ status: 'signedOut' });
        return;
      }
      setState({ status: 'locked', hasPin: await store.hasPin() });
    },

    async signIn(email: string, password: string, totpCode?: string): Promise<SignInOutcome> {
      const answer = await api.signIn({
        email,
        password,
        ...(totpCode === undefined || totpCode === '' ? {} : { totpCode }),
        device: {
          deviceId: await store.deviceId(),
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
          error: errorKey(answer.reason),
          needsCode: answer.reason === 'totp_required' || answer.reason === 'totp_invalid',
        };
      }
      await store.clear();
      await store.saveRefreshToken(answer.data.refreshToken);
      await store.saveUserId(answer.data.userId);
      keepAccess(answer.data);
      setState({ status: 'locked', hasPin: false });
      return { ok: true };
    },

    /**
     * SR1-M1: the authenticator code given again, with the refresh token kept on the phone. Once
     * accepted the app opens as after the PIN, back where it was; the phone's unsent work is left
     * as it is throughout.
     */
    async giveCode(code: string): Promise<CodeOutcome> {
      const token = await store.refreshToken();
      if (token === null) {
        await signOutHere();
        return { ok: false, error: 'errors.unauthorized' };
      }
      const answer = await api.secondFactor(token, await store.deviceId(), code.trim());
      if (!answer.ok) {
        if (answer.reason === 'app_update_required' || SIGNED_OUT.has(answer.reason)) {
          await refused(answer.reason);
        }
        return { ok: false, error: errorKey(answer.reason) };
      }
      await store.saveRefreshToken(answer.data.refreshToken);
      keepAccess(answer.data);
      await opened();
      return { ok: true };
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
     * Signs this phone out at the server when it can, and here always. A token with little time
     * left is refreshed first, so the server's row is ended rather than the call refused.
     */
    async signOut(): Promise<void> {
      await withBearer((token) => api.revoke(token));
      await signOutHere();
    },

    /** The access token for a call: the one in memory while it has time left, else a new one. */
    accessToken: async (): Promise<string | undefined> => {
      const bearer = await currentToken();
      return bearer.ok ? bearer.data : undefined;
    },

    /** A bearer call made elsewhere (the sync engine), with the same refresh and one retry. */
    withBearer,

    /**
     * Acts on a refusal such a call gave: the update gate, or the end of the phone's sign-in;
     * answers whether it did.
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
      // SR1-M1: a code screen left open locks too; the unlock asks for the code again.
      if (state.status !== 'ready' && state.status !== 'codeDue') return;
      // F5: the access token is dropped with the lock; the unlock's `/me` fetches a new one.
      access = undefined;
      setState({ status: 'locked', hasPin: await store.hasPin() });
    },
  };
}

export type Session = ReturnType<typeof createSession>;
