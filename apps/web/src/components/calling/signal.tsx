'use client';

import { lazy, Suspense, use, useEffect, useId, useRef } from 'react';
import { answerLost } from '../screens/settle';
import type { CommandFailure } from '../screens/use-command';
import { useLoadedAhead } from './loaded-ahead';
import { SignalContext } from './signal-place';
import { whenHere } from './when-here';

export { SignalPlace } from './signal-place';

const loadMessage = whenHere(() =>
  import('../screens/failure').then((m) => ({ default: m.FailureMessage })),
);
/**
 * Its code comes beside the page's own, and before it is needed where the signal may go. React's own
 * `lazy`: `next/dynamic` weighs 2 kB on a page that has no other use for it.
 */
const FailureMessage = lazy(loadMessage);
const OPENS_LATER = [loadMessage];

/** The answer never came, so nobody knows what became of what was asked. */
export function neverAnswered(failure: CommandFailure | undefined): boolean {
  return failure !== undefined && answerLost(failure);
}

/**
 * Why a part of the page could not be read. Where the answer never came and the page has a
 * `SignalPlace`, the page says it once and the part says nothing; any other failure stands here.
 */
export function PartFailure({
  failure,
  onRetry,
}: {
  failure: CommandFailure | undefined;
  /** Reads the part again. */
  onRetry?: () => void;
}) {
  useLoadedAhead(OPENS_LATER);
  const id = useId();
  const signal = use(SignalContext);
  const said = signal !== undefined && neverAnswered(failure);
  const latest = useRef(onRetry);
  useEffect(() => {
    latest.current = onRetry;
  });
  const waits = signal?.waits;
  const canRetry = onRetry !== undefined;
  useEffect(() => {
    if (!said || waits === undefined) return undefined;
    return waits(id, canRetry ? () => latest.current?.() : undefined);
  }, [said, waits, id, canRetry]);
  return said || failure === undefined ? null : (
    <Suspense fallback={null}>
      <FailureMessage failure={failure} />
    </Suspense>
  );
}
