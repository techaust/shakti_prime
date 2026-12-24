import { useEffect, useState, useSyncExternalStore } from 'react';
import type { SyncEngine } from './sync/engine';

const MINUTE_MS = 60_000;

/** The hour now, looked at again each minute, so that a page left open does not stand still. */
export function useNow(now: () => Date): Date {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => {
      tick((n) => n + 1);
    }, MINUTE_MS);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return now();
}

/**
 * The hour now on the office's clock, as the phone last measured it: what the person's day is told
 * by, on a phone whose own clock is wrong too.
 */
export function useOfficeNow(
  engine: Pick<SyncEngine, 'officeTime' | 'subscribe' | 'getStatus'>,
  now: () => Date,
): Date {
  const [ahead, setAhead] = useState(0);
  const { lastSyncedAt } = useSyncExternalStore(
    (listener) => engine.subscribe(listener),
    () => engine.getStatus(),
  );
  useEffect(() => {
    let live = true;
    void engine.officeTime(0).then((offset) => {
      if (live) setAhead(offset);
    });
    return () => {
      live = false;
    };
  }, [engine, lastSyncedAt]);
  return new Date(useNow(now).getTime() + ahead);
}
