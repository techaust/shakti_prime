'use client';

import { useCallback, useSyncExternalStore } from 'react';

/** Where this browser keeps that the person turned the keys off; without it they are on. */
export const KEYS_OFF = 'shakti.calling.keysOff';

const readers = new Set<() => void>();
/** The choice of this page alone, where the browser keeps nothing. */
let offHere = false;

function keysOn(): boolean {
  try {
    return window.localStorage.getItem(KEYS_OFF) !== '1' && !offHere;
  } catch {
    return !offHere;
  }
}

function watch(read: () => void): () => void {
  readers.add(read);
  window.addEventListener('storage', read);
  return () => {
    readers.delete(read);
    window.removeEventListener('storage', read);
  };
}

/**
 * Whether one press of a key works on the calling screens: the number of an outcome and every
 * letter (WCAG 2.1.4). The tick beside "How did the call go?" turns them off, on every tab of this
 * browser, and the choice stays.
 */
export function useNumberKeys(): { on: boolean; setOn: (on: boolean) => void } {
  const on = useSyncExternalStore(watch, keysOn, () => true);
  const setOn = useCallback((next: boolean) => {
    offHere = false;
    try {
      if (next) window.localStorage.removeItem(KEYS_OFF);
      else window.localStorage.setItem(KEYS_OFF, '1');
    } catch {
      // The choice holds until the page is left.
      offHere = !next;
    }
    for (const read of readers) read();
  }, []);
  return { on, setOn };
}
