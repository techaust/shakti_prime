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
import type { PhoneStores, Unsent } from './empty-phone';
import {
  tokenStore,
  type Emptying,
  type EndedSignIn,
  type KeptMinimum,
  type OwedSignOut,
  type StoredPerson,
  type TokenStore,
} from './token-store';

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

/** The office's answer to a sign-in on a phone it has ordered emptied: that comes first. */
const PHONE_TO_EMPTY = 'phone_to_empty';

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

/** Nobody signs in on a phone the office ordered emptied until nothing is left on it. */
const NOT_EMPTY_YET: SignInOutcome = {
  ok: false,
  needsCode: false,
  error: 'errors.phone_to_empty',
};

export interface Biometrics {
  available(): Promise<boolean>;
  confirm(prompt: string): Promise<boolean>;
}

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
  /**
   * What the phone keeps outside the secure store, for the day the office orders it emptied. With
   * none given it never says that it is empty.
   */
  stores?: PhoneStores;
}

/** A call the office did not take, as the loop reads it. */
const notTaken = ({ reason, retryAfterMs }: Refusal): LoopOutcome =>
  reason === 'offline'
    ? { kind: 'offline' }
    : { kind: 'refused', reason, ...(retryAfterMs === undefined ? {} : { retryAfterMs }) };

/** The most the office takes of a count. */
const MOST_COUNTED = 1_000_000;

export function createSession(
  api: Api,
  store: TokenStore = tokenStore,
  options: SessionOptions = {},
) {
  const { stores } = options;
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
  /** The wrong PINs since the right one that this run of the app knows of; none before the first. */
  let wrongPins: number | undefined;
  /** An ended sign-in the phone's store refused to keep, for as long as the app is open. */
  let unwritten: EndedSignIn | undefined;
  /** The ended sign-in on its way into the store; the next sign-in takes it out after that. */
  let keepingEnded: Promise<unknown> = Promise.resolve();
  /** The question to the office, and the word that the phone is empty, each one at a time. */
  let asking: Promise<LoopOutcome> | undefined;
  let telling: Promise<LoopOutcome> | undefined;
  /** The phone emptying itself; one at a time, however many heard the order. */
  let emptying: Promise<boolean> | undefined;
  /** What the phone is to empty itself from, while that is not done: what the store may refuse. */
  let unfinished: Emptying | undefined;
  /** Counts the times the phone was emptied, so a late answer is known for the phone as it was. */
  let timesEmptied = 0;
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
    // The phone is emptying itself, which signs it out as well.
    if (emptying !== undefined) {
      await emptying;
      return;
    }
    access = undefined;
    signIn += 1;
    closed += 1;
    leaving = true;
    const clearing = (async () => {
      try {
        await keepEndOfSignIn(office === 'knows');
        await keepingPerson.catch(() => undefined);
        await store.clear();
      } finally {
        leaving = false;
      }
    })();
    signingOut = clearing.catch(() => undefined);
    await clearing;
    setState(notice === undefined ? { status: 'signedOut' } : { status: 'signedOut', notice });
  }

  /**
   * Writes down that the sign-in ended, with the token the phone holds, and whether the office
   * `told` it so or is still to hear. A phone that cannot write it (it is full) signs out all the
   * same, and tells the office while the app is open.
   */
  async function keepEndOfSignIn(told: boolean): Promise<void> {
    const refreshToken = await store.refreshToken();
    if (refreshToken === null) return;
    const until = (await store.refreshTokenEnds()) ?? endOf(now());
    await keepEnded({ refreshToken, until, told });
  }

  async function keepEnded(ended: EndedSignIn): Promise<void> {
    unwritten = undefined;
    const keeping = store.saveEndedSignIn(ended);
    keepingEnded = keeping.catch(() => undefined);
    try {
      await keeping;
    } catch {
      unwritten = ended;
    }
  }

  /**
   * Tries an ended sign-in once more that the store refused: signing out has made room. Without it a
   * phone closed later has nothing to ask the office with. It stays in memory until it is kept.
   */
  async function keepEndedAgain(): Promise<void> {
    const ended = unwritten;
    if (ended === undefined) return;
    const keeping = store.saveEndedSignIn(ended);
    keepingEnded = keeping.catch(() => undefined);
    try {
      await keeping;
      if (unwritten === ended) unwritten = undefined;
    } catch {
      // Still no room: the next look tries again.
    }
  }

  /**
   * The wrong PINs typed so far: the higher of what the phone kept and what this run counted. A
   * phone with a PIN and no count refused one before the app was closed, so nobody knows how many
   * there were: the next wrong PIN is then the last.
   */
  async function triesSoFar(): Promise<number> {
    const kept = await store.pinTries();
    return Math.max(kept ?? (wrongPins === undefined ? PIN_TRIES - 1 : 0), wrongPins ?? 0);
  }

  /** Keeps the count, or at the least that there is one; false when the phone takes neither. */
  const keepTries = (tries: number): Promise<boolean> =>
    store
      .savePinTries(tries)
      .catch(() => store.forgetPinTries())
      .then(
        () => true,
        () => false,
      );

  /** The sign-in that ended here last, or null once someone has signed in. */
  const endedSignIn = async (): Promise<EndedSignIn | null> =>
    (await store.endedSignIn()) ?? unwritten ?? null;

  /** The sign-out the office is owed, or null. */
  const owedSignOut = async (): Promise<OwedSignOut | null> => {
    const ended = await endedSignIn();
    return ended === null || ended.told ? null : ended;
  };

  /**
   * Keeps the refresh token of a pair that `from` was exchanged for, asked at `askedAt` under the
   * sign-in `at`; false when that sign-in ended meanwhile. The office then holds the new token as
   * the phone's own, so once the sign-out has written down the token that ended, the new one takes
   * its place there, and none is left behind.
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
    const now = signIn;
    const ended = await endedSignIn();
    // Unless someone signed in as it was read: their sign-in is not the one that ended.
    if (signIn === now && ended?.refreshToken === from) {
      await keepEnded({ ...ended, refreshToken: pair.refreshToken, until });
    }
    return false;
  }

  /**
   * Tells the office of a sign-out it has not heard of, until it answers. One whose token has ended
   * by the phone's clock, which can be wrong or put right by years, is sent too, and counts as told
   * whatever the office says of it. The office ends only the sign-in whose token this is, so one
   * that arrives late, after someone else signed in on the phone, changes nothing. The token stays,
   * for `checkWithOffice()`, until someone signs in.
   */
  async function tellOffice(): Promise<LoopOutcome> {
    for (;;) {
      const owed = await owedSignOut();
      if (owed === null) return { kind: 'done' };
      const answer = await api.revoke(owed.refreshToken, await store.deviceId());
      const at = signIn;
      // A refresh answered meanwhile put a newer token here: that one is sent as well.
      const held = await owedSignOut();
      if (held?.refreshToken !== owed.refreshToken) continue;
      if (!answer.ok && answer.reason === 'offline') return { kind: 'offline' };
      if (!answer.ok && !ENDED_AT_OFFICE.has(answer.reason) && now() < owed.until) {
        return notTaken(answer);
      }
      // Someone signed in as it was read: it is forgotten already.
      if (signIn === at) await keepEnded({ ...held, told: true });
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
   * The phone empties itself, by the office's order (`empty-phone.ts`), and goes on from where an
   * earlier try or a closed app left off. Answers whether everything was found empty. Until then
   * nothing opens and nobody signs in; nothing under way writes anything any more.
   */
  function emptyHere(from: Pick<Emptying, 'refreshToken' | 'deviceId'> | Emptying) {
    emptying ??= emptyNow(from).finally(() => {
      emptying = undefined;
    });
    return emptying;
  }

  async function emptyNow(
    from: Pick<Emptying, 'refreshToken' | 'deviceId'> | Emptying,
  ): Promise<boolean> {
    leaving = true;
    try {
      const begun = 'empty' in from ? from : { ...from, ...(await unsentHere()), empty: false };
      // From here nothing opens, and what was under way ends: its answers are for nobody.
      unfinished = begun;
      access = undefined;
      unwritten = undefined;
      signIn += 1;
      closed += 1;
      const writtenDown = await store.beginEmptying(begun).then(
        () => true,
        () => false,
      );
      await signingOut;
      leaving = true;
      setState({ status: 'signedOut', notice: 'signIn.emptying' });
      const emptied = (await stores?.empty()) === true;
      // A full phone has room again now; it is not left without what the app would go on from.
      if (!writtenDown) await store.beginEmptying(begun);
      if (!(await store.empty()) || !emptied) {
        stores?.report();
        return false;
      }
      await store.emptied(begun);
      unfinished = undefined;
      timesEmptied += 1;
      leaving = false;
      setState({ status: 'signedOut', notice: 'signIn.emptied' });
      return true;
    } catch {
      stores?.report();
      return false;
    }
  }

  /** The phone emptying itself, or that has and the office is still to hear; null on any other. */
  const begunEmptying = async (): Promise<Emptying | null> =>
    unfinished ?? (await store.emptying());

  /** Finishes an emptying that was begun; false while the phone is not empty yet. */
  async function emptyFirst(): Promise<boolean> {
    if (emptying !== undefined) return emptying;
    const begun = await begunEmptying();
    return begun?.empty !== false || emptyHere(begun);
  }

  /** A sign-in the office refused, in the sign-in screen's words, or the update gate. */
  async function signInRefused(answer: Refusal): Promise<SignInOutcome> {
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

  /**
   * What had not reached the office. A store that cannot be read does not keep the phone full, and
   * the office hears that it was not counted.
   */
  async function unsentHere(): Promise<Unsent> {
    const counted = await stores?.unsent().catch(() => undefined);
    const most = (count: number | null | undefined) =>
      count == null ? null : Math.min(count, MOST_COUNTED);
    return { changes: most(counted?.changes), photos: most(counted?.photos) };
  }

  /** Says to the office that the phone is empty, until it answers; then there is nothing left. */
  function tellEmptied(): Promise<LoopOutcome> {
    telling ??= (async (): Promise<LoopOutcome> => {
      const begun = await store.emptying();
      if (begun?.empty !== true || begun.refreshToken === null) return { kind: 'done' };
      const { refreshToken, deviceId, changes, photos } = begun;
      const answer = await api.check(refreshToken, deviceId, { changes, photos });
      if (!answer.ok) return notTaken(answer);
      // Unless it was ordered emptied again meanwhile, as another installation.
      if ((await store.emptying())?.deviceId === deviceId) await store.forgetEmptying();
      return { kind: 'done' };
    })().finally(() => {
      telling = undefined;
    });
    return telling;
  }

  /**
   * Asks the office about this phone while nobody has it open: whether its sign-in has ended there,
   * and whether it is to empty itself. Each is acted on at once. A phone that never held a sign-in,
   * or nobody has signed in on since it was emptied, has nothing to ask with.
   */
  async function ask(): Promise<LoopOutcome> {
    if (unwritten !== undefined) await keepEndedAgain();
    const begun = await begunEmptying();
    if (begun?.empty === false && !(await emptyHere(begun))) return { kind: 'offline' };
    const told = await tellEmptied();
    if (told.kind !== 'done') return told;
    const at = signIn;
    const before = timesEmptied;
    const held = await store.refreshToken();
    const refreshToken = held ?? (await endedSignIn())?.refreshToken;
    if (refreshToken === undefined) return { kind: 'done' };
    const deviceId = await store.deviceId();
    const answer = await api.check(refreshToken, deviceId);
    if (!answer.ok) return notTaken(answer);
    await emptying;
    // Emptied meanwhile: the answer was for the installation as it was.
    if (timesEmptied !== before) return { kind: 'done' };
    // Someone signed in or out meanwhile. The office lets nobody in while its order stands, so this
    // one may be withdrawn, and the work here somebody's who has just begun: it is asked again.
    if (signIn !== at) return ask();
    if (answer.data.empty) {
      return (await emptyHere({ refreshToken, deviceId })) ? tellEmptied() : { kind: 'offline' };
    }
    if (answer.data.ended && held !== null) {
      await signOutHere('errors.device_revoked', 'knows');
    }
    return { kind: 'done' };
  }

  function checkWithOffice(): Promise<LoopOutcome> {
    asking ??= ask().finally(() => {
      asking = undefined;
    });
    return asking;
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
      // Before anything else: a phone emptying itself never opens, and asks for no PIN.
      // `checkWithOffice()` goes on with it while the sign-in screen shows.
      if ((await store.emptying())?.empty === false) {
        leaving = true;
        setState({ status: 'signedOut', notice: 'signIn.emptying' });
        return;
      }
      const token = await store.refreshToken();
      // A sign-in forgets the one that ended before it, so one still kept beside a token means the
      // app was closed while it signed out. It goes on from there, with the token the phone holds:
      // a refresh answered as it signed out may have replaced the one written down.
      const closedHalfway = token !== null && (await store.endedSignIn()) !== null;
      if (closedHalfway) await keepEndOfSignIn(false);
      if (closedHalfway || token === null) {
        // An app closed as it signed out can have left the PIN or the person's name behind.
        await store.clear();
        setState({ status: 'signedOut' });
        return;
      }
      setState({ status: 'locked', hasPin: await store.hasPin() });
    },

    /**
     * Signs the person in. A phone that is to empty itself does that first, whether it knows or
     * hears it as the answer, and sends the sign-in once more as a new installation.
     */
    async signIn(email: string, password: string, totpCode?: string): Promise<SignInOutcome> {
      for (let again = false; ; again = true) {
        if (!(await emptyFirst())) return NOT_EMPTY_YET;
        const before = timesEmptied;
        const deviceId = await store.deviceId();
        // What the office is still to hear of the phone goes first, unless it is slow to answer.
        if ((await owedSignOut()) !== null || (await store.emptying()) !== null) {
          await Promise.race([
            Promise.allSettled([sendOwedSignOut(), tellEmptied()]),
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
        // The order was heard as the sign-in was on its way.
        await emptying;
        if (!answer.ok && answer.reason === PHONE_TO_EMPTY && timesEmptied === before) {
          const refreshToken = (await endedSignIn())?.refreshToken ?? null;
          await emptyHere({ refreshToken, deviceId });
        }
        const phoneIsNew = timesEmptied !== before || unfinished !== undefined;
        if (phoneIsNew && !again) continue;
        if (!answer.ok || phoneIsNew) {
          return answer.ok ? NOT_EMPTY_YET : signInRefused(answer);
        }
        const at = (signIn += 1);
        // The office ended the sign-in before this one as it took this one.
        await keepingEnded;
        unwritten = undefined;
        await store.forgetEndedSignIn();
        await store.clear();
        // Whose work it is comes first: no phone is signed in without knowing.
        await store.saveUserId(answer.data.userId);
        await store.saveRefreshToken(answer.data.refreshToken, endOf(askedAt));
        // Ordered emptied as it was being kept: the sign-in screen stays.
        if (signIn !== at) return NOT_EMPTY_YET;
        keepAccess(answer.data, askedAt);
        setState({ status: 'locked', hasPin: false });
        return { ok: true };
      }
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
      if (leaving) return;
      await store.savePin(pin);
      wrongPins = 0;
      await opened();
    },

    /** The PIN typed; answers the tries left after a wrong one, or none when it opened. */
    async unlockWithPin(pin: string): Promise<{ triesLeft: number } | undefined> {
      // Being signed out or emptied, which takes the PIN away: it neither opens nor counts.
      if (leaving) return undefined;
      const at = signIn;
      const matches = await store.pinMatches(pin);
      const tries = matches ? 0 : (await triesSoFar()) + 1;
      // The same, begun as it was read.
      if (signIn !== at) return undefined;
      // Counted here first: a full phone gives nobody more tries, nor keeps its person out.
      wrongPins = tries;
      if (matches) {
        await store.savePinTries(0).catch(() => undefined);
        await opened();
        return undefined;
      }
      if (tries >= PIN_TRIES || !(await keepTries(tries))) {
        await signOutHere('unlock.tooManyTries');
        return { triesLeft: 0 };
      }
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

    /**
     * Asks the office whether this phone's sign-in has ended and whether it is to empty itself,
     * and does so; the sign-in, unlock and update screens ask again and again (`signed-out-work.ts`).
     */
    checkWithOffice,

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
      // Its sign-in ended already: the sign-in screen comes next, never the unlock.
      if (leaving) return;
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
