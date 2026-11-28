import type { SyncOutcome } from './engine';
import { OFFLINE_RETRY_MS, startSyncLoop, SYNC_EVERY_MS } from './loop';

// When the app syncs (docs/03-roadmap-appendix/phase4.md §7.4): on start, back on the screen,
// every 5 minutes while open, and soon again while there is no network.

function loop(outcomes: SyncOutcome[]) {
  const syncOnce = jest.fn(() => Promise.resolve(outcomes.shift() ?? ({ kind: 'busy' } as const)));
  let foreground: (() => void) | undefined;
  const outcomesSeen: SyncOutcome[] = [];
  const stop = startSyncLoop(
    { syncOnce },
    {
      onForeground(listener) {
        foreground = listener;
        return () => {
          foreground = undefined;
        };
      },
      onOutcome: (outcome) => {
        outcomesSeen.push(outcome);
      },
    },
  );
  return { syncOnce, outcomesSeen, stop, foreground: () => foreground?.() };
}

const done: SyncOutcome = { kind: 'done', changes: 0, sent: 0, toCheck: 0 };

describe('the sync loop', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('syncs on start and every 5 minutes while the app is open', async () => {
    const l = loop([done, done, done]);
    await jest.advanceTimersByTimeAsync(0);
    expect(l.syncOnce).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(SYNC_EVERY_MS - 1);
    expect(l.syncOnce).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(l.syncOnce).toHaveBeenCalledTimes(2);
    l.stop();
    await jest.advanceTimersByTimeAsync(SYNC_EVERY_MS * 3);
    expect(l.syncOnce).toHaveBeenCalledTimes(2);
  });

  it('tries every 30 seconds while offline, so a network coming back is used at once', async () => {
    const l = loop([{ kind: 'offline' }, { kind: 'offline' }, done]);
    await jest.advanceTimersByTimeAsync(0);
    await jest.advanceTimersByTimeAsync(OFFLINE_RETRY_MS);
    await jest.advanceTimersByTimeAsync(OFFLINE_RETRY_MS);
    expect(l.syncOnce).toHaveBeenCalledTimes(3);
    await jest.advanceTimersByTimeAsync(OFFLINE_RETRY_MS);
    expect(l.syncOnce).toHaveBeenCalledTimes(3);
    l.stop();
  });

  it('syncs when the app comes back to the screen, and stops at a refusal for the session', async () => {
    const l = loop([done, { kind: 'refused', reason: 'app_update_required' }]);
    await jest.advanceTimersByTimeAsync(0);
    l.foreground();
    await jest.advanceTimersByTimeAsync(0);
    expect(l.syncOnce).toHaveBeenCalledTimes(2);
    expect(l.outcomesSeen.at(-1)).toEqual({
      kind: 'refused',
      reason: 'app_update_required',
    });
    await jest.advanceTimersByTimeAsync(SYNC_EVERY_MS * 2);
    expect(l.syncOnce).toHaveBeenCalledTimes(2);
    l.stop();
  });
});
