import { useEffect, useState } from 'react';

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
