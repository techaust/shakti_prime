import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { pipelinesToChange } from '../../../../../../actions/crm-settings';
import { PipelineForm } from '../../../../../../components/pipelines/pipeline-form';
import { ReadFailed } from '../../../../../../components/settings-work/read-failed';
import { SharedNote } from '../../../../../../components/settings-work/shared-note';
import { DrawnFor } from '../../../../../../components/shell/drawn-for';
import { Page } from '../../../../../../components/shell/page';
import { navRequires } from '../../../../../../nav';
import {
  canChooseAllCompanies,
  companyNames,
  screenAccess,
  screenTitle,
} from '../../../../../../screens/access';
import { pipelineLabels } from '../../../../../../screens/pipeline-settings';
import { firstFailure } from '../../../../../../screens/result';
import { settingHref } from '../../../../../../screens/setting-address';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('settings-pipelines'),
    (await getTranslations('pipelineSettings'))('changePipeline'),
  );
}

/**
 * Settings › Pipelines and stages › one pipeline changed as a whole. From a view of some companies a
 * pipeline every company shares says why it cannot be changed, in place of a form whose save would
 * be refused.
 */
export default async function PipelineEditPage({ params }: { params: Promise<{ key: string }> }) {
  const screen = await screenAccess(navRequires('settings-pipelines'));
  const t = await getTranslations('pipelineSettings');
  const lines = await getTranslations('activity.values.segment');
  const key = decodeURIComponent((await params).key);
  const back = settingHref('/settings/pipelines', { pipeline: key });
  const way = { href: back, label: t('title') };
  const read = await pipelinesToChange();
  if (!read.ok) {
    return (
      <Page
        title={t('changePipeline')}
        back={{ href: '/settings/pipelines', label: t('title') }}
        width="form"
      >
        <ReadFailed failure={firstFailure(read)} />
      </Page>
    );
  }
  const { pipelines, leads, openLeads, coversAll } = read.data;
  const names = companyNames(screen.access);
  const view = pipelines.find((p) => p.pipeline.key === key);
  const label = pipelineLabels(
    pipelines.map((p) => p.pipeline),
    (segment) => lines(segment),
    (line, id) => t('ownLabel', { line, company: names[id] ?? String(id) }),
  ).find(({ pipeline }) => pipeline.key === key)?.label;
  if (view === undefined || label === undefined) notFound();
  const { entityId } = view.pipeline;
  if (entityId === null && !coversAll) {
    return (
      <Page title={label} back={way} width="form">
        <SharedNote canChooseAll={canChooseAllCompanies(screen)} />
      </Page>
    );
  }
  return (
    <DrawnFor>
      <PipelineForm
        key={view.pipeline.id}
        initial={view}
        label={label}
        who={
          entityId === null
            ? t('sharedBy')
            : t('ownBy', { company: names[entityId] ?? String(entityId) })
        }
        leads={leads}
        openLeads={openLeads}
        back={back}
      />
    </DrawnFor>
  );
}
