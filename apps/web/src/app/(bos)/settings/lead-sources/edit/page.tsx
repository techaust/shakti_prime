import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound, redirect } from 'next/navigation';
import { leadFormOptions } from '../../../../../actions/crm';
import { listIngestSources } from '../../../../../actions/lead-sources';
import { SourceForm } from '../../../../../components/lead-sources/source-form';
import { WebsiteKeys } from '../../../../../components/lead-sources/website-keys';
import { ReadFailed } from '../../../../../components/settings-work/read-failed';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { leadSourceLines } from '../../../../../screens/lead-source-lines';
import { sourceState } from '../../../../../screens/lead-sources';
import { firstFailure } from '../../../../../screens/result';
import { oneParam, settingHref } from '../../../../../screens/setting-address';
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
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('settings-lead-sources'));
  const search = await searchParams;
  const company = settingCompany(screen, search.company);
  const { entityId } = company;
  const id = oneParam(search.source);
  const t = await getTranslations('leadSources');
  const back = settingHref('/settings/lead-sources', { company: entityId });
  // Another company chosen at the top takes the source off the address: its list opens instead.
  if (id === undefined) redirect(back);
  const [options, list] = await Promise.all([leadFormOptions(), listIngestSources({ entityId })]);
  if (!options.ok || !list.ok) {
    return (
      <Page title={t('title')} back={{ href: back, label: t('title') }} width="form">
        <ReadFailed failure={firstFailure(options, list)} />
      </Page>
    );
  }
  const { sources, keys } = list.data;
  const source = sources.find((s) => s.id === id && s.archivedAt === null);
  if (source === undefined) notFound();
  return (
    <DrawnFor>
      <SourceForm
        // Leads that had waited may bring the form's questions: its boxes are drawn anew with them.
        key={`${source.id} ${source.lastQuestions.map((q) => q.key).join(' ')}`}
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
    </DrawnFor>
  );
}
