import { TOKEN_LIFETIMES, type MeResponse, type MobileTokenResponse } from '@shakti/contracts';
import * as SecureStore from 'expo-secure-store';
import type { Api, ApiResult } from '../auth/api';
import {
  CODE_DUE,
  createSession,
  LOCK_AFTER_BACKGROUND_MS,
  PIN_TRIES,
  type SessionState,
} from '../auth/session';
import type { PhoneStores, Unsent } from '../auth/empty-phone';
import { createTokenStore } from '../auth/token-store';
import { me, no, tokenPair } from './fake-api';

/**
 * One phone, one person and the office, played at random from a seed on a clock of their own, for
 * `src/auth/session-random.test.ts`. The session and the token store are the app's; the office
 * answers as its routes do (docs/06-api.md §3.1: the rotation and its 120 seconds, the 12 hours of
 * a code, a phone signed out, a reused token). Answers come late or not at all, and the phone's
 * secure store takes its time, so calls end in every order. The person does only what the screens
 * let them: a button waits while its own call runs, and a locked phone shows only its unlock. The
 * app is closed at any moment and started again from what the store holds, and while the sign-in
 * screen shows it tells the office of a sign-out it owes and asks whether it is to empty itself, as
 * `signed-out-work.ts` does. The office orders a phone emptied, and at times withdraws it; the
 * phone's other stores are a list of unsent work, and at times one of them will not go.
 *
 * One phone in eleven is full for days at a time and refuses the count of wrong PINs. Which, and when,
 * comes from numbers of its own, so that every other seed plays as it did before.
 *
 * Not played: the 30 days of a refresh token and the update gate.
 */

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const ACCESS_LIFETIME = TOKEN_LIFETIMES.mobileAccess * SECOND;
const RETRY_WINDOW = 120 * SECOND;
const CODE_LIFETIME = 12 * HOUR;

/** What the run watches for: each is a promise the session makes, broken. */
export type Problem =
  | 'opened with no PIN or fingerprint since it closed'
  | 'signed out though nobody asked and the office has it signed in'
  | 'no longer signed out though nobody signed in'
  | 'open again after Sign out ended'
  | 'the office ended a sign-in the phone still holds'
  | 'the office never heard of a sign-out'
  | 'something of the person is left on a phone signed out'
  | 'emptied though the office ordered nothing'
  | 'said to be empty with something still on it'
  | 'the office told of more or less than what went'
  | 'open while it is to empty itself'
  | 'its unlock shown though its sign-in had ended'
  | 'the office ordered it emptied and it never was'
  | 'open as somebody other than the person who signed in'
  | 'more wrong PINs taken than the rule allows'
  | 'a call ended in an error'
  | 'a call never ended'
  | 'nothing the person does opens the app';

export interface PhoneDay {
  problems: { problem: Problem; at: number }[];
  /** What happened, one line an event, with its time in milliseconds. */
  events: string[];
}

/** Numbers from 0 up to 1 that depend on the seed only (mulberry32). */
function numbersFrom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A clock that moves only from one waiting step to the next. */
function phoneClock() {
  let now = Date.parse('2026-12-01T04:00:00.000Z');
  let turn = 0;
  const waiting: { at: number; turn: number; go: () => void }[] = [];
  /** Lets every promise that can go on now do so. */
  const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
  return {
    now: () => now,
    wait: (ms: number) =>
      new Promise<void>((go) => {
        waiting.push({ at: now + ms, turn: (turn += 1), go });
      }),
    /** Runs every step due in the next `ms`; with none given, until nothing waits. */
    async pass(ms = Infinity): Promise<void> {
      const until = now + ms;
      for (;;) {
        await settle();
        waiting.sort((a, b) => a.at - b.at || a.turn - b.turn);
        const next = waiting[0];
        if (next === undefined || next.at > until) break;
        waiting.shift();
        now = Math.max(now, next.at);
        next.go();
      }
      if (until !== Infinity) now = until;
    },
  };
}

/** The number of the sign-in a refresh token belongs to. */
const signInOf = (token: string) => Number(token.split('-')[1]);

/** Who signed in: somebody else every time, so nobody's work is ever taken for another's. */
const personOf = (signIn: number) => `person-${String(signIn)}`;

/** An installation's row at the office since its latest sign-in. */
interface SignedIn {
  number: number;
  /** Whether the office waits for it to empty itself, and whether it ever ordered that. */
  toEmpty: boolean;
  ordered: boolean;
  /** The phone was told: the order can be taken back no more. */
  told: boolean;
  live: string;
  previous: string | undefined;
  rotatedAt: number;
  codeAt: number;
  ended: boolean;
}

/**
 * The office's side of the mobile routes, for a person with an authenticator app. `onSignOut` hears
 * the number of each sign-in that a sign-out ends, `onEmptied` what a phone says went with it.
 */
function createOffice(
  now: () => number,
  note: (event: string) => void,
  onSignOut: (signIn: number) => void,
  onEmptied: (said: Unsent) => void,
) {
  /** By installation: a phone that emptied itself comes back as another. */
  const rows = new Map<string, SignedIn>();
  /** The phone as it signed in last. */
  let row: SignedIn | undefined;
  let signIns = 0;
  let made = 0;
  const access = new Map<string, { signIn: number; until: number }>();
  const usedCodes = new Set<string>();

  const pairOf = (held: SignedIn): ApiResult<MobileTokenResponse> => {
    const accessToken = `access-${String((made += 1))}`;
    access.set(accessToken, { signIn: held.number, until: now() + ACCESS_LIFETIME });
    return {
      ok: true,
      data: { ...tokenPair(), accessToken, refreshToken: held.live, userId: personOf(held.number) },
    };
  };
  const rotate = (held: SignedIn): ApiResult<MobileTokenResponse> => {
    held.previous = held.live;
    held.live = `refresh-${String(held.number)}-${String((made += 1))}`;
    held.rotatedAt = now();
    return pairOf(held);
  };
  /** The row when the token is its live one, else the answer both token routes give. */
  const presented = (token: string, phone: string): SignedIn | ApiResult<MobileTokenResponse> => {
    const row = rows.get(phone);
    if (row === undefined || row.ended) return { ok: false, reason: 'device_revoked' };
    if (token === row.live) return row;
    if (token === row.previous && now() - row.rotatedAt <= RETRY_WINDOW) return pairOf(row);
    row.ended = true;
    note('the office ends the sign-in: a token used twice');
    return { ok: false, reason: 'refresh_reused' };
  };
  /** Why the office refuses a bearer call, or undefined when it takes it. */
  const refusedBearer = (token: string): ApiResult<never> | undefined => {
    const known = access.get(token);
    if (known === undefined || now() >= known.until) return { ok: false, reason: 'unauthorized' };
    return row === undefined || row.ended || known.signIn !== row.number
      ? { ok: false, reason: 'device_revoked' }
      : undefined;
  };

  return {
    /** The number of the sign-in the office has now, or undefined when the phone is signed out. */
    signedIn: () => (row === undefined || row.ended ? undefined : row.number),
    endPhone: () => {
      if (row !== undefined) row.ended = true;
    },
    /** The Phones screen's order, which signs the phone out as well, and its withdrawal. */
    orderEmpty: () => {
      if (row === undefined) return;
      row.ended = true;
      row.toEmpty = true;
      row.ordered = true;
    },
    withdraw: () => {
      if (row?.told === false) row.toEmpty = false;
    },
    everOrdered: (phone: string) => rows.get(phone)?.ordered === true,
    toEmpty: () => row?.toEmpty === true,
    /**
     * Ends no sign-in. The order is the installation's, whatever the token; that its sign-in has
     * ended, and that it is empty, hold only of the sign-in the token belongs to.
     */
    check(
      token: string,
      phone: string,
      emptied?: Unsent,
    ): ApiResult<{ ended: boolean; empty: boolean }> {
      const row = rows.get(phone);
      if (emptied !== undefined) onEmptied(emptied);
      if (row === undefined) return { ok: true, data: { ended: false, empty: false } };
      const own = signInOf(token) === row.number;
      if (own && emptied !== undefined) row.toEmpty = false;
      row.told ||= row.toEmpty;
      return { ok: true, data: { ended: own && row.ended, empty: row.toEmpty } };
    },
    signIn(phone: string): ApiResult<MobileTokenResponse> {
      const before = rows.get(phone);
      if (before?.toEmpty === true) {
        before.told = true;
        return { ok: false, reason: 'phone_to_empty' };
      }
      const number = (signIns += 1);
      row = {
        number,
        toEmpty: false,
        ordered: false,
        told: false,
        live: `refresh-${String(number)}-0`,
        previous: undefined,
        rotatedAt: 0,
        codeAt: now(),
        ended: false,
      };
      rows.set(phone, row);
      return pairOf(row);
    },
    refresh(token: string, phone: string): ApiResult<MobileTokenResponse> {
      const held = presented(token, phone);
      if ('ok' in held) return held;
      return now() - held.codeAt >= CODE_LIFETIME ? { ok: false, reason: CODE_DUE } : rotate(held);
    },
    secondFactor(token: string, phone: string, code: string): ApiResult<MobileTokenResponse> {
      const held = presented(token, phone);
      if ('ok' in held) return held;
      if (!code.startsWith('right') || usedCodes.has(code)) {
        return { ok: false, reason: 'totp_invalid' };
      }
      usedCodes.add(code);
      held.codeAt = now();
      return rotate(held);
    },
    me(token: string): ApiResult<MeResponse> {
      const refused = refusedBearer(token);
      if (refused !== undefined) return refused;
      const { principal, ...rest } = me();
      const id = personOf(access.get(token)?.signIn ?? 0);
      return { ok: true, data: { ...rest, principal: { ...principal, id } } };
    },
    /**
     * The phone's own refresh token ends its sign-in, one replaced long ago too, which gets the
     * refresh's answer; a token of another sign-in gets that answer and ends nothing.
     */
    revoke(token: string, phone: string): ApiResult<unknown> {
      const row = rows.get(phone);
      if (row === undefined || row.ended) return { ok: false, reason: 'device_revoked' };
      if (signInOf(token) !== row.number) return { ok: false, reason: 'refresh_reused' };
      const own =
        token === row.live || (token === row.previous && now() - row.rotatedAt <= RETRY_WINDOW);
      row.ended = true;
      onSignOut(row.number);
      return own ? { ok: true, data: {} } : { ok: false, reason: 'refresh_reused' };
    },
  };
}

/** What the person, the phone and the office can do next, the common ones named more than once. */
const ACTIONS = [
  ...['signIn', 'signIn', 'pin', 'pin', 'pin', 'pin', 'wrongPin', 'fingerprint', 'signOut'],
  ...['rightCode', 'rightCode', 'wrongCode', 'sync', 'sync', 'sync', 'sync'],
  ...['leave', 'comeBack', 'comeBack', 'officeEnds', 'signal', 'restart'],
  ...['work', 'work', 'officeOrders', 'officeWithdraws'],
] as const;
type Action = (typeof ACTIONS)[number];

/** How long until the next thing happens: at once, within the same call, or much later. */
const PAUSES = [
  ...[0, 1, 2, 5, 60, 300, SECOND, SECOND],
  ...[LOCK_AFTER_BACKGROUND_MS + MINUTE, 15 * MINUTE, 12 * HOUR],
];

/** The phones that are full at times: one in eleven, none of them a seed listed for a defect. */
const isFullAtTimes = (seed: number) => seed % 11 === 4;

const PIN = '2468';
const WRONG_PIN = '1111';
const STEPS = 60;

/** Plays one phone from its seed: 60 steps, then the person opens the app if they can. */
export async function playPhone(seed: number): Promise<PhoneDay> {
  const random = numbersFrom(seed);
  const oneOf = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)] as T;
  const upTo = (ms: number) => Math.floor(random() * ms);
  const clock = phoneClock();
  const events: string[] = [];
  const problems: PhoneDay['problems'] = [];
  const note = (event: string) => events.push(`${String(clock.now())} ${event}`);
  const broken = (problem: Problem, detail = '') => {
    problems.push({ problem, at: events.length });
    note(`BROKEN: ${problem} ${detail}`);
  };

  // The phone's secure store: each step takes a few milliseconds, in the order asked or not.
  const inOrder = random() < 0.6;
  const kept = new Map<string, string>();
  /** Counts the app's starts: nothing a closed app had under way ever happens. */
  let life = 0;
  const never = () => new Promise<never>(() => undefined);
  /** What a step of the app's start `mine` came to, or nothing once that app was closed. */
  const inLife =
    (mine: number) =>
    <V>(value: V): V | Promise<never> =>
      life === mine ? value : never();
  /** The sign-ins the phone has held a token of. */
  const held = new Set<number>();
  /** Those of them that ended on the phone: the office is to hear of each. */
  const owed = new Set<number>();
  let last: Promise<unknown> = Promise.resolve();
  const stored = <T>(run: () => T): Promise<T> => {
    const took = upTo(4);
    const alive = inLife(life);
    const step = (inOrder ? last : Promise.resolve())
      .then(() => clock.wait(took))
      .then(alive)
      .then(run);
    // A step the store refused holds up none that comes after it.
    last = isFullAtTimes(seed) ? step.catch(() => undefined) : step;
    const done = inOrder ? step : step.then((value) => clock.wait(upTo(3)).then(() => value));
    return done.then(alive);
  };
  /** What the phone keeps outside its secure store, and what an emptying found there. */
  const work = new Set<number>();
  let made = 0;
  let found: number | undefined;
  /** Cleared as the unsent work is counted: the store takes none after that (`empty-phone.ts`). */
  let takesWork = true;
  const stores: PhoneStores = {
    async unsent() {
      const alive = inLife(life);
      takesWork = false;
      await clock.wait(upTo(5)).then(alive);
      found = work.size;
      return { changes: work.size, photos: 0 };
    },
    async empty() {
      const alive = inLife(life);
      // An earlier try can have removed the installation's id; what the phone goes on from names it.
      const begun = JSON.parse(kept.get('shakti.emptying') ?? '{}') as { deviceId?: string };
      if (!office.everOrdered(begun.deviceId ?? '')) {
        broken('emptied though the office ordered nothing');
      }
      await clock.wait(upTo(300)).then(alive);
      // At times a file will not go, or Firebase is not reached.
      if (trouble && random() < 0.2) return false;
      if (work.size > 0 && work.size !== found) {
        broken('the office told of more or less than what went', String(work.size));
      }
      work.clear();
      takesWork = true;
      await clock.wait(upTo(300)).then(alive);
      return work.size === 0;
    },
    report: () => undefined,
  };
  const native = SecureStore as unknown as Record<
    'getItemAsync' | 'setItemAsync' | 'deleteItemAsync',
    jest.Mock
  >;
  jest.clearAllMocks();
  native.getItemAsync.mockImplementation((key: string) => stored(() => kept.get(key) ?? null));
  // A phone that fills up, and has room again (`isFullAtTimes`).
  const fills = numbersFrom(seed + 7_919);
  let full = false;
  const refuses = (key: string) => full && key === 'shakti.pin_tries' && kept.has('shakti.pin');
  native.setItemAsync.mockImplementation((key: string, value: string) =>
    stored(() => {
      if (refuses(key)) throw new Error('database or disk is full');
      kept.set(key, value);
      if (key === 'shakti.refresh_token') held.add(signInOf(value));
    }),
  );
  native.deleteItemAsync.mockImplementation((key: string) => stored(() => void kept.delete(key)));

  const onSignOut = (number: number) => {
    const held = kept.get('shakti.refresh_token');
    if (held !== undefined && signInOf(held) === number) {
      broken('the office ended a sign-in the phone still holds');
    }
  };
  const onEmptied = (said: Unsent) => {
    // Someone may have signed in since, as a new installation, and begun work.
    const since = kept.has('shakti.refresh_token') || kept.has('shakti.owed_sign_out');
    const left = [...kept.keys()].filter((key) => !/emptying$|device_id$|_version$/.test(key));
    if (!since && !busy.has('signIn') && (work.size > 0 || left.length > 0)) {
      broken('said to be empty with something still on it', String(left));
    }
    if (said.changes !== found) {
      broken('the office told of more or less than what went', String(said.changes));
    }
  };
  const office = createOffice(clock.now, note, onSignOut, onEmptied);
  let signal = true;
  /** Cleared for the last part of a run, where every call goes through at once. */
  let trouble = true;
  /** One way of a call: mostly quick, at times minutes, and rarely hours (an app put to sleep). */
  const oneWay = () => {
    const kind = trouble ? random() : 1;
    if (kind < 0.01) return clock.wait(upTo(13 * HOUR));
    return clock.wait(20 + upTo(kind < 0.1 ? 7 * MINUTE : 400));
  };
  const lost = () => trouble && random() < 0.08;
  async function call<T>(name: string, answer: () => ApiResult<T>): Promise<ApiResult<T>> {
    const alive = inLife(life);
    return alive(await callOffice(name, answer));
  }
  async function callOffice<T>(name: string, answer: () => ApiResult<T>): Promise<ApiResult<T>> {
    note(`${name}: sent`);
    await oneWay();
    if (!signal || lost()) {
      note(`${name}: lost on the way to the office`);
      return no('offline');
    }
    const answered = answer();
    note(`${name}: the office answers ${answered.ok ? 'yes' : answered.reason}`);
    await oneWay();
    if (lost()) {
      note(`${name}: its answer is lost`);
      return no('offline');
    }
    note(`${name}: heard`);
    return answered;
  }

  /** The number of the sign-in this phone holds, once its answer was heard. */
  let holds: number | undefined;
  const api = {
    signIn: async ({ device }: { device: { deviceId: string } }) => {
      const answer = await call('sign in', () => office.signIn(device.deviceId));
      if (answer.ok) holds = signInOf(answer.data.refreshToken);
      return answer;
    },
    refresh: (token: string, phone: string) =>
      call(`refresh ${token}`, () => office.refresh(token, phone)),
    secondFactor: (token: string, phone: string, code: string) =>
      call(`code with ${token}`, () => office.secondFactor(token, phone, code)),
    me: (token: string) => call(`me ${token}`, () => office.me(token)),
    revoke: (token: string, phone: string) =>
      call(`sign out ${token}`, () => office.revoke(token, phone)),
    check: (token: string, phone: string, emptied?: Unsent) =>
      call(`${emptied === undefined ? 'ask' : 'emptied'} ${token}`, () =>
        office.check(token, phone, emptied),
      ),
  };
  const startApp = () => {
    const alive = inLife(life);
    return createSession(api as unknown as Api, createTokenStore(), {
      now: clock.now,
      stores,
      pause: (ms) => clock.wait(ms).then(alive),
    });
  };
  let session = startApp();
  const status = () => session.getState().status;

  let taps = 0;
  /** The tap that last proved the person, and the one that last closed the app. */
  let provenAt = -1;
  let closedAt = 0;
  let cameBackAt = 0;
  let wrongPins = 0;
  /** Those of them the app said were wrong. */
  let answered = 0;
  let away = false;
  let codes = 0;
  /** The sign-ins the person asked to end, and those whose Sign out has ended. */
  const asked = new Set<number>();
  const left = new Set<number>();
  /** The buttons whose call still runs; a screen that comes up again starts with none. */
  const busy = new Set<'signIn' | 'unlock' | 'fingerprint' | 'code' | 'signOut'>();

  /** The screen a state shows: the unlock screen starts again once a PIN has been chosen. */
  const screenOf = (state: SessionState) =>
    state.status === 'locked' ? `locked ${String(state.hasPin)}` : state.status;
  let screen = screenOf(session.getState());
  let screens = 0;

  let before = status();
  /** What the sign-in, unlock and update screens do at once and again and again. */
  const officeLoop = () => {
    if (status() === 'signedOut') track(session.sendOwedSignOut());
    track(session.checkWithOffice());
  };
  const watch = () => {
    const after = status();
    note(`the app is ${after}, was ${before}`);
    if (after === 'signedOut') {
      closedAt = taps += 1;
      const live = holds !== undefined && office.signedIn() === holds;
      // Whoever ended it, by any button or by wrong PINs, the office is to hear.
      if (holds !== undefined && held.has(holds)) owed.add(holds);
      // A full phone closed after a wrong PIN allows one more: never more tries, at times fewer.
      const tooMany = wrongPins >= (isFullAtTimes(seed) ? 1 : PIN_TRIES);
      if (live && !asked.has(holds ?? 0) && !tooMany && before !== 'loading') {
        broken('signed out though nobody asked and the office has it signed in');
      }
    } else if (before === 'signedOut' && !busy.has('signIn')) {
      broken('no longer signed out though nobody signed in');
    }
    if (after !== 'signedOut' && kept.get('shakti.emptying')?.includes('"empty":false') === true) {
      broken('open while it is to empty itself');
    }
    if (after === 'locked' && kept.has('shakti.owed_sign_out')) {
      broken('its unlock shown though its sign-in had ended');
    }
    if (after === 'locked' && before !== 'signedOut') closedAt = cameBackAt;
    if (after === 'ready' || after === 'codeDue') {
      if (provenAt < closedAt) broken('opened with no PIN or fingerprint since it closed');
      if (left.has(holds ?? 0)) broken('open again after Sign out ended');
    }
    const now = session.getState();
    if (now.status === 'ready' && now.userId !== personOf(holds ?? 0)) {
      broken('open as somebody other than the person who signed in', now.userId);
    }
    // Another screen comes up: its buttons wait for nothing.
    if (screenOf(session.getState()) !== screen) {
      screen = screenOf(session.getState());
      screens += 1;
      busy.clear();
    }
    const same = before === after;
    before = after;
    // Its loop starts as the screen comes up, not as its words change.
    if (!same && (after === 'signedOut' || after === 'locked')) officeLoop();
  };
  session.subscribe(watch);

  let running = 0;
  const track = (work: Promise<unknown>, done: () => void = () => undefined) => {
    const mine = life;
    running += 1;
    void work
      .catch((error: unknown) => {
        broken('a call ended in an error', String(error));
      })
      .then(() => {
        if (life !== mine) return;
        running -= 1;
        done();
      });
  };
  /** A button that waits while its own call runs, on the screen it was pressed on. */
  const press = (
    button: 'signIn' | 'unlock' | 'fingerprint' | 'code' | 'signOut',
    work: () => Promise<unknown>,
  ) => {
    const pressedOn = screens;
    busy.add(button);
    track(work(), () => {
      if (screens === pressedOn) busy.delete(button);
    });
  };

  /** Whether the person, the phone or the office can do it now; when so, it is under way. */
  function act(action: Action): boolean {
    const state = session.getState();
    const unlocking = state.status === 'locked' && !away && !busy.has('unlock');
    const onCode = state.status === 'codeDue' && !away && !busy.has('code') && !busy.has('signOut');
    const start = (work: () => void) => {
      note(action);
      taps += 1;
      work();
      return true;
    };
    switch (action) {
      case 'signIn':
        if (state.status !== 'signedOut' || away || busy.has('signIn')) return false;
        return start(() => {
          wrongPins = answered = 0;
          press('signIn', () => session.signIn('asha@shakti.test', 'monsoon pump 2026 river'));
        });
      case 'pin':
        if (!unlocking) return false;
        return start(() => {
          provenAt = taps;
          wrongPins = answered = 0;
          press('unlock', () =>
            state.hasPin ? session.unlockWithPin(PIN) : session.choosePin(PIN),
          );
        });
      case 'wrongPin':
        if (!unlocking || !state.hasPin) return false;
        return start(() => {
          wrongPins += 1;
          press('unlock', async () => {
            // One the app was closed under, before it answered, told nobody anything.
            if ((await session.unlockWithPin(WRONG_PIN)) === undefined) return;
            answered += 1;
            if (answered > PIN_TRIES) broken('more wrong PINs taken than the rule allows');
          });
        });
      case 'fingerprint':
        if (state.status !== 'locked' || !state.hasPin || away || busy.has('fingerprint')) {
          return false;
        }
        return start(() => {
          const alive = inLife(life);
          const confirm = async () => {
            await clock.wait(upTo(2 * SECOND)).then(alive);
            // The phone's own prompt goes when the app is left or another screen comes up.
            const now = session.getState();
            if (away || now.status !== 'locked' || !now.hasPin) return false;
            provenAt = taps += 1;
            return true;
          };
          press('fingerprint', () =>
            session.unlockWithBiometric({ available: () => Promise.resolve(true), confirm }, ''),
          );
        });
      case 'rightCode':
      case 'wrongCode':
        if (!onCode) return false;
        return start(() => {
          const code = `${action === 'rightCode' ? 'right' : 'wrong'}${String((codes += 1))}`;
          press('code', () => session.giveCode(code));
        });
      case 'signOut':
        if (!onCode && (state.status !== 'ready' || away || busy.has('signOut'))) return false;
        return start(() => {
          const ending = holds ?? 0;
          asked.add(ending);
          press('signOut', () => session.signOut().then(() => left.add(ending)));
        });
      case 'sync':
        if (state.status === 'signedOut' || state.status === 'locked') return start(officeLoop);
        if (state.status !== 'ready' && state.status !== 'codeDue') return false;
        return start(() => {
          track(
            session
              .withBearer((token) => api.me(token))
              .then((answer) => (answer.ok ? true : session.refused(answer.reason))),
          );
        });
      case 'leave':
        return start(() => {
          away = true;
          session.wentToBackground();
        });
      case 'comeBack':
        return start(() => {
          away = false;
          cameBackAt = taps;
          track(session.cameToForeground());
        });
      case 'work':
        return (
          state.status === 'ready' &&
          start(() => {
            if (takesWork) work.add((made += 1));
          })
        );
      case 'officeOrders':
        return random() < 0.2 && start(office.orderEmpty);
      case 'officeWithdraws':
        return office.toEmpty() && start(office.withdraw);
      case 'officeEnds':
        return random() < 0.3 && start(office.endPhone);
      case 'restart':
        return start(() => {
          life += 1;
          last = Promise.resolve();
          running = 0;
          busy.clear();
          screens += 1;
          away = false;
          closedAt = taps;
          takesWork = true;
          session = startApp();
          before = 'loading';
          screen = screenOf(session.getState());
          session.subscribe(watch);
          track(session.start());
        });
      case 'signal':
        return start(() => {
          signal = !signal;
        });
    }
  }

  track(session.start());
  await clock.pass(SECOND);
  // One phone in three begins open, with its code due.
  if (seed % 3 === 0) {
    act('signIn');
    await clock.pass(HOUR);
    act('pin');
    await clock.pass(12 * HOUR);
    act('sync');
    await clock.pass(oneOf([2 * SECOND, 20 * MINUTE]));
  }
  const next = async () => {
    const drawn = oneOf(ACTIONS);
    // While it is full its PIN is mostly not known, as in a finder's hands.
    const action = full && drawn === 'pin' && fills() < 0.8 ? 'wrongPin' : drawn;
    // A closed app takes what it had under way with it, once each part waits for something.
    if (action === 'restart') await clock.pass(0);
    act(action);
  };
  /** The token found on the signed-out phone after the last pause: its next look would mend it. */
  let tokenLeft: string | undefined;
  for (let step = 0; step < STEPS; step += 1) {
    if (isFullAtTimes(seed) && fills() < 0.1) full = !full;
    await next();
    if (random() < 0.4) await next();
    const pause = oneOf(PAUSES);
    await clock.pass(pause);
    // Long enough for every step of a sign-out, so a token still there was left behind.
    if (pause < SECOND) continue;
    const emptyingYet = kept.get('shakti.emptying')?.includes('"empty":false') === true;
    const quiet = status() === 'signedOut' && !busy.has('signIn') && !emptyingYet;
    const token = quiet ? kept.get('shakti.refresh_token') : undefined;
    if (token !== undefined && token === tokenLeft) {
      broken('something of the person is left on a phone signed out', 'its token');
    }
    tokenLeft = token;
  }

  // Every late answer comes in; then, with a good signal, the person opens the app.
  signal = true;
  trouble = false;
  full = false;
  await clock.pass();
  if (running > 0) broken('a call never ended', String(running));
  note('from here every call goes through');
  act('comeBack');
  await clock.pass();
  if (status() === 'signedOut') {
    act('sync');
    await clock.pass();
    const live = office.signedIn();
    if (live !== undefined && owed.has(live)) {
      broken('the office never heard of a sign-out', String(live));
    }
    // The token of the sign-in that ended stays, told, to ask the office with.
    const told = kept.get('shakti.owed_sign_out')?.includes('"told":true') === true;
    const left = [...kept.keys()].filter(
      (key) => !/device_id$|_version$/.test(key) && !(told && key === 'shakti.owed_sign_out'),
    );
    if (left.length > 0) {
      broken('something of the person is left on a phone signed out', String(left));
    }
  }
  const toOpen = {
    signedOut: 'signIn',
    locked: 'pin',
    codeDue: 'rightCode',
    ready: 'sync',
  } as const;
  for (let step = 0; step < 8; step += 1) {
    const now = status();
    if (now in toOpen) act(toOpen[now as keyof typeof toOpen]);
    await clock.pass();
  }
  if (office.toEmpty()) broken('the office ordered it emptied and it never was');
  if (status() !== 'ready') broken('nothing the person does opens the app', status());
  return { problems, events };
}
