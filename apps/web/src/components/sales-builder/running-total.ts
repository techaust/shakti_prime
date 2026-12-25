import type { ActionResult } from '../../actions/result';

type Failure = Extract<ActionResult<never>, { ok: false }>;

/** How long the changes rest before the total is asked for. */
export const TOTAL_REST_MS = 400;

/** What the form shows of the total of its lines. */
export interface RunningTotal<A> {
  /** The last total the server gave, with the lines it is of; it stays until a newer one comes. */
  answer: { of: string; value: A } | undefined;
  /** A newer total is on its way, or about to be asked for. */
  working: boolean;
  /** Why the last lines could not be worked out; the total before them stays. */
  failure: Failure | undefined;
}

/**
 * Asks the server for the total of the lines as they change (docs/03-roadmap-appendix/phase1.md
 * §7.3), apart from React. `ask` never throws (`settle()`). One question at a time: a change while one is on its way waits for it, and
 * then only the newest lines are asked for. An answer for older lines is dropped.
 */
export function runningTotal<A>(show: (total: RunningTotal<A>) => void): {
  /** The lines as they stand, by what tells them apart; undefined while there is none to total. */
  changed: (of: string | undefined, ask: () => Promise<ActionResult<A>>) => void;
  /** Asks once more for the lines that failed. */
  again: () => void;
  /** Nothing is shown before the form is on the page, nor after it has left; it may come back. */
  start: () => void;
  stop: () => void;
} {
  let total: RunningTotal<A> = { answer: undefined, working: false, failure: undefined };
  let wanted: { of: string; ask: () => Promise<ActionResult<A>> } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let asking = false;
  let over = true;

  const now = (change: Partial<RunningTotal<A>>) => {
    total = { ...total, ...change };
    if (!over) show(total);
  };
  const ask = () => {
    timer = undefined;
    if (asking || wanted === undefined) return;
    const mine = wanted;
    asking = true;
    const done = (change: Partial<RunningTotal<A>>) => {
      asking = false;
      if (wanted === mine) now({ ...change, working: false });
      // The lines changed meanwhile; if they still rest, the timer asks.
      else if (wanted !== undefined && timer === undefined) ask();
    };
    void mine.ask().then((result) => {
      done(
        result.ok
          ? { answer: { of: mine.of, value: result.data }, failure: undefined }
          : { failure: result },
      );
    });
  };
  return {
    changed: (of, how) => {
      if (of === wanted?.of) return;
      clearTimeout(timer);
      timer = undefined;
      if (of === undefined) {
        wanted = undefined;
        now({ answer: undefined, working: false, failure: undefined });
        return;
      }
      wanted = { of, ask: how };
      timer = setTimeout(ask, TOTAL_REST_MS);
      now({ working: true, failure: undefined });
    },
    again: () => {
      if (wanted === undefined || asking) return;
      now({ working: true, failure: undefined });
      ask();
    },
    start: () => {
      over = false;
      if (total.working && timer === undefined && !asking) ask();
    },
    stop: () => {
      over = true;
      clearTimeout(timer);
      timer = undefined;
    },
  };
}
