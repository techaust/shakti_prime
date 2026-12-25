import { executeQuery, requestCoversAllCompanies } from '@shakti/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listTallyReleases } from '../../../../../../actions/tally-releases';
import { FailedRead } from '../../../../../../components/integrations/failed-read';
import { DrawnFor } from '../../../../../../components/shell/drawn-for';
import { Page } from '../../../../../../components/shell/page';
import { ReleaseList } from '../../../../../../components/tally/release-list';
import { TallyReleases } from '../../../../../../components/tally/tally-releases';
import { navRequires } from '../../../../../../nav';
import { canChooseAllCompanies, screenAccess, screenTitle } from '../../../../../../screens/access';
import { firstFailure } from '../../../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('admin-tally'),
    (await getTranslations('tallyReleases'))('heading'),
  );
}

/**
 * Settings › Tally › Versions: a version goes to every office computer, so it is added only while
 * every company is viewed; otherwise the versions are read here, and the page says who adds one.
 */
export default async function TallyVersionsPage() {
  const screen = await screenAccess(navRequires('admin-tally'));
  const t = await getTranslations('tallyReleases');
  const [releases, coversGroup] = await Promise.all([
    listTallyReleases(),
    executeQuery(screen.principal, {}, (ctx) => requestCoversAllCompanies(ctx), {
      name: 'requestCoversAllCompanies',
    }),
  ]);
  if (releases.ok && coversGroup)
    return (
      <DrawnFor>
        <TallyReleases releases={releases.data} />
      </DrawnFor>
    );
  return (
    <Page
      title={t('heading')}
      back={{ href: '/admin/integrations/tally', label: t('back') }}
      width="form"
    >
      {releases.ok ? (
        <>
          <p className="text-text-muted">
            {(await getTranslations('tallyConnectors'))(
              canChooseAllCompanies(screen) ? 'groupNote' : 'groupAsk',
            )}
          </p>
          <ReleaseList releases={releases.data} />
        </>
      ) : (
        <FailedRead failure={firstFailure(releases)} />
      )}
    </Page>
  );
}
