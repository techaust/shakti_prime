'use client';

import type { ButtonProps } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { resumeProject } from '../../actions/projects';
import { ActButton } from './act-question';

/** Resume a project on hold: everyone on it is at work again from then on. */
export function ResumeProject({
  project,
  label,
  ...look
}: {
  project: { entityId: number; id: string; name: string; step: string };
  label?: string;
} & Pick<ButtonProps, 'size' | 'variant'>) {
  const t = useTranslations('projects.resume');
  const actions = useTranslations('projects.actions');
  return (
    <ActButton
      {...look}
      label={label}
      action={resumeProject}
      input={() => ({ entityId: project.entityId, projectId: project.id })}
      title={t('title', { name: project.name })}
      detail={t('detail', { step: project.step })}
      confirmLabel={t('confirm')}
      done={actions('resumed')}
    >
      {actions('resume')}
    </ActButton>
  );
}
