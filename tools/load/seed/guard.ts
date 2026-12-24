// How `volume` keeps Triage off only while it writes, whatever ends the writes (re-check finding A):
// the writes run inside `withTriagePaused`, which switches Triage on again after an
// error or a stop asked for with Ctrl-C (SIGINT), SIGTERM or a closed terminal (SIGHUP) as well as
// after success; and on
// the hosted site the switch waits for the queue (`waitForDelivery`), with a time limit after which Triage
// is switched on anyway and the person is told. On this machine the same wait drives the delivery
// itself (`drain.ts`). No import, so `node --test` checks it directly (`guard.test.mjs`).

/** The signals `volume` answers with a stop. */
export const STOP_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

/** A stop asked for with one of them, raised between two writes. */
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
  /**
   * What a signal does: the first of any kind asks for the stop, and only a second Ctrl-C ends the
   * run at once, with Triage as it is. A closed terminal and the programs it ran (pnpm, the shell)
   * can send several signals for the one event, so none of those counts as a second Ctrl-C.
   */
  signalled(signal: string): 'stopping' | 'already_stopping' | 'at_once';
}

export function stopSignal(): StopSignal {
  let interrupted = false;
  return {
    requested: false,
    signalled(signal) {
      if (signal === 'SIGINT') {
        if (interrupted) return 'at_once';
        interrupted = true;
      }
      if (this.requested) return 'already_stopping';
      this.requested = true;
      return 'stopping';
    },
    check() {
      if (this.requested) throw new StopRequested();
    },
  };
}

export interface PausedRun {
  pause: () => Promise<void>;
  write: () => Promise<void>;
  /** `paused` is false when the pause stopped part-way, so Triage may still be on somewhere. */
  resume: (paused: boolean) => Promise<void>;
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
  let paused = false;
  let failed = false;
  let writeError: unknown;
  try {
    await run.pause();
    paused = true;
    await run.write();
  } catch (error) {
    failed = true;
    writeError = error;
  }
  try {
    await run.resume(paused);
  } catch (error) {
    run.resumeFailed(error);
    if (!failed) throw error;
  }
  if (failed) throw writeError;
}

export type DeliveryAnswer = 'delivered' | 'timed_out' | 'stopped';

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
export async function waitForDelivery(wait: DeliveryWait): Promise<DeliveryAnswer> {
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

/** What waits in the outbox of this machine: new-lead events, and all that the drain delivers. */
export interface EventsWaiting {
  events: number;
  newLeads: number;
}

/** What the person is told when the drain on this machine ends with events still waiting. */
export function leftToDeliver(waiting: EventsWaiting): string {
  const events =
    `${String(waiting.events)} events still wait: the local site delivers them with its first ` +
    'commands, which will be slow.';
  const triage =
    waiting.newLeads === 0
      ? ''
      : ` ${String(waiting.newLeads)} of them are new leads: Triage is switched on anyway, and those ` +
        'load leads may reach it and use its daily spending limit.';
  return `${events}${triage} Run volume --leads 0 --import-rows 0 to deliver them first, with Triage off.`;
}
