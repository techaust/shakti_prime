import type { DispositionNextAction, OpportunityState, OutcomeEffect } from '@shakti/contracts';
import { afterUnanswered, nurtureCallTimes } from './call-schedule';

/** The lead as its outcomes find it. */
export interface OutcomeFacts {
  readonly state: OpportunityState;
  /** The unanswered attempts of the current run (`unansweredAttempts()`). */
  readonly attempts: number;
  /** When that run began: the lead's latest first attempt; null when it was never called. */
  readonly runStartedAt: Date | null;
  /** The next open call of a lead in Follow up later, after now; null when none is left. */
  readonly nextFollowUpAt: Date | null;
  /** The stage the outcome starts from comes before its pipeline's Qualified stage. */
  readonly beforeQualified: boolean;
}

/**
 * What pressing an outcome would do to the lead at `now`: the answer `calls.call.log` acts on
 * (`tests/queries/outcome-effects.test.ts` holds the two together), so a screen says beforehand
 * that the last unanswered attempt sends the lead to Follow up later, and never promises another
 * call that will not be set.
 */
export function outcomeEffect(
  nextAction: DispositionNextAction,
  lead: OutcomeFacts,
  now: Date,
): OutcomeEffect {
  const open = lead.state === 'open';
  const firstFollowUp = () => nurtureCallTimes(now)[0]?.toISOString() ?? null;
  const keeps: OutcomeEffect = {
    kind: 'keeps_follow_up',
    at: lead.nextFollowUpAt?.toISOString() ?? null,
  };
  switch (nextAction) {
    case 'callback':
      return { kind: 'asks_time' };
    case 'retry': {
      if (!open) return keeps;
      const attemptNo = lead.attempts + 1;
      const next = afterUnanswered(
        attemptNo,
        attemptNo === 1 ? now : (lead.runStartedAt ?? now),
        now,
      );
      return next.kind === 'retry'
        ? { kind: 'calls_again', at: next.dueAt.toISOString() }
        : { kind: 'follow_up_later', at: firstFollowUp() };
    }
    case 'nurture':
      return open ? { kind: 'asks_follow_up_reason', at: firstFollowUp() } : keeps;
    case 'qualified':
      return { kind: lead.beforeQualified ? 'qualifies' : 'stays_qualified' };
    case 'not_interested':
    case 'wrong_number':
      return { kind: 'closes' };
  }
}
