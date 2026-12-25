'use client';

import { useCallback, useRef } from 'react';
import type { ActionResult } from '../../actions/result';
import type { SavedCall } from './use-call-logging';

/** The result of a call that hands its lead to a Lead Converter, a moment after it is saved. */
export const handsOn = ({ result }: Pick<SavedCall, 'result'>): boolean =>
  result.nextAction === 'qualified';

/**
 * The answer to a read of the open lead. One the person's own result handed on is not theirs to
 * read any more: that is no failure, and the answer is null.
 */
export function readOrPassedOn<T>(
  answer: ActionResult<T>,
  passedOn: boolean,
): ActionResult<T | null> {
  return passedOn && !answer.ok && answer.error === 'lead_missing'
    ? { ok: true, data: null }
    : answer;
}

/** The leads the person's results handed on from this page, which may leave it at any read. */
export function usePassedOn(): {
  note: (call: SavedCall) => void;
  has: (opportunityId: string) => boolean;
} {
  const leads = useRef(new Set<string>());
  const note = useCallback((call: SavedCall) => {
    if (handsOn(call)) leads.current.add(call.opportunityId);
  }, []);
  const has = useCallback((opportunityId: string) => leads.current.has(opportunityId), []);
  return { note, has };
}
