'use client';

import type { SubsidyVisitStage } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { useStepName } from '../projects/use-step-name';

/**
 * What a visit is for, in words: its step's name, or, for a PM Surya Ghar project, the name of the
 * subsidy stage it is for, as the project's Subsidy tab names it.
 */
export function useVisitStepName(): (visit: {
  stepKey: string;
  stepTitle: string | null;
  subsidyStage: SubsidyVisitStage | null;
}) => string {
  const t = useTranslations('subsidy');
  const stepName = useStepName();
  return ({ stepKey, stepTitle, subsidyStage }) =>
    subsidyStage === null
      ? stepName({ key: stepKey, title: stepTitle })
      : t(`stages.${subsidyStage}`);
}
