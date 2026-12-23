import { useCallback, useEffect, useRef, useState } from 'react';
import type { SyncEngine } from '../sync/engine';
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
 * undefined when the phone cannot say (location off). Another moment's place is never given for
 * it: a reading counts by when its fix was made, not by when it was answered, since the phone may
 * have slept in between or hand back an old fix.
 */
export function usePosition(
  engine: Pick<SyncEngine, 'officeTime'>,
  capture: Capture,
  shown = true,
): {
  position: Reading;
  locate: () => void;
  here: () => Promise<Position | undefined>;
} {
  const [position, setPosition] = useState<Reading>('pending');
  const reading = useRef<ReturnType<Capture['position']> | undefined>(undefined);
  const last = useRef<{ position: Position; at: number } | undefined>(undefined);

  /** One reading at a time: whoever asks meanwhile is answered by the same one. */
  const read = useCallback(() => {
    reading.current ??= capture.position().finally(() => {
      reading.current = undefined;
    });
    return reading.current;
  }, [capture]);
  const find = useCallback(async (): Promise<Position | undefined> => {
    const asked = capture.now().getTime();
    // A fix has the satellites' time, so a phone whose own clock is off is also read by the office's.
    const askedAtOffice = await engine.officeTime(asked);
    const near = (at: number) =>
      Math.min(Math.abs(at - asked), Math.abs(at - askedAtOffice)) < FRESH_MS;
    setPosition('pending');
    let fix = await read();
    // One begun before (the phone slept since), or an old one: the phone is asked once more.
    if (fix !== undefined && !near(fix.at)) fix = await read();
    const found = fix !== undefined && near(fix.at) ? fix.position : undefined;
    last.current = found === undefined ? undefined : { position: found, at: asked };
    setPosition(found);
    return found;
  }, [engine, capture, read]);
  const locate = useCallback(() => {
    void find();
  }, [find]);
  const here = useCallback(() => {
    const kept = last.current;
    return kept !== undefined && Math.abs(capture.now().getTime() - kept.at) < FRESH_MS
      ? Promise.resolve(kept.position)
      : find();
  }, [capture, find]);

  useEffect(() => {
    if (shown) locate();
  }, [shown, locate]);
  return { position, locate, here };
}
