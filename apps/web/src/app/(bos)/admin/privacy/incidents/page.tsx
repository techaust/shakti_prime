import { hasGrant } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { listPrivacyIncidents } from '../../../../../actions/privacy';
import { FailedRead } from '../../../../../components/integrations/failed-read';
import {
  PrivacyIncidentsScreen,
  RecordIncident,
} from '../../../../../components/privacy/privacy-incidents-screen';
import { CompanyTabs, PrivacyViews } from '../../../../../components/privacy/privacy-tabs';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { companyParam } from '../../../../../screens/customers';
import { privacyIncidentsHref, privacyListHref } from '../../../../../screens/privacy';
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
    <Page
      back={{ href: privacyListHref(entityId), label: (await getTranslations('privacy'))('title') }}
      title={t('title')}
      description={t('intro')}
      width="detail"
      tabs={
        <CompanyTabs
          companies={principal.entityIds.map((id) => ({ id, name: names[id] ?? String(id) }))}
          entityId={entityId}
          hrefOf={privacyIncidentsHref}
        />
      }
      primary={
        hasGrant(principal.permissions, 'privacy.write', 'entity') ? (
          <RecordIncident entityId={entityId} />
        ) : undefined
      }
    >
      <PrivacyViews entityId={entityId} current="incidents" />
      {page.ok ? (
        <PrivacyIncidentsScreen key={entityId} initial={page.data} entityId={entityId} />
      ) : (
        <FailedRead failure={firstFailure(page)} />
      )}
    </Page>
  );
}
