import type { PipelineDto } from '@shakti/contracts';
import { getTranslations } from 'next-intl/server';
import { pipelineLabels } from './pipeline-settings';

/** The business lines the leads of one company can go to: the shared ones and its own. */
export async function leadSourceLines(
  pipelines: readonly PipelineDto[],
  company: { entityId: number; name: string },
): Promise<{ id: string; name: string }[]> {
  const t = await getTranslations('pipelineSettings');
  const lines = await getTranslations('activity.values.segment');
  return pipelineLabels(
    pipelines.filter((p) => p.entityId === null || p.entityId === company.entityId),
    (segment) => lines(segment),
    (line) => t('ownLabel', { line, company: company.name }),
  ).map(({ pipeline, label }) => ({ id: pipeline.id, name: label }));
}
