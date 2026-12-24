import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { leadFormOptions } from '../../../../../actions/crm';
import { listIngestSources } from '../../../../../actions/lead-sources';
import { SourceForm } from '../../../../../components/lead-sources/source-form';
import { WebsiteKeys } from '../../../../../components/lead-sources/website-keys';
import { ReadFailed } from '../../../../../components/settings-work/read-failed';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { leadSourceLines } from '../../../../../screens/lead-source-lines';
import { sourceState } from '../../../../../screens/lead-sources';
import { firstFailure } from '../../../../../screens/result';
import { settingHref } from '../../../../../screens/setting-address';
import { settingCompany } from '../../../../../screens/setting-company';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('settings-lead-sources'),
    (await getTranslations('leadSources'))('title'),
  );
}

/** Settings › Lead sources › one form or website of a company, with the keys of a website. */
export default async function LeadSourcePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('settings-lead-sources'));
  const company = settingCompany(screen, (await searchParams).company);
  const { entityId } = company;
  const { id } = await params;
  const t = await getTranslations('leadSources');
  const back = settingHref('/settings/lead-sources', { company: entityId });
  const [options, list] = await Promise.all([leadFormOptions(), listIngestSources({ entityId })]);
  if (!options.ok || !list.ok) {
    return (
      <Page title={t('title')} back={{ href: back as Route, label: t('title') }} width="form">
        <ReadFailed failure={firstFailure(options, list)} />
      </Page>
    );
  }
  const { sources, keys } = list.data;
  const source = sources.find((s) => s.id === id && s.archivedAt === null);
  if (source === undefined) notFound();
  return (
    <SourceForm
      key={source.id}
      entityId={entityId}
      company={company.name}
      source={source}
      state={sourceState(source, keys)}
      lines={await leadSourceLines(options.data.pipelines, company)}
      back={back}
    >
      {source.provider === 'website' ? (
        <WebsiteKeys
          entityId={entityId}
          siteId={source.id}
          keys={keys.filter((k) => k.sourceId === source.id)}
        />
      ) : null}
    </SourceForm>
  );
}
