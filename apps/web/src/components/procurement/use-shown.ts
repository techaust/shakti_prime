import { useEffect, useRef } from 'react';

/** Tells the page once that a part whose code came later now stands on it. */
export function useShown(onShown: () => void): void {
  const tell = useRef(onShown);
  useEffect(() => {
    tell.current();
  }, []);
}
