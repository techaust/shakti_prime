'use client';

import { useEffect, useState } from 'react';

const STEP_MS = 30_000;

/** The time going on from the one the page was drawn at, so that a wrong clock changes nothing. */
export function useNow(drawnAt: string): number {
  const [now, setNow] = useState(() => Date.parse(drawnAt));
  useEffect(() => {
    const [from, started] = [Date.parse(drawnAt), performance.now()];
    const timer = setInterval(() => {
      setNow(from + performance.now() - started);
    }, STEP_MS);
    return () => {
      clearInterval(timer);
    };
  }, [drawnAt]);
  return now;
}
