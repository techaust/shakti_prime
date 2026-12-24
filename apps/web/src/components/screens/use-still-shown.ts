import { useCallback, useEffect, useRef } from 'react';

/**
 * Whether the screen is still shown, asked when an answer lands. A person can leave a form while it
 * is being saved (they are asked first); its answer then says how it went, but takes them nowhere
 * and leaves alone the address of the page they are on since.
 */
export function useStillShown(): () => boolean {
  const shown = useRef(false);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);
  return useCallback(() => shown.current, []);
}
