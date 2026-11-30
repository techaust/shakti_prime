import { hasGrant } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { listPrivacyIncidents } from '../../../../../actions/privacy';
import { PrivacyIncidentsScreen } from '../../../../../components/privacy/privacy-incidents-screen';
import { FailureMessage } from '../../../../../components/screens/failure';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { companyParam } from '../../../../../screens/customers';
import { firstFailure } from '../../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('admin-privacy'),
    (await getTranslations('privacy.incidents'))('title'),
  );
}

/** Admin › Privacy › Incidents (DP1): one company's privacy incidents, the latest found first. */
export default async function PrivacyIncidentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, activeEntityId } = await screenAccess(navRequires('admin-privacy'));
  const asked = companyParam((await searchParams).company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const t = await getTranslations('privacy.incidents');
  const names = companyNames(access);
  const page = await listPrivacyIncidents({ entityId, limit: 50 });
  return (
    <Page title={t('title')} description={t('intro')}>
      {page.ok ? (
        <PrivacyIncidentsScreen
          key={String(entityId)}
          initial={page.data}
          entityId={entityId}
          now={Date.now()}
          canWrite={hasGrant(principal.permissions, 'privacy.write', 'entity')}
          companies={Object.fromEntries(
            principal.entityIds.map((id) => [id, names[id] ?? String(id)]),
          )}
        />
      ) : (
        <FailureMessage failure={firstFailure(page)} />
      )}
    </Page>
  );
}
