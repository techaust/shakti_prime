'use client';

import type { DialPlanDto } from '@shakti/contracts';
import { useCallback, useEffect, useState } from 'react';
import { planCall } from '../../actions/calling';
import { useQuery } from '../screens/use-command';
import type { CallableLead } from './callable-lead';

type PlanRefusal = DialPlanDto['refusals'][number];

/**
 * The rules that stop a call however it is made. The others stop only a call the company's line
 * would place (it has no number, or the do-not-disturb list could not be asked): the caller still
 * gets the number to dial by hand, which `dialNumber` refuses for these three alone.
 */
const STOPS_EVERY_CALL: ReadonlySet<PlanRefusal> = new Set([
  'outside_calling_hours',
  'call_consent_withdrawn',
  'recipient_on_dnd',
]);

/** How long at most until the page looks again whether the calling hours have turned. */
const LOOK_MS = 20_000;

/** Whether a rule stops the call by hand too, so that Call is not offered. */
export function callIsStopped(plan: Pick<DialPlanDto, 'refusals'>): boolean {
  return plan.refusals.some((reason) => STOPS_EVERY_CALL.has(reason));
}

/**
 * How a call to the open lead's main number would go out (docs/03-roadmap-appendix/phase2.md §5.2,
 * PRD TEL-04): whether it is a service or a sales call and why, the company's number for it, and
 * every calling rule it would break. Read again whenever another lead opens and as the calling
 * hours begin and end; a plan of the lead before is never taken for this one's.
 */
export function useCallPlan(lead: CallableLead | null) {
  const { load, pending, failure } = useQuery<DialPlanDto>(lead?.opportunityId);
  const [read, setRead] = useState<{ lead: string; plan: DialPlanDto; until: number }>();
  /** How far the server's clock is ahead of this browser's, in milliseconds. */
  const [ahead, setAhead] = useState(0);
  const entityId = lead?.entityId;
  const opportunityId = lead?.opportunityId;
  const asks = lead !== null && lead.canLog && lead.phoneLast4 !== null;

  const reload = useCallback(() => {
    if (entityId === undefined || opportunityId === undefined || !asks) return;
    load(
      () => planCall({ entityId, opportunityId }),
      (plan) => {
        const now = Date.now();
        const asOf = Date.parse(plan.asOf);
        setAhead(asOf - now);
        setRead({ lead: opportunityId, plan, until: now + Date.parse(plan.hoursTurnAt) - asOf });
      },
    );
  }, [entityId, opportunityId, asks, load]);
  useEffect(reload, [reload]);

  // At 9 in the morning and at 9 in the evening the answer turns: it goes from the page at that
  // moment, and the rules are asked for again. Looked at often, as a sleeping phone stops its timers.
  useEffect(() => {
    if (read === undefined) return undefined;
    let timer: number | undefined;
    const look = () => {
      const left = read.until - Date.now();
      if (left > 0) {
        timer = window.setTimeout(look, Math.min(left, LOOK_MS));
        return;
      }
      setRead(undefined);
      reload();
    };
    look();
    return () => {
      window.clearTimeout(timer);
    };
  }, [read, reload]);

  const plan = read?.lead === opportunityId ? read?.plan : undefined;
  return { plan, pending: pending && plan === undefined, failure, reload, ahead };
}

export type CallPlan = ReturnType<typeof useCallPlan>;
