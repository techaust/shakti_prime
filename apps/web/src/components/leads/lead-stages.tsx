'use client';

import type { LeadPageDto } from '@shakti/contracts';
import { StepLine } from '@shakti/ui/step-line';
import { useTranslations } from 'next-intl';
import { formatDate } from '../../screens/format';

/** The stages the lead goes through, each with the day it was reached. */
export function LeadStages({ lead }: { lead: LeadPageDto }) {
  const t = useTranslations('leadPage.stages');
  const { stages } = lead;
  const at = stages.findIndex((stage) => stage.current);
  const next = stages.slice(at + 1).find((stage) => !stage.reached);
  const current = stages[at];
  return (
    <StepLine
      label={t('label')}
      allLabel={t('all')}
      progressText={t('progress', {
        n: Math.max(at, 0) + 1,
        total: stages.length,
        name: current?.name ?? lead.stageName,
      })}
      {...(next === undefined ? {} : { nextText: t('next', { name: next.name }) })}
      steps={stages.map((stage) => {
        const state =
          stage.current && stage.kind !== 'won' ? 'now' : stage.reached ? 'done' : 'next';
        return {
          id: stage.id,
          name: stage.name,
          state,
          stateText: t(`state.${state}`),
          ...(stage.reachedAt === null
            ? {}
            : {
                detail: (
                  <time dateTime={stage.reachedAt} className="tabular-nums">
                    {formatDate(new Date(stage.reachedAt))}
                  </time>
                ),
              }),
        };
      })}
    />
  );
}
