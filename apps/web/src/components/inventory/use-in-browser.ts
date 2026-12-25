'use client';

import { useSyncExternalStore } from 'react';

const never = () => () => undefined;

/**
 * False while the page is drawn on the server and as the browser takes it over, true after that:
 * for a form the address asks for, which only opens in the browser.
 */
export function useInBrowser(): boolean {
  return useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
}
