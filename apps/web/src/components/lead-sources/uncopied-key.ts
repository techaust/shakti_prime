'use client';

import { createContext, useContext, useEffect } from 'react';

/**
 * How a source's page hears that one of its new keys has not been copied yet, so that the page's
 * one guard asks before it is gone (`SourceForm`). A list of keys on a page of its own has none.
 */
export const UncopiedKey = createContext<((waiting: boolean) => void) | undefined>(undefined);

/** Tells the page around these keys while one waits to be copied; whether there is such a page. */
export function useTellUncopied(waiting: boolean): boolean {
  const tell = useContext(UncopiedKey);
  useEffect(() => {
    tell?.(waiting);
  }, [tell, waiting]);
  return tell !== undefined;
}
