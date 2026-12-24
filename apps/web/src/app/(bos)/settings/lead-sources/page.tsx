import { Button, EmptyState } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import { leadFormOptions } from '../../../../actions/crm';
import { listIngestSources } from '../../../../actions/lead-sources';
import { SourcesTable } from '../../../../components/lead-sources/sources-table';
import { WebsiteKeys } from '../../../../components/lead-sources/website-keys';
import { PageLink } from '../../../../components/settings-work/page-link';
import { ReadFailed } from '../../../../components/settings-work/read-failed';
import { SettingTabs } from '../../../../components/settings-work/setting-tabs';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { leadSourceLines } from '../../../../screens/lead-source-lines';
import { firstFailure } from '../../../../screens/result';
import { settingHref } from '../../../../screens/setting-address';
import { settingCompany } from '../../../../screens/setting-company';

export const dynamic = 'force-dynamic';

const PATH = '/settings/lead-sources';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('settings-lead-sources'),
    (await getTranslations('leadSources'))('title'),
  );
}

/**
 * Settings › Lead sources (`crm.sources.write`, docs/03-roadmap-appendix/phase2.md §6.2): one
 * company's connected Facebook and Instagram lead forms, Google lead forms and websites, each with
 * where its leads go and whether they arrive. A source opens on a page of its own with its keys;
 * the keys that are for no website stand under the list.
 */
export default async function LeadSourcesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('settings-lead-sources'));
  const company = settingCompany(screen, (await searchParams).company);
  const { entityId, companies } = company;
  const t = await getTranslations('leadSources');
  const shared = await getTranslations('settingsWork');
  const [options, list] = await Promise.all([leadFormOptions(), listIngestSources({ entityId })]);
  const ready = options.ok && list.ok;
  const live = ready ? list.data.sources.filter((s) => s.archivedAt === null) : [];
  const lines = ready ? await leadSourceLines(options.data.pipelines, company) : [];
  const add = (
    <Button asChild>
      <PageLink href={settingHref(`${PATH}/new`, { company: entityId }) as Route}>
        <AddIcon aria-hidden />
        {t('addSource')}
      </PageLink>
    </Button>
  );
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      width="detail"
      primary={live.length > 0 ? add : null}
      tabs={
        companies.length < 2 ? undefined : (
          <SettingTabs
            label={shared('companies')}
            tabs={companies.map((c) => ({
              href: settingHref(PATH, { company: c.id }),
              label: c.name,
              current: c.id === entityId,
            }))}
          />
        )
      }
    >
      {ready ? (
        <>
          {live.length === 0 ? (
            <EmptyState title={t('noSources')} message={t('sourcesIntro')} action={add} />
          ) : (
            <div className="flex flex-col gap-3">
              <SourcesTable
                entityId={entityId}
                sources={live}
                keys={list.data.keys}
                lineOf={(id) => lines.find((line) => line.id === id)?.name ?? ''}
              />
              <p className="text-text-muted max-w-form">{t('sourcesIntro')}</p>
            </div>
          )}
          <WebsiteKeys
            key={entityId}
            entityId={entityId}
            siteId={null}
            keys={list.data.keys.filter((k) => !live.some((s) => s.id === k.sourceId))}
          />
        </>
      ) : (
        <ReadFailed failure={firstFailure(options, list)} />
      )}
    </Page>
  );
}
