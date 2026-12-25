import type { ProjectDto, SubsidyFlowDto } from '@shakti/contracts';
import { StepLine, type Step } from '@shakti/ui/step-line';
import { useTranslations } from 'next-intl';
import { formatDate } from '../../screens/format';
import { stageDay, stageState } from '../../screens/project-page';
import { ROOFTOP_STAGES } from '../../screens/rooftop-stages';
import { useStepName } from './use-step-name';

/**
 * Where the project stands, every step in one line: a pump's or other project's steps, or a
 * rooftop's ten stages. A day stands under a step only where the product holds it
 * (docs/runs/phase7/vs-projects.md, point 9).
 */
export function ProjectLine({
  project,
  flow,
  surveyedAt,
}: {
  project: ProjectDto;
  /** A rooftop's subsidy steps; null while they have not started. */
  flow: SubsidyFlowDto | null | undefined;
  surveyedAt: string | null;
}) {
  const t = useTranslations('projects.line');
  const stages = useTranslations('subsidy.stages');
  const stepName = useStepName();
  const day = (at: string | null) =>
    at === null ? {} : { detail: <span data-dynamic>{formatDate(at)}</span> };

  let steps: (Step & { name: string })[];
  if (project.flow === 'standard') {
    const now = project.milestones.find((m) => m.state === 'open')?.id;
    steps = project.milestones.map((m) => {
      const state = m.id === now ? 'now' : m.state === 'done' ? 'done' : 'next';
      return {
        id: m.id,
        name: stepName(m),
        state,
        stateText: m.state === 'skipped' ? t('skipped') : t(state),
        ...(m.state === 'skipped' ? { detail: t('skipped') } : day(m.doneAt)),
      };
    });
  } else {
    steps = ROOFTOP_STAGES.map((key) => {
      const state = stageState(key, flow);
      const past = state === 'done' && flow !== null && flow !== undefined;
      const skipped = past && key === 'load_enhancement' && !flow.loadEnhancementRequired;
      return {
        id: key,
        name: stages(key),
        // Never the tick of a step that was done: the kit's line has no mark of its own for one
        // that is not needed, so it keeps its number, and its words say so.
        state: skipped ? 'next' : state,
        stateText: skipped ? t('skipped') : t(state),
        ...(skipped
          ? { detail: t('skipped') }
          : day(past ? stageDay(key, flow, surveyedAt) : null)),
      };
    });
  }
  if (steps.length === 0) return null;
  const at = steps.findIndex((step) => step.state === 'now');
  const next = steps[at + 1];
  const done = steps.filter((step) => step.state === 'done').length;
  return (
    <StepLine
      label={t('label')}
      steps={steps}
      progressText={
        at < 0
          ? done > 0
            ? t('allDone', { total: done })
            : t('notStarted', { total: steps.length })
          : t('progress', { number: at + 1, total: steps.length, step: steps[at]?.name ?? '' })
      }
      nextText={at >= 0 && next !== undefined ? t('following', { step: next.name }) : undefined}
      allLabel={t('all')}
    />
  );
}
