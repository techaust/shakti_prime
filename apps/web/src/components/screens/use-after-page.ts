'use client';

import { useEffect, useState, type ComponentType } from 'react';

/**
 * A part that every page needs and none waits for: its code is asked for once the page works, so
 * that no page's first load carries it. Undefined until it is here. With no signal it does not
 * come, and is asked for again when the tab comes back to the front. `load` stands outside the
 * component, so that it is the same one at every drawing.
 */
export function useAfterPage<P>(
  load: () => Promise<ComponentType<P>>,
): ComponentType<P> | undefined {
  const [Part, setPart] = useState<ComponentType<P>>();
  useEffect(() => {
    if (Part !== undefined) return undefined;
    const ask = () => {
      load().then(
        (loaded) => {
          setPart(() => loaded);
        },
        () => undefined,
      );
    };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => {
      document.removeEventListener('visibilitychange', ask);
    };
  }, [Part, load]);
  return Part;
}
