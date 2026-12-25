import { useCallback, useEffect, useRef } from 'react';
import { leaving } from './unsaved';

/**
 * Whether the screen is still shown, asked when an answer lands. A person can leave a form while it
 * is being saved (they are asked first), and React goes there once the answer has come; the answer
 * then says how it went, but takes them nowhere else and leaves the address alone.
 */
export function useStillShown(): () => boolean {
  const shown = useRef(false);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);
  return useCallback(() => shown.current && !leaving(), []);
}
