import { useCallback, useEffect, useRef, useState } from 'react';
import type { Position } from './capture';
import type { Capture } from './device';

/** How long a reading stands for "now": a person on foot is still at the place it names. */
export const FRESH_MS = 30_000;

/** Where the phone is: `pending` while it is being found, undefined when it cannot be. */
export type Reading = Position | undefined | 'pending';

/**
 * The phone's position for a check-in or a photo. The router keeps a screen after the person
 * leaves it, so the place is read again each time the screen shows (`shown`), and `here()` gives
 * the place of the moment it is asked in: the last reading while it is fresh, else a new one, or
 * undefined when the phone cannot say (location off). An older place is never given for it.
 */
export function usePosition(
  capture: Capture,
  shown = true,
): {
  position: Reading;
  locate: () => void;
  here: () => Promise<Position | undefined>;
} {
  const [position, setPosition] = useState<Reading>('pending');
  const reading = useRef<Promise<Position | undefined> | undefined>(undefined);
  const last = useRef<{ position: Position; at: number } | undefined>(undefined);

  const read = useCallback((): Promise<Position | undefined> => {
    if (reading.current !== undefined) return reading.current;
    setPosition('pending');
    const started = capture.position().then((found) => {
      reading.current = undefined;
      last.current =
        found === undefined ? undefined : { position: found, at: capture.now().getTime() };
      setPosition(found);
      return found;
    });
    reading.current = started;
    return started;
  }, [capture]);
  const locate = useCallback(() => {
    void read();
  }, [read]);
  const here = useCallback(() => {
    const kept = last.current;
    const fresh =
      kept !== undefined && Math.abs(capture.now().getTime() - kept.at) < FRESH_MS
        ? kept.position
        : undefined;
    return fresh === undefined ? read() : Promise.resolve(fresh);
  }, [capture, read]);

  useEffect(() => {
    if (shown) locate();
  }, [shown, locate]);
  return { position, locate, here };
}
