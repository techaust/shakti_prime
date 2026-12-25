import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { leadFormOptions } from '../../../../../actions/crm';
import { SourceForm } from '../../../../../components/lead-sources/source-form';
import { ReadFailed } from '../../../../../components/settings-work/read-failed';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { leadSourceLines } from '../../../../../screens/lead-source-lines';
import { firstFailure } from '../../../../../screens/result';
import { settingHref } from '../../../../../screens/setting-address';
import { settingCompany } from '../../../../../screens/setting-company';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('settings-lead-sources'),
    (await getTranslations('leadSources'))('addSource'),
  );
}

/** Settings › Lead sources › a form or website connected to one company. */
export default async function NewLeadSourcePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('settings-lead-sources'));
  const company = settingCompany(screen, (await searchParams).company);
  const t = await getTranslations('leadSources');
  const back = settingHref('/settings/lead-sources', { company: company.entityId });
  const options = await leadFormOptions();
  if (!options.ok) {
    return (
      <Page title={t('addSource')} back={{ href: back, label: t('title') }} width="form">
        <ReadFailed failure={firstFailure(options)} />
      </Page>
    );
  }
  return (
    <DrawnFor>
      <SourceForm
        key={company.entityId}
        entityId={company.entityId}
        company={company.name}
        source={undefined}
        state={undefined}
        lines={await leadSourceLines(options.data.pipelines, company)}
        back={back}
      />
    </DrawnFor>
  );
}
