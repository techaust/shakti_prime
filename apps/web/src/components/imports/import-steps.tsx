'use client';

import { StepLine, type Step } from '@shakti/ui/step-line';
import { useTranslations } from 'next-intl';
import { IMPORT_STEPS, stepStatus, type ImportStepState } from '../../screens/import-file';

/** The address of the list, where every step leads back to. */
export const IMPORTS_PATH = '/imports';

const STEP_STATE = { done: 'done', current: 'now', next: 'next' } as const;

/** The four steps of an import and where this one is; `state` is absent while its file is chosen. */
export function ImportSteps({ state }: { state: ImportStepState | undefined }) {
  const t = useTranslations('imports.steps');
  const steps = IMPORT_STEPS.map((id, index): Step => {
    const at =
      state === undefined ? (index === 0 ? 'now' : 'next') : STEP_STATE[stepStatus(id, state)];
    return {
      id,
      name: t(id),
      state: at,
      stateText: t(at === 'done' ? 'done' : at === 'now' ? 'now' : 'toCome'),
    };
  });
  const now = steps.findIndex((step) => step.state === 'now');
  // Every step is behind a finished import, so the line names the last one.
  const at = now === -1 ? steps.length - 1 : now;
  const next = now === -1 ? undefined : steps[at + 1];
  return (
    <StepLine
      label={t('label')}
      steps={steps}
      progressText={t('progress', {
        step: String(at + 1),
        steps: String(steps.length),
        name: t(IMPORT_STEPS[at] ?? 'add'),
      })}
      {...(next === undefined ? {} : { nextText: t('next', { name: next.name as string }) })}
      allLabel={t('all')}
    />
  );
}
