import type { ProjectFlow, ProjectMilestoneDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { ROOFTOP_STAGES } from '../../screens/rooftop-stages';
import { useStepName } from './use-step-name';

/** Where a step stands in its project, in words: "Step 5: Agreement"; none for one it has not. */
export function useStepPlace(
  flow: ProjectFlow,
  steps: readonly Pick<ProjectMilestoneDto, 'key' | 'title' | 'position'>[],
): (key: string) => string | undefined {
  const t = useTranslations('projects.steps');
  const stages = useTranslations('subsidy.stages');
  const stepName = useStepName();
  return (key) => {
    if (flow === 'surya_ghar') {
      const at = ROOFTOP_STAGES.findIndex((stage) => stage === key);
      const stage = ROOFTOP_STAGES[at];
      return stage === undefined ? undefined : t('at', { number: at + 1, step: stages(stage) });
    }
    const step = steps.find((one) => one.key === key);
    return step === undefined
      ? undefined
      : t('at', { number: step.position, step: stepName(step) });
  };
}
