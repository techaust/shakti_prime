import { Button } from '@shakti/ui';
import { ChangeIcon } from '@shakti/ui/icons';
import type { Metadata, Route } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { pipelineSettings } from '../../../../actions/crm-settings';
import { PipelineView } from '../../../../components/pipelines/pipeline-view';
import { PageLink } from '../../../../components/settings-work/page-link';
import { ReadFailed } from '../../../../components/settings-work/read-failed';
import { SettingTabs } from '../../../../components/settings-work/setting-tabs';
import { SharedNote } from '../../../../components/settings-work/shared-note';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import {
  canChooseAllCompanies,
  companyNames,
  screenAccess,
  screenTitle,
} from '../../../../screens/access';
import { pipelineLabels } from '../../../../screens/pipeline-settings';
import { firstFailure } from '../../../../screens/result';
import { oneParam, settingHref } from '../../../../screens/setting-address';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('settings-pipelines'),
    (await getTranslations('pipelineSettings'))('title'),
  );
}

/**
 * Settings › Pipelines and stages (docs/03-roadmap-appendix/phase1.md §6.6): one business line at a
 * time, its stages with what each needs and its open leads, then its times. It is changed on a page
 * of its own, offered only where the change would be taken.
 */
export default async function PipelineSettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('settings-pipelines'));
  const t = await getTranslations('pipelineSettings');
  const lines = await getTranslations('activity.values.segment');
  const format = await getFormatter();
  const asked = oneParam((await searchParams).pipeline);
  const read = await pipelineSettings();
  if (!read.ok) {
    return (
      <Page title={t('title')} description={t('intro')} width="detail">
        <ReadFailed failure={firstFailure(read)} />
      </Page>
    );
  }
  const { pipelines, leads, coversAll } = read.data;
  const names = companyNames(screen.access);
  const labels = pipelineLabels(
    pipelines.map((p) => p.pipeline),
    (segment) => lines(segment),
    (line, id) => t('ownLabel', { line, company: names[id] ?? String(id) }),
  );
  // A pipeline that is not in view, as after another company is chosen at the top, is one that is
  // not there: the page opens at the first.
  const open = labels.find(({ pipeline }) => pipeline.key === asked) ?? labels[0];
  const view = pipelines.find((p) => p.pipeline.id === open?.pipeline.id);
  if (open === undefined || view === undefined) notFound();
  const { entityId, key } = open.pipeline;
  const mayChange = entityId !== null || coversAll;
  // A pipeline every company shares holds the leads of all of them; the counts are of those in view.
  const only =
    entityId !== null || coversAll || leads === null
      ? undefined
      : screen.activeEntityId === undefined
        ? t('yourCompanies')
        : names[screen.activeEntityId];
  const openLeads = (id: string) =>
    pipelines
      .find((p) => p.pipeline.id === id)
      ?.stages.reduce((sum, stage) => sum + (leads?.[stage.id] ?? 0), 0) ?? 0;
  return (
    <Page
      title={t('title')}
      description={`${t('intro')} ${
        entityId === null
          ? t('sharedBy')
          : t('ownBy', { company: names[entityId] ?? String(entityId) })
      }${only === undefined ? '' : ` ${t('leadsOf', { company: only })}`}`}
      width="detail"
      primary={
        mayChange ? (
          <Button asChild>
            <PageLink href={`/settings/pipelines/${encodeURIComponent(key)}/edit` as Route}>
              <ChangeIcon aria-hidden />
              {t('changePipeline')}
            </PageLink>
          </Button>
        ) : null
      }
      tabs={
        <SettingTabs
          label={t('tabs')}
          tabs={labels.map(({ pipeline, label }) => ({
            href: settingHref('/settings/pipelines', { pipeline: pipeline.key }),
            label,
            current: pipeline.id === open.pipeline.id,
            ...(leads === null ? {} : { count: format.number(openLeads(pipeline.id)) }),
          }))}
        />
      }
    >
      {mayChange ? null : <SharedNote canChooseAll={canChooseAllCompanies(screen)} />}
      <PipelineView view={view} label={open.label} leads={leads} only={only} />
    </Page>
  );
}
