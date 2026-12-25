import type { ActionResult } from '../../actions/result';
import { settle } from './settle';
import { lookIfChanged } from './opened-for';
import { sentWith, type CommandFailure } from './use-command';

/** How long a press is kept on the page before it is sent. */
export const HOLD_MS = 10_000;

/** How long leaving the page waits for an answer before the person is asked. */
export const LEAVE_WAIT_MS = 10_000;

/**
 * One press: what it was for, the key it is sent with, the companies the screen was opened for,
 * and when the person pressed. The key goes with `input` alone, so the time stays out of `input`: a
 * screen reads it from `pressedAt`. An action takes the key and the companies as `heldWith()`.
 */
export interface HeldAction<I> {
  input: I;
  key: string;
  openedFor: readonly number[];
  pressedAt: Date;
}

/** What an action takes beside the details of a held press. */
export const heldWith = ({ key, openedFor }: HeldAction<unknown>) => sentWith(key, openedFor);

export interface HoldOptions<I, T> {
  /**
   * The action that exists already, called once with the press: its input, its key and the time it
   * was made, also when it goes again later.
   */
  send: (press: HeldAction<I>) => Promise<ActionResult<T>>;
  onSent: (action: HeldAction<I>, data: T) => void;
  /** The press back, with its input and key; `gone` when the page that held it has been left. */
  onRefused: (action: HeldAction<I>, failure: CommandFailure, page: { gone: boolean }) => void;
  /**
   * The person signs out or changes the company, and what the page held did not go through, or has
   * no answer yet. The screen asks, saying what stays undone, and calls `leave` if they go all the
   * same: a way out is never closed by a lost signal.
   */
  onLeaving: (unsent: readonly HeldAction<I>[], leave: () => void) => void;
}

/** What the page shows of the hold. A new object for each change, so React sees it. */
export interface HoldView<I> {
  held: HeldAction<I> | null;
  /** Sent, with no answer yet. */
  sending: readonly HeldAction<I>[];
  /** When the held press goes, in the time of `Date.now()`; null while the clock stands still. */
  endsAt: number | null;
  /** The person is on the way out, and the page waits for the last answers first. */
  leaving: boolean;
}

/** The clock of a hold; the tests hand in one of their own. */
export interface HoldClock {
  now: () => number;
  /** Runs `then` after `ms`; answers what stops it. */
  after: (ms: number, then: () => void) => () => void;
}

/** What a hold needs of the browser's page; the tests hand in one of their own. */
export interface HoldPage {
  /** True while the person sees another tab, or the phone is locked. */
  hidden: () => boolean;
  /**
   * Tells when the page is hidden or put away, and when it is about to close; the browser asks its
   * own question before closing when `closing` answers true. `leaving` tells of a sign-out or a
   * change of company, which waits until `leave` is called. Answers what stops the telling.
   */
  watch: (told: {
    hidden: () => void;
    closing: () => boolean;
    leaving: (leave: () => void) => void;
  }) => () => void;
  /** Goes to sign-in, and back to this page afterwards. */
  signIn: () => void;
}

/** What keeps the clock still: each has to go before it runs again. */
type PausedBy = 'pointer' | 'keyboard';

/** Puts an object's fields in one order as it is written out; a list keeps its own. */
function inOrder(_field: string, value: unknown): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/**
 * The same details as before, in any order of their fields, so the same key: an answer that got
 * lost may have been saved. What cannot be compared as text (a file, a map) counts as the same;
 * under one key the server then refuses other details, and nothing is saved twice.
 */
function sameInput(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  try {
    return JSON.stringify(a, inOrder) === JSON.stringify(b, inOrder);
  } catch {
    return false;
  }
}

/**
 * Keeps a press on the page for ten seconds, then sends it once, by the action that exists.
 * Nothing is ever taken back: Undo means it was never sent. The rules stand here apart from React,
 * with the clock and the page handed in, so they are tested without a browser; `useHeld()` is this
 * for the life of a page.
 *
 * A press goes when its ten seconds end, when another is held, when the page is left, hidden or
 * closed. A sign-out and a change of company wait for its answer, since after them it would be
 * refused. Each way out takes it from `held` before it calls the action, so two at the same moment
 * send it once. On a page that closes, the browser may drop the call: a screen says "sent" only
 * after the answer.
 */
export function createHold<I, T>(
  first: HoldOptions<I, T>,
  clock: HoldClock,
  page: HoldPage,
  newKey: () => string,
  /** The companies the screen was opened for (`useOpenedFor()`); a press keeps them with its key. */
  openedFor: readonly number[] = [],
) {
  let options = first;
  let view: HoldView<I> = { held: null, sending: [], endsAt: null, leaving: false };
  let gone = false;
  let failures = 0;
  /** The sign-in has ended: the person signs in once every press on its way has its answer. */
  let signIn = false;
  /** What was left of the ten seconds when the clock last stood still or started. */
  let left = HOLD_MS;
  const paused = new Set<PausedBy>();
  let stopClock: (() => void) | undefined;
  let stopWatching: (() => void) | undefined;
  /** What the person asked for, once the last answers are here; the latest one asked for. */
  let wayOut: (() => void) | undefined;
  /** What was refused since they asked. */
  let refused: HeldAction<I>[] = [];
  let stopWaiting: (() => void) | undefined;
  const readers = new Set<() => void>();

  /** The page is watched only while a press could be lost: a closing listener costs the back cache. */
  function change(next: Partial<HoldView<I>>): void {
    view = { ...view, ...next };
    const atRisk = view.held !== null || view.sending.length > 0;
    if (atRisk) {
      stopWatching ??= page.watch({
        hidden: sendHeld,
        closing: () => {
          sendHeld();
          return view.sending.length > 0;
        },
        leaving,
      });
    } else {
      stopWatching?.();
      stopWatching = undefined;
    }
    for (const read of readers) read();
  }

  function haltClock(): void {
    stopClock?.();
    stopClock = undefined;
  }

  /** Starts the clock with what is left, and answers when it ends. */
  function runClock(): number {
    haltClock();
    stopClock = clock.after(left, sendHeld);
    return clock.now() + left;
  }

  function sendHeld(): void {
    const action = view.held;
    if (action === null) return;
    haltClock();
    paused.clear();
    change({ held: null, endsAt: null, sending: [...view.sending, action] });
    void answer(action);
  }

  /** Sends what is held, and leaves once every answer has come; asks first when one does not. */
  function leaving(leave: () => void): void {
    const waiting = wayOut !== undefined;
    wayOut = leave;
    if (waiting) return;
    refused = [];
    stopWaiting = clock.after(LEAVE_WAIT_MS, endWait);
    change({ leaving: true });
    sendHeld();
    if (view.sending.length === 0) endWait();
  }

  function endWait(): void {
    const leave = wayOut;
    if (leave === undefined) return;
    stopWaiting?.();
    wayOut = undefined;
    const unsent = [...refused, ...view.sending];
    change({ leaving: false });
    if (unsent.length === 0) leave();
    else options.onLeaving(unsent, leave);
  }

  async function answer(action: HeldAction<I>): Promise<void> {
    // Called before anything is waited for: a page that is closing gives no second chance.
    const result = await settle(() => options.send(action));
    change({ sending: view.sending.filter((other) => other !== action) });
    if (result.ok) {
      refused = refused.filter((other) => other.key !== action.key);
      options.onSent(action, result.data);
    } else {
      failures += 1;
      if (wayOut !== undefined) refused.push(action);
      const { error, reference, field } = result;
      options.onRefused(action, { error, reference, field, attempt: failures }, { gone });
      lookIfChanged(error);
      signIn ||= error === 'unauthorized';
      // The press still held is refused too: the screen is told of it before the page goes.
      if (signIn) sendHeld();
    }
    if (view.sending.length > 0) return;
    if (!signIn) {
      endWait();
      return;
    }
    signIn = false;
    // Signed out already: there is nothing left to leave.
    stopWaiting?.();
    wayOut = undefined;
    page.signIn();
  }

  return {
    view: () => view,
    /** Calls `read` after each change; answers what stops it. */
    subscribe: (read: () => void) => {
      readers.add(read);
      return () => {
        readers.delete(read);
      };
    },
    /** The screen's latest callbacks: a press is sent with those of the moment it goes. */
    follow: (next: HoldOptions<I, T>) => {
      options = next;
    },
    /** The page is there. React mounts a page twice in development, with nothing held between. */
    enter: () => {
      gone = false;
    },
    /** The page is left by a link: what it holds goes now. */
    leave: () => {
      gone = true;
      sendHeld();
    },
    /**
     * Holds a press. The details held already are the same press again: ignored, its clock and its
     * key as they are. With other details the one held goes at once, and a clock that stands still
     * for the pointer or the keyboard does so for the new press too.
     *
     * `again` is a press that was refused or undone, whose own `input` is the one to hold again:
     * with the same input it keeps its key and its time, so a press whose answer got lost is not
     * saved twice, and while that press is still on its way it is ignored. A changed input is a
     * press of its own.
     */
    hold: (input: I, again?: HeldAction<I>) => {
      if (view.held !== null && sameInput(view.held.input, input)) return;
      const same = again !== undefined && sameInput(again.input, input);
      if (same && view.sending.some((a) => a.key === again.key)) return;
      // Whoever is on the notice stays on it, and the browser tells of no new entry.
      const resting = view.held === null ? [] : [...paused];
      sendHeld();
      for (const by of resting) paused.add(by);
      left = HOLD_MS;
      const action: HeldAction<I> = same
        ? { ...again, input }
        : { input, key: newKey(), openedFor, pressedAt: new Date(clock.now()) };
      change({ held: action, endsAt: resting.length > 0 ? null : runClock() });
      // Nobody can see the notice, or the person is on the way out already.
      if (gone || view.leaving || page.hidden()) sendHeld();
    },
    undo: (): HeldAction<I> | null => {
      const action = view.held;
      if (action === null) return null;
      haltClock();
      paused.clear();
      change({ held: null, endsAt: null });
      return action;
    },
    /** The pointer or the keyboard is on the notice: its clock stands still. */
    pause: (by: PausedBy) => {
      if (view.held === null) return;
      const running = paused.size === 0;
      paused.add(by);
      if (!running || view.endsAt === null) return;
      // Never more than there was: the device's own time may have been put back meanwhile.
      left = Math.min(left, Math.max(0, view.endsAt - clock.now()));
      haltClock();
      change({ endsAt: null });
    },
    /** It has gone from the notice: the clock goes on with what was left. */
    resume: (by: PausedBy) => {
      if (!paused.delete(by) || paused.size > 0 || view.held === null) return;
      change({ endsAt: runClock() });
    },
  };
}
