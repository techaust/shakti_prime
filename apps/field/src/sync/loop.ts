import type { SyncOutcome } from './engine';

/**
 * When the app syncs (docs/03-roadmap-appendix/phase4.md §7.4): on start, when the app comes back
 * to the screen, every 5 minutes while it is open, and every 30 seconds while the last try found
 * no network, so work done offline goes out soon after the phone has a signal again. (The app
 * carries no network listener; the short retry is how it notices a network coming back.)
 */
export const SYNC_EVERY_MS = 5 * 60 * 1000;
export const OFFLINE_RETRY_MS = 30 * 1000;

export interface LoopDeps {
  /** Calls `listener` whenever the app comes to the foreground; answers how to stop. */
  onForeground(listener: () => void): () => void;
  setTimer?: (run: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
  /** Each sync's outcome, for the session's update gate and sign-out. */
  onOutcome?: (outcome: SyncOutcome) => void;
}

export function startSyncLoop(
  engine: { syncOnce(): Promise<SyncOutcome> },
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

  const schedule = (ms: number) => {
    if (stopped) return;
    if (timer !== undefined) clearTimer(timer);
    timer = setTimer(() => void run(), ms);
  };

  async function run(): Promise<void> {
    if (stopped) return;
    let outcome: SyncOutcome;
    try {
      outcome = await engine.syncOnce();
    } catch {
      outcome = { kind: 'offline' };
    }
    deps.onOutcome?.(outcome);
    // A sync already running reschedules nothing: it will.
    if (outcome.kind === 'busy') return;
    if (outcome.kind === 'refused') {
      // The person signs in again or updates the app first; nothing more is tried until then.
      if (timer !== undefined) clearTimer(timer);
      timer = undefined;
      return;
    }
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
