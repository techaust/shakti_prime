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

export interface DrawnParts {
  table: boolean;
  rows: boolean;
}

const BOTH: DrawnParts = { table: true, rows: true };

/**
 * Which part of a list to draw: its table, or its rows below `md`. The server does not know the
 * screen, so its page holds both and the styles show one; once the page works only that one stays,
 * and nothing on the screen moves. A screen that crosses the line, such as a phone turned on its
 * side, draws both from then on: a question opened in a row, with what was typed in it, stays.
 */
export function useDrawnParts(): DrawnParts {
  const phone = useSyncExternalStore<boolean | null>(subscribe, isPhone, () => null);
  const [first, setFirst] = useState(phone);
  const [crossed, setCrossed] = useState(false);
  if (first === null && phone !== null) setFirst(phone);
  else if (!crossed && first !== phone) setCrossed(true);
  if (phone === null || crossed || first !== phone) return BOTH;
  return phone ? { table: false, rows: true } : { table: true, rows: false };
}
