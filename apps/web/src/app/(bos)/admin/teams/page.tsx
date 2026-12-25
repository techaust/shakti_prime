import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { loadTeams } from '../../../../actions/teams';
import { FailureMessage } from '../../../../components/screens/failure';
import { DrawnFor } from '../../../../components/shell/drawn-for';
import { Page } from '../../../../components/shell/page';
import { TeamsScreen } from '../../../../components/teams/teams-screen';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('admin-teams'), (await getTranslations('teams'))('title'));
}

/**
 * Admin › Teams: for a user administrator (`admin.users.write` for the whole group) only, as Team
 * members is; anyone else meets the not-found screen. The teams of the companies being viewed, and
 * whoever should be in one and is not.
 */
export default async function TeamsPage() {
  const { principal, access } = await screenAccess(navRequires('admin-teams'));
  const t = await getTranslations('teams');
  const teams = await loadTeams();
  const viewed = access.entities
    .filter((e) => principal.entityIds.includes(e.entityId))
    .map((e) => ({ id: e.entityId, name: e.entityName }));
  return teams.ok ? (
    <DrawnFor>
      <TeamsScreen initial={teams.data} companies={viewed} companyNames={companyNames(access)} />
    </DrawnFor>
  ) : (
    <Page title={t('title')} description={t('intro')}>
      <FailureMessage failure={firstFailure(teams)} />
    </Page>
  );
}
