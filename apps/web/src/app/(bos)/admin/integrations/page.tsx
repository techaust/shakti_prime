import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { filesAwaitingChecks, storedFilesStop } from '../../../../actions/files';
import { integrationHealth } from '../../../../actions/integrations';
import { unownedIngestLeads } from '../../../../actions/lead-sources';
import { FilesRecheck } from '../../../../components/files/files-recheck';
import { StoredFilesStop } from '../../../../components/files/stored-files-stop';
import { IntegrationsScreen } from '../../../../components/integrations/integrations-screen';
import { UnownedLeads } from '../../../../components/integrations/unowned-leads';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('admin-integrations'),
    (await getTranslations('integrations'))('title'),
  );
}

/**
 * Admin › Integration health (`admin.integrations.write`, docs/03-roadmap-appendix/phase1.md §5.2): the
 * updates waiting to go out by kind, the held-back updates with Send again, the last sending
 * round and the delivery check; the files still waiting for their checks, with Check files
 * again; why stored files with no record are not deleted any more, while that stands, with an
 * Executive's word to go on; and the leads from other systems that nobody owns (I1). The database answers the outbox part through
 * `app.outbox_health()`, which checks the permission itself.
 */
export default async function IntegrationsPage() {
  const { access, activeEntityId } = await screenAccess(navRequires('admin-integrations'));
  const t = await getTranslations('integrations');
  const [health, waiting, unowned, stored] = await Promise.all([
    integrationHealth({ limit: 50 }),
    filesAwaitingChecks(),
    unownedIngestLeads(),
    storedFilesStop(),
  ]);
  return (
    <Page title={t('title')} description={t('intro')}>
      {health.ok ? (
        <div className="flex flex-col gap-8">
          {stored.ok ? (
            stored.data.stop === null ? null : (
              <StoredFilesStop stop={stored.data.stop} />
            )
          ) : (
            <FailureMessage failure={firstFailure(stored)} />
          )}
          <IntegrationsScreen
            initial={health.data}
            companies={companyNames(access)}
            oneCompany={activeEntityId !== undefined}
          />
          {unowned.ok ? (
            <UnownedLeads initial={unowned.data} companies={companyNames(access)} />
          ) : (
            <FailureMessage failure={firstFailure(unowned)} />
          )}
          {waiting.ok ? <FilesRecheck initialCount={waiting.data.count} /> : null}
        </div>
      ) : (
        <FailureMessage failure={firstFailure(health)} />
      )}
    </Page>
  );
}
