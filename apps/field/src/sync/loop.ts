/**
 * When the app syncs (docs/03-roadmap-appendix/phase4.md §7.4): on start, when the app comes back
 * to the screen, every 5 minutes while it is open, and every 30 seconds while the last try found
 * no network, so work done offline goes out soon after the phone has a signal again. (The app
 * carries no network listener; the short retry is how it notices a network coming back.)
 *
 * Only a refusal that ends the session (the update gate, a sign-out) stops the loop. Any other
 * (the office's server or a service it needs down, too many tries, an answer the app cannot read)
 * is tried again after a back-off: 30 seconds, doubling to 5 minutes, or the server's
 * `Retry-After` when it asks for longer.
 */
export const SYNC_EVERY_MS = 5 * 60 * 1000;
export const OFFLINE_RETRY_MS = 30 * 1000;

/** What a run came to, as the loop reads it (a sync's outcome, or a sign-out's on its way). */
export type LoopOutcome =
  | { kind: 'done' }
  | { kind: 'offline' }
  | { kind: 'refused'; reason: string; retryAfterMs?: number }
  | { kind: 'busy' };

export interface LoopDeps {
  /** Calls `listener` whenever the app comes to the foreground; answers how to stop. */
  onForeground(listener: () => void): () => void;
  setTimer?: (run: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
  /** Each sync's outcome, for the session's update gate and sign-out. */
  onOutcome?: (outcome: LoopOutcome) => void;
  /** Whether a refusal ends the session (`endsSession` of `auth/session.ts`): the loop stops. */
  endsSession(reason: string): boolean;
}

export function startSyncLoop(
  engine: { syncOnce(): Promise<LoopOutcome> },
  deps: LoopDeps,
): () => void {
  const setTimer =
    deps.setTimer ??
    ((run: () => void, ms: number): unknown => {
      return setTimeout(run, ms);
    });
  const clearTimer =
    deps.clearTimer ??
    ((timer: unknown) => {
      clearTimeout(timer as ReturnType<typeof setTimeout>);
    });
  let timer: unknown;
  let stopped = false;
  /** Refusals in a row that did not end the session: each doubles the wait, to 5 minutes. */
  let refusals = 0;

  const schedule = (ms: number) => {
    if (stopped) return;
    if (timer !== undefined) clearTimer(timer);
    timer = setTimer(() => void run(), ms);
  };

  async function run(): Promise<void> {
    if (stopped) return;
    let outcome: LoopOutcome;
    try {
      outcome = await engine.syncOnce();
    } catch {
      outcome = { kind: 'offline' };
    }
    deps.onOutcome?.(outcome);
    // Another sync is running: this loop's own sets the time of the next when it ends, over this
    // one; one begun elsewhere (Send now, an alert) sets none.
    if (outcome.kind === 'busy') {
      schedule(OFFLINE_RETRY_MS);
      return;
    }
    if (outcome.kind === 'refused') {
      if (deps.endsSession(outcome.reason)) {
        // The person signs in again or updates the app first; nothing more is tried until then.
        if (timer !== undefined) clearTimer(timer);
        timer = undefined;
        return;
      }
      const backOff = Math.min(OFFLINE_RETRY_MS * 2 ** refusals, SYNC_EVERY_MS);
      refusals += 1;
      schedule(Math.max(backOff, outcome.retryAfterMs ?? 0));
      return;
    }
    refusals = 0;
    schedule(outcome.kind === 'offline' ? OFFLINE_RETRY_MS : SYNC_EVERY_MS);
  }

  const stopForeground = deps.onForeground(() => void run());
  void run();
  return () => {
    stopped = true;
    stopForeground();
    if (timer !== undefined) clearTimer(timer);
  };
}
