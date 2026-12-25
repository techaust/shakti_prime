'use client';

import { useState, useSyncExternalStore } from 'react';

const PHONE_QUERY = '(max-width: 767.98px)';

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener('change', onChange);
  return () => {
    query.removeEventListener('change', onChange);
  };
}

const isPhone = () => window.matchMedia(PHONE_QUERY).matches;

/** True below the `md` breakpoint; false while rendering on the server. */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, isPhone, () => false);
}

/** The parts of a list, as bits: a screen may have shown the one, the other or both. */
const ROWS = 1;
const TABLE = 2;

/**
 * Which part of a list to draw: its table, or its rows below `md`. The server does not know the
 * screen, so its page holds both and the styles show one; once the page works only that one stays,
 * and nothing on the screen moves. A screen that crosses the line, such as a phone turned on its
 * side, draws both from then on: a question opened in a row, with what was typed in it, stays.
 */
export function useDrawnParts(): { table: boolean; rows: boolean } {
  const now = useSyncExternalStore(
    subscribe,
    () => (isPhone() ? ROWS : TABLE),
    () => 0,
  );
  const [before, setBefore] = useState(0);
  const seen = before | now;
  if (seen !== before) setBefore(seen);
  return { table: seen !== ROWS, rows: seen !== TABLE };
}
