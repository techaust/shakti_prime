import { useEffect } from 'react';

/** After the page has settled, so it takes nothing from its first moments. */
const AFTER_MS = 1500;

/**
 * Fetches the code of what the person may open next, a moment after the page stands. A dialog or a
 * tab whose code is asked for only as it opens cannot open once the signal is gone, and a caller
 * on a phone loses it often. `loads` must be a list made once, outside the component.
 */
export function useLoadedAhead(loads: readonly (() => Promise<unknown>)[]): void {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      // What could not come now is asked for again as it opens.
      for (const load of loads) load().catch(() => undefined);
    }, AFTER_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [loads]);
}
