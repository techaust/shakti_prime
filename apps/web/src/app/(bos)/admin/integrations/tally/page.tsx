import { executeQuery, requestCoversAllCompanies } from '@shakti/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Page } from '../../../../../components/shell/page';
import { TallyConnectorsScreen } from '../../../../../components/tally/tally-connectors-screen';
import { TallyReleases } from '../../../../../components/tally/tally-releases';
import { navRequires } from '../../../../../nav';
import {
  canChooseAllCompanies,
  companyNames,
  screenAccess,
  screenTitle,
} from '../../../../../screens/access';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('admin-tally'),
    (await getTranslations('tallyConnectors'))('title'),
  );
}

/**
 * Admin › Integrations › Tally (`admin.integrations.write`, docs/03-roadmap-appendix/phase5.md
 * §6.3): set up the connector on the office computer (its key shown once and kept only sealed),
 * link its Tally companies to the group's companies, make a new key, turn the old one off, and
 * turn a connector off; and (TC4, §9.2) publish a new connector version from its release page.
 * The connector and its versions serve the whole group (ADR 0016), so while the request is for
 * some of the companies only their links can be changed, and the screen says what to do instead.
 */
export default async function TallyConnectorsPage() {
  const screen = await screenAccess(navRequires('admin-tally'));
  const { access, principal } = screen;
  const t = await getTranslations('tallyConnectors');
  const names = companyNames(access);
  const companies = principal.entityIds.map((id) => ({ id, name: names[id] ?? String(id) }));
  const coversGroup = await executeQuery(principal, {}, (ctx) => requestCoversAllCompanies(ctx), {
    name: 'requestCoversAllCompanies',
  });
  return (
    <Page title={t('title')} description={t('intro')} width="detail">
      <div className="flex flex-col gap-10">
        <TallyConnectorsScreen
          companies={companies}
          coversGroup={coversGroup}
          canChooseAll={canChooseAllCompanies(screen)}
        />
        <TallyReleases canPublish={coversGroup} />
      </div>
    </Page>
  );
}
