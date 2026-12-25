import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { loadTeams } from '../../../../actions/teams';
import { CompanyTabs } from '../../../../components/companies/company-tabs';
import { ReadFailed } from '../../../../components/companies/read-failed';
import { DrawnFor } from '../../../../components/shell/drawn-for';
import { Page } from '../../../../components/shell/page';
import { TeamsScreen } from '../../../../components/teams/teams-screen';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { companyOnPage } from '../../../../screens/company-page';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('admin-teams'), (await getTranslations('teams'))('title'));
}

/**
 * Admin › Teams: for a user administrator (`admin.users.write` for the whole group) only, as People
 * is; anyone else meets the not-found screen. The teams of one of the companies being viewed, and
 * whoever should be in one and is not.
 */
export default async function TeamsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('admin-teams'));
  const { company, companies } = companyOnPage(screen, (await searchParams).company);
  const teams = await loadTeams();
  if (teams.ok) {
    return (
      <DrawnFor>
        <TeamsScreen key={company.id} data={teams.data} company={company} companies={companies} />
      </DrawnFor>
    );
  }
  const t = await getTranslations('teams');
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      width="detail"
      tabs={
        <CompanyTabs
          companies={companies}
          current={company.id}
          hrefFor={(id) => `/admin/teams?company=${String(id)}`}
        />
      }
    >
      <ReadFailed failure={firstFailure(teams)} />
    </Page>
  );
}
