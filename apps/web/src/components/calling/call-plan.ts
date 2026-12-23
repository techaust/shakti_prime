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

/** Whether a rule stops the call by hand too, so that Call is not offered. */
export function callIsStopped(plan: Pick<DialPlanDto, 'refusals'>): boolean {
  return plan.refusals.some((reason) => STOPS_EVERY_CALL.has(reason));
}

/**
 * How a call to the open lead's main number would go out (docs/03-roadmap-appendix/phase2.md §5.2,
 * PRD TEL-04): whether it is a service or a sales call and why, the company's number for it, and
 * every calling rule it would break. Read again whenever another lead opens; a plan of the lead
 * before is never taken for this one's.
 */
export function useCallPlan(lead: CallableLead | null) {
  const { load, pending, failure } = useQuery<DialPlanDto>(lead?.opportunityId);
  const [read, setRead] = useState<{ lead: string; plan: DialPlanDto }>();
  const entityId = lead?.entityId;
  const opportunityId = lead?.opportunityId;
  const asks = lead !== null && lead.canLog && lead.phoneLast4 !== null;

  const reload = useCallback(() => {
    if (entityId === undefined || opportunityId === undefined || !asks) return;
    load(
      () => planCall({ entityId, opportunityId }),
      (plan) => {
        setRead({ lead: opportunityId, plan });
      },
    );
  }, [entityId, opportunityId, asks, load]);
  useEffect(reload, [reload]);

  const plan = read?.lead === opportunityId ? read?.plan : undefined;
  return { plan, pending: pending && plan === undefined, failure, reload };
}

export type CallPlan = ReturnType<typeof useCallPlan>;
