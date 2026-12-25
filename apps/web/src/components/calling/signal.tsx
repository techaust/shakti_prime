'use client';

import { use, useEffect, useId, useRef } from 'react';
import { FailureLater } from '../screens/failure-later';
import { answerLost } from '../screens/settle';
import type { CommandFailure } from '../screens/use-command';
import { SignalContext } from './signal-place';

export { SignalPlace } from './signal-place';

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
  // Always here, so that its words come before they are needed.
  return <FailureLater failure={said ? undefined : failure} />;
}
