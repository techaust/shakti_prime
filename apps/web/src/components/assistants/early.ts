import { useEffect } from 'react';

/**
 * Fetches what a press on the page opens once the page stands: with the signal gone by then, it
 * could not come, and the page would give way to the error screen. What fails here is tried again
 * when it is opened. Hand in a list that stays the same.
 */
export function useEarly(parts: readonly (() => Promise<unknown>)[]): void {
  useEffect(() => {
    for (const load of parts) load().catch(() => undefined);
  }, [parts]);
}
