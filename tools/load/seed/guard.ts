// How `volume` keeps Triage off only while it writes, whatever ends the writes (re-check finding A):
// the writes run inside `withTriagePaused`, which switches Triage on again after an
// error or a stop asked for with Ctrl-C (SIGINT) or SIGTERM as well as after success; and on
// staging the switch waits for the queue (`waitForDelivery`), with a time limit after which Triage
// is switched on anyway and the person is told. On this machine the same wait drives the delivery
// itself (`drain.ts`). No import, so `node --test` checks it directly (`guard.test.mjs`).

/** A stop asked for with Ctrl-C or SIGTERM, raised between two writes. */
export class StopRequested extends Error {
  constructor() {
    super('stopped on request');
    this.name = 'StopRequested';
  }
}

/** Whether a stop was asked for; the writes call `check()` between commands. */
export interface StopSignal {
  requested: boolean;
  check(): void;
}

export function stopSignal(): StopSignal {
  return {
    requested: false,
    check() {
      if (this.requested) throw new StopRequested();
    },
  };
}

export interface PausedRun {
  pause: () => Promise<void>;
  write: () => Promise<void>;
  resume: () => Promise<void>;
  /** Told when switching Triage on again failed, with what to run to finish it. */
  resumeFailed: (error: unknown) => void;
}

/**
 * Pauses, writes and resumes, resuming whatever ends the writes (a pause that stopped part-way
 * included: the resume switches on what the state records). An error of the writes is thrown
 * again once the resume has run; an error of the resume is reported through `resumeFailed`, and
 * thrown when the writes themselves succeeded.
 */
export async function withTriagePaused(run: PausedRun): Promise<void> {
  let failed = false;
  let writeError: unknown;
  try {
    await run.pause();
    await run.write();
  } catch (error) {
    failed = true;
    writeError = error;
  }
  try {
    await run.resume();
  } catch (error) {
    run.resumeFailed(error);
    if (!failed) throw error;
  }
  if (failed) throw writeError;
}

export interface DeliveryWait {
  /** The lead events still waiting for the queue. */
  waiting: () => Promise<number>;
  /** How long the count must stay at zero: the queue's own retries after the publisher's hand-off. */
  settleMs: number;
  /** The longest the wait lasts before Triage is switched on anyway. */
  limitMs: number;
  pollMs: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  log?: (waiting: number) => void;
  /** Ends the wait at the next look once a stop is asked for; the wait goes on through it when left out. */
  stop?: Pick<StopSignal, 'requested'>;
}

/**
 * Waits until no lead event is waiting for the queue and none has appeared for `settleMs`, or
 * until `limitMs` has passed or a stop is asked for. Answers which came first.
 */
export async function waitForDelivery(
  wait: DeliveryWait,
): Promise<'delivered' | 'timed_out' | 'stopped'> {
  const now = wait.now ?? Date.now;
  const sleep = wait.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  const started = now();
  let quietSince: number | undefined;
  for (;;) {
    const waiting = await wait.waiting();
    const at = now();
    if (waiting === 0) {
      quietSince ??= at;
      if (at - quietSince >= wait.settleMs) return 'delivered';
    } else {
      quietSince = undefined;
      wait.log?.(waiting);
    }
    if (wait.stop?.requested === true) return 'stopped';
    if (at - started >= wait.limitMs) return 'timed_out';
    await sleep(wait.pollMs);
  }
}
