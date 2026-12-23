'use client';

import type { CallLeadDto, DialPlanDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { planCall } from '../../actions/calling';
import { momentValues } from '../date-time';
import { formatPhone } from '../../screens/format';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';
import { CallBar, type DialledCall } from './call-bar';

/**
 * How a call to the lead's main number would go out (docs/03-roadmap-appendix/phase2.md §5.2, PRD
 * TEL-04), in the Cold Caller and Converting workspaces: whether it is a service or a sales call
 * and why, the company's number it would go out on, and every calling rule it would break. Read
 * again whenever another lead opens.
 */
export function CallPlan({
  entityId,
  opportunityId,
  onPlan,
}: {
  entityId: number;
  opportunityId: string;
  /** Told whether the rules allow the call, each time the plan is read. */
  onPlan: (lead: string, allowed: boolean) => void;
}) {
  const t = useTranslations('calling.plan');
  const { load, pending, failure } = useQuery<DialPlanDto>();
  const [plan, setPlan] = useState<{ lead: string; dto: DialPlanDto } | undefined>();

  useEffect(() => {
    load(
      () => planCall({ entityId, opportunityId }),
      (dto) => {
        setPlan({ lead: opportunityId, dto });
        onPlan(opportunityId, dto.allowed);
      },
    );
  }, [entityId, opportunityId, load, onPlan]);

  // A plan of the lead before is never shown under this one's name.
  const shown = plan?.lead === opportunityId ? plan.dto : undefined;
  const series = shown?.purpose === 'service' ? '160' : '140';

  return (
    <section
      aria-labelledby={`call-plan-${opportunityId}`}
      aria-busy={pending}
      className="border-border flex min-w-0 flex-col gap-2 border-t pt-3"
      data-testid="call-plan"
    >
      <h3 id={`call-plan-${opportunityId}`} className="font-semibold">
        {t('title')}
      </h3>
      {shown === undefined ? (
        failure === undefined ? (
          <p className="text-text-muted text-sm" role="status">
            {t('loading')}
          </p>
        ) : (
          <FailureMessage failure={failure} />
        )
      ) : (
        <>
          <p className="text-sm">{t(`purpose.${shown.purposeReason}`)}</p>
          <p className="text-sm">
            {shown.callerId === null
              ? t('noNumber', { series })
              : t('number', { series, number: formatPhone(shown.callerId) })}
          </p>
          {shown.purpose === 'promotional' && shown.dndCheckedAt !== null ? (
            <p className="text-text-muted text-sm">
              {t.rich('dndChecked', momentValues(shown.dndCheckedAt))}
            </p>
          ) : null}
          {shown.allowed ? (
            <p className="flex items-center gap-2 text-sm">
              <StatusBadge tone="success">{t('allowedBadge')}</StatusBadge>
              {t('allowed')}
            </p>
          ) : (
            <div className="flex flex-col gap-1 text-sm">
              <p className="flex items-center gap-2">
                <StatusBadge tone="warning">{t('refusedBadge')}</StatusBadge>
                {t('refused')}
              </p>
              <ul className="flex list-disc flex-col gap-1 pl-5">
                {shown.refusals.map((reason) => (
                  <li key={reason}>{t(`refusal.${reason}`)}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/**
 * Whether the open lead's plan was read and meets every calling rule, for the call bar: `onPlan`
 * goes to the lead's `CallPlan`. A plan of the lead before says nothing of this one.
 */
export function useCallAllowed(opportunityId: string) {
  const [plan, setPlan] = useState<{ lead: string; allowed: boolean }>();
  const onPlan = useCallback((lead: string, allowed: boolean) => {
    setPlan({ lead, allowed });
  }, []);
  return { allowed: plan?.lead === opportunityId && plan.allowed, onPlan };
}

/**
 * The call to a lead in the Cold Caller workspace: how it would go out, then the bar that places
 * it. Where an Executive turned calling from the screen off, the bar tells the caller to dial by
 * hand only once the plan says every calling rule is met. `saved` and `leaving` are the bar's
 * (`useCallLogging`).
 */
export function LeadCall({
  lead,
  dialKey,
  saved,
  leaving,
  onCall,
}: {
  lead: CallLeadDto;
  dialKey?: boolean;
  saved: readonly string[];
  leaving: boolean;
  onCall: (call: DialledCall | undefined) => void;
}) {
  const { allowed, onPlan } = useCallAllowed(lead.opportunityId);
  return (
    <>
      <CallPlan entityId={lead.entityId} opportunityId={lead.opportunityId} onPlan={onPlan} />
      <CallBar
        lead={lead}
        allowed={allowed}
        dialKey={dialKey}
        saved={saved}
        leaving={leaving}
        onCall={onCall}
      />
    </>
  );
}
