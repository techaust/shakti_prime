import { useEffect, useRef } from 'react';
import { BackHandler } from 'react-native';

/**
 * The phone's own Back on a page inside a screen (a claim, one of its spends): it leads where the
 * page's way back does. Off (undefined) on the screen's first page, and while the camera, which
 * answers Back itself, is open.
 */
export function usePhoneBack(onBack: (() => void) | undefined): void {
  const latest = useRef(onBack);
  useEffect(() => {
    latest.current = onBack;
  });
  const on = onBack !== undefined;
  useEffect(() => {
    if (!on) return;
    const pressed = BackHandler.addEventListener('hardwareBackPress', () => {
      latest.current?.();
      return true;
    });
    return () => {
      pressed.remove();
    };
  }, [on]);
}
