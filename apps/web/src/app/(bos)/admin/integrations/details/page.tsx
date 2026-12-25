import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { filesAwaitingChecks } from '../../../../../actions/files';
import { integrationHealth } from '../../../../../actions/integrations';
import { unownedIngestLeads } from '../../../../../actions/lead-sources';
import { FilesRecheck } from '../../../../../components/files/files-recheck';
import { ConnectionDetails } from '../../../../../components/integrations/connection-details';
import { FailedRead } from '../../../../../components/integrations/failed-read';
import { UnownedLeads } from '../../../../../components/integrations/unowned-leads';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { firstFailure } from '../../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('admin-integrations'),
    (await getTranslations('systems.connections'))('detailsTitle'),
  );
}

/**
 * Settings › Is everything working? › the details, for whoever repairs a connection
 * (`admin.integrations.write`, docs/03-roadmap-appendix/phase1.md §5.2): the updates waiting to go
 * out and the ones held back, how fast one arrives, the messages other systems send in with Process
 * again, WhatsApp, Tally, the nightly tasks and what the assistants spend; the files still waiting
 * for their checks; and the leads from other systems that nobody owns (I1). Each part is read on
 * its own, so one that fails leaves the others.
 */
export default async function ConnectionDetailsPage() {
  const { access, activeEntityId } = await screenAccess(navRequires('admin-integrations'));
  const t = await getTranslations('systems.connections');
  const names = companyNames(access);
  const [health, waiting, unowned] = await Promise.all([
    integrationHealth({ limit: 50 }),
    filesAwaitingChecks(),
    unownedIngestLeads(),
  ]);
  return (
    <Page
      title={t('detailsTitle')}
      description={t('detailsIntro')}
      back={{ href: '/admin/integrations', label: t('title') }}
    >
      <div className="flex flex-col gap-8">
        {health.ok ? (
          <ConnectionDetails
            initial={health.data}
            companies={names}
            oneCompany={activeEntityId !== undefined}
          />
        ) : (
          <FailedRead failure={firstFailure(health)} />
        )}
        {unowned.ok ? (
          <UnownedLeads initial={unowned.data} companies={names} />
        ) : (
          <FailedRead failure={firstFailure(unowned)} title={t('leadsFailed')} />
        )}
        {waiting.ok ? (
          <FilesRecheck initialCount={waiting.data.count} />
        ) : (
          <FailedRead failure={firstFailure(waiting)} title={t('filesFailed')} />
        )}
      </div>
    </Page>
  );
}
